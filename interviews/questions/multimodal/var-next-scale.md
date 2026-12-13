---
id: var-next-scale
title: Prever a próxima escala em vez do próximo token
card: multimodal
kind: concept
level: 2
roles: [applied-ai-engineer]
rounds: [ml-depth]
tags: [var, next-scale, image-generation, residual-vq]
minutes: 10
lessons: [phases/08-generative-ai/19-visual-autoregressive-var]
manuals: []
practice: []
cheatsheet: [image-generation-compared, unified-multimodal]
related: [multimodal/early-or-late-fusion]
updated: 2026-11-03
---

Geração de imagem token por token costumava significar prever um código após o outro em ordem raster. Um método mais novo prevê grades inteiras em resolução crescente. Explique o que ele prevê em cada passo, por que isso corrige a principal fraqueza do método antigo e como se compara com a difusão no número de passadas da rede.

## Short answer

A predição de próxima escala tokeniza uma imagem em uma pirâmide de grades, de um código até a resolução latente completa, com um quantizador residual para que a soma das escalas reconstrua a imagem. O transformer é causal entre escalas e paralelo dentro de uma escala: dadas todas as grades mais grossas, ele prevê todos os códigos da próxima grade em uma única passada. Isso elimina o problema da ordem raster, em que um código inicial de canto precisava ser decidido antes de existir qualquer contexto. Para uma imagem 256 por 256 a referência usa cerca de 10 escalas, então a geração leva cerca de 10 passadas contra 28 a 50 para um transformer de difusão, e todos os códigos de uma escala saem juntos.

## Full answer

### O tokenizador

Um quantizador residual multiescala: codifique a imagem para um latente, quantize-o em 1 por 1, depois em 2 por 2, depois 4 por 4, até a grade latente completa, com um codebook compartilhado. Cada escala codifica o que as escalas mais grossas deixaram passar, e o decodificador soma todos os embeddings de escala sobreamostrados. O codebook tem tipicamente 4096 a 16384 entradas. Treine-o uma vez e congele-o.

### O modelo

A entrada para a escala 1 é um token de início. A entrada para cada escala posterior k é uma grade construída apenas com as escalas mais grossas, sobreamostrada para o tamanho da escala k. Os códigos da escala k são os alvos nessas posições, e entram na entrada apenas para as escalas após k. Embeddings de posição carregam o índice da escala e a posição dentro da escala. A máscara de atenção é causal em blocos: um código na escala k atende a todos os códigos das escalas 1 a k, incluindo todas as posições da própria escala, e a nada mais fino. O treino é entropia cruzada nos códigos em cada escala dadas as escalas mais grossas.

### Por que vence a ordem raster

1. Do grosso para o fino combina com as estatísticas da imagem: estrutura de baixa frequência é estável e previsível, e o detalhe é condicional a ela.
2. Paralelo dentro de uma escala: o comprimento da geração é logarítmico na contagem de pixels em vez de linear.
3. Sem viés de ordem: nada está à esquerda ou acima de nada dentro de uma escala, então nenhum código inicial se compromete antes de existir o contexto posterior.

### O resultado de escala

O artigo relata uma lei de potência da qualidade de imagem contra computação, da mesma forma que modelos de linguagem escalam em perplexidade, e qualidade melhor do que um transformer de difusão com computação equivalente em um benchmark condicional por classe.

### Relação com a difusão

Ambos quebram a geração em passos condicionais mais fáceis. A difusão adiciona ruído e aprende a remover um passo dele; a predição de próxima escala adiciona resolução e aprende a prever mais uma escala. O método de escalas precisa de menos passadas e paraleliza dentro de cada passada; variantes condicionadas por texto eram uma direção aberta de pesquisa na época da lição.

## Follow-ups

- **Level 2:** Por que a estrutura residual importa para o tokenizador? Expected: cada escala codifica apenas o que as escalas mais grossas perderam, então a soma reconstrói o latente e as escalas não são redundantes.
- **Level 2:** O que um código na escala k enxerga, e o que ele não pode enxergar? Expected: todos os códigos nas escalas 1 a k, incluindo as posições da própria escala; nada nas escalas mais finas.
- **Level 3:** O que acontece com qualidade e custo conforme você adiciona escalas? Expected: residuais mais finos e reconstrução melhor, ao custo de mais uma passada por escala; o exercício da lição varre de 4 a 10 escalas para encontrar o joelho da curva.
- **Level 3:** Como você adicionaria condicionamento por texto? Expected: forneça um embedding de texto em pooling por meio de normalização adaptativa, como faz a variante híbrida na lição, e meça o ganho em amostras alinhadas ao texto.

## Wrong answers

- "É difusão com outro nome." A difusão itera sobre níveis de ruído em latentes contínuos; este método itera sobre resolução em códigos discretos e prevê uma grade inteira por passada.
- "Dentro de uma escala os códigos ainda saem um por um." A máscara é bidirecional dentro de uma escala, então uma única passada forward produz a grade inteira.
- "Ordem raster custa apenas velocidade." Ela também enviesa a geração: um código inicial se compromete antes de existir o contexto que deveria condicioná-lo, o que limitou a qualidade abaixo da difusão em computação equivalente.

## Taught in

A [lição de autorregressivo visual](../../../phases/08-generative-ai/19-visual-autoregressive-var/) constrói o tokenizador multiescala e a máscara ordenada por escala.
