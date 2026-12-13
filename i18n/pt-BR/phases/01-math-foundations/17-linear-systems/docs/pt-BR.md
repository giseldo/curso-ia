# Sistemas Lineares

> Resolver $Ax = b$ é o problema mais antigo da matemática que ainda executa sua rede neural.

**Tipo:** Construção (Build)
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1, Lições 01 (Intuição de Álgebra Linear), 02 (Vetores e Matrizes), 03 (Transformações Matriciais)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Resolver $Ax = b$ usando eliminação gaussiana com pivoteamento parcial e substituição retroativa
- Fatorar matrizes com decomposições LU, QR e Cholesky e explicar quando cada uma é apropriada
- Derivar as equações normais para mínimos quadrados e conectá-las à regressão linear e ridge regression
- Diagnosticar sistemas mal condicionados usando o número de condição e aplicar regularização para estabilizá-los

## O problema

Toda vez que você treina uma regressão linear, você resolve um sistema linear. Toda vez que calcula um ajuste por mínimos quadrados, você resolve um sistema linear. Toda vez que uma camada de rede neural calcula `y = Wx + b`, ela está avaliando um lado de um sistema linear. Quando você adiciona regularização, você modifica o sistema. Quando usa processos gaussianos, você fatora uma matriz. Quando inverte uma matriz de covariância para a distância de Mahalanobis, você resolve um sistema linear.

A equação $Ax = b$ aparece em toda parte. $A$ é uma matriz de coeficientes conhecidos. $b$ é um vetor de saídas conhecidas. $x$ é o vetor de incógnitas que você deseja encontrar. Na regressão linear, $A$ é sua matriz de dados, $b$ é seu vetor alvo e $x$ é o vetor de pesos. Todo o modelo se reduz a: encontrar $x$ tal que $Ax$ fique o mais próximo possível de $b$.

Esta lição constrói do zero todos os principais métodos para resolver essa equação. Você entenderá por que alguns métodos são rápidos e outros são estáveis, por que alguns funcionam apenas para sistemas quadrados e outros lidam com sistemas sobredeterminados, e por que o número de condição da sua matriz determina se sua resposta significa alguma coisa.

## O conceito

### O que Ax = b significa geometricamente

Um sistema de equações lineares tem uma interpretação geométrica. Cada equação define um hiperplano. A solução é o ponto (ou conjunto de pontos) onde todos os hiperplanos se interceptam.

```
2x + y = 5          Duas retas em 2D.
x - y  = 1          Elas se interceptam em x=2, y=1.
```

```mermaid
graph LR
    A["2x + y = 5"] --- S["Solução: (2, 1)"]
    B["x - y = 1"] --- S
```

Três coisas podem acontecer:

```mermaid
graph TD
    subgraph "Uma solução"
        A1["Retas se interceptam em um único ponto"]
    end
    subgraph "Nenhuma solução"
        A2["Retas são paralelas — sem interseção"]
    end
    subgraph "Infinitas soluções"
        A3["Retas são idênticas — todo ponto é uma solução"]
    end
```

Na forma matricial, "uma solução" significa que $A$ é invertível. "Nenhuma solução" significa que o sistema é inconsistente. "Infinitas soluções" significa que $A$ tem um espaço nulo (null space). A maioria dos problemas de ML cai na categoria "sem solução exata", porque você tem mais equações (pontos de dados) do que incógnitas (parâmetros). É aí que entram os mínimos quadrados.

### Visão por colunas vs visão por linhas

Há duas maneiras de ler $Ax = b$.

**Visão por linhas.** Cada linha de $A$ define uma equação. Cada equação é um hiperplano. A solução é onde todos eles se interceptam.

**Visão por colunas.** Cada coluna de $A$ é um vetor. A pergunta torna-se: qual combinação linear das colunas de $A$ produz $b$?

```
A = | 2  1 |    b = | 5 |
    | 1 -1 |        | 1 |

Visão por linhas: resolva 2x + y = 5 e x - y = 1 simultaneamente.

Visão por colunas: encontre x1, x2 tais que:
  x1 * [2, 1] + x2 * [1, -1] = [5, 1]
  2 * [2, 1] + 1 * [1, -1] = [4+1, 2-1] = [5, 1]   confere.
```

