# Teoria dos Grafos para Machine Learning

> Grafos são a estrutura de dados dos relacionamentos. Se os seus dados têm conexões, você precisa de teoria dos grafos.

**Tipo:** Construção (Build)
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1, Lições 01-03 (álgebra linear, matrizes)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Construir uma classe de grafo com representações de matriz/lista de adjacência e implementar travessias BFS e DFS
- Calcular a Laplaciana do grafo e usar seus autovalores para detectar componentes conexos e agrupar nós
- Implementar uma rodada de passagem de mensagens no estilo GNN como uma multiplicação de matriz de adjacência normalizada
- Aplicar clusterização espectral para particionar um grafo usando o vetor de Fiedler

## O problema

Redes sociais, moléculas, bases de conhecimento, redes de citações, mapas rodoviários — todos são grafos. O ML tradicional trata dados como tabelas planas. Cada linha é independente. Cada feature é uma coluna. Mas quando a estrutura das conexões importa, as tabelas falham.

Considere uma rede social. Você quer prever qual produto um usuário comprará. O histórico de compras dele importa. Mas o histórico de compras dos amigos dele importa mais. As conexões carregam sinal.

Ou considere uma molécula. Você quer prever se ela se liga a uma proteína. Os átomos importam, mas o que realmente importa é como os átomos estão ligados uns aos outros. A estrutura é o dado.

Redes Neurais em Grafos (GNNs) são a área que mais cresce em deep learning. Elas impulsionam descoberta de fármacos, recomendação social, detecção de fraudes e raciocínio em grafos de conhecimento. Toda GNN se apoia na mesma base: teoria básica dos grafos.

Você precisa de quatro coisas:
1. Uma forma de representar grafos como matrizes (para poder multiplicá-las)
2. Algoritmos de travessia para explorar a estrutura do grafo
3. A Laplaciana — a matriz mais importante na teoria espectral dos grafos
4. Passagem de mensagens (message passing) — a operação que faz as GNNs funcionarem

## O conceito

### Grafos: Nós e Arestas

Um grafo $G = (V, E)$ consiste em vértices (nós) $V$ e arestas $E$. Cada aresta conecta dois nós.

**Direcionado vs não direcionado.** Em um grafo não direcionado, a aresta $(u, v)$ significa que $u$ se conecta a $v$ E $v$ se conecta a $u$. Em um grafo direcionado (digrafo), a aresta $(u, v)$ significa que $u$ aponta para $v$, mas não necessariamente o inverso.

**Ponderado vs não ponderado.** Em um grafo não ponderado, as arestas ou existem ou não existem. Em um grafo ponderado, cada aresta tem um peso numérico — uma distância, um custo, uma força.

| Tipo de grafo | Exemplo |
|---|---|
| Não direcionado, não ponderado | Rede de amizades no Facebook |
| Direcionado, não ponderado | Rede de seguidores no Twitter |
| Não direcionado, ponderado | Mapa rodoviário (distâncias) |
| Direcionado, ponderado | Links de páginas web (scores do PageRank) |

### A Matriz de Adjacência

A matriz de adjacência $A$ é a representação central. Para um grafo com $n$ nós:

```math
A[i][j] = \begin{cases} 1 & \text{se houver uma aresta do nó } i \text{ para o nó } j \\ 0 & \text{caso contrário} \end{cases}
```

Para grafos não direcionados, $A$ é simétrica: $A[i][j] = A[j][i]$. Para grafos ponderados, $A[i][j]$ = peso da aresta $(i, j)$.

**Exemplo -- um triângulo:**

```
Nós: 0, 1, 2
Arestas: (0,1), (1,2), (0,2)

A = [[0, 1, 1],
     [1, 0, 1],
     [1, 1, 0]]
```

A matriz de adjacência é a entrada de toda GNN. Operações matriciais em $A$ correspondem a operações no grafo.

### Grau (Degree)

O grau de um nó é o número de arestas conectadas a ele. Para grafos direcionados, você tem grau de entrada (in-degree, arestas chegando) e grau de saída (out-degree, arestas saindo).

A matriz de graus $D$ é diagonal:

```math
\begin{aligned}
D[i][i] &= \text{grau do nó } i \\
D[i][j] &= 0 \quad \text{para } i \ne j
\end{aligned}
```

