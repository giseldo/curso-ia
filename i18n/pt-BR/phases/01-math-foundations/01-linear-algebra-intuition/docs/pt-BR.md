# Intuição de Álgebra Linear

> Todo modelo de IA é apenas matemática de matrizes vestindo um chapéu elegante.

**Tipo:** Aprender
**Linguagens:** Python, Julia
**Pré-requisitos:** Fase 0
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Implementar operações de vetores e matrizes (adição, produto escalar, multiplicação de matrizes) do zero em Python
- Explicar geometricamente o que o produto escalar, a projeção e o processo de Gram-Schmidt fazem
- Determinar independência linear, posto (rank) e base de um conjunto de vetores usando redução por linhas
- Conectar conceitos de álgebra linear às suas aplicações em IA: embeddings, pontuações de atenção e LoRA

## O problema

Abra qualquer artigo de ML. Já na primeira página, você verá vetores, matrizes, produtos escalares e transformações. Sem intuição de álgebra linear, isso tudo são apenas símbolos. Com ela, você consegue enxergar o que uma rede neural está realmente fazendo — movendo pontos pelo espaço.

Você não precisa ser matemático. Você precisa entender o que essas operações significam geometricamente e depois implementá-las você mesmo.

## O conceito

### Vetores são pontos (e direções)

Um vetor é apenas uma lista de números. Mas esses números têm significado — são coordenadas no espaço.

**Vetor 2D [3, 2]:**

| x | y | Ponto |
|---|---|-------|
| 3 | 2 | O vetor aponta da origem (0,0) para (3, 2) no plano |

O vetor tem magnitude $\sqrt{3^2 + 2^2} = \sqrt{13}$ e aponta para cima e para a direita.

Em IA, vetores representam tudo:
- Uma palavra → um vetor de 768 números (seu "significado" no espaço de embeddings)
- Uma imagem → um vetor de milhões de valores de pixels
- Um usuário → um vetor de preferências

### Matrizes são transformações

Uma matriz transforma um vetor em outro. Ela pode rotacionar, escalar, esticar ou projetar.

```mermaid
graph LR
    subgraph Before["Antes"]
        A["Ponto A"]
        B["Ponto B"]
    end
    subgraph Matrix["Multiplicação de Matrizes"]
        M["M (transformação)"]
    end
    subgraph After["Depois"]
        A2["Ponto A'"]
        B2["Ponto B'"]
    end
    A --> M
    B --> M
    M --> A2
    M --> B2
```

Em IA, matrizes SÃO o modelo:
- Pesos de redes neurais → matrizes que transformam entrada em saída
- Pontuações de atenção → matrizes que decidem no que focar
- Embeddings → matrizes que mapeiam palavras para vetores

### O produto escalar mede similaridade

O produto escalar (dot product) de dois vetores diz o quão similares eles são.

```math
\begin{aligned}
a \cdot b &= a_1 \times b_1 + a_2 \times b_2 + \cdots + a_n \times b_n \\[4pt]
\text{Mesma direção:} \quad a \cdot b &> 0 \quad \text{(similares)} \\
\text{Perpendiculares:} \quad a \cdot b &= 0 \quad \text{(não relacionados)} \\
\text{Direção oposta:} \quad a \cdot b &< 0 \quad \text{(dissimilares)}
\end{aligned}
```

É literalmente assim que mecanismos de busca, sistemas de recomendação e RAG funcionam — encontrando vetores com produtos escalares altos.

### Independência linear

Vetores são linearmente independentes se nenhum vetor do conjunto pode ser escrito como uma combinação dos outros. Se $v_1, v_2, v_3$ são independentes, eles geram um espaço 3D. Se um deles for uma combinação dos outros, eles geram apenas um plano.

Por que isso importa para IA: sua matriz de atributos (features) deve ter colunas linearmente independentes. Se dois atributos forem perfeitamente correlacionados (linearmente dependentes), o modelo não consegue distinguir seus efeitos. Isso causa multicolinearidade na regressão — a matriz de pesos fica instável, e pequenas mudanças na entrada produzem oscilações enormes na saída.

**Exemplo concreto:**

```
v1 = [1, 0, 0]
v2 = [0, 1, 0]
v3 = [2, 1, 0]   # v3 = 2*v1 + v2
```

$v_1$ e $v_2$ são independentes — nenhum é um múltiplo escalar ou combinação do outro. Mas $v_3 = 2 v_1 + v_2$, então $\lbrace v_1, v_2, v_3 \rbrace$ é um conjunto dependente. Esses três vetores estão todos no plano xy. Não importa como você os combine, você não consegue alcançar [0, 0, 1]. Você tem três vetores, mas apenas duas dimensões de liberdade.

