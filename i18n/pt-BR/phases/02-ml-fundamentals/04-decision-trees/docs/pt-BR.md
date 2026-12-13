# Árvores de Decisão e Florestas Aleatórias

> Uma árvore de decisão é apenas um fluxograma. Mas uma floresta delas é uma das ferramentas mais poderosas em ML.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1 (Lições 09 Teoria da Informação, 06 Probabilidade)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar cálculos de impureza de Gini, entropia e ganho de informação para encontrar divisões ótimas em árvores de decisão
- Construir um classificador de árvore de decisão do zero com controles de pré-poda (profundidade máxima, mínimo de amostras)
- Construir uma floresta aleatória (random forest) usando amostragem bootstrap e aleatorização de features, e explicar por que ela reduz a variância
- Comparar a importância de features por MDI com a importância por permutação e identificar quando o MDI é enviesado

## O problema

Você tem dados tabulares. As linhas são amostras, as colunas são features e há uma coluna-alvo que você quer prever. Você poderia jogar uma rede neural nisso. Mas, para dados tabulares, modelos baseados em árvores (árvores de decisão, florestas aleatórias, árvores com gradient boosting) superam consistentemente o deep learning. Competições do Kaggle em dados estruturados são dominadas por XGBoost e LightGBM, não por transformers.

Por quê? Árvores lidam com tipos mistos de features (numéricas e categóricas) sem pré-processamento. Elas lidam com relações não lineares sem engenharia de features. Elas são interpretáveis: você pode olhar para a árvore e ver exatamente por que uma previsão foi feita. E florestas aleatórias, que fazem a média de muitas árvores, são altamente resistentes ao overfitting em conjuntos de dados de tamanho moderado.

Esta lição constrói árvores de decisão do zero usando divisão recursiva e, em seguida, constrói uma floresta aleatória por cima. Você implementará a matemática por trás dos critérios de divisão (impureza de Gini, entropia, ganho de informação) e entenderá por que um ensemble de aprendizes fracos se torna forte.

## O conceito

### O que uma árvore de decisão faz

Uma árvore de decisão particiona o espaço de features em regiões retangulares fazendo uma sequência de perguntas de sim/não.

```mermaid
graph TD
    A["Idade < 30?"] -->|Sim| B["Renda > 50k?"]
    A -->|Não| C["Score de Crédito > 700?"]
    B -->|Sim| D["Aprovar"]
    B -->|Não| E["Negar"]
    C -->|Sim| F["Aprovar"]
    C -->|Não| G["Negar"]
```

Cada nó interno testa uma feature contra um limiar. Cada nó folha faz uma previsão. Para classificar um novo ponto de dados, você começa na raiz e segue os ramos até chegar a uma folha.

A árvore é construída de cima para baixo (top-down) escolhendo, em cada nó, a feature e o limiar que melhor separam os dados. "Melhor" é definido por um critério de divisão.

### Critérios de divisão: medindo impureza

Em cada nó, temos um conjunto de amostras. Queremos dividi-las de modo que os nós filhos resultantes sejam o mais "puros" possível, significando que cada filho contém majoritariamente uma única classe.

A **impureza de Gini** mede a probabilidade de uma amostra escolhida aleatoriamente ser classificada incorretamente se fosse rotulada de acordo com a distribuição de classes naquele nó.

```math
\text{Gini}(S) = 1 - \sum_k p_k^2 \quad \text{where } p_k \text{ is the proportion of class } k \text{ in set } S.
```

Para um nó puro (tudo de uma classe), Gini = 0. Para uma divisão binária com classes 50/50, Gini = 0,5. Quanto menor, melhor.

```
Example: 6 cats, 4 dogs

Gini = 1 - (0.6^2 + 0.4^2) = 1 - (0.36 + 0.16) = 0.48
```

A **Entropia** mede o conteúdo de informação (desordem) em um nó. Abordada na Fase 1 Lição 09.

