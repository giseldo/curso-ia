---
id: scale-by-sqrt-dk
title: O fator de escala na atenção por produto escalar
card: coding
kind: code-reading
level: 1
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [coding, screen, ml-depth]
tags: [attention, scaling, softmax-saturation]
minutes: 6
lessons: [phases/07-transformers-deep-dive/02-self-attention-from-scratch]
manuals: []
practice: [scaled-dot-product-attention]
cheatsheet: [transformers-attention]
related: [coding/softmax-shift-max, coding/causal-mask-off-by-one]
updated: 2026-11-03
---

Aqui está uma função de atenção de uma submissão de teste prático:

```python
def attention(Q, K, V):
    scores = Q @ K.T / Q.shape[-1]
    return softmax(scores) @ V
```

Os testes de shape passam e os testes dos pesos de atenção falham. Encontre o bug e explique contra o que o fator correto protege.

## Short answer

As pontuações são divididas pela dimensão da chave em vez de sua raiz quadrada. Produtos escalares de vetores aleatórios crescem com a dimensão, então sem a raiz quadrada a entrada do softmax fica grande demais, o que o satura e mata o gradiente, ou pequena demais, o que achata toda linha na direção da uniforme. A linha correta divide pela raiz quadrada da última dimensão das chaves.

## Full answer

### A correção

```python
def attention(Q, K, V):
    d_k = Q.shape[-1]
    scores = Q @ K.T / np.sqrt(d_k)
    return softmax(scores) @ V
```

### Por que a raiz quadrada

Quando as entradas de uma query e uma chave têm variância unitária, seu produto escalar tem variância igual à dimensão. Seu tamanho típico é portanto a raiz quadrada da dimensão. Dividir por esse tamanho traz as pontuações de volta para escala unitária, onde o softmax tem gradientes úteis. Dividir pela própria dimensão corrige em excesso e deixa toda linha perto da uniforme, então a saída é quase a média dos valores independentemente da query.

### Dois vizinhos desse bug

- Nenhuma escala: com tamanho de cabeça 64 as pontuações brutas chegam às dezenas e o softmax satura para linhas one-hot.
- `K.T` em um tensor em batch: `.T` inverte todos os eixos, então um shape de batch por tokens por features vira features por tokens por batch. Com tamanhos distintos o matmul levanta erro de shape, e quando os tamanhos coincidem ele mistura batches sem erro. Troque apenas os dois últimos eixos.

### Como a prática verifica

A tarefa de prática compara os pesos, não só o shape de saída. Uma escala errada altera todo peso, então uma matriz de pesos de referência pega isso na hora.

## Follow-ups

- **Level 1:** Qual é o shape das pontuações para uma sequência? Expected: tokens por tokens, uma linha por query sobre todas as chaves.
- **Level 2:** Por que testes de shape passam com o fator errado? Expected: escalar não muda shapes; apenas os valores se movem.
- **Level 2:** Como você transpõe as chaves para uma entrada em batch? Expected: troque apenas os dois últimos eixos, por exemplo com `swapaxes(-1, -2)`.

## Wrong answers

- "Qualquer constante funciona, o modelo aprende em volta dela." As projeções aprendidas podem compensar no treino, mas a prática verifica uma referência fixa, e em um modelo treinado o fator errado muda cada cabeça.
- "Divida pelo comprimento da sequência." O crescimento vem da dimensão de features, não do número de tokens.
- "Escalar serve apenas para overflow numérico." O deslocamento pelo máximo dentro do softmax trata overflow; a escala mantém o softmax fora de suas regiões saturada e plana.

## Taught in

A [lição de self-attention](../../../phases/07-transformers-deep-dive/02-self-attention-from-scratch/) explica o fator de escala por raiz quadrada, e a [prática de atenção](../../../practice/scaled-dot-product-attention/) verifica os pesos contra uma referência.
