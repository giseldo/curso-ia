---
id: perplexity-from-cross-entropy
title: Ler uma perplexidade a partir da cross-entropy média
card: math-classical-ml
kind: estimate
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [screen, ml-breadth]
tags: [information-theory, perplexity, cross-entropy, language-model]
minutes: 6
lessons: [phases/01-math-foundations/09-information-theory]
manuals: []
practice: []
cheatsheet: [information-numerics]
related: [math-classical-ml/cross-entropy-is-kl-plus-entropy, math-classical-ml/log-probs-instead-of-products]
updated: 2026-11-03
---

Um modelo de linguagem tem um vocabulário de V tokens. Em um texto reservado, sua cross-entropy média por token, medida em nats, é igual ao log natural de V. Estime a perplexidade e diga o que o número informa sobre o modelo.

## Short answer

Perplexidade corresponde à exponencial natural da entropia cruzada média, portanto aqui ela é igual a V. Em média o modelo está tão incerto quanto uma escolha uniforme sobre todo o vocabulário. Um modelo treinado deve ficar bem abaixo de V. A média sozinha não prova que o modelo não aprendeu nada, porque outras previsões por token podem dar a mesma média, então verifique as previsões por token e os dados.

## Full answer

### A definição

```text
perplexity = e ^ H(P, Q)    when the loss is in nats
perplexity = 2 ^ H(P, Q)    when the loss is in bits
```

As duas dão o mesmo número, porque 1 nat equivale a 1.4427 bits e a base da exponencial muda junto com a base do log. A perplexidade se lê como o número efetivo de escolhas igualmente prováveis entre as quais o modelo fica dividido a cada passo. Uma perplexidade de 50 significa que o modelo está, em média, tão confuso quanto se tivesse que escolher uniformemente entre 50 tokens.

### A estimativa

A loss é ln V. A exponencial de ln V é V. Logits uniformes sobre V tokens dão exatamente essa loss e exatamente essa perplexidade. Outras previsões por token podem dar a mesma média, logo esse número sozinho não prova que o modelo não aprendeu nada. Olhe para as previsões por token e para a distribuição dos dados antes de decidir. A lição dá uma escala: GPT-2 alcançou cerca de 30 em benchmarks comuns, e modelos modernos ficam em um dígito em domínios bem representados.

### Checagens antes de culpar o modelo

- O texto e o tokenizador devem corresponder à configuração de treino. Um tokenizador diferente altera a contagem de tokens e o vocabulário, e o número por token não é comparável.
- Uma perplexidade perto de V em um texto do mesmo domínio aponta para um bug: um fluxo de rótulos embaralhado, um mapeamento de vocabulário errado ou pesos que nunca foram carregados.

## Follow-ups

- **Level 2:** A loss é relatada em bits em vez de nats. O que muda? Expected: eleve 2 à loss em vez de e; a perplexidade é o mesmo número.
- **Level 2:** O que significa uma perplexidade de 50 em palavras? Expected: em média o modelo está tão incerto quanto uma escolha uniforme entre 50 tokens.
- **Level 3:** Dois modelos usam tokenizadores diferentes. Você pode comparar suas perplexidades? Expected: não diretamente; a contagem de tokens e o vocabulário diferem, então os números por token medem coisas diferentes.
- **Level 3:** Uma perplexidade igual a V aparece em texto do domínio após o treino. Do que você suspeita primeiro? Expected: um bug de pipeline, como rótulos que não se alinham às entradas ou pesos que não carregaram, porque o modelo não está melhor que o acaso.

## Wrong answers

- "Perplexidade igual a V significa que o modelo é perfeito." Um modelo perfeito tem perplexidade 1. V é o que um palpite uniforme obtém.
- "Divida a loss por V para obter a perplexidade." Perplexidade é a exponencial da loss, não uma razão.
- "Uma perplexidade menor em qualquer texto significa um modelo melhor." Apenas no mesmo texto com o mesmo tokenizador. Um texto ou vocabulário diferente move o número sem nenhuma mudança no modelo.

## Taught in

A [lição de teoria da informação](../../../phases/01-math-foundations/09-information-theory/) define perplexidade como a exponencial da cross-entropy e dá o caso uniforme como verificação.
