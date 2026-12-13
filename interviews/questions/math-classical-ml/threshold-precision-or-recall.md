---
id: threshold-precision-or-recall
title: Escolha um limiar com 95 por cento de dados negativos
card: math-classical-ml
kind: tradeoff
level: 2
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [ml-breadth, screen]
tags: [classification, precision, recall, threshold, imbalance]
minutes: 8
lessons: [phases/02-ml-fundamentals/03-logistic-regression, phases/02-ml-fundamentals/09-model-evaluation]
manuals: []
practice: [logistic-regression]
cheatsheet: [classical-ml]
related: [math-classical-ml/logistic-loss-on-separable-data, math-classical-ml/negative-r-squared]
updated: 2026-11-03
---

Um classificador binário relata 95 por cento de acurácia em um conjunto de dados onde 95 por cento das linhas são negativas. O dono do produto está feliz. Você não. Quais números você pede e como escolhe o limiar de decisão para esse produto?

## Short answer

Um modelo que sempre diz negativo também obtém essa acurácia, portanto o número não prova nada. Peça a matriz de confusão, depois precisão, revocação e F1 no limiar atual, e o AUC-ROC para o ranking. Mova o limiar do padrão de 0.5 em direção ao erro que custa mais ao produto: aumente quando um falso positivo é caro, diminua quando um positivo perdido é caro.

## Full answer

### As quatro contagens

| | Previsto positivo | Previsto negativo |
|---|---|---|
| Realmente positivo | verdadeiro positivo | falso negativo |
| Realmente negativo | falso positivo | verdadeiro negativo |

Precisão é verdadeiros positivos sobre todos os previstos positivos. Revocação é verdadeiros positivos sobre todos os realmente positivos. F1 é a média harmônica deles. A acurácia mistura os dois tipos de erro com os tamanhos das classes, então em dados desbalanceados ela acompanha a classe majoritária.

### O que o limiar faz

O modelo gera uma probabilidade. A decisão a compara com um limiar. Um limiar mais alto prevê positivo com menos frequência: a precisão sobe e a revocação cai. Um limiar mais baixo faz o inverso. A lição sobre regressão logística varre limiares de 0.3, 0.4, 0.5, 0.6 e 0.7 em um modelo e imprime as quatro métricas em cada um, que é a tabela a mostrar ao dono do produto.

### Para qual lado mover

- Quando um falso positivo custa mais, como um filtro que bloqueia uma mensagem real, favoreça a precisão e aumente o limiar.
- Quando um falso negativo custa mais, como uma triagem que deixa passar uma doença, favoreça a revocação e reduza o limiar.
- Quando nenhum domina claramente, relate F1 e mostre a precisão e a revocação por trás dele.

### A visão livre de limiar

AUC-ROC traça a taxa de verdadeiros positivos contra a taxa de falsos positivos em todo limiar. Ela mede quão bem o modelo ranqueia positivos acima de negativos: 0.5 é um ranking aleatório, 1.0 é um ranking perfeito. Use-a para comparar modelos e depois escolha o limiar a partir dos custos do produto.

## Follow-ups

- **Level 2:** Qual precisão e revocação o modelo sempre-negativo obtém? Expected: revocação é 0, porque ele não encontra nenhum positivo, e precisão é indefinida ou definida como 0 porque ele não prevê nenhum.
- **Level 2:** Por que F1 é uma média harmônica em vez de aritmética? Expected: a média harmônica é puxada para o menor valor, logo um modelo não consegue esconder uma revocação quase zero atrás de uma precisão alta.
- **Level 3:** Como manter a escolha do limiar honesta? Expected: escolha-o no conjunto de validação, não no de teste, e relate as métricas de teste naquele limiar fixo uma única vez.
- **Level 3:** Quando o AUC-ROC é o resumo errado? Expected: quando a classe positiva é rara e o produto se importa com a precisão das previsões do topo; uma curva precisão-revocação mostra essa parte do quadro.

## Wrong answers

- "A acurácia é 95 por cento, então o modelo é bom." O modelo sempre-negativo obtém o mesmo número. A acurácia esconde a classe minoritária.
- "Mantenha o limiar em 0.5 porque é onde a sigmoide cruza." O padrão é apenas o ponto em que o modelo está incerto. Os custos do produto decidem o corte.
- "Escolha o limiar que dá o melhor F1 de teste." Isso ajusta o conjunto de teste. Escolha-o nos dados de validação e relate a pontuação de teste uma vez.

## Taught in

A [lição de regressão logística](../../../phases/02-ml-fundamentals/03-logistic-regression/) constrói as métricas e varre o limiar, e a [lição de avaliação de modelos](../../../phases/02-ml-fundamentals/09-model-evaluation/) adiciona o AUC-ROC e o exemplo de desbalanceamento.
