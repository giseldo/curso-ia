# Operações com Tensores

> Tensores são a linguagem comum entre os dados e o aprendizado profundo. Toda imagem, toda frase e todo gradiente flui através deles.

**Tipo:** Construção (Build)
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1, Lições 01 (Intuição de Álgebra Linear), 02 (Vetores, Matrizes e Operações)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar uma classe de tensor do zero com shape, strides, reshape, transpose e operações elemento a elemento
- Aplicar regras de broadcasting para operar em tensores de diferentes shapes sem copiar dados
- Escrever expressões `einsum` para produtos escalares, multiplicações de matrizes, produtos externos e operações em lote (batched)
- Rastrear os shapes exatos dos tensores em cada etapa da atenção multi-cabeça (multi-head attention)

## O problema

Você constrói um transformer. O forward pass parece limpo. Você executa e recebe: `RuntimeError: mat1 and mat2 shapes cannot be multiplied (32x768 and 512x768)`. Você olha fixamente para os shapes. Tenta um transpose. Agora ele diz `Expected 4D input (got 3D input)`. Você adiciona um unsqueeze. Outra coisa quebra.

Erros de shape são o bug mais comum em código de deep learning. Eles não são difíceis conceitualmente — cada operação tem um contrato de shape —, mas se multiplicam rápido. Um transformer tem dezenas de reshapes, transposes e broadcasts encadeados. Um eixo errado e o erro se propaga em cascata. Pior ainda, alguns erros de shape nem sequer lançam exceções. Eles produzem lixo silenciosamente ao fazer broadcasting ao longo da dimensão errada ou somar sobre o eixo errado.

Matrizes lidam com relações aos pares entre dois conjuntos de elementos. Dados reais não cabem em duas dimensões. Um lote (batch) de 32 imagens RGB em 224x224 é um tensor 4D: `(32, 3, 224, 224)`. A autoatenção (self-attention) com 12 cabeças também é 4D: `(batch, heads, seq_len, head_dim)`. Você precisa de uma estrutura de dados que se generalize para qualquer número de dimensões, com operações que se componham de forma limpa através de todas elas. Essa estrutura é o tensor. Domine suas operações e os erros de shape se tornarão trivialmente depuráveis.

## O conceito

### O que é um tensor

Um tensor é um array multidimensional de números com um tipo de dado uniforme. O número de dimensões é o **rank** (ou **ordem**). Cada dimensão é um **eixo** (axis). O **shape** é uma tupla que lista o tamanho ao longo de cada eixo.

```mermaid
graph LR
    S["Escalar<br/>rank 0<br/>shape: ()"] --> V["Vetor<br/>rank 1<br/>shape: (3,)"]
    V --> M["Matriz<br/>rank 2<br/>shape: (2,3)"]
    M --> T3["Tensor 3D<br/>rank 3<br/>shape: (2,2,2)"]
    T3 --> T4["Tensor 4D<br/>rank 4<br/>shape: (B,C,H,W)"]
```

Total de elementos = produto de todos os tamanhos. Um shape `(2, 3, 4)` armazena $2 \cdot 3 \cdot 4 = 24$ elementos.

### Shapes de tensores em deep learning

Diferentes tipos de dados mapeiam para shapes específicos de tensores por convenção.

```mermaid
graph TD
    subgraph Visão
        V1["(B, C, H, W)<br/>32, 3, 224, 224"]
    end
    subgraph PLN
        N1["(B, T, D)<br/>16, 128, 768"]
    end
    subgraph Atenção
        A1["(B, H, T, D)<br/>16, 12, 128, 64"]
    end
    subgraph Pesos
        W1["Linear: (out, in)<br/>Conv2D: (out_c, in_c, kH, kW)<br/>Embedding: (vocab, dim)"]
    end
```

O PyTorch usa NCHW (canais primeiro). O TensorFlow usa NHWC (canais por último) por padrão. Layouts incompatíveis causam lentidão silenciosa ou erros.

### Como funciona o layout de memória

Um array 2D na memória é uma sequência 1D de bytes. **Strides** informam quantos elementos pular para avançar um passo ao longo de cada eixo.