A visão por colunas é mais fundamental. Se $b$ está no espaço coluna de $A$, o sistema tem uma solução. Se $b$ não está, você encontra o ponto mais próximo no espaço coluna. Esse ponto mais próximo é a solução de mínimos quadrados.

### Eliminação gaussiana

A eliminação gaussiana transforma $Ax = b$ em um sistema triangular superior $Ux = c$ que você resolve por substituição retroativa. É o método mais direto.

O algoritmo:

```
1. Para cada coluna k (a coluna pivô):
   a. Encontre a maior entrada na coluna k na linha k ou abaixo dela (pivoteamento parcial).
   b. Troque essa linha com a linha k.
   c. Para cada linha i abaixo de k:
      - Calcule o multiplicador m = A[i][k] / A[k][k]
      - Subtraia m vezes a linha k da linha i.
2. Substituição retroativa: resolva da última equação para cima.
```

Exemplo:

```
Original:
| 2  1  1 | 8 |       L2 = L2 - (2)L1     | 2  1   1 |  8 |
| 4  3  3 |20 |  -->  L3 = L3 - (1)L1 --> | 0  1   1 |  4 |
| 2  3  1 |12 |                            | 0  2   0 |  4 |

                       L3 = L3 - (2)L2     | 2  1   1 |  8 |
                                       --> | 0  1   1 |  4 |
                                           | 0  0  -2 | -4 |

Substituição retroativa:
  -2 * x3 = -4    -->  x3 = 2
  x2 + 2  = 4     -->  x2 = 2
  2*x1 + 2 + 2 = 8 --> x1 = 2
```

A eliminação gaussiana custa $O(n^3)$ operações. Para um sistema $1000 \times 1000$, isso dá cerca de um bilhão de operações de ponto flutuante. Rápido, mas você pode fazer melhor se precisar resolver múltiplos sistemas com a mesma matriz $A$.

### Pivoteamento parcial: por que importa

Sem pivoteamento, a eliminação gaussiana pode falhar ou produzir lixo. Se um elemento pivô for zero, você divide por zero. Se for pequeno, amplifica erros de arredondamento.

```
Pivô ruim:                       Com pivoteamento parcial:
| 0.001  1 | 1.001 |            Troque as linhas primeiro:
| 1      1 | 2     |            | 1      1 | 2     |
                                 | 0.001  1 | 1.001 |
m = 1/0.001 = 1000              m = 0.001/1 = 0.001
L2 = L2 - 1000*L1               L2 = L2 - 0.001*L1
| 0.001  1     | 1.001   |      | 1      1     | 2     |
| 0     -999   | -999.0  |      | 0      0.999 | 0.999 |

x2 = 1.000 (correto)            x2 = 1.000 (correto)
x1 = (1.001 - 1)/0.001          x1 = (2 - 1)/1 = 1.000 (correto)
   = 0.001/0.001 = 1.000        Estável porque o multiplicador é pequeno.
```

Em aritmética de ponto flutuante com precisão limitada, a versão sem pivoteamento pode perder dígitos significativos. O pivoteamento parcial sempre seleciona o maior pivô disponível para minimizar a amplificação de erros.

### Decomposição LU

A decomposição LU fatora $A$ em uma matriz triangular inferior $L$ e uma matriz triangular superior $U$: $A = LU$. A matriz $L$ armazena os multiplicadores da eliminação gaussiana. A matriz $U$ é o resultado da eliminação.

```
A = L @ U

| 2  1  1 |   | 1  0  0 |   | 2  1   1 |
| 4  3  3 | = | 2  1  0 | @ | 0  1   1 |
| 2  3  1 |   | 1  2  1 |   | 0  0  -2 |
```

Por que fatorar em vez de apenas eliminar? Porque, uma vez que você tem $L$ e $U$, resolver $Ax = b$ para qualquer novo $b$ custa apenas $O(n^2)$:

```math
\begin{aligned}
Ax &= b \\
LUx &= b \\
&\text{Seja } y = Ux\text{:} \\
Ly &= b \quad \text{(substituição direta, } O(n^2)\text{)} \\
Ux &= y \quad \text{(substituição retroativa, } O(n^2)\text{)}
\end{aligned}
```

