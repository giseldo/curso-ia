# Redução de Dimensionalidade

> Dados de alta dimensão têm estrutura. Você a encontra olhando pelo ângulo certo.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1, Lições 01 (Intuição de Álgebra Linear), 02 (Vetores, Matrizes e Operações), 03 (Autovalores e Autovetores), 06 (Probabilidade e Distribuições)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar PCA do zero: centralizar dados, calcular a matriz de covariância, autodecompor e projetar
- Usar a razão de variância explicada e o método do cotovelo para escolher o número de componentes principais
- Comparar PCA, t-SNE e UMAP para visualizar dígitos do MNIST em 2D e explicar suas compensações (tradeoffs)
- Aplicar kernel PCA com um kernel RBF para separar estruturas de dados não lineares que o PCA padrão não consegue tratar

## O problema

Você tem um conjunto de dados com 784 atributos por amostra. Talvez sejam valores de pixels de dígitos manuscritos. Talvez sejam níveis de expressão gênica. Talvez sejam sinais de comportamento de usuários. Você não consegue visualizar 784 dimensões. Você não consegue plotá-las. Você não consegue nem pensar sobre elas.

Mas a maioria desses 784 atributos é redundante. A informação real vive em uma superfície muito menor. Um "7" manuscrito não precisa de 784 números independentes para descrevê-lo. Ele precisa de alguns: o ângulo do traço, o comprimento da barra, o quanto ele inclina. O resto é ruído.

A redução de dimensionalidade encontra essa superfície menor. Ela pega seus dados de 784 dimensões e os comprime para 2, 10 ou 50 dimensões mantendo a estrutura que importa.

## O conceito

### A maldição da dimensionalidade

Espaços de alta dimensão são contraintuitivos. Três coisas quebram conforme as dimensões crescem.

**A distância perde o sentido.** Em altas dimensões, a distância entre quaisquer dois pontos aleatórios converge para o mesmo valor. Se todo ponto está aproximadamente à mesma distância de todo outro ponto, a busca por vizinhos mais próximos para de funcionar.

```
Dimensão     Razão média de distância (máx/mín entre pontos aleatórios)
2            ~5.0
10           ~1.8
100          ~1.2
1000         ~1.02
```

**O volume se concentra nos cantos.** Um hipercubo unitário em $d$ dimensões tem $2^d$ cantos. Em 100 dimensões, quase todo o volume está nos cantos, longe do centro. Os pontos de dados se espalham para as bordas e seus modelos ficam sem dados no interior.

**Você precisa exponencialmente de mais dados.** Para manter a mesma densidade de amostras em um espaço, ir de 2D para 20D significa que você precisa de $10^{18}$ vezes mais dados. Você nunca tem o suficiente. Reduzir dimensões traz a densidade de dados de volta para algo tratável.

### PCA: encontre as direções que importam

A Análise de Componentes Principais (PCA) encontra os eixos ao longo dos quais seus dados variam mais. Ela rotaciona seu sistema de coordenadas para que o primeiro eixo capture a maior variância, o segundo capture a próxima maior e assim por diante.

O algoritmo:

```
1. Centralizar os dados     (subtrair a média de cada atributo)
2. Calcular covariância     (como os atributos variam juntos)
3. Autodecomposição         (encontrar as direções principais)
4. Ordenar por autovalor    (maior variância primeiro)
5. Projetar                 (manter os k maiores autovetores, descartar o resto)
```

Por que autodecomposição? A matriz de covariância é simétrica e semidefinida positiva. Seus autovetores são direções ortogonais no espaço de atributos. Os autovalores dizem quanta variância cada direção captura. O autovetor com o maior autovalor aponta ao longo da direção de máxima variância.

```mermaid
graph LR
    A["Dados originais (2D)\nDados espalhados nas\ndireções x e y"] -->|"Rotação PCA"| B["Após PCA\nPC1 captura o espalhamento alongado\nPC2 captura o espalhamento estreito\nDescarte PC2 e perca pouca info"]
```

- **Antes do PCA:** A nuvem de dados está espalhada diagonalmente pelos eixos x e y
- **Após o PCA:** O sistema de coordenadas é rotacionado para que PC1 se alinhe com a direção de máxima variância (espalhamento alongado) e PC2 se alinhe com a direção de mínima variância (espalhamento estreito)
- **Redução de dimensionalidade:** Descartar PC2 projeta os dados sobre PC1, perdendo muito pouca informação

