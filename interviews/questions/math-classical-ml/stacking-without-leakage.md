---
id: stacking-without-leakage
title: Construa um ensemble stacking sem vazamento no meta-learner
card: math-classical-ml
kind: take-home
level: 4
roles: [ai-data-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [take-home, system-design]
tags: [ensembles, stacking, cross-validation, leakage, meta-learner]
minutes: 25
lessons: [phases/02-ml-fundamentals/11-ensemble-methods, phases/02-ml-fundamentals/09-model-evaluation]
manuals: []
practice: []
cheatsheet: [ml-model-comparison]
related: [math-classical-ml/bag-or-boost-the-base-model, math-classical-ml/scaler-fit-before-split]
updated: 2026-11-03
---

Take-home. Construa um ensemble stacking em um conjunto de dados tabular de classificação com três modelos base de famílias diferentes e um meta-learner de regressão logística. Entregue o código de treino, uma comparação com cada modelo base isolado e um argumento escrito de que o meta-learner nunca foi treinado em uma previsão feita para uma linha que o modelo base já havia visto. Descreva como você estrutura o trabalho e o que verifica antes de enviar.

## Short answer

Gere as meta-features com validação cruzada k-fold: para cada fold, ajuste os modelos base nos outros folds e preveja o fold reservado, de modo que cada linha de treino receba previsões base de modelos que não treinaram nela. Ajuste o meta-learner nessas previsões out-of-fold e depois reajuste os modelos base em todas as linhas de treino para o momento de teste. Compare em um conjunto de teste que nenhum dos níveis tocou, e relate os modelos base e o stack lado a lado com dispersões dos folds.

## Full answer

### Estrutura

1. **Divida primeiro.** Reserve um conjunto de teste antes de qualquer outra coisa. Faça todo o pré-processamento dentro dos folds, ajustado apenas na parte de treino de cada fold.
2. **Previsões out-of-fold.** Com K folds, treine cada modelo base K vezes. Cada linha no conjunto de treino recebe uma previsão da única execução que não a viu. Armazene as probabilidades previstas, não rótulos rígidos, porque saídas suaves carregam confiança e a votação suave da lição supera a votação rígida pelo mesmo motivo.
3. **Meta-learner.** Ajuste a regressão logística nas probabilidades out-of-fold, três colunas por classe, com os rótulos verdadeiros como alvos. Ele aprende em qual modelo base confiar e onde.
4. **Reajuste para o teste.** Ajuste cada modelo base em todas as linhas de treino, preveja o conjunto de teste e passe essas previsões pelo meta-learner.
5. **Compare.** Pontue cada modelo base sozinho, uma média simples dos três e o stack. Relate médias e dispersões da validação cruzada nos folds de treino e um número de teste para cada um no final.

### O argumento contra vazamento

Escreva-o como uma tabela: para cada linha de treino, a qual fold ela pertencia e qual execução de modelo base produziu sua meta-feature. Toda meta-feature deve vir de uma execução cujos folds de treino excluem aquela linha. Se qualquer modelo base for ajustado em todas as linhas de treino e depois previr essas linhas, as previsões serão in-sample e boas demais, e o meta-learner aprenderá a confiar no modelo base que mais sofre overfitting. A lição declara a regra em uma linha: nunca treine modelos base e gere meta-features nos mesmos dados.

### Verificações antes de enviar

- Diversidade: compare os erros dos modelos base nos folds de validação. Três variantes de uma família falham nas mesmas linhas e não dão nada ao stack. O exemplo da lição usa uma floresta, uma máquina de vetores de suporte e um classificador linear.
- Ganho honesto: o stack precisa superar o melhor modelo base por mais do que a dispersão dos folds. A lição posiciona o stacking no último 1 a 2 por cento de acurácia, então um ganho pequeno ou ruidoso é o resultado esperado, e o texto deve dizer se os modelos extras valem a pena.
- Pré-processamento dentro dos folds, nenhuma transformação ajustada na tabela completa.
- O conjunto de teste aparece uma vez, na tabela final.

## Follow-ups

- **Level 3:** Por que previsões suaves em vez de rótulos rígidos como meta-features? Expected: probabilidades carregam confiança, então o meta-learner consegue ponderar um modelo base seguro acima de um inseguro.
- **Level 4:** O stack supera cada modelo isolado nos folds de treino, mas não no conjunto de teste. Qual é a primeira verificação? Expected: se alguma meta-feature veio de um modelo base que havia visto aquela linha; uma previsão in-sample ensina o meta-learner a confiar em um modelo com overfitting.
- **Level 4:** Como mostrar que os modelos base são diversos o suficiente para ajudar? Expected: compare seus erros nos folds de validação; modelos que falham nas mesmas linhas não acrescentam nada.
- **Level 4:** Quando você não colocaria o stack em produção? Expected: quando o ganho sobre o melhor modelo base está dentro da dispersão dos folds, ou abaixo do custo de rodar três modelos.

## Wrong answers

- "Ajuste os modelos base em todas as linhas de treino, preveja essas linhas e treine o meta-learner nisso." Essas previsões são in-sample e boas demais; o meta-learner aprende a confiar no modelo base que mais sofre overfitting.
- "Use três random forests com sementes diferentes." Mesma família, erros parecidos; o stack precisa de modelos que falhem em linhas diferentes.
- "Defina os pesos do meta-learner manualmente." O objetivo do stacking é aprender em qual modelo base confiar onde; pesos fixos são um ensemble por votação.

## Taught in

A [lição de métodos de ensemble](../../../phases/02-ml-fundamentals/11-ensemble-methods/) descreve o stacking e sua regra de vazamento, e a [lição de avaliação de modelos](../../../phases/02-ml-fundamentals/09-model-evaluation/) constrói os folds por trás das meta-features.