Para o exemplo do triângulo: $D = \mathop{\mathrm{diag}}(2, 2, 2)$ porque cada nó se conecta a dois outros.

O grau informa sobre a importância do nó. Grau alto = nó hub. A distribuição de graus de uma rede revela sua estrutura. Redes sociais seguem leis de potência (poucos hubs, muitos nós folha). Grafos aleatórios têm graus distribuídos segundo Poisson.

### BFS e DFS

Os dois algoritmos fundamentais de travessia em grafos. Você precisa de ambos.

**Busca em Largura (BFS - Breadth-First Search):** Explora todos os vizinhos primeiro, depois os vizinhos dos vizinhos. Usa uma fila (FIFO).

```
BFS a partir do nó 0:
  Visite 0
  Fila: [1, 2]        (vizinhos de 0)
  Visite 1
  Fila: [2, 3]        (adiciona vizinhos de 1)
  Visite 2
  Fila: [3]           (vizinhos de 2 já visitados)
  Visite 3
  Fila: []            (fim)
```

A BFS encontra caminhos mais curtos em grafos não ponderados. A distância do início até qualquer nó é igual ao nível da BFS em que esse nó é descoberto pela primeira vez. É por isso que a BFS é usada para distâncias em número de saltos (hop-count) em redes sociais.

**Busca em Profundidade (DFS - Depth-First Search):** Vai o mais fundo possível antes de retroceder. Usa uma pilha (LIFO) ou recursão.

```
DFS a partir do nó 0:
  Visite 0
  Pilha: [1, 2]        (vizinhos de 0)
  Visite 2             (desempilha da pilha)
  Pilha: [1, 3]        (adiciona vizinhos de 2)
  Visite 3             (desempilha da pilha)
  Pilha: [1]
  Visite 1             (desempilha da pilha)
  Pilha: []            (fim)
```

A DFS é útil para:
- Encontrar componentes conexos (executar DFS a partir de nós não visitados)
- Detecção de ciclos (arestas de retorno na árvore DFS)
- Ordenação topológica (ordem inversa de término da DFS)

| Algoritmo | Estrutura de dados | Encontra | Caso de uso |
|---|---|---|---|
| BFS | Fila | Caminhos mais curtos | Distância em rede social, travessia em grafo de conhecimento |
| DFS | Pilha | Componentes, ciclos | Conectividade, ordenação topológica |

### A Laplaciana do Grafo

$L = D - A$. A matriz mais importante na teoria espectral dos grafos.

Para o triângulo:

```math
D = \begin{bmatrix} 2 & 0 & 0 \\ 0 & 2 & 0 \\ 0 & 0 & 2 \end{bmatrix} \qquad A = \begin{bmatrix} 0 & 1 & 1 \\ 1 & 0 & 1 \\ 1 & 1 & 0 \end{bmatrix} \qquad L = \begin{bmatrix} 2 & -1 & -1 \\ -1 & 2 & -1 \\ -1 & -1 & 2 \end{bmatrix}
```

A Laplaciana tem propriedades notáveis:

1. **$L$ é semidefinida positiva.** Todos os autovalores são $\ge 0$.

2. **O número de autovalores zero é igual ao número de componentes conexos.** Um grafo conexo tem exatamente um autovalor zero. Um grafo com 3 componentes desconexos tem três autovalores zero.

3. **O menor autovalor não nulo (valor de Fiedler) mede a conectividade.** Um valor de Fiedler grande significa que o grafo é bem conectado. Um valor de Fiedler pequeno significa que o grafo tem um ponto fraco — um gargalo.

4. **O autovetor do valor de Fiedler (vetor de Fiedler) revela a melhor divisão.** Nós com valores positivos vão para um grupo, nós com valores negativos vão para o outro. Isso é clusterização espectral.

```mermaid
graph TD
    subgraph "Grafo para Matrizes"
        G["Grafo G"] --> A["Matriz de Adjacência A"]
        G --> D["Matriz de Graus D"]
        A --> L["Laplaciana L = D - A"]
        D --> L
    end
    subgraph "Análise Espectral"
        L --> E["Autovalores de L"]
        L --> V["Autovetores de L"]
        E --> C["Componentes conexos (zeros)"]
        E --> F["Conectividade (valor de Fiedler)"]
        V --> S["Clusterização espectral"]
    end
```

