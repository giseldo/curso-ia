# K-Nearest Neighbors e Distâncias

> Armazene tudo. Preveja olhando para seus vizinhos. O algoritmo mais simples que realmente funciona.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1 (Lição 14 Normas e Distâncias)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar classificação e regressão KNN do zero com K configurável e votação ponderada pela distância
- Comparar as métricas de distância L1, L2, cosseno e Minkowski e selecionar a apropriada para um determinado tipo de dado
- Explicar a maldição da dimensionalidade e demonstrar por que o KNN se degrada em espaços de alta dimensão
- Construir uma KD-tree para busca eficiente de vizinhos mais próximos e analisar quando ela supera a força bruta

## O problema

Você tem um conjunto de dados. Um novo ponto de dados chega. Você precisa classificá-lo ou prever seu valor. Em vez de aprender parâmetros a partir dos dados (como regressão linear ou SVMs), você simplesmente encontra os K pontos de treinamento mais próximos do novo ponto e deixa que eles votem.

Isso é K-nearest neighbors (KNN). Não há fase de treinamento. Nenhum parâmetro para aprender. Nenhuma função de perda para minimizar. Você armazena todo o conjunto de treinamento e calcula as distâncias na hora da previsão.

Parece simples demais para funcionar. Mas o KNN é surpreendentemente competitivo para muitos problemas, especialmente com conjuntos de dados pequenos a médios, e entendê-lo profundamente revela conceitos fundamentais: a escolha da métrica de distância (conectando com a Fase 1 Lição 14), a maldição da dimensionalidade e a diferença entre aprendizado preguiçoso (lazy) e ansioso (eager).

O KNN também aparece em todo lugar na IA moderna, apenas com nomes diferentes. Bancos de dados vetoriais fazem busca KNN sobre embeddings. Retrieval-augmented generation (RAG) encontra os K trechos de documentos mais próximos. Sistemas de recomendação encontram usuários ou itens semelhantes. O algoritmo é o mesmo. A escala e as estruturas de dados são diferentes.

## O conceito

### Como o KNN funciona

Dado um conjunto de dados de pontos rotulados e um novo ponto de consulta:

1. Calcule a distância da consulta até cada ponto no conjunto de dados
2. Ordene por distância
3. Pegue os K pontos mais próximos
4. Para classificação: voto majoritário entre os K vizinhos
5. Para regressão: média (ou média ponderada) dos valores dos K vizinhos

```mermaid
graph TD
    Q["Ponto de consulta ?"] --> D["Calcular distâncias<br>para todos os pontos de treino"]
    D --> S["Ordenar por distância"]
    S --> K["Selecionar os K mais próximos"]
    K --> C{"Classificação<br>ou Regressão?"}
    C -->|Classificação| V["Voto majoritário"]
    C -->|Regressão| A["Média dos valores"]
    V --> P["Previsão"]
    A --> P
```

Esse é o algoritmo inteiro. Sem ajuste. Sem descida de gradiente. Sem épocas.

### Escolhendo K

K é o único hiperparâmetro. Ele controla o tradeoff viés-variância:

| K | Comportamento |
|---|---------------|
| $K = 1$ | A fronteira de decisão segue cada ponto. Erro de treinamento zero. Variância alta. Sofre overfitting |
| K pequeno (3-5) | Sensível à estrutura local. Consegue capturar fronteiras complexas |
| K grande | Fronteiras mais suaves. Mais robusto a ruído. Pode sofrer underfitting |
| $K = N$ | Prevê a classe majoritária para todo ponto. Viés máximo |

Um ponto de partida comum é $K = \sqrt{N}$ para um conjunto de dados de $N$ pontos. Use K ímpar para classificação binária para evitar empates.

```mermaid
graph LR
    subgraph "K=1 (overfitting)"
        A["Fronteira serrilhada<br>segue cada ponto"]
    end
    subgraph "K=15 (bom)"
        B["Fronteira suave<br>captura o padrão real"]
    end
    subgraph "K=N (underfitting)"
        C["Fronteira plana<br>prevê a classe majoritária"]
    end
    A -->|"aumentar K"| B -->|"aumentar K"| C
```

### Métricas de distância

