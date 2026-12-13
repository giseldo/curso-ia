---
id: log-probs-instead-of-products
title: Uma pontuação de frase que sai exatamente como zero
card: math-classical-ml
kind: concept
level: 1
roles: [applied-ai-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [screen, ml-breadth]
tags: [probability, log-probability, underflow, cross-entropy]
minutes: 5
lessons: [phases/01-math-foundations/06-probability-and-distributions]
manuals: []
practice: []
cheatsheet: [probability-statistics]
related: [math-classical-ml/softmax-inf-at-large-logits]
updated: 2026-11-03
---

Um modelo de linguagem pontua uma frase como o produto da probabilidade de cada palavra. Para frases longas a pontuação é exatamente zero, e duas frases longas não podem mais ser comparadas. O que deu errado e o que você computa no lugar?

## Short answer

O produto de muitas probabilidades pequenas sofre underflow para zero em ponto flutuante. Some as log-probabilidades em vez disso, e a soma permanece um número negativo finito. Uma soma mais negativa significa uma frase menos provável, e a ordem das frases fica inalterada.

## Full answer

### Por que o produto morre

Cada palavra tem uma probabilidade abaixo de 1, muitas vezes bem abaixo. A lição mostra o produto caindo para 0.0 após cerca de 30 termos. Uma vez que o produto é zero, toda frase mais longa recebe a mesma pontuação, e uma comparação entre elas perde o sentido.

### O que o log faz

O log transforma um produto em uma soma: log(a vezes b) é igual a log(a) mais log(b). Cada termo é no máximo 0, porque cada probabilidade é no máximo 1, logo a soma é um número negativo que cresce em magnitude com o comprimento da frase mas nunca sofre underflow. A lição dá o caso extremo: 50 palavras com probabilidade 0.01 cada têm uma probabilidade bruta de 10 elevado a menos 100, e uma log-probabilidade de cerca de menos 230.26.

### Onde você já usa isso

A perda de cross-entropy equivale à log-probabilidade negativa da classe correta. Treinar um classificador ou um modelo de linguagem já funciona no espaço log. Log-softmax calcula as log-probabilidades diretamente dos logits, de modo que as probabilidades minúsculas nunca são formadas.

### Comparando frases

Uma frase mais longa tem uma soma mais negativa mesmo quando toda palavra é provável. Para comparar uma frase curta com uma longa, divida pela contagem de tokens, ou relate a perplexidade, que é a exponencial da log-probabilidade negativa média.

## Follow-ups

- **Level 1:** Por que toda log-probabilidade é zero ou negativa? Expected: uma probabilidade está entre 0 e 1, e o log de tal número é no máximo 0.
- **Level 2:** Como comparar duas frases de comprimentos diferentes? Expected: compare a log-probabilidade média por token, ou a perplexidade, não a soma bruta.
- **Level 2:** Onde isso aparece em uma função de loss? Expected: cross-entropy é a log-probabilidade negativa da classe correta, portanto o treino já roda no espaço log.
- **Level 3:** Como obter log-probabilidades a partir de logits sem formar as probabilidades primeiro? Expected: log-softmax, que subtrai o log-sum-exp dos logits de cada logit.

## Wrong answers

- "Use um tipo float mais largo e o produto ficará bem." Um formato mais largo apenas desloca o ponto de underflow. Cinquenta palavras com probabilidade 0.01 dão 10 elevado a menos 100, e uma frase mais longa empurra ainda mais para baixo.
- "Multiplique as probabilidades e tire o log no final." O produto já é zero antes do log, e o log de zero é menos infinito.
- "Faça clipping de cada probabilidade para um valor mínimo." Isso altera a pontuação de toda palavra rara e ainda sofre underflow para uma frase longa o suficiente.

## Taught in

A [lição de probabilidade](../../../phases/01-math-foundations/06-probability-and-distributions/) mostra o underflow, as regras de log e a função log-softmax.