### Razão de variância explicada

Cada componente principal captura uma fração da variância total. A razão de variância explicada diz o quanto.

```
Componente   Autovalor     Razão explicada    Acumulada
PC1          4.73          0.473              0.473
PC2          2.51          0.251              0.724
PC3          1.12          0.112              0.836
PC4          0.89          0.089              0.925
...
```

Quando a variância explicada acumulada atinge 0.95, você sabe que aquela quantidade de componentes captura 95% da informação. Tudo depois disso é majoritariamente ruído.

### Escolhendo o número de componentes

Três estratégias:

1. **Limiar.** Mantenha componentes suficientes para explicar 90-95% da variância.
2. **Método do cotovelo.** Plote a variância explicada por componente. Procure uma queda acentuada.
3. **Desempenho na tarefa final.** Use o PCA como pré-processamento. Varra $k$ e meça a acurácia do seu modelo. O melhor $k$ é onde a acurácia estabiliza em um platô.

### t-SNE: preservar vizinhanças

O t-Distributed Stochastic Neighbor Embedding (t-SNE) foi projetado para visualização. Ele mapeia dados de alta dimensão para 2D (ou 3D) preservando quais pontos estão próximos uns dos outros.

A intuição: no espaço original, calcule uma distribuição de probabilidade sobre pares de pontos com base em suas distâncias. Pontos próximos recebem probabilidade alta. Pontos distantes recebem probabilidade baixa. Depois encontre um arranjo 2D onde a mesma distribuição de probabilidade se mantenha. Pontos que eram vizinhos em 784 dimensões continuam vizinhos em 2D.

Propriedades principais do t-SNE:
- Não linear. Consegue desdobrar variedades (manifolds) complexas que o PCA não consegue.
- Estocástico. Execuções diferentes produzem layouts diferentes.
- O parâmetro perplexity controla quantos vizinhos considerar (faixa típica: 5-50).
- Distâncias entre clusters na saída não têm significado. Apenas os clusters em si têm.
- Lento em conjuntos de dados grandes. $O(n^2)$ por padrão.

### UMAP: mais rápido, melhor estrutura global

O Uniform Manifold Approximation and Projection (UMAP) funciona de forma semelhante ao t-SNE, mas com duas vantagens:
- Mais rápido. Usa grafos aproximados de vizinhos mais próximos em vez de calcular todas as distâncias aos pares.
- Melhor estrutura global. As posições relativas dos clusters na saída tendem a ser mais significativas do que no t-SNE.

O UMAP constrói um grafo ponderado no espaço de alta dimensão (a "representação topológica fuzzy") e então encontra um layout de baixa dimensão que preserva esse grafo o melhor possível.

Parâmetros principais:
- `n_neighbors`: quantos vizinhos definem a estrutura local (similar à perplexity). Valores maiores preservam mais estrutura global.
- `min_dist`: o quão apertados os pontos se agrupam na saída. Valores menores criam clusters mais densos.

### Quando usar qual

| Método | Caso de uso | Preserva | Velocidade |
|--------|-------------|----------|------------|
| PCA | Pré-processamento antes do treinamento | Variância global | Rápido (exato), funciona em milhões de amostras |
| PCA | Visualização exploratória rápida | Estrutura linear | Rápido |
| t-SNE | Gráficos 2D para publicação | Vizinhanças locais | Lento (< 10k amostras ideal) |
| UMAP | Visualização 2D em escala | Estrutura local + alguma global | Médio (lida com milhões) |
| PCA | Redução de atributos para modelos | Atributos ranqueados por variância | Rápido |
| t-SNE / UMAP | Entender estrutura de clusters | Separação de clusters | Médio a lento |

Regra prática: use PCA para pré-processamento e compressão de dados. Use t-SNE ou UMAP quando precisar visualizar estrutura em 2D.

### Kernel PCA

O PCA padrão encontra subespaços lineares. Ele rotaciona seu sistema de coordenadas e descarta eixos. Mas e se os dados estiverem em uma variedade não linear? Um círculo em 2D não pode ser separado por nenhuma reta. O PCA padrão não vai ajudar.

