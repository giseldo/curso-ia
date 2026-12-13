# Normas e Distâncias

> Sua função de distância define o que "semelhante" significa. Escolha errado e tudo o que vem depois quebra.

**Tipo:** Construção (Build)
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1, Lições 01 (Intuição de Álgebra Linear), 02 (Vetores, Matrizes e Operações)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar do zero as funções de distância L1, L2, cosseno, Mahalanobis, Jaccard e de edição (edit distance)
- Selecionar a métrica de distância apropriada para uma tarefa de ML e explicar por que alternativas falham
- Conectar as normas L1 e L2 à regularização LASSO e Ridge e às suas regiões geométricas de restrição
- Demonstrar como o mesmo conjunto de dados produz vizinhos mais próximos diferentes sob métricas diferentes

## O problema

Você tem dois vetores. Talvez sejam embeddings de palavras. Talvez sejam perfis de usuários. Talvez sejam arrays de pixels. Você precisa saber: quão próximos eles estão?

A resposta depende inteiramente de qual função de distância você escolher. Dois pontos de dados podem ser vizinhos mais próximos sob uma métrica e estar distantes sob outra. Seu classificador KNN, seu motor de recomendação, seu banco de dados vetorial, seu algoritmo de clusterização, sua função de perda — todos eles dependem dessa escolha. Erre na escolha e seu modelo otimiza para a coisa errada.

Não existe uma melhor distância universal. L2 funciona para dados espaciais. Similaridade do cosseno domina em PLN. Jaccard lida com conjuntos. Distância de edição lida com strings. Mahalanobis considera correlações. Wasserstein move massa de probabilidade. Cada uma codifica uma suposição diferente sobre o que "semelhante" significa.

Esta lição constrói do zero todas as principais funções de distância, mostra quando cada uma é a ferramenta certa e demonstra como os mesmos dados produzem vizinhos mais próximos completamente diferentes dependendo de qual métrica você usa.

## O conceito

### Normas: medindo a magnitude de vetores

Uma norma mede o "tamanho" de um vetor. Toda função de distância entre dois vetores pode ser escrita como a norma de sua diferença: $d(a, b) = \lVert a - b \rVert$. Portanto, entender normas é entender distâncias.

### Norma L1 (distância de Manhattan)

A norma L1 soma os valores absolutos de todos os componentes.

```math
\lVert x \rVert_1 = |x_1| + |x_2| + \cdots + |x_n|
```

É chamada de distância de Manhattan porque mede o quanto você anda em uma grade urbana onde só pode se mover ao longo dos eixos. Sem diagonais.

```
Ponto A = (1, 1)
Ponto B = (4, 5)

Distância L1 = |4-1| + |5-1| = 3 + 4 = 7

Em uma grade, você anda 3 quarteirões para o leste e 4 quarteirões para o norte.
```

Quando usar L1:
- Dados esparsos de alta dimensão (features de texto, codificações one-hot)
- Quando você quer robustez a outliers (uma única diferença enorme não domina)
- Problemas de seleção de features (a regularização L1 promove esparsidade)

Conexão com a regularização L1 (Lasso): adicionar $\lVert w \rVert_1$ à sua função de perda penaliza a soma dos valores absolutos dos pesos. Isso empurra pesos pequenos exatamente para zero, realizando seleção automática de features. A penalidade L1 cria regiões de restrição em forma de losango no espaço de pesos, e os cantos dos losangos ficam sobre os eixos onde alguns pesos são zero.

Conexão com funções de perda: o Erro Absoluto Médio (MAE) é a distância L1 média entre predições e alvos. Ele penaliza todos os erros linearmente, tornando-se robusto a outliers em comparação ao MSE.

### Norma L2 (distância Euclidiana)

A norma L2 é a distância em linha reta. Raiz quadrada da soma dos componentes ao quadrado.

```math
\lVert x \rVert_2 = \sqrt{x_1^2 + x_2^2 + \cdots + x_n^2}
```