```math
\text{Entropy}(S) = -\sum_k p_k \log_2(p_k)
```

Para um nó puro, entropia = 0. Para uma divisão binária 50/50, entropia = 1,0. Quanto menor, melhor.

```
Example: 6 cats, 4 dogs

Entropy = -(0.6 * log2(0.6) + 0.4 * log2(0.4))
        = -(0.6 * -0.737 + 0.4 * -1.322)
        = 0.442 + 0.529
        = 0.971 bits
```

O **Ganho de informação (Information gain)** é a redução na impureza (entropia ou Gini) após uma divisão.

```math
\begin{aligned}
& IG(S, \text{feature}, \text{threshold}) = \text{Impurity}(S) - \text{weighted\_avg}(\text{Impurity}(S_{\text{left}}), \text{Impurity}(S_{\text{right}})) \\[4pt]
& \text{where the weights are the proportions of samples in each child.}
\end{aligned}
```

O algoritmo guloso (greedy) em cada nó: testar cada feature e cada limiar possível. Escolher o par (feature, limiar) que maximiza o ganho de informação.

### Como a divisão funciona

Para um conjunto de dados com $n$ features e $m$ amostras no nó atual:

1. Para cada feature $j$ ($j = 1$ a $n$):
   - Ordenar as amostras pela feature $j$
   - Testar cada ponto médio entre valores distintos consecutivos como um limiar
   - Calcular o ganho de informação para cada limiar
2. Selecionar a feature e o limiar com o maior ganho de informação
3. Dividir os dados em esquerda (feature <= limiar) e direita (feature > limiar)
4. Aplicar recursão em cada filho

Essa abordagem gulosa não garante a árvore globalmente ótima. Encontrar a árvore ótima é NP-difícil. Mas a divisão gulosa funciona bem na prática.

### Condições de parada

Sem condições de parada, a árvore cresce até que cada folha seja pura ou nenhuma divisão consiga separar suas amostras, muitas vezes chegando a uma única amostra por folha. Isso memoriza perfeitamente os dados de treinamento e generaliza terrivelmente.

A **pré-poda (pre-pruning)** para a árvore antes que ela cresça completamente:
- Profundidade máxima: parar de dividir quando a árvore atingir uma profundidade definida
- Mínimo de amostras por folha: parar se um nó tiver menos que $k$ amostras
- Ganho de informação mínimo: parar se a melhor divisão melhorar a impureza em menos que um limiar
- Máximo de nós folha: limitar o número total de folhas

A **pós-poda (post-pruning)** deixa a árvore crescer completamente e depois a apara:
- Poda por custo-complexidade (usada pelo scikit-learn): adiciona uma penalidade proporcional ao número de folhas. Aumente a penalidade para obter árvores menores
- Poda por erro reduzido: remover uma subárvore se o erro de validação não aumentar

A pré-poda é mais simples e rápida. A pós-poda frequentemente produz árvores melhores porque não interrompe prematuramente divisões que poderiam levar a divisões posteriores úteis.

### Árvores de decisão para regressão

Para regressão, a previsão da folha é a média dos valores-alvo naquela folha. O critério de divisão também muda:

A **redução de variância** substitui o ganho de informação:

```math
VR(S, \text{feature}, \text{threshold}) = \text{Var}(S) - \text{weighted\_avg}(\text{Var}(S_{\text{left}}), \text{Var}(S_{\text{right}}))
```

Escolha a divisão que reduz mais a variância. A árvore particiona o espaço de entrada em regiões e prevê uma constante (a média) em cada região.

### Florestas aleatórias: o poder dos ensembles

Uma única árvore de decisão tem variância alta. Pequenas mudanças nos dados podem produzir árvores completamente diferentes. As florestas aleatórias corrigem isso fazendo a média de muitas árvores.