A função de distância define o que "próximo" significa. Métricas diferentes produzem vizinhos diferentes, previsões diferentes.

**L2 (Euclidiana)** é o padrão. Distância em linha reta.

```math
d(a, b) = \sqrt{\sum_i (a_i - b_i)^2}
```

Sensível à escala das features. Sempre padronize as features antes de usar L2 com KNN.

**L1 (Manhattan)** soma as diferenças absolutas. Mais robusta a outliers do que L2 porque não eleva as diferenças ao quadrado.

```math
d(a, b) = \sum_i \lvert a_i - b_i \rvert
```

**Distância do cosseno** mede o ângulo entre vetores, ignorando a magnitude. Essencial para texto e dados de embedding.

```math
d(a, b) = 1 - \frac{a \cdot b}{\lVert a \rVert \, \lVert b \rVert}
```

**Minkowski** generaliza L1 e L2 com o parâmetro $p$.

```math
\begin{aligned}
& d(a, b) = \left( \sum_i \lvert a_i - b_i \rvert^p \right)^{1/p} \\[6pt]
& p=1\text{: Manhattan} \\
& p=2\text{: Euclidean} \\
& p \to \infty\text{: Chebyshev (max absolute difference)}
\end{aligned}
```

Qual métrica usar depende dos dados:

| Tipo de dado | Melhor métrica | Por quê |
|--------------|----------------|---------|
| Features numéricas, escala semelhante | L2 (Euclidiana) | Padrão, funciona para dados espaciais |
| Features numéricas, outliers | L1 (Manhattan) | Robusta, não amplifica diferenças grandes |
| Embeddings de texto | Cosseno | Magnitude é ruído, direção é significado |
| Alta dimensão esparso | Cosseno ou L1 | L2 sofre com a maldição da dimensionalidade |
| Tipos mistos | Distância customizada | Combina métricas por tipo de feature |

### KNN Ponderado

O KNN padrão dá peso igual a todos os K vizinhos. Mas um vizinho à distância 0,1 deve importar mais do que um à distância 5,0.

O **KNN ponderado pela distância** pondera cada vizinho inversamente pela distância:

```math
\begin{aligned}
& \text{weight}_i = \frac{1}{\text{distance}_i + \epsilon} \\[6pt]
& \text{For classification: weighted vote} \\
& \text{For regression: weighted average} = \frac{\sum_i w_i y_i}{\sum_i w_i}
\end{aligned}
```

O $\epsilon$ evita divisão por zero quando um ponto de consulta coincide exatamente com um ponto de treinamento.

O KNN ponderado é menos sensível à escolha de K porque vizinhos distantes contribuem muito pouco de qualquer maneira.

### A maldição da dimensionalidade

O desempenho do KNN se degrada em altas dimensões. Isso não é uma preocupação vaga. É um fato matemático.

**Problema 1: distâncias convergem.** À medida que a dimensionalidade aumenta, a razão entre a distância máxima e a distância mínima se aproxima de 1. Todos os pontos se tornam igualmente "distantes" da consulta.

```
In d dimensions, for random uniform points:

d=2:    max_dist / min_dist = varies widely
d=100:  max_dist / min_dist ~ 1.01
d=1000: max_dist / min_dist ~ 1.001

When all distances are nearly equal, "nearest" is meaningless.
```

**Problema 2: o volume explode.** Para capturar K vizinhos dentro de uma fração fixa dos dados, você precisa estender seu raio de busca para cobrir uma fração muito maior do espaço de features. A "vizinhança" em altas dimensões abrange a maior parte do espaço.

**Problema 3: cantos dominam.** Em um hipercubo unitário em d dimensões, a maior parte do volume está concentrada perto dos cantos, não no centro. Uma esfera inscrita no cubo contém uma fração evanescente do volume conforme d cresce.

Consequência prática: o KNN funciona bem até cerca de 20-50 features. Além disso, você precisa de redução de dimensionalidade (PCA, UMAP, t-SNE) antes de aplicar KNN, ou precisa usar estruturas de busca baseadas em árvores que exploram a menor dimensionalidade intrínseca dos dados.

### KD-trees: busca rápida de vizinhos mais próximos