Em um conjunto de dados: se feature_3 = 2*feature_1 + feature_2, adicionar feature_3 não traz nenhuma informação nova ao modelo. Pior, torna as equações normais singulares — não há uma solução única para os pesos.

### Base e posto (rank)

Uma base é um conjunto mínimo de vetores linearmente independentes que geram todo o espaço. O número de vetores da base é a dimensão do espaço.

A base padrão para o espaço 3D é {[1,0,0], [0,1,0], [0,0,1]}. Mas quaisquer três vetores independentes em 3D formam uma base válida. A escolha da base é a escolha de um sistema de coordenadas.

O posto (rank) de uma matriz = número de colunas linearmente independentes = número de linhas linearmente independentes. Se $\text{rank} < \min(\text{rows}, \text{cols})$, a matriz tem posto deficiente (rank-deficient). Isso significa:
- O sistema tem infinitas soluções (ou nenhuma)
- Informação é perdida na transformação
- A matriz não pode ser invertida

| Situação | Posto (Rank) | O que significa para ML |
|----------|--------------|------------------------|
| Posto completo $(\text{rank} = \min(m, n))$ | Máximo possível | Com pelo menos tantas linhas quanto colunas (posto de coluna completo), a solução de mínimos quadrados é única. Com menos linhas que colunas, infinitas soluções ajustam os dados exatamente. |
| Posto deficiente $(\text{rank} < \min(m, n))$ | Abaixo do máximo | Atributos são redundantes. Infinitas soluções de pesos. Regularização é necessária. |
| Posto 1 | 1 | Toda coluna é uma cópia escalada de um único vetor. Todos os dados estão sobre uma reta. |
| Quase deficiente (valores singulares pequenos) | Numericamente baixo | A matriz é mal condicionada. Pequenos ruídos na entrada causam grandes mudanças na saída. Use truncamento de SVD ou regressão ridge. |

### Projeção

Projetar o vetor **a** sobre o vetor **b** fornece o componente de **a** na direção de **b**:

```math
\mathop{\mathrm{proj}}_b(a) = \frac{a \cdot b}{b \cdot b} \, b
```

O resíduo $(a - \mathop{\mathrm{proj}}_b(a))$ é perpendicular a $b$. Essa decomposição ortogonal é a base do ajuste por mínimos quadrados.

A projeção está em todo lugar em ML:
- A regressão linear minimiza a distância das observações até o espaço das colunas — a solução É uma projeção
- PCA projeta os dados nas direções de máxima variância
- A atenção em transformers calcula projeções de queries sobre keys

```mermaid
graph LR
    subgraph Projection["Projeção de a sobre b"]
        direction TB
        O["Origem"] --> |"b (direção)"| B["b"]
        O --> |"a (original)"| A["a"]
        O --> |"proj_b(a)"| P["projeção"]
        A -.-> |"resíduo (perpendicular)"| P
    end
```

**Exemplo:** $a = [3, 4]$, $b = [1, 0]$

$\mathop{\mathrm{proj}}_b(a) = (3 \cdot 1 + 4 \cdot 0) / (1 \cdot 1 + 0 \cdot 0) \cdot [1, 0] = 3 \cdot [1, 0] = [3, 0]$

A projeção descarta o componente y. Essa é a redução de dimensionalidade em sua forma mais simples — descartar as direções que não importam para você.

### Processo de Gram-Schmidt

Converter qualquer conjunto de vetores independentes em uma base ortonormal. Ortonormal significa que todo vetor tem comprimento 1 e todo par é perpendicular.

O algoritmo:
1. Pegue o primeiro vetor e normalize-o
2. Pegue o segundo vetor, subtraia sua projeção sobre o primeiro e normalize
3. Pegue o terceiro vetor, subtraia suas projeções sobre todos os vetores anteriores e normalize
4. Repita para os vetores restantes

```
Entrada: v1, v2, v3, ... (linearmente independentes)

u1 = v1 / |v1|

w2 = v2 - (v2 dot u1) * u1
u2 = w2 / |w2|

w3 = v3 - (v3 dot u1) * u1 - (v3 dot u2) * u2
u3 = w3 / |w3|

Saída: u1, u2, u3, ... (base ortonormal)
```

É assim que a decomposição QR funciona internamente. Q é a base ortonormal, R captura os coeficientes de projeção. A decomposição QR é usada em:
- Resolução de sistemas lineares (mais estável que eliminação gaussiana)
- Cálculo de autovalores (algoritmo QR)
- Regressão por mínimos quadrados (o método numérico padrão)

