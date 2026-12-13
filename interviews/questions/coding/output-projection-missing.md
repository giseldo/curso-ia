---
id: output-projection-missing
title: Cabeças de atenção que nunca se misturam
card: coding
kind: debug
level: 3
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [coding, debugging, ml-depth]
tags: [multi-head-attention, output-projection, softmax-axis]
minutes: 10
lessons: [phases/07-transformers-deep-dive/03-multi-head-attention]
manuals: []
practice: [multi-head-split-merge]
cheatsheet: [transformers-attention]
related: [coding/split-heads-reshape, coding/gqa-repeat-not-tile]
updated: 2026-11-03
---

Um forward de atenção multi-head passa nos testes de split e merge, mas falha no teste ponta a ponta contra uma referência, e um checkpoint treinado carregado nele gera texto sem sentido:

```python
def multi_head_attention(x, w_q, w_k, w_v, w_o, n_heads):
    Q, K, V = split_heads(x @ w_q, n_heads), split_heads(x @ w_k, n_heads), split_heads(x @ w_v, n_heads)
    d_head = Q.shape[-1]
    scores = Q @ K.swapaxes(-1, -2) / np.sqrt(d_head)
    weights = softmax(scores, axis=-2)
    return merge_heads(weights @ V), weights
```

Encontre ambos os defeitos e explique o que cada um faz com o modelo.

## Short answer

O softmax normaliza sobre o eixo de query em vez do eixo de key, então cada coluna soma um e os pesos de uma query deixam de formar uma distribuição sobre as chaves. A projeção de saída também está ausente: as cabeças mescladas são retornadas sem a multiplicação por `w_o`, que é o único lugar onde as cabeças trocam informação. Normalize sobre o último eixo e multiplique o resultado mesclado pela matriz de saída.

## Full answer

### Defeito um: o eixo do softmax

As pontuações têm shape batch, cabeças, queries, chaves. Cada linha de query precisa virar uma distribuição sobre as chaves, então o softmax roda sobre o último eixo. Sobre o penúltimo eixo cada coluna de chave soma um entre queries, e a soma ponderada de valores deixa de significar "a que este token atende".

### Defeito dois: a projeção de saída

Cada cabeça calcula atenção em seu próprio subespaço e as cabeças nunca interagem durante o cálculo da atenção em si. A concatenação seguida da matriz de saída é onde as cabeças se misturam. Sem ela, a saída do modelo é uma pilha de resultados independentes por cabeça, a camada seguinte vê uma função diferente daquela para a qual os pesos foram treinados e um checkpoint carregado produz ruído.

### A função corrigida

```python
def multi_head_attention(x, w_q, w_k, w_v, w_o, n_heads):
    Q = split_heads(x @ w_q, n_heads)
    K = split_heads(x @ w_k, n_heads)
    V = split_heads(x @ w_v, n_heads)
    d_head = Q.shape[-1]
    scores = Q @ K.swapaxes(-1, -2) / np.sqrt(d_head)
    weights = softmax(scores, axis=-1)
    return merge_heads(weights @ V) @ w_o, weights
```

### Por que os testes de reshape passaram

Ambos os defeitos vivem depois do split e antes do merge, ou depois do merge. Os helpers de reshape estão corretos, e os shapes da saída final batem com a referência porque `w_o` é quadrada. Apenas uma comparação de valores contra uma referência, ou um checkpoint real, os expõe.

### Por que a escala ainda está certa

A divisão usa o tamanho da cabeça, não a largura completa. Essa parte da submissão está correta; dividir pela raiz quadrada da largura completa é um terceiro erro comum que a prática também testa.

## Follow-ups

- **Level 3:** Por que a projeção de saída tem shape largura completa por largura completa? Expected: ela mapeia a concatenação de todas as cabeças, que tem a largura completa, de volta para a largura do modelo, e é a única matriz que lê de todas as cabeças.
- **Level 3:** Qual teste você adicionaria para pegar a projeção ausente cedo? Expected: um caso em que `w_o` não seja a identidade, para que as saídas projetada e não projetada difiram.
- **Level 4:** Um estudo de sondagem descobre que uma cabeça atende ao token anterior. Onde neste código o resultado dessa cabeça chega ao fluxo residual? Expected: apenas pelo seu bloco de colunas na concatenação e pelas linhas de `w_o` que o leem; `w_o` decide quanto dessa cabeça a próxima camada vê.

## Wrong answers

- "O eixo do softmax não importa porque as pontuações são simétricas." Pontuações são query por chave e não são simétricas; as duas normalizações diferem para toda entrada real.
- "Pule a projeção de saída para economizar parâmetros; o merge já recombina as cabeças." O merge apenas concatena; sem a projeção as cabeças nunca interagem.
- "Use a identidade para a projeção de saída quando um checkpoint não tiver uma." Um checkpoint treinado sempre tem uma; um tensor ausente significa que o mapa de nomes está errado.

## Taught in

A [lição de atenção multi-head](../../../phases/07-transformers-deep-dive/03-multi-head-attention/) explica que cabeças só se misturam pela projeção de saída, e a [prática de split e merge](../../../practice/multi-head-split-merge/) verifica o eixo do softmax e a projeção.
