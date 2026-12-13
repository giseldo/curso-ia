# Máquinas de Vetores de Suporte (Support Vector Machines)

> Encontre a rua mais larga entre duas classes. Essa é toda a ideia.

**Tipo:** Construção
**Linguagem:** Python
**Pré-requisitos:** Fase 1 (Lições 08 Otimização, 14 Normas e Distâncias, 18 Otimização Convexa)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar um SVM linear do zero usando perda hinge (hinge loss) e descida de gradiente na formulação primal
- Explicar o princípio da margem máxima e identificar vetores de suporte a partir de um modelo treinado
- Comparar kernels linear, polinomial e RBF e explicar como o truque do kernel (kernel trick) evita o mapeamento explícito em alta dimensão
- Avaliar o tradeoff controlado pelo parâmetro C entre largura da margem e erros de classificação

## O problema

Você tem duas classes de pontos de dados e precisa traçar uma linha (ou hiperplano) separando-as. Infinitas linhas poderiam funcionar. Qual delas você deve escolher?

Aquela com a maior margem. A margem é a distância entre a fronteira de decisão e os pontos de dados mais próximos de cada lado. Uma margem mais larga significa que o classificador é mais confiante e generaliza melhor para dados nunca vistos.

Essa intuição leva às Máquinas de Vetores de Suporte (SVMs), um dos algoritmos matematicamente mais elegantes em ML. Os SVMs foram o método de classificação dominante antes do deep learning e continuam sendo a melhor escolha para conjuntos de dados pequenos, dados em alta dimensão e problemas onde você precisa de um modelo bem fundamentado e com garantias teóricas.

Os SVMs se conectam diretamente à Fase 1: a otimização é convexa (Lição 18), a margem é medida com normas (Lição 14) e o truque do kernel explora produtos escalares para lidar com fronteiras não lineares sem nunca computar no espaço de alta dimensão.

## O conceito

### O classificador de margem máxima

Dados linearmente separáveis com rótulos $y_i \in \lbrace -1, +1 \rbrace$ e vetores de features $x_i$, queremos um hiperplano $w^T x + b = 0$ que separe as classes.

A distância de um ponto $x_i$ até o hiperplano é:

```math
\text{distance} = \frac{\lvert w^T x_i + b \rvert}{\lVert w \rVert}
```

Para um ponto classificado corretamente: $y_i (w^T x_i + b) > 0$. A margem é o dobro da distância do hiperplano até o ponto mais próximo de qualquer um dos lados.

```mermaid
graph LR
    subgraph Margin["Margem"]
        direction TB
        A["w^T x + b = +1"] ~~~ B["w^T x + b = 0"] ~~~ C["w^T x + b = -1"]
    end
    D["pontos da classe +"] --> A
    E["pontos da classe -"] --> C
    B --- F["Fronteira de decisão"]
```

O problema de otimização:

```math
\begin{aligned}
\text{maximize} \quad & \frac{2}{\lVert w \rVert} \quad \text{(the margin width)} \\
\text{subject to} \quad & y_i (w^T x_i + b) \ge 1 \quad \text{for all } i
\end{aligned}
```

Equivalentemente (minimizar $\lVert w \rVert^2$ é mais fácil de otimizar):

```math
\begin{aligned}
\text{minimize} \quad & \frac{1}{2} \lVert w \rVert^2 \\
\text{subject to} \quad & y_i (w^T x_i + b) \ge 1 \quad \text{for all } i
\end{aligned}
```

Este é um programa quadrático convexo. Ele tem uma solução global única. Os pontos de dados que ficam exatamente nas fronteiras da margem (onde $y_i (w^T x_i + b) = 1$) são os vetores de suporte. Eles são os únicos pontos que determinam a fronteira de decisão. Mova ou remova qualquer ponto que não seja vetor de suporte e a fronteira não muda.

### Vetores de suporte: os poucos críticos

