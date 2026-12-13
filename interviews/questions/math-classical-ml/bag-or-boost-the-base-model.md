---
id: bag-or-boost-the-base-model
title: Fazer bagging nas árvores profundas ou boosting nos stumps
card: math-classical-ml
kind: tradeoff
level: 3
roles: [ai-data-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [ml-depth, system-design]
tags: [ensembles, bagging, boosting, bias-variance, random-forest]
minutes: 12
lessons: [phases/02-ml-fundamentals/11-ensemble-methods, phases/02-ml-fundamentals/10-bias-variance, phases/02-ml-fundamentals/04-decision-trees]
manuals: []
practice: [lab-bias-variance]
cheatsheet: [ml-model-comparison]
related: [math-classical-ml/mdi-ranks-noise-feature, math-classical-ml/past-the-interpolation-threshold]
updated: 2026-11-03
---

Você tem um conjunto de dados tabular e dois aprendizes base candidatos: árvores de decisão profundas que se ajustam às linhas de treino quase perfeitamente, e decision stumps que mal superam uma constante. Você pode pagar por um método de ensemble para cada um. Qual recebe bagging e qual recebe boosting, e por quê?

## Short answer

Aplique bagging às árvores fundas e boosting aos stumps. Árvores profundas têm viés baixo e variância alta, e tirar a média de muitas delas treinadas em amostras bootstrap cancela a variância sem adicionar viés. Stumps têm viés alto e variância baixa, e o boosting os constrói em sequência para que cada novo stump corrija os erros do ensemble até ali, o que reduz o viés.

## Full answer

### Case o método com o termo de erro

O erro esperado se divide em viés ao quadrado, variância e ruído irredutível. Os dois métodos atacam termos diferentes.

| Método | Reduz | Viés | Variância | Ponto de atenção |
|---|---|---|---|---|
| Bagging, random forest | variância | sem alteração | diminui | não faz nada pelo viés |
| Boosting | viés | diminui | pode aumentar | sofre overfitting com rodadas demais |

### Por que o bagging combina com árvores profundas

Cada árvore é treinada em uma amostra bootstrap, um sorteio com reposição do mesmo tamanho dos dados, que retém cerca de 63.2 por cento das linhas únicas. O restante, cerca de 36.8 por cento, fica out-of-bag e fornece um conjunto de validação gratuito. A média de N previsões independentes com variância sigma ao quadrado tem variância sigma ao quadrado sobre N. As árvores não são independentes, porque veem dados parecidos, então o ganho é menor que isso, e uma random forest adiciona um subconjunto aleatório de features em cada divisão, raiz quadrada da contagem de features para classificação, para fazer as árvores discordarem mais. Adicionar árvores reduz a variância e nunca adiciona viés, então a acurácia de teste estabiliza em um platô e não cai.

### Por que o boosting combina com stumps

O boosting treina aprendizes em sequência. O AdaBoost aumenta o peso das linhas que o ensemble erra, para que o próximo stump trabalhe nelas. O gradient boosting ajusta cada nova árvore ao gradiente negativo da loss, que para erro quadrático é o resíduo. Cada rodada remove parte do erro sistemático, que é o viés. A taxa de aprendizado escala a contribuição de cada árvore; a lição dá de 0.01 a 0.3, e um valor menor precisa de mais árvores e generaliza melhor. Como rodadas posteriores perseguem as linhas mais difíceis, o boosting pode ajustar ruído, então precisa de early stopping em uma loss de validação.

### Por que não o contrário

Fazer boosting em árvores profundas deixa pouco viés para remover e empilha aprendizes de variância alta, levando a overfitting rápido. Fazer bagging em stumps tira a média de muitos modelos que erram o mesmo padrão, então a média também erra. A diversidade é o requisito em ambos os casos: o voto majoritário da lição com 21 classificadores independentes com 60 por cento de acurácia alcança cerca de 74 por cento, e 101 deles alcançam cerca de 84 por cento, apenas porque seus erros diferem.

## Follow-ups

- **Level 3:** Por que fazer bagging nas árvores fundas não corrige o viés? Expected: a média de muitos modelos que erram o mesmo padrão também erra; tirar a média remove apenas a discordância entre eles.
- **Level 3:** O que a taxa de aprendizado faz no gradient boosting? Expected: ela escala a contribuição de cada árvore; uma taxa menor precisa de mais árvores e generaliza melhor.
- **Level 4:** O erro de treino do boosting continua caindo enquanto o erro de validação sobe. O que aconteceu e o que fazer? Expected: rodadas posteriores ajustam linhas ruidosas ou com rótulo errado; pare cedo na loss de validação, ou reduza a taxa de aprendizado e a profundidade da árvore.
- **Level 4:** Por que a acurácia de teste de uma floresta estabiliza em um platô mas não cai ao adicionar árvores? Expected: cada árvore reduz a variância e nenhuma adiciona viés, então mais árvores não conseguem causar overfitting do jeito que mais rodadas de boosting causam.

## Wrong answers

- "Faça boosting nas árvores profundas, já que boosting é o método mais forte." Um aprendiz de viés baixo e variância alta tem pouco viés a remover, e o boosting amplifica sua variância.
- "Faça bagging nos stumps para torná-los fortes." Tirar a média de stumps que sofrem underfitting continua sofrendo underfitting; o bagging deixa o viés onde está.
- "Qualquer ensemble com modelos suficientes vence um único modelo." Ganhos exigem erros diversos; modelos que cometem os mesmos erros não os cancelam.

## Taught in

A [lição de métodos de ensemble](../../../phases/02-ml-fundamentals/11-ensemble-methods/) constrói ambos os métodos, a [lição de viés e variância](../../../phases/02-ml-fundamentals/10-bias-variance/) dá a regra para qual usar, e a [lição de árvores de decisão](../../../phases/02-ml-fundamentals/04-decision-trees/) constrói a floresta.
