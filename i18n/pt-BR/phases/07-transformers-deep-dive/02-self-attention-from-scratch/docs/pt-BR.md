# Autoatenção do Zero

> A autoatenção permite que cada token em uma sequência olhe para todos os outros tokens e decida o quanto cada um importa: cada palavra pergunta "quem importa para mim?" e aprende a resposta. Nesta lição, você constrói autoatenção por produto escalar escalonado e multi-head do zero em NumPy, com projeções de query, key e value e uma máscara causal.

**Tipo:** Construir
**Linguagens:** Python
**Pré-requisitos:** Fase 3 (Núcleo de Deep Learning), Fase 5 Lição 10 (Sequence-to-Sequence)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar autoatenção por produto escalar escalonado do zero usando apenas NumPy, incluindo projeções de query/key/value e a soma ponderada por softmax
- Construir uma camada de atenção multi-head que divide cabeças, calcula atenção em paralelo e concatena os resultados
- Rastrear como a matriz de atenção captura relações entre tokens e explicar por que escalonar por $\sqrt{d_k}$ evita a saturação do softmax
- Aplicar mascaramento causal para converter atenção bidirecional em atenção autorregressiva (estilo decoder)

## O problema

RNNs processam sequências um token por vez. Quando você chega ao token 50, a informação do token 1 já foi comprimida por 50 etapas de compressão. Dependências de longo alcance são esmagadas em um estado oculto de tamanho fixo — um gargalo que nenhuma quantidade de portas de LSTM resolve completamente.

O artigo de atenção de Bahdanau de 2014 mostrou a solução: deixar o decoder olhar para trás para cada posição do encoder e decidir quais importam para o passo atual. Mas isso ainda estava acoplado a uma RNN. O artigo de 2017 "Attention Is All You Need" fez uma pergunta mais incisiva: e se a atenção for o *único* mecanismo? Sem recorrência. Sem convolução. Apenas atenção.

A autoatenção permite que cada posição em uma sequência atenda a todas as outras posições em um único passo paralelo. É isso que torna os transformers rápidos, escaláveis e dominantes.

## O conceito

### A analogia da consulta a banco de dados

Pense na atenção como uma consulta flexível a um banco de dados:

```
Traditional database:
  Query: "capital of France"  -->  exact match  -->  "Paris"

Attention:
  Query: "capital of France"  -->  similarity to ALL keys  -->  weighted blend of ALL values
```

Cada token gera três vetores:
- **Query (Q)**: "O que estou procurando?"
- **Key (K)**: "O que eu contenho?"
- **Value (V)**: "Qual informação eu forneço se for selecionado?"

O produto escalar entre uma query e todas as keys produz pontuações de atenção. Pontuação alta significa "esta key combina com a minha query". Essas pontuações ponderam os values. A saída é uma soma ponderada dos values.

### Cálculo de Q, K, V

Cada embedding de token é projetado por meio de três matrizes de pesos aprendidas:

```
Input embeddings (sequence of n tokens, each d-dimensional):

  X = [x1, x2, x3, ..., xn]       shape: (n, d)

Three weight matrices:

  Wq  shape: (d, dk)
  Wk  shape: (d, dk)
  Wv  shape: (d, dv)

Projections:

  Q = X @ Wq    shape: (n, dk)      each token's query
  K = X @ Wk    shape: (n, dk)      each token's key
  V = X @ Wv    shape: (n, dv)      each token's value
```

Visualmente, para um token:

```
             Wq
  x_i ------[*]------> q_i    "What am I looking for?"
       |
       |     Wk
       +----[*]------> k_i    "What do I contain?"
       |
       |     Wv
       +----[*]------> v_i    "What do I offer?"
```

### A matriz de atenção

Depois de ter Q, K, V para todos os tokens, as pontuações de atenção formam uma matriz:

```
Scores = Q @ K^T    shape: (n, n)

              k1    k2    k3    k4    k5
        +-----+-----+-----+-----+-----+
   q1   | 2.1 | 0.3 | 0.1 | 0.8 | 0.2 |   <- how much q1 attends to each key
        +-----+-----+-----+-----+-----+
   q2   | 0.4 | 1.9 | 0.7 | 0.1 | 0.3 |
        +-----+-----+-----+-----+-----+
   q3   | 0.2 | 0.6 | 2.3 | 0.5 | 0.1 |
        +-----+-----+-----+-----+-----+
   q4   | 0.9 | 0.1 | 0.4 | 1.7 | 0.6 |
        +-----+-----+-----+-----+-----+
   q5   | 0.1 | 0.3 | 0.2 | 0.5 | 2.0 |
        +-----+-----+-----+-----+-----+

Each row: one token's attention over the entire sequence
```

