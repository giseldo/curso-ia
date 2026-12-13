# Mecanismo de Atenção — A Virada de Chave

> O decoder para de espremer os olhos para um resumo comprimido e passa a olhar para toda a origem. Tudo depois disso é atenção mais engenharia.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 09 (Modelos Sequence-to-Sequence)
**Tempo:** ~45 minutos

## O problema

A Lição 09 terminou em uma falha mensurada. Um encoder-decoder GRU treinado em uma tarefa simples de cópia vai de 89% de acurácia no comprimento 5 para quase o acaso no comprimento 80. O motivo é estrutural, não um bug de treinamento: cada bit de informação que o encoder extraiu precisa caber em um único estado oculto de tamanho fixo, e o decoder nunca vê mais nada.

Bahdanau, Cho e Bengio publicaram uma correção de três linhas em 2014. Em vez de dar ao decoder apenas o estado final do encoder, mantenha todos os estados do encoder. Em cada passo do decoder, calcule uma média ponderada dos estados do encoder onde os pesos dizem "o quanto o decoder precisa olhar para a posição `i` do encoder agora?". Essa média ponderada é o contexto, e ele muda a cada passo do decoder.

Essa é toda a ideia. Os transformers a estenderam. A autoatenção (self-attention) aplicou-a a uma única sequência. A atenção multi-cabeça (multi-head attention) executou-a em paralelo. Mas a versão de 2014 já quebrou o gargalo e, uma vez que você a tem, a transição para os transformers é engenharia, não conceitual.

## O conceito

![Atenção de Bahdanau: o decoder consulta todos os estados do encoder](../assets/attention.svg)

Em cada passo `t` do decoder:

1. Use o estado oculto anterior do decoder `s_{t-1}` como uma **consulta (query)**.
2. Pontue-o contra cada estado oculto do encoder `h_1, ..., h_T`. Um escalar por posição do encoder.
3. Aplique softmax nas pontuações para obter pesos de atenção `α_{t,1}, ..., α_{t,T}` que somam 1.
4. Vetor de contexto `c_t = Σ α_{t,i} * h_i`. Média ponderada dos estados do encoder.
5. O decoder recebe `c_t` mais o token de saída anterior e produz o próximo token.

A média ponderada é o ponto central. Quando o decoder precisa traduzir "Je" para "I", ele dá peso alto ao estado do encoder sobre "Je" e peso baixo aos outros. Quando precisa de "not", dá peso alto a "pas". O vetor de contexto se remodela a cada passo.

## Formatos / Shapes (o que derruba todo mundo)

É aqui que toda implementação de atenção dá errado na primeira vez. Leia devagar.

| Elemento | Formato (Shape) | Notas |
|----------|-----------------|-------|
| Estados ocultos do encoder `H` | `(T_enc, d_h)` | Se BiLSTM, `d_h = 2 * d_hidden` |
| Estado oculto do decoder `s_{t-1}` | `(d_s,)` | Um vetor |
| Pontuação de atenção `e_{t,i}` | escalar | Um por posição do encoder |
| Peso de atenção `α_{t,i}` | escalar | Após softmax sobre todos os `i` |
| Vetor de contexto `c_t` | `(d_h,)` | Mesmo formato de um estado do encoder |

**Pontuação de Bahdanau (aditiva).** `e_{t,i} = v_α^T * tanh(W_a * s_{t-1} + U_a * h_i)`.

- `s_{t-1}` tem formato `(d_s,)`, `h_i` tem formato `(d_h,)`.
- `W_a` tem formato `(d_attn, d_s)`. `U_a` tem formato `(d_attn, d_h)`.
- A soma dentro do tanh tem formato `(d_attn,)`.
- `v_α` tem formato `(d_attn,)`. O produto interno com `v_α` colapsa para um escalar. **É isso que `v_α` faz.** Não é mágica. É a projeção que transforma um vetor de dimensão `d_attn` em uma pontuação escalar.

**Pontuação de Luong (multiplicativa).** Três variantes:

- `dot`: `e_{t,i} = s_t^T * h_i`. Exige `d_s == d_h`. Restrição rígida. Pule se o seu encoder for bidirecional.
- `general`: `e_{t,i} = s_t^T * W * h_i` com `W` de formato `(d_s, d_h)`. Remove a restrição de dimensões iguais.
- `concat`: essencialmente a forma de Bahdanau. Raramente usada, já que as duas primeiras são mais baratas.

