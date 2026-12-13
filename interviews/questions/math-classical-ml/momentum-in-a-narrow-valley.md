---
id: momentum-in-a-narrow-valley
title: Por que o gradient descent ziguezagueia e o momentum não
card: math-classical-ml
kind: concept
level: 2
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [ml-depth, screen]
tags: [optimization, gradient-descent, momentum, learning-rate]
minutes: 8
lessons: [phases/01-math-foundations/08-optimization]
manuals: []
practice: [sgd-momentum]
cheatsheet: [calculus-optimization]
related: [math-classical-ml/reverse-mode-one-pass]
updated: 2026-11-03
---

Você minimiza a função de Rosenbrock a partir do ponto (-1, 1). O gradient descent simples rasteja pelo vale curvo e precisa de milhares de passos. A mesma execução com momentum chega muito antes. Explique o que o vale faz com a descida simples e o que o momentum muda.

## Short answer

Em um vale estreito o gradiente aponta através do vale, não ao longo dele, então cada passo simples salta de uma parede para a outra e faz pouco progresso em direção ao mínimo. O momentum mantém uma velocidade que soma gradientes passados. Os componentes transversais invertem o sinal e se cancelam, o componente longitudinal mantém seu sinal e se acumula, logo o caminho fica suave e rápido.

## Full answer

### A função

A função é (1 - x)^2 + 100 (y - x^2)^2. Seu mínimo está em (1, 1), no fundo de um vale curvo. O fator 100 torna as paredes do vale íngremes e o fundo quase plano, de modo que o gradiente é grande através do vale e pequeno ao longo dele.

### Descida simples

A atualização é w = w - lr vezes gradiente. O tamanho do passo é definido apenas pela taxa de aprendizado. Uma taxa de aprendizado grande o suficiente para avançar ao longo do fundo ultrapassa as paredes, e uma taxa pequena o suficiente para permanecer dentro das paredes rasteja pelo fundo. A lição executa isso com uma taxa de aprendizado de 0.0005 por 5000 passos e ainda vê progresso lento.

### Momentum

```text
v = beta * v + gradient
w = w - lr * v
```

A velocidade é uma soma exponencial de gradientes passados. Componentes que invertem o sinal a cada passo se cancelam dentro da soma. Componentes com sinal estável se somam e a bola rola mais rápido pelo fundo. A lição usa beta igual a 0.9, o que mantém aproximadamente os últimos dez gradientes em jogo. Um beta maior dá mais suavização e uma resposta mais lenta quando o vale faz curva.

### Aonde isso leva

O Adam vai um passo além e também divide o passo de cada peso pelo tamanho contínuo de seus gradientes, para que cada peso receba seu próprio tamanho de passo. Na execução de Rosenbrock na lição, Adam com taxa de aprendizado de 0.01 converge mais rápido, momentum segue um caminho mais suave e a descida simples fica para trás.

## Follow-ups

- **Level 2:** O que beta controla? Expected: quanto da velocidade passada sobrevive a cada passo; 0.9 mantém aproximadamente os últimos dez gradientes.
- **Level 3:** O momentum ultrapassa o mínimo e volta. Por quê? Expected: a velocidade carrega o ponto além do fundo quando o gradiente já mudou de sinal; um beta menor ou uma taxa de aprendizado com decaimento amortece isso.
- **Level 3:** Como esse ziguezague aparece em uma execução real de treino? Expected: a loss cai rápido e depois estabiliza em um platô enquanto os pesos oscilam; uma taxa de aprendizado menor ou momentum suaviza isso.
- **Level 4:** Por que o Adam ajuda no mesmo vale além do que o momentum faz? Expected: ele escala o passo de cada peso pelo inverso do tamanho contínuo de seu gradiente, então a direção íngreme dá passos pequenos e a direção plana dá passos grandes.

## Wrong answers

- "Aumente a taxa de aprendizado até que a descida simples se mova mais rápido." Um passo maior salta mais longe através do vale e diverge antes de acelerar a direção longitudinal.
- "Momentum é uma taxa de aprendizado maior." A velocidade cresce apenas onde os gradientes mantêm o sinal e se cancela onde invertem, o que uma taxa de aprendizado escalar não consegue fazer.
- "O vale é um mínimo local, então o otimizador está preso." O gradiente não é zero no fundo do vale. O ponto se move a cada passo, devagar.

## Taught in

A [lição de otimização](../../../phases/01-math-foundations/08-optimization/) constrói descida simples, momentum e Adam e os executa na função de Rosenbrock.
