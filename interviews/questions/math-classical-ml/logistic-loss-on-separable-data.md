---
id: logistic-loss-on-separable-data
title: Uma regressão logística cujos pesos nunca param de crescer
card: math-classical-ml
kind: concept
level: 3
roles: [applied-ai-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [ml-depth, debugging]
tags: [logistic-regression, cross-entropy, convexity, regularization]
minutes: 12
lessons: [phases/02-ml-fundamentals/03-logistic-regression, phases/02-ml-fundamentals/02-linear-regression]
manuals: []
practice: [logistic-regression]
cheatsheet: [classical-ml]
related: [math-classical-ml/threshold-precision-or-recall, math-classical-ml/cross-entropy-is-kl-plus-entropy]
updated: 2026-11-03
---

Você ajusta uma regressão logística com gradient descent em um conjunto de dados pequeno onde uma reta separa as duas classes sem erros. A loss cai a cada época, os pesos crescem a cada época e a execução nunca estabiliza. Um colega propõe uma loss de erro quadrático no lugar, porque ela tem um fundo claro. O que está acontecendo e o que você faz?

## Short answer

Em dados separáveis a log loss não tem mínimo finito: escalar os pesos para cima empurra cada probabilidade para mais perto de seu rótulo e a loss para mais perto de zero, então a descida caminha para sempre. Erro quadrático após uma sigmoide é uma troca pior, porque essa superfície de custo não é convexa e tem regiões planas onde o gradiente morre. Mantenha a log loss e adicione uma penalidade L2, que gera um mínimo finito e único.

## Full answer

### Por que a log loss é a loss certa

O modelo é uma pontuação linear z = w x + b passada por uma sigmoide, e a cross-entropy binária é menos a média de y log p mais (1 - y) log (1 - p). Para esse modelo a loss é convexa, logo todo mínimo local é o global e o gradient descent não pode parar em um vale ruim. O gradiente tem a mesma forma limpa que na regressão linear, a média de (p - y) vezes x, com p sendo a saída da sigmoide em vez da pontuação bruta.

### O que dados separáveis fazem com ela

Quando uma reta classifica todo ponto corretamente, multiplicar w e b por uma constante acima de 1 deixa a reta no lugar e move cada probabilidade em direção a 0 ou 1. Cada passo assim reduz a loss, portanto nenhum w finito é o minimizador. Na execução você vê a loss cair, os pesos crescerem, as probabilidades saturarem e o clamp da sigmoide no código passar a importar. A fronteira de decisão em si parou de mudar.

### Por que o erro quadrático não ajuda

O erro quadrático em uma saída sigmoide não é convexo. Ele tem mínimos locais e, onde a sigmoide satura, seu gradiente fica perto de zero, então uma previsão errada e confiante recebe quase nenhuma correção. A razão da lição para evitá-lo na classificação é exatamente essa forma.

### A correção

Adicione uma penalidade L2, lambda vezes a soma dos pesos ao quadrado, à loss. Seu gradiente, dois lambda vezes w, puxa cada peso de volta para zero a cada passo. A tração cresce com os pesos e a tração da loss dos dados encolhe conforme as probabilidades saturam, então elas se equilibram em um ponto finito, e o mínimo é único. A implementação de biblioteca na lição aplica regularização por padrão por esse motivo.

## Follow-ups

- **Level 3:** Por que a cross-entropy é convexa para esse modelo enquanto o erro quadrático não é? Expected: o log da sigmoide se combina com a pontuação linear em uma função convexa; elevar ao quadrado a diferença entre uma sigmoide e um rótulo cria regiões planas e vários mínimos locais.
- **Level 3:** O que a fronteira de decisão faz enquanto os pesos crescem? Expected: a reta w x + b = 0 mal se move; apenas a inclinação da sigmoide através dela cresce, então as previsões ficam superconfiantes.
- **Level 4:** Como a penalidade L2 altera cada passo de gradiente? Expected: ela adiciona um termo proporcional a w ao gradiente, então cada passo também encolhe os pesos, e o encolhimento equilibra a tração para pesos maiores em um ponto finito.
- **Level 4:** Em vez disso, os dados são quase separáveis. O problema desaparece? Expected: existe um mínimo finito, mas os pesos ficam grandes e as probabilidades superconfiantes; a penalidade ainda ajuda a calibração, e uma loss de validação mostra isso.

## Wrong answers

- "A loss caindo significa que o modelo ainda está melhorando, deixe rodar." A fronteira parou de melhorar; apenas a confiança cresce, até os pesos sofrerem overflow ou todas as probabilidades saturarem.
- "Mude para erro quadrático para ter um mínimo bem definido." Essa superfície não é convexa com uma saída sigmoide, então a descida pode parar em um mínimo local ruim, e o gradiente desaparece onde a sigmoide satura.
- "Adicione early stopping e dê o assunto por resolvido." Parar fixa o tempo de execução, mas deixa os pesos onde o relógio acabou; uma penalidade dá uma resposta definida que não depende da contagem de épocas.

## Taught in

A [lição de regressão logística](../../../phases/02-ml-fundamentals/03-logistic-regression/) explica por que a log loss é convexa e por que dados separáveis não têm minimizador finito, e a [lição de regressão linear](../../../phases/02-ml-fundamentals/02-linear-regression/) introduz a penalidade L2.
