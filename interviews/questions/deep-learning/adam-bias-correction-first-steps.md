---
id: adam-bias-correction-first-steps
title: O que a correção de viés do Adam faz nos primeiros passos
card: deep-learning
kind: concept
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [ml-depth, screen]
tags: [optimizers, adam, bias-correction, learning-rate]
minutes: 8
lessons: [phases/03-deep-learning-core/06-optimizers]
manuals: []
practice: [adam-step]
cheatsheet: [optimizers-schedules]
related: [deep-learning/adamw-not-adam-plus-l2, deep-learning/warmup-before-the-peak-rate]
updated: 2026-11-03
---

O Adam mantém médias móveis do gradiente e de seu quadrado, e divide cada uma por um menos beta elevado a t antes da atualização. Um colega apaga essas duas divisões para simplificar o código. O que muda nos primeiros passos do treino, e quando a mudança para de importar?

## Short answer

Ambas as médias começam em zero, então no passo um o primeiro momento é apenas (1 - beta1) vezes o gradiente, um décimo dele com beta1 em 0.9, e o segundo momento é um milésimo do gradiente ao quadrado com beta2 em 0.999. As divisões reescalam ambos para estimativas não enviesadas. Sem elas a raiz quadrada do segundo momento encolhe mais que o primeiro momento, logo a razão e o passo saem grandes demais enquanto as médias aquecem. O fator do primeiro momento fica perto de 1 após cerca de 50 passos, mas o fator do segundo momento, 1 - 0.999 elevado a t, permanece bem abaixo de 1 por milhares de passos, então sem a divisão o passo continua grande demais por todo esse tempo.

## Full answer

### As duas médias

```text
m = beta1 * m + (1 - beta1) * g        first moment, the mean gradient
v = beta2 * v + (1 - beta2) * g^2      second moment, the mean squared gradient
m_hat = m / (1 - beta1^t)
v_hat = v / (1 - beta2^t)
w = w - lr * m_hat / (sqrt(v_hat) + eps)
```

O primeiro momento é momentum: com beta1 em 0.9 ele faz a média de aproximadamente os últimos dez gradientes, a partir de 1 sobre (1 - 0.9). O segundo momento define um tamanho de passo por parâmetro: um peso com gradientes grandes é dividido por um número grande e se move menos, um peso com gradientes pequenos se move mais.

### Por que as médias começam erradas

No passo um, m é 0.1 vezes o gradiente. A média não aqueceu, e a lição chama isso de dez vezes pequeno demais. O mesmo vale para v com um fator de 0.001. Dividir m por (1 - 0.9) no passo um devolve o gradiente. No passo 100 o fator (1 - 0.9 elevado a 100) é cerca de 1.0, então a correção desaparece. A regra da lição para o primeiro momento: importa nos primeiros 10 passos mais ou menos e é irrelevante após 50. O segundo momento é mais lento. Com beta2 em 0.999 seu fator se aproxima de 1 apenas após milhares de passos, logo sua correção dura muito mais.

### O que a exclusão faz

Os dois momentos são encolhidos por fatores diferentes, e a atualização toma a razão deles após uma raiz quadrada. O primeiro momento é encolhido por 0.1. O segundo momento é encolhido por 0.001, e sua raiz quadrada por menos de 0.1, portanto o denominador fica pequeno demais e o passo fica grande demais. As primeiras atualizações dão passos exagerados sobre estatísticas construídas com um ou dois gradientes. O sintoma é uma loss que salta nos primeiros passos e uma execução que às vezes diverge antes de estabilizar.

### O que mais protege os primeiros passos

O warmup, uma taxa de aprendizado pequena que sobe ao longo dos primeiros passos, protege o mesmo período por um motivo diferente: a correção conserta a escala das médias, não o ruído delas. O conselho da lição sobre ajuste: mude a taxa de aprendizado primeiro, depois beta2, quase nunca beta1 ou epsilon.

## Follow-ups

- **Level 2:** O que o primeiro momento estima e o que o segundo estima? Expected: a média móvel do gradiente, que é momentum, e a média móvel do gradiente ao quadrado, que define um tamanho de passo por parâmetro.
- **Level 2:** Com beta1 em 0.9, de quantos gradientes passados o primeiro momento faz a média aproximadamente? Expected: cerca de dez, a partir de 1 sobre (1 - 0.9).
- **Level 3:** Por que o Adam ainda precisa de warmup se existe correção de viés? Expected: a correção conserta a escala das médias, não o ruído delas; poucos passos de estatística são uma estimativa ruim, então uma taxa de aprendizado inicial pequena limita o dano.
- **Level 3:** Qual hiperparâmetro do Adam você muda primeiro quando o treino está instável? Expected: a taxa de aprendizado, depois beta2; quase nunca beta1 ou epsilon.

## Wrong answers

- "A divisão é um termo de segurança numérica como epsilon." Epsilon protege contra denominador zero; a divisão por um menos beta elevado a t corrige a inicialização em zero das médias.
- "Sem ela os primeiros passos ficam pequenos demais, então o treino fica apenas mais lento." A raiz quadrada do segundo momento encolhe mais que o primeiro momento, logo a razão e o passo saem grandes demais.
- "Ambas as correções param de importar após cerca de 50 passos." Isso vale apenas para o primeiro momento. Com beta2 em 0.999 o fator do segundo momento permanece bem abaixo de 1 por milhares de passos.

## Taught in

A [lição de otimizadores](../../../phases/03-deep-learning-core/06-optimizers/) constrói o Adam do zero e resolve o exemplo do passo um.