```mermaid
graph TD
    D["Dados de Treinamento"] --> B1["Amostra Bootstrap 1"]
    D --> B2["Amostra Bootstrap 2"]
    D --> B3["Amostra Bootstrap 3"]
    D --> BN["Amostra Bootstrap N"]
    B1 --> T1["Árvore 1<br>(subconjunto aleatório de features)"]
    B2 --> T2["Árvore 2<br>(subconjunto aleatório de features)"]
    B3 --> T3["Árvore 3<br>(subconjunto aleatório de features)"]
    BN --> TN["Árvore N<br>(subconjunto aleatório de features)"]
    T1 --> V["Agregar Previsões<br>(voto majoritário ou média)"]
    T2 --> V
    T3 --> V
    TN --> V
```

Duas fontes de aleatoriedade tornam as árvores diversas:

**Bagging (bootstrap aggregating):** Cada árvore é treinada em uma amostra bootstrap, uma amostra aleatória com reposição dos dados de treinamento. Cerca de 63% das amostras originais aparecem em cada bootstrap (o restante são amostras out-of-bag que podem ser usadas para validação).

**Aleatorização de features:** Em cada divisão, apenas um subconjunto aleatório de features é considerado. Para classificação, o padrão é $\sqrt{n_{\text{features}}}$. Para regressão, $n_{\text{features}}/3$. Isso evita que todas as árvores dividam na mesma feature dominante.

O insight principal: fazer a média de muitas árvores descorrelacionadas reduz a variância sem aumentar o viés. Cada árvore individual pode ser medíocre. O ensemble é forte.

### Importância das features

As florestas aleatórias fornecem naturalmente pontuações de importância das features. O método mais comum:

**Redução Média na Impureza (MDI - Mean Decrease in Impurity):** Para cada feature, somar a redução total na impureza em todas as árvores e todos os nós onde essa feature é usada. Features que produzem maiores reduções de impureza em divisões mais iniciais são mais importantes.

```math
\text{importance}(\text{feature}_j) = \sum_{\text{nodes where feature}_j \text{ is used}} \frac{n_{\text{samples at node}}}{n_{\text{total samples}}} \cdot \text{impurity\_decrease}
```

Isso é rápido (calculado durante o treinamento), mas enviesado para features de alta cardinalidade e features com muitos pontos de divisão possíveis.

A **importância por permutação (permutation importance)** é a alternativa: embaralhar os valores de uma feature e medir o quanto a acurácia do modelo cai. Mais confiável, porém mais lenta.

### Quando árvores superam redes neurais

Árvores e florestas dominam redes neurais em dados tabulares. Vários motivos:

| Fator | Árvores | Redes neurais |
|-------|---------|---------------|
| Tipos mistos (numérico + categórico) | Suporte nativo | Precisam de codificação |
| Conjuntos de dados pequenos (< 10 mil linhas) | Funcionam bem | Sofrem overfitting |
| Interações entre features | Encontradas por divisão | Precisam de design de arquitetura |
| Interpretabilidade | Transparência total | Caixa-preta |
| Tempo de treinamento | Minutos | Horas |
| Sensibilidade a hiperparâmetros | Baixa | Alta |

As redes neurais vencem quando os dados têm estrutura espacial ou sequencial (imagens, texto, áudio). Para tabelas planas de features, árvores são o padrão.

```figure
decision-tree-depth
```

## Construa na prática

### Passo 1: Impureza de Gini e entropia

Construa ambos os critérios de divisão do zero e verifique se eles concordam sobre quais divisões são boas.

```python
import math

def gini_impurity(labels):
    n = len(labels)
    if n == 0:
        return 0.0
    counts = {}
    for label in labels:
        counts[label] = counts.get(label, 0) + 1
    return 1.0 - sum((c / n) ** 2 for c in counts.values())

def entropy(labels):
    n = len(labels)
    if n == 0:
        return 0.0
    counts = {}
    for label in labels:
        counts[label] = counts.get(label, 0) + 1
    return -sum(
        (c / n) * math.log2(c / n) for c in counts.values() if c > 0
    )
```

### Passo 2: Encontrar a melhor divisão