Esta é a distância que você aprendeu na aula de geometria. Pitágoras em $n$ dimensões.

```
Ponto A = (1, 1)
Ponto B = (4, 5)

Distância L2 = sqrt((4-1)^2 + (5-1)^2) = sqrt(9 + 16) = sqrt(25) = 5.0

A linha reta, cortando diagonalmente pela grade.
```

Quando usar L2:
- Dados contínuos de baixa a média dimensão
- Quando as escalas das features são comparáveis
- Distâncias físicas (dados espaciais, leituras de sensores)
- Similaridade de imagem no nível de pixel

Conexão com a regularização L2 (Ridge): adicionar $\lVert w \rVert_2^2$ à sua função de perda penaliza pesos grandes. Ao contrário da L1, ela não empurra pesos para zero. Ela encolhe todos os pesos em direção a zero proporcionalmente. A penalidade L2 cria regiões de restrição circulares, então não há cantos sobre os eixos. Os pesos ficam pequenos, mas raramente exatamente zero.

Conexão com funções de perda: o Erro Quadrático Médio (MSE) é a média das distâncias L2 ao quadrado. Elevar ao quadrado penaliza erros grandes muito mais fortemente do que erros pequenos.

```math
\begin{aligned}
\text{MAE (perda L1):} \quad & |y - \hat{y}| && \text{Penalidade linear. Robusta a outliers.} \\
\text{MSE (perda L2):} \quad & (y - \hat{y})^2 && \text{Penalidade quadrática. Sensível a outliers.}
\end{aligned}
```

### Normas Lp: a família geral

L1 e L2 são casos especiais da norma Lp:

```math
\lVert x \rVert_p = (|x_1|^p + |x_2|^p + \cdots + |x_n|^p)^{1/p}
```

Diferentes valores de $p$ produzem diferentes formatos de "bolas unitárias" (o conjunto de todos os pontos a uma distância no máximo 1 da origem; as formas abaixo são suas fronteiras):

```
p=1:    Forma de losango        (cantos nos eixos)
p=2:    Círculo/esfera          (a bola redonda usual)
p=3:    Superelipse             (quadrado arredondado)
p=inf:  Quadrado/hipercubo      (lados planos ao longo dos eixos)
```

### Norma L-infinito (distância de Chebyshev)

Conforme $p$ se aproxima do infinito, a norma Lp converge para o componente absoluto máximo.

```math
\lVert x \rVert_\infty = \max(|x_1|, |x_2|, \ldots, |x_n|)
```

A distância entre dois pontos é determinada pela única dimensão em que eles mais diferem. Todas as outras dimensões são ignoradas.

```math
\begin{aligned}
\text{Ponto } A &= (1, 1) \\
\text{Ponto } B &= (4, 5) \\[6pt]
\text{Distância } L_\infty &= \max(|4-1|, |5-1|) = \max(3, 4) = 4
\end{aligned}
```

Quando usar L-infinito:
- Quando o desvio no pior caso em qualquer dimensão individual importa
- Tabuleiros de jogos (um rei no xadrez se move em L-infinito: um passo em qualquer direção custa 1)
- Tolerâncias de fabricação (cada dimensão deve estar dentro da especificação)

### Similaridade do cosseno e distância do cosseno

A similaridade do cosseno mede o ângulo entre dois vetores, ignorando suas magnitudes.

```math
\text{cos\_sim}(a, b) = \frac{a \cdot b}{\lVert a \rVert_2 \, \lVert b \rVert_2}
```

Ela varia de -1 (direções opostas) a +1 (mesma direção). Vetores perpendiculares têm similaridade do cosseno 0.

A distância do cosseno a converte em uma distância: `cosine_distance = 1 - cosine_similarity`. Isso varia de 0 (direção idêntica) a 2 (direção oposta).

