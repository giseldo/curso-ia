---
id: gqa-mla-cache-tradeoff
title: Escolha a variante de atenção para um decoder 70B
card: transformers
kind: tradeoff
level: 2
roles: [inference-engineer, applied-ai-engineer]
rounds: [ml-depth, system-design]
tags: [grouped-query-attention, multi-query-attention, latent-attention, kv-cache]
minutes: 10
lessons: [phases/07-transformers-deep-dive/03-multi-head-attention, phases/07-transformers-deep-dive/12-kv-cache-flash-attention]
manuals: []
practice: [grouped-query-attention]
cheatsheet: [attention-variants]
related: [transformers/heads-are-nearly-free, inference-serving/kv-pool-users-fit]
updated: 2026-11-03
---

Você está escolhendo a variante de atenção para um novo decoder da classe 70B: multi-head completa, multi-query, grouped-query ou MLA com seu latente comprimido. O que cada uma faz com a memória que a decodificação mantém por token e do que você abre mão em cada caso?

## Short answer

Todas as quatro mantêm o mesmo número de cabeças de query; elas diferem em quantas cabeças de key e value existem, e apenas as keys e os values são armazenados durante a decodificação. Multi-query compartilha uma única cabeça de key-value entre todas as cabeças de query, oferecendo o menor cache e alguma perda de qualidade. Grouped-query usa um grupo de cabeças de key-value, reduz o cache por `n_heads / n_kv_heads` e mantém quase toda a qualidade, razão pela qual é o padrão. Latent attention comprime keys e values em um vetor de baixo posto (low-rank) e descomprime na hora da atenção, economizando ainda mais memória e pagando FLOPs extras.

## Full answer

### A linhagem

| Variante | Cabeças de query | Cabeças de key-value | Custo de cache |
|---|---|---|---|
| Multi-head | N | N | completo |
| Multi-query | N | 1 | menor, perda de qualidade |
| Grouped-query | N | G, por exemplo N / 8 | encolhe por N / G |
| Multi-head latent | N | comprimido para um latente de baixo posto | ainda menor, mais cômputo |

### O que o cache armazena

Por camada e por token, os bytes armazenados são `2 * n_kv_heads * d_head * dtype_size`, onde o 2 conta a key e o value. A query de um token passado nunca é necessária novamente, então não é armazenada. Um modelo da classe 70B com 80 camadas, tamanho de cabeça 128 e 8 cabeças de key-value em um tipo de 16 bits ocupa 4096 bytes por token por camada, cerca de 10 GiB para um contexto de 32K e 40 GiB em 128K. O mesmo modelo com 64 cabeças de key-value ocuparia 8 vezes mais, cerca de 80 GiB em 32K. Isso é toda a memória de um grande acelerador gasta em uma única requisição.

### O lado da qualidade

Grouped-query mantém as cabeças de query, então cada cabeça ainda faz sua própria pergunta; ela apenas compartilha as respostas que pode consultar. O trabalho publicado converte checkpoints multi-head treinados para grouped-query com um fine-tune e relata qualidade quase integral. Multi-query compartilha um único conjunto de respostas entre todas as cabeças e perde mais. Latent attention troca cômputo por memória: o latente precisa ser projetado de volta para keys e values a cada passo.

### Grouped-query em código

Apenas as projeções de key e value mudam. Elas produzem `n_kv_heads` cabeças, e cada uma é repetida para igualar às cabeças de query:

```python
def gqa_project(X, W, n_kv_heads, n_heads):
    kv = split_heads(X @ W, n_kv_heads)
    repeat = n_heads // n_kv_heads
    return np.repeat(kv, repeat, axis=0)
```

Na inferência apenas as `n_kv_heads` cópias ficam no cache, não as repetidas.

### A escolha

Para um decoder 70B com contextos longos para atender, grouped-query com um grupo pequeno é o padrão seguro. Latent attention é a escolha quando a memória é a restrição limitante e você aceita o custo de cômputo e a engenharia.

## Follow-ups

- **Level 2:** Quais números definem os bytes armazenados por token? Expected: camadas, cabeças de key-value, tamanho da cabeça e bytes por valor, vezes 2 para a key e o value; a contagem de parâmetros não entra.
- **Level 3:** Por que latent attention custa mais cômputo por passo? Expected: o latente armazenado precisa ser projetado de volta para keys e values completos a cada passo de decodificação antes que os scores sejam calculados.
- **Level 3:** Dá para migrar um checkpoint multi-head existente para grouped-query? Expected: sim, o artigo de grouped-query converte checkpoints treinados e faz fine-tuning; meça a qualidade na sua própria avaliação antes de publicar.
- **Level 4:** O produto quer contextos de 128K com batch size um em uma placa de 40 GB. Qual variante e o que mais? Expected: grouped-query sozinha já enche a placa em 128K, então use latent attention ou um tipo menor para key-value, e os pesos ainda precisam da própria memória.

## Wrong answers

- "Grouped-query reduz o cômputo da atenção." Os scores ainda são calculados para cada cabeça de query; a economia está nas keys e values armazenados.
- "Multi-query é de graça." Ela compartilha um único conjunto de respostas entre todas as cabeças e a lição registra perda de qualidade.
- "O tamanho do cache segue a contagem de parâmetros." Ele segue as cabeças de key-value, as camadas, o tamanho da cabeça e o tipo de dado.

## Taught in

A [lição de multi-head attention](../../../phases/07-transformers-deep-dive/03-multi-head-attention/) traz as variantes e o código de grouped-query, e a [lição de KV cache](../../../phases/07-transformers-deep-dive/12-kv-cache-flash-attention/) faz a aritmética de memória.