```mermaid
graph LR
    subgraph "Row-major (ordem C)"
        R["a b c d e f<br/>strides: (3, 1)"]
    end
    subgraph "Column-major (ordem F)"
        C["a d b e c f<br/>strides: (1, 2)"]
    end
```

O transpose não move dados. Ele troca os strides, tornando o tensor **não contíguo** (non-contiguous) — os elementos de uma linha não estão mais adjacentes na memória.

### Regras de broadcasting

O broadcasting permite operar em tensores de shapes diferentes sem copiar dados. Alinhe os shapes pela direita. Duas dimensões são compatíveis quando são iguais ou uma delas é 1. Tensores com menos dimensões são preenchidos com 1s à esquerda.

```
Tensor A:     (8, 1, 6, 1)
Tensor B:        (7, 1, 5)
B preenchido: (1, 7, 1, 5)
Resultado:    (8, 7, 6, 5)
```

### Einsum: a operação universal de tensores

A notação de somatório de Einstein (`einsum`) rotula cada eixo com uma letra. Eixos presentes na entrada, mas não na saída, são somados. Eixos presentes em ambos são mantidos.

```mermaid
graph LR
    subgraph "matmul: ik,kj -> ij"
        A["A(I,K)"] --> |"soma sobre k"| C["C(I,J)"]
        B["B(K,J)"] --> |"soma sobre k"| C
    end
```

Padrões principais: `i,i->` (produto escalar), `i,j->ij` (produto externo), `ii->` (traço), `ij->ji` (transposta), `bij,bjk->bik` (matmul em lote), `bhtd,bhsd->bhts` (scores de atenção).

```figure
tensor-broadcast
```

## Construa na prática

O código está em `code/tensors.py`. Cada passo referencia a implementação contida nele. A versão em TypeScript em `code/tensors.ts` imprime a mesma saída.

```bash
python3 code/tensors.py
npx tsx code/tensors.ts
```

### Passo 1: Armazenamento e strides do tensor

Um tensor armazena uma lista plana de números mais metadados de shape. Os strides informam à lógica de indexação como mapear índices multidimensionais para posições na lista plana.

```python
class Tensor:
    def __init__(self, data, shape=None):
        if isinstance(data, (list, tuple)):
            self._data, self._shape = self._flatten_nested(data)
        elif isinstance(data, np.ndarray):
            self._data = data.flatten().tolist()
            self._shape = tuple(data.shape)
        else:
            self._data = [data]
            self._shape = ()

        if shape is not None:
            total = reduce(lambda a, b: a * b, shape, 1)
            if total != len(self._data):
                raise ValueError(
                    f"Cannot reshape {len(self._data)} elements into shape {shape}"
                )
            self._shape = tuple(shape)

        self._strides = self._compute_strides(self._shape)

    @staticmethod
    def _compute_strides(shape):
        if len(shape) == 0:
            return ()
        strides = [1] * len(shape)
        for i in range(len(shape) - 2, -1, -1):
            strides[i] = strides[i + 1] * shape[i + 1]
        return tuple(strides)
```

Para o shape `(3, 4)`, os strides são `(4, 1)` — pule 4 elementos para avançar uma linha, pule 1 elemento para avançar uma coluna.

### Passo 2: Reshape, squeeze e unsqueeze

O `reshape` altera o shape sem alterar a ordem dos elementos. O número total de elementos deve permanecer o mesmo. Use `-1` em uma dimensão para inferir seu tamanho automaticamente.

```python
t = Tensor(list(range(12)), shape=(2, 6))
r = t.reshape((3, 4))
r = t.reshape((-1, 3))
```

O `squeeze` remove eixos de tamanho 1. O `unsqueeze` insere um eixo de tamanho 1. O `unsqueeze` é crítico para o broadcasting — um vetor de viés (bias) `(D,)` somado a um lote `(B, T, D)` precisa passar por unsqueeze para `(1, 1, D)`.

```python
t = Tensor(list(range(6)), shape=(1, 3, 1, 2))
s = t.squeeze()
v = Tensor([1, 2, 3])
u = v.unsqueeze(0)
```