```math
\begin{aligned}
& a = (1, 0) \qquad b = (1, 1) \\[6pt]
& \text{cos\_sim} = \frac{1 \cdot 1 + 0 \cdot 1}{1 \cdot \sqrt{2}} = \frac{1}{\sqrt{2}} = 0.707 \\
& \text{cos\_dist} = 1 - 0.707 = 0.293
\end{aligned}
```

Por que o cosseno domina em PLN e embeddings: em texto, o comprimento do documento não deveria afetar a similaridade. Um documento sobre gatos que tem o dobro do tamanho de outro documento sobre gatos ainda deve ser "semelhante". A similaridade do cosseno ignora a magnitude (comprimento) e só se importa com a direção. Dois documentos com a mesma distribuição de palavras, mas comprimentos diferentes, apontam na mesma direção e obtêm similaridade do cosseno 1.0.

Quando usar similaridade do cosseno:
- Similaridade de texto (vetores TF-IDF, embeddings de palavras, embeddings de frases)
- Qualquer domínio onde a magnitude é ruído e a direção é sinal
- Sistemas de recomendação (vetores de preferência do usuário)
- Busca por embeddings (bancos de dados vetoriais quase sempre usam cosseno ou produto escalar)

### Similaridade por produto escalar vs similaridade do cosseno

O produto escalar de dois vetores é:

```math
\begin{aligned}
a \cdot b &= a_1 b_1 + a_2 b_2 + \cdots + a_n b_n \\
&= \lVert a \rVert \, \lVert b \rVert \cos(\text{angle})
\end{aligned}
```

A similaridade do cosseno é o produto escalar normalizado por ambas as magnitudes. Quando ambos os vetores já estão normalizados para norma unitária (magnitude = 1), o produto escalar e a similaridade do cosseno são idênticos.

```math
\text{If } \lVert a \rVert = 1 \text{ and } \lVert b \rVert = 1: \quad a \cdot b = \cos(\text{angle between } a \text{ and } b)
```

Quando eles diferem: o produto escalar inclui informação de magnitude. Um vetor com magnitude maior recebe uma pontuação de produto escalar maior. Isso importa em alguns sistemas de recuperação onde você quer que itens "populares" fiquem melhor ranqueados. A magnitude atua como um sinal implícito de qualidade ou importância.

```
a = (3, 0)    b = (1, 0)    c = (0, 1)

dot(a, b) = 3     dot(a, c) = 0
cos(a, b) = 1.0   cos(a, c) = 0.0

Ambos concordam na direção, mas o produto escalar também reflete a magnitude.
```

Na prática:
- Use similaridade do cosseno quando quiser similaridade puramente direcional
- Use produto escalar quando as magnitudes carregarem informação significativa
- Muitos bancos de dados vetoriais (Pinecone, Weaviate, Qdrant) permitem escolher entre eles
- Se seus embeddings forem normalizados em L2, a escolha não faz diferença

### Distância de Mahalanobis

A distância Euclidiana trata todas as dimensões igualmente. Mas se suas features forem correlacionadas ou tiverem escalas diferentes, L2 dá resultados enganosos.

A distância de Mahalanobis considera a estrutura de covariância dos dados.

```math
d_M(x, y) = \sqrt{(x - y)^T S^{-1} (x - y)}
```

onde $S$ é a matriz de covariância dos dados.

Intuitivamente: a distância de Mahalanobis primeiro descorrelaciona e normaliza os dados (branqueamento / whitening), depois calcula a distância L2 nesse espaço transformado. Se $S$ for a matriz identidade (features não correlacionadas e de variância unitária), a distância de Mahalanobis reduz-se à distância Euclidiana.

```
Exemplo: altura e peso são correlacionados.
Alguém com 1,88 m e 82 kg não é incomum.
Alguém com 1,52 m e 82 kg é incomum.

A distância Euclidiana pode dizer que ambos estão igualmente longe da média.
A distância de Mahalanobis identifica corretamente o segundo como um outlier
porque leva em conta a correlação entre altura e peso.
```