O custo $O(n^3)$ é pago uma única vez durante a fatoração. Toda resolução subsequente é $O(n^2)$. Se você precisar resolver 1000 sistemas com a mesma $A$, mas vetores $b$ diferentes, a LU economiza um fator de 1000/3 no trabalho total.

Com pivoteamento parcial, você obtém $PA = LU$, onde $P$ é uma matriz de permutação que registra as trocas de linhas.

### Decomposição QR

A decomposição QR fatora $A$ em uma matriz ortogonal $Q$ e uma matriz triangular superior $R$: $A = QR$.

Uma matriz ortogonal tem a propriedade $Q^T Q = I$. Suas colunas são vetores ortonormais. Multiplicar por $Q$ preserva comprimentos e ângulos.

```
A = Q @ R

Q tem colunas ortonormais: Q^T Q = I
R é triangular superior

Para resolver Ax = b:
  QRx = b
  Rx = Q^T b    (basta multiplicar por Q^T, sem inversão necessária)
  Substitua retroativamente para obter x.
```

A QR é numericamente mais estável que a LU para resolver problemas de mínimos quadrados. O processo de Gram-Schmidt constrói $Q$ coluna por coluna:

```
Dadas as colunas a1, a2, ... de A:

q1 = a1 / ||a1||

q2 = a2 - (a2 . q1) * q1        (subtrai a projeção sobre q1)
q2 = q2 / ||q2||                (normaliza)

q3 = a3 - (a3 . q1) * q1 - (a3 . q2) * q2
q3 = q3 / ||q3||

R[i][j] = qi . aj    para i <= j
```

Cada passo remove o componente ao longo de todos os vetores $q$ anteriores, deixando apenas a nova direção ortogonal.

### Decomposição de Cholesky

Quando $A$ é simétrica ($A = A^T$) e definida positiva (todos os autovalores positivos), você pode fatorá-la como $A = L L^T$, onde $L$ é triangular inferior. Essa é a decomposição de Cholesky.

```
A = L @ L^T

| 4  2 |   | 2  0 |   | 2  1 |
| 2  5 | = | 1  2 | @ | 0  2 |

L[i][i] = sqrt(A[i][i] - sum(L[i][k]^2 para k < i))
L[i][j] = (A[i][j] - sum(L[i][k]*L[j][k] para k < j)) / L[j][j]    para i > j
```

Cholesky é duas vezes mais rápida que LU e requer metade do armazenamento. Ela só funciona para matrizes simétricas definidas positivas, mas essas aparecem constantemente:

- Matrizes de covariância são simétricas semidefinidas positivas (definidas positivas com regularização).
- A matriz de kernel em processos gaussianos é simétrica definida positiva.
- A Hessiana de uma função convexa em um mínimo é simétrica definida positiva.
- $A^T A$ é sempre simétrica semidefinida positiva.

Em processos gaussianos, você fatora a matriz de kernel $K$ com Cholesky e então resolve $K \alpha = y$ para obter a média preditiva. O fator de Cholesky também fornece o log-determinante para a verossimilhança marginal: $\log \det(K) = 2 \sum \log(\mathop{\mathrm{diag}}(L))$.

### Mínimos quadrados: quando Ax = b não tem solução exata

Se $A$ é $m \times n$ com $m > n$ (mais equações que incógnitas), o sistema é sobredeterminado. Não existe solução exata. Em vez disso, você minimiza o erro quadrático:

```
minimizar ||Ax - b||^2

Esta é a soma dos resíduos ao quadrado:
  sum((A[i,:] @ x - b[i])^2 para i em range(m))
```

O minimizador satisfaz as equações normais:

```math
A^T A x = A^T b
```

Derivação: expanda $\lVert Ax - b \rVert^2 = (Ax - b)^T (Ax - b) = x^T A^T A x - 2 x^T A^T b + b^T b$. Tome o gradiente em relação a $x$ e iguale a zero: $2 A^T A x - 2 A^T b = 0$.