Observe uma query por vez varrer as keys: cada linha pontua todos os tokens, o softmax transforma as pontuações em pesos e o vetor de contexto é a mistura ponderada dos values.

```figure
attention-matrix
```

### Por que escalonar?

Os produtos escalares crescem com a dimensão $d_k$. Se $d_k = 64$, os produtos escalares podem ficar na casa das dezenas, empurrando o softmax para regiões onde os gradientes desaparecem. A solução: dividir por $\sqrt{d_k}$.

```math
\text{Scaled scores} = \frac{Q K^T}{\sqrt{d_k}}
```

Isso mantém os valores em uma faixa onde o softmax produz gradientes úteis.

### Softmax transforma pontuações em pesos

O softmax converte pontuações brutas em uma distribuição de probabilidade em cada linha:

```
Raw scores for q1:   [2.1, 0.3, 0.1, 0.8, 0.2]
                            |
                         softmax
                            |
Attention weights:   [0.52, 0.09, 0.07, 0.14, 0.08]   (sums to ~1.0)
```

Agora cada token tem um conjunto de pesos dizendo o quanto atender a todos os outros tokens.

### Soma ponderada dos values

A saída final para cada token é uma soma ponderada de todos os vetores value:

```
output_i = sum( attention_weight[i][j] * v_j  for all j )

For token 1:
  output_1 = 0.52 * v1 + 0.09 * v2 + 0.07 * v3 + 0.14 * v4 + 0.08 * v5
```

### Pipeline completo

```mermaid
flowchart LR
  X["X (entrada)"] --> Q["Q = X · Wq"]
  X --> K["K = X · Wk"]
  X --> V["V = X · Wv"]
  Q --> S["Q · Kᵀ / √dk"]
  K --> S
  S --> SM["softmax"]
  SM --> WS["soma ponderada"]
  V --> WS
  WS --> O["saída"]
```

Fórmula em uma linha:

```math
\text{Attention}(Q, K, V) = \mathop{\mathrm{softmax}}\left( \frac{Q K^T}{\sqrt{d_k}} \right) V
```

```figure
softmax-attention-scaling
```

## Construa na prática

```figure
iso-machine {"machine":"self-attention"}
```

### Passo 1: Softmax do zero

O softmax converte logits brutos em probabilidades. Subtraia o máximo para estabilidade numérica.

```python
import numpy as np

def softmax(x):
    shifted = x - np.max(x, axis=-1, keepdims=True)
    exp_x = np.exp(shifted)
    return exp_x / np.sum(exp_x, axis=-1, keepdims=True)

logits = np.array([2.0, 1.0, 0.1])
print(f"logits:  {logits}")
print(f"softmax: {softmax(logits)}")
print(f"sum:     {softmax(logits).sum():.4f}")
```

### Passo 2: Atenção por produto escalar escalonado

A função central. Recebe matrizes Q, K, V e retorna a saída de atenção mais a matriz de pesos.

```python
def scaled_dot_product_attention(Q, K, V):
    dk = Q.shape[-1]
    scores = Q @ K.T / np.sqrt(dk)
    weights = softmax(scores)
    output = weights @ V
    return output, weights
```

### Passo 3: Classe Self-attention com projeções aprendidas

Um módulo completo de autoatenção com matrizes de pesos Wq, Wk, Wv inicializadas com escala estilo Xavier.

```python
class SelfAttention:
    def __init__(self, d_model, dk, dv, seed=42):
        rng = np.random.default_rng(seed)
        scale = np.sqrt(2.0 / (d_model + dk))
        self.Wq = rng.normal(0, scale, (d_model, dk))
        self.Wk = rng.normal(0, scale, (d_model, dk))
        scale_v = np.sqrt(2.0 / (d_model + dv))
        self.Wv = rng.normal(0, scale_v, (d_model, dv))
        self.dk = dk

    def forward(self, X):
        Q = X @ self.Wq
        K = X @ self.Wk
        V = X @ self.Wv
        output, weights = scaled_dot_product_attention(Q, K, V)
        return output, weights
```

### Passo 4: Execute em uma frase

Crie embeddings fictícios para uma frase e observe os pesos de atenção.