```mermaid
graph TD
    subgraph Classification["Classificação"]
        SV1["Vetor de Suporte (classe +)<br>y(w'x+b) = 1"] --- DB["Fronteira de Decisão<br>w'x+b = 0"]
        DB --- SV2["Vetor de Suporte (classe -)<br>y(w'x+b) = 1"]
    end
    O1["Outros pontos +<br>(não afetam a fronteira)"] -.-> SV1
    O2["Outros pontos -<br>(não afetam a fronteira)"] -.-> SV2
```

A maioria dos pontos de treinamento é irrelevante. Apenas os vetores de suporte importam. É por isso que os SVMs são eficientes em memória na hora da previsão: você só precisa armazenar os vetores de suporte, não o conjunto de treinamento inteiro.

O número de vetores de suporte também fornece um limite para o erro de generalização. Menos vetores de suporte em relação ao tamanho do conjunto de dados significa melhor generalização.

### Margem suave (Soft margin): lidando com ruído com o parâmetro C

Dados reais raramente são perfeitamente separáveis. Alguns pontos podem estar do lado errado da fronteira ou dentro da margem. A formulação de margem suave permite violações introduzindo variáveis de folga (slack variables).

```math
\begin{aligned}
\text{minimize} \quad & \frac{1}{2} \lVert w \rVert^2 + C \sum_i \xi_i \\
\text{subject to} \quad & y_i (w^T x_i + b) \ge 1 - \xi_i \\
& \xi_i \ge 0 \quad \text{for all } i
\end{aligned}
```

A variável de folga $\xi_i$ mede o quanto o ponto $i$ viola a margem. $C$ controla o tradeoff:

| Valor de $C$ | Comportamento |
|--------------|---------------|
| $C$ grande | Penaliza violações fortemente. Margem estreita, menos erros de classificação. Sofre overfitting |
| $C$ pequeno | Permite mais violações. Margem larga, mais erros de classificação. Sofre underfitting |

$C$ é a força de regularização, invertida. $C$ grande = menos regularização. $C$ pequeno = mais regularização.

### Perda Hinge (Hinge loss): a função de perda do SVM

O SVM de margem suave pode ser reescrito como uma otimização sem restrições:

```math
\text{minimize} \quad \frac{1}{2} \lVert w \rVert^2 + C \sum_i \max(0, 1 - y_i (w^T x_i + b))
```

O termo $\max(0, 1 - y_i f(x_i))$ é a perda hinge. Ela é zero quando o ponto é classificado corretamente e está além da margem. Ela é linear quando o ponto está dentro da margem ou classificado incorretamente.

```
Hinge loss for a single point:

loss
  |
  | \
  |  \
  |   \
  |    \
  |     \_______________
  |
  +-----|-----|-------->  y * f(x)
       0     1

Zero loss when y*f(x) >= 1 (correctly classified, outside margin).
Linear penalty when y*f(x) < 1.
```

Compare com a perda logística (regressão logística):

```math
\begin{aligned}
\text{Hinge:} \quad & \max(0, 1 - y f(x)) && \text{Hard cutoff at margin} \\
\text{Logistic:} \quad & \log(1 + \exp(-y f(x))) && \text{Smooth, never exactly zero}
\end{aligned}
```

A perda hinge produz soluções esparsas (apenas os vetores de suporte têm contribuição diferente de zero). A perda logística usa todos os pontos de dados. Isso torna os SVMs mais eficientes em memória na hora da previsão.

### Treinando um SVM linear com descida de gradiente

Você pode treinar um SVM linear usando descida de gradiente na perda hinge mais regularização L2, sem resolver o QP com restrições:

```math
\begin{aligned}
& L(w, b) = \frac{\lambda}{2} \lVert w \rVert^2 + \frac{1}{n} \sum_i \max(0, 1 - y_i (w^T x_i + b)) \\[6pt]
& \text{Gradient with respect to } w\text{:} \\
& \quad \text{If } y_i (w^T x_i + b) \ge 1\text{:} \quad \frac{\partial L}{\partial w} = \lambda w \\
& \quad \text{If } y_i (w^T x_i + b) < 1\text{:} \quad \frac{\partial L}{\partial w} = \lambda w - y_i x_i \\[6pt]
& \text{Gradient with respect to } b\text{:} \\
& \quad \text{If } y_i (w^T x_i + b) \ge 1\text{:} \quad \frac{\partial L}{\partial b} = 0 \\
& \quad \text{If } y_i (w^T x_i + b) < 1\text{:} \quad \frac{\partial L}{\partial b} = -y_i
\end{aligned}
```