Teste cada feature e cada limiar. Retorne aquele com o maior ganho de informação.

```python
def information_gain(parent_labels, left_labels, right_labels, criterion="gini"):
    measure = gini_impurity if criterion == "gini" else entropy
    n = len(parent_labels)
    n_left = len(left_labels)
    n_right = len(right_labels)
    if n_left == 0 or n_right == 0:
        return 0.0
    parent_impurity = measure(parent_labels)
    child_impurity = (
        (n_left / n) * measure(left_labels) +
        (n_right / n) * measure(right_labels)
    )
    return parent_impurity - child_impurity
```

### Passo 3: Construir a classe DecisionTree

Divisão recursiva, previsão e rastreamento de importância de features. `_build` é o coração da árvore: ele para quando um nó é puro ou atinge um limite de pré-poda; caso contrário, pega a melhor divisão e aplica recursão em ambos os filhos.

```python
import random

class DecisionTree:
    def __init__(self, max_depth=None, min_samples_split=2,
                 min_samples_leaf=1, criterion="gini",
                 max_features=None):
        self.max_depth = max_depth
        self.min_samples_split = min_samples_split
        self.min_samples_leaf = min_samples_leaf
        self.criterion = criterion
        self.max_features = max_features
        self.tree = None
        self.feature_importances_ = None

    def fit(self, X, y):
        self.n_features = len(X[0])
        self.feature_importances_ = [0.0] * self.n_features
        self.n_samples = len(X)
        self.tree = self._build(X, y, depth=0)
        total = sum(self.feature_importances_)
        if total > 0:
            self.feature_importances_ = [
                fi / total for fi in self.feature_importances_
            ]

    def predict(self, X):
        return [self._predict_one(x, self.tree) for x in X]

    def _build(self, X, y, depth):
        if len(set(y)) == 1:
            return {"leaf": True, "value": y[0]}

        if self.max_depth is not None and depth >= self.max_depth:
            return self._make_leaf(y)

        if len(y) < self.min_samples_split:
            return self._make_leaf(y)

        best_feature, best_threshold, best_gain = self._best_split(X, y)

        if best_feature is None or best_gain <= 0:
            return self._make_leaf(y)

        left_X, left_y, right_X, right_y = self._split_data(
            X, y, best_feature, best_threshold
        )

        if len(left_y) < self.min_samples_leaf or len(right_y) < self.min_samples_leaf:
            return self._make_leaf(y)

        weight = len(y) / self.n_samples
        self.feature_importances_[best_feature] += weight * best_gain

        return {
            "leaf": False,
            "feature": best_feature,
            "threshold": best_threshold,
            "left": self._build(left_X, left_y, depth + 1),
            "right": self._build(right_X, right_y, depth + 1),
        }

    def _make_leaf(self, y):
        counts = {}
        for label in y:
            counts[label] = counts.get(label, 0) + 1
        return {"leaf": True, "value": max(counts, key=counts.get)}

    def _best_split(self, X, y):
        best_feature = None
        best_threshold = None
        best_gain = -1.0

        if self.max_features == "sqrt":
            k = max(1, int(math.sqrt(self.n_features)))
            feature_indices = random.sample(range(self.n_features), k)
        elif isinstance(self.max_features, int):
            if self.max_features < 1:
                raise ValueError("max_features must be at least 1 when given as an integer")
            k = min(self.max_features, self.n_features)
            feature_indices = random.sample(range(self.n_features), k)
        else:
            feature_indices = list(range(self.n_features))

        for feature_idx in feature_indices:
            values = sorted(set(X[i][feature_idx] for i in range(len(X))))
            if len(values) <= 1:
                continue

            for i in range(len(values) - 1):
                threshold = (values[i] + values[i + 1]) / 2.0
                left_y = [y[j] for j in range(len(X)) if X[j][feature_idx] <= threshold]
                right_y = [y[j] for j in range(len(X)) if X[j][feature_idx] > threshold]

                if len(left_y) < self.min_samples_leaf or len(right_y) < self.min_samples_leaf:
                    continue

                gain = information_gain(y, left_y, right_y, self.criterion)
                if gain > best_gain:
                    best_gain = gain
                    best_feature = feature_idx
                    best_threshold = threshold

        return best_feature, best_threshold, best_gain

    def _split_data(self, X, y, feature, threshold):
        left_X, left_y, right_X, right_y = [], [], [], []
        for i in range(len(X)):
            if X[i][feature] <= threshold:
                left_X.append(X[i])
                left_y.append(y[i])
            else:
                right_X.append(X[i])
                right_y.append(y[i])
        return left_X, left_y, right_X, right_y

    def _predict_one(self, x, node):
        if node["leaf"]:
            return node["value"]
        if x[node["feature"]] <= node["threshold"]:
            return self._predict_one(x, node["left"])
        return self._predict_one(x, node["right"])
```

