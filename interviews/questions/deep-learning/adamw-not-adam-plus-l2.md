---
id: adamw-not-adam-plus-l2
title: Weight decay na loss ou no otimizador
card: deep-learning
kind: tradeoff
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [ml-depth, design-review]
tags: [optimizers, adamw, weight-decay, regularization]
minutes: 8
lessons: [phases/03-deep-learning-core/06-optimizers, phases/03-deep-learning-core/07-regularization]
manuals: []
practice: [adam-step]
cheatsheet: [optimizers-schedules]
related: [deep-learning/adam-bias-correction-first-steps, deep-learning/train-mode-and-eval-mode]
updated: 2026-11-03
---

Você quer weight decay em um transformer treinado com Adam. Um engenheiro adiciona uma penalidade L2 sobre os pesos na loss. Outro usa um otimizador AdamW com um argumento de weight decay. Eles dizem que os dois são a mesma coisa. Eles são, e qual você escolhe?

## Short answer

Eles são iguais apenas sob SGD simples. No Adam, uma penalidade dentro da loss vira parte do gradiente e é dividida pelo tamanho contínuo do gradiente como todo outro termo, de modo que pesos com grande variância de gradiente recebem menos decaimento e pesos com variância pequena recebem mais. O AdamW subtrai lr vezes lambda vezes w após a atualização adaptativa, então todo peso encolhe pela mesma fração. Escolha AdamW; a lição o torna o padrão para transformers por esse motivo.

## Full answer

### Onde eles concordam

O termo L2 lambda sobre 2 vezes a soma de w ao quadrado tem gradiente lambda w. Sob SGD a atualização subtrai lr vezes lambda w de cada peso, que é weight decay por definição. Ambos os nomes descrevem uma mesma operação.

### Onde o Adam quebra a equivalência

O Adam não aplica o gradiente diretamente. Ele faz a média dele no primeiro momento, eleva ao quadrado no segundo e divide pela raiz do segundo momento. Uma penalidade que pega carona no gradiente é reescalada por parâmetro por essa divisão. Um peso com gradientes ruidosos e grandes tem um segundo momento grande e recebe uma fatia pequena do decaimento. Um peso com gradientes quietos recebe uma fatia grande. A regularização fica desigual, e a lição relata que ela converge para soluções piores que a forma desacoplada em quase toda tarefa.

### O que o AdamW faz no lugar

```text
w = w - lr * m_hat / (sqrt(v_hat) + eps) - lr * lambda * w
```

O termo de decaimento fica fora do fator adaptativo. Todo peso perde a mesma fração lr vezes lambda a cada passo. Na classe feita do zero da lição isso é uma linha extra após a atualização do Adam: subtrair lr vezes weight decay vezes o parâmetro.

### Valores que as lições dão

- 0.01 para AdamW em transformers; o padrão de fine-tuning também é 0.01.
- 1e-4 para SGD em CNNs, onde as duas formas coincidem.
- Até 0.1 para um modelo que sofre overfitting pesado.

### Um teste que mostra a diferença

O exercício da lição: inicialize pesos com magnitudes grandes, treine Adam com L2 e AdamW com o mesmo decaimento e plote a norma dos pesos ao longo do treino. O AdamW a encolhe mais rápido e de forma mais uniforme.

## Follow-ups

- **Level 2:** Por que o decaimento é uniforme no AdamW? Expected: ele é aplicado diretamente aos pesos, fora da divisão adaptativa, então a fração removida por passo é lr vezes lambda para todo peso.
- **Level 3:** Onde exatamente a penalidade dá errado dentro do Adam? Expected: ela entra no gradiente, então é incluída na média do primeiro momento e elevada ao quadrado no segundo, e a divisão pela raiz do segundo momento a reescala por parâmetro.
- **Level 3:** Quais valores de decaimento a lição dá? Expected: 0.01 para AdamW em transformers, 1e-4 para SGD em CNNs, até 0.1 para um modelo com overfitting pesado.
- **Level 4:** Qual experimento mostra a diferença em poucas linhas? Expected: comece com pesos de grande magnitude, treine ambos com o mesmo decaimento e plote a norma dos pesos; o AdamW a encolhe mais rápido e de forma mais uniforme.

## Wrong answers

- "Weight decay e L2 são a mesma coisa por definição." Eles coincidem sob SGD; sob um otimizador adaptativo a penalidade é reescalada por parâmetro.
- "Use Adam com L2 e um lambda maior para compensar." Um lambda maior não corrige a desigualdade; alguns pesos ainda recebem quase nenhum decaimento.
- "Adam se adapta, então não precisa de weight decay." A adaptação define tamanhos de passo; ela não encolhe pesos. Transformers com overfitting ainda precisam de decaimento.

## Taught in

A [lição de otimizadores](../../../phases/03-deep-learning-core/06-optimizers/) constrói Adam e AdamW e explica o desacoplamento, e a [lição de regularização](../../../phases/03-deep-learning-core/07-regularization/) dá os valores de decaimento.
