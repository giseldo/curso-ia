---
id: unified-memory-fraction-on-a-gb10
title: Escolha a fração de memória em memória unificada
card: gpu-memory-quantization
kind: estimate
level: 3
roles: [inference-engineer]
rounds: [ml-depth, system-design]
tags: [unified-memory, gb10, mem-fraction, kv-pool, startup]
minutes: 10
lessons: []
manuals: [vllm-101#s-size-memory-on-a-dgx-spark, sglang-101#s-mem-fraction-static-and-startup-sizing]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Você executa um modelo 30B com camadas mixture-of-experts em BF16 em uma GB10, uma máquina onde CPU e GPU compartilham uma única memória de 128 GB e o sistema operacional e outros programas vivem no mesmo pool. Como você escolhe a fração de memória, o que a fração não garante nessa máquina e por que o tamanho do pool difere entre duas inicializações com o mesmo comando?

## Short answer

Some os pesos, o KV cache desejado e alguns GiB para o perfil de inicialização e os grafos, divida pelo total e deixe espaço para o page cache do kernel e os outros programas, que usam a mesma memória. Com uma fração de 0.75 a execução do vLLM no manual usou 91.3 de 121.69 GiB: 56.93 GiB de pesos, 31.32 GiB de cache, cerca de 342,000 tokens a 96 KiB cada e cerca de 3 GiB para o restante, o que deixou cerca de 30 GiB para todo o resto. A fração é um plano e não um limite rígido em memória unificada, e o pool varia entre inicializações porque o motor o dimensiona a partir de um snapshot de memória livre que o cache de arquivos do kernel altera.

## Full answer

### O que memória de GPU significa aqui

A GB10 não tem memória de GPU separada. A CPU e a GPU usam um único pool de memória LPDDR5x, vendida como 128 GB; o log de inicialização reportou 121.69 GiB no total. Em uma GPU integrada o vLLM lê a memória livre do sistema operacional, porque o driver reporta pouco demais, e libera sua memória de GPU em cache quando todo o sistema passa de 80 por cento de ocupação. Portanto a fração é uma fatia da máquina inteira, não de uma placa separada.

### O orçamento em 0.75

| Part | Size |
|---|---|
| The share for vLLM, 0.75 of 121.69 GiB | 91.3 GiB |
| The weights | 56.93 GiB |
| Free for the KV cache | 31.32 GiB |
| The rest, for the profile and the graphs | about 3 GiB |

A 96 KiB por token o cache comporta cerca de 342,000 tokens, o suficiente para mais de 500 usuários com 640 tokens cada. Cerca de 30 GiB ficaram para o sistema e todos os outros programas. O manual executou apenas uma fração e deixa isso claro.

### A fração não é um limite rígido

Dois relatos mostram o motor tomando mais do que sua fatia durante o perfil de inicialização nessa máquina. Um rodou com fração de 0.70, usou cerca de 112 GiB contra uma fatia de cerca de 83 GiB, e a máquina parou de responder. Outro atingiu uma estimativa negativa de memória de grafo com um método especulativo, então o cache cresceu demais e a inicialização ficou sem memória. A execução do próprio manual correspondeu à fatia de 0.75, sem especulação. Para dar ao cache um tamanho fixo em vez disso, defina-o em bytes com `--kv-cache-memory-bytes`, e verifique se os pesos, o cache e alguns GiB para o perfil deixam espaço para o sistema operacional.

O manual do SGLang acrescenta um relato de campo de 25 a 40 GB de alocações de curta duração fora da contabilidade de memória, vindas do autotuner de kernel e da captura de grafos, que travaram um host até que o servidor rodasse em um contêiner com limite de memória e fração de 0.50. Em uma GB10 compartilhada, rode o servidor em um contêiner com limite de memória e registre a memória livre uma vez por segundo durante a inicialização.

### Por que o pool varia entre inicializações

O SGLang dimensiona o pool a partir de um snapshot de memória livre após os pesos carregarem, e mede os pesos como a queda na memória disponível. Seis inicializações BF16 de um mesmo comando com os mesmos pesos na GB10 leram os pesos entre 54.78 e 57.92 GB e geraram pools de 227,243 a 258,017 tokens, 14 por cento de diferença. O cache de arquivos do kernel mudou durante cada carregamento. Em memória unificada um tamanho de pool de uma inicialização é uma estimativa para a próxima, então leia a linha do pool a cada inicialização.

### Outros programas veem o pool

O pool tem dezenas de GB e o motor o aloca em poucos segundos, então todos os outros programas veem essa memória sumir. Um daemon de proteção de memória na GB10 do manual pausou o scheduler três vezes durante a inicialização porque ele cresceu 36.7 GiB em 5 segundos restando 34.2 GiB. Avise os outros usuários da máquina antes de iniciar e não dispare alertas apenas pelas linhas de out-of-memory do driver; alerte quando um servidor não ficar saudável.

### Quando um pool maior compensa

Aumentar a fração do SGLang de 0.7 para 0.82 na GB10 fez o pool BF16 crescer de 234,600 para 383,065 tokens, 63 por cento, e mudou o throughput em malha fechada em menos de 2 por cento com 64 usuários, 238.72 contra 235.38 tokens por segundo, porque o uso de tokens teve pico de 11 por cento. Sob uma taxa de chegada fixa acima do que a máquina atende, o pool menor ficou 96 por cento cheio com 101 requisições esperando, o pool maior comportou todas as 480 requisições, e a máquina concluiu 5.19 contra 3.88 requisições por segundo, 34 por cento a mais. Dimensione o pool pelo uso de tokens no pico de carga, incluindo rajadas, e não pela memória livre.

### Espere uma primeira inicialização lenta

Carregar 56.93 GiB levou 330 s nessa máquina, porque cada tensor é copiado de um arquivo mapeado em memória um de cada vez, cerca de 1.7 ms por tensor da visão do arquivo contra 0.2 ms da memória do host. Mantenha os pesos no disco local e mantenha o servidor rodando.

## Follow-ups

- **Level 3:** `free -g` mostra quase nenhuma memória disponível enquanto o servidor está ocioso. O que você faz? Expected: reduza a fração em 0.05 e inicie novamente; o sistema e seu page cache compartilham o pool, e se a linha do cache for maior do que a fatia permite, defina o tamanho do cache em bytes em vez disso.
- **Level 3:** O mesmo comando gerou pools de 227,243 e 258,017 tokens em dois dias. Algo está quebrado? Expected: não; o motor dimensiona o pool a partir de um snapshot de memória livre após os pesos carregarem, e o cache de arquivos do kernel mudou durante cada carga, então os pesos medidos variaram cerca de 3 GB e o pool junto com eles; leia a linha do pool a cada inicialização.
- **Level 4:** Ir de 0.7 para 0.82 não mudou nada com 64 usuários e deu um terço a mais de throughput em sobrecarga. Concilie os dois. Expected: na malha fechada o pool nunca encheu, o uso de tokens teve pico de 11 por cento, então um pool maior não tinha o que fazer; sob uma taxa de chegada fixa acima do que a máquina atende, o pool pequeno ficou 96 por cento cheio com 101 requisições esperando e o pool maior comportou todas as 480, portanto dimensione o pool pelo uso de tokens no pico de carga com suas rajadas.

## Wrong answers

- "A fração limita o que o servidor pode consumir." Em memória unificada ela define a fatia para a qual o motor planeja; um relato usou cerca de 112 GiB com fração de 0.70 durante o perfil de inicialização contra uma fatia de cerca de 83 GiB, e a máquina parou de responder.
- "Defina a fração o mais alto possível para ter o maior pool." O sistema e seu page cache usam a mesma memória, e memória de que você não precisa é memória que outro programa não pode usar; na GB10 um pool 63 por cento maior mudou o throughput em malha fechada em menos de 2 por cento.
- "O tamanho do pool de ontem é o tamanho do pool." Seis inicializações com o mesmo comando geraram pools com 14 por cento de diferença, porque o snapshot de memória livre mudou; leia a linha a cada vez.
- "Uma primeira inicialização lenta significa que algo está errado." Carregar 56.93 GiB de um mapeamento apoiado em arquivo levou 330 s nessa máquina, cerca de 1.7 ms por tensor contra 0.2 ms da memória do host; mantenha os pesos em armazenamento local e mantenha o servidor rodando.

## Taught in

[Size memory on a DGX Spark](../../../manuals/vllm-101/sections/2-3-size-memory-on-a-dgx-spark.md) e [--mem-fraction-static and startup sizing](../../../manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md) medem a fração na mesma máquina.