```figure
eigen-directions
```

## Construa na prática

### Passo 1: Vetores do zero (Python)

```python
class Vector:
    def __init__(self, components):
        self.components = list(components)
        self.dim = len(self.components)

    def __add__(self, other):
        return Vector([a + b for a, b in zip(self.components, other.components)])

    def __sub__(self, other):
        return Vector([a - b for a, b in zip(self.components, other.components)])

    def dot(self, other):
        return sum(a * b for a, b in zip(self.components, other.components))

    def magnitude(self):
        return sum(x**2 for x in self.components) ** 0.5

    def normalize(self):
        mag = self.magnitude()
        return Vector([x / mag for x in self.components])

    def cosine_similarity(self, other):
        return self.dot(other) / (self.magnitude() * other.magnitude())

    def __repr__(self):
        return f"Vector({self.components})"


a = Vector([1, 2, 3])
b = Vector([4, 5, 6])

print(f"a + b = {a + b}")
print(f"a · b = {a.dot(b)}")
print(f"|a| = {a.magnitude():.4f}")
print(f"cosine similarity = {a.cosine_similarity(b):.4f}")
```

### Passo 2: Matrizes do zero (Python)

```python
class Matrix:
    def __init__(self, rows):
        self.rows = [list(row) for row in rows]
        self.shape = (len(self.rows), len(self.rows[0]))

    def __matmul__(self, other):
        if isinstance(other, Vector):
            return Vector([
                sum(self.rows[i][j] * other.components[j] for j in range(self.shape[1]))
                for i in range(self.shape[0])
            ])
        rows = []
        for i in range(self.shape[0]):
            row = []
            for j in range(other.shape[1]):
                row.append(sum(
                    self.rows[i][k] * other.rows[k][j]
                    for k in range(self.shape[1])
                ))
            rows.append(row)
        return Matrix(rows)

    def transpose(self):
        return Matrix([
            [self.rows[j][i] for j in range(self.shape[0])]
            for i in range(self.shape[1])
        ])

    def __repr__(self):
        return f"Matrix({self.rows})"


rotation_90 = Matrix([[0, -1], [1, 0]])
point = Vector([3, 1])

rotated = rotation_90 @ point
print(f"Original: {point}")
print(f"Rotated 90°: {rotated}")
```

### Passo 3: Por que isso importa para IA

```python
import random

random.seed(42)
weights = Matrix([[random.gauss(0, 0.1) for _ in range(3)] for _ in range(2)])
input_vector = Vector([1.0, 0.5, -0.3])

output = weights @ input_vector
print(f"Input (3D): {input_vector}")
print(f"Output (2D): {output}")
print("This is what a neural network layer does -- matrix multiplication.")
```

### Passo 4: Versão em Julia

```julia
a = [1.0, 2.0, 3.0]
b = [4.0, 5.0, 6.0]

println("a + b = ", a + b)
println("a · b = ", a ⋅ b)       # Julia suporta operadores unicode
println("|a| = ", √(a ⋅ a))
println("cosine = ", (a ⋅ b) / (√(a ⋅ a) * √(b ⋅ b)))

# Multiplicação matriz-vetor
W = [0.1 -0.2 0.3; 0.4 0.5 -0.1]
x = [1.0, 0.5, -0.3]
println("Wx = ", W * x)
println("This is a neural network layer.")
```

### Passo 5: Independência linear e projeção do zero (Python)

```python
def is_linearly_independent(vectors):
    n = len(vectors)
    dim = len(vectors[0].components)
    mat = Matrix([v.components[:] for v in vectors])
    rows = [row[:] for row in mat.rows]
    rank = 0
    for col in range(dim):
        pivot = None
        for row in range(rank, len(rows)):
            if abs(rows[row][col]) > 1e-10:
                pivot = row
                break
        if pivot is None:
            continue
        rows[rank], rows[pivot] = rows[pivot], rows[rank]
        scale = rows[rank][col]
        rows[rank] = [x / scale for x in rows[rank]]
        for row in range(len(rows)):
            if row != rank and abs(rows[row][col]) > 1e-10:
                factor = rows[row][col]
                rows[row] = [rows[row][j] - factor * rows[rank][j] for j in range(dim)]
        rank += 1
    return rank == n


def project(a, b):
    scalar = a.dot(b) / b.dot(b)
    return Vector([scalar * x for x in b.components])


def gram_schmidt(vectors):
    orthonormal = []
    for v in vectors:
        w = v
        for u in orthonormal:
            proj = project(w, u)
            w = w - proj
        if w.magnitude() < 1e-10:
            continue
        orthonormal.append(w.normalize())
    return orthonormal


v1 = Vector([1, 0, 0])
v2 = Vector([1, 1, 0])
v3 = Vector([1, 1, 1])
basis = gram_schmidt([v1, v2, v3])
for i, u in enumerate(basis):
    print(f"u{i+1} = {u}")
    print(f"  |u{i+1}| = {u.magnitude():.6f}")

print(f"u1 · u2 = {basis[0].dot(basis[1]):.6f}")
print(f"u1 · u3 = {basis[0].dot(basis[2]):.6f}")
print(f"u2 · u3 = {basis[1].dot(basis[2]):.6f}")
```

