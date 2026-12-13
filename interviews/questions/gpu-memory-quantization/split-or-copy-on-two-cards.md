---
id: split-or-copy-on-two-cards
title: Dividir o modelo ou copiá-lo em duas placas
card: gpu-memory-quantization
kind: design
level: 3
roles: [inference-engineer]
rounds: [system-design, design-review]
tags: [tensor-parallel, pipeline-parallel, data-parallel, pcie, kv-pool]
minutes: 10
lessons: []
manuals: [vllm-101#s-choose-tensor-pipeline-or-data-parallelism, sglang-101#s-tp-size-dp-size-and-attn-dp-size]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Você tem duas placas L4 em um host, conectadas via PCIe, e um modelo 8B que cabe em uma placa com um pool KV pequeno demais para seus usuários. Você divide o modelo entre as duas placas ou roda duas cópias? Pense primeiro em memória, depois em comunicação.

## Short answer

O tensor parallelism divide os pesos e o KV cache entre as duas placas, então cada placa mantém metade dos pesos e ganha várias vezes mais espaço para o cache, e esse é o layout que faz o pool por requisição crescer; o data parallelism mantém uma cópia completa dos pesos em cada placa e só dobra os usuários se o pool de cada cópia já os comportar. Sobre PCIe, o tensor parallelism paga uma operação coletiva após cada camada e pode custar mais do que a divisão economiza, então a documentação sugere pipeline parallelism nessa máquina, que envia dados apenas nas fronteiras de estágio. Nenhum dos manuais mediu nenhum dos layouts em seu par de L4s, então eu mediria tensor contra pipeline contra duas cópias na carga de trabalho real, e daria a qualquer divisão GPUs inteiras, porque um grupo de tensor dimensiona cada rank pela menor placa.

## Full answer

### O que cada layout faz com a memória

| Layout | Weights per GPU | KV cache per GPU | What grows |
|---|---|---|---|
| Tensor | a slice of every layer | a slice of every layer's cache | the pool per request, several times when the weights fill most of one GPU |
| Pipeline | the layers of its stage | the cache of those layers | the pool per request, and it accepts an uneven GPU count |
| Data | a full copy | its own full pool | the number of users, only if one copy's pool already fits them |

Uma exceção: um modelo com multi-head latent attention armazena o latente completo em cada rank de tensor-parallel, então a divisão por tensor não aumenta seu cache. Para um modelo grouped-query como o Qwen3-8B ela aumenta.

### A árvore de decisão

| Question | If yes | If no |
|---|---|---|
| Does the model fit on one GPU, with room for the KV cache you need? | Data parallelism, one copy per GPU. | Split the model. |
| Does the split model fit inside one machine? | Keep the split inside the machine. | Pipeline parallelism across machines. |
| Do the GPUs have NVLink, and does the GPU count divide the model evenly? | Tensor parallelism. | Pipeline parallelism inside the machine. |

Seu caso responde à primeira pergunta com não, porque o espaço para o cache é o problema. A terceira pergunta também responde com não, porque PCIe não é um link rápido. A árvore cai em pipeline parallelism dentro da máquina, e o manual pede que você o meça contra tensor parallelism antes de escolher, porque não executou nenhum dos dois em seu par.

### O que o link custa

O tensor parallelism envia dados após cada camada, então precisa de um link rápido. Em GPUs ligadas apenas por PCIe, como duas L4 em um host, esse tráfego pode custar mais do que a divisão economiza. O pipeline parallelism envia dados uma vez por fronteira de estágio. O data parallelism não envia nada entre cópias.

### A checagem de balanceamento entre ranks

Antes de o SGLang carregar pesos para um grupo de tensor, cada rank mede sua memória livre e o grupo mantém o menor valor. Se esse valor estiver abaixo de 90 por cento da memória livre local, o servidor para, e nenhuma flag desativa a verificação. No par do manual a segunda placa rodava dois pods de outra equipe e tinha 18.28 GB livres contra os 19.53 GB que a verificação exigia, então a divisão por tensor recusou iniciar. Cada rank mantém a mesma fatia de pesos e o mesmo pool, então a menor placa define o tamanho para todos. O par em data-parallel não tinha essa verificação, iniciou com pools de 24,094 e 2,925 tokens, e atendeu menos que uma placa em toda carga. Dê a qualquer divisão GPUs inteiras.

### Os processos

Com data parallelism o vLLM inicia um núcleo de motor por cópia e um coordenador; com tensor parallelism um worker por GPU sob um núcleo de motor. No SGLang o tamanho do mundo é o tamanho de tensor vezes o tamanho de pipeline, e cópias data-parallel recebem um controlador que envia requisições em round robin por padrão.

## Follow-ups

- **Level 3:** O modelo cabe em uma placa. Por que a árvore de decisão ainda pode dizer para dividir? Expected: a primeira pergunta pergunta se ele cabe com espaço para o KV cache necessário; com um pool que não comporta seus usuários a resposta é não, então a árvore vai para uma divisão, e tensor ou pipeline parallelism é o que faz o pool por requisição crescer.
- **Level 3:** Por que a divisão por tensor precisa de GPUs inteiras em uma máquina compartilhada? Expected: cada rank mantém a mesma fatia de pesos e o mesmo pool, então a menor placa define o tamanho para todos; o SGLang mede a memória livre em cada rank e para quando um tem menos de 90 por cento da memória livre local, 18.28 contra 19.53 GB no caso do manual.
- **Level 4:** Sobre PCIe, como você decidiria entre tensor e pipeline parallelism sem uma medição dos manuais? Expected: execute ambos na carga de trabalho real e leia throughput com P99 ITL e primeiro token em clocks iguais; o tensor paga uma coletiva após cada camada no link lento e o pipeline paga uma vez por fronteira de estágio, então o layout de pipeline pode vencer em um par PCIe, e a documentação o sugere lá.

## Wrong answers

- "Duas cópias dobram tudo." Cada cópia mantém os pesos completos, então o pool por cópia é o mesmo pool pequeno; duas cópias dobram os usuários apenas se esse pool já os comportar, e um par com pools desiguais atendeu menos que uma placa.
- "Tensor parallelism é a forma de unir memória entre placas." Ele une os pesos e o cache, mas envia dados após cada camada; sobre PCIe esse tráfego pode custar mais do que a divisão economiza, então a documentação sugere pipeline parallelism nessa máquina.
- "A divisão inicia desde que o modelo caiba nas duas placas." O grupo de tensor recusa quando um rank tem menos de 90 por cento da memória livre local, porque a menor placa define o pool para todos os ranks; dê à divisão GPUs inteiras.
- "Pipeline parallelism desperdiça uma placa porque os estágios esperam uns pelos outros." Ele envia dados apenas nas fronteiras de estágio e aceita uma contagem ímpar de GPUs, razão pela qual a documentação o sugere para GPUs sem link rápido; meça-o antes de descartá-lo.

## Taught in

[Choose tensor, pipeline, or data parallelism](../../../manuals/vllm-101/sections/6-1-choose-tensor-pipeline-or-data-parallelism.md) e [a seção de paralelismo do SGLang](../../../manuals/sglang-101/sections/6-1-tp-size-dp-size-and-attn-dp-size.md) trazem os layouts, a regra do link e a verificação de equilíbrio.