### Passo 3: Transpose e permute

O `transpose` troca dois eixos. O `permute` reordena todos os eixos. É assim que você converte entre NCHW e NHWC.

```python
mat = Tensor(list(range(6)), shape=(2, 3))
tr = mat.transpose(0, 1)

t4d = Tensor(list(range(24)), shape=(1, 2, 3, 4))
perm = t4d.permute((0, 2, 3, 1))
```

Após `transpose` ou `permute`, o tensor fica não contíguo na memória. No PyTorch, `view` falha em tensores não contíguos — use `reshape` ou chame `.contiguous()` primeiro.

### Passo 4: Operações elemento a elemento e reduções

Operações elemento a elemento (soma, multiplicação, subtração) aplicam-se independentemente a cada elemento e preservam o shape. Reduções (soma, média, máximo) colapsam um ou mais eixos.

```python
a = Tensor([[1, 2], [3, 4]])
b = Tensor([[10, 20], [30, 40]])
c = a + b
d = a * 2
s = a.sum(axis=0)
```

Global average pooling em uma CNN: `(B, C, H, W).mean(axis=[2, 3])` produz `(B, C)`. Sequence mean pooling em PLN: `(B, T, D).mean(axis=1)` produz `(B, D)`.

### Passo 5: Broadcasting com NumPy

A função `demo_broadcasting_numpy()` em `tensors.py` mostra os padrões essenciais.

```python
activations = np.random.randn(4, 3)
bias = np.array([0.1, 0.2, 0.3])
result = activations + bias

images = np.random.randn(2, 3, 4, 4)
scale = np.array([0.5, 1.0, 1.5]).reshape(1, 3, 1, 1)
result = images * scale

a = np.array([1, 2, 3]).reshape(-1, 1)
b = np.array([10, 20, 30, 40]).reshape(1, -1)
outer = a * b
```

Distância aos pares via broadcasting: transforme `(M, 2)` em `(M, 1, 2)` e `(N, 2)` em `(1, N, 2)`, subtraia, eleve ao quadrado, some ao longo do último eixo e tire a raiz quadrada. Resultado: `(M, N)`.

### Passo 6: Operações com einsum

As funções `demo_einsum()` e `demo_einsum_gallery()` percorrem cada padrão comum.

```python
a = np.array([1.0, 2.0, 3.0])
b = np.array([4.0, 5.0, 6.0])
dot = np.einsum("i,i->", a, b)

A = np.array([[1, 2], [3, 4], [5, 6]], dtype=float)
B = np.array([[7, 8, 9], [10, 11, 12]], dtype=float)
matmul = np.einsum("ik,kj->ij", A, B)

batch_A = np.random.randn(4, 3, 5)
batch_B = np.random.randn(4, 5, 2)
batch_mm = np.einsum("bij,bjk->bik", batch_A, batch_B)
```

O custo computacional de uma contração é o produto de todos os tamanhos de índices (mantidos e somados). Para `bij,bjk->bik` com $B=32$, $I=128$, $J=64$, $K=128$: $32 \cdot 128 \cdot 64 \cdot 128 = 33{,}554{,}432$ multiplicações-adições.

### Passo 7: Mecanismo de atenção via einsum

A função `demo_attention_einsum()` implementa a atenção multi-cabeça de ponta a ponta.

```python
B, H, T, D = 2, 4, 8, 16
E = H * D

X = np.random.randn(B, T, E)
W_q = np.random.randn(E, E) * 0.02

Q = np.einsum("bte,ek->btk", X, W_q)
Q = Q.reshape(B, T, H, D).transpose(0, 2, 1, 3)

scores = np.einsum("bhtd,bhsd->bhts", Q, K) / np.sqrt(D)
weights = softmax(scores, axis=-1)
attn_output = np.einsum("bhts,bhsd->bhtd", weights, V)

concat = attn_output.transpose(0, 2, 1, 3).reshape(B, T, E)
output = np.einsum("bte,ek->btk", concat, W_o)
```