```python
sentence = ["The", "cat", "sat", "on", "the", "mat"]
n_tokens = len(sentence)
d_model = 8
dk = 4
dv = 4

rng = np.random.default_rng(42)
X = rng.normal(0, 1, (n_tokens, d_model))

attn = SelfAttention(d_model, dk, dv, seed=42)
output, weights = attn.forward(X)

print("Attention weights (each row: where that token looks):\n")
print(f"{'':>6}", end="")
for token in sentence:
    print(f"{token:>6}", end="")
print()

for i, token in enumerate(sentence):
    print(f"{token:>6}", end="")
    for j in range(n_tokens):
        w = weights[i][j]
        print(f"{w:6.3f}", end="")
    print()
```

### Passo 5: Visualize a atenção com mapa de calor ASCII

Mapeie os pesos de atenção para caracteres para uma visualização rápida.

```python
def ascii_heatmap(weights, tokens, chars=" ░▒▓█"):
    n = len(tokens)
    print(f"\n{'':>6}", end="")
    for t in tokens:
        print(f"{t:>6}", end="")
    print()

    for i in range(n):
        print(f"{tokens[i]:>6}", end="")
        for j in range(n):
            level = int(weights[i][j] * (len(chars) - 1) / weights.max())
            level = min(level, len(chars) - 1)
            print(f"{'  ' + chars[level] + '   '}", end="")
        print()

ascii_heatmap(weights, sentence)
```

## Use na prática

O `nn.MultiheadAttention` do PyTorch faz exatamente o que construímos, mais a divisão multi-head e a projeção de saída:

```python
import torch
import torch.nn as nn

d_model = 8
n_heads = 2
seq_len = 6

mha = nn.MultiheadAttention(embed_dim=d_model, num_heads=n_heads, batch_first=True)

X_torch = torch.randn(1, seq_len, d_model)

output, attn_weights = mha(X_torch, X_torch, X_torch)

print(f"Input shape:            {X_torch.shape}")
print(f"Output shape:           {output.shape}")
print(f"Attention weight shape: {attn_weights.shape}")
print(f"\nAttn weights (averaged over heads):")
print(attn_weights[0].detach().numpy().round(3))
```

A diferença principal: a atenção multi-head executa várias funções de atenção em paralelo, cada uma com suas próprias projeções Q, K, V de tamanho $d_k = d_{\text{model}} / n_{\text{heads}}$, e depois concatena os resultados. Isso permite que o modelo atenda a diferentes tipos de relacionamento simultaneamente.

## Entregue

Esta lição produz:
- `outputs/prompt-attention-explainer.md` — um prompt para explicar atenção por meio da analogia de consulta a banco de dados

## Exercícios

1. Modifique `scaled_dot_product_attention` para aceitar uma matriz de máscara opcional que defina certas posições como infinito negativo antes do softmax (é assim que funciona o mascaramento causal/de decoder)
2. Implemente a atenção multi-head do zero: divida Q, K, V em `n_heads` partes, execute a atenção em cada uma, concatene e projete por meio de uma matriz de pesos final Wo
3. Pegue duas frases diferentes de mesmo comprimento, passe-as pela mesma instância de SelfAttention e compare seus padrões de atenção. O que muda? O que permanece igual?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Query (Q) | "O vetor de pergunta" | Uma projeção aprendida da entrada que representa qual informação este token está procurando |
| Key (K) | "O vetor de rótulo" | Uma projeção aprendida que representa qual informação este token contém, comparada com as queries |
| Value (V) | "O vetor de conteúdo" | Uma projeção aprendida que carrega a informação real agregada com base nas pontuações de atenção |
| Atenção por produto escalar escalonado | "A fórmula da atenção" | $\mathop{\mathrm{softmax}}(QK^T / \sqrt{d_k}) V$ — o escalonamento evita a saturação do softmax em altas dimensões |
| Autoatenção | "O token olha para si mesmo e para os outros" | Atenção onde Q, K, V vêm todos da mesma sequência, permitindo que cada posição atenda a todas as outras |
| Pesos de atenção | "Quanto foco" | Uma distribuição de probabilidade sobre posições, produzida por softmax sobre produtos escalares escalonados |
| Atenção multi-head | "Atenção paralela" | Executar múltiplas funções de atenção com projeções diferentes e depois concatenar os resultados para representações mais ricas |

## Leitura complementar

- [Attention Is All You Need (Vaswani et al., 2017)](https://arxiv.org/abs/1706.03762) — o artigo original do transformer
- [The Illustrated Transformer (Jay Alammar)](https://jalammar.github.io/illustrated-transformer/) — melhor explicação visual da arquitetura completa
- [The Annotated Transformer (Harvard NLP)](https://nlp.seas.harvard.edu/annotated-transformer/) — implementação linha por linha em PyTorch com explicações