### Propriedades Espectrais

Os autovalores da matriz de adjacência e da Laplaciana revelam propriedades estruturais sem nenhuma travessia.

A **clusterização espectral** funciona assim:
1. Calcule a Laplaciana $L$
2. Encontre os $k$ menores autovetores de $L$ (pule o primeiro, que é todo de uns para grafos conexos)
3. Use esses autovetores como novas coordenadas para cada nó
4. Execute $k$-means nessas coordenadas

Por que isso funciona? Os autovetores de $L$ codificam as funções "mais suaves" no grafo. Nós que são bem conectados recebem valores de autovetor semelhantes. Nós separados por um gargalo recebem valores diferentes. Os autovetores separam naturalmente os clusters.

**Conexão com passeio aleatório.** A Laplaciana normalizada relaciona-se a passeios aleatórios no grafo. A distribuição estacionária de um passeio aleatório é proporcional ao grau do nó. O tempo de mistura (quão rápido o passeio converge) depende do gap espectral.

### Passagem de Mensagens (Message Passing)

A operação central das Graph Neural Networks. Cada nó coleta mensagens de seus vizinhos, agrega-as e atualiza seu próprio estado.

```math
h_v^{(k+1)} = \text{UPDATE}\left(h_v^{(k)}, \text{AGGREGATE}\left(\{h_u^{(k)} : u \in \text{neighbors}(v)\}\right)\right)
```

Na forma mais simples, AGGREGATE = média, e UPDATE = transformação linear + ativação:

```math
h_v^{(k+1)} = \sigma\left(W \cdot \text{mean}\left(\{h_u^{(k)} : u \in \text{neighbors}(v)\}\right)\right)
```

Isso é multiplicação de matrizes disfarçada. Se $H$ é a matriz de todas as features dos nós e $A$ é a matriz de adjacência:

```math
H^{(k+1)} = \sigma\left(A_{\text{norm}} H^{(k)} W\right)
```

onde $A_{\text{norm}}$ é a matriz de adjacência normalizada (cada linha soma 1).

Uma rodada de passagem de mensagens permite que cada nó "veja" seus vizinhos imediatos. Duas rodadas permitem que ele veja vizinhos dos vizinhos. $K$ rodadas dão a cada nó informação de sua vizinhança de $K$ saltos ($K$-hop).

```mermaid
graph LR
    subgraph "Rodada 0"
        A0["Nó A: [1,0]"]
        B0["Nó B: [0,1]"]
        C0["Nó C: [1,1]"]
    end
    subgraph "Rodada 1 (agrega vizinhos)"
        A1["Nó A: avg(B,C) = [0.5, 1.0]"]
        B1["Nó B: avg(A,C) = [1.0, 0.5]"]
        C1["Nó C: avg(A,B) = [0.5, 0.5]"]
    end
    A0 --> A1
    B0 --> A1
    C0 --> A1
    A0 --> B1
    C0 --> B1
    A0 --> C1
    B0 --> C1
```

### Conceitos e aplicações em ML

| Conceito | Aplicação em ML |
|---|---|
| Matriz de adjacência | Representação de entrada de GNN |
| Laplaciana do grafo | Clusterização espectral, detecção de comunidades |
| BFS/DFS | Travessia em grafo de conhecimento, busca de caminhos |
| Distribuição de graus | Importância de nó, engenharia de features |
| Passagem de mensagens | Camadas de GNN (GCN, GAT, GraphSAGE) |
| Autovalores de L | Detecção de comunidades, particionamento de grafos |
| Clusterização espectral | Agrupamento não supervisionado de nós |
| PageRank | Importância de nó, busca na web |

```figure
graph-degree-distribution
```

## Construa na prática

### Passo 1: Classe Graph do zero

