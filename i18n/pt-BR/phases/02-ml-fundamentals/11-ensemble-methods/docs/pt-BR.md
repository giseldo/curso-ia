# Métodos de Ensemble

> Um grupo de aprendizes fracos, combinados corretamente, torna-se um aprendiz forte. Isso não é uma metáfora. É um teorema.

**Tipo:** Construção
**Linguagem:** Python
**Pré-requisitos:** Fase 2, Lição 10 (Tradeoff Viés-Variância)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Implementar AdaBoost e gradient boosting do zero e explicar como o boosting reduz sequencialmente o viés
- Construir um ensemble de bagging e demonstrar como fazer a média de modelos descorrelacionados reduz a variância sem aumentar o viés
- Comparar bagging, boosting e stacking em termos de qual componente de erro cada método ataca
- Avaliar a diversidade do ensemble e explicar por que a acurácia do voto majoritário melhora com mais aprendizes fracos independentes

## O problema

Uma única árvore de decisão é rápida para treinar e fácil de interpretar, mas sofre overfitting. Um único modelo linear sofre underfitting em fronteiras complexas. Você poderia passar dias projetando a arquitetura de modelo perfeita. Ou você poderia combinar um monte de modelos imperfeitos e obter algo melhor do que qualquer um deles individualmente.

Métodos de ensemble fazem exatamente isso. Eles são a técnica mais confiável para vencer competições do Kaggle em dados tabulares, alimentam a maioria dos sistemas de ML em produção e ilustram o tradeoff viés-variância em ação. Bagging reduz a variância. Boosting reduz o viés. Stacking aprende em quais modelos confiar para quais entradas.

## O conceito

### Por que Ensembles Funcionam

Suponha que você tenha $N$ classificadores independentes, cada um com acurácia $p > 0.5$. O voto majoritário tem acurácia:

```math
P(\text{majority correct}) = \sum_{k > N/2} \binom{N}{k} p^k (1-p)^{N-k}
```

Para 21 classificadores, cada um com 60% de acurácia, a acurácia do voto majoritário é de cerca de 74%. Com 101 classificadores, sobe para 84%. Os erros se cancelam quando os modelos cometem erros diferentes.

O requisito fundamental é a **diversidade**. Se todos os modelos cometerem os mesmos erros, combiná-los não ajuda em nada. Ensembles funcionam porque produzem modelos diversos por meio de:

- Diferentes subconjuntos de treinamento (bagging)
- Diferentes subconjuntos de features (florestas aleatórias)
- Correção sequencial de erros (boosting)
- Diferentes famílias de modelos (stacking)

### Bagging (Bootstrap Aggregating)

O bagging cria diversidade treinando cada modelo em uma amostra bootstrap diferente dos dados de treinamento.

```mermaid
flowchart TD
    D[Dados de Treinamento] --> B1[Amostra Bootstrap 1]
    D --> B2[Amostra Bootstrap 2]
    D --> B3[Amostra Bootstrap 3]
    D --> BN[Amostra Bootstrap N]

    B1 --> M1[Modelo 1]
    B2 --> M2[Modelo 2]
    B3 --> M3[Modelo 3]
    BN --> MN[Modelo N]

    M1 --> V[Média ou Voto Majoritário]
    M2 --> V
    M3 --> V
    MN --> V

    V --> P[Previsão Final]
```

Uma amostra bootstrap é extraída com reposição dos dados originais, com o mesmo tamanho do original. Cerca de 63,2% das amostras únicas aparecem em cada bootstrap. Os 36,8% restantes (amostras out-of-bag) fornecem um conjunto de validação gratuito.

O bagging reduz a variância sem aumentar muito o viés. Cada árvore individual sofre overfitting na sua amostra bootstrap, mas o overfitting é diferente para cada árvore, então a média cancela o ruído.

**Florestas Aleatórias (Random Forests)** são bagging com um toque extra: em cada divisão, apenas um subconjunto aleatório de features é considerado. Isso força ainda mais diversidade entre as árvores. O número típico de features candidatas é `sqrt(n_features)` para classificação e `n_features / 3` para regressão.

### Boosting (Correção Sequencial de Erros)

O boosting treina modelos sequencialmente. Cada novo modelo foca nos exemplos que os modelos anteriores erraram.

```mermaid
flowchart LR
    D[Dados com pesos] --> M1[Modelo 1]
    M1 --> E1[Encontrar erros]
    E1 --> W1[Aumentar pesos nos erros]
    W1 --> M2[Modelo 2]
    M2 --> E2[Encontrar erros]
    E2 --> W2[Aumentar pesos nos erros]
    W2 --> M3[Modelo 3]
    M3 --> F[Soma ponderada de todos os modelos]
```

