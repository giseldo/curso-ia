---
id: read-split-and-combine-heads
title: Um reshape acerta e o outro embaralha as cabeças
card: transformers
kind: code-reading
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [coding, ml-depth]
tags: [multi-head-attention, reshape, transpose, shapes, code-reading]
minutes: 8
lessons: [phases/07-transformers-deep-dive/03-multi-head-attention, phases/19-capstone-projects/33-multihead-self-attention]
manuals: []
practice: [multi-head-split-merge]
cheatsheet: [transformers-attention]
related: [transformers/heads-are-nearly-free]
updated: 2026-11-03
---

Duas versões de uma divisão em cabeças chegaram para revisão. `X` tem shape `(n, d)` com `n` tokens e `d` features.

```python
def split_a(X, n_heads):
    n, d = X.shape
    d_head = d // n_heads
    return X.reshape(n, n_heads, d_head).transpose(1, 0, 2)

def split_b(X, n_heads):
    n, d = X.shape
    d_head = d // n_heads
    return X.reshape(n_heads, n, d_head)
```

Ambas retornam um tensor de shape `(n_heads, n, d_head)` e ambas rodam sem erro. Qual está certa, o que a outra faz com os dados e qual teste teria pego o bug?

## Short answer

A primeira versão é a certa: `split_a` agrupa as `d` features de cada token em `n_heads` fatias de largura `d_head` e depois move o eixo de cabeças para a frente. `split_b` lê a mesma memória na ordem errada: ela corta o buffer linear em `n_heads` pedaços iguais e chama cada pedaço de cabeça, então uma cabeça passa a guardar sequências de tokens consecutivos, um pedaço pode terminar no meio de um token e as colunas não se alinham mais com a projeção que as produziu. O teste é a ida e volta (round trip): combinar a divisão deve retornar `X` exatamente, e a cabeça `h` deve ser igual à fatia de colunas `X[:, h * d_head:(h + 1) * d_head]`.

## Full answer

### O que os shapes significam

Após a projeção, as `d` features de cada token são a concatenação de `n_heads` grupos de `d_head` features. Uma cabeça é uma fatia de colunas ao longo de cada token. O reshape `(n, n_heads, d_head)` mantém a linha de cada token intacta e apenas reagrupa suas colunas; o transpose então coloca o eixo de cabeças primeiro para que a atenção por cabeça vire uma operação em batch sobre as cabeças.

### Por que a versão errada ainda roda

Ambos os tensores têm `n * d` elementos, então NumPy e PyTorch ficam felizes em reinterpretar a memória. Um reshape de um array contíguo não move dados; ele apenas muda como o buffer linear é indexado. `split_b` portanto corta o buffer em `n_heads` pedaços iguais. Quando `n` é divisível por `n_heads`, a cabeça zero guarda os primeiros `n / n_heads` tokens com todas as suas features; caso contrário um pedaço termina dentro de um token. Os scores dentro dessa cabeça comparam os vetores errados e o modelo treina para alguma coisa, razão pela qual esse bug pode sobreviver por semanas.

### O combine precisa ser a inversa exata

```python
def combine_heads(H):
    h, n, d_head = H.shape
    return H.transpose(1, 0, 2).reshape(n, h * d_head)
```

Transponha de volta primeiro e depois faça o reshape. Fazer reshape diretamente de `(h, n, d_head)` para `(n, h * d_head)` comete o mesmo erro ao contrário, e a projeção de saída enxerga features embaralhadas.

### O contrato de shape em produção

Com uma dimensão de batch os tensores intermediários são `(B, H, T, d_head)`. A dimensão de cabeças fica ao lado do batch para que o acelerador trate a atenção por cabeça como `B * H` problemas independentes, e `d_head` fica por último para que `Q @ K.transpose(-2, -1)` a contraia. A restrição é `D % H == 0`.

### Testes que pegam o erro

1. `combine_heads(split_heads(X)) == X`.
2. `split_heads(X)[h] == X[:, h * d_head:(h + 1) * d_head]` para toda cabeça.
3. Atenção de cabeça única na fatia iguala a saída da cabeça no caminho em batch.

## Follow-ups

- **Level 2:** Por que um reshape nunca levanta exceção aqui? Expected: ele apenas reinterpreta um buffer com o mesmo número de elementos; os dados não são verificados quanto ao significado.
- **Level 2:** Por que `d_head` precisa continuar sendo o último eixo? Expected: o matmul de scores contrai o último eixo de Q com o penúltimo de K transposto.
- **Level 3:** Como grouped-query attention reutiliza esse código? Expected: divida K e V em `n_kv_heads` cabeças e repita cada uma ao longo do eixo de cabeças `n_heads // n_kv_heads` vezes para igualar Q.
- **Level 3:** Um modelo treinado com a divisão errada atinge uma loss decente. Por que isso não inocenta o bug? Expected: as projeções aprenderam a trabalhar com o layout embaralhado, mas as cabeças não correspondem mais a subespaços da entrada e quaisquer pesos pré-treinados ou checkpoints exportados estarão errados.

## Wrong answers

- "Reshape e transpose são intercambiáveis quando os shapes batem." Um reshape reinterpreta a memória e um transpose move eixos; a ordem decide quais elementos ficam juntos.
- "Se roda e a loss cai, está correto." A loss cai para o layout errado também; apenas os testes de ida e volta e de fatia provam o layout.
- "Cada cabeça precisa de sua própria matriz de pesos, então a divisão é irrelevante." As cabeças são fatias de uma mesma projeção; a divisão é o que as define.

## Taught in

A [lição de multi-head attention](../../../phases/07-transformers-deep-dive/03-multi-head-attention/) traz o par split e combine, e o [capstone de atenção](../../../phases/19-capstone-projects/33-multihead-self-attention/) define o contrato de shape em batch.
