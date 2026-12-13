---
id: xor-needs-a-hidden-layer
title: Por que um único perceptron nunca aprende XOR
card: deep-learning
kind: concept
level: 1
roles: [applied-ai-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [screen, ml-breadth]
tags: [perceptron, xor, linear-separability, hidden-layer]
minutes: 5
lessons: [phases/03-deep-learning-core/01-the-perceptron, phases/03-deep-learning-core/02-multi-layer-networks]
manuals: []
practice: [train-xor-mlp]
cheatsheet: [neural-net-basics]
related: [deep-learning/stacked-linear-layers-collapse, deep-learning/weight-matrix-rows-and-columns]
updated: 2026-11-03
---

Um único perceptron aprende as portas AND e OR em poucas épocas. Na porta XOR ele nunca converge, mesmo após 1000 épocas. Por que não, e qual é a menor mudança no modelo que torna XOR aprendível?

## Short answer

Um perceptron faz uma soma ponderada, soma um viés e aplica um limiar, portanto sua fronteira de decisão é uma linha reta. AND e OR colocam seus uns de um lado de uma reta. XOR coloca os uns em (0, 1) e (1, 0) e os zeros em (0, 0) e (1, 1), e nenhuma reta única separa esses dois pares. Adicione uma camada oculta: dois neurônios que computam OR e NAND, e um neurônio de saída que faz AND deles, dão XOR exatamente.

## Full answer

### O que um perceptron consegue desenhar

A saída é 1 quando w1 x1 + w2 x2 + b é pelo menos 0 e 0 caso contrário. O conjunto de pontos onde a soma vale 0 é uma reta, e o treino move essa reta. A regra de aprendizado é simples: quando uma previsão está errada, some a taxa de aprendizado vezes o erro vezes a entrada a cada peso, e o erro ao viés. Quando a previsão está certa, o erro é 0 e nada se move. Em um conjunto linearmente separável isso encontra uma reta separadora. Em XOR não existe nenhuma, então os pesos continuam mudando para sempre. A execução da lição com 1000 épocas relata que não convergiu.

### A correção

XOR é igual a (x1 OR x2) AND NOT (x1 AND x2). Três perceptrons em duas camadas computam isso:

```text
OR neuron:    weights [1.0, 1.0],   bias -0.5
NAND neuron:  weights [-1.0, -1.0], bias 1.5
AND neuron:   weights [1.0, 1.0],   bias -1.5   on the two hidden outputs
```

A primeira camada transforma os quatro pontos de entrada em novas features. Nesse espaço de features as duas classes são separáveis, e o neurônio de saída desenha uma reta ali.

### De conectado à mão para aprendido

A função degrau não tem gradiente útil, então os pesos ocultos não podem ser aprendidos por backpropagation. Substitua-a por uma sigmoide, que é suave, e a mesma forma 2-2-1 aprende XOR a partir de pesos aleatórios. A lição de multicamadas mostra a versão sigmoide conectada à mão, com pesos de 20 e -20 e vieses de -10, 30 e -30, onde os pesos grandes fazem a sigmoide agir como um degrau. Esse é o ponto em que um perceptron se torna uma rede neural.

## Follow-ups

- **Level 1:** O que a regra de aprendizado faz após um acerto? Expected: o erro é 0, então nenhum peso muda.
- **Level 2:** Por que a função degrau bloqueia o aprendizado na versão de duas camadas? Expected: ela não tem gradiente útil, logo o backpropagation não consegue atribuir culpa aos pesos ocultos; a sigmoide é suave e tem gradiente em todo lugar.
- **Level 2:** Por que pesos de 20 e -20 funcionam na versão sigmoide? Expected: pesos grandes fazem a sigmoide agir como um degrau, então cada neurônio oculto é um OR ou NAND nítido.
- **Level 3:** Uma função de maioria de três entradas é linearmente separável? Expected: sim; saída 1 quando pelo menos duas entradas são 1 é um semiespaço, então um perceptron a aprende.

## Wrong answers

- "Treine por mais tempo ou aumente a taxa de aprendizado." Nenhuma reta separa os pontos de XOR, logo nenhum número de épocas encontra uma.
- "Adicione mais entradas ou mais neurônios na mesma camada." Uma camada única mais larga ainda desenha uma única reta através do mesmo plano.
- "Uma camada oculta sem ativação resolve." Duas camadas lineares se compõem em um mapa linear, que é uma reta de novo. A camada oculta precisa de uma não-linearidade.

## Taught in

A [lição do perceptron](../../../phases/03-deep-learning-core/01-the-perceptron/) mostra a falha em XOR e a solução de três portas, e a [lição de redes multicamadas](../../../phases/03-deep-learning-core/02-multi-layer-networks/) constrói a versão sigmoide.
