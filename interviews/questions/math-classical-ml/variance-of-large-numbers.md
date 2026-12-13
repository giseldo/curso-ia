---
id: variance-of-large-numbers
title: Uma variância que sai errada em valores grandes
card: math-classical-ml
kind: debug
level: 3
roles: [ai-data-engineer, applied-ai-engineer, inference-engineer]
rounds: [debugging, ml-depth]
tags: [numerical-stability, catastrophic-cancellation, float32, variance]
minutes: 10
lessons: [phases/01-math-foundations/13-numerical-stability]
manuals: []
practice: []
cheatsheet: [information-numerics]
related: [math-classical-ml/softmax-inf-at-large-logits, math-classical-ml/gradient-check-step-size]
updated: 2026-11-03
---

Um pipeline de features calcula a variância de uma coluna com a fórmula média de x ao quadrado menos o quadrado da média, em float32. Em uma coluna cujos valores ficam na casa de um milhão o resultado fica longe do valor verdadeiro e às vezes é negativo. Explique a causa e proponha um cálculo estável.

## Short answer

Os dois termos valem cerca de 10 elevado a 12 cada um e são quase iguais, e a diferença deles é a pequena variância verdadeira. Em float32 o espaçamento entre números vizinhos nessa magnitude é muito maior que a variância, portanto a subtração retorna ruído de arredondamento, que pode ser negativo. Calcule a variância a partir de valores centrados em vez disso: subtraia a média primeiro, ou use a atualização contínua que a lição chama de algoritmo de Welford.

## Full answer

### Cancelamento catastrófico

Quando dois números em ponto flutuante quase iguais são subtraídos, seus dígitos principais se cancelam e o erro de arredondamento de cada operando vira os dígitos principais do resultado. O pequeno exemplo da lição subtrai 1.0000001 e 1.0 em float32 e obtém um erro relativo de 19.2 por cento em uma única operação. A fórmula da variância faz isso em uma escala muito maior.

### Os números na pergunta

float32 mantém cerca de 7 dígitos decimais. Para valores perto de um milhão, x ao quadrado fica perto de 10 elevado a 12, e a lacuna entre números representáveis ali fica bem acima de 1. A variância verdadeira dos valores do exercício da lição, 1000000.0, 1000001.0 e 1000002.0, é 0.6667. Ambos os termos da fórmula arredondam para o valor representável mais próximo, e a diferença carrega o arredondamento, não a variância. Um resultado negativo é possível porque nada na fórmula impede o arredondamento de inverter o sinal.

### Uma fórmula que se sustenta

Centre primeiro, depois eleve ao quadrado:

```text
mean = sum(x) / n
variance = sum((x - mean)^2) / n
```

Os desvios são números pequenos, seus quadrados são pequenos e nenhum par de termos grandes quase iguais é subtraído. Para um fluxo de valores em que duas passagens pelos dados custam caro demais, a atualização de Welford mantém uma média contínua e uma soma contínua dos desvios ao quadrado, e atualiza ambas a cada novo valor. Ambas as abordagens dão um resultado próximo de 0.6667 para os valores do exercício onde a fórmula ingênua falha.

### A mesma forma em outros lugares

A lição lista os outros lugares em que esse padrão aparece: subtrair log-probabilidades quase iguais e uma diferença finita com um passo pequeno demais. A cura é a mesma toda vez: reorganize a aritmética para que os termos grandes quase iguais nunca sejam subtraídos.

## Follow-ups

- **Level 3:** Por que o resultado ingênuo pode ser negativo quando uma variância não pode? Expected: o resultado é ruído de arredondamento, e nada na fórmula limita o sinal do ruído.
- **Level 3:** float64 corrigiria o pipeline? Expected: ele move o problema para valores maiores, em torno de 10 elevado a 15 dígitos de precisão, mas as mesmas entradas escaladas para cima quebram de novo; a fórmula centrada corrige em qualquer escala.
- **Level 4:** A coluna chega como um stream e você não consegue mantê-la em memória para duas passagens. O que você faz? Expected: use a atualização de Welford, que mantém uma média contínua e uma soma contínua dos desvios ao quadrado em uma passagem.
- **Level 4:** Onde esse mesmo cancelamento se esconde dentro de uma camada de normalização? Expected: uma layer norm ou batch norm que calcula variância como média dos quadrados menos média ao quadrado em ativações com média grande; implementações centram primeiro por esse motivo.

## Wrong answers

- "A fórmula é álgebra correta, então o código deve ter um erro de digitação." A álgebra é exata e a aritmética não. Os dois termos estão corretos até cerca de 7 dígitos cada, e a variância vive abaixo disso.
- "Trunque o resultado em zero." Isso esconde o sinal e mantém a magnitude errada.
- "Divida a coluna por um milhão primeiro e multiplique a variância de volta." Escalar ajuda aqui, mas move a média, não o problema; uma coluna com média grande e dispersão minúscula ainda cancela. Centre primeiro.

## Taught in

A [lição de estabilidade numérica](../../../phases/01-math-foundations/13-numerical-stability/) explica como números quase iguais se cancelam e define essa variância como seu primeiro exercício.