Isso é chamado de formulação primal. Ela roda em $O(n \cdot d)$ por época, onde $n$ é o número de amostras e $d$ é o número de features. Para dados grandes, esparsos e de alta dimensão (classificação de texto), isso é rápido.

### A formulação dual e o truque do kernel (kernel trick)

O dual lagrangiano do problema SVM (da Fase 1 Lição 18, condições KKT) é:

```math
\begin{aligned}
\text{maximize} \quad & \sum_i \alpha_i - \frac{1}{2} \sum_{i,j} \alpha_i \alpha_j y_i y_j (x_i \cdot x_j) \\
\text{subject to} \quad & 0 \le \alpha_i \le C \\
& \sum_i \alpha_i y_i = 0
\end{aligned}
```

O dual envolve apenas produtos escalares $x_i \cdot x_j$ entre pontos de dados. Esse é o insight principal. Substitua cada produto escalar por uma função kernel $K(x_i, x_j)$ e o SVM pode aprender fronteiras não lineares sem nunca calcular a transformação explicitamente.

```math
\begin{aligned}
\text{Linear kernel:} \quad & K(x, z) = x \cdot z \\
\text{Polynomial kernel:} \quad & K(x, z) = (x \cdot z + c)^d \\
\text{RBF (Gaussian):} \quad & K(x, z) = \exp(-\gamma \lVert x - z \rVert^2)
\end{aligned}
```

O kernel RBF mapeia os dados para um espaço de dimensão infinita. Pontos próximos no espaço de entrada têm valor de kernel próximo de 1. Pontos distantes têm valor de kernel próximo de 0. Ele pode aprender qualquer fronteira de decisão suave.

```mermaid
graph LR
    subgraph "Espaço de Entrada (não separável)"
        A["Pontos de dados em 2D<br>fronteira circular"]
    end
    subgraph "Espaço de Features (separável)"
        B["Pontos de dados em dim. maior<br>fronteira linear"]
    end
    A -->|"Truque do kernel<br>K(x,z) = phi(x).phi(z)"| B
```

O truque do kernel calcula o produto escalar no espaço de alta dimensão sem nunca ir até lá. Para o kernel polinomial de grau $d$ em $D$ dimensões, o espaço de features explícito tem $O(D^d)$ dimensões. Mas $K(x, z)$ é calculado em tempo $O(D)$.

### SVM para regressão (SVR)

A Regressão por Vetores de Suporte (SVR) ajusta um tubo de largura $\epsilon$ ao redor dos dados. Pontos dentro do tubo têm perda zero. Pontos fora do tubo são penalizados linearmente.

```math
\begin{aligned}
\text{minimize} \quad & \frac{1}{2} \lVert w \rVert^2 + C \sum_i (\xi_i + \xi_i^*) \\
\text{subject to} \quad & y_i - (w^T x_i + b) \le \epsilon + \xi_i \\
& (w^T x_i + b) - y_i \le \epsilon + \xi_i^* \\
& \xi_i, \xi_i^* \ge 0
\end{aligned}
```

O parâmetro $\epsilon$ controla a largura do tubo. Tubo mais largo = menos vetores de suporte = ajuste mais suave. Tubo mais estreito = mais vetores de suporte = ajuste mais justo.

### Por que os SVMs perderam para o deep learning (e quando ainda vencem)

Os SVMs dominaram o ML do final dos anos 1990 até o início dos anos 2010. O deep learning os superou por vários motivos:

| Fator | SVMs | Deep learning |
|-------|------|---------------|
| Engenharia de features | Requer | Aprende features |
| Escalabilidade | $O(n^2)$ a $O(n^3)$ para kernel | $O(n)$ por época com SGD |
| Imagem/texto/áudio | Precisa de features manuais | Aprende a partir de dados brutos |
| Conjuntos grandes (>100 mil) | Lento | Escala bem |
| Aceleração por GPU | Benefício limitado | Aceleração massiva |