Cada passo é uma operação de tensor: projeção (matmul via einsum), divisão de cabeças (reshape + transpose), scores de atenção (matmul em lote via einsum), soma ponderada (matmul em lote via einsum), junção das cabeças (transpose + reshape), projeção de saída (matmul via einsum).

## Use na prática

### Do zero vs NumPy

| Operação | Do zero (classe Tensor) | NumPy |
|---|---|---|
| Criar | `Tensor([[1,2],[3,4]])` | `np.array([[1,2],[3,4]])` |
| Reshape | `t.reshape((3,4))` | `a.reshape(3,4)` |
| Transpose | `t.transpose(0,1)` | `a.T` ou `a.transpose(0,1)` |
| Squeeze | `t.squeeze(0)` | `np.squeeze(a, 0)` |
| Soma | `t.sum(axis=0)` | `a.sum(axis=0)` |
| Einsum | N/A | `np.einsum("ij,jk->ik", a, b)` |

### Do zero vs PyTorch

```python
import torch

t = torch.tensor([[1, 2, 3], [4, 5, 6]], dtype=torch.float32)
t.shape
t.stride()
t.is_contiguous()

t.reshape(3, 2)
t.unsqueeze(0)
t.transpose(0, 1)
t.transpose(0, 1).contiguous()

torch.einsum("ik,kj->ij", A, B)
```

O PyTorch adiciona autograd, suporte a GPU e kernels BLAS otimizados. A semântica de shapes é idêntica. Se você entende a versão feita do zero, os erros de shape do PyTorch tornam-se legíveis.

### Toda camada de rede neural como operação de tensor

| Operação | Forma de Tensor | Einsum |
|---|---|---|
| Camada linear | `Y = X @ W.T + b` | `"bd,od->bo"` + bias |
| QKV da atenção | `Q = X @ W_q` | `"btd,dh->bth"` |
| Scores de atenção | `Q @ K.T / sqrt(d)` | `"bhtd,bhsd->bhts"` |
| Saída da atenção | `softmax(scores) @ V` | `"bhts,bhsd->bhtd"` |
| Batch norm | `(X - mu) / sigma * gamma` | elemento a elemento + broadcast |
| Softmax | `exp(x) / sum(exp(x))` | elemento a elemento + redução |

## Entregue

Esta lição produz dois prompts reutilizáveis:

1. **`outputs/prompt-tensor-shapes.md`** -- Um prompt sistemático para depurar incompatibilidades de shape em tensores. Inclui tabelas de decisão para todas as operações comuns (matmul, broadcast, cat, Linear, Conv2d, BatchNorm, softmax) e uma tabela de consulta de correções.

2. **`outputs/prompt-tensor-debugger.md`** -- Um prompt de depuração passo a passo para colar em qualquer assistente de IA quando um erro de shape estiver bloqueando você. Forneça a mensagem de erro e os shapes dos seus tensores, e obtenha a correção exata.

## Exercícios

1. **Fácil -- Ida e volta com reshape.** Pegue um tensor de shape `(2, 3, 4)`. Faça o reshape para `(6, 4)`, depois para `(24,)` e depois de volta para `(2, 3, 4)`. Verifique se a ordem dos elementos é preservada em cada passo imprimindo os dados planos.

2. **Médio -- Implementar broadcasting.** Estenda a classe `Tensor` com um método `broadcast_to(shape)` que expande dimensões de tamanho 1 para corresponder a um shape de destino. Em seguida, modifique `_elementwise_op` para fazer broadcasting automaticamente antes de operar. Teste com shapes `(3, 1)` e `(1, 4)` produzindo `(3, 4)`.

3. **Difícil -- Construir einsum do zero.** Implemente uma função básica `einsum(subscripts, *tensors)` que lide com pelo menos: produto escalar (`i,i->`), multiplicação de matrizes (`ij,jk->ik`), produto externo (`i,j->ij`) e transposta (`ij->ji`). Analise a string de subscritos, identifique os índices contraídos e faça um loop sobre todas as combinações de índices. Compare seus resultados com `np.einsum`.

