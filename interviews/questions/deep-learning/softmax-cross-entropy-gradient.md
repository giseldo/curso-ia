---
id: softmax-cross-entropy-gradient
title: Três linhas que diferenciam a loss de cross-entropy
card: deep-learning
kind: code-reading
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [coding, ml-depth]
tags: [cross-entropy, softmax, gradient, loss-functions]
minutes: 8
lessons: [phases/03-deep-learning-core/05-loss-functions]
manuals: []
practice: [softmax-cross-entropy]
cheatsheet: [deep-learning-training]
related: [deep-learning/mse-predicts-half-for-everything, deep-learning/loss-stuck-at-log-classes]
updated: 2026-11-03
---

Esta função afirma retornar, para cada logit, a derivada da loss de cross-entropy.

```python
def cce_gradient(logits, target_index):
    probs = softmax(logits)
    grads = list(probs)
    grads[target_index] -= 1.0
    return grads
```

Explique por que três linhas bastam. Depois descreva o vetor de gradiente quando o modelo está seguro e certo, e quando está seguro e errado.

## Short answer

Para softmax seguido de cross-entropy em um alvo one-hot, a derivada da loss em relação ao logit i é a probabilidade prevista da classe i menos o alvo da classe i. A função copia as probabilidades e subtrai 1 na classe verdadeira, que é esse vetor. Quando o modelo está confiante e certo, cada entrada fica perto de zero. Quando está confiante e errado, a entrada na classe verdadeira fica perto de menos 1 e a entrada na classe escolhida fica perto de mais 1.

## Full answer

### Por que a forma é tão simples

A loss é menos o log da probabilidade da classe verdadeira, e essa probabilidade é exp do logit verdadeiro sobre a soma de exp de todos os logits. Derive em relação ao logit i: o log do denominador contribui mais p_i para todo i, e o log do numerador contribui menos 1 apenas para a classe verdadeira. A derivada do softmax sozinha é uma matriz cheia; combinada com o log ela colapsa para p menos o alvo one-hot. A frase da lição é que softmax e cross-entropy são pareados de propósito.

### Lendo o vetor

- Confiante e certo: p na classe verdadeira está perto de 1, então essa entrada fica perto de 0, e todo outro p fica perto de 0. Quase nenhuma atualização.
- Confiante e errado: p na classe verdadeira está perto de 0, então essa entrada fica perto de menos 1; a classe escolhida tem p perto de 1 e uma entrada perto de mais 1. Uma atualização grande que reduz o logit escolhido e eleva o verdadeiro.
- As entradas somam zero, porque as probabilidades somam 1 e o alvo one-hot também soma 1. Essa é uma verificação rápida para uma versão escrita à mão.

### Do que as três linhas dependem

A chamada softmax precisa ser a versão estável, com o maior logit subtraído antes da exponencial, ou logits grandes dão inf. Um framework funde log-softmax e a log-verossimilhança negativa em uma única loss que recebe logits, pelo mesmo motivo; a regra da lição é chamar essa loss fundida em vez de um softmax seguido de um log separado.

### Com label smoothing

Substitua o alvo one-hot pelo vetor suavizado: com alpha de 0.1 em dez classes a classe verdadeira recebe 0.91 e as outras 0.01. O gradiente é p menos esse vetor, logo chega a zero em 0.91, não em 1.0, o que impede os logits de correrem para o infinito.

## Follow-ups

- **Level 2:** Quanto soma o vetor de gradiente? Expected: zero; as probabilidades somam 1 e o alvo one-hot soma 1.
- **Level 2:** Por que parear softmax com cross-entropy em vez de erro quadrático? Expected: o log desfaz a exponencial, portanto o gradiente é linear no erro e nunca achata.
- **Level 3:** Como o gradiente muda com label smoothing de 0.1 em dez classes? Expected: o alvo vira 0.91 na classe verdadeira e 0.01 nas demais, então o gradiente é p menos esse vetor e chega a zero em 0.91, não em 1.0.
- **Level 3:** Um framework oferece uma loss sobre logits e uma loss sobre log-probabilidades. Qual você chama? Expected: a sobre logits, que funde log-softmax e a log-verossimilhança negativa em um passo numericamente estável.

## Wrong answers

- "O gradiente é menos 1 sobre p na classe verdadeira, como na cross-entropy binária." Essa é a derivada em relação à probabilidade; através do softmax, a derivada em relação ao logit é p menos o alvo.
- "Apenas a classe verdadeira tem gradiente, porque só ela aparece na loss." Todo logit aparece no denominador do softmax, portanto todo logit recebe seu p como gradiente.
- "Divida pelo número de classes." O gradiente por amostra é p menos o alvo; tirar a média sobre um batch divide pelo tamanho do batch, não pela contagem de classes.

## Taught in

A [lição de funções de loss](../../../phases/03-deep-learning-core/05-loss-functions/) escreve essa função e explica por que o pareamento simplifica.
