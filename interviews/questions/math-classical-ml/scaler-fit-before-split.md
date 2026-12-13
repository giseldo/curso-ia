---
id: scaler-fit-before-split
title: Uma pontuação de teste que a produção nunca alcança
card: math-classical-ml
kind: debug
level: 2
roles: [ai-data-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [debugging, ml-breadth]
tags: [data-leakage, train-test-split, cross-validation, preprocessing]
minutes: 8
lessons: [phases/02-ml-fundamentals/09-model-evaluation]
manuals: []
practice: []
cheatsheet: [classical-ml]
related: [math-classical-ml/negative-r-squared, math-classical-ml/compare-two-models-with-folds]
updated: 2026-11-03
---

Um colega padroniza a tabela inteira com um scaler, depois divide em linhas de treino, validação e teste, e relata uma pontuação de teste. Em produção a pontuação fica bem abaixo desse número. Nomeie a falha no pipeline e descreva uma configuração em que o número de teste preveja a produção.

## Short answer

O scaler viu as linhas de teste, portanto a média e o desvio padrão levaram informação do conjunto de teste para o treino. Isso é vazamento de dados, e torna a pontuação relatada otimista. Divida primeiro, ajuste cada etapa de pré-processamento apenas nas linhas de treino e aplique a transformação ajustada aos outros dois conjuntos.

## Full answer

### O que vazou

A padronização subtrai uma média e divide por um desvio padrão. Ambos são estatísticas das linhas que o scaler viu. Quando essas linhas incluem o conjunto de teste, os dados de treino foram moldados pelos dados de teste. A lição de avaliação nomeia isso como seu primeiro exemplo de vazamento, ao lado de outros dois que se escondem atrás do mesmo hábito: linhas futuras em uma série temporal embaralhada antes do split, e uma feature computada a partir do alvo.

### Os três conjuntos e seus papéis

| Conjunto | Proporção | Papel |
|---|---|---|
| Treino | 60-70 por cento | o modelo se ajusta a essas linhas |
| Validação | 15-20 por cento | escolher hiperparâmetros e modelos |
| Teste | 15-20 por cento | relatar a pontuação final, uma vez |

O conjunto de teste é uma garantia reservada. Depois que você olha para a pontuação dele e altera o modelo, ele vira um segundo conjunto de validação, e sua pontuação não prevê mais dados não vistos.

### Um pipeline que se sustenta

1. Divida antes que qualquer estatística seja computada. Para uma série temporal, divida por tempo.
2. Ajuste o scaler, o codificador e qualquer imputação nas linhas de treino. Transforme as outras linhas com esses valores ajustados.
3. Dentro da validação cruzada, repita o ajuste dentro de cada fold de treino. Uma transformação ajustada em todas as linhas antes dos folds vaza através de todos os folds.
4. Use uma divisão estratificada quando as classes forem desbalanceadas, para que cada fold mantenha a proporção das classes.
5. Verifique se há linhas duplicadas entre as divisões.
6. Toque o conjunto de teste uma vez, no final.

## Follow-ups

- **Level 2:** Como a mesma falha aparece nos folds de validação cruzada? Expected: uma transformação ajustada em todas as linhas antes dos folds vaza através de todos os folds; ajuste-a dentro de cada fold de treino.
- **Level 2:** Por que ler a pontuação de teste muitas vezes também a infla? Expected: cada mudança após uma olhada ajusta o conjunto de teste, então ele se torna um segundo conjunto de validação.
- **Level 3:** Os dados têm um eixo temporal. O que muda na divisão? Expected: divida por tempo, para que o modelo nunca treine em linhas posteriores às que ele prevê; uma divisão embaralhada deixa linhas futuras entrarem no treino.
- **Level 4:** Como ajustar hiperparâmetros e ainda relatar um número honesto? Expected: validação cruzada aninhada com um loop interno para ajuste e um loop externo para a estimativa, ou um conjunto de validação para ajuste e um conjunto de teste usado uma vez.

## Wrong answers

- "Escalonamento é uma transformação inofensiva, então a ordem não importa." A média e o desvio padrão são estatísticas dos dados. Ajustá-los nas linhas de teste move informação do teste para o treino.
- "Um vazamento desse tamanho não move muito a pontuação." O tamanho é desconhecido até que você o remova, e outros vazamentos, como uma feature derivada do alvo, se escondem atrás do mesmo hábito.
- "Execute o conjunto de teste após cada mudança por segurança." Cada olhada e mudança ajusta o conjunto de teste, e o número para de prever a produção.

## Taught in

A [lição de avaliação de modelos](../../../phases/02-ml-fundamentals/09-model-evaluation/) lista os erros comuns de avaliação e constrói as divisões e os folds do zero.
