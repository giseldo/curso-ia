---
id: lora-parameter-count
title: Conte os parâmetros de um adaptador LoRA
card: post-training
kind: estimate
level: 1
roles: [applied-ai-engineer, inference-engineer]
rounds: [screen, ml-depth]
tags: [lora, rank, parameter-count, adapters]
minutes: 6
lessons: [phases/11-llm-engineering/08-fine-tuning-lora]
manuals: []
practice: [lora-forward]
cheatsheet: [lora-fine-tuning]
related: [post-training/qlora-on-one-gpu]
updated: 2026-11-03
---

Uma projeção de atenção no seu modelo é uma matriz quadrada com 4,096 linhas e 4,096 colunas. Você adiciona a ela um adaptador LoRA de rank 16. Quantos valores o adaptador treina e que parcela da matriz congelada isso representa? Depois diga o que muda quando você dobra o rank.

## Short answer

O adaptador são duas matrizes finas: A com 16 linhas e 4,096 colunas, e B com 4,096 linhas e 16 colunas. Cada uma contém 65,536 valores, então o adaptador treina 131,072 parâmetros. A matriz congelada contém 16,777,216, então o adaptador representa 0.78 por cento dela. Um rank dobrado dobra o adaptador, porque seu tamanho é linear no rank.

## Full answer

### A contagem

```text
y = W x + (alpha / r) B A x
A: r x d_in  = 16 x 4096 = 65,536
B: d_out x r = 4096 x 16 = 65,536
adapter      = 131,072
W            = 4096 x 4096 = 16,777,216
share        = 0.78 percent
```

### Por que tão poucos parâmetros funcionam

A atualização que o fine-tuning faz em uma matriz de pesos tem um rank intrínseco baixo. Um rank de 16 ou 32 captura a maior parte dela. A lição reporta o LoRA em rank 16 a cerca de um ponto do fine-tuning completo nos benchmarks que lista.

### A tabela de rank

| Rank | Parameters for one 4096 by 4096 matrix |
|---|---|
| 4 | 32,768 |
| 8 | 65,536 |
| 16 | 131,072 |
| 32 | 262,144 |
| 64 | 524,288 |

### Alpha

A escala `alpha / r` define o quanto a saída do adaptador conta. Com alpha igual ao rank, a escala é um; uma convenção comum define alpha como o dobro do rank. Alpha altera o tamanho de passo efetivo, não a contagem de parâmetros.

### Quais matrizes

A contagem acima é para uma matriz. Adaptadores nas projeções de query e value de cada camada são o ponto de partida usual. Adicionar as projeções de key e output e as camadas MLP eleva um pouco a qualidade e, na tabela 7B da lição, eleva a contagem de 9.4M para 37.7M.

## Follow-ups

- **Level 1:** Por que B começa em zero? Expected: o produto B A é então zero, de modo que o modelo parte do seu comportamento original e aprende a mudança passo a passo.
- **Level 2:** Como a contagem muda para uma matriz que não é quadrada? Expected: A é r pela largura de entrada e B é a altura de saída por r, então a contagem é r vezes a soma dos dois lados; ainda linear no rank.
- **Level 2:** Em que rank a vantagem de memória começa a desaparecer? Expected: a lição coloca o ponto de retornos decrescentes além de 64, onde a qualidade para de melhorar e os adaptadores deixam de ser pequenos.
- **Level 3:** Após o treino, como você remove o custo do segundo produto de matrizes na inferência? Expected: faça merge, calcule W mais alpha sobre r vezes B A uma vez e salve uma matriz completa do tamanho original.

## Wrong answers

- "O adaptador treina r ao quadrado parâmetros." Ele treina r vezes a soma dos dois lados da matriz; r ao quadrado seria um bloco minúsculo, não as duas matrizes finas.
- "Dobrar o rank dobra a qualidade." O ganho achata rápido; a lição encontra o rank 16 a cerca de um ponto do fine-tuning completo e pouco ganho além de 64.
- "Alpha adiciona parâmetros." Alpha é um escalar fixo na saída do adaptador; ele muda o tamanho de passo efetivo, não a contagem.

## Taught in

A [lição de LoRA](../../../phases/11-llm-engineering/08-fine-tuning-lora/) conta os parâmetros do adaptador e constrói a camada em PyTorch.