O KNN por força bruta calcula a distância da consulta até cada ponto de treinamento. Isso é $O(n \cdot d)$ por consulta. Para conjuntos de dados grandes, isso é lento demais.

Uma KD-tree particiona recursivamente o espaço ao longo dos eixos das features. Em cada nível, ela divide ao longo de uma dimensão no valor da mediana.

```mermaid
graph TD
    R["Dividir em x1 em 5.0"] -->|"x1 <= 5.0"| L["Dividir em x2 em 3.0"]
    R -->|"x1 > 5.0"| RR["Dividir em x2 em 7.0"]
    L -->|"x2 <= 3.0"| LL["Folha: 3 pontos"]
    L -->|"x2 > 3.0"| LR["Folha: 4 pontos"]
    RR -->|"x2 <= 7.0"| RL["Folha: 2 pontos"]
    RR -->|"x2 > 7.0"| RRR["Folha: 5 pontos"]
```

Para encontrar o vizinho mais próximo, percorra a árvore até a folha que contém a consulta e depois faça backtracking e verifique as partições vizinhas apenas se elas puderem conter pontos mais próximos.

Tempo médio de consulta: $O(\log n)$ para baixas dimensões. Mas as KD-trees se degradam para $O(n)$ em altas dimensões ($d > 20$) porque o backtracking elimina cada vez menos ramos.

### Ball trees: melhores para dimensões moderadas

Ball trees particionam os dados em hiperesferas aninhadas em vez de caixas alinhadas aos eixos. Cada nó define uma bola (centro + raio) que contém todos os pontos naquela subárvore.

Vantagens sobre KD-trees:
- Funcionam melhor em dimensões moderadas (até ~50)
- Lidam com estrutura não alinhada aos eixos
- Volumes delimitadores mais justos significam que mais ramos são podados durante a busca

Tanto KD-trees quanto ball trees são algoritmos exatos. Para busca em escala verdadeiramente grande (milhões de pontos, centenas de dimensões), métodos aproximados de vizinho mais próximo (HNSW, IVF, quantização de produto) são usados em vez disso. Estes são abordados na Fase 1 Lição 14.

### Aprendizado preguiçoso (lazy) vs ansioso (eager)

O KNN é um aprendiz preguiçoso (lazy learner): ele não faz trabalho algum na hora do treinamento e faz todo o trabalho na hora da previsão. A maioria dos outros algoritmos (regressão linear, SVMs, redes neurais) são aprendizes ansiosos (eager learners): eles fazem computação pesada na hora do treinamento para construir um modelo compacto e, então, as previsões são rápidas.

| Aspecto | Preguiçoso (KNN) | Ansioso (SVM, rede neural) |
|---------|-------------------|----------------------------|
| Tempo de treinamento | $O(1)$ apenas armazena dados | $O(n \cdot \text{epochs})$ |
| Tempo de previsão | $O(n \cdot d)$ por consulta | $O(d)$ ou $O(\text{parameters})$ |
| Memória na previsão | Armazena todo o conjunto de treino | Armazena apenas parâmetros do modelo |
| Adapta a novos dados | Adiciona pontos instantaneamente | Retreina o modelo |
| Fronteira de decisão | Implícita, calculada na hora | Explícita, fixa após o treino |

O aprendizado preguiçoso é ideal quando:
- O conjunto de dados muda frequentemente (adicionar/remover pontos sem retreinar)
- Você precisa de previsões para pouquíssimas consultas
- Você quer tempo de treinamento zero
- O conjunto de dados é pequeno o suficiente para que a busca por força bruta seja rápida

### KNN para regressão

Em vez de voto majoritário, o KNN para regressão faz a média dos valores-alvo dos K vizinhos.

```math
\begin{aligned}
& \text{prediction} = \frac{1}{K} \sum_{i \in K \text{ nearest neighbors}} y_i \\[6pt]
& \text{Or with distance weighting:} \\
& \text{prediction} = \frac{\sum_i w_i y_i}{\sum_i w_i} \quad \text{where } w_i = \frac{1}{\text{distance}_i + \epsilon}
\end{aligned}
```