## Use na prática

Agora a mesma coisa com NumPy — o que você realmente vai usar na prática:

```python
import numpy as np

a = np.array([1, 2, 3], dtype=float)
b = np.array([4, 5, 6], dtype=float)

print(f"a + b = {a + b}")
print(f"a · b = {np.dot(a, b)}")
print(f"|a| = {np.linalg.norm(a):.4f}")
print(f"cosine = {np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b)):.4f}")

W = np.random.randn(2, 3) * 0.1
x = np.array([1.0, 0.5, -0.3])
print(f"Wx = {W @ x}")
```

### Posto (Rank), Projeção e QR com NumPy

```python
import numpy as np

A = np.array([[1, 2], [2, 4]])
print(f"Rank: {np.linalg.matrix_rank(A)}")

a = np.array([3, 4])
b = np.array([1, 0])
proj = (np.dot(a, b) / np.dot(b, b)) * b
print(f"Projection of {a} onto {b}: {proj}")

Q, R = np.linalg.qr(np.random.randn(3, 3))
print(f"Q is orthogonal: {np.allclose(Q @ Q.T, np.eye(3))}")
print(f"R is upper triangular: {np.allclose(R, np.triu(R))}")
```

### PyTorch — Tensores são vetores com Autodiff

```python
import torch

x = torch.randn(3, requires_grad=True)
y = torch.tensor([1.0, 0.0, 0.0])

similarity = torch.dot(x, y)
similarity.backward()

print(f"x = {x.data}")
print(f"y = {y.data}")
print(f"dot product = {similarity.item():.4f}")
print(f"d(dot)/dx = {x.grad}")
```

O gradiente do produto escalar em relação a x é simplesmente y. O PyTorch calculou isso automaticamente. Toda operação em uma rede neural é construída a partir de operações como essa — multiplicações de matrizes, produtos escalares, projeções — e o autodiff rastreia os gradientes através de todas elas.

Você acabou de construir do zero o que o NumPy faz em uma linha. Agora você sabe o que está acontecendo por baixo dos panos.

## Entregue

Esta lição produz:
- `outputs/prompt-linear-algebra-tutor.md` — um prompt para assistentes de IA ensinarem álgebra linear por meio da intuição geométrica

## Conexões

Tudo nesta lição se conecta a partes específicas da IA moderna:

| Conceito | Onde aparece |
|----------|--------------|
| Produto escalar | Pontuações de atenção em transformers, similaridade do cosseno em RAG |
| Multiplicação de matrizes | Toda camada de rede neural, toda transformação linear |
| Independência linear | Seleção de atributos, evitar multicolinearidade |
| Posto (Rank) | Determinar se um sistema tem solução, LoRA (low-rank adaptation) |
| Projeção | Regressão linear (projeção no espaço das colunas), PCA |
| Gram-Schmidt / QR | Solucionadores numéricos, cálculo de autovalores |
| Base ortonormal | Computação numérica estável, transformações de branqueamento (whitening) |

O LoRA merece uma menção especial. Ele faz ajuste fino (fine-tuning) de grandes modelos de linguagem decompondo as atualizações de pesos em matrizes de posto baixo (low-rank). Em vez de atualizar uma matriz de pesos 4096x4096 (16M de parâmetros), o LoRA atualiza duas matrizes de tamanho 4096x16 e 16x4096 (131K de parâmetros). A restrição de posto 16 significa que o LoRA assume que a atualização dos pesos vive em um subespaço de 16 dimensões dentro do espaço completo de 4096 dimensões. Isso é álgebra linear trabalhando de verdade.

## Exercícios