Os SVMs ainda vencem nestas situações:
- Conjuntos de dados pequenos (centenas a poucos milhares de amostras)
- Dados esparsos de alta dimensão (texto com features TF-IDF)
- Quando você precisa de garantias matemáticas (limites de margem)
- Quando o tempo de treinamento precisa ser mínimo (SVM linear é muito rápido)
- Classificação binária com estrutura de margem clara
- Detecção de anomalias (one-class SVM)

```figure
svm-margin
```

## Construa na prática

### Passo 1: Perda hinge e gradiente

A base. Calcule a perda hinge para um lote e seu gradiente.

```python
def hinge_loss(X, y, w, b):
    n = len(X)
    total_loss = 0.0
    for i in range(n):
        margin = y[i] * (dot(w, X[i]) + b)
        total_loss += max(0.0, 1.0 - margin)
    return total_loss / n
```

### Passo 2: SVM linear via descida de gradiente

Treine minimizando a perda hinge regularizada. Nenhum solver de QP necessário.

```python
class LinearSVM:
    def __init__(self, lr=0.001, lambda_param=0.01, n_epochs=1000):
        self.lr = lr
        self.lambda_param = lambda_param
        self.n_epochs = n_epochs
        self.w = None
        self.b = 0.0

    def fit(self, X, y):
        n_features = len(X[0])
        self.w = [0.0] * n_features
        self.b = 0.0

        for epoch in range(self.n_epochs):
            for i in range(len(X)):
                margin = y[i] * (dot(self.w, X[i]) + self.b)
                if margin >= 1:
                    self.w = [wj - self.lr * self.lambda_param * wj
                              for wj in self.w]
                else:
                    self.w = [wj - self.lr * (self.lambda_param * wj - y[i] * X[i][j])
                              for j, wj in enumerate(self.w)]
                    self.b -= self.lr * (-y[i])

    def predict(self, X):
        return [1 if dot(self.w, x) + self.b >= 0 else -1 for x in X]
```

### Passo 3: Funções kernel

Implemente kernels linear, polinomial e RBF.

```python
def linear_kernel(x, z):
    return dot(x, z)

def polynomial_kernel(x, z, degree=3, c=1.0):
    return (dot(x, z) + c) ** degree

def rbf_kernel(x, z, gamma=0.5):
    diff = [xi - zi for xi, zi in zip(x, z)]
    return math.exp(-gamma * dot(diff, diff))
```

### Passo 4: Identificação da margem e dos vetores de suporte

Após o treinamento, identifique quais pontos são vetores de suporte e calcule a largura da margem.

```python
def find_support_vectors(X, y, w, b, tol=1e-3):
    support_vectors = []
    for i in range(len(X)):
        margin = y[i] * (dot(w, X[i]) + b)
        if abs(margin - 1.0) < tol:
            support_vectors.append(i)
    return support_vectors
```

Veja `code/svm.py` para a implementação completa com todas as demonstrações.

## Use na prática

Com o scikit-learn:

```python
from sklearn.svm import SVC, LinearSVC, SVR
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline

clf = Pipeline([
    ("scaler", StandardScaler()),
    ("svm", SVC(kernel="rbf", C=1.0, gamma="scale")),
])
clf.fit(X_train, y_train)
print(f"Accuracy: {clf.score(X_test, y_test):.4f}")
print(f"Support vectors: {clf['svm'].n_support_}")
```

Importante: sempre escalone suas features antes de treinar um SVM. Os SVMs são sensíveis às magnitudes das features porque a margem depende de $\lVert w \rVert$, e features não escalonadas distorcem a geometria.

Para conjuntos de dados grandes, use `LinearSVC` (formulação primal, $O(n \cdot d)$ por época, linear em $n$) em vez de `SVC` (formulação dual, $O(n^2)$ a $O(n^3){}$):

```python
from sklearn.svm import LinearSVC

clf = Pipeline([
    ("scaler", StandardScaler()),
    ("svm", LinearSVC(C=1.0, max_iter=10000)),
])
```