O boosting reduz o viés. Cada novo modelo corrige os erros sistemáticos do ensemble até o momento. A previsão final é uma soma ponderada de todos os modelos, onde modelos melhores recebem pesos maiores.

O tradeoff: o boosting pode sofrer overfitting se você executar muitas rodadas, porque continua se ajustando a exemplos mais difíceis, alguns dos quais podem ser ruído.

### AdaBoost

O AdaBoost (Adaptive Boosting) foi o primeiro algoritmo de boosting prático. Ele funciona com qualquer aprendiz base, tipicamente tocos de decisão (decision stumps - árvores de profundidade 1).

O algoritmo:

```
1. Initialize sample weights: w_i = 1/N for all i

2. For t = 1 to T:
   a. Train weak learner h_t on weighted data
   b. Compute weighted error:
      err_t = sum(w_i * I(h_t(x_i) != y_i)) / sum(w_i)
   c. Compute model weight:
      alpha_t = 0.5 * ln((1 - err_t) / err_t)
   d. Update sample weights:
      w_i = w_i * exp(-alpha_t * y_i * h_t(x_i))
   e. Normalize weights to sum to 1

3. Final prediction: H(x) = sign(sum(alpha_t * h_t(x)))
```

Modelos com menor erro recebem alpha maior. Amostras classificadas incorretamente recebem pesos maiores para que o próximo modelo foque nelas.

### Gradient Boosting

O gradient boosting generaliza o boosting para funções de perda arbitrárias. Em vez de reponderar amostras, ele ajusta cada novo modelo aos resíduos (gradiente negativo da perda) do ensemble atual.

```
1. Initialize: F_0(x) = argmin_c sum(L(y_i, c))

2. For t = 1 to T:
   a. Compute pseudo-residuals:
      r_i = -dL(y_i, F_{t-1}(x_i)) / dF_{t-1}(x_i)
   b. Fit a tree h_t to the residuals r_i
   c. Find optimal step size:
      gamma_t = argmin_gamma sum(L(y_i, F_{t-1}(x_i) + gamma * h_t(x_i)))
   d. Update:
      F_t(x) = F_{t-1}(x) + learning_rate * gamma_t * h_t(x)

3. Final prediction: F_T(x)
```

Para a perda de erro quadrático, os pseudoresíduos são apenas os resíduos reais: $r_i = y_i - F_{t-1}(x_i)$. Cada árvore literalmente se ajusta aos erros do ensemble anterior.

A taxa de aprendizado (shrinkage) controla o quanto cada árvore contribui. Taxas de aprendizado menores exigem mais árvores, mas generalizam melhor. Valores típicos: 0,01 a 0,3.

### XGBoost: Por que Domina Dados Tabulares

XGBoost (eXtreme Gradient Boosting) é gradient boosting com otimizações de engenharia que o tornam rápido, preciso e resistente ao overfitting:

- **Objetivo regularizado:** Penalidades L1 e L2 nos pesos das folhas impedem que árvores individuais fiquem confiantes demais
- **Aproximação de segunda ordem:** Usa tanto a primeira quanto a segunda derivada da perda, gerando melhores decisões de divisão
- **Divisões conscientes de esparsidade:** Lida com valores ausentes nativamente aprendendo a melhor direção para dados ausentes em cada divisão
- **Subamostragem de colunas:** Como florestas aleatórias, amostra features em cada divisão para diversidade
- **Weighted quantile sketch:** Encontra eficientemente pontos de divisão para features contínuas em dados distribuídos
- **Estrutura de blocos consciente de cache:** Layout de memória otimizado para linhas de cache da CPU

Para dados tabulares, o XGBoost (e seu sucessor LightGBM) supera consistentemente as redes neurais. Isso não vai mudar tão cedo. Se seus dados cabem em uma tabela com linhas e colunas, comece com gradient boosting.

### Stacking (Meta-Aprendizado)

O stacking usa as previsões de múltiplos modelos base como features para um meta-aprendiz.

```mermaid
flowchart TD
    D[Dados de Treinamento] --> M1[Modelo 1: Random Forest]
    D --> M2[Modelo 2: SVM]
    D --> M3[Modelo 3: Regressão Logística]

    M1 --> P1[Previsões 1]
    M2 --> P2[Previsões 2]
    M3 --> P3[Previsões 3]

    P1 --> META[Meta-Aprendiz]
    P2 --> META
    P3 --> META

    META --> F[Previsão Final]
```

