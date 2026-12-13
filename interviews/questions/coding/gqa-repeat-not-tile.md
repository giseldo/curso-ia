---
id: gqa-repeat-not-tile
title: GQA que pareia cabeças de query com o grupo errado
card: coding
kind: code-reading
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [coding, ml-depth]
tags: [gqa, kv-heads, attention-variants]
minutes: 10
lessons: [phases/07-transformers-deep-dive/03-multi-head-attention]
manuals: []
practice: [grouped-query-attention]
cheatsheet: [attention-variants]
related: [coding/gqa-checkpoint-pooling, coding/split-heads-reshape]
updated: 2026-11-03
---

Uma implementação de GQA repete as cabeças K e V até a contagem de cabeças de query com esta linha, onde `kv` tem shape batch, grupos, tokens, tamanho da cabeça:

```python
kv_full = np.tile(kv, (1, n_heads // n_kv_heads, 1, 1))
```

Os shapes batem e as saídas ficam erradas para toda configuração com mais de um grupo. Explique qual cabeça de query acaba com qual grupo e escreva a expansão correta.

## Short answer

Tiling repete o bloco inteiro de grupos, então a cabeça de query `h` lê o grupo `h` módulo o número de grupos. A convenção é que cabeças de query consecutivas compartilham um grupo: a cabeça `h` lê o grupo `h` dividido inteiro pelo fator de repetição. Repita cada grupo no lugar ao longo do eixo de cabeças em vez de fazer tiling do bloco.

## Full answer

### Os dois layouts

Com quatro cabeças de query e dois grupos o fator de repetição é dois. A expansão correta dá a sequência de grupos `0, 0, 1, 1`: as duas primeiras cabeças de query compartilham o grupo zero e as duas seguintes compartilham o grupo um. O tiling dá `0, 1, 0, 1`, então as cabeças um e dois trocam de par. Toda cabeça ainda tem um tensor de chave e valor com o shape certo, por isso nenhuma verificação de shape falha, mas metade das cabeças atende com as chaves erradas.

### A correção

```python
def repeat_kv(kv, n_heads):
    B, G, T, d_head = kv.shape
    if n_heads % G:
        raise ValueError("query heads must be a multiple of kv heads")
    r = n_heads // G
    return np.repeat(kv, r, axis=1)
```

`np.repeat` ao longo do eixo de grupo copia cada grupo `r` vezes ao lado de si mesmo, o que produz o mapeamento por divisão inteira. A verificação de divisibilidade pertence a este ponto, porque um fator de repetição não inteiro trunca silenciosamente e descarta cabeças.

### Por que o mapeamento é uma convenção e não uma escolha

Os pesos de projeção de um checkpoint treinado foram aprendidos sob um único mapeamento. A lição de multi-head descreve a linhagem: atenção multi-head com um grupo por cabeça, atenção multi-query com um único grupo compartilhado e a forma agrupada no meio com as primeiras `r` cabeças no grupo zero. Um modelo convertido de pesos multi-head por pooling de cabeças consecutivas só funciona se a atenção ler os grupos na mesma ordem consecutiva.

### Por que existe

Apenas `G` cabeças de chave e valor vivem no cache em vez de `H`, então o cache encolhe pelo fator `H / G` enquanto a qualidade fica próxima da atenção multi-head padrão. O exemplo da lição é um modelo aberto grande que pareia 64 cabeças de query com apenas 8 grupos compartilhados.

## Follow-ups

- **Level 3:** Com um grupo, o que a função calcula? Expected: atenção multi-query; toda cabeça de query compartilha a única cabeça de chave e valor.
- **Level 3:** De onde vem o fator de escala após a repetição? Expected: a raiz quadrada do tamanho da cabeça, igual à atenção multi-head; dividir pela raiz quadrada da largura completa é um outro bug comum.
- **Level 4:** Como um framework evita materializar as cópias repetidas? Expected: ele faz broadcast do eixo de grupo dentro do kernel de atenção, ou a chamada de atenção aceita menos cabeças de chave e valor diretamente, de modo que a memória guarda apenas os grupos.

## Wrong answers

- "Tile e repeat dão o mesmo resultado quando os shapes batem." Eles geram atribuições diferentes de cabeça para grupo; apenas uma corresponde aos pesos treinados.
- "Faça a média dos grupos e use um tensor de chave para todas as cabeças." Isso transforma o modelo em atenção multi-query com pesos para os quais não foi treinado.
- "O mapeamento não importa porque a atenção é invariante a permutações." A atenção é invariante sobre chaves dentro de uma cabeça, não sobre qual cabeça de chave uma cabeça de query lê.

## Taught in

A [lição de atenção multi-head](../../../phases/07-transformers-deep-dive/03-multi-head-attention/) traz a variante grouped-query e sua repetição, e a [prática de grouped-query](../../../practice/grouped-query-attention/) verifica o mapeamento de cabeça para grupo.
