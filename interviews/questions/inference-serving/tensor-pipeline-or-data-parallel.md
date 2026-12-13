---
id: tensor-pipeline-or-data-parallel
title: Escolha paralelismo de tensor, pipeline ou dados
card: inference-serving
kind: design
level: 2
roles: [inference-engineer]
rounds: [system-design, screen]
tags: [tensor-parallel, pipeline-parallel, data-parallel, nvlink, multi-gpu]
minutes: 10
lessons: []
manuals: [vllm-101#s-choose-tensor-pipeline-or-data-parallelism, sglang-101#s-tp-size-dp-size-and-attn-dp-size]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Você tem um modelo que não cabe em uma GPU, ou precisa de mais throughput do que uma GPU entrega. Explique como você escolhe entre paralelismo de tensor, de pipeline e de dados, e o que cada um custa em comunicação.

## Short answer

Faça três perguntas. Se o modelo cabe em uma GPU com espaço para o KV cache de que você precisa, use paralelismo de dados, uma cópia completa por GPU, e a saída cresce com as cópias. Se não couber, divida-o: paralelismo de tensor dentro de uma máquina quando as GPUs têm um link rápido e a contagem de GPUs divide as cabeças de atenção, e paralelismo de pipeline quando não têm ou quando o modelo precisa de mais de uma máquina. Paralelismo de tensor conversa após cada camada, paralelismo de pipeline uma vez por fronteira de estágio, e paralelismo de dados não conversa entre cópias.

## Full answer

### Três perguntas

| Pergunta | Se sim | Se não |
|---|---|---|
| O modelo cabe em uma GPU, com espaço para o KV cache de que você precisa? | Paralelismo de dados: uma cópia por GPU, `--data-parallel-size N`. | Divida o modelo; a próxima pergunta decide onde. |
| O modelo dividido cabe dentro de uma máquina? | Mantenha a divisão dentro da máquina; a próxima pergunta escolhe o layout. | Adicione paralelismo de pipeline entre máquinas. |
| As GPUs têm NVLink, e a contagem de GPUs divide o modelo igualmente? | Paralelismo de tensor, `--tensor-parallel-size N`. | Paralelismo de pipeline dentro da máquina, `--pipeline-parallel-size N`. |

Entre máquinas: defina o tamanho de pipeline como o número de máquinas e o tamanho de tensor como as GPUs em cada máquina. O tamanho de tensor precisa dividir a contagem de cabeças de atenção. Se as GPUs em uma máquina não a dividirem, use tamanho de tensor 1 e coloque toda a contagem de GPUs no tamanho de pipeline.

### O que cada layout custa

| Layout | O que divide | Comunicação | Melhor para |
|---|---|---|---|
| Tensor | cada camada entre GPUs | após cada camada, então precisa de link rápido | um modelo grande demais para uma GPU, dentro de uma máquina |
| Pipeline | as camadas em estágios | uma vez por fronteira de estágio | um modelo grande demais para uma máquina, ou GPUs sem link rápido |
| Dados | nada, cada GPU guarda uma cópia | nenhuma entre cópias | mais saída de um modelo que cabe |
| Especialistas | os especialistas de um modelo mixture-of-experts | antes e depois das camadas de especialistas | modelos grandes de especialistas |

Paralelismo de tensor também divide o KV cache, então cada GPU tem mais espaço para ele. Quando os pesos preenchem a maior parte de uma GPU, duas GPUs podem comportar várias vezes o pool de uma. A exceção é um modelo com multi-head latent attention: ele armazena um latente comprimido por token que não pode ser dividido entre cabeças, então cada rank de paralelismo de tensor mantém o cache inteiro e mais ranks não adicionam tokens. Paralelismo de dados de atenção responde a esse caso.

### Verifique o link

Paralelismo de tensor envia dados após cada camada. Em GPUs ligadas apenas por PCIe, como duas L4 em um host, esse tráfego pode custar mais do que a divisão economiza. A documentação do vLLM sugere paralelismo de pipeline em uma máquina assim, porque ele envia dados apenas nas fronteiras de estágio, e também aceita uma contagem de GPUs que não divide o modelo igualmente. O manual não rodou nenhum dos dois layouts em suas duas L4, então meça um contra o outro antes de escolher.

### Inicie uma segunda máquina

Rode o script de teste coletivo nas duas máquinas primeiro. Quando a rede e os drivers funcionam, cada processo imprime suas linhas de sucesso. Depois inicie o servidor com um lançador que abranja as máquinas e inicie a API em apenas uma máquina. O tráfego entre as máquinas não é criptografado e pode executar código do outro lado, então mantenha-o em uma rede privada.

### Conte os processos

Com paralelismo de dados o vLLM inicia um núcleo de motor por cópia e um coordenador que os mantém em sincronia. Com paralelismo de tensor ele inicia um worker por GPU sob um núcleo de motor. No SGLang o tamanho do mundo é `--tp-size` vezes `--pp-size`, e `--dp-size` cópias recebem um controlador que envia cada requisição para uma cópia, em round robin por padrão. Esse controlador não olha para pools ou filas. Nas duas L4 do manual, onde uma placa era compartilhada e sua cópia tinha um pool de 2,925 tokens contra 24,094, o par atendeu menos que uma placa em toda carga.

### Dê GPUs inteiras a um grupo de tensor

Antes de o SGLang carregar pesos para um grupo de tensor, cada rank mede sua memória livre e o grupo mantém o menor valor. Se esse valor estiver abaixo de 90 por cento da memória livre local, o servidor para. No par compartilhado a segunda placa tinha 18.28 GB livres contra os 19.53 GB que a checagem exigia, então `--tp-size 2` recusou iniciar, e nenhuma flag desliga a checagem. Todo rank guarda a mesma fatia de pesos e o mesmo pool, então a menor placa define o tamanho para todos eles.

### Prompts muito longos

Para prompts de centenas de milhares de tokens, o vLLM pode dividir uma sequência entre GPUs com paralelismo de contexto. Use quando uma única requisição longa é o problema, não quando muitas curtas são.

## Follow-ups

- **Level 2:** Duas GPUs em um host conectadas via PCIe, e o modelo cabe em uma. O que você roda? Expected: paralelismo de dados, duas cópias completas, porque nada se move entre cópias; paralelismo de tensor pagaria após cada camada sobre o link lento.
- **Level 3:** O modelo precisa de duas máquinas de 8 GPUs. Como você define os tamanhos e o que verifica primeiro? Expected: tamanho de pipeline 2 para as máquinas e tamanho de tensor 8 dentro de cada uma, com 8 dividindo as cabeças de atenção; rode o teste coletivo nas duas máquinas primeiro e mantenha o tráfego em rede privada, porque não é criptografado.
- **Level 3:** Paralelismo de tensor em duas GPUs onde uma é compartilhada com outro job. O que o SGLang faz na inicialização? Expected: ele mede a memória livre em cada rank, mantém a menor e para se estiver abaixo de 90 por cento da memória livre local, porque todo rank guarda a mesma fatia e pool; dê GPUs inteiras ao grupo.
- **Level 4:** Por que paralelismo de tensor não adiciona capacidade de KV quando a atenção mantém um latente por token? Expected: essa atenção armazena um latente comprimido por token que não pode ser dividido entre cabeças, então cada rank mantém o cache completo; paralelismo de dados de atenção dá a cada grupo suas próprias requisições e cache, então a capacidade cresce com os grupos.

## Wrong answers

- "Paralelismo de tensor é a forma padrão de usar mais GPUs." Ele é a forma de fazer um modelo caber; quando o modelo cabe, paralelismo de dados adiciona saída sem tráfego entre cópias, e paralelismo de tensor sobre PCIe pode custar mais do que economiza.
- "Mais cópias sempre significam mais throughput." Apenas quando cada cópia tem aproximadamente o mesmo pool; um par onde uma cópia tinha um oitavo do pool atendeu menos que uma placa, porque o controlador round-robin enviou metade das requisições para ela.
- "Paralelismo de pipeline é apenas para várias máquinas." Dentro de uma máquina ele é a escolha quando as GPUs não têm link rápido ou quando a contagem de GPUs não divide o modelo igualmente.
- "Qualquer contagem de GPUs funciona com paralelismo de tensor." O tamanho precisa dividir a contagem de cabeças de atenção do modelo; caso contrário use tamanho de tensor 1 e coloque toda a contagem no tamanho de pipeline.

## Taught in

[Escolha paralelismo de tensor, pipeline ou dados](../../../manuals/vllm-101/sections/6-1-choose-tensor-pipeline-or-data-parallelism.md) traz a árvore de decisão, e [a seção de paralelismo do SGLang](../../../manuals/sglang-101/sections/6-1-tp-size-dp-size-and-attn-dp-size.md) adiciona a checagem de equilíbrio de memória e o par desigual.
