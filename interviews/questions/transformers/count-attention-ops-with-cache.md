---
id: count-attention-ops-with-cache
title: Conte o trabalho da atenção para 100 tokens gerados
card: transformers
kind: estimate
level: 1
roles: [inference-engineer, applied-ai-engineer]
rounds: [screen, ml-depth]
tags: [kv-cache, autoregressive, complexity, decoding]
minutes: 6
lessons: [phases/07-transformers-deep-dive/12-kv-cache-flash-attention, phases/07-transformers-deep-dive/07-gpt-causal-language-modeling]
manuals: []
practice: [kv-cache-append]
cheatsheet: [inference-optimization]
related: [transformers/causal-mask-minus-infinity, inference-serving/kv-pool-users-fit]
updated: 2026-11-03
---

Um decoder gera 100 tokens um de cada vez a partir de um prompt vazio. Conte os estados de token que cada loop calcula para o prefixo: um loop ingênuo e um loop que armazena em cache chaves e valores de tokens anteriores. Depois conte as comparações query-key que permanecem com o cache e diga o que o cache deixa de fora deliberadamente.

## Short answer

O loop ingênuo passa todo token do prefixo pela camada novamente a cada passo, então calcula 1 mais 2 mais 3 e assim por diante até 100 estados de token, o que dá 5050 e cresce com o quadrado do comprimento. Com as chaves e os valores armazenados, cada passo calcula apenas o estado do novo token, 100 no total. A nova query ainda encontra toda chave armazenada, então o loop com cache ainda faz 5050 comparações query-key: o cache remove os vetores de key e value recalculados, não as comparações. O cache não guarda queries, porque um token passado nunca faz uma pergunta novamente; apenas o token mais novo faz.

## Full answer

### Por que o prefixo pode ser reutilizado

Todo estado oculto de um token de prefixo é determinístico depois de calculado, e a máscara causal significa que ele nunca depende de um token posterior. Logo, a key e o value do token t são os mesmos no passo t mais um e no passo t. Recalculá-los é desperdício puro.

### Os dois loops

```text
naive:   step t recomputes t token states       -> 1 + 2 + ... + N = N (N + 1) / 2
cached:  step t computes one new token state    -> N
cached:  its one query meets t stored keys      -> N (N + 1) / 2 comparisons
```

Para N igual a 100 a contagem ingênua é de 5050 estados de token e a contagem com cache é 100. O código da lição roda um exemplo de dez tokens e conta comparações query-key em vez disso: ele imprime a mesma contagem para ambos os loops e confirma que as saídas batem. Com 100 tokens essas comparações totalizam 5050 nos dois loops, então o próprio passo de atenção ainda cresce com o comprimento a cada passo. Para uma resposta de alguns milhares de tokens, a contagem ingênua de estados de token fica na casa dos milhões, a maioria redundante.

### O que é armazenado

Por camada e por cabeça, duas listas crescentes: as keys e os values de cada token até o momento.

```python
class KVCache:
    def append(self, layer, head, k, v):
        self.K[layer][head].append(k)
        self.V[layer][head].append(v)
```

A memória cresce linearmente com o comprimento gerado; esse é o preço por não recalcular o prefixo.

### Por que queries não são armazenadas

A query de um token é usada uma vez, no passo em que aquele token é o mais novo. Depois disso, o token é apenas consultado, nunca consulta. Armazenar queries custaria memória e não compraria nada.

### O que não desaparece

A geração continua serial: o passo t precisa do token do passo t menos um. A lição chama isso de imposto autorregressivo. O treinamento evita isso processando a sequência inteira em um passo mascarado; a inferência não pode.

## Follow-ups

- **Level 1:** O que cresce na memória conforme a geração avança? Expected: as keys e os values armazenados, por camada e por cabeça, uma entrada por token gerado.
- **Level 2:** Por que a key de um token de prefixo continua válida depois que novos tokens chegam? Expected: a máscara causal significa que seu estado oculto só dependeu de tokens anteriores, então tokens posteriores não podem alterá-lo.
- **Level 2:** Você edita uma palavra no meio do prompt. O que acontece com o cache? Expected: tudo daquela posição em diante fica inválido e precisa ser recalculado; a parte anterior permanece válida.
- **Level 3:** Quando a atenção passa a ser limitada por tráfego de memória em vez de aritmética? Expected: quando a matriz de scores N por N é grande o suficiente para que movê-la pela memória domine; a lição coloca isso em cerca de 2K tokens ou mais.

## Wrong answers

- "O cache guarda os pesos de atenção." Ele guarda keys e values; os pesos são recalculados a partir da nova query a cada passo.
- "O cache economiza memória." Ele custa memória e economiza cômputo; a troca é memória pelos vetores de key e value recalculados.
- "Queries também precisam ser armazenadas." A query de um token passado nunca é usada novamente.

## Taught in

A [lição de KV cache](../../../phases/07-transformers-deep-dive/12-kv-cache-flash-attention/) conta os dois loops e a [lição de modelagem de linguagem causal](../../../phases/07-transformers-deep-dive/07-gpt-causal-language-modeling/) explica por que a geração é serial.
