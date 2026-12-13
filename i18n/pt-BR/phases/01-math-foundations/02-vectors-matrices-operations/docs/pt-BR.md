# Vetores, Matrizes e Operações

> Toda rede neural é apenas multiplicação de matrizes com passos extras.

**Tipo:** Construir
**Linguagens:** Python, Julia
**Pré-requisitos:** Fase 1, Lição 01 (Intuição de Álgebra Linear)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Construir uma classe Matrix com operações elemento a elemento, multiplicação de matrizes, transposição, determinante e inversa
- Distinguir multiplicação elemento a elemento de multiplicação de matrizes e explicar quando cada uma se aplica
- Implementar uma única camada densa de rede neural (`relu(W @ x + b)`) usando apenas a classe Matrix construída do zero
- Explicar as regras de broadcasting e como a adição de viés (bias) funciona em frameworks de redes neurais

## O problema

Você quer construir uma rede neural. Você lê o código e vê isto:

```
output = activation(weights @ input + bias)
```

Esse `@` é multiplicação de matrizes. Os `weights` são uma matriz. O `input` é um vetor. Se você não sabe o que essas operações fazem, essa linha é mágica. Se você sabe, ela é todo o forward pass de uma camada em três operações.

Toda imagem que seu modelo processa é uma matriz de valores de pixels. Todo embedding de palavra é um vetor. Toda camada de toda rede neural é uma transformação matricial. Você não consegue construir sistemas de IA sem ser fluente em operações matriciais, da mesma forma que não consegue escrever código sem entender variáveis.

Esta lição constrói essa fluência do zero.

## O conceito

### Vetores: listas ordenadas de números

Um vetor é uma lista de números com direção e magnitude. Em IA, vetores representam pontos de dados, atributos (features) ou parâmetros.

```
v = [3, 4]        -- um vetor 2D
w = [1, 0, -2]    -- um vetor 3D
```

Um vetor 2D `[3, 4]` aponta para as coordenadas (3, 4) em um plano. Seu comprimento (magnitude) é 5 (o triângulo 3-4-5).

### Matrizes: grades de números

Uma matriz é uma grade 2D. Linhas e colunas. Uma matriz $m \times n$ tem $m$ linhas e $n$ colunas.

```math
A = \begin{bmatrix} 1 & 2 & 3 \\ 4 & 5 & 6 \end{bmatrix} \quad \text{matriz 2x3 (2 linhas, 3 colunas)}
```

Em redes neurais, matrizes de pesos transformam vetores de entrada em vetores de saída. Uma camada com 784 entradas e 128 saídas usa uma matriz de pesos 128x784.

### Por que as dimensões (shapes) importam

A multiplicação de matrizes tem uma regra estrita: `(m x n) @ (n x p) = (m x p)`. As dimensões internas devem coincidir.

```
(128 x 784) @ (784 x 1) = (128 x 1)
  weights       input       output

Dimensões internas: 784 = 784  -- válido
```

Se você receber um erro de incompatibilidade de shape no PyTorch, é por isso.

### O mapa de operações

| Operação | O que faz | Uso em redes neurais |
|----------|-----------|----------------------|
| Adição | Combina elemento a elemento | Adicionar viés (bias) à saída |
| Multiplicação escalar | Escala cada elemento | Taxa de aprendizado * gradientes |
| Multiplicação de matrizes | Transforma vetores | Forward pass da camada |
| Transposição | Inverte linhas e colunas | Backpropagation |
| Determinante | Resumo em um único número | Verificar invertibilidade |
| Inversa | Desfaz uma transformação | Resolver sistemas lineares |
| Identidade | Matriz que não altera nada | Inicialização, conexões residuais |

### Elemento a elemento vs. multiplicação de matrizes

Essa distinção confunde iniciantes constantemente.

Elemento a elemento (element-wise): multiplica posições correspondentes. Ambas as matrizes devem ter o mesmo shape.

```math
\begin{bmatrix} 1 & 2 \\ 3 & 4 \end{bmatrix} * \begin{bmatrix} 5 & 6 \\ 7 & 8 \end{bmatrix} = \begin{bmatrix} 5 & 12 \\ 21 & 32 \end{bmatrix}
```

Multiplicação de matrizes: produtos escalares de linhas e colunas. As dimensões internas devem coincidir.

```math
\begin{bmatrix} 1 & 2 \\ 3 & 4 \end{bmatrix} @ \begin{bmatrix} 5 & 6 \\ 7 & 8 \end{bmatrix} = \begin{bmatrix} 1 \cdot 5 + 2 \cdot 7 & 1 \cdot 6 + 2 \cdot 8 \\ 3 \cdot 5 + 4 \cdot 7 & 3 \cdot 6 + 4 \cdot 8 \end{bmatrix} = \begin{bmatrix} 19 & 22 \\ 43 & 50 \end{bmatrix}
```

Operações diferentes, resultados diferentes, regras diferentes.

### Broadcasting