### Passo 4: Construir a classe RandomForest

Amostragem bootstrap, aleatorização de features e voto majoritário.

```python
class RandomForest:
    def __init__(self, n_trees=100, max_depth=None,
                 min_samples_split=2, max_features="sqrt",
                 criterion="gini"):
        self.n_trees = n_trees
        self.max_depth = max_depth
        self.min_samples_split = min_samples_split
        self.max_features = max_features
        self.criterion = criterion
        self.trees = []

    def fit(self, X, y):
        n = len(X)
        for _ in range(self.n_trees):
            indices = [random.randint(0, n - 1) for _ in range(n)]
            X_boot = [X[i] for i in indices]
            y_boot = [y[i] for i in indices]
            tree = DecisionTree(
                max_depth=self.max_depth,
                min_samples_split=self.min_samples_split,
                max_features=self.max_features,
                criterion=self.criterion,
            )
            tree.fit(X_boot, y_boot)
            self.trees.append(tree)

    def predict(self, X):
        all_preds = [tree.predict(X) for tree in self.trees]
        predictions = []
        for i in range(len(X)):
            votes = {}
            for preds in all_preds:
                v = preds[i]
                votes[v] = votes.get(v, 0) + 1
            predictions.append(max(votes, key=votes.get))
        return predictions
```

Veja `code/trees.py` para a implementação completa com todos os métodos auxiliares. `code/trees.ts` é uma versão em TypeScript com as mesmas funções e demonstrações. Execute-o com `npx tsx code/trees.ts`.

## Use na prática

Com o scikit-learn, treinar uma floresta aleatória leva três linhas:

```python
from sklearn.ensemble import RandomForestClassifier
from sklearn.datasets import load_iris
from sklearn.model_selection import train_test_split

X, y = load_iris(return_X_y=True)
X_train, X_test, y_train, y_test = train_test_split(X, y, random_state=42)

rf = RandomForestClassifier(n_estimators=100, random_state=42)
rf.fit(X_train, y_train)
print(f"Accuracy: {rf.score(X_test, y_test):.4f}")
print(f"Feature importances: {rf.feature_importances_}")
```

Na prática, árvores com gradient boosting (XGBoost, LightGBM, CatBoost) costumam ser mais fortes do que florestas aleatórias porque constroem árvores sequencialmente, com cada árvore corrigindo os erros das anteriores. Mas as florestas aleatórias são mais difíceis de configurar errado e quase não exigem ajuste de hiperparâmetros.

## Entregue

Esta lição produz `outputs/prompt-tree-interpreter.md` -- um prompt que interpreta divisões de árvores de decisão para stakeholders de negócio. Forneça a ele a estrutura de uma árvore treinada (profundidade, features, limiares de divisão, acurácia) e ele traduz o modelo em regras de linguagem simples, classifica a importância das features, sinaliza overfitting ou vazamento de dados e recomenda próximos passos. Use-o sempre que precisar explicar um modelo baseado em árvores para alguém que não lê código.

## Exercícios