```python
class Graph:
    def __init__(self, n_nodes, directed=False):
        self.n = n_nodes
        self.directed = directed
        self.adj = {i: {} for i in range(n_nodes)}

    def add_edge(self, u, v, weight=1.0):
        self.adj[u][v] = weight
        if not self.directed:
            self.adj[v][u] = weight

    def neighbors(self, node):
        return list(self.adj[node].keys())

    def degree(self, node):
        return len(self.adj[node])

    def weighted_degree(self, node):
        return sum(self.adj[node].values())

    def adjacency_matrix(self):
        import numpy as np
        A = np.zeros((self.n, self.n))
        for u in range(self.n):
            for v, w in self.adj[u].items():
                A[u][v] = w
        return A

    def degree_matrix(self):
        import numpy as np
        D = np.zeros((self.n, self.n))
        for i in range(self.n):
            D[i][i] = self.weighted_degree(i)
        return D

    def laplacian(self):
        return self.degree_matrix() - self.adjacency_matrix()
```

A lista de adjacência (`self.adj`) armazena vizinhos de forma eficiente. A conversão para matriz de adjacência usa numpy porque todas as operações espectrais precisam dela.

### Passo 2: BFS e DFS

```python
from collections import deque

def bfs(graph, start):
    visited = set()
    order = []
    distances = {}
    queue = deque([(start, 0)])
    visited.add(start)
    while queue:
        node, dist = queue.popleft()
        order.append(node)
        distances[node] = dist
        for neighbor in graph.neighbors(node):
            if neighbor not in visited:
                visited.add(neighbor)
                queue.append((neighbor, dist + 1))
    return order, distances


def dfs(graph, start):
    visited = set()
    order = []
    stack = [start]
    while stack:
        node = stack.pop()
        if node in visited:
            continue
        visited.add(node)
        order.append(node)
        for neighbor in reversed(graph.neighbors(node)):
            if neighbor not in visited:
                stack.append(neighbor)
    return order
```

A BFS usa uma `deque` (fila de duas pontas) para `popleft` em $O(1)$. A DFS usa uma lista como pilha. Ambas visitam cada nó exatamente uma vez — tempo $O(V + E)$.

### Passo 3: Componentes conexos e autovalores da Laplaciana

```python
def connected_components(graph):
    visited = set()
    components = []
    for node in range(graph.n):
        if node not in visited:
            order, _ = bfs(graph, node)
            visited.update(order)
            components.append(order)
    return components


def laplacian_eigenvalues(graph):
    import numpy as np
    L = graph.laplacian()
    eigenvalues = np.linalg.eigvalsh(L)
    return eigenvalues
```

`eigvalsh` é para matrizes simétricas — a Laplaciana é sempre simétrica para grafos não direcionados. Ela retorna os autovalores em ordem crescente. Conte os zeros para encontrar o número de componentes conexos.

### Passo 4: Clusterização espectral

```python
def spectral_clustering(graph, k=2):
    import numpy as np
    L = graph.laplacian()
    eigenvalues, eigenvectors = np.linalg.eigh(L)
    features = eigenvectors[:, 1:k+1]

    labels = np.zeros(graph.n, dtype=int)
    for i in range(graph.n):
        if features[i, 0] >= 0:
            labels[i] = 0
        else:
            labels[i] = 1
    return labels
```

Para $k=2$, o sinal do vetor de Fiedler divide o grafo em dois clusters. Para $k>2$, você executaria $k$-means nos primeiros $k$ autovetores (excluindo o autovetor trivial todo de uns).

### Passo 5: Passagem de mensagens

```python
def message_passing(graph, features, weight_matrix):
    import numpy as np
    A = graph.adjacency_matrix()
    row_sums = A.sum(axis=1, keepdims=True)
    row_sums[row_sums == 0] = 1
    A_norm = A / row_sums
    aggregated = A_norm @ features
    output = aggregated @ weight_matrix
    return output
```

Esta é uma rodada de passagem de mensagens em GNN. As novas features de cada nó são a média ponderada das features de seus vizinhos, transformada pela matriz de pesos. Empilhe várias rodadas para propagar informação mais longe.

## Use na prática

Com networkx e numpy, as mesmas operações são de uma linha:

```python
import networkx as nx
import numpy as np

G = nx.karate_club_graph()

A = nx.adjacency_matrix(G).toarray()
L = nx.laplacian_matrix(G).toarray()

eigenvalues = np.linalg.eigvalsh(L.astype(float))
print(f"Smallest eigenvalues: {eigenvalues[:5]}")
print(f"Connected components: {nx.number_connected_components(G)}")

communities = nx.community.greedy_modularity_communities(G)
print(f"Communities found: {len(communities)}")

pr = nx.pagerank(G)
top_nodes = sorted(pr.items(), key=lambda x: x[1], reverse=True)[:5]
print(f"Top 5 PageRank nodes: {top_nodes}")
```