Quando você soma um vetor de viés (bias) a uma matriz de saídas, os shapes não coincidem. O broadcasting estica o array menor para caber.

```
| 1  2  3 |   +   [10, 20, 30]
| 4  5  6 |

O broadcasting estica o vetor ao longo das linhas:

| 1  2  3 |   | 10  20  30 |   | 11  22  33 |
| 4  5  6 | + | 10  20  30 | = | 14  25  36 |
```

Todo framework moderno faz isso automaticamente. Entender isso evita confusão quando os shapes parecem errados, mas o código roda.

```figure
vector-projection
```

## Construa na prática

### Passo 1: Classe Vector

```python
class Vector:
    def __init__(self, data):
        self.data = list(data)
        self.size = len(self.data)

    def __repr__(self):
        return f"Vector({self.data})"

    def __add__(self, other):
        return Vector([a + b for a, b in zip(self.data, other.data)])

    def __sub__(self, other):
        return Vector([a - b for a, b in zip(self.data, other.data)])

    def __mul__(self, scalar):
        return Vector([x * scalar for x in self.data])

    def dot(self, other):
        return sum(a * b for a, b in zip(self.data, other.data))

    def magnitude(self):
        return sum(x ** 2 for x in self.data) ** 0.5
```

### Passo 2: Classe Matrix com operações essenciais

```python
class Matrix:
    def __init__(self, data):
        self.data = [list(row) for row in data]
        self.rows = len(self.data)
        self.cols = len(self.data[0])
        self.shape = (self.rows, self.cols)

    def __repr__(self):
        rows_str = "\n  ".join(str(row) for row in self.data)
        return f"Matrix({self.shape}):\n  {rows_str}"

    def __add__(self, other):
        return Matrix([
            [self.data[i][j] + other.data[i][j] for j in range(self.cols)]
            for i in range(self.rows)
        ])

    def __sub__(self, other):
        return Matrix([
            [self.data[i][j] - other.data[i][j] for j in range(self.cols)]
            for i in range(self.rows)
        ])

    def scalar_multiply(self, scalar):
        return Matrix([
            [self.data[i][j] * scalar for j in range(self.cols)]
            for i in range(self.rows)
        ])

    def element_wise_multiply(self, other):
        return Matrix([
            [self.data[i][j] * other.data[i][j] for j in range(self.cols)]
            for i in range(self.rows)
        ])

    def matmul(self, other):
        return Matrix([
            [
                sum(self.data[i][k] * other.data[k][j] for k in range(self.cols))
                for j in range(other.cols)
            ]
            for i in range(self.rows)
        ])

    def transpose(self):
        return Matrix([
            [self.data[j][i] for j in range(self.rows)]
            for i in range(self.cols)
        ])

    def determinant(self):
        if self.shape == (1, 1):
            return self.data[0][0]
        if self.shape == (2, 2):
            return self.data[0][0] * self.data[1][1] - self.data[0][1] * self.data[1][0]
        det = 0
        for j in range(self.cols):
            minor = Matrix([
                [self.data[i][k] for k in range(self.cols) if k != j]
                for i in range(1, self.rows)
            ])
            det += ((-1) ** j) * self.data[0][j] * minor.determinant()
        return det

    def inverse_2x2(self):
        det = self.determinant()
        if det == 0:
            raise ValueError("Matrix is singular, no inverse exists")
        return Matrix([
            [self.data[1][1] / det, -self.data[0][1] / det],
            [-self.data[1][0] / det, self.data[0][0] / det]
        ])

    @staticmethod
    def identity(n):
        return Matrix([
            [1 if i == j else 0 for j in range(n)]
            for i in range(n)
        ])
```

### Passo 3: Veja funcionando

```python
A = Matrix([[1, 2], [3, 4]])
B = Matrix([[5, 6], [7, 8]])

print("A + B =", (A + B).data)
print("A @ B =", A.matmul(B).data)
print("A^T =", A.transpose().data)
print("det(A) =", A.determinant())
print("A^-1 =", A.inverse_2x2().data)

I = Matrix.identity(2)
print("A @ A^-1 =", A.matmul(A.inverse_2x2()).data)
```

### Passo 4: Conecte com redes neurais

```python
import random

inputs = Matrix([[0.5], [0.8], [0.2]])
weights = Matrix([
    [random.uniform(-1, 1) for _ in range(3)]
    for _ in range(2)
])
bias = Matrix([[0.1], [0.1]])

def relu_matrix(m):
    return Matrix([[max(0, val) for val in row] for row in m.data])

pre_activation = weights.matmul(inputs) + bias
output = relu_matrix(pre_activation)

print(f"Input shape: {inputs.shape}")
print(f"Weight shape: {weights.shape}")
print(f"Output shape: {output.shape}")
print(f"Output: {output.data}")
```

Esta é uma única camada densa: `output = relu(W @ x + b)`. Toda camada densa em toda rede neural faz exatamente isso.

## Use na prática

O NumPy faz tudo acima em menos linhas e ordens de grandeza mais rápido.

