---
id: block-parameter-count
title: Conte na mão os parâmetros de uma pilha decoder
card: transformers
kind: estimate
level: 3
roles: [inference-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [ml-depth, screen]
tags: [parameter-count, feed-forward, swiglu, embeddings, estimation]
minutes: 10
lessons: [phases/07-transformers-deep-dive/05-full-transformer]
manuals: []
practice: []
cheatsheet: [transformers-attention]
related: [transformers/residual-stream-and-dropout]
updated: 2026-11-03
---

Conte os parâmetros de uma pilha decoder com largura de modelo 4096, 32 camadas e uma rede feed-forward SwiGLU com expansão de 2.6. Depois adicione um embedding e um head de saída não compartilhados (untied) para um vocabulário de 128K. Onde o total vai parar e por que o modelo publicado desse tamanho é um pouco diferente?

## Short answer

Por bloco, a atenção consome `4 d^2` para as quatro projeções e a SwiGLU consome `3 d (r d)`, cerca de `3 r d^2`. Com a largura e a expansão dadas, isso dá cerca de 67M mais 131M, cerca de 198M por bloco, e 32 blocos dão cerca de 6.3B. O embedding e o head não compartilhados somam cerca de 1B, então a pilha fica perto dos 8B publicados. O modelo real usa grouped-query attention, que encolhe as projeções de key e value, e uma FFN mais larga com expansão de 3.5, o que move parâmetros da atenção para a FFN enquanto o total permanece próximo.

## Full answer

### A aritmética por bloco

```text
attention:  Q, K, V, O projections, each d x d        -> 4 d^2
FFN:        three matrices of d x (r d)               -> 3 r d^2
norms:      two vectors of length d                   -> negligible
```

Com `d = 4096` e `r = 2.6`:

```text
4 * 4096^2        = about 67M
3 * 2.6 * 4096^2  = about 131M
per block         = about 198M
32 blocks         = about 6.3B
```

### Os embeddings

Um modelo não compartilhado (untied) tem um embedding de tokens de shape `(vocab, d)` e um head separado do mesmo tamanho. Em 128K por 4096, o par soma cerca de 1B. Um modelo com pesos compartilhados (tied) divide a matriz e economiza metade disso.

### Por que o número publicado difere

Duas escolhas de arquitetura deslocam a contagem sem mudar muito o total:

1. **Grouped-query attention.** As projeções de key e value mapeiam `d` para `n_kv_heads * d_head` em vez de `d` para `d`, então a atenção guarda menos de `4 d^2` parâmetros.
2. **Uma FFN mais larga.** O modelo publicado usa uma expansão de cerca de 3.5, então a FFN guarda mais do que os `3 * 2.6 * d^2` contados acima.

O total ainda cai perto de 8B. A FFN guarda cerca de dois terços dos parâmetros do bloco em qualquer uma das versões.

### Para que serve a contagem

Memória para os pesos em um determinado tipo de dado, o limite no orçamento de cache que sobra na placa e uma checagem de sanidade quando um arquivo de configuração ou um model card parece errado.

## Follow-ups

- **Level 2:** Por que as normalizações são desprezíveis? Expected: cada normalização é um ou dois vetores de comprimento d, milhares de parâmetros contra milhões por matriz.
- **Level 3:** Como grouped-query attention muda a contagem por bloco? Expected: as projeções K e V encolhem para `d` por `n_kv_heads * d_head`, então a atenção guarda menos de `4 d^2`.
- **Level 3:** Por que um fator 4 com duas matrizes equivale a cerca de 2.6 com três? Expected: `2 * 4 d^2 = 8 d^2` e `3 * 2.6 d^2` dá cerca de `8 d^2`; o bloco moderno manteve o orçamento de parâmetros e mudou a ativação.
- **Level 4:** A equipe compartilha (ties) o embedding e o head. O que muda na contagem e o que você verifica? Expected: cerca de metade do 1B desaparece; verifique se os logits de saída ainda usam a transposta do embedding e se a qualidade se mantém.

## Wrong answers

- "A contagem de parâmetros cresce com o comprimento da sequência." Nenhum peso depende da sequência; o comprimento muda a memória de ativação e o cômputo, não os parâmetros.
- "O embedding é um erro de arredondamento." Em 128K por 4096 ele tem cerca de 1B, mais de um décimo do modelo.
- "A atenção é onde está a maioria dos parâmetros." A FFN guarda cerca de dois terços de cada bloco.

## Taught in

A [lição de transformer completo](../../../phases/07-transformers-deep-dive/05-full-transformer/) faz essa contagem e explica a diferença publicada.