Quando usar a distância de Mahalanobis:
- Detecção de outliers (pontos com grande distância de Mahalanobis da média são outliers)
- Classificação quando as features têm escalas e correlações diferentes
- Quando você tem dados suficientes para estimar uma matriz de covariância confiável
- Controle de qualidade na indústria (monitoramento multivariado de processos)

### Similaridade de Jaccard (para conjuntos)

A similaridade de Jaccard mede a sobreposição entre dois conjuntos.

```math
J(A, B) = \frac{|A \cap B|}{|A \cup B|}
```

Ela varia de 0 (sem sobreposição) a 1 (conjuntos idênticos). Distância de Jaccard = 1 - similaridade de Jaccard.

```
A = {cat, dog, fish}
B = {cat, bird, fish, snake}

Interseção = {cat, fish}                 tamanho = 2
União = {cat, dog, fish, bird, snake}    tamanho = 5

Similaridade de Jaccard = 2/5 = 0.4
Distância de Jaccard = 0.6
```

Quando usar Jaccard:
- Comparar conjuntos de tags, categorias ou features
- Similaridade de documentos baseada na presença de palavras (não na frequência)
- Detecção de quase-duplicatas (aproximação MinHash de Jaccard)
- Comparar vetores de features binárias (dados de presença/ausência)
- Avaliar modelos de segmentação (Intersection over Union = Jaccard)

### Distância de edição (Distância de Levenshtein)

A distância de edição conta o número mínimo de operações de um único caractere necessárias para transformar uma string em outra. As operações são: inserir, deletar ou substituir.

```
"kitten" -> "sitting"

kitten -> sitten  (substitui k -> s)
sitten -> sittin  (substitui e -> i)
sittin -> sitting (insere g)

Distância de edição = 3
```

Calculada usando programação dinâmica. Preencha uma matriz onde a entrada $(i, j)$ é a distância de edição entre os primeiros $i$ caracteres da string A e os primeiros $j$ caracteres da string B.

```
        ""  s  i  t  t  i  n  g
    ""   0  1  2  3  4  5  6  7
    k    1  1  2  3  4  5  6  7
    i    2  2  1  2  3  4  5  6
    t    3  3  2  1  2  3  4  5
    t    4  4  3  2  1  2  3  4
    e    5  5  4  3  2  2  3  4
    n    6  6  5  4  3  3  2  3
```

Quando usar distância de edição:
- Verificação e correção ortográfica
- Alinhamento de sequências de DNA (com operações ponderadas)
- Correspondência aproximada de strings (fuzzy string matching)
- Deduplicação de dados de texto bagunçados

### Divergência KL (não é uma distância, mas é usada como uma)

A divergência KL mede o quanto uma distribuição de probabilidade difere de outra. Abordada na Lição 09, mas pertence a esta discussão porque as pessoas a usam como uma "distância", apesar de ela não ser uma.

```math
D_{KL}(P \,\|\, Q) = \sum_x p(x) \log\frac{p(x)}{q(x)}
```

Propriedade crítica: a divergência KL NÃO é simétrica.

```math
D_{KL}(P \,\|\, Q) \ne D_{KL}(Q \,\|\, P)
```

Isso significa que ela falha no requisito básico de uma métrica de distância. Ela também não satisfaz a desigualdade triangular. É uma divergência, não uma distância.

A KL direta $(D_{KL}(P \Vert Q))$ busca a média ("mean-seeking"): $Q$ tenta cobrir todos os modos de $P$.
A KL reversa $(D_{KL}(Q \Vert P))$ busca o modo ("mode-seeking"): $Q$ foca em um único modo de $P$.

Onde você vê divergência KL:
- VAEs (o termo KL na ELBO empurra a distribuição latente em direção a uma priori)
- Destilação de conhecimento (o aluno tenta igualar a distribuição do professor)
- RLHF (a penalidade KL mantém o modelo ajustado próximo ao modelo base)
- Métodos de gradiente de política (restringindo atualizações de política)