4. **Difícil -- Rastreador de shapes na atenção.** Escreva uma função que receba `batch_size`, `seq_len`, `embed_dim` e `num_heads` como entradas e imprima o shape exato em cada etapa da atenção multi-cabeça: entrada, projeção Q/K/V, divisão de cabeças, scores de atenção, pesos do softmax, soma ponderada, junção das cabeças e projeção de saída. Verifique com a saída de `demo_attention_einsum()`.

### Dicas

**Exercício 1.** Construa o tensor a partir de `list(range(24))` para que cada elemento mostre sua própria posição. Após cada chamada a `reshape`, imprima `flatten().to_list()` e verifique se ainda está de 0 a 23 em ordem.

**Exercício 2.** Uma dimensão só pode fazer broadcast quando os dois tamanhos são iguais ou um deles é 1; portanto, verifique essa regra primeiro e lance um erro quando falhar. Para os shapes `(3, 1)` e `(1, 4)`, verifique se a entrada `[i][j]` do resultado é igual a `a[i][0] + b[0][j]` e compare o resultado completo com o NumPy.

**Exercício 3.** Divida os subscritos em `->`. Uma letra que está nas entradas, mas não na saída, é um índice somado, portanto faça um loop sobre todos os valores de cada letra e some na posição de saída. Teste cada um dos quatro casos em pequenos arrays aleatórios com `np.allclose(mine, np.einsum(...))`.

**Exercício 4.** Comece com o tamanho da cabeça `embed_dim // num_heads` e garanta com `assert` que `embed_dim % num_heads == 0`. Os scores de atenção têm shape `(batch_size, num_heads, seq_len, seq_len)`, portanto confira sua impressão em relação a esse shape e aos shapes que `demo_attention_einsum()` imprime.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Tensor | "Uma matriz, só que com mais dimensões" | Um array multidimensional com tipo uniforme e shape, strides e operações definidos |
| Rank | "O número de dimensões" | O número de eixos. Uma matriz tem rank 2, o que não se confunde com o posto (rank) matricial |
| Shape | "O tamanho do tensor" | Uma tupla listando o tamanho ao longo de cada eixo. `(2, 3)` significa 2 linhas, 3 colunas |
| Stride | "Como a memória está organizada" | O número de elementos a pular para avançar uma posição ao longo de cada eixo |
| Broadcasting | "Simplesmente funciona quando os shapes diferem" | Um conjunto estrito de regras: alinhe pela direita, as dimensões devem ser iguais ou uma deve ser 1 |
| Contíguo (Contiguous) | "O tensor está normal" | Elementos armazenados sequencialmente na memória, sem lacunas nem reordenação em relação ao layout lógico |
| Einsum | "Um jeito sofisticado de escrever matmul" | Uma notação geral que expressa qualquer contração de tensor, produto externo, traço ou transposta em uma linha |
| View | "Mesma coisa que reshape" | Um tensor que compartilha o mesmo buffer de memória, mas com metadados de shape/stride diferentes. Falha em dados não contíguos |
| Contração (Contraction) | "Somar sobre um índice" | A operação geral onde um índice compartilhado entre tensores é multiplicado e somado, produzindo um resultado de rank menor |
| NCHW / NHWC | "Formato do PyTorch vs TensorFlow" | Convenções de layout de memória para tensores de imagem. NCHW coloca canais antes das dimensões espaciais; NHWC os coloca depois |

## Leitura complementar

- [NumPy Broadcasting](https://numpy.org/doc/stable/user/basics.broadcasting.html) -- As regras canônicas com exemplos visuais
- [PyTorch Tensor Views](https://pytorch.org/docs/stable/tensor_view.html) -- Quando views funcionam e quando copiam dados
- [einops](https://github.com/arogozhnikov/einops) -- Uma biblioteca que torna o reshape de tensores legível e seguro
- [The Illustrated Transformer](https://jalammar.github.io/illustrated-transformer/) -- Visualiza os shapes de tensores fluindo através da atenção
- [Einstein Summation in NumPy](https://numpy.org/doc/stable/reference/generated/numpy.einsum.html) -- Documentação completa do `einsum` com exemplos