**Uma pegadinha entre Bahdanau e Luong que vale nomear.** Bahdanau usa `s_{t-1}` (o estado do decoder *antes* de gerar a palavra atual). Luong usa `s_t` (o estado *depois*). Misturá-los produz gradientes sutilmente errados que são extremamente difíceis de depurar. Escolha um artigo e siga sua convenção.

```figure
attention-heatmap
```

## Construa na prática

### Passo 1: atenção aditiva (Bahdanau)

```python
import numpy as np


def additive_attention(decoder_state, encoder_states, W_a, U_a, v_a):
    projected_dec = W_a @ decoder_state
    projected_enc = encoder_states @ U_a.T
    combined = np.tanh(projected_enc + projected_dec)
    scores = combined @ v_a
    weights = softmax(scores)
    context = weights @ encoder_states
    return context, weights


def softmax(x):
    x = x - np.max(x)
    e = np.exp(x)
    return e / e.sum()
```

Confira seus formatos com a tabela acima. `encoder_states` tem formato `(T_enc, d_h)`. `projected_enc` tem formato `(T_enc, d_attn)`. `projected_dec` tem formato `(d_attn,)` e faz broadcast. `combined` tem formato `(T_enc, d_attn)`. `scores` tem formato `(T_enc,)`. `weights` tem formato `(T_enc,)`. `context` tem formato `(d_h,)`. Entregue.

### Passo 2: Luong dot e general

```python
def dot_attention(decoder_state, encoder_states):
    scores = encoder_states @ decoder_state
    weights = softmax(scores)
    return weights @ encoder_states, weights


def general_attention(decoder_state, encoder_states, W):
    projected = W.T @ decoder_state
    scores = encoder_states @ projected
    weights = softmax(scores)
    return weights @ encoder_states, weights
```

Três linhas cada. É por isso que o artigo de Luong emplacou. Mesma acurácia na maioria das tarefas, muito menos código.

### Passo 3: um exemplo numérico passo a passo

Dados três estados do encoder (grosso modo "cat", "sat", "mat") e um estado do decoder que se alinha mais com o primeiro, a distribuição de atenção se concentra na posição 0. Se o estado do decoder se deslocar para se alinhar com o último, a atenção se move para a posição 2. O vetor de contexto acompanha.

```python
H = np.array([
    [1.0, 0.0, 0.2],
    [0.5, 0.5, 0.1],
    [0.1, 0.9, 0.3],
])

s_close_to_cat = np.array([0.9, 0.1, 0.2])
ctx, w = dot_attention(s_close_to_cat, H)
print("weights:", w.round(3))
```

```
weights: [0.464 0.305 0.231]
```

A primeira linha vence. Em seguida, mova o estado do decoder para mais perto do terceiro estado do encoder e observe os pesos mudarem. É isso. Atenção é alinhamento explícito.

### Passo 4: por que esta é a ponte para os transformers

Traduza a linguagem acima para Q/K/V:

- **Query** = estado do decoder `s_{t-1}`
- **Key** = estados do encoder (contra o que pontuamos)
- **Value** = estados do encoder (o que ponderamos e somamos)

Na atenção clássica, keys e values são a mesma coisa. A autoatenção os separa: você pode consultar uma sequência contra ela mesma, com projeções aprendidas diferentes para K e V. A atenção multi-cabeça executa isso em paralelo com projeções aprendidas diferentes. Transformers empilham todo o estágio muitas vezes e descartam as RNNs.

A matemática é a mesma. Os formatos são os mesmos. O salto pedagógico da atenção de Bahdanau para a atenção por produto escalar escalonado (scaled dot-product attention) é principalmente notação.

## Use na prática

PyTorch e TensorFlow disponibilizam atenção diretamente.

```python
import torch
import torch.nn as nn

mha = nn.MultiheadAttention(embed_dim=128, num_heads=8, batch_first=True)
query = torch.randn(2, 5, 128)
key = torch.randn(2, 10, 128)
value = torch.randn(2, 10, 128)

output, weights = mha(query, key, value)
print(output.shape, weights.shape)
```

```
torch.Size([2, 5, 128]) torch.Size([2, 5, 10])
```

Isso é uma camada de atenção de transformer. Batch de queries de 5 posições, batch de keys/values de 10 posições, 128 dimensões cada, 8 cabeças. `output` são as novas queries aumentadas pelo contexto. `weights` é a matriz de alinhamento 5x10 que você pode visualizar.