O Kernel PCA aplica PCA em um espaço de atributos de alta dimensão induzido por uma função kernel, sem calcular explicitamente as coordenadas naquele espaço. Esse é o truque do kernel — a mesma ideia por trás das SVMs.

O algoritmo:
1. Calcule a matriz de kernel $K$ onde $K_{ij} = k(x_i, x_j)$
2. Centralize a matriz de kernel no espaço de atributos
3. Autodecomponha a matriz de kernel centralizada
4. Os maiores autovetores (escalados por $1/\sqrt{\text{eigenvalue}}$) são as projeções

Funções kernel comuns:

| Kernel | Fórmula | Bom para |
|--------|---------|----------|
| RBF (Gaussiano) | $\exp(-\gamma \lVert x - y \rVert^2)$ | Maioria dos dados não lineares, variedades suaves |
| Polinomial | $(x \cdot y + c)^d$ | Relações polinomiais |
| Sigmoid | $\tanh(\alpha x \cdot y + c)$ | Mapeamentos semelhantes a redes neurais |

Quando usar kernel PCA vs. PCA padrão:

| Critério | PCA Padrão | Kernel PCA |
|----------|------------|------------|
| Estrutura dos dados | Subespaço linear | Variedade não linear |
| Velocidade | $O(\min(n^2 d, d^2 n))$ | $O(n^2 d + n^3)$ |
| Interpretabilidade | Componentes são combinações lineares de atributos | Componentes não têm interpretação direta de atributos |
| Escalabilidade | Funciona em milhões de amostras | A matriz de kernel é $n \times n$, limitada por memória |
| Reconstrução | Transformada inversa direta | Requer aproximação de pré-imagem |

O exemplo clássico: círculos concêntricos em 2D. Dois anéis de pontos, um dentro do outro. O PCA padrão projeta ambos na mesma reta — inútil para classificação. O Kernel PCA com um kernel RBF mapeia o círculo interno e o círculo externo para regiões diferentes, tornando-os linearmente separáveis.

### Erro de Reconstrução

O quão boa é a sua redução de dimensionalidade? Você comprimiu 784 dimensões para 50. O que você perdeu?

Meça o erro de reconstrução:
1. Projete os dados para $k$ dimensões: $X_{\text{reduced}} = X W_k$
2. Reconstrua: $\hat{X} = X_{\text{reduced}} W_k^T$
3. Calcule o MSE: $\text{mean}((X - \hat{X})^2)$

Para o PCA, o erro de reconstrução tem uma relação limpa com a variância explicada:

```math
\begin{aligned}
\text{Erro de reconstrução} &= \text{soma dos autovalores NÃO incluídos} \\
\text{Variância total} &= \text{soma de TODOS os autovalores} \\
\text{Fração perdida} &= \frac{\text{soma dos autovalores descartados}}{\text{soma de todos os autovalores}}
\end{aligned}
```

A razão de variância explicada para cada componente é:

```math
\text{explained\_ratio}_k = \frac{\text{eigenvalue}_k}{\sum \text{todos os autovalores}}
```

Plotar a variância explicada acumulada contra o número de componentes dá a curva do "cotovelo". O número certo de componentes é onde:
- A curva se achata (retornos decrescentes)
- A variância acumulada cruza seu limiar (geralmente 0.90 ou 0.95)
- O desempenho na tarefa final estabiliza em um platô

O erro de reconstrução é útil além da escolha de $k$. Você pode usá-lo para detecção de anomalias: amostras com alto erro de reconstrução são outliers que não se encaixam no subespaço aprendido. Essa é a base da detecção de anomalias baseada em PCA em sistemas de produção.

```figure
pca-axes
```

## Construa na prática

A versão em TypeScript está em `code/dim_reduction.ts`. As demonstrações com MNIST precisam do scikit-learn, portanto rodam apenas em Python.

```bash
python3 code/dim_reduction.py
npx tsx code/dim_reduction.ts
```

### Passo 1: PCA do zero