### Distância de Wasserstein (Earth Mover's Distance)

A distância de Wasserstein mede o "trabalho" mínimo necessário para transformar uma distribuição de probabilidade em outra. Pense assim: se uma distribuição é um monte de terra e a outra é um buraco, quanta terra você precisa mover e por qual distância?

```math
W(P, Q) = \inf_{\gamma} \mathbb{E}[d(x, y)] \quad \text{(sobre todos os planos de transporte } \gamma\text{)}
```

Para distribuições 1D, ela se simplifica para a integral da diferença absoluta das funções de distribuição acumulada (CDFs):

```math
W_1(P, Q) = \int |\text{CDF}_P(x) - \text{CDF}_Q(x)| \, dx
```

Por que Wasserstein importa:
- É uma métrica verdadeira (simétrica, satisfaz a desigualdade triangular)
- Fornece gradientes mesmo quando as distribuições não se sobrepõem (a divergência KL vai para o infinito)
- Essa propriedade a tornou central para as Wasserstein GANs (WGANs), que resolveram a instabilidade de treinamento das GANs originais

```
Distribuições sem sobreposição:

P: [1, 0, 0, 0, 0]    Q: [0, 0, 0, 0, 1]

Divergência KL: infinito (log de zero)
Wasserstein: 4 (mover toda a massa por 4 compartimentos)

Wasserstein fornece um gradiente significativo. KL não.
```

Quando usar Wasserstein:
- Treinamento de GANs (WGAN, WGAN-GP)
- Comparação de distribuições que podem não se sobrepor
- Problemas de transporte ótimo
- Recuperação de imagens (comparação de histogramas de cores)

### Por que tarefas diferentes precisam de distâncias diferentes

| Tarefa | Melhor distância | Por quê |
|---|---|---|
| Similaridade de texto | Cosseno | Magnitude é ruído, direção é significado |
| Comparação de pixels de imagem | L2 | Relações espaciais importam, features têm escala comparável |
| Features esparsas de alta dim. | L1 | Robusta, não amplifica diferenças grandes e raras |
| Sobreposição de conjuntos (tags, categorias) | Jaccard | Dados são naturalmente conjuntos, não vetores |
| Correspondência de strings | Distância de edição | Operações mapeiam para a intuição humana de edição |
| Detecção de outliers | Mahalanobis | Considera correlações e escalas das features |
| Comparar distribuições | Divergência KL | Mede informação perdida ao usar $Q$ em vez de $P$ |
| Treinamento de GANs | Wasserstein | Fornece gradientes mesmo quando distribuições não se sobrepõem |
| Embeddings (banco vetorial) | Cosseno ou produto escalar | Embeddings são treinados para codificar significado na direção |
| Recomendação | Produto escalar | Magnitude pode codificar popularidade ou confiança |
| Sequências de DNA | Distância de edição ponderada | Custos de substituição variam por par de nucleotídeos |
| Controle de qualidade industrial | L-infinito | O desvio no pior caso em qualquer dimensão importa |

### Conexão com funções de perda

Funções de perda são funções de distância aplicadas a predições versus alvos.

```
Função de perda     Distância usada        Comportamento
MSE                 L2 ao quadrado         Penaliza erros grandes fortemente
MAE                 L1                     Penaliza todos os erros igualmente
Perda de Huber      L1 para erros grandes, O melhor dos dois: robusta a outliers,
                    L2 para erros pequenos gradiente suave perto de zero
Entropia cruzada    Divergência KL         Mede incompatibilidade de distribuições
Hinge loss          max(0, margin - d)     Só penaliza abaixo da margem
Triplet loss        L2 (tipicamente)       Aproxima positivos, afasta negativos
Contrastive loss    L2                     Pares semelhantes próximos, pares
                                           diferentes além da margem
```

### Conexão com regularização

A regularização adiciona uma penalidade de norma sobre os pesos à função de perda.

