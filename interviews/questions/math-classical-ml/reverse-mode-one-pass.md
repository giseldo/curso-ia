---
id: reverse-mode-one-pass
title: Por que o backpropagation aplica a regra da cadeia reversa
card: math-classical-ml
kind: concept
level: 2
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [ml-depth, screen]
tags: [autodiff, chain-rule, reverse-mode, backpropagation]
minutes: 8
lessons: [phases/01-math-foundations/05-chain-rule-and-autodiff]
manuals: []
practice: []
cheatsheet: [calculus-optimization]
related: [math-classical-ml/grad-accumulate-plus-equals]
updated: 2026-11-03
---

A diferenciação automática pode empurrar derivadas para a frente a partir das entradas ou puxá-las para trás a partir da saída. Frameworks de treino escolhem a direção reversa. Por quê, e em qual situação a direção forward seria a melhor escolha?

## Short answer

Uma rede tem milhões de parâmetros e uma única loss escalar. O modo reverso semeia a saída com gradiente 1 e obtém o gradiente de cada parâmetro em uma única varredura para trás. O modo forward precisa de uma varredura para cada variável de entrada, então ele vence apenas quando as entradas são poucas e as saídas são muitas.

## Full answer

### Os dois modos

Ambos os modos aplicam a regra da cadeia em cada nó do grafo de computação. Eles diferem em onde a semente vai.

| Modo | Semente | Direção | Melhor quando |
|---|---|---|---|
| Forward | a derivada de uma entrada em relação a si mesma, definida como 1 | entrada para saída | poucas entradas, muitas saídas |
| Reverso | a derivada da saída em relação a si mesma, definida como 1 | saída para entrada | muitas entradas, poucas saídas |

O modo forward carrega uma derivada pelo grafo. Para obter o gradiente de uma loss em relação a um milhão de pesos, você precisaria rodá-lo um milhão de vezes. O modo reverso carrega o gradiente da única loss de volta para cada nó, e cada nó multiplica por sua derivada local e passa o resultado para seus filhos.

### O que o modo reverso custa

A varredura reversa visita cada nó uma vez, logo o tempo é proporcional a um passo forward. O motor precisa ordenar os nós primeiro. Uma ordenação topológica garante que um nó recebeu o gradiente de todo consumidor antes de passar o gradiente adiante. Quando um valor alimenta várias operações, as contribuições se somam.

### Quando o modo forward é a escolha certa

O modo forward combina com uma função com uma ou duas entradas e uma saída grande, porque uma varredura dá a derivada de toda a saída ao longo de uma direção de entrada. Números duais o implementam com quase nenhum código: um par de valor e derivada, com a regra de que o quadrado da parte derivada é zero, de modo que a regra do produto sai naturalmente da aritmética.

## Follow-ups

- **Level 2:** Por que a varredura reversa precisa de uma ordem topológica? Expected: um nó precisa receber o gradiente completo de todo consumidor antes de passar gradiente para seus filhos.
- **Level 3:** Quantas varreduras em modo forward um modelo com um milhão de pesos precisa para um gradiente? Expected: um milhão, uma por variável de entrada, razão pela qual ninguém treina dessa forma.
- **Level 3:** O que é um número dual e como ele carrega uma derivada? Expected: um par de um valor e uma derivada, onde a parte derivada ao quadrado é zero, então cada regra aritmética carrega a derivada junto.
- **Level 4:** Cite um caso em um sistema de ML em que você escolheria o modo forward. Expected: uma função com uma ou duas entradas e uma saída vetorial grande, onde uma varredura dá a derivada de toda a saída ao longo de uma direção de entrada.

## Wrong answers

- "O modo reverso é mais preciso que o modo forward." Ambos são exatos até o arredondamento de ponto flutuante. A diferença é o custo, não o resultado.
- "O modo forward não lida com composição de funções." Ambos os modos aplicam a regra da cadeia através de cada elo. O modo forward empurra a derivada pelo lado da entrada.
- "Backpropagation é um algoritmo diferente de autodiff em modo reverso." Backpropagation é autodiff em modo reverso aplicado ao grafo da rede, com a loss como a única saída.

## Taught in

A [lição de regra da cadeia e autodiff](../../../phases/01-math-foundations/05-chain-rule-and-autodiff/) compara os dois modos e constrói um motor em modo reverso.