A regressão KNN produz previsões constantes por partes (ou suaves por partes com ponderação). Ela não consegue extrapolar além do intervalo dos dados de treinamento. Se os alvos de treinamento estiverem todos entre 0 e 100, o KNN nunca preverá 200.

```figure
knn-smoothness
```

## Construa na prática

### Passo 1: Funções de distância

Implemente as distâncias L1, L2, cosseno e Minkowski. Elas se conectam diretamente à Fase 1 Lição 14.

```python
import math

def l2_distance(a, b):
    return math.sqrt(sum((ai - bi) ** 2 for ai, bi in zip(a, b)))

def l1_distance(a, b):
    return sum(abs(ai - bi) for ai, bi in zip(a, b))

def cosine_distance(a, b):
    dot_val = sum(ai * bi for ai, bi in zip(a, b))
    norm_a = math.sqrt(sum(ai ** 2 for ai in a))
    norm_b = math.sqrt(sum(bi ** 2 for bi in b))
    if norm_a == 0 or norm_b == 0:
        return 1.0
    return 1.0 - dot_val / (norm_a * norm_b)

def minkowski_distance(a, b, p=2):
    if p == float('inf'):
        return max(abs(ai - bi) for ai, bi in zip(a, b))
    return sum(abs(ai - bi) ** p for ai, bi in zip(a, b)) ** (1 / p)
```

### Passo 2: Classificador e regressor KNN

Construa o KNN completo com K configurável, métrica de distância e ponderação por distância opcional.

```python
class KNN:
    def __init__(self, k=5, distance_fn=l2_distance, weighted=False,
                 task="classification"):
        self.k = k
        self.distance_fn = distance_fn
        self.weighted = weighted
        self.task = task
        self.X_train = None
        self.y_train = None

    def fit(self, X, y):
        self.X_train = X
        self.y_train = y

    def predict(self, X):
        return [self._predict_one(x) for x in X]
```

### Passo 3: KD-tree para busca eficiente

Construa uma KD-tree do zero que divide recursivamente na mediana de cada dimensão.

```python
class KDTree:
    def __init__(self, X, indices=None, depth=0):
        # Particiona recursivamente os dados
        self.axis = depth % len(X[0])
        # Divide na mediana do eixo atual
        ...

    def query(self, point, k=1):
        # Percorre até a folha, depois faz backtracking
        ...
```

Veja `code/knn.py` para a implementação completa com todos os métodos auxiliares e demonstrações. `code/knn.ts` é uma versão em TypeScript com as mesmas funções e demonstrações. Execute-o com `npx tsx code/knn.ts`.

### Passo 4: Escalonamento de features

O KNN requer escalonamento de features porque as distâncias são sensíveis às magnitudes das features. Uma feature variando de 0 a 1000 dominará uma feature variando de 0 a 1.

```python
def standardize(X):
    n = len(X)
    d = len(X[0])
    means = [sum(X[i][j] for i in range(n)) / n for j in range(d)]
    stds = [
        max(1e-10, (sum((X[i][j] - means[j]) ** 2 for i in range(n)) / n) ** 0.5)
        for j in range(d)
    ]
    return [[((X[i][j] - means[j]) / stds[j]) for j in range(d)] for i in range(n)], means, stds
```

## Use na prática

Com o scikit-learn:

```python
from sklearn.neighbors import KNeighborsClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline

clf = Pipeline([
    ("scaler", StandardScaler()),
    ("knn", KNeighborsClassifier(n_neighbors=5, metric="euclidean")),
])
clf.fit(X_train, y_train)
print(f"Accuracy: {clf.score(X_test, y_test):.4f}")
```

O scikit-learn usa automaticamente KD-trees ou ball trees quando o conjunto de dados é grande o suficiente e a dimensionalidade é baixa o suficiente. Para dados de alta dimensão, ele recorre à força bruta. Você pode controlar isso com o parâmetro `algorithm`.

Para busca de vizinhos mais próximos em larga escala (milhões de vetores), use FAISS, Annoy ou um banco de dados vetorial:

```python
import faiss

index = faiss.IndexFlatL2(dimension)
index.add(embeddings)
distances, indices = index.search(query_vectors, k=5)
```

## Exercícios