```
Sistema original (sobredeterminado, 4 equações, 2 incógnitas):
| 1  1 |         | 3 |
| 1  2 | x     = | 5 |       Nenhum x exato satisfaz todas as 4 equações.
| 1  3 |         | 6 |
| 1  4 |         | 8 |

Equações normais:
A^T A = | 4  10 |    A^T b = | 22 |
        | 10 30 |            | 63 |

Resolva: x = [1.5, 1.7]

Isso é regressão linear. x[0] é o intercepto, x[1] é a inclinação.
```

### Equações normais = regressão linear

A conexão é exata. Na regressão linear, sua matriz de dados $X$ tem uma linha por amostra e uma coluna por feature. Seu vetor alvo $y$ tem uma entrada por amostra. O vetor de pesos $w$ satisfaz:

```math
\begin{aligned}
X^T X w &= X^T y \\
w &= (X^T X)^{-1} X^T y
\end{aligned}
```

Esta é a solução fechada da regressão linear. Toda chamada a `sklearn.linear_model.LinearRegression.fit()` calcula isso (ou um equivalente via QR ou SVD).

Adicione um termo de regularização $\lambda I$ à matriz e você obtém a regressão ridge:

```math
\begin{aligned}
(X^T X + \lambda I) w &= X^T y \\
w &= (X^T X + \lambda I)^{-1} X^T y
\end{aligned}
```

A regularização torna a matriz melhor condicionada (mais fácil de inverter com precisão) e evita overfitting ao encolher os pesos em direção a zero. A matriz $X^T X + \lambda I$ é sempre simétrica definida positiva quando $\lambda > 0$, então você pode usar Cholesky para resolvê-la.

### Pseudoinversa (Moore-Penrose)

A pseudoinversa $A^+$ generaliza a inversão matricial para matrizes não quadradas e singulares. Para qualquer matriz $A$:

```math
\begin{aligned}
x &= A^+ b \\[4pt]
\text{onde } A^+ &= V \Sigma^+ U^T \quad \text{(calculada via SVD)}
\end{aligned}
```

$\Sigma^+$ é formada tomando o recíproco de cada valor singular não nulo e transpondo o resultado. Se $A = U \Sigma V^T$, então $A^+ = V \Sigma^+ U^T$.

```
A = U Sigma V^T        (SVD)

Sigma = | 5  0 |       Sigma+ = | 1/5  0  0 |
        | 0  2 |                | 0  1/2  0 |
        | 0  0 |

A+ = V Sigma+ U^T
```

A pseudoinversa fornece a solução de mínimos quadrados de norma mínima. Se o sistema tem:
- Uma solução: $A^+ b$ a fornece.
- Nenhuma solução: $A^+ b$ fornece a solução de mínimos quadrados.
- Infinitas soluções: $A^+ b$ fornece aquela com o menor $\lVert x \rVert$.

Tanto `np.linalg.lstsq` quanto `np.linalg.pinv` do NumPy usam a SVD internamente.

### Número de condição

O número de condição mede quão sensível a solução é a pequenas alterações na entrada. Para uma matriz $A$, o número de condição é:

```math
\kappa(A) = \lVert A \rVert \cdot \lVert A^{-1} \rVert = \frac{\sigma_{\max}}{\sigma_{\min}}
```

onde $\sigma_{\max}$ e $\sigma_{\min}$ são o maior e o menor valores singulares.

```
Bem condicionada (kappa ~ 1):        Mal condicionada (kappa ~ 10^15):
Pequena mudança em b -->             Pequena mudança em b -->
pequena mudança em x                 mudança enorme em x

| 2  0 |   kappa = 2/1 = 2          | 1   1          |   kappa ~ 10^15
| 0  1 |   seguro de resolver       | 1   1+10^(-15) |   solução é lixo
```

Regras práticas:
- $\kappa < 100$: seguro, a solução é exata.
- $\kappa \approx 10^k$: você perde cerca de $k$ dígitos de precisão na aritmética de ponto flutuante.
- $\kappa \approx 10^{16}$ (para float64): a solução não tem sentido. A matriz é efetivamente singular.