```python
import numpy as np

class PCA:
    def __init__(self, n_components):
        self.n_components = n_components
        self.components = None
        self.mean = None
        self.eigenvalues = None
        self.explained_variance_ratio_ = None

    def fit(self, X):
        self.mean = np.mean(X, axis=0)
        X_centered = X - self.mean

        cov_matrix = np.cov(X_centered, rowvar=False)

        eigenvalues, eigenvectors = np.linalg.eigh(cov_matrix)

        sorted_idx = np.argsort(eigenvalues)[::-1]
        eigenvalues = eigenvalues[sorted_idx]
        eigenvectors = eigenvectors[:, sorted_idx]

        self.components = eigenvectors[:, :self.n_components].T
        self.eigenvalues = eigenvalues[:self.n_components]
        total_var = np.sum(eigenvalues)
        self.explained_variance_ratio_ = self.eigenvalues / total_var

        return self

    def transform(self, X):
        X_centered = X - self.mean
        return X_centered @ self.components.T

    def fit_transform(self, X):
        self.fit(X)
        return self.transform(X)
```

### Passo 2: Testar em dados sintéticos

```python
np.random.seed(42)
n_samples = 500

t = np.random.uniform(0, 2 * np.pi, n_samples)
x1 = 3 * np.cos(t) + np.random.normal(0, 0.2, n_samples)
x2 = 3 * np.sin(t) + np.random.normal(0, 0.2, n_samples)
x3 = 0.5 * x1 + 0.3 * x2 + np.random.normal(0, 0.1, n_samples)

X_synthetic = np.column_stack([x1, x2, x3])

pca = PCA(n_components=2)
X_reduced = pca.fit_transform(X_synthetic)

print(f"Original shape: {X_synthetic.shape}")
print(f"Reduced shape:  {X_reduced.shape}")
print(f"Explained variance ratios: {pca.explained_variance_ratio_}")
print(f"Total variance captured: {sum(pca.explained_variance_ratio_):.4f}")
```

### Passo 3: Dígitos do MNIST em 2D

```python
from sklearn.datasets import fetch_openml

mnist = fetch_openml("mnist_784", version=1, as_frame=False, parser="auto")
X_mnist = mnist.data[:5000].astype(float)
y_mnist = mnist.target[:5000].astype(int)

pca_mnist = PCA(n_components=50)
X_pca50 = pca_mnist.fit_transform(X_mnist)
print(f"50 components capture {sum(pca_mnist.explained_variance_ratio_):.2%} of variance")

pca_2d = PCA(n_components=2)
X_pca2d = pca_2d.fit_transform(X_mnist)
print(f"2 components capture {sum(pca_2d.explained_variance_ratio_):.2%} of variance")
```

### Passo 4: Comparar com o sklearn

```python
from sklearn.decomposition import PCA as SklearnPCA
from sklearn.manifold import TSNE

sklearn_pca = SklearnPCA(n_components=2)
X_sklearn_pca = sklearn_pca.fit_transform(X_mnist)

print(f"\nOur PCA explained variance:     {pca_2d.explained_variance_ratio_}")
print(f"Sklearn PCA explained variance: {sklearn_pca.explained_variance_ratio_}")

diff = np.abs(np.abs(X_pca2d) - np.abs(X_sklearn_pca))
print(f"Max absolute difference: {diff.max():.10f}")

tsne = TSNE(n_components=2, perplexity=30, random_state=42)
X_tsne = tsne.fit_transform(X_mnist)
print(f"\nt-SNE output shape: {X_tsne.shape}")
```

### Passo 5: Comparação com UMAP

```python
try:
    from umap import UMAP

    reducer = UMAP(n_components=2, n_neighbors=15, min_dist=0.1, random_state=42)
    X_umap = reducer.fit_transform(X_mnist)
    print(f"UMAP output shape: {X_umap.shape}")
except ImportError:
    print("Install umap-learn: pip install umap-learn")
```

## Use na prática

PCA como pré-processamento antes de um classificador:

```python
from sklearn.decomposition import PCA as SklearnPCA
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score

X_train, X_test, y_train, y_test = train_test_split(
    X_mnist, y_mnist, test_size=0.2, random_state=42
)

results = {}
for k in [10, 30, 50, 100, 200]:
    pca_k = SklearnPCA(n_components=k)
    X_tr = pca_k.fit_transform(X_train)
    X_te = pca_k.transform(X_test)

    clf = LogisticRegression(max_iter=1000, random_state=42)
    clf.fit(X_tr, y_train)
    acc = accuracy_score(y_test, clf.predict(X_te))
    var_captured = sum(pca_k.explained_variance_ratio_)
    results[k] = (acc, var_captured)
    print(f"k={k:>3d}  accuracy={acc:.4f}  variance={var_captured:.4f}")
```

