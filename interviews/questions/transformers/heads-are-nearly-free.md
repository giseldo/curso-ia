---
id: heads-are-nearly-free
title: O que oito cabeças custam que uma cabeça não custa
card: transformers
kind: concept
level: 2
roles: [inference-engineer, applied-ai-engineer]
rounds: [ml-depth, screen]
tags: [multi-head-attention, head-dimension, output-projection, fused-qkv]
minutes: 8
lessons: [phases/07-transformers-deep-dive/03-multi-head-attention, phases/19-capstone-projects/33-multihead-self-attention]
manuals: []
practice: [multi-head-split-merge]
cheatsheet: [transformers-attention, attention-variants]
related: [transformers/why-scale-by-sqrt-dk]
updated: 2026-11-03
---

Você muda uma camada de atenção de uma cabeça para oito cabeças e mantém fixa a largura do modelo. O que acontece com a contagem de parâmetros, com o cômputo e com o que a camada consegue representar? E por que os engenheiros recusam fazer cabeças mais estreitas que cerca de 32?

## Short answer

Os parâmetros não mudam: as quatro projeções continuam sendo `d_model` por `d_model`, e as cabeças são apenas um reshape das mesmas matrizes em fatias de largura `d_model / n_heads`. O cômputo fica praticamente igual porque a atenção por cabeça roda como um único matmul em batch sobre o eixo de cabeças. Cada cabeça pode se especializar em sua própria relação, e a projeção de saída é onde as cabeças se misturam. A regra prática da lição mantém a cabeça com largura de 32 ou mais, porque uma cabeça mais estreita enxerga dimensões de menos, e acima de 256 você perde o benefício de vários pequenos especialistas, enquanto o escalonamento por `sqrt` mantém a variância dos scores constante em qualquer largura.

## Full answer

### Dividir, atender, combinar

```python
def split_heads(X, n_heads):
    n, d = X.shape
    d_head = d // n_heads
    return X.reshape(n, n_heads, d_head).transpose(1, 0, 2)

def combine_heads(H):
    h, n, d_head = H.shape
    return H.transpose(1, 0, 2).reshape(n, h * d_head)
```

Projete X para Q, K e V, divida cada um em cabeças, execute a atenção escalonada via produto escalar para cada cabeça, empilhe as cabeças de volta e multiplique pela matriz de saída `W_o`. A GPU enxerga os scores por cabeça como um único matmul em batch de shape `(heads, N, d_head)` vezes `(heads, d_head, N)`. Adicionar cabeças adiciona entradas de batch, não pesos.

### Por que a projeção de saída importa

As cabeças nunca conversam durante o passo de atenção em si; elas trabalham em subespaços diferentes. `W_o`, de shape `(d_model, d_model)`, é onde suas saídas se misturam. Sem ela, as cabeças só poderiam se recombinar por meio de camadas posteriores e o bloco ficaria artificialmente restrito.

### O que as cabeças aprendem

Trabalhos de probing de 2019 a 2024 encontraram papéis distintos: cabeças que atendem ao token anterior, cabeças de cópia, cabeças que rastreiam entidades nomeadas e cabeças de indução, os pares que detectam uma ocorrência anterior do token atual e copiam o que veio depois dele, que sustentam o aprendizado em contexto. Uma única cabeça teria de misturar tudo isso em uma só softmax.

### Escolhendo a largura da cabeça

| Tamanho do modelo | d_model | n_heads | d_head |
|---|---|---|---|
| Small (cerca de 125M) | 768 | 12 | 64 |
| Base (cerca de 350M) | 1024 | 16 | 64 |
| Large (cerca de 1B) | 2048 | 16 | 128 |
| Frontier (cerca de 70B) | 8192 | 64 | 128 |

A largura da cabeça cai em 64 ou 128 quase todas as vezes. Ela é a unidade de quanto uma cabeça consegue enxergar.

### A implementação de produção

Uma camada linear mapeia D para 3D e é fatiada em Q, K e V. Três camadas separadas calculam a mesma coisa, porque três matmuls por pesos `(D, D)` equivalem a um matmul por um peso empilhado `(3D, D)`, mas a camada fundida dispara um kernel em vez de três.

## Follow-ups

- **Level 2:** Por que a projeção QKV fundida é mais rápida se a matemática é idêntica? Expected: um disparo de kernel e um matmul em vez de três; o peso empilhado dá o mesmo resultado.
- **Level 3:** O que dá errado se você remover a projeção de saída? Expected: as cabeças só conseguem se misturar nas camadas seguintes, então o bloco perde poder expressivo mesmo com os shapes continuando válidos.
- **Level 3:** O que é uma cabeça de indução? Expected: um par de cabeças que encontra uma ocorrência anterior do token atual e copia o token que veio depois dele; o circuito por trás do aprendizado em contexto.
- **Level 4:** Grouped-query attention mantém as cabeças de query e encolhe outra coisa. O quê e por quê? Expected: as cabeças de key e value, porque apenas elas ficam no cache em tempo de decodificação; menos delas reduzem a memória do cache enquanto as cabeças de query mantêm a qualidade.

## Wrong answers

- "Mais cabeças significam mais parâmetros." As projeções mantêm seu tamanho; as cabeças são um reshape das mesmas matrizes.
- "As cabeças trocam informação enquanto atendem." Elas trabalham em subespaços separados; a mistura acontece apenas na projeção de saída e nas camadas posteriores.
- "Use quantas cabeças a largura permitir." Cabeças mais estreitas que a regra prática da lição de 32 enxergam pouco demais; as larguras comuns são 64 e 128.

## Taught in

A [lição de multi-head attention](../../../phases/07-transformers-deep-dive/03-multi-head-attention/) constrói a divisão e a tabela de larguras, e o [capstone de atenção](../../../phases/19-capstone-projects/33-multihead-self-attention/) funde a projeção e explica a matriz de saída.