Em ML, o mau condicionamento acontece quando as features são quase colineares. A regularização (adicionar $\lambda I$) melhora o número de condição de $\sigma_{\max} / \sigma_{\min}$ para $(\sigma_{\max} + \lambda) / (\sigma_{\min} + \lambda)$.

### Métodos iterativos: gradiente conjugado

Para sistemas esparsos muito grandes (milhões de incógnitas), métodos diretos como LU ou Cholesky são caros demais. Métodos iterativos aproximam a solução melhorando um palpite ao longo de muitas iterações.

O gradiente conjugado (CG) resolve $Ax = b$ quando $A$ é simétrica definida positiva. Ele encontra a solução exata em no máximo $n$ iterações (em aritmética exata), mas tipicamente converge muito mais rápido se os autovalores de $A$ estiverem agrupados.

```
Esboço do algoritmo:
  x0 = palpite inicial (frequentemente zero)
  r0 = b - A x0           (resíduo)
  p0 = r0                 (direção de busca)

  Para k = 0, 1, 2, ...:
    alpha = (rk . rk) / (pk . A pk)
    x_{k+1} = xk + alpha * pk
    r_{k+1} = rk - alpha * A pk
    beta = (r_{k+1} . r_{k+1}) / (rk . rk)
    p_{k+1} = r_{k+1} + beta * pk
    se ||r_{k+1}|| < tolerância: pare
```

O CG é usado em:
- Otimização em larga escala (método Newton-CG)
- Resolução de discretizações de EDPs
- Métodos de kernel onde a matriz de kernel é grande demais para fatorar
- Pré-condicionamento para outros resolvedores iterativos

A taxa de convergência depende do número de condição. Sistemas melhor condicionados convergem mais rápido, o que é mais um motivo pelo qual a regularização ajuda.

### O quadro completo: qual método usar e quando

| Método | Requisitos | Custo | Caso de uso |
|---|---|---|---|
| Eliminação gaussiana | $A$ quadrada, não singular | $O(n^3)$ | Resolução única de um sistema quadrado |
| Decomposição LU | $A$ quadrada, não singular | $O(n^3)$ fator + $O(n^2)$ resolução | Múltiplas resoluções com a mesma $A$ |
| Decomposição QR | Qualquer $A$ ($m \ge n$) | $O(mn^2)$ | Mínimos quadrados, numericamente estável |
| Cholesky | $A$ simétrica definida positiva | $O(n^3/3)$ | Matrizes de covariância, processos gaussianos, ridge regression |
| Equações normais | Sobredeterminado ($m > n$) | $O(mn^2 + n^3)$ | Regressão linear ($n$ pequeno) |
| SVD / pseudoinversa | Qualquer $A$ | $O(mn^2)$ | Sistemas com deficiência de posto, soluções de norma mínima |
| Gradiente conjugado | $A$ simétrica definida positiva, esparsa | $O(n \cdot k \cdot \text{nnz})$ | Grandes sistemas esparsos, $k$ = iterações |

### Conexão com ML

Todo método desta lição aparece em ML de produção:

**Regressão linear.** A solução fechada resolve as equações normais $X^T X w = X^T y$. Isso é feito via Cholesky (se $n$ for pequeno), QR (se estabilidade numérica importar) ou SVD (se a matriz puder ter deficiência de posto).

**Ridge regression.** Adiciona $\lambda I$ a $X^T X$. O sistema regularizado $(X^T X + \lambda I) w = X^T y$ é sempre solucionável via Cholesky porque $X^T X + \lambda I$ é simétrica definida positiva para $\lambda > 0$.

**Processos gaussianos.** A média preditiva requer resolver $K \alpha = y$, onde $K$ é a matriz de kernel. A fatoração de Cholesky de $K$ é a abordagem padrão. A log-verossimilhança marginal usa $\log \det(K) = 2 \sum \log(\mathop{\mathrm{diag}}(L))$.

**Inicialização de redes neurais.** A inicialização ortogonal usa decomposição QR para criar matrizes de pesos cujas colunas são ortonormais. Isso evita o colapso de sinal em redes profundas.

**Pré-condicionamento.** Otimizadores em larga escala usam Cholesky incompleta ou LU incompleta como pré-condicionadores para resolvedores de gradiente conjugado.