O desempenho estabiliza muito antes de 784 dimensões. Esse platô é o seu ponto de operação.

## Entregue

Esta lição produz:
- `outputs/skill-dimensionality-reduction.md` - uma skill para escolher a técnica de redução de dimensionalidade certa para uma determinada tarefa

## Exercícios

1. Modifique a classe PCA para suportar `inverse_transform`. Reconstrua dígitos do MNIST a partir de 10, 50 e 200 componentes. Imprima o erro de reconstrução (diferença quadrática média em relação ao original) para cada um.

2. Execute o t-SNE no mesmo subconjunto do MNIST com valores de perplexity de 5, 30 e 100. Descreva como a saída muda. Por que a perplexity afeta a compactação dos clusters?

3. Pegue um conjunto de dados com 50 atributos onde apenas 5 são informativos (gere um com `sklearn.datasets.make_classification`). Aplique PCA e verifique se a curva de variância explicada identifica corretamente que os dados têm efetivamente 5 dimensões.

### Dicas

**Exercício 1.** Leia `inverse_transform` na classe `PCA` e ajuste um modelo para cada número de componentes. Calcule `reconstruction_error` para 10, 50 e 200 componentes; o erro deve cair conforme o número de componentes cresce.

**Exercício 2.** Ajuste `sklearn.manifold.TSNE` três vezes no mesmo subconjunto, mudando apenas `perplexity`, e use o mesmo `random_state`. Perplexity baixa olha para poucos vizinhos, então espere grupos pequenos e apertados; perplexity alta olha para mais vizinhos, então espere grupos maiores e mais suaves.

**Exercício 3.** Chame `make_classification(n_features=50, n_informative=5, n_redundant=45)`, ajuste `PCA` e imprima a variância explicada acumulada. Atributos redundantes são combinações lineares dos informativos, então a curva chega perto de 1.0 com 5 componentes. Depois tente `n_redundant=0`: os outros 45 atributos são ruído independente, e a curva não se achata.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Maldição da dimensionalidade | "Atributos demais" | Distâncias, volumes e densidade de dados se comportam de forma contraintuitiva conforme as dimensões crescem. Modelos precisam exponencialmente de mais dados para compensar. |
| PCA | "Reduzir dimensões" | Rotacionar seu sistema de coordenadas para que os eixos se alinhem com as direções de máxima variância e depois descartar os eixos de baixa variância. |
| Componente principal | "Uma direção importante" | Um autovetor da matriz de covariância. A direção no espaço de atributos ao longo da qual os dados variam mais. |
| Razão de variância explicada | "Quanta info esse componente tem" | A fração da variância total capturada por um componente principal. Some as $k$ maiores razões para ver o quanto $k$ componentes preservam. |
| Matriz de covariância | "Como os atributos se correlacionam" | Uma matriz simétrica onde a entrada $(i,j)$ mede como o atributo $i$ e o atributo $j$ variam juntos. As entradas da diagonal são variâncias individuais. |
| t-SNE | "Aquele gráfico de clusters" | Um método não linear que mapeia dados de alta dimensão para 2D preservando probabilidades de vizinhança aos pares. Bom para visualização, não para pré-processamento. |
| UMAP | "t-SNE mais rápido" | Um método não linear baseado em análise topológica de dados. Preserva estrutura local e alguma global. Escala melhor que o t-SNE. |
| Perplexity | "Um botão do t-SNE" | Controla o número efetivo de vizinhos que cada ponto considera. Perplexity baixa foca em estrutura bem local. Perplexity alta captura padrões mais amplos. |
| Variedade (Manifold) | "A superfície onde os dados vivem" | Uma superfície de menor dimensão imersa em um espaço de maior dimensão. Uma folha de papel amassada em 3D é uma variedade 2D. |

## Leitura complementar

- [A Tutorial on Principal Component Analysis](https://arxiv.org/abs/1404.1100) (Shlens) - derivação clara do PCA do zero
- [How to Use t-SNE Effectively](https://distill.pub/2016/misread-tsne/) (Wattenberg et al.) - guia interativo para armadilhas e escolhas de parâmetros do t-SNE
- [Documentação do UMAP](https://umap-learn.readthedocs.io/) - teoria e orientação prática dos autores do UMAP
