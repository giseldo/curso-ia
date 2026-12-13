---
id: gqa-checkpoint-pooling
title: Converta um checkpoint multi-head para grouped-query
card: coding
kind: estimate
level: 4
roles: [inference-engineer, applied-ai-engineer]
rounds: [coding, ml-depth]
tags: [gqa, kv-cache, checkpoint-conversion, memory]
minutes: 15
lessons: [phases/07-transformers-deep-dive/03-multi-head-attention]
manuals: []
practice: [grouped-query-attention]
cheatsheet: [attention-variants, inference-optimization]
related: [coding/gqa-repeat-not-tile, coding/split-heads-reshape]
updated: 2026-11-03
---

Você tem um modelo treinado com 64 cabeças de query e 64 cabeças K/V, e quer servi-lo com 8 grupos K/V para encolher o cache. Escreva a função que agrupa por média a projeção de chaves do checkpoint em grupos, diga por qual fator a memória de cache para chaves e valores cai e explique por que o modelo agrupado precisa de mais treino antes de ficar utilizável.

## Short answer

O grupo `g` da nova projeção é a média das cabeças consecutivas `g r` até `g r + r - 1`, onde `r` é o número de cabeças de query por grupo, tomada sobre as colunas da matriz de projeção. O cache guarda chaves e valores para apenas 8 grupos em vez de 64, então essa memória cai por um fator de oito. A média de várias cabeças não é uma cabeça com a qual o modelo foi treinado, então a qualidade cai até que uma execução curta de treino contínuo adapte as cabeças de query ao grupo compartilhado.

## Full answer

### O pooling

```python
def mean_pool_kv_heads(w, n_heads, n_kv_heads):
    if n_heads % n_kv_heads:
        raise ValueError("query heads must be a multiple of kv heads")
    D, cols = w.shape
    d_head = cols // n_heads
    r = n_heads // n_kv_heads
    grouped = w.reshape(D, n_kv_heads, r, d_head)
    return grouped.mean(axis=2).reshape(D, n_kv_heads * d_head)
```

O reshape coloca os grupos primeiro e as cabeças dentro de um grupo em seguida, porque as cabeças de um grupo são blocos consecutivos de colunas. Fazer reshape como `(D, r, G, d_head)` agrupa cabeças separadas por `G`, o que dá um shape correto com os grupos errados. A média, não a soma, mantém a escala das chaves projetadas próxima da original, para que as pontuações de atenção fiquem na faixa.

### O fator de memória

O cache armazena um vetor de chave e um de valor por camada, por cabeça e por token. O número de cabeças de query não entra. Passar de 64 para 8 cabeças de chave e valor divide os bytes armazenados por token por oito, que é o exemplo que a lição de multi-head dá para um modelo aberto grande. Os pesos caem bem menos, porque as projeções de query e de saída permanecem iguais e apenas as projeções de chave e valor encolhem.

### Por que precisa de treino

As cabeças de query foram treinadas contra suas próprias cabeças de chave. Após o pooling, oito cabeças de query leem uma única cabeça de chave média que nenhuma delas viu no treino. A linhagem da lição descreve a adaptação de checkpoints MHA para GQA como uma receita com etapa de treino contínuo; o pooling dá um ponto de partida próximo do original, e o uptraining recupera a maior parte da qualidade. Servir os pesos agrupados diretamente funciona, mas a avaliação precisa ser reexecutada antes de publicar.

### O que não muda

O tamanho da cabeça, a projeção de query, a projeção de saída e a própria função de atenção são os mesmos. Apenas as projeções de chave e valor e a repetição dentro da atenção mudam, então o resto do loader e do bloco fica intacto.

## Follow-ups

- **Level 3:** Por que agrupar cabeças consecutivas e não uma a cada oito? Expected: a atenção lê o grupo `h` dividido inteiro por `r` para a cabeça de query `h`, então as cabeças agrupadas precisam ser as que vão compartilhar um grupo.
- **Level 4:** Como a economia de cache muda quando o modelo é servido com contexto maior? Expected: não muda como fator; a economia é por token, então os bytes absolutos economizados crescem com o número de tokens mantidos.
- **Level 4:** A variante multi-head latent comprime chaves e valores em um latente de baixo posto. O que ela troca pela economia extra? Expected: computação, porque o latente precisa ser projetado de volta para chaves e valores completos no momento da atenção.

## Wrong answers

- "O pooling é sem perdas já que a média preserva a chave média." As cabeças individuais se perdem; as queries foram treinadas contra elas, então a qualidade cai até o modelo ser adaptado.
- "O cache encolhe pela razão entre cabeças de query e cabeças totais." Apenas cabeças de chave e valor vivem no cache; o fator é a contagem antiga de cabeças de chave e valor sobre a nova contagem.
- "Some as cabeças para que nenhuma informação se perca." A soma escala as chaves pelo tamanho do grupo e empurra as pontuações para fora da faixa para a qual o softmax foi treinado.

## Taught in

A [lição de atenção multi-head](../../../phases/07-transformers-deep-dive/03-multi-head-attention/) traz a linhagem grouped-query e o fator de cache, e a [prática de grouped-query](../../../practice/grouped-query-attention/) implementa o pooling de um checkpoint multi-head.