O `networkx` lida com grafos de qualquer tamanho com backends C otimizados. Use-o em produção. Use sua implementação do zero para entender o que ele faz.

### Análise espectral com numpy

```python
import numpy as np

A = np.array([
    [0, 1, 1, 0, 0],
    [1, 0, 1, 0, 0],
    [1, 1, 0, 1, 0],
    [0, 0, 1, 0, 1],
    [0, 0, 0, 1, 0]
])

D = np.diag(A.sum(axis=1))
L = D - A

eigenvalues, eigenvectors = np.linalg.eigh(L)
print(f"Eigenvalues: {np.round(eigenvalues, 4)}")
print(f"Fiedler value: {eigenvalues[1]:.4f}")
print(f"Fiedler vector: {np.round(eigenvectors[:, 1], 4)}")

fiedler = eigenvectors[:, 1]
group_a = np.where(fiedler >= 0)[0]
group_b = np.where(fiedler < 0)[0]
print(f"Cluster A: {group_a}")
print(f"Cluster B: {group_b}")
```

O vetor de Fiedler faz o trabalho pesado. Entradas positivas em um cluster, negativas no outro. Nenhuma otimização iterativa necessária — apenas uma decomposição em autovalores.

## Entregue

Esta lição produz:
- `outputs/skill-graph-analysis.md` -- uma referência de habilidade para analisar dados estruturados em grafos

## Conexões

| Conceito | Onde aparece |
|---|---|
| Matriz de adjacência | Entrada de GCN, GAT, GraphSAGE |
| Laplaciana | Clusterização espectral, filtros ChebNet |
| BFS | Travessia em grafo de conhecimento, consultas de caminho mais curto |
| Passagem de mensagens | Toda camada GNN, passagem de mensagens neural |
| Gap espectral | Conectividade do grafo, tempo de mistura de passeios aleatórios |
| Distribuição de graus | Redes lei de potência, engenharia de features de nó |
| Componentes conexos | Pré-processamento, tratamento de grafos desconexos |
| PageRank | Ranqueamento de importância de nós, inicialização de atenção |

As GNNs merecem menção especial. A operação de convolução em grafo na GCN (Kipf & Welling, 2017) usa a matriz de adjacência com autolaços (self-loops) adicionados, $\hat{A} = A + I$:

```math
H^{(l+1)} = \sigma\left(\hat{D}^{-1/2} \hat{A} \hat{D}^{-1/2} H^{(l)} W^{(l)}\right)
```

onde $\hat{A} = A + I$ (adjacência mais autolaços) e $\hat{D}$ é a matriz de graus de $\hat{A}$. Os autolaços garantem que cada nó inclua suas próprias features durante a agregação. Isso é exatamente passagem de mensagens com normalização simétrica. $\hat{D}^{-1/2} \hat{A} \hat{D}^{-1/2}$ é a matriz de adjacência normalizada. A Laplaciana aparece porque essa normalização está relacionada a $L_{\text{sym}} = I - D^{-1/2} A D^{-1/2}$. Entender a Laplaciana significa entender por que as GCNs funcionam.

## Exercícios

1. **Implementar PageRank do zero.** Comece com pontuações uniformes. A cada passo: `score(v) = (1-d)/n + d * sum(score(u)/out_degree(u))` para todo `u` apontando para `v`. Use `d=0.85`. Execute até a convergência (mudança < 1e-6). Teste em um pequeno grafo web.

2. **Encontrar comunidades usando clusterização espectral.** Crie um grafo com dois clusters claramente separados (ex.: dois cliques conectados por uma única aresta). Execute a clusterização espectral e verifique que ela encontra a divisão certa. O que acontece conforme você adiciona mais arestas entre os clusters?

3. **Implementar o algoritmo de Dijkstra** para caminhos mais curtos em grafos ponderados. Compare os resultados com a BFS no mesmo grafo com pesos uniformes.

