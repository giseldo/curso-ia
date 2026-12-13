---
id: ece-or-brier
title: Um ECE de 0.02 em poucas predições
card: evaluation
kind: concept
level: 3
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [ml-depth, design-review]
tags: [calibration, ece, brier, reliability-diagram]
minutes: 9
lessons: [phases/19-capstone-projects/73-perplexity-calibration]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/perplexity-health-check]
updated: 2026-11-03
---

Sua eval de múltipla escolha relata um erro de calibração esperado (ECE) de 0.02 em cem predições com dez faixas, e a equipe diz que o modelo está bem calibrado. O que esse número mede, o que ele deixa passar e qual segundo número você adiciona?

## Short answer

O ECE agrupa predições por confiança em faixas e tira a média da diferença entre confiança e acurácia, ponderada pelo tamanho da faixa. Com dez faixas e cem predições não dá para distinguir 0.02 de ruído, e dentro de uma mesma faixa predições superconfiantes e subconfiantes podem se anular na média da faixa. Adicione o Brier score, o erro quadrático médio entre confiança e desfecho por predição, e relate quantas faixas ficaram populadas.

## Full answer

### O que o ECE calcula

Ordene as predições em faixas de confiança de largura igual, dez pela convenção de publicação ou 15 pela convenção de comparação. Em cada faixa calcule a confiança média e a acurácia média. O ECE é a soma sobre as faixas da diferença absoluta, ponderada pela parcela de predições da faixa. O capstone retorna a contagem de faixas populadas junto com o valor, para que o executor possa recusar relatar um número único com poucas amostras.

### O que ele deixa passar

O ECE sofre viés pela quantidade de faixas e pelo tamanho da amostra. A diferença absoluta por faixa impede que diferenças em faixas distintas se anulem, mas as médias das faixas podem esconder dispersão: predições superconfiantes e subconfiantes na mesma faixa se compensam, então um ECE baixo pode esconder calibração ruim no nível das predições individuais.

### O que o Brier adiciona

O Brier é a média do quadrado da diferença entre a confiança e o desfecho, por predição. Ele penaliza todo erro diretamente, tornando a compensação impossível. Ele se decompõe em confiabilidade, resolução e incerteza. Um preditor que diz metade para tudo tem Brier score exatamente igual a 0.25, e um ECE igual à diferença entre metade e a acurácia.

### O diagrama

Guarde a confiança média, a acurácia média e a contagem por faixa. Plotado, a diagonal representa calibração perfeita. Esses dados também permitem que um leitor calcule variantes adaptativas do ECE depois.

### De onde vem a confiança

Para múltipla escolha, um softmax sobre as log-verossimilhanças das opções. Para texto livre, a probabilidade declarada pelo modelo ou a exponencial da sua log-verossimilhança média. O harness aceita qualquer número no intervalo unitário por predição; de onde ele vem é responsabilidade do adaptador. Um modelo que declara alta confiança e acerta bem menos mostra a lacuna naquela faixa.

## Follow-ups

- **Level 3:** Um preditor diz metade em todo item. Qual é o Brier score dele, e por quê? Expected: exatamente 0.25, porque o erro quadrático é 0.25 seja o desfecho zero ou um.
- **Level 3:** Por que o ECE pode ser baixo enquanto a calibração é ruim? Expected: dentro de uma faixa, predições superconfiantes e subconfiantes se anulam nas médias da faixa; a diferença absoluta só impede o cancelamento entre faixas, e o Brier penaliza o erro de cada predição.
- **Level 4:** Por que calibração é um relatório por modelo e não uma métrica por tarefa? Expected: o executor acumula pares de confiança e acerto ao longo de toda a eval e calcula uma única vez; faixas por tarefa ficariam quase vazias.
- **Level 4:** Um modelo tem acurácia maior e Brier score pior que um concorrente. Qual você coloca em produção? Expected: o capstone defende o mais bem calibrado, porque ele relata sua incerteza de forma confiável; confirme com o gráfico de calibração.

## Wrong answers

- "Um ECE de 0.02 significa calibrado." Em cem predições com dez faixas o valor está dentro do ruído; relate as faixas populadas e colete uma amostra maior.
- "Acurácia basta." Dois modelos com acurácia igual podem diferir em se sua confiança significa alguma coisa; o capstone chama a calibração de eixo mais ignorado.
- "O Brier substitui o ECE." Eles respondem a perguntas diferentes; o ECE mostra o formato por faixa e o Brier o erro por predição. Relate ambos com os dados do diagrama.

## Taught in

O [capstone de perplexidade e calibração](../../../phases/19-capstone-projects/73-perplexity-calibration/) define o ECE, o Brier e o diagrama de confiabilidade e explica a ressalva sobre o tamanho da amostra.
