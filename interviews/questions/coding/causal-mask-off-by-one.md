---
id: causal-mask-off-by-one
title: Máscara causal que bloqueia o próprio token
card: coding
kind: code-reading
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [coding, debugging]
tags: [attention, causal-mask, decoder]
minutes: 8
lessons: [phases/07-transformers-deep-dive/02-self-attention-from-scratch]
manuals: []
practice: [scaled-dot-product-attention]
cheatsheet: [transformers-attention]
related: [coding/scale-by-sqrt-dk, coding/loss-shift-flatten]
updated: 2026-11-03
---

A atenção de um decoder retorna um vetor nulo na primeira linha de toda sequência. O código da máscara é:

```python
def causal_mask(T):
    return np.triu(np.ones((T, T), dtype=bool), k=0)

weights = softmax(scores)
weights[mask] = 0
out = weights @ V
```

Duas coisas estão erradas. Encontre ambas e explique o que cada uma faz com a saída.

## Short answer

A máscara usa deslocamento diagonal zero, então todo token bloqueia a si mesmo e o primeiro token não tem nenhuma chave permitida, o que deixa uma linha vazia. A máscara também é aplicada depois do softmax, então as linhas deixam de somar um. Construa a máscara com deslocamento de um e defina as pontuações bloqueadas para um valor muito negativo antes do softmax.

## Full answer

### Bug um: a diagonal

Uma máscara causal deixa a posição `i` ver as posições de zero até `i`, ela mesma incluída. `np.triu` com `k=0` mantém a diagonal no conjunto bloqueado. Para a primeira query toda chave está bloqueada, então esse código zera a primeira linha inteira de pesos e a primeira linha de saída fica zero. Se você apenas mover a máscara para antes do softmax e preencher com infinito negativo, aquela linha não tem nada para normalizar e a divisão produz NaN. Use `k=1` para que a diagonal permaneça visível.

### Bug dois: mascarar após o softmax

Zerar pesos após a normalização deixa cada linha somando menos que um, exatamente pela massa que as chaves futuras receberam. A saída então encolhe e o modelo treina contra uma escala móvel. A máscara precisa agir sobre as pontuações antes do softmax, definindo entradas bloqueadas para um valor muito negativo, para que suas exponenciais sejam zero e as entradas restantes se renormalizem.

### O código corrigido

```python
def causal_mask(T):
    return np.triu(np.ones((T, T), dtype=bool), k=1)

scores = np.where(mask, -1e9, scores)
weights = softmax(scores)
out = weights @ V
```

### Por que ambos os bugs passam em um teste de shape

Nenhum dos dois bugs altera um shape. Apenas uma verificação dos pesos, ou uma verificação de que a primeira linha de saída não é zero, os expõe. A tarefa de prática verifica os pesos causais contra uma referência e inclui a primeira linha.

## Follow-ups

- **Level 2:** Por que um número muito negativo e não infinito negativo? Expected: infinito funciona na maioria dos frameworks, mas uma linha totalmente mascarada produz NaN, enquanto um valor finito mantém a aritmética definida.
- **Level 2:** Como a máscara interage com a dimensão de batch? Expected: a máscara é tokens por tokens e faz broadcast por batches e cabeças; ela é construída uma vez por comprimento de sequência.
- **Level 3:** O mesmo modelo é usado para prefill e depois um token por vez. A máscara muda? Expected: em tempo de decodificação a única query vê toda chave em cache, então nenhuma máscara é necessária para esse passo; a regra causal já foi aplicada quando essas chaves foram produzidas.
- **Level 3:** Uma máscara de padding e uma máscara causal precisam se aplicar juntas. Como você as combina? Expected: combine as máscaras booleanas com um ou lógico antes de mascarar as pontuações, para que uma chave com padding fique bloqueada para toda query.

## Wrong answers

- "Zere os pesos bloqueados e renormalize as linhas." Funciona numericamente, mas dobra o trabalho; mascarar as pontuações antes do softmax faz a renormalização de graça.
- "O primeiro token deve atender a nada." O primeiro token precisa atender a si mesmo; uma linha vazia não tem distribuição válida.
- "Use uma matriz triangular inferior de uns como máscara." Uma matriz de uns marca as entradas permitidas, então precisa ser invertida antes de ser usada como máscara de entradas bloqueadas.

## Taught in

A [lição de self-attention](../../../phases/07-transformers-deep-dive/02-self-attention-from-scratch/) pede a máscara como primeiro exercício, e a [prática de atenção](../../../practice/scaled-dot-product-attention/) testa a primeira linha dos pesos mascarados.
