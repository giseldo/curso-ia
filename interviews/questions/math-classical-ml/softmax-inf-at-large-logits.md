---
id: softmax-inf-at-large-logits
title: Uma cross-entropy que retorna inf em batches reais
card: math-classical-ml
kind: debug
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [numerical-stability, softmax, log-sum-exp, overflow]
minutes: 8
lessons: [phases/01-math-foundations/13-numerical-stability, phases/01-math-foundations/06-probability-and-distributions]
manuals: []
practice: [softmax-cross-entropy]
cheatsheet: [information-numerics]
related: [math-classical-ml/log-probs-instead-of-products, math-classical-ml/variance-of-large-numbers]
updated: 2026-11-03
---

Uma cross-entropy feita do zero passa nos testes unitários com logits pequenos. Em batches reais a loss volta como inf. Você imprime o batch e um vetor de logits é [100, 101, 102]. Explique a causa e a correção, e diga por que a correção não é uma aproximação.

## Short answer

A exponencial de 100 é cerca de 2.69 vezes 10 elevado a 43, muito além do máximo do float32 de cerca de 3.4 vezes 10 elevado a 38, portanto cada termo do denominador do softmax sofre overflow e a razão vira inf ou nan. Subtraia o maior logit de cada logit antes da exponencial. As probabilidades são idênticas em aritmética exata, e o maior termo agora é exp(0), que vale 1.

## Full answer

### De onde vem o inf

O softmax divide exp de um logit pela soma de exp de todos os logits. A função exp é a principal fonte de overflow em código de ML: exp(88.7) fica perto do limite do float32 e exp(89.0) já é inf. Para o vetor da pergunta cada termo sofre overflow, então a soma é inf, a razão é nan e o log disso é nan ou inf.

### O deslocamento

Seja c o maior logit. Multiplique numerador e denominador por exp(-c):

```text
softmax(x_i) = exp(x_i - c) / sum_j exp(x_j - c)
```

O fator exp(c) se cancela, logo o resultado é a mesma função. Após o deslocamento o maior expoente é exp(0) = 1, então nada pode sofrer overflow, e como um termo é igual a 1 a soma é pelo menos 1, logo o log da soma não pode chegar a menos infinito. Para o vetor da pergunta os logits deslocados são -2, -1 e 0, as exponenciais são 0.135, 0.368 e 1.000, e as probabilidades são 0.090, 0.245 e 0.665.

### Compute log-probabilidades primeiro

Não compute uma probabilidade para depois tirar o log dela. Compute a log-probabilidade diretamente a partir dos logits:

```text
log_softmax(x_i) = (x_i - c) - log(sum_j exp(x_j - c))
loss = -log_softmax(x_true)
```

Esse é o truque log-sum-exp. Uma loss de framework que recebe logits funde esses dois passos pelo mesmo motivo. O mesmo truque também salva o caso em que todos os logits são números negativos grandes: sem ele, toda exp sofre underflow para 0 e o log dá menos infinito.

## Follow-ups

- **Level 2:** Por que o deslocamento deixa as probabilidades inalteradas? Expected: o fator exp(c) aparece no numerador e no denominador e se cancela.
- **Level 2:** O que dá errado quando todo logit é muito negativo? Expected: toda exponencial sofre underflow para 0 e o log da soma é menos infinito; o mesmo deslocamento corrige porque o maior termo vira exp(0) = 1.
- **Level 3:** Por que computar a loss a partir de log-softmax em vez do log de um softmax? Expected: uma probabilidade que sofreu underflow para 0 tem log igual a menos infinito; log-softmax subtrai o log-sum-exp e nunca forma a probabilidade.
- **Level 3:** Uma função de loss de framework recebe logits, não probabilidades. Por quê? Expected: ela funde log-softmax e a log-verossimilhança negativa em um passo estável, para que o chamador não sofra overflow ou underflow na entrada.

## Wrong answers

- "Faça clamp de todo logit em 80 e siga em frente." Um clamp altera as probabilidades sempre que um logit o cruza. O deslocamento dá exatamente as mesmas probabilidades sem limite nos logits.
- "Mude para float64." Um expoente mais largo apenas move o ponto de overflow. Logits crescem durante o treino e vão ultrapassá-lo.
- "Adicione um epsilon pequeno dentro do log." O inf vem da exponencial, antes do log. Um epsilon não faz nada contra um denominador infinito.

## Taught in

A [lição de estabilidade numérica](../../../phases/01-math-foundations/13-numerical-stability/) deriva o truque log-sum-exp, e a [lição de probabilidade](../../../phases/01-math-foundations/06-probability-and-distributions/) constrói o softmax estável e o log-softmax.