### Quando a atenção clássica ainda importa

- Pedagogia. A versão de cabeça única, camada única e baseada em RNN torna cada conceito visível.
- Tarefas de sequência no dispositivo onde transformers não cabem.
- Qualquer artigo de 2014-2017. Você vai lê-lo errado sem conhecer a convenção de Bahdanau.
- Análise de alinhamento em grão fino em tradução automática (MT). Pesos brutos de atenção são uma ferramenta de interpretabilidade mesmo em modelos transformer, e lê-los exige saber o que são.

### A armadilha dos pesos de atenção como explicação

Pesos de atenção parecem interpretáveis. São pesos que somam um ao longo das posições; você pode plotá-los; alto significa "olhou para isto". Revisores adoram.

Eles não são tão interpretáveis quanto parecem. Jain e Wallace (2019) mostraram que distribuições de atenção podem ser permutadas e substituídas por alternativas arbitrárias sem alterar as previsões do modelo em algumas tarefas. Nunca relate pesos de atenção como evidência de raciocínio sem uma ablação ou verificação contrafactual.

## Entregue

Salve como `outputs/prompt-attention-shapes.md`:

```markdown
---
name: attention-shapes
description: Debug shape bugs in attention implementations.
phase: 5
lesson: 10
---

Given a broken attention implementation, you identify the shape mismatch. Output:

1. Which matrix has the wrong shape. Name the tensor.
2. What its shape should be, derived from (d_s, d_h, d_attn, T_enc, T_dec, batch_size).
3. One-line fix. Transpose, reshape, or project.
4. A test to catch regressions. Typically: assert `output.shape == (batch, T_dec, d_h)` and `weights.shape == (batch, T_dec, T_enc)` and `weights.sum(dim=-1) close to 1`.

Refuse to recommend fixes that silently broadcast. Broadcast-hiding bugs surface later as silent accuracy degradation, the worst kind of attention bug.

For Bahdanau confusion, insist the decoder input is `s_{t-1}` (pre-step state). For Luong, `s_t` (post-step state). For dot-product, flag dimension mismatch between query and key as the most common first-time error.
```

## Exercícios

1. **Fácil.** Implemente o mascaramento do `softmax` para que tokens de padding no encoder recebam peso de atenção zero. Teste em um batch com sequências de comprimentos variáveis.
2. **Médio.** Adicione atenção multi-cabeça à forma `general` de Luong. Divida `d_h` em `n_heads` grupos, execute a atenção por cabeça e concatene. Verifique se o caso de cabeça única corresponde à sua implementação anterior.
3. **Difícil.** Treine um encoder-decoder GRU com atenção de Bahdanau na tarefa simples de cópia da lição 09. Plote acurácia vs. comprimento da sequência. Compare com o baseline sem atenção. Você deve ver a lacuna aumentar à medida que o comprimento cresce, confirmando que a atenção remove o gargalo.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Atenção | Olhar para coisas | Média ponderada de uma sequência de valores, com pesos calculados a partir da similaridade query-key. |
| Query, Key, Value | QKV | Três projeções: Q pergunta, K é o que combinar, V é o que retornar. |
| Atenção aditiva | Bahdanau | Pontuação feed-forward: `v^T tanh(W q + U k)`. |
| Atenção multiplicativa | Luong dot / general | Pontuação é `q^T k` ou `q^T W k`. Mais barata, mesma acurácia na maioria das tarefas. |
| Matriz de alinhamento | A imagem bonita | Pesos de atenção como uma grade `(T_dec, T_enc)`. Leia-a para ver a que o modelo prestou atenção. |

## Leitura complementar

- [Bahdanau, Cho, Bengio (2014). Neural Machine Translation by Jointly Learning to Align and Translate](https://arxiv.org/abs/1409.0473) — o artigo.
- [Luong, Pham, Manning (2015). Effective Approaches to Attention-based Neural Machine Translation](https://arxiv.org/abs/1508.04025) — as três variantes de pontuação e sua comparação.
- [Jain and Wallace (2019). Attention is not Explanation](https://arxiv.org/abs/1902.10186) — a ressalva sobre interpretabilidade.
- [Dive into Deep Learning — Bahdanau Attention](https://d2l.ai/chapter_attention-mechanisms-and-transformers/bahdanau-attention.html) — guia executável com PyTorch.