```
Regularização L1 (Lasso):    loss + lambda * ||w||_1
  -> Pesos esparsos. Alguns pesos se tornam exatamente zero.
  -> Seleção automática de features.
  -> A solução tem cantos (não diferenciável em zero).

Regularização L2 (Ridge):    loss + lambda * ||w||_2^2
  -> Pesos pequenos. Todos os pesos encolhem em direção a zero.
  -> Sem seleção de features (nada vai exatamente para zero).
  -> Solução suave em toda parte.

Elastic Net:                 loss + lambda_1 * ||w||_1 + lambda_2 * ||w||_2^2
  -> Combina a esparsidade da L1 com a estabilidade da L2.
  -> Grupos de features correlacionadas são mantidos ou descartados juntos.
```

Por que a L1 produz esparsidade, mas a L2 não: imagine a região de restrição no espaço de pesos 2D. L1 é um losango, L2 é um círculo. As curvas de nível da função de perda (elipses) têm maior probabilidade de tocar o losango em um canto, onde um peso é zero. Elas tocam o círculo em um ponto suave, onde ambos os pesos são diferentes de zero.

### Busca pelo vizinho mais próximo (Nearest Neighbor Search)

Toda função de distância implica um problema de busca pelo vizinho mais próximo: dado um ponto de consulta, encontre os pontos mais próximos em um conjunto de dados.

A busca exata pelo vizinho mais próximo é $O(n \cdot d)$ por consulta em um conjunto de dados de $n$ pontos com $d$ dimensões. Para grandes conjuntos de dados, isso é lento demais.

Algoritmos de Vizinho Mais Próximo Aproximado (ANN) trocam uma pequena quantidade de precisão por enormes ganhos de velocidade:

```
Algoritmo         Abordagem                        Usado por
KD-trees          Partição alinhada aos eixos      scikit-learn (baixa dim.)
Ball trees        Hiperesferas aninhadas           scikit-learn (média dim.)
LSH               Projeções de hash aleatórias     Detecção de quase-duplicatas
HNSW              Grafo navegável hierárquico      FAISS, Qdrant, Weaviate
                  de pequeno mundo
IVF               Índice invertido com busca       FAISS (escala de bilhões)
                  baseada em clusters
Product quant.    Comprime vetores, busca em       FAISS (memória restrita)
                  espaço comprimido
```

HNSW (Hierarchical Navigable Small World) é o algoritmo dominante em bancos de dados vetoriais modernos. Ele constrói um grafo multicamadas onde cada nó se conecta aos seus vizinhos mais próximos aproximados. A busca começa na camada superior (esparsa, saltos longos) e desce até a camada inferior (densa, saltos curtos).

```figure
norm-unit-balls
```

## Construa na prática

### Passo 1: Todas as funções de norma e distância

Veja `code/distances.py` para a implementação completa. Cada função é construída do zero usando apenas matemática básica de Python. O arquivo `code/distances.ts` é uma versão em TypeScript com as mesmas funções e demonstrações.

### Passo 2: Mesmos dados, distâncias diferentes, vizinhos diferentes

A demonstração em `distances.py` cria um conjunto de dados, escolhe um ponto de consulta e mostra como o vizinho mais próximo muda dependendo da métrica de distância. O ponto que é "mais próximo" sob L1 pode não ser o mais próximo sob L2 ou cosseno.

### Passo 3: Busca por similaridade de embeddings

O código inclui uma busca simulada por similaridade de embeddings que encontra os "documentos" mais semelhantes a uma consulta usando similaridade do cosseno vs distância L2, mostrando que os rankings podem diferir.

## Use na prática

O uso prático mais comum: encontrar itens semelhantes em um banco de dados vetorial.