1. Treine uma única árvore de decisão em um conjunto de dados 2D com 3 classes. Rastreie manualmente as divisões e desenhe as fronteiras de decisão retangulares. Compare as fronteiras com `max_depth=2` vs `max_depth=10`.

2. Implemente a divisão por redução de variância para árvores de regressão. Gere $y = \sin(x) + \text{noise}$ para 200 pontos e ajuste sua árvore de regressão. Plote as previsões constantes por partes da árvore contra a curva verdadeira.

3. Construa uma floresta aleatória com 1, 5, 10, 50 e 200 árvores. Plote a acurácia de treinamento e a acurácia de teste vs número de árvores. Observe que a acurácia de teste estabiliza, mas não diminui (florestas resistem ao overfitting).

4. Compare a impureza de Gini vs entropia como critérios de divisão em 5 conjuntos de dados diferentes. Meça a acurácia e a profundidade da árvore. Na maioria dos casos, elas produzem resultados quase idênticos. Explique o porquê.

5. Implemente a importância por permutação. Compare-a com a importância MDI em um conjunto de dados onde uma feature é ruído aleatório, mas tem alta cardinalidade. O MDI classificará a feature de ruído no topo. A importância por permutação não.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Árvore de decisão | "Um fluxograma para previsões" | Um modelo que particiona o espaço de features em regiões retangulares aprendendo uma sequência de divisões if/else |
| Impureza de Gini | "O quão misturado o nó está" | Probabilidade de classificar incorretamente uma amostra aleatória em um nó. 0 = puro, 0,5 = impureza máxima para binário |
| Entropia | "A desordem em um nó" | Conteúdo de informação em um nó. 0 = puro, 1,0 = incerteza máxima para binário. Da teoria da informação |
| Ganho de informação | "O quão boa é uma divisão" | Redução na impureza após uma divisão. O critério guloso para escolher divisões |
| Pré-poda | "Parar a árvore cedo" | Interromper o crescimento da árvore cedo definindo limites de profundidade máxima, mínimo de amostras ou ganho mínimo |
| Pós-poda | "Aparar a árvore depois" | Deixar a árvore crescer completamente e depois remover subárvores que não melhoram o desempenho na validação |
| Bagging | "Treinar em subconjuntos aleatórios" | Bootstrap aggregating. Treinar cada modelo em uma amostra aleatória diferente com reposição |
| Floresta aleatória | "Um monte de árvores" | Ensemble de árvores de decisão, cada uma treinada em uma amostra bootstrap com subconjuntos aleatórios de features em cada divisão |
| Importância de features (MDI) | "Quais features importam" | Redução total de impureza contribuída por cada feature, somada em todas as árvores e nós |
| Importância por permutação | "Embaralhar e verificar" | Queda na acurácia quando os valores de uma feature são embaralhados aleatoriamente. Mais confiável que MDI para features ruidosas |
| Redução de variância | "A versão de regressão do ganho de info" | O análogo ao ganho de informação para árvores de regressão. Escolhe a divisão que mais reduz a variância do alvo |
| Amostra bootstrap | "Amostra aleatória com repetições" | Uma amostra aleatória retirada com reposição do conjunto de dados original. Mesmo tamanho, mas com duplicatas |

## Leitura complementar

- [Breiman: Random Forests (2001)](https://link.springer.com/article/10.1023/A:1010933404324) - o artigo original de florestas aleatórias
- [Grinsztajn et al.: Why do tree-based models still outperform deep learning on tabular data? (2022)](https://arxiv.org/abs/2207.08815) - comparação rigorosa entre árvores e redes neurais em tarefas tabulares
- [Documentação Decision Trees do scikit-learn](https://scikit-learn.org/stable/modules/tree.html) - guia prático com ferramentas de visualização
- [XGBoost: A Scalable Tree Boosting System (Chen & Guestrin, 2016)](https://arxiv.org/abs/1603.02754) - o artigo de gradient boosting que domina o Kaggle