## Exercícios

1. Gere um conjunto de dados 2D linearmente separável. Treine seu `LinearSVM` e identifique os vetores de suporte. Verifique que os vetores de suporte são os pontos mais próximos da fronteira de decisão.

2. Varie $C$ de 0,001 a 1000 em um conjunto de dados ruidoso. Plote a fronteira de decisão para cada valor de $C$. Observe a transição de margem larga (underfitting) para margem estreita (overfitting).

3. Crie um conjunto de dados onde as fronteiras das classes sejam circulares (não lineares). Mostre que um SVM linear falha. Calcule a matriz do kernel RBF e mostre que as classes se tornam separáveis no espaço de features induzido pelo kernel.

4. Compare a perda hinge vs perda logística no mesmo conjunto de dados. Treine um SVM linear e uma regressão logística. Conte quantos pontos de treinamento contribuem para a fronteira de decisão de cada modelo (vetores de suporte vs todos os pontos).

5. Implemente SVR (perda insensível a epsilon). Ajuste-o a $y = \sin(x) + \text{noise}$. Plote o tubo epsilon ao redor das previsões e destaque os vetores de suporte (pontos fora do tubo).

## Termos-chave

| Termo | O que realmente significa |
|-------|---------------------------|
| Vetores de suporte | Os pontos de treinamento mais próximos da fronteira de decisão. Os únicos pontos que determinam o hiperplano |
| Margem | A distância entre a fronteira de decisão e os vetores de suporte mais próximos. Os SVMs maximizam isso |
| Perda hinge (Hinge loss) | $\max(0, 1 - y f(x))$. Zero quando classificado corretamente e fora da margem. Penalidade linear caso contrário |
| Parâmetro C | Tradeoff entre largura da margem e erros de classificação. $C$ grande = margem estreita, $C$ pequeno = margem larga |
| Margem suave (Soft margin) | Formulação do SVM que permite violações da margem via variáveis de folga. Lida com dados não separáveis |
| Truque do kernel (Kernel trick) | Calcular produtos escalares em um espaço de features de alta dimensão sem mapear explicitamente para esse espaço |
| Kernel linear | $K(x, z) = x \cdot z$. Equivalente ao produto escalar padrão. Para dados linearmente separáveis |
| Kernel RBF | $K(x, z) = \exp(-\gamma \Vert x-z \Vert^2)$. Mapeia para infinitas dimensões. Aprende qualquer fronteira suave |
| Kernel polinomial | $K(x, z) = (x \cdot z + c)^d$. Mapeia para um espaço de features de combinações polinomiais |
| Formulação dual | Reformulação do problema SVM que depende apenas de produtos escalares entre pontos de dados. Habilita os kernels |
| SVR | Support Vector Regression. Ajusta um tubo epsilon ao redor dos dados. Pontos dentro do tubo têm perda zero |
| Variáveis de folga (Slack variables) | $\xi_i$: mede o quanto um ponto viola a margem. Zero para pontos classificados corretamente fora da margem |
| Margem máxima | O princípio de escolher o hiperplano que maximiza a distância até os pontos mais próximos de cada classe |

## Leitura complementar

- [Vapnik: The Nature of Statistical Learning Theory (1995)](https://link.springer.com/book/10.1007/978-1-4757-3264-1) - o texto fundamental sobre SVMs e aprendizado estatístico
- [Cortes & Vapnik: Support-vector networks (1995)](https://link.springer.com/article/10.1007/BF00994018) - o artigo original do SVM
- [Platt: Sequential Minimal Optimization (1998)](https://www.microsoft.com/en-us/research/publication/sequential-minimal-optimization-a-fast-algorithm-for-training-support-vector-machines/) - o algoritmo SMO que tornou o treinamento de SVM prático
- [Documentação SVM do scikit-learn](https://scikit-learn.org/stable/modules/svm.html) - guia prático com detalhes de implementação
- [LIBSVM: A Library for Support Vector Machines](https://www.csie.ntu.edu.tw/~cjlin/libsvm/) - a biblioteca C++ por trás da maioria das implementações de SVM
