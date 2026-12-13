---
id: split-heads-reshape
title: Divida cabeças com shape certo e números errados
card: coding
kind: code-reading
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [coding, debugging]
tags: [multi-head-attention, reshape, transpose]
minutes: 8
lessons: [phases/07-transformers-deep-dive/03-multi-head-attention]
manuals: []
practice: [multi-head-split-merge]
cheatsheet: [transformers-attention]
related: [coding/output-projection-missing, coding/gqa-repeat-not-tile]
updated: 2026-11-03
---

Uma submissão divide um tensor de shape batch, tokens, features em cabeças com uma única chamada:

```python
def split_heads(x, n_heads):
    B, T, D = x.shape
    return x.reshape(B, n_heads, T, D // n_heads)
```

O teste de shape passa e todos os testes de atenção falham. Explique o que a função realmente fez com os dados e escreva a versão correta.

## Short answer

O reshape sozinho reinterpreta a memória. Ele mantém os bytes na ordem e os rotula de novo, então o eixo de cabeças corta através de tokens e features em vez de fatiar o eixo de features. A divisão correta faz reshape para batch, tokens, cabeças, tamanho da cabeça e depois transpõe os eixos de token e cabeça, para que a cabeça `h` guarde um bloco contíguo de `d_head` colunas vizinhas para cada token.

## Full answer

### O que o bug faz

Memória row-major lista features do token zero, depois features do token um, e assim por diante. Fazer reshape direto para batch, cabeças, tokens, tamanho da cabeça fatia essa lista plana em pedaços iguais. A primeira "cabeça" passa a guardar os primeiros `T` vezes `d_head` números, que são os vetores completos de features dos primeiros tokens, não uma fatia de cada token. Os shapes concordam. Os números ficam embaralhados.

### A correção

```python
def split_heads(x, n_heads):
    B, T, D = x.shape
    if D % n_heads:
        raise ValueError("features must divide into heads")
    d_head = D // n_heads
    return x.reshape(B, T, n_heads, d_head).transpose(0, 2, 1, 3)


def merge_heads(x):
    B, H, T, d_head = x.shape
    return x.transpose(0, 2, 1, 3).reshape(B, T, H * d_head)
```

Faça reshape para batch, tokens, cabeças, tamanho da cabeça primeiro, o que apenas divide o último eixo. Depois transpõe para que o eixo de cabeças venha antes do eixo de tokens. O merge são as mesmas duas operações na ordem inversa. Um reshape e um transpose, sem loop; é isso também que a versão de framework faz por baixo dos panos.

### A variante com stride do bug

Uma segunda versão errada dá à cabeça `h` as colunas `h`, `h + H`, `h + 2H` e assim por diante. Isso fatia o eixo de features, então a atenção por cabeça roda, mas não bate com a convenção de que cada cabeça possui um bloco contíguo de colunas, e um checkpoint treinado com o layout padrão não carrega mais nela.

### Como testar

`merge_heads(split_heads(x, H))` precisa retornar `x` exatamente, e `split_heads(x, H)[b, h, t, j]` precisa igualar `x[b, t, h * d_head + j]`. A segunda verificação é a que falha para ambas as versões erradas.

## Follow-ups

- **Level 2:** Por que o teste de ida e volta pega o bug do reshape puro? Expected: `merge_heads` transpõe os eixos de cabeça e token antes de fazer reshape, então não desfaz um reshape puro e as features voltam em outra ordem; apenas um merge escrito como reshape puro esconderia o bug.
- **Level 2:** O que o fator de escala se torna após a divisão? Expected: a raiz quadrada do tamanho da cabeça, não da dimensão completa de features.
- **Level 3:** Após a divisão, como a atenção roda para todas as cabeças de uma vez? Expected: como um único matmul em batch sobre os eixos iniciais de batch e cabeça, então adicionar cabeças não custa lançamentos extras de kernel.

## Wrong answers

- "Reshape é o mesmo que transpose para tamanhos iguais." Reshape rotula a memória no lugar; transpose reordena os dados.
- "Qualquer divisão funciona desde que o merge desfaça." Os testes de atenção e qualquer checkpoint carregado dependem de cada cabeça possuir um bloco de colunas vizinhas.
- "Faça um loop sobre as cabeças e fatie colunas." Fica correto mas lento; o reshape e o transpose dão o mesmo resultado em duas operações.

## Taught in

A [lição de atenção multi-head](../../../phases/07-transformers-deep-dive/03-multi-head-attention/) traz o par de dividir e combinar como um reshape seguido de um transpose, e a [prática de split e merge](../../../practice/multi-head-split-merge/) verifica cada elemento da divisão.