**Engenharia de features.** O número de condição de $X^T X$ informa se suas features são colineares. Se $\kappa$ for grande, remova features ou adicione regularização.

```figure
linear-system-conditioning
```

## Construa na prática

### Passo 1: Eliminação gaussiana com pivoteamento parcial

```python
import numpy as np

def gaussian_elimination(A, b):
    n = len(b)
    Ab = np.hstack([A.astype(float), b.reshape(-1, 1).astype(float)])

    for k in range(n):
        max_row = k + np.argmax(np.abs(Ab[k:, k]))
        Ab[[k, max_row]] = Ab[[max_row, k]]

        if abs(Ab[k, k]) < 1e-12:
            raise ValueError(f"Matrix is singular or nearly singular at pivot {k}")

        for i in range(k + 1, n):
            m = Ab[i, k] / Ab[k, k]
            Ab[i, k:] -= m * Ab[k, k:]

    x = np.zeros(n)
    for i in range(n - 1, -1, -1):
        x[i] = (Ab[i, -1] - Ab[i, i+1:n] @ x[i+1:n]) / Ab[i, i]

    return x
```

### Passo 2: Decomposição LU

```python
def lu_decompose(A):
    n = A.shape[0]
    L = np.eye(n)
    U = A.astype(float).copy()
    P = np.eye(n)

    for k in range(n):
        max_row = k + np.argmax(np.abs(U[k:, k]))
        if max_row != k:
            U[[k, max_row]] = U[[max_row, k]]
            P[[k, max_row]] = P[[max_row, k]]
            if k > 0:
                L[[k, max_row], :k] = L[[max_row, k], :k]

        for i in range(k + 1, n):
            L[i, k] = U[i, k] / U[k, k]
            U[i, k:] -= L[i, k] * U[k, k:]

    return P, L, U

def lu_solve(P, L, U, b):
    n = len(b)
    Pb = P @ b.astype(float)

    y = np.zeros(n)
    for i in range(n):
        y[i] = Pb[i] - L[i, :i] @ y[:i]

    x = np.zeros(n)
    for i in range(n - 1, -1, -1):
        x[i] = (y[i] - U[i, i+1:] @ x[i+1:]) / U[i, i]

    return x
```

### Passo 3: Decomposição de Cholesky

```python
def cholesky(A):
    n = A.shape[0]
    L = np.zeros_like(A, dtype=float)

    for i in range(n):
        for j in range(i + 1):
            s = A[i, j] - L[i, :j] @ L[j, :j]
            if i == j:
                if s <= 0:
                    raise ValueError("Matrix is not positive definite")
                L[i, j] = np.sqrt(s)
            else:
                L[i, j] = s / L[j, j]

    return L
```

### Passo 4: Mínimos quadrados via equações normais

```python
def least_squares_normal(A, b):
    AtA = A.T @ A
    Atb = A.T @ b
    return gaussian_elimination(AtA, Atb)

def ridge_regression(A, b, lam):
    n = A.shape[1]
    AtA = A.T @ A + lam * np.eye(n)
    Atb = A.T @ b
    L = cholesky(AtA)
    y = np.zeros(n)
    for i in range(n):
        y[i] = (Atb[i] - L[i, :i] @ y[:i]) / L[i, i]
    x = np.zeros(n)
    for i in range(n - 1, -1, -1):
        x[i] = (y[i] - L.T[i, i+1:] @ x[i+1:]) / L.T[i, i]
    return x
```

### Passo 5: Número de condição

```python
def condition_number(A):
    U, S, Vt = np.linalg.svd(A)
    return S[0] / S[-1]
```

## Use na prática

Juntando as peças para regressão linear e ridge regression em dados reais:

```python
np.random.seed(42)
X_raw = np.random.randn(100, 3)
w_true = np.array([2.0, -1.0, 0.5])
y = X_raw @ w_true + np.random.randn(100) * 0.1

X = np.column_stack([np.ones(100), X_raw])

w_ols = least_squares_normal(X, y)
print(f"OLS weights (ours):    {w_ols}")

w_np = np.linalg.lstsq(X, y, rcond=None)[0]
print(f"OLS weights (numpy):   {w_np}")
print(f"Max difference: {np.max(np.abs(w_ols - w_np)):.2e}")

w_ridge = ridge_regression(X, y, lam=1.0)
print(f"Ridge weights (ours):  {w_ridge}")

from sklearn.linear_model import Ridge
ridge_sk = Ridge(alpha=1.0, fit_intercept=False)
ridge_sk.fit(X, y)
print(f"Ridge weights (sklearn): {ridge_sk.coef_}")
```

