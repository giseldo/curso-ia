---
id: stacked-linear-layers-collapse
title: Dez camadas sem ativação são uma única camada
card: deep-learning
kind: concept
level: 1
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [screen, ml-breadth]
tags: [activation-functions, nonlinearity, linear-layers, depth]
minutes: 5
lessons: [phases/03-deep-learning-core/04-activation-functions]
manuals: []
practice: []
cheatsheet: [neural-net-basics]
related: [deep-learning/xor-needs-a-hidden-layer, deep-learning/sigmoid-gradient-after-ten-layers]
updated: 2026-11-03
---

Um engenheiro júnior remove todas as funções de ativação de uma rede de 10 camadas para deixá-la mais rápida e relata que o treino ainda roda e a loss ainda cai. O que ele construiu, e por que vai falhar em XOR ou em um dataset em espiral?

## Short answer

Duas camadas lineares se compõem em uma: W2 (W1 x + b1) + b2 é igual a (W2 W1) x + (W2 b1 + b2), que é uma única matriz e um único viés. Dez camadas lineares são uma camada linear com parâmetros extras e a mesma fronteira de decisão, um hiperplano. XOR e uma espiral precisam de uma fronteira curva, portanto a rede não consegue ajustá-los em nenhuma largura ou profundidade.

## Full answer

### A substituição

```text
h = W1 x + b1
y = W2 h + b2 = W2 W1 x + W2 b1 + b2 = A x + c
```

Produtos matriciais se compõem, logo uma pilha de mapas lineares é um único mapa linear. Repita a substituição e dez camadas colapsam em uma matriz A e um vetor c. Profundidade sem não-linearidade é uma ilusão: o modelo tem a capacidade de uma única camada linear, apenas custa mais caro para rodar.

### O que uma ativação muda

Insira uma função não linear g entre as camadas, de modo que h = g(W1 x + b1). A substituição falha, porque W2 g(W1 x + b1) + b2 não se reduz a A x + c. Cada camada extra com uma ativação adiciona capacidade representacional. É isso que permite a uma rede curvar sua fronteira ao redor de uma espiral ou separar os pontos do XOR.

### O que colocar de volta

Os padrões da lição: ReLU para um MLP simples ou uma CNN, GELU para um transformer, tanh dentro de células recorrentes. A camada de saída é o único lugar em que uma ativação ausente é correta: uma cabeça de regressão emite qualquer número real, uma cabeça binária usa sigmoide e uma cabeça multiclasse usa softmax.

### Por que a loss ainda caiu

Uma pilha de camadas lineares apenas encontra o melhor ajuste linear aos dados. Em XOR ou em uma espiral esse ajuste fica perto do acaso, mas é melhor que pesos aleatórios, então a loss se move. Uma loss em queda não é evidência de que o modelo consegue representar o alvo.

## Follow-ups

- **Level 1:** Qual camada tem permissão para não ter ativação? Expected: a camada de saída de um modelo de regressão, que deve produzir qualquer número real.
- **Level 2:** A rede linear profunda treina mais rápido que uma camada? Expected: não; ela computa a mesma função com mais parâmetros e mais multiplicações matriciais.
- **Level 2:** Qual ativação você colocaria de volta para um MLP simples e para um transformer? Expected: ReLU para o MLP e GELU para o transformer.
- **Level 3:** Por que o colapso não é prova de que profundidade é inútil? Expected: com uma não-linearidade entre camadas a substituição falha e cada camada adiciona capacidade; redes profundas ajustam as mesmas funções com menos parâmetros do que redes rasas e largas.

## Wrong answers

- "Dez camadas são mais profundas, então representam mais." Sem uma não-linearidade o produto das matrizes é uma matriz; profundidade não acrescenta nada.
- "Os vieses tornam a rede não linear." Um viés desloca o hiperplano; ele não o curva.
- "A loss caiu, então está aprendendo bem." Ela aprende o melhor ajuste linear, que para XOR ou uma espiral fica perto do acaso.

## Taught in

A [lição de funções de ativação](../../../phases/03-deep-learning-core/04-activation-functions/) prova o colapso e dá a ativação padrão para cada arquitetura.