1. Implemente a classificação KNN em um conjunto de dados 2D com 3 classes. Plote a fronteira de decisão para $K=1$, $K=5$, $K=15$ e $K=N$. Observe a transição de overfitting para underfitting.

2. Gere 1000 pontos aleatórios em 2, 5, 10, 50, 100 e 500 dimensões. Para cada dimensionalidade, calcule a razão entre a distância máxima entre pares e a distância mínima entre pares. Plote a razão vs dimensionalidade para visualizar a maldição da dimensionalidade.

3. Compare as distâncias L1, L2 e do cosseno para KNN em um problema de classificação de texto (use vetores TF-IDF). Qual métrica dá a melhor acurácia? Por que o cosseno tende a vencer para texto?

4. Implemente uma KD-tree e meça o tempo de consulta vs força bruta para conjuntos de dados de 1 mil, 10 mil e 100 mil pontos em 2D, 10D e 50D. Em que dimensionalidade a KD-tree deixa de ser mais rápida que a força bruta?

5. Construa um regressor KNN ponderado para $y = \sin(x) + \text{noise}$. Compare-o com o KNN não ponderado para $K=3, 10, 30$. Mostre que a ponderação produz previsões mais suaves, especialmente para K grande.

## Termos-chave

| Termo | O que realmente significa |
|-------|---------------------------|
| K-nearest neighbors | Algoritmo não paramétrico que prevê encontrando os K pontos de treinamento mais próximos de uma consulta |
| Aprendizado preguiçoso (Lazy learning) | Nenhuma computação na hora do treinamento. Todo o trabalho acontece na hora da previsão. O KNN é o exemplo canônico |
| Aprendizado ansioso (Eager learning) | Computação pesada na hora do treinamento para construir um modelo compacto. A maioria dos algoritmos de ML é ansiosa |
| Maldição da dimensionalidade | Em altas dimensões, as distâncias convergem e as vizinhanças se expandem para cobrir a maior parte do espaço, tornando o KNN ineficaz |
| KD-tree | Árvore binária que particiona recursivamente o espaço ao longo dos eixos das features. Consultas $O(\log n)$ em baixas dimensões |
| Ball tree | Árvore de hiperesferas aninhadas. Funciona melhor que KD-trees em dimensões moderadas (até ~50) |
| KNN ponderado | Vizinhos ponderados inversamente pela distância. Vizinhos mais próximos têm mais influência na previsão |
| Escalonamento de features | Normalizar features para intervalos comparáveis. Obrigatório para métodos baseados em distância como o KNN |
| Voto majoritário | Classificação contando qual classe é mais comum entre os K vizinhos |
| Busca por força bruta | Calcular a distância até cada ponto de treinamento. $O(n \cdot d)$ por consulta. Exata, mas lenta para $n$ grande |
| Vizinho mais próximo aproximado | Algoritmos (HNSW, LSH, IVF) que encontram pontos aproximadamente mais próximos muito mais rápido que a busca exata |
| Diagrama de Voronoi | A partição do espaço onde cada região contém todos os pontos mais próximos de um ponto de treinamento do que de qualquer outro. KNN com $K=1$ produz fronteiras de Voronoi |

## Leitura complementar

- [Cover & Hart: Nearest Neighbor Pattern Classification (1967)](https://ieeexplore.ieee.org/document/1053964) - o artigo fundamental do KNN provando que ele tem taxa de erro no máximo duas vezes a ótima de Bayes
- [Friedman, Bentley, Finkel: An Algorithm for Finding Best Matches in Logarithmic Expected Time (1977)](https://dl.acm.org/doi/10.1145/355744.355745) - o artigo original da KD-tree
- [Beyer et al.: When Is "Nearest Neighbor" Meaningful? (1999)](https://link.springer.com/chapter/10.1007/3-540-49257-7_15) - análise formal da maldição da dimensionalidade para vizinhos mais próximos
- [Documentação Nearest Neighbors do scikit-learn](https://scikit-learn.org/stable/modules/neighbors.html) - guia prático com seleção de algoritmo
- [FAISS: A Library for Efficient Similarity Search](https://github.com/facebookresearch/faiss) - biblioteca da Meta para busca aproximada de vizinhos mais próximos na escala de bilhões