## Entregue

Esta lição produz:
- `code/linear_systems.py` contendo implementações do zero de eliminação gaussiana, decomposição LU, decomposição de Cholesky, mínimos quadrados e ridge regression
- `code/linear_systems.ts`, uma versão em TypeScript do mesmo arquivo. Ela compara com pequenos resolvedores de referência feitos do zero, pois o TypeScript não possui NumPy.
- Uma demonstração funcional de que as equações normais e o `LinearRegression` do sklearn produzem os mesmos pesos

## Exercícios

1. Resolva o sistema `[[1,2,3],[4,5,6],[7,8,10]] x = [6, 15, 27]` usando sua eliminação gaussiana, seu resolvedor LU e `np.linalg.solve`. Verifique que todos os três dão a mesma resposta dentro da tolerância de ponto flutuante.

2. Gere uma matriz aleatória 50x5 `X` e o alvo `y = X @ w_true + noise`. Resolva para `w` usando equações normais, QR (via `np.linalg.qr`), SVD (via `np.linalg.svd`) e `np.linalg.lstsq`. Compare todas as quatro soluções. Meça o número de condição de $X^T X$ e explique como ele afeta em qual método você confia.

3. Crie uma matriz quase singular tornando duas colunas quase idênticas (por exemplo, coluna 2 = coluna 1 + 1e-10 * ruído). Calcule seu número de condição. Resolva $Ax = b$ com e sem regularização (adicione $0.01 I$). Compare as soluções e os resíduos. Explique por que a regularização ajuda.

4. Implemente o algoritmo do gradiente conjugado para uma matriz aleatória 100x100 simétrica definida positiva. Conte quantas iterações ele leva para convergir até a tolerância 1e-8. Compare com o máximo teórico de $n$ iterações.

5. Cronometre seu resolvedor Cholesky vs seu resolvedor LU vs `np.linalg.solve` em matrizes simétricas definidas positivas de tamanho 10, 50, 200, 500. Plote os resultados. Verifique que Cholesky é aproximadamente 2x mais rápido que LU.

### Dicas

**Exercício 1.** Chame `gaussian_elimination(A, b)`, depois `lu_decompose(A)` seguido de `lu_solve(P, L, U, b)`, e depois `np.linalg.solve(A, b)`. Verifique cada resposta com `np.allclose(A @ x, b)` e compare as três respostas com `np.allclose`.

**Exercício 2.** Use `least_squares_normal` para as equações normais e as três funções do NumPy para os outros métodos. Todas as quatro respostas devem ficar próximas de `w_true`. Compare `condition_number(X.T @ X)` com `condition_number(X)`: o primeiro é o quadrado do segundo, portanto as equações normais perdem mais precisão.

**Exercício 3.** Espere um número de condição acima de $10^{9}$. Resolva com `np.linalg.solve` e com `ridge_regression(A, b, 0.01)` e compare `np.linalg.norm(x)` e a norma do resíduo para cada um. Ambos os resíduos podem ser pequenos, mas a solução sem regularização geralmente tem entradas muito grandes.

**Exercício 4.** Construa uma matriz simétrica definida positiva com `B @ B.T + n * np.eye(n)` para que todo autovalor seja positivo. Adicione um contador ao loop na sua cópia de `conjugate_gradient`, verifique se a norma do resíduo final está abaixo de 1e-8 e se a contagem é no máximo 100.