O meta-aprendiz aprende em qual modelo base confiar para quais entradas. Se a floresta aleatória for melhor em certas regiões e o SVM em outras, o meta-aprendiz aprenderá a rotear de acordo.

Para evitar vazamento de dados, as previsões dos modelos base devem ser geradas via validação cruzada no conjunto de treinamento. Você nunca treina modelos base e gera meta-features nos mesmos dados.

### Votação (Voting)

O ensemble mais simples. Apenas combine as previsões diretamente.

- **Votação rígida (Hard voting):** Voto majoritário nos rótulos das classes.
- **Votação suave (Soft voting):** Média das probabilidades previstas, escolhendo a classe com maior probabilidade média. Geralmente melhor porque usa informação de confiança.

```figure
f3-ensemble-average
```

## Construa na prática

### Passo 1: Decision Stump (Aprendiz Base)

O código em `code/ensembles.py` implementa tudo do zero. Começamos com um decision stump: uma árvore com uma única divisão.

```python
class DecisionStump:
    def __init__(self):
        self.feature_idx = None
        self.threshold = None
        self.polarity = 1
        self.alpha = None

    def fit(self, X, y, weights):
        n_samples, n_features = X.shape
        best_error = float("inf")

        for f in range(n_features):
            thresholds = np.unique(X[:, f])
            for thresh in thresholds:
                for polarity in [1, -1]:
                    pred = np.ones(n_samples)
                    pred[polarity * X[:, f] < polarity * thresh] = -1
                    error = np.sum(weights[pred != y])
                    if error < best_error:
                        best_error = error
                        self.feature_idx = f
                        self.threshold = thresh
                        self.polarity = polarity

    def predict(self, X):
        n = X.shape[0]
        pred = np.ones(n)
        idx = self.polarity * X[:, self.feature_idx] < self.polarity * self.threshold
        pred[idx] = -1
        return pred
```

### Passo 2: AdaBoost do Zero

```python
class AdaBoostScratch:
    def __init__(self, n_estimators=50):
        self.n_estimators = n_estimators
        self.stumps = []
        self.alphas = []

    def fit(self, X, y):
        n = X.shape[0]
        weights = np.full(n, 1 / n)

        for _ in range(self.n_estimators):
            stump = DecisionStump()
            stump.fit(X, y, weights)
            pred = stump.predict(X)

            err = np.sum(weights[pred != y])
            err = np.clip(err, 1e-10, 1 - 1e-10)

            alpha = 0.5 * np.log((1 - err) / err)
            weights *= np.exp(-alpha * y * pred)
            weights /= weights.sum()

            stump.alpha = alpha
            self.stumps.append(stump)
            self.alphas.append(alpha)

    def predict(self, X):
        total = sum(a * s.predict(X) for a, s in zip(self.alphas, self.stumps))
        return np.sign(total)
```

### Passo 3: Gradient Boosting do Zero

```python
class GradientBoostingScratch:
    def __init__(self, n_estimators=100, learning_rate=0.1, max_depth=3):
        self.n_estimators = n_estimators
        self.lr = learning_rate
        self.max_depth = max_depth
        self.trees = []
        self.initial_pred = None

    def fit(self, X, y):
        self.initial_pred = np.mean(y)
        current_pred = np.full(len(y), self.initial_pred)

        for _ in range(self.n_estimators):
            residuals = y - current_pred
            tree = SimpleRegressionTree(max_depth=self.max_depth)
            tree.fit(X, residuals)
            update = tree.predict(X)
            current_pred += self.lr * update
            self.trees.append(tree)

    def predict(self, X):
        pred = np.full(X.shape[0], self.initial_pred)
        for tree in self.trees:
            pred += self.lr * tree.predict(X)
        return pred
```

### Passo 4: Comparar com o sklearn

O código verifica que nossas implementações do zero produzem acurácia semelhante às classes `AdaBoostClassifier` e `GradientBoostingClassifier` do sklearn, e compara todos os métodos lado a lado.

## Use na prática

### Quando Usar Cada Método

| Método | Reduz | Melhor para | Cuidado com |
|--------|-------|-------------|-------------|
| Bagging / Random Forest | Variância | Dados ruidosos, muitas features | Não ajuda com viés |
| AdaBoost | Viés | Dados limpos, aprendizes base simples | Sensível a outliers e ruído |
| Gradient Boosting | Viés | Dados tabulares, competições | Lento para treinar, fácil de sofrer overfitting sem ajuste |
| XGBoost / LightGBM | Ambos | ML tabular em produção | Muitos hiperparâmetros |
| Stacking | Ambos | Obter os últimos 1-2% de acurácia | Complexo, risco de overfitting do meta-aprendiz |
| Votação (Voting) | Variância | Combinação rápida de modelos diversos | Só ajuda se os modelos forem diversos |

