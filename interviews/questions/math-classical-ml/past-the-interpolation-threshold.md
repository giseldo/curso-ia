---
id: past-the-interpolation-threshold
title: Erro de teste que cai, dá pico e cai de novo
card: math-classical-ml
kind: concept
level: 4
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, ai-data-engineer]
rounds: [ml-depth, system-design]
tags: [bias-variance, double-descent, overparameterization, regularization]
minutes: 15
lessons: [phases/02-ml-fundamentals/10-bias-variance]
manuals: []
practice: [lab-bias-variance]
cheatsheet: [ml-model-comparison]
related: [math-classical-ml/bag-or-boost-the-base-model, math-classical-ml/compare-two-models-with-folds]
updated: 2026-11-03
---

Uma equipe continua aumentando um modelo. O erro de teste cai, depois dá um pico quando a contagem de parâmetros se aproxima do número de linhas de treino, e então cai de novo conforme eles continuam aumentando. A curva clássica em forma de U prevê o pico, mas não a segunda queda. Explique o que a curva mostra e dê à equipe uma regra sobre o tamanho do modelo.

## Short answer

O pico fica no limiar de interpolação, onde o modelo tem capacidade exatamente suficiente para ajustar cada linha de treino e é forçado a uma solução específica e sensível a ruído, fazendo a variância atingir o máximo. Além dele, muitas soluções ajustam os dados de treino e a regularização implícita do gradient descent escolhe uma simples, então o erro cai de novo. Isso é double descent. A regra: fique bem abaixo do limiar com regularização explícita, ou vá bem além dele; o pior lugar para ficar é sobre ele.

## Full answer

### O quadro clássico

O erro esperado é viés ao quadrado mais variância mais ruído irredutível. Conforme a capacidade cresce, o viés cai e a variância sobe, e a soma tem um mínimo. A regra clássica era que mais capacidade além desse ponto sempre prejudica.

### Os três regimes

| Regime | Parâmetros contra linhas | Comportamento |
|---|---|---|
| Subparametrizado | muito menos | vale o trade-off clássico |
| Limiar de interpolação | quase igual | variância atinge o pico, erro de teste dispara |
| Superparametrizado | muito mais | regularização implícita, erro de teste cai |

No limiar o modelo mal consegue costurar cada ponto de treino, e uma pequena mudança nos dados desloca muito o ajuste. Além dele, os dados de treino não fixam mais uma única solução, e o algoritmo de aprendizado escolhe entre as muitas que se ajustam. O gradient descent tende a escolher uma simples, e esse viés em direção à simplicidade é o motivo pelo qual redes fortemente superparametrizadas generalizam.

### O que a lição acrescenta

- O padrão aparece em modelos lineares, árvores de decisão e redes neurais.
- Mais dados podem prejudicar perto do limiar, porque adicionar linhas move o limiar sob um modelo fixo. Essa é a forma por amostras. Treinar por mais tempo pode produzir a mesma curva ao longo das épocas.
- A regularização suaviza e reduz o pico, mas não o remove.

### A regra para a equipe

Meça onde está o limiar: o erro de treino chega a zero e o erro de teste atinge o pico aproximadamente no mesmo tamanho. Depois dimensione o modelo longe dele, de um lado ou do outro. Abaixo dele, use regularização explícita e os diagnósticos clássicos. Acima dele, continue avançando e verifique com curvas de aprendizado em vez de usar a intuição clássica.

## Follow-ups

- **Level 3:** Como reconhecer o limiar em um log de treino? Expected: o erro de treino chega a zero e o erro de teste está no seu pior ponto aproximadamente no mesmo tamanho de modelo ou época.
- **Level 4:** Por que adicionar dados pode prejudicar nesse regime? Expected: mais linhas movem o limiar; um modelo fixo que estava além dele pode cair sobre ele, que é a forma por amostras.
- **Level 4:** O que a regularização faz com o pico? Expected: ela suaviza e reduz o pico, mas não o remove.
- **Level 4:** Isso torna o trade-off viés-variância errado? Expected: não; ele vale abaixo do limiar e é incompleto acima dele, onde o viés implícito do otimizador assume o controle.

## Wrong answers

- "A segunda queda é um erro de medição." Ela aparece em modelos lineares, árvores e redes, e tanto na forma por amostras quanto por épocas.
- "Faça o modelo tão grande quanto o orçamento permitir e pare de pensar nisso." Maior além do limiar funciona, mas ficar sobre o limiar é o pior resultado; dimensione o modelo deliberadamente longe dele.
- "A regularização remove o problema." Ela suaviza e reduz o pico; ela não o remove.

## Taught in

A [lição de viés e variância](../../../phases/02-ml-fundamentals/10-bias-variance/) deriva a decomposição e descreve o double descent e seus três regimes.
