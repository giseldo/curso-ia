---
id: softmax-shift-max
title: Por que o softmax subtrai o máximo da linha primeiro
card: coding
kind: code-reading
level: 1
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [coding, screen]
tags: [softmax, numerical-stability, numpy]
minutes: 6
lessons: [phases/07-transformers-deep-dive/02-self-attention-from-scratch]
manuals: []
practice: [softmax-cross-entropy]
cheatsheet: [transformers-attention]
related: [coding/loss-shift-flatten, coding/scale-by-sqrt-dk]
updated: 2026-11-03
---

Um candidato escreve este softmax para um batch de logits e os testes passam em entradas pequenas, mas retornam NaN em uma linha real de atenção:

```python
def softmax(x):
    e = np.exp(x)
    return e / e.sum(axis=-1, keepdims=True)
```

O que está errado, como corrigir e por que a correção não altera o resultado?

## Short answer

Um logit grande transborda a exponencial para infinito, e infinito dividido por infinito é NaN. Subtraia o máximo de cada linha antes da exponencial. O softmax de uma linha não muda quando a mesma constante é subtraída de cada entrada, porque a constante se cancela entre o numerador e o denominador.

## Full answer

### A falha

Pontuações de atenção e logits de modelos de linguagem podem chegar a dezenas ou centenas. A exponencial de um valor assim não cabe em um float, então a linha vira infinita e a divisão dá NaN. Entradas pequenas de teste nunca mostram isso.

### A correção

```python
def softmax(x):
    shifted = x - np.max(x, axis=-1, keepdims=True)
    e = np.exp(shifted)
    return e / e.sum(axis=-1, keepdims=True)
```

Após o deslocamento a maior entrada de cada linha é zero, então a maior exponencial é um e nada transborda. Entradas muito abaixo do máximo sofrem underflow para zero, que é o limite correto.

### Por que o resultado é o mesmo

O softmax de uma linha divide cada exponencial pela soma de todas as exponenciais daquela linha. Subtrair uma constante multiplica toda exponencial pelo mesmo fator, e esse fator se cancela na razão. O deslocamento precisa ser por linha, sobre o último eixo. Um único máximo tomado sobre o batch inteiro não muda a corretude, mas deixa uma linha alta empurrar todas as outras linhas para underflow.

### Mais dois detalhes que mordem

- Mantenha a dimensão com `keepdims=True` para que a subtração faça broadcast ao longo da linha e não ao longo do batch.
- Não subtraia in place quando o chamador ainda precisar dos logits.

## Follow-ups

- **Level 1:** Onde esse mesmo deslocamento aparece dentro da atenção? Expected: no softmax sobre as pontuações escaladas, razão pela qual a lição de atenção escreve primeiro a versão deslocada.
- **Level 2:** Por que um máximo global sobre o batch inteiro é um bug? Expected: uma linha com logit muito alto desloca todas as outras linhas para muito abaixo de zero, então essas linhas sofrem underflow para tudo zero e dividem por zero.
- **Level 2:** A tarefa de prática também pede o gradiente da entropia cruzada média. Qual é ele? Expected: o softmax menos o alvo one-hot, dividido pelo tamanho do batch.

## Wrong answers

- "Limite os logits a uma faixa segura." Limitar altera a distribuição; o deslocamento não.
- "Use float64 e o problema some." Isso apenas move o limiar, e pontuações de atenção ainda transbordam em linhas longas.
- "Subtraia a média em vez do máximo." A média não limita a maior entrada, então uma linha ainda pode transbordar.

## Taught in

A [lição de self-attention](../../../phases/07-transformers-deep-dive/02-self-attention-from-scratch/) constrói o softmax deslocado como primeiro passo, e a [prática de softmax e entropia cruzada](../../../practice/softmax-cross-entropy/) o verifica com logits grandes.