### A Stack de Produção para Dados Tabulares

Para a maioria dos problemas de previsão tabular, esta é a ordem para tentar:

1. **LightGBM ou XGBoost** com parâmetros padrão
2. Ajuste `n_estimators`, `learning_rate`, `max_depth`, `min_child_weight`
3. Se precisar dos últimos 0,5%, construa um ensemble de stacking com 3-5 modelos diversos
4. Use validação cruzada o tempo todo

Redes neurais em dados tabulares são quase sempre piores que gradient boosting, apesar das contínuas tentativas de pesquisa. TabNet, NODE e arquiteturas semelhantes ocasionalmente empatam, mas raramente vencem um XGBoost bem ajustado.

## Entregue

Esta lição produz `outputs/prompt-ensemble-selector.md` -- um prompt que ajuda você a escolher o método de ensemble certo para um determinado conjunto de dados. Descreva seus dados (tamanho, tipos de features, nível de ruído, equilíbrio de classes) e o problema que você está resolvendo. O prompt percorre um checklist de decisão, recomenda um método, sugere hiperparâmetros iniciais e alerta sobre erros comuns para esse método. Também produz `outputs/skill-ensemble-builder.md` com o guia completo de seleção.

## Exercícios

1. Modifique a implementação do AdaBoost para rastrear a acurácia de treinamento após cada rodada. Plote acurácia vs. número de estimadores. Quando ele converge?

2. Implemente uma floresta aleatória do zero adicionando subamostragem aleatória de features à árvore de regressão. Treine 100 árvores com `max_features=sqrt(n_features)` e faça a média das previsões. Compare a redução de variância com uma única árvore.

3. Na implementação de gradient boosting, adicione early stopping: rastreie a perda de validação após cada rodada e pare quando ela não melhorar por 10 rodadas consecutivas. De quantas árvores ele realmente precisa?

4. Construa um ensemble de stacking com três modelos base (regressão logística, árvore de decisão, k-nearest neighbors) e um meta-aprendiz de regressão logística. Use validação cruzada 5-fold para gerar meta-features. Compare com cada modelo base sozinho.

5. Execute o XGBoost no mesmo conjunto de dados com parâmetros padrão. Compare sua acurácia com seu gradient boosting do zero. Cronometre ambos. Quão grande é a diferença de velocidade?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Bagging | "Treinar em subconjuntos aleatórios" | Bootstrap aggregating: treinar modelos em amostras bootstrap, fazer média das previsões para reduzir variância |
| Boosting | "Focar nos exemplos difíceis" | Treinar modelos sequencialmente, cada um corrigindo erros do ensemble até o momento, para reduzir viés |
| AdaBoost | "Reponderar os dados" | Boosting via atualização de pesos das amostras; pontos classificados incorretamente recebem peso maior para o próximo aprendiz |
| Gradient boosting | "Ajustar os resíduos" | Boosting ajustando cada novo modelo ao gradiente negativo da função de perda |
| XGBoost | "A arma do Kaggle" | Gradient boosting com regularização, otimização de segunda ordem e truques de velocidade em nível de sistema |
| Stacking | "Modelos em cima de modelos" | Usar previsões de modelos base como features de entrada para um meta-aprendiz |
| Floresta aleatória | "Muitas árvores aleatorizadas" | Bagging com árvores de decisão, adicionando subamostragem aleatória de features em cada divisão para diversidade |
| Diversidade do ensemble | "Cometer erros diferentes" | Os modelos devem ser descorrelacionados em seus erros para que o ensemble melhore em relação aos indivíduos |
| Erro out-of-bag | "Validação gratuita" | Amostras fora de um sorteio bootstrap (~36,8%) servem como conjunto de validação sem precisar de um holdout |

## Leitura complementar

- [Schapire & Freund: Boosting: Foundations and Algorithms](https://mitpress.mit.edu/9780262526036/) -- o livro dos criadores do AdaBoost
- [Friedman: Greedy Function Approximation: A Gradient Boosting Machine (2001)](https://doi.org/10.1214/aos/1013203451) -- o artigo original de gradient boosting
- [Chen & Guestrin: XGBoost (2016)](https://arxiv.org/abs/1603.02754) -- o artigo do XGBoost
- [Wolpert: Stacked Generalization (1992)](https://www.sciencedirect.com/science/article/abs/pii/S0893608005800231) -- o artigo original de stacking
- [Métodos de Ensemble do scikit-learn](https://scikit-learn.org/stable/modules/ensemble.html) -- referência prática