1. Implemente `Vector.angle_between(other)` que retorna o ângulo em graus entre dois vetores
2. Crie uma matriz de escala 2D que dobra a coordenada x e triplica a coordenada y, depois aplique-a ao vetor [1, 1]
3. Dados 5 vetores aleatórios semelhantes a palavras (dimensão 50), encontre os dois mais similares usando similaridade do cosseno
4. Verifique se a saída de Gram-Schmidt é realmente ortonormal: confira se todo par tem produto escalar 0 e todo vetor tem magnitude 1
5. Crie uma matriz 3x3 com posto (rank) 2. Verifique usando o método `rank()`. Depois explique qual objeto geométrico as colunas geram.
6. Projete o vetor [1, 2, 3] sobre [1, 1, 1]. O que o resultado representa geometricamente?

### Dicas

**Exercício 1.** Comece a partir de `cosine_similarity`, mantenha o valor entre -1 e 1, depois calcule o arco cosseno e converta radianos para graus. Verifique que `Vector([1, 0])` e `Vector([0, 1])` dão 90 e que um vetor consigo mesmo dá 0.

**Exercício 2.** Coloque os dois fatores de escala na diagonal de uma matriz 2x2 e coloque 0 nas outras duas posições. O resultado para [1, 1] deve ser [2, 3].

**Exercício 3.** Calcule a similaridade do cosseno para cada par dos 5 vetores (10 pares) e guarde o maior valor. Teste seu loop primeiro com um vetor contra ele mesmo, o que deve dar 1.

**Exercício 4.** Use `gram_schmidt` em três vetores independentes, depois calcule `dot` para cada par e `magnitude` para cada vetor. Compare com uma tolerância como `1e-9`, porque ponto flutuante não gera zeros exatos.

**Exercício 5.** Faça a terceira linha ou coluna ser a soma das duas primeiras, de modo que uma direção se repita. `rank()` deve retornar 2, e as colunas então geram um plano que passa pela origem.

**Exercício 6.** Calcule o escalar $\frac{a \cdot b}{b \cdot b}$ e multiplique $b$ por ele, ou chame `project_onto`. Verifique que o restante $a$ menos a projeção tem produto escalar igual a 0 com [1, 1, 1].

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Vetor | "Uma seta" | Uma lista de números representando um ponto ou direção em um espaço n-dimensional |
| Matriz | "Uma tabela de números" | Uma transformação que mapeia vetores de um espaço para outro |
| Produto escalar | "Multiplicar e somar" | Uma medida de quão alinhados dois vetores estão — o núcleo da busca por similaridade |
| Embedding | "Uma mágica da IA" | Um vetor que representa o significado de algo (palavra, imagem, usuário) |
| Independência linear | "Eles não se sobrepõem" | Nenhum vetor no conjunto pode ser escrito como combinação dos outros |
| Posto (Rank) | "Quantas dimensões" | O número de colunas (ou linhas) linearmente independentes em uma matriz |
| Projeção | "A sombra" | O componente de um vetor na direção de outro |
| Base | "Os eixos coordenados" | Um conjunto mínimo de vetores independentes que geram o espaço |
| Ortonormal | "Vetores unitários perpendiculares" | Vetores mutuamente perpendiculares onde cada um tem comprimento 1 |

## Resumo

| Fórmula | Significado |
|---------|-------------|
| $a \cdot b = \sum_i a_i b_i$ | Produto escalar. Mede alinhamento e é a base das pontuações de atenção e similaridade do cosseno |
| $\cos\theta = \frac{a \cdot b}{\lvert a\rvert \lvert b\rvert}$ | Ângulo entre vetores. 1 é a mesma direção, 0 é ortogonal |
| $\lvert a\rvert = \sqrt{a \cdot a}$ | Magnitude (comprimento) do vetor |
| $y = Ax, y_i = \sum_j A_{ij} x_j$ | Produto matriz-vetor. Uma camada de rede neural aplica isso a cada entrada |
| $\text{proj}_b a = \frac{a \cdot b}{b \cdot b} b$ | Projeção de $a$ sobre $b$, a parte de $a$ ao longo de $b$ |
| $b^\perp = a - \text{proj}_b a$ | Componente de $a$ perpendicular a $b$, usado em Gram-Schmidt |
| $\text{rank}(A) \leq \min(m,n)$ | Posto (rank), o número de colunas independentes. Decide se $Ax = b$ tem solução |
| $\Delta W = BA$, $B$ é 4096×16, $A$ é 16×4096 | Atualização de posto baixo. LoRA substitui uma atualização 4096×4096 (16M de parâmetros) por dois fatores de posto 16 (131K de parâmetros) |
| Base ortonormal: $\lvert v_i\rvert = 1, v_i \cdot v_j = 0$ | Transformações estáveis e reversíveis como branqueamento e decomposição QR |
