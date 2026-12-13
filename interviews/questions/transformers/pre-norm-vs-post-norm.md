---
id: pre-norm-vs-post-norm
title: Por que a normalização foi para antes da subcamada
card: transformers
kind: tradeoff
level: 2
roles: [inference-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [ml-depth, coding]
tags: [pre-norm, post-norm, layer-norm, rmsnorm, warmup]
minutes: 8
lessons: [phases/07-transformers-deep-dive/05-full-transformer, phases/19-capstone-projects/34-transformer-block]
manuals: []
practice: [layer-norm-rms-norm]
cheatsheet: [transformers-attention]
related: []
updated: 2026-11-03
---

O artigo de 2017 colocou a layer normalization após a soma residual. Quase todo modelo desde cerca de 2019 a coloca antes da subcamada. O que mudou, como você demonstraria a diferença em uma tarde e o que a RMSNorm muda além disso?

## Short answer

O post-norm envia o gradiente do caminho de atalho (skip path) por uma normalização a cada camada, então em profundidade o gradiente encolhe e a execução precisa de um schedule de warmup para sobreviver. O pre-norm mantém o caminho de atalho não normalizado, então o gradiente chega aos embeddings de forma limpa e uma pilha profunda treina sem truques de warmup. Demonstre empilhando doze camadas de cada variante com a mesma inicialização e imprimindo a norma do gradiente no embedding após um backward pass. A RMSNorm então remove a subtração da média, uma operação a menos, com a mesma estabilidade na prática.

## Full answer

### Os dois posicionamentos

```text
pre-norm:   x + sublayer(LN(x))
post-norm:  LN(x + sublayer(x))
```

Mesmos shapes, comportamento de treinamento diferente. No bloco post-norm a soma residual é seguida pela normalização, então o sinal que desce pela pilha é normalizado a cada camada e o gradiente que volta precisa passar por cada normalização. Com profundidade de doze e learning rate de `3e-4` esse gradiente encolhe rápido o bastante para precisar de warmup. No bloco pre-norm a normalização fica dentro do ramo, antes da atenção e antes do MLP, e o caminho de atalho carrega o sinal bruto.

### O experimento de uma tarde

1. Construa uma pilha de seis ou doze camadas com uma flag `pre_ln`.
2. Passe a mesma entrada aleatória para ambas as variantes com pesos idênticos.
3. Execute um backward pass e imprima a norma do gradiente no embedding.

A pilha pre-norm mostra um gradiente no embedding cerca de uma ordem de grandeza maior que a pilha post-norm na mesma learning rate.

### O que pre-norm precisa que post-norm não precisava

Uma normalização final antes do head de saída. O fluxo residual não é normalizado em um modelo pre-norm, então o head precisa de uma normalização no fim.

### RMSNorm

A LayerNorm subtrai a média e divide pelo desvio padrão. A RMSNorm divide pela raiz da média dos quadrados e pula a subtração da média. É uma operação mais barata e empiricamente pelo menos tão estável, razão pela qual o bloco moderno a usa.

### Onde vai o dropout

Após a softmax da atenção, na saída da atenção antes da soma residual e após a segunda camada linear do MLP. Nunca no próprio caminho de atalho, porque isso quebra a identidade aditiva que deixa o gradiente fluir em profundidade.

## Follow-ups

- **Level 2:** Onde exatamente fica a normalização em um bloco pre-norm? Expected: dentro de cada ramo residual, antes da atenção e antes do MLP, além de uma normalização final antes do head.
- **Level 3:** Por que um modelo pre-norm exige normalização no final enquanto um post-norm dispensa? Expected: o caminho de atalho do pre-norm não é normalizado, então o head veria um fluxo sem limite sem ela.
- **Level 3:** Seu modelo post-norm de seis camadas treina bem e a versão de vinte e quatro camadas diverge. Por quê? Expected: o gradiente do caminho de atalho atenua a cada normalização, e o efeito se acumula com a profundidade; adicione warmup ou mude para pre-norm.
- **Level 4:** O que convenceria você a manter LayerNorm em vez de RMSNorm? Expected: uma diferença medida de qualidade ou estabilidade na sua própria execução; a evidência da lição é que RMSNorm empata com ela sendo mais barata.

## Wrong answers

- "Os dois posicionamentos calculam a mesma função em ordem diferente." A composição difere: um normaliza o fluxo, o outro normaliza apenas a entrada do ramo.
- "Warmup é um detalhe de learning rate sem relação com a normalização." A lição liga a necessidade de warmup diretamente ao caminho de gradiente do post-norm.
- "RMSNorm precisa da média para ser estável." Ela omite a média de propósito e iguala a LayerNorm na prática.

## Taught in

A [lição de transformer completo](../../../phases/07-transformers-deep-dive/05-full-transformer/) explica a mudança para pre-norm e RMSNorm, e o [capstone de bloco](../../../phases/19-capstone-projects/34-transformer-block/) constrói ambas as variantes e mede o gradiente.