```python
import numpy as np

A = np.array([[1, 2], [3, 4]])
B = np.array([[5, 6], [7, 8]])

print("A + B =\n", A + B)
print("A * B (element-wise) =\n", A * B)
print("A @ B (matrix multiply) =\n", A @ B)
print("A^T =\n", A.T)
print("det(A) =", np.linalg.det(A))
print("A^-1 =\n", np.linalg.inv(A))
print("I =\n", np.eye(2))

inputs = np.random.randn(3, 1)
weights = np.random.randn(2, 3)
bias = np.array([[0.1], [0.1]])
output = np.maximum(0, weights @ inputs + bias)

print(f"\nNeural network layer: {weights.shape} @ {inputs.shape} = {output.shape}")
print(f"Output:\n{output}")
```

O operador `@` em Python chama `__matmul__`. O NumPy implementa isso com rotinas BLAS otimizadas escritas em C e Fortran. Mesma matemática, 100x mais rápido.

Broadcasting no NumPy:

```python
matrix = np.array([[1, 2, 3], [4, 5, 6]])
bias = np.array([10, 20, 30])
print(matrix + bias)
```

O NumPy faz o broadcast automático do viés 1D ao longo de ambas as linhas. É assim que a adição de viés funciona em todo framework de redes neurais.

## Entregue

Esta lição produz um prompt para ensinar operações matriciais por meio da intuição geométrica. Veja `outputs/prompt-matrix-operations.md`.

A classe Matrix construída aqui é a base para o mini framework de redes neurais que construiremos na Fase 3, Lição 10.

## Exercícios

1. **Verifique a inversa.** Multiplique `A @ A.inverse_2x2()` e confirme que você obtém a matriz identidade. Teste com três matrizes 2x2 diferentes. O que acontece quando o determinante é zero?

2. **Implemente a inversa 3x3.** Estenda a classe Matrix para calcular inversas de matrizes 3x3 usando o método da adjunta (cofatores). Teste contra `np.linalg.inv` do NumPy.

3. **Construa uma rede de duas camadas.** Usando apenas sua classe Matrix (sem NumPy), crie uma rede neural de duas camadas: entrada (3) -> oculta (4) -> saída (2). Inicialize pesos aleatórios, execute um forward pass e verifique se todos os shapes estão corretos.

### Dicas

**Exercício 1.** Multiplique `A @ A.inverse_2x2()` para três matrizes e compare cada célula com a identidade dentro de `1e-9`. Para uma matriz com determinante 0, como [[1, 2], [2, 4]], `inverse_2x2` lança um `ValueError`, e esse é o resultado esperado.

**Exercício 2.** Calcule a matriz de cofatores 3x3, transponha-a para obter a adjunta e depois divida cada célula por `determinant()`. Verifique que `A @ A_inv` resulta na identidade e que cada célula corresponde a `np.linalg.inv(A)` dentro de `1e-9`.

**Exercício 3.** Escreva o shape de cada matriz antes de multiplicar: `W1` é 4x3 e `W2` é 2x4, como em `demo_neural_network_layer`. Uma entrada 3x1 deve gerar um vetor oculto 4x1 e uma saída 2x1.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Vetor | "Uma seta" | Uma lista ordenada de números. Em IA: um ponto em um espaço de alta dimensão. |
| Matriz | "Uma tabela de números" | Uma transformação linear. Mapeia vetores de um espaço para outro. |
| Multiplicação de matrizes | "Só multiplicar os números" | Produtos escalares entre cada linha da primeira matriz e cada coluna da segunda. A ordem importa. |
| Transposição | "Inverter" | Trocar linhas e colunas. Transforma uma matriz $m \times n$ em $n \times m$. Crítica no backpropagation. |
| Determinante | "Algum número da matriz" | Mede o quanto a matriz escala área (2D) ou volume (3D). Zero significa que a transformação esmaga uma dimensão. |
| Inversa | "Desfazer a matriz" | A matriz que reverte a transformação. Só existe quando o determinante não é zero. |
| Matriz identidade | "A matriz sem graça" | O equivalente matricial de multiplicar por 1. Usada em conexões residuais (ResNets). |
| Broadcasting | "Correção mágica de shape" | Esticar um array menor para corresponder a um maior repetindo ao longo das dimensões ausentes. |
| Elemento a elemento | "Multiplicação normal" | Multiplicar posições correspondentes. Ambos os arrays devem ter o mesmo shape (ou serem compatíveis via broadcasting). |

## Leitura complementar

- [3Blue1Brown: Essence of Linear Algebra](https://www.3blue1brown.com/topics/linear-algebra) - intuição visual para cada operação abordada aqui
- [Documentação do NumPy sobre broadcasting](https://numpy.org/doc/stable/user/basics.broadcasting.html) - as regras exatas que o NumPy segue
- [Stanford CS229 Linear Algebra Review](http://cs229.stanford.edu/section/cs229-linalg.pdf) - referência concisa de álgebra linear específica para ML
