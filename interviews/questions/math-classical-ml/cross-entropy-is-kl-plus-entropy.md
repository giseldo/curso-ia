---
id: cross-entropy-is-kl-plus-entropy
title: Por que minimizar cross-entropy também minimiza KL
card: math-classical-ml
kind: concept
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, ai-data-engineer]
rounds: [ml-depth, screen]
tags: [information-theory, cross-entropy, kl-divergence, entropy]
minutes: 8
lessons: [phases/01-math-foundations/09-information-theory]
manuals: []
practice: [softmax-cross-entropy]
cheatsheet: [information-numerics]
related: [math-classical-ml/perplexity-from-cross-entropy, math-classical-ml/softmax-inf-at-large-logits]
updated: 2026-11-03
---

Seu classificador treina com uma loss de cross-entropy. Um revisor pergunta por que você não treina com a divergência KL entre os rótulos e as previsões. Explique como as duas quantidades se relacionam e o que mudaria, se é que algo mudaria, no treino.

## Short answer

A cross-entropy de P e Q é igual à entropia de P mais a divergência KL de P para Q. Os rótulos fixam P, portanto sua entropia é uma constante durante o treino, e os dois objetivos têm o mesmo gradiente. Com rótulos one-hot a entropia é zero e os dois números são iguais: menos o log da probabilidade prevista da classe verdadeira.

## Full answer

### As três quantidades

```text
H(P)     = - sum_x p(x) log p(x)             entropy of the true distribution
H(P, Q)  = - sum_x p(x) log q(x)             cross-entropy, P true, Q predicted
KL(P||Q) =   sum_x p(x) log (p(x) / q(x))    = H(P, Q) - H(P)
```

Entropia é a surpresa média de P sob seu próprio código. Cross-entropy é a surpresa média quando eventos de P são codificados com Q. KL é a surpresa extra, os bits desperdiçados ao codificar com Q em vez de P.

### Por que o otimizador não consegue diferenciá-las

O modelo controla Q. Os rótulos fixam P, logo H(P) é uma constante para cada amostra. O gradiente de uma constante é zero, portanto o gradiente de H(P, Q) e o gradiente de KL(P||Q) em relação ao modelo são iguais. Com um rótulo one-hot a soma tem um termo não nulo, H(P) é 0, e a loss é menos o log da probabilidade prevista da classe verdadeira.

### Quando os dois números diferem

Os valores diferem quando o alvo tem entropia positiva. Label smoothing transforma um alvo rígido em um suave, e o softmax de um professor em destilação já é suave desde o início. Então a cross-entropy não pode ficar abaixo de H(P), enquanto KL chega a 0 em uma correspondência perfeita. Os gradientes ainda são iguais, logo a escolha muda o número que você registra no log, não o modelo que você obtém.

### Dois fatos para dizer em voz alta

- KL não é simétrica. KL(P||Q) e KL(Q||P) ponderam a razão de logs por distribuições diferentes, portanto não é uma distância.
- O gradiente da cross-entropy em relação aos logits é a probabilidade prevista menos o alvo. Essa forma limpa é o motivo pelo qual ela faz par com softmax.

## Follow-ups

- **Level 2:** Por que KL não é uma distância? Expected: ela não é simétrica; cada direção pondera a razão de logs por uma distribuição diferente.
- **Level 3:** Com label smoothing a loss nunca chega a zero. Por quê? Expected: o alvo suave tem entropia positiva, e a cross-entropy é pelo menos a entropia do alvo; KL chegaria a zero em uma correspondência perfeita.
- **Level 3:** Derive a loss em relação a cada logit. Que forma você obtém? Expected: a probabilidade prevista menos o alvo, para cada classe.
- **Level 4:** Em destilação o alvo vem das probabilidades suaves de um professor. Qual dos dois números você registra no log? Expected: KL, porque a entropia do professor é um deslocamento constante por amostra que esconde quão próximo o aluno está; o gradiente é o mesmo de qualquer forma.

## Wrong answers

- "São objetivos diferentes e geram modelos diferentes." Eles diferem pela entropia dos rótulos, que não depende do modelo, logo os gradientes são iguais.
- "Cross-entropy é uma distância entre duas distribuições." Ela não é simétrica e não é zero quando as distribuições coincidem; ela é igual à entropia de P na coincidência.
- "KL é menor, então é uma loss melhor." KL é cross-entropy menos uma constante. O otimizador vê a mesma inclinação.

## Taught in

A [lição de teoria da informação](../../../phases/01-math-foundations/09-information-theory/) deriva entropia, cross-entropy e KL do zero e mostra as três visões da loss de classificação.
