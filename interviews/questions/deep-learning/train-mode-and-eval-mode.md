---
id: train-mode-and-eval-mode
title: Acurácia de teste que muda com os mesmos pesos
card: deep-learning
kind: concept
level: 1
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, inference-engineer]
rounds: [screen, debugging]
tags: [dropout, batch-norm, eval-mode, inference]
minutes: 5
lessons: [phases/03-deep-learning-core/07-regularization, phases/03-deep-learning-core/10-mini-framework]
manuals: []
practice: [inverted-dropout, batch-norm]
cheatsheet: [deep-learning-training]
related: [deep-learning/inverted-dropout-scale, deep-learning/layernorm-not-batchnorm]
updated: 2026-11-03
---

Um modelo salvo dá uma acurácia de teste diferente cada vez que você o avalia no mesmo conjunto de teste com os mesmos pesos. O data loader não embaralha. Qual é a causa mais provável e quais dois tipos de camada estão envolvidos?

## Short answer

O modelo ainda está em modo de treino no momento do teste. O dropout continua zerando unidades aleatórias, de modo que cada passo forward executa uma sub-rede diferente, e a normalização em batch continua usando a média e a variância do batch atual em vez de suas médias móveis. Mude para o modo de avaliação antes da inferência e desligue o rastreamento de gradientes.

## Full answer

### Duas camadas que se comportam diferente por modo

| Camada | Modo de treino | Modo de avaliação |
|---|---|---|
| Dropout | zera cada unidade com probabilidade p, escala o resto por 1 sobre (1 - p) | passa tudo sem alterações |
| Batch normalization | normaliza com a média e variância do batch, atualiza as médias móveis | normaliza com as médias móveis |

Ambas as camadas leem uma flag, a flag training do módulo. No mini framework, os métodos train e eval de um contêiner Sequential definem a flag no contêiner e em cada módulo dentro dele. Um framework faz o mesmo com model.train() e model.eval().

### Por que a acurácia oscila

Com o dropout ativo, cada passo forward sorteia uma máscara nova, logo a mesma entrada gera uma saída diferente e algumas previsões viram através do limiar. Com estatísticas de batch ativas, cada previsão depende de quais outras linhas estão no seu batch, e um batch de um tem variância zero, o que torna a normalização sem sentido. A lição chama uma chamada eval esquecida de um dos bugs mais comuns em deep learning, e esse sintoma é sua assinatura.

### A correção e sua imagem espelhada

Chame eval antes da inferência e envolva o passo em no_grad, o que também economiza memória. Depois chame train novamente antes da próxima época. O bug espelhado é igualmente comum: um modelo deixado em modo de avaliação após a validação treina com dropout desligado e com as médias móveis da batch norm congeladas, perdendo sua regularização e deixando suas estatísticas de inferência obsoletas.

## Follow-ups

- **Level 1:** O que o dropout faz no modo de avaliação? Expected: nada; ele passa todo valor sem alterações, porque o escalonamento foi aplicado durante o treino.
- **Level 2:** Por que a batch normalization não pode usar estatísticas de batch para um batch de um no teste? Expected: a variância de uma amostra é zero, logo as estatísticas são sem sentido; as médias móveis devem ser usadas.
- **Level 2:** Como um contêiner passa o modo para seus filhos? Expected: seus métodos train e eval definem a flag no contêiner e em cada módulo dentro dele.
- **Level 3:** Você esquece de voltar para o modo de treino após a validação. O que acontece na próxima época? Expected: o dropout permanece desligado e a batch norm para de atualizar suas estatísticas móveis, então o modelo treina sem regularização e suas estatísticas de inferência ficam obsoletas.

## Wrong answers

- "Defina uma semente aleatória antes de cada avaliação." Isso esconde o sintoma; o modelo ainda avalia com dropout e estatísticas de batch ativos, portanto a acurácia está errada, apenas repetivelmente errada.
- "A aritmética de GPU é não determinística, isso é normal." Isso gera diferenças bem abaixo de uma previsão alterada, não uma acurácia oscilante.
- "Remova o dropout da arquitetura." Dropout é um regularizador de tempo de treino; a correção é trocar os modos, não apagar a camada.

## Taught in

A [lição de regularização](../../../phases/03-deep-learning-core/07-regularization/) constrói ambas as camadas nos dois modos, e a [lição de mini framework](../../../phases/03-deep-learning-core/10-mini-framework/) adiciona a flag training a cada módulo.
