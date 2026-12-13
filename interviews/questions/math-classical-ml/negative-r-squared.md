---
id: negative-r-squared
title: Um R-quadrado abaixo de zero no conjunto de teste
card: math-classical-ml
kind: concept
level: 1
roles: [ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [screen, ml-breadth]
tags: [regression, r-squared, metrics, baseline]
minutes: 5
lessons: [phases/02-ml-fundamentals/02-linear-regression, phases/02-ml-fundamentals/09-model-evaluation]
manuals: []
practice: [gradient-descent-linear-regression]
cheatsheet: [classical-ml]
related: [math-classical-ml/scaler-fit-before-split]
updated: 2026-11-03
---

Um relatório de regressão mostra um R-quadrado negativo no conjunto de teste. Um colega diz que o código da métrica deve estar quebrado, porque o R-quadrado vive entre 0 e 1. Como você responde?

## Short answer

O R-quadrado é um menos a razão entre a soma dos quadrados dos resíduos e a soma total dos quadrados em torno da média. Ele vale 1 para um ajuste perfeito, 0 para um modelo que apenas prevê a média, e fica abaixo de zero quando o modelo se sai pior do que essa constante. Um valor negativo é um resultado real e diz que o modelo ajustado piora as coisas nesses dados.

## Full answer

### A fórmula

```text
R-squared = 1 - SS_res / SS_tot
SS_res = sum of (y_true - y_pred)^2
SS_tot = sum of (y_true - y_mean)^2
```

A soma total dos quadrados é o erro do modelo mais simples: prever a média sempre. Quando os resíduos do modelo são maiores que isso, a razão fica acima de 1 e a métrica fica negativa. Não há limite inferior.

### Como acontece em um conjunto de teste

O modelo foi ajustado no conjunto de treino. No conjunto de teste, um modelo que sofreu overfitting nos dados de treino, ou dados cuja distribuição mudou, pode gerar previsões mais distantes dos alvos do que a média de teste. A lição de avaliação imprime uma referência que prevê sempre a média ao lado do modelo por esse motivo, e um modelo precisa superá-la. Essa linha de base usa a média dos alvos de treino. Ela pontua perto de 0 apenas quando a média de teste está próxima da média de treino, e abaixo de 0 quando as duas médias diferem.

### O que fazer com o número

1. Compare com o R-quadrado de treino. Um valor alto no treino e negativo no teste aponta para overfitting ou mudança de distribuição entre os dois conjuntos.
2. Verifique o split. Uma série temporal embaralhada antes do split, ou um scaler ajustado em todos os dados, gera um par de números muito diferente.
3. Relate RMSE e MAE ao lado dele. RMSE está nas unidades do alvo. R-quadrado é uma fração adimensional da variância. Cada um responde a uma pergunta diferente.

## Follow-ups

- **Level 1:** Qual valor um modelo que prevê a média de treino obtém no conjunto de teste? Expected: perto de 0 quando a média de teste é próxima da média de treino, porque as somas residual e total são quase iguais; abaixo de 0 quando as duas médias diferem.
- **Level 2:** O R-quadrado de treino é alto e o valor de teste é negativo. O que a diferença diz? Expected: o modelo ajustou os dados de treino e não transfere; suspeite de overfitting ou de uma mudança entre os conjuntos.
- **Level 2:** Por que relatar R-quadrado ao lado de RMSE? Expected: RMSE está nas unidades do alvo e mostra o tamanho de um erro típico; R-quadrado é uma fração da variância e não tem unidades.
- **Level 3:** O alvo tem cauda pesada. O que mais você verifica? Expected: MAE ao lado de MSE, porque erros ao quadrado deixam alguns outliers dominarem tanto o MSE quanto o R-quadrado.

## Wrong answers

- "R-quadrado não pode ser negativo, então o código tem um bug." A fórmula não tem limite inferior. Um modelo que prevê pior que a média dá um valor negativo.
- "Negativo significa que a inclinação é negativa." O R-quadrado compara resíduos com a variância em torno da média. Ele não carrega sinal de inclinação.
- "Trunque para zero no relatório." Isso esconde o fato de que a média bateria o modelo.

## Taught in

A [lição de regressão linear](../../../phases/02-ml-fundamentals/02-linear-regression/) define o R-quadrado, e a [lição de avaliação de modelos](../../../phases/02-ml-fundamentals/09-model-evaluation/) compara um modelo com a linha de base pela média.