4. **Construir uma rede de passagem de mensagens de 2 camadas.** Aplique passagem de mensagens duas vezes com matrizes de pesos diferentes. Mostre que após 2 rodadas, cada nó tem informação de sua vizinhança de 2 saltos (2-hop).

5. **Analisar um grafo do mundo real.** Use o grafo Karate Club (34 nós, 78 arestas). Calcule a distribuição de graus, os autovalores da Laplaciana e a clusterização espectral. Compare o resultado da clusterização espectral com a divisão real conhecida (ground truth).

### Dicas

**Exercício 1.** Use a fórmula do exercício. Um nó sem arestas de saída deve dividir sua pontuação igualmente entre todos os nós, ou o total cai abaixo de 1. Verifique que as pontuações somam 1 após cada passo e compare seu resultado com `pagerank(graph)`.

**Exercício 2.** Construa dois cliques com `add_edge`, conecte-os com uma aresta e chame `spectral_clustering(graph, k=2)`. Verifique que cada clique recebe um rótulo. Conforme você adiciona arestas cruzadas, imprima o segundo menor autovalor de `laplacian()`, que cresce à medida que os dois grupos se unem.

**Exercício 3.** Mantenha uma fila de prioridade com `heapq` e sempre expanda o nó com a menor distância conhecida. Faça todo peso igual a 1 e verifique que cada distância de Dijkstra é igual à camada da BFS daquele nó em `bfs(graph, start)`.

**Exercício 4.** Use a matriz identidade como `features`, para que cada coluna marque um nó, e aplique `message_passing` duas vezes. Então as entradas não nulas na linha do nó $v$ mostram quais nós alcançaram $v$. Compare esse conjunto com os nós dentro da distância 2 a partir de uma busca em largura.

**Exercício 5.** `networkx.karate_club_graph()` fornece a lista de arestas e o ground truth no atributo de nó `club`. Copie as arestas para um `Graph` e verifique que ele tem 34 nós e 78 arestas. Compare os rótulos de `spectral_clustering` com os valores de `club`, permitindo que os dois nomes de rótulo sejam trocados.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Grafo | "Nós e arestas" | Uma estrutura matemática $G=(V,E)$ que codifica relações aos pares |
| Matriz de adjacência | "A tabela de conexões" | Uma matriz $n \times n$ onde $A[i][j] = 1$ se os nós $i$ e $j$ estiverem conectados |
| Grau (Degree) | "Quão conectado um nó é" | O número de arestas que tocam um nó |
| Laplaciana | "D menos A" | $L = D - A$, a matriz cujos autovalores revelam a estrutura do grafo |
| Valor de Fiedler | "A conectividade algébrica" | O menor autovalor não nulo de $L$, medindo quão bem conectado o grafo é |
| BFS | "Busca nível por nível" | Travessia que visita todos os vizinhos antes de ir mais fundo; encontra caminhos mais curtos |
| DFS | "Ir fundo primeiro" | Travessia que segue um caminho até o fim antes de retroceder |
| Passagem de mensagens | "Nós conversam com vizinhos" | Cada nó agrega informação de seus vizinhos; o núcleo das GNNs |
| Clusterização espectral | "Agrupar por autovetores" | Particionar um grafo usando autovetores de sua Laplaciana |
| Componente conexo | "Uma parte separada" | Um subgrafo maximal onde todo nó consegue alcançar qualquer outro nó |

## Leitura complementar

- **Kipf & Welling (2017)** -- "Semi-Supervised Classification with Graph Convolutional Networks." O artigo que lançou as GNNs modernas. Mostra que convoluções espectrais em grafos se simplificam para passagem de mensagens.
- **Spielman (2012)** -- Notas de aula "Spectral Graph Theory". A introdução definitiva a Laplacianas, gaps espectrais e particionamento de grafos.
- **Hamilton (2020)** -- "Graph Representation Learning." Livro que cobre GNNs dos fundamentos às aplicações.
- **Bronstein et al. (2021)** -- "Geometric Deep Learning: Grids, Groups, Graphs, Geodesics, and Gauges." O artigo unificador da área.
- **Veličković et al. (2018)** -- "Graph Attention Networks." Estende a passagem de mensagens com mecanismos de atenção.