**Exercício 5.** Use as mesmas matrizes `B @ B.T + n * np.eye(n)` para todos os três resolvedores e cronometre cada resolução com `time.perf_counter`, pegando o melhor tempo de várias execuções. Cholesky precisa de cerca de metade da aritmética da LU, então a razão fica mais clara nos tamanhos maiores.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Sistema linear | "Resolver para x" | Um conjunto de equações lineares $Ax = b$. Encontrar $x$ significa encontrar a entrada que produz a saída $b$ sob a transformação $A$. |
| Eliminação gaussiana | "Escalonar linhas" | Zerar sistematicamente as entradas abaixo da diagonal usando operações de linha, produzindo um sistema triangular superior resolvível por substituição retroativa. $O(n^3)$. |
| Pivoteamento parcial | "Trocar linhas por estabilidade" | Antes de eliminar na coluna $k$, trocar a linha com o maior valor absoluto nessa coluna para a posição do pivô. Evita divisão por números pequenos. |
| Decomposição LU | "Fatorar em triângulos" | Escrever $A = LU$ onde $L$ é triangular inferior (armazena multiplicadores) e $U$ é triangular superior (a matriz eliminada). Amortiza o custo $O(n^3)$ em múltiplas resoluções. |
| Decomposição QR | "Fatoração ortogonal" | Escrever $A = QR$ onde $Q$ tem colunas ortonormais e $R$ é triangular superior. Mais estável que LU para mínimos quadrados. |
| Decomposição de Cholesky | "Raiz quadrada de uma matriz" | Para $A$ simétrica definida positiva, escrever $A = LL^T$. Metade do custo de LU. Usada para matrizes de covariância, matrizes de kernel e ridge regression. |
| Mínimos quadrados | "Melhor ajuste quando o exato é impossível" | Minimizar a soma dos resíduos quadráticos $\lVert Ax - b \rVert^2$ quando o sistema é sobredeterminado (mais equações que incógnitas). |
| Equações normais | "O atalho do cálculo" | $A^T A x = A^T b$. Igualar a zero o gradiente de $\lVert Ax - b \rVert^2$. Esta É a solução fechada da regressão linear. |
| Pseudoinversa | "Inversão para matrizes não quadradas" | $A^+ = V \Sigma^+ U^T$ via SVD. Dá a solução de mínimos quadrados de norma mínima para qualquer matriz, quadrada ou retangular, singular ou não. |
| Número de condição | "Quão confiável é esta resposta" | $\kappa = \sigma_{\max} / \sigma_{\min}$. Mede a sensibilidade a perturbações na entrada. Perde-se cerca de $\log_{10}(\kappa)$ dígitos de precisão. |
| Ridge regression | "Mínimos quadrados regularizados" | Resolver $(X^T X + \lambda I) w = X^T y$. Adicionar $\lambda I$ melhora o condicionamento e encolhe os pesos em direção a zero. Evita overfitting. |
| Gradiente conjugado | "Ax=b iterativo para matrizes grandes" | Um resolvedor iterativo para sistemas simétricos definidos positivos. Converge em no máximo $n$ passos. Prático para grandes sistemas esparsos onde fatorar é caro demais. |
| Sistema sobredeterminado | "Mais dados que parâmetros" | $m > n$ em um sistema $m \times n$. Não existe solução exata. Mínimos quadrados encontra a melhor aproximação. Esse é todo problema de regressão. |
| Substituição retroativa | "Resolver de baixo para cima" | Dado um sistema triangular superior, resolver a última equação primeiro e substituir para trás. $O(n^2)$. |
| Substituição direta | "Resolver de cima para baixo" | Dado um sistema triangular inferior, resolver a primeira equação primeiro e substituir para frente. $O(n^2)$. Usada no passo L das resoluções LU. |

## Leitura complementar

- [MIT 18.06: Linear Algebra](https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/) (Gilbert Strang) -- o curso definitivo sobre sistemas lineares e fatorações matriciais
- [Numerical Linear Algebra](https://people.maths.ox.ac.uk/trefethen/text.html) (Trefethen & Bau) -- a referência padrão para entender estabilidade numérica, condicionamento e por que algoritmos falham
- [Matrix Computations](https://www.press.jhu.edu/books/title/10678/matrix-computations) (Golub & Van Loan) -- a referência enciclopédica para todo algoritmo matricial
- [3Blue1Brown: Inverse Matrices](https://www.3blue1brown.com/lessons/inverse-matrices) -- intuição visual para o que resolver $Ax = b$ significa geometricamente
