---
id: flash-attention-is-exact
title: Um kernel de atenção em blocos é uma aproximação?
card: transformers
kind: concept
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [ml-depth, design-review]
tags: [flash-attention, tiling, memory-bound, running-softmax, hbm]
minutes: 10
lessons: [phases/07-transformers-deep-dive/12-kv-cache-flash-attention]
manuals: []
practice: [flash-attention-online-softmax]
cheatsheet: [attention-variants, inference-optimization]
related: [transformers/count-attention-ops-with-cache]
updated: 2026-11-03
---

Um colega se recusa a habilitar Flash Attention em um modelo sensível à qualidade porque "atenção aproximada muda as saídas". É uma aproximação? Explique o que o kernel muda e o que ele mantém, com o argumento de memória que o motivou.

## Short answer

Ele é exato. O kernel divide o cálculo em blocos (tiles) para que a matriz completa de scores N por N nunca chegue à memória principal da GPU; cada bloco é pontuado, exponenciado e acumulado em memória on-chip com um máximo corrente e uma soma corrente, e a normalização final bate com a softmax de passo único até a reordenação de ponto flutuante. O que muda é o tráfego de memória: três idas e vindas à memória principal viram uma escrita por bloco de saída, e o consumo de memória cai de N ao quadrado para N. Os números que saem do kernel são os mesmos da atenção padrão.

## Full answer

### Por que a atenção padrão é lenta

```text
S = Q @ K^T       read Q and K, write an N x N matrix
P = softmax(S)    read N x N, write N x N
O = P @ V         read N x N and V, write N x d
```

Três idas e vindas pela memória de alta largura de banda (HBM). No acelerador de referência essa memória trafega cerca de 3 TB/s enquanto a memória on-chip trafega cerca de 30 TB/s, então cada ida e volta é uma desaceleração de um fator de dez em comparação a manter os dados no chip. A partir de cerca de 2K tokens, a atenção fica limitada por memória antes de ficar limitada por cômputo, e kernels clássicos subutilizam o hardware em 4 a 10 vezes.

### Tiling e execução por blocos

```text
for each block of Q (about 128 x 128):
    load the Q tile on chip
    for each block of K, V:
        load the K and V tiles on chip
        scores for the tile
        running softmax aggregation
        accumulate into the output tile
    write the output tile once
```

A matriz de scores existe apenas um bloco por vez. O backward pass recalcula alguns valores em vez de armazená-los, o que é um segundo ganho de memória.

### Por que o resultado é exato

A softmax precisa do máximo global e da soma global sobre uma linha, e o kernel só vê um bloco por vez. Ele mantém um par corrente, máximo e soma, e sempre que um novo bloco eleva o máximo ele reescalona a soma anterior e a saída parcial anterior pela exponencial do máximo antigo menos o novo. No final cada termo está expresso em relação ao mesmo máximo global e dividido pela mesma soma global. A descrição da lição é "saída bit a bit idêntica à atenção padrão", com a ressalva de que a aritmética de 16 bits não é associativa, então a reordenação pode mover os últimos bits.

### Versões

| Versão | Ano | Mudança | Aceleração no hardware de referência |
|---|---|---|---|
| Flash 1 | 2022 | kernel em blocos on-chip | 2 vezes no acelerador anterior |
| Flash 2 | 2023 | melhor paralelismo, ordenação causal primeiro | 3 vezes no mesmo |
| Flash 3 | 2024 | assincronia e FP8 no acelerador mais novo | 1.5 a 2 vezes |
| Flash 4 | 2026 | pipeline de cinco estágios para a última geração | foco em inferência, apenas forward no lançamento |

### O que dizer ao colega

Rode os dois kernels nas mesmas entradas e compare as saídas. A diferença está no nível de arredondamento de 16 bits, o mesmo ruído que você obtém com um batch size diferente, não uma alteração no modelo.

## Follow-ups

- **Level 3:** Por que o kernel mantém um máximo corrente e não apenas uma soma corrente? Expected: estabilidade numérica; exponenciais de scores brutos dão overflow, então cada exponencial é calculada em relação ao máximo visto até o momento e reescalonada quando ele muda.
- **Level 3:** Por que recalcular valores durante o treinamento em vez de armazenar a saída da softmax? Expected: armazená-la significaria materializar a matriz N por N, que é exatamente o que o kernel evita.
- **Level 4:** A versão mais recente só tem forward no lançamento. O que isso significa para a sua pilha? Expected: o serving pode usá-la, o treinamento mantém a versão anterior até que o kernel de backward seja lançado.
- **Level 4:** A saída é idêntica entre diferentes batch sizes? Expected: não bit a bit, porque a ordem de redução muda na aritmética de 16 bits; essa é uma questão de determinismo, não uma aproximação.

## Wrong answers

- "Ele descarta pesos de atenção pequenos para economizar trabalho." Nada é descartado; toda chave contribui por meio da soma corrente.
- "Ele só ajuda em contextos muito longos." Ele ajuda sempre que a atenção está limitada por memória, e a lição registra 2 a 4 vezes no acelerador anterior para comprimentos comuns.
- "Ele reduz os FLOPs da atenção." A aritmética é a mesma; a economia está no tráfego de memória.

## Taught in

A [lição de KV cache e Flash Attention](../../../phases/07-transformers-deep-dive/12-kv-cache-flash-attention/) explica o particionamento em blocos, a softmax corrente e a tabela de versões.
