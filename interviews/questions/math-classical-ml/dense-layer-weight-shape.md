---
id: dense-layer-weight-shape
title: Ler um erro de shape em uma camada densa
card: math-classical-ml
kind: concept
level: 1
roles: [ai-data-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [screen, ml-breadth]
tags: [linear-algebra, matrix-multiply, shapes, broadcasting]
minutes: 5
lessons: [phases/01-math-foundations/02-vectors-matrices-operations]
manuals: []
practice: []
cheatsheet: [linear-algebra]
related: [math-classical-ml/elementwise-or-matmul]
updated: 2026-11-03
---

Um colega constrói uma camada densa que recebe 784 entradas e produz 128 saídas. O primeiro passo forward para com um erro de shape. De quais dimensões a matriz de pesos precisa e como você lê um erro como esse?

## Short answer

A matriz é 128 por 784: uma linha para cada saída e uma coluna para cada entrada. Um produto matricial exige que os tamanhos internos concordem, portanto uma matriz 128 por 784 vezes uma entrada 784 por 1 dá uma saída 128 por 1. Um erro significa que os tamanhos internos diferem, e a correção começa escrevendo no papel os shapes de cada operando.

## Full answer

### A regra

O produto de uma matriz m por n e uma matriz n por p resulta em uma matriz m por p. Os tamanhos internos, ambos n, devem concordar. Para a camada da pergunta:

```text
(128 x 784) @ (784 x 1) = (128 x 1)
  weights       input       output
```

As linhas da matriz de pesos contam as saídas. As colunas contam as entradas. Cada saída é o produto escalar de uma linha de pesos pelo vetor de entrada inteiro.

### O viés

O viés guarda um valor para cada saída. Armazene-o como uma coluna 128 por 1, como faz a lição, para que ele se some ao resultado 128 por 1 elemento a elemento. Um array plano de 128 valores contra uma coluna 128 por 1 sofre broadcasting para 128 por 128 sem erro. Quando a camada roda em um batch, o viés tem menos dimensões que a saída, e o broadcasting o repete pelo batch. O broadcasting só estica uma dimensão de tamanho 1, então nunca corrige um 784 contra um 128.

### Como ler o erro

1. Escreva o shape de cada operando ao lado da operação.
2. Encontre a operação cujos tamanhos internos não batem. Essa é a linha quebrada.
3. Decida qual lado está errado. Uma matriz de pesos transposta, uma entrada armazenada como linha em vez de coluna e uma dimensão de batch ausente geram cada um um par diferente de números na mensagem.

A lição faz a mesma verificação para uma rede de duas camadas: a primeira matriz é 4 por 3 e a segunda é 2 por 4, então uma entrada 3 por 1 dá um vetor oculto 4 por 1 e uma saída 2 por 1.

## Follow-ups

- **Level 1:** Qual shape o viés tem? Expected: um valor para cada saída, logo 128 valores, armazenados como uma coluna 128 por 1 para que se some a cada coluna de saída.
- **Level 2:** Um batch de entradas chega como linhas em vez de colunas. O que muda? Expected: a ordem do produto muda, então a matriz do batch vezes os pesos transpostos dá uma linha de saída para cada entrada.
- **Level 2:** Por que uma transposta aparece no passo backward? Expected: o gradiente para a entrada precisa da matriz de pesos com suas linhas e colunas trocadas, para que os shapes concordem na direção reversa.
- **Level 3:** Como o broadcasting esconde um bug de shape? Expected: uma dimensão de tamanho 1 é esticada para caber, então um shape errado pode rodar sem erro e gerar valores errados. Uma asserção no shape pega isso.

## Wrong answers

- "A matriz de pesos é 784 por 128 porque as entradas vêm primeiro." Com uma entrada em coluna a matriz precisa de 128 linhas e 784 colunas. A ordem do produto decide qual forma está certa, não a ordem em que você nomeia os tamanhos.
- "Shapes não importam, o framework corrige." O broadcasting repete apenas uma dimensão de tamanho 1. Um tamanho interno 784 contra 128 é um erro, ou um resultado silenciosamente errado após um reshape.
- "Transponha as coisas até o código rodar." Uma transposição que faz o código rodar pode multiplicar os pares errados de números. Escreva os shapes primeiro e então mude o que está errado.

## Taught in

A [lição de vetores e matrizes](../../../phases/01-math-foundations/02-vectors-matrices-operations/) dá a regra de shape e constrói uma camada densa a partir de uma classe Matrix.