```python
import numpy as np

def cosine_similarity_matrix(X):
    norms = np.linalg.norm(X, axis=1, keepdims=True)
    norms = np.where(norms == 0, 1, norms)
    X_normalized = X / norms
    return X_normalized @ X_normalized.T

embeddings = np.random.randn(1000, 768)

sim_matrix = cosine_similarity_matrix(embeddings)

query_idx = 0
similarities = sim_matrix[query_idx]
top_k = np.argsort(similarities)[::-1][1:6]
print(f"Top 5 most similar to item 0: {top_k}")
print(f"Similarities: {similarities[top_k]}")
```

Quando você chama `model.encode(text)` e depois pesquisa em um banco de dados vetorial, é isso que acontece por baixo dos panos. O modelo de embedding mapeia texto para vetores. O banco de dados vetorial calcula a similaridade do cosseno (ou produto escalar) entre seu vetor de consulta e cada vetor armazenado, usando algoritmos de ANN para evitar verificar todos eles.

## Exercícios

1. Calcule as distâncias L1, L2 e L-infinito entre (1, 2, 3) e (4, 0, 6). Verifique que $L_\infty \le L_2 \le L_1$ sempre vale para qualquer par de pontos. Prove por que essa ordenação é garantida.

2. Crie dois vetores onde a similaridade do cosseno é alta (> 0.9), mas a distância L2 é grande (> 10). Explique geometricamente o que está acontecendo. Depois crie dois vetores onde a similaridade do cosseno é baixa (< 0.3), mas a distância L2 é pequena (< 0.5).

3. Implemente uma função que receba um conjunto de dados e um ponto de consulta e retorne o vizinho mais próximo sob as distâncias L1, L2, cosseno e Mahalanobis. Encontre um conjunto de dados onde todas as quatro discordem sobre qual ponto é o mais próximo.

4. Calcule a distância de Wasserstein entre [0.5, 0.5, 0, 0] e [0, 0, 0.5, 0.5] à mão usando o método da CDF. Depois calcule entre [0.25, 0.25, 0.25, 0.25] e [0, 0, 0.5, 0.5]. Qual é maior e por quê?

5. Implemente MinHash para similaridade de Jaccard aproximada. Gere 100 conjuntos aleatórios, calcule o Jaccard exato para todos os pares e compare com a aproximação MinHash usando 50, 100 e 200 funções de hash. Plote o erro de aproximação.

### Dicas

**Exercício 1.** O vetor diferença é (-3, 2, -3), então calcule as três normas desse vetor com `l1_norm`, `l2_norm` e `linf_norm`. Para a prova, compare o maior $\lvert d_i \rvert$ com a soma dos quadrados e compare a soma dos quadrados com o quadrado da soma dos valores absolutos.

**Exercício 2.** A similaridade do cosseno ignora o comprimento, então comece com dois vetores que apontam quase na mesma direção e torne um deles muito mais longo. Para o segundo caso, use dois vetores curtos perto da origem que apontam em direções diferentes e então verifique ambas as condições com `cosine_similarity` e `l2_distance`.

**Exercício 3.** Chame `find_nearest_neighbor(query, dataset, distance_fn)` uma vez para cada uma de `l1_distance`, `l2_distance`, `cosine_distance` e `mahalanobis_distance`. `demo_different_neighbors` mostra um conjunto de dados onde as métricas discordam, então leia-o primeiro e depois altere os pontos até que todas as quatro respostas difiram.

**Exercício 4.** Escreva a soma acumulada de cada distribuição e depois some as diferenças absolutas das duas somas acumuladas. Confira ambos os resultados feitos à mão com `wasserstein_1d(p, q)` e explique o valor maior pela distância que a massa de probabilidade precisa percorrer.

