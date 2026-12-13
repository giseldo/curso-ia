---
id: elementwise-or-matmul
title: Dois produtos no NumPy que imprimem números diferentes
card: math-classical-ml
kind: code-reading
level: 1
roles: [ai-data-engineer, applied-ai-engineer]
rounds: [screen, coding]
tags: [linear-algebra, matrix-multiply, element-wise, numpy]
minutes: 5
lessons: [phases/01-math-foundations/02-vectors-matrices-operations]
manuals: []
practice: []
cheatsheet: [linear-algebra]
related: [math-classical-ml/dense-layer-weight-shape]
updated: 2026-11-03
---

Leia este código e diga o que cada print mostra. Depois me diga qual das duas operações uma camada densa usa, e por quê.

```python
import numpy as np

A = np.array([[1, 2], [3, 4]])
B = np.array([[5, 6], [7, 8]])
print(A * B)
print(A @ B)
```

## Short answer

O asterisco multiplica posições correspondentes, então o primeiro print mostra 5, 12, 21 e 32. O arroba forma produtos escalares de linhas por colunas, então o segundo print mostra 19, 22, 43 e 50. Uma camada usa o arroba, porque toda saída precisa somar sobre todas as entradas.

## Full answer

### Produto elemento a elemento

Ambos os arrays têm o mesmo shape, logo o asterisco pareia cada célula com a célula na mesma posição:

```text
1*5 = 5    2*6 = 12
3*7 = 21   4*8 = 32
```

A ordem de A e B não altera o resultado.

### Produto matricial

O arroba chama o método matmul. A célula (i, j) do resultado é o produto escalar da linha i de A com a coluna j de B:

```text
1*5 + 2*7 = 19    1*6 + 2*8 = 22
3*5 + 4*7 = 43    3*6 + 4*8 = 50
```

A ordem importa. B vezes A dá outros números. Os tamanhos internos devem concordar, e o resultado tem as linhas de A e as colunas de B.

### Qual uma camada usa

Uma camada densa calcula uma ativação de W vezes x mais b. Cada saída mistura todas as entradas com sua própria linha de pesos, o que é o produto escalar dentro de um produto matricial. O produto elemento a elemento aparece em outros lugares do treino, por exemplo quando a taxa de aprendizado escala um gradiente, ou quando uma máscara zera alguns valores. O NumPy executa o produto matricial com rotinas BLAS ajustadas em C e Fortran, o que a lição mede como cerca de 100 vezes mais rápido do que um loop em Python sobre os mesmos números.

## Follow-ups

- **Level 1:** A ordem de A e B importa em cada caso? Expected: não para o produto elemento a elemento, sim para o produto matricial.
- **Level 2:** Qual das duas operações um passo da taxa de aprendizado usa? Expected: um escalar vezes o gradiente, que é uma escala elemento a elemento.
- **Level 2:** Por que o arroba é muito mais veloz que um laço em Python? Expected: ele chama rotinas BLAS em C e Fortran. A lição dá cerca de 100 vezes.
- **Level 3:** Alguém escreve o asterisco para a camada e o código roda sem erro. Como isso é possível? Expected: os shapes por acaso eram iguais, então o produto elemento a elemento rodou e deu valores errados sem erro.

## Wrong answers

- "Ambos imprimem a mesma matriz, o asterisco é outra grafia do arroba." As duas operações seguem regras diferentes e dão números diferentes.
- "O arroba é o produto elemento a elemento e o asterisco é o produto matricial." O arroba chama matmul, que forma produtos escalares de linhas e colunas. O asterisco opera em posições correspondentes.
- "Uma camada densa multiplica cada peso pela sua entrada, então é elemento a elemento." Cada saída também soma sobre todas as entradas. Essa soma é o produto escalar dentro de um produto matricial.

## Taught in

A [lição de vetores e matrizes](../../../phases/01-math-foundations/02-vectors-matrices-operations/) trabalha ambos os produtos manualmente e depois com NumPy.
