---
id: gini-for-a-mixed-node
title: Pontuar um nó de árvore com Gini e com entropia
card: math-classical-ml
kind: estimate
level: 2
roles: [ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [screen, ml-breadth]
tags: [decision-trees, gini, entropy, information-gain]
minutes: 8
lessons: [phases/02-ml-fundamentals/04-decision-trees, phases/01-math-foundations/09-information-theory]
manuals: []
practice: [gini-best-split]
cheatsheet: [classical-ml]
related: [math-classical-ml/mdi-ranks-noise-feature, math-classical-ml/bag-or-boost-the-base-model]
updated: 2026-11-03
---

Um nó em uma árvore de classificação guarda 6 gatos e 4 cachorros. Dê sua impureza de Gini e sua entropia em bits, e explique como uma árvore usa qualquer um dos números para escolher uma divisão.

## Short answer

As proporções das classes são 0.6 e 0.4. Gini é 1 menos a soma das proporções ao quadrado, logo 1 menos 0.36 menos 0.16, que dá 0.48. A entropia é menos a soma da proporção vezes o log na base 2 da proporção, o que dá 0.971 bits. A árvore testa cada feature e limiar e mantém a divisão com a maior queda da impureza do pai para a impureza ponderada dos dois filhos.

## Full answer

### Os dois números

```text
Gini    = 1 - (0.6^2 + 0.4^2) = 1 - (0.36 + 0.16) = 0.48
Entropy = -(0.6 * log2(0.6) + 0.4 * log2(0.4))
        = -(0.6 * -0.737 + 0.4 * -1.322)
        = 0.442 + 0.529 = 0.971 bits
```

Gini é a chance de uma amostra aleatória no nó ser rotulada errado quando você a rotula pela distribuição de classes do nó. A entropia é a surpresa média dos rótulos no nó. Ambos são 0 para um nó puro. Para um nó de duas classes com proporções iguais, Gini é 0.5 e entropia é 1.0 bit.

### Como a árvore os usa

O ganho de informação de uma divisão é a impureza do pai menos a média ponderada da impureza dos filhos, onde cada filho é ponderado pela sua proporção das amostras. O algoritmo é guloso: em cada nó ele ordena cada feature, testa cada ponto médio entre valores distintos como limiar e mantém o par com o maior ganho. Depois ele faz recursão em ambos os filhos. A divisão gulosa não encontra a melhor árvore, porque esse problema é NP-difícil, mas funciona bem na prática.

### Gini ou entropia

Na maioria dos dados os dois critérios escolhem as mesmas divisões e geram árvores de profundidade parecida. Gini não tem logaritmo, então é um pouco mais barato de computar. A entropia conecta a divisão à teoria da informação: a divisão que minimiza a entropia condicional do rótulo dada a feature é a divisão que remove mais incerteza.

## Follow-ups

- **Level 2:** Qual é o ganho de uma divisão que coloca todos os gatos de um lado e todos os cachorros do outro? Expected: os filhos são puros, logo a impureza deles é 0 e o ganho é igual à impureza do pai, 0.48 para Gini.
- **Level 2:** Por que ponderar os filhos pela proporção de amostras? Expected: um filho puro com uma amostra não deve contar tanto quanto um filho misto com o restante dos dados.
- **Level 3:** Como a árvore transforma uma feature contínua em limiares candidatos? Expected: ordena os valores e testa o ponto médio entre cada par de vizinhos distintos.
- **Level 3:** O que interrompe a recursão antes que cada folha guarde uma amostra? Expected: limites de pré-poda como profundidade máxima, número mínimo de amostras por folha ou ganho mínimo, ou pós-poda após a árvore completa crescer.

## Wrong answers

- "Gini é 0.6 vezes 0.4." Esse produto é metade do Gini de duas classes. A fórmula é 1 menos a soma das proporções ao quadrado, o que dá 0.48 aqui.
- "A entropia de um nó 6 para 4 é 1 bit porque há duas classes." Um bit é o máximo, alcançado apenas com proporções iguais. Proporções desiguais dão menos, 0.971 bits aqui.
- "Escolha a divisão com a menor impureza de filho, e o pai não importa." A impureza do pai é a mesma para toda divisão candidata naquele nó, então o ranking é o mesmo, mas o ganho é o que a árvore armazena e relata como importância de feature.

## Taught in

A [lição de árvores de decisão](../../../phases/02-ml-fundamentals/04-decision-trees/) calcula ambos os critérios para esse nó, e a [lição de teoria da informação](../../../phases/01-math-foundations/09-information-theory/) define entropia e entropia condicional.