**Exercício 5.** Para cada função de hash, a assinatura MinHash de um conjunto é o valor mínimo de hash sobre seus elementos, e a fração de funções de hash em que dois conjuntos obtêm o mesmo mínimo estima sua similaridade de Jaccard. Compare cada estimativa com `jaccard_similarity`; o erro deve cair aproximadamente como $1/\sqrt{k}$ para $k$ funções de hash.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Norma | "Tamanho de um vetor" | Uma função que mapeia um vetor para um escalar não negativo, satisfazendo a desigualdade triangular, homogeneidade absoluta e sendo zero apenas para o vetor nulo |
| Norma L1 | "Distância de Manhattan" | Soma dos valores absolutos dos componentes. Produz esparsidade na otimização. Robusta a outliers |
| Norma L2 | "Distância Euclidiana" | Raiz quadrada da soma dos componentes ao quadrado. A distância em linha reta no espaço Euclidiano |
| Norma Lp | "Norma generalizada" | A raiz $p$-ésima da soma das $p$-ésimas potências dos componentes absolutos. L1 e L2 são casos especiais |
| Norma L-infinito | "Norma máxima" ou "distância de Chebyshev" | O valor absoluto máximo de um componente. O limite de Lp quando $p$ tende ao infinito |
| Similaridade do cosseno | "Ângulo entre vetores" | Produto escalar normalizado por ambas as magnitudes. Varia de -1 a +1. Ignora o comprimento do vetor |
| Distância do cosseno | "1 menos similaridade do cosseno" | Converte a similaridade do cosseno em uma distância. Varia de 0 a 2 |
| Produto escalar | "Cosseno não normalizado" | Soma dos produtos componente a componente. Igual à similaridade do cosseno vezes ambas as magnitudes |
| Distância de Mahalanobis | "Distância ciente de correlação" | Distância L2 em um espaço que foi branqueado (descorrelacionado e normalizado) usando a matriz de covariância dos dados |
| Similaridade de Jaccard | "Sobreposição de conjuntos" | Tamanho da interseção dividido pelo tamanho da união. Para conjuntos, não vetores |
| Distância de edição | "Distância de Levenshtein" | Mínimo de inserções, deleções e substituições para transformar uma string em outra |
| Divergência KL | "Distância entre distribuições" | Não é uma distância verdadeira (não é simétrica). Mede os bits extras ao usar $Q$ para codificar $P$ |
| Distância de Wasserstein | "Earth mover's distance" | Trabalho mínimo para transportar massa de uma distribuição para outra. É uma métrica verdadeira |
| Vizinho mais próximo aproximado | "Busca ANN" | Algoritmos (HNSW, LSH, IVF) que encontram pontos aproximadamente mais próximos muito mais rápido que a busca exata |
| HNSW | "O algoritmo de banco vetorial" | Grafo Hierarchical Navigable Small World. Grafo multicamadas para busca rápida de vizinhos mais próximos aproximados |
| Regularização L1 | "Lasso" | Adicionar a norma L1 dos pesos à perda. Leva pesos a zero (esparsidade) |
| Regularização L2 | "Ridge" ou "weight decay" | Adicionar a norma L2 ao quadrado dos pesos à perda. Encolhe pesos em direção a zero sem esparsidade |
| Elastic Net | "L1 + L2" | Combina regularização L1 e L2. Lida melhor com grupos de features correlacionadas do que qualquer uma isoladamente |

## Leitura complementar

- [FAISS: A Library for Efficient Similarity Search](https://github.com/facebookresearch/faiss) - Biblioteca da Meta para busca ANN em escala de bilhões
- [Wasserstein GAN (Arjovsky et al., 2017)](https://arxiv.org/abs/1701.07875) - o artigo que introduziu a Earth Mover's distance para GANs
- [Locality-Sensitive Hashing (Indyk & Motwani, 1998)](https://dl.acm.org/doi/10.1145/276698.276876) - algoritmo fundamental de ANN
- [Efficient Estimation of Word Representations (Mikolov et al., 2013)](https://arxiv.org/abs/1301.3781) - Word2Vec, onde a similaridade do cosseno se tornou o padrão para embeddings
- [sklearn.neighbors documentation](https://scikit-learn.org/stable/modules/neighbors.html) - guia prático de métricas de distância e algoritmos de vizinhos no scikit-learn
