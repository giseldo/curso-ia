# Lidando com Dados Desbalanceados

> Quando 99% dos seus dados são "normais", a acurácia é uma mentira.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 2, Lições 01-09 (especialmente métricas de avaliação)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar SMOTE do zero e explicar como a sobreamostragem sintética difere da duplicação aleatória
- Avaliar classificadores desbalanceados usando F1, AUPRC e Coeficiente de Correlação de Matthews em vez de acurácia
- Comparar ponderação de classes, ajuste de limiar e estratégias de reamostragem e selecionar a abordagem certa para uma determinada razão de desbalanceamento
- Construir um pipeline completo de dados desbalanceados que combine SMOTE, pesos de classe e otimização de limiar

## O problema

Você constrói um modelo de detecção de fraude. Ele atinge 99.9% de acurácia. Você comemora. Então percebe que ele prevê "não fraude" para absolutamente todas as transações.

Isso não é um bug. É a coisa racional a fazer quando apenas 0.1% das transações são fraudulentas. O modelo aprende que chutar sempre a classe majoritária minimiza o erro geral. Ele está tecnicamente correto e é completamente inútil.

Isso acontece em todo lugar onde a classificação real importa. Diagnóstico de doenças: 1% de taxa positiva. Intrusão de rede: 0.01% de ataques. Defeitos de fabricação: 0.5% defeituosos. Filtragem de spam: 20% de spam. Previsão de churn: 5% de cancelamentos. Quanto mais consequente a classe minoritária, mais rara ela tende a ser.

A acurácia falha porque trata todas as previsões corretas igualmente. Rotular corretamente uma transação legítima e capturar corretamente uma fraude contam ambos como um ponto de acurácia. Mas capturar fraudes é a razão inteira pela qual o modelo existe. Precisamos de métricas, técnicas e estratégias de treinamento que forcem o modelo a prestar atenção à classe rara, porém importante.

## O conceito

### Por que a Acurácia Falha

Considere um conjunto de dados com 1000 amostras: 990 negativas, 10 positivas. Um modelo que sempre prevê negativo:

|  | Previsto Positivo | Previsto Negativo |
|--|---|---|
| Realmente Positivo | 0 (TP) | 10 (FN) |
| Realmente Negativo | 0 (FP) | 990 (TN) |

```math
\text{Accuracy} = (0 + 990) / 1000 = 99.0\%
```

O modelo captura zero fraudes. Zero doenças. Zero defeitos. Mas a acurácia diz 99%. É por isso que a acurácia é perigosa para problemas desbalanceados.

### Métricas Melhores

**Precisão (Precision)** = $\text{TP} / (\text{TP} + \text{FP})$. De tudo o que foi sinalizado como positivo, quanto realmente é? Alta precisão significa poucos falsos alarmes.

**Recall** = $\text{TP} / (\text{TP} + \text{FN})$. De tudo o que é realmente positivo, quanto nós capturamos? Alto recall significa poucos positivos perdidos.

**F1 Score** = $2 \cdot \text{precision} \cdot \text{recall} / (\text{precision} + \text{recall})$. A média harmônica. Penaliza desequilíbrios extremos entre precisão e recall mais do que a média aritmética faria.

**F-beta Score** = $(1 + \beta^2) \cdot \text{precision} \cdot \text{recall} / (\beta^2 \cdot \text{precision} + \text{recall})$. Quando $\beta > 1$, o recall importa mais. Quando $\beta < 1$, a precisão importa mais. O F2 é comum na detecção de fraudes (perder uma fraude é pior do que um falso alarme).

**AUPRC** (Área sob a Curva Precisão-Recall). Semelhante à AUC-ROC, mas mais informativa para dados desbalanceados. Um classificador aleatório tem AUPRC igual à taxa da classe positiva (não 0.5 como na ROC). Isso torna as melhorias mais fáceis de enxergar.

**Coeficiente de Correlação de Matthews (MCC)** = $(\text{TP} \cdot \text{TN} - \text{FP} \cdot \text{FN}) / \sqrt{(\text{TP}+\text{FP})(\text{TP}+\text{FN})(\text{TN}+\text{FP})(\text{TN}+\text{FN})}$. Varia de -1 a +1. Só dá uma pontuação alta quando o modelo vai bem em ambas as classes. É equilibrado mesmo quando as classes têm tamanhos muito diferentes.

Para o modelo "sempre prever negativo" acima: $\text{precision} = 0/0$ (indefinido, geralmente definido como 0), $\text{recall} = 0/10 = 0$, $\text{F1} = 0$, $\text{MCC} = 0$. Essas métricas identificam corretamente o modelo como inútil.

### O Pipeline de Dados Desbalanceados

```mermaid
flowchart TD
    A[Conjunto Desbalanceado] --> B{Razão de Desbalanceamento?}
    B -->|Leve: 80/20| C[Pesos de Classe]
    B -->|Moderado: 95/5| D[SMOTE + Ajuste de Limiar]
    B -->|Severo: 99/1| E[SMOTE + Pesos de Classe + Limiar]
    C --> F[Treinar Modelo]
    D --> F
    E --> F
    F --> G[Avaliar com F1 / AUPRC / MCC]
    G --> H{Bom o Suficiente?}
    H -->|Não| I[Tentar Estratégia Diferente]
    H -->|Sim| J[Implantar com Monitoramento]
    I --> B
```

### SMOTE: Synthetic Minority Oversampling Technique

A sobreamostragem aleatória (random oversampling) duplica amostras minoritárias existentes. Isso funciona, mas traz risco de overfitting porque o modelo vê pontos idênticos repetidamente.

O SMOTE cria novas amostras sintéticas da classe minoritária que são plausíveis, mas não cópias. O algoritmo:

1. Para cada amostra minoritária $x$, encontre seus $k$ vizinhos mais próximos entre outras amostras minoritárias
2. Escolha um vizinho aleatoriamente
3. Crie uma nova amostra no segmento de reta entre $x$ e esse vizinho

A fórmula: `new_sample = x + random(0, 1) * (neighbor - x)`

Isso interpola entre pontos minoritários reais, criando amostras na mesma região do espaço de features sem apenas copiar dados existentes.

```mermaid
flowchart LR
    subgraph Original["Pontos Minoritários Originais"]
        P1["x1 (1.0, 2.0)"]
        P2["x2 (1.5, 2.5)"]
        P3["x3 (2.0, 1.5)"]
    end
    subgraph SMOTE["Geração SMOTE"]
        direction TB
        S1["Escolher x1, vizinho x2"]
        S2["aleatório t = 0.4"]
        S3["new = x1 + 0.4*(x2-x1)"]
        S4["new = (1.2, 2.2)"]
        S1 --> S2 --> S3 --> S4
    end
    Original --> SMOTE
    subgraph Result["Conjunto Aumentado"]
        R1["x1 (1.0, 2.0)"]
        R2["x2 (1.5, 2.5)"]
        R3["x3 (2.0, 1.5)"]
        R4["sintético (1.2, 2.2)"]
    end
    SMOTE --> Result
```

### Estratégias de Amostragem Comparadas

**Sobreamostragem Aleatória (Random Oversampling):** duplica amostras minoritárias para igualar a contagem da classe majoritária.
- Prós: simples, sem perda de informação
- Contras: duplicatas exatas causam overfitting, aumenta o tempo de treinamento

**Subamostragem Aleatória (Random Undersampling):** remove amostras majoritárias para igualar a contagem da classe minoritária.
- Prós: treinamento rápido, simples
- Contras: descarta dados majoritários potencialmente úteis, maior variância

**SMOTE:** cria amostras minoritárias sintéticas via interpolação.
- Prós: gera novos pontos de dados, reduz overfitting em comparação com sobreamostragem aleatória
- Contras: pode criar amostras ruidosas perto da fronteira de decisão, não leva em conta a distribuição da classe majoritária

| Estratégia | Dados Alterados | Risco | Quando Usar |
|------------|-----------------|-------|-------------|
| Sobreamostragem | Minoritária duplicada | Overfitting | Conjuntos pequenos, desbalanceamento moderado |
| Subamostragem | Majoritária removida | Perda de informação | Conjuntos grandes, quando se deseja treino rápido |
| SMOTE | Minoritária sintética adicionada | Ruído na fronteira | Desbalanceamento moderado, amostras minoritárias suficientes para k-NN |

### Pesos de Classe (Class Weights)

Em vez de alterar os dados, altere como o modelo trata os erros. Atribua peso maior ao erro na classe minoritária.

Para um problema binário com 950 amostras negativas e 50 positivas:
- Peso para a classe negativa = $n_{\text{samples}} / (2 \cdot n_{\text{negative}}) = 1000 / (2 \cdot 950) = 0.526$
- Peso para a classe positiva = $n_{\text{samples}} / (2 \cdot n_{\text{positive}}) = 1000 / (2 \cdot 50) = 10.0$

A classe positiva recebe 19x o peso. Errar uma amostra positiva custa tanto quanto errar 19 amostras negativas. O modelo é forçado a prestar atenção à classe minoritária.

Na regressão logística, isso modifica a função de perda:

```math
\text{weighted\_loss} = -\sum \bigl( w_i \cdot [y_i \log(p_i) + (1-y_i) \log(1-p_i)] \bigr)
```

onde $w_i$ depende da classe da amostra $i$.

Pesos de classe são matematicamente equivalentes à sobreamostragem em valor esperado, mas sem criar novos pontos de dados. Isso os torna mais rápidos e evita o risco de overfitting de amostras duplicadas.

### Ajuste de Limiar (Threshold Tuning)

A maioria dos classificadores gera uma probabilidade. O limiar padrão é 0.5: se $P(\text{positive}) \ge 0.5$, prevê positivo. Mas 0.5 é arbitrário. Quando as classes são desbalanceadas, o limiar ótimo geralmente é muito menor.

O processo:
1. Treine um modelo
2. Obtenha as probabilidades previstas no conjunto de validação
3. Varra os limiares de 0.0 a 1.0
4. Calcule o F1 (ou a métrica escolhida) em cada limiar
5. Escolha o limiar que maximiza sua métrica

```mermaid
flowchart LR
    A[Modelo] --> B[Prever Probabilidades]
    B --> C[Varrer Limiares 0.0 a 1.0]
    C --> D[Calcular F1 em Cada]
    D --> E[Escolher Melhor Limiar]
    E --> F[Usar em Produção]
```

Um modelo pode gerar $P(\text{fraud}) = 0.15$ para uma transação fraudulenta. No limiar 0.5, ela é classificada como não fraude. No limiar 0.10, ela é capturada corretamente. A calibração da probabilidade importa menos do que o ranking -- desde que fraudes recebam probabilidades maiores que não fraudes, existe um limiar que as separa.

### Aprendizado Sensível ao Custo (Cost-Sensitive Learning)

Generalização dos pesos de classe. Em vez de custos uniformes, atribua custos específicos de erro de classificação:

| | Prever Positivo | Prever Negativo |
|--|---|---|
| Realmente Positivo | 0 (correto) | $C_{\text{FN}} = 100$ |
| Realmente Negativo | $C_{\text{FP}} = 1$ | 0 (correto) |

Perder uma transação fraudulenta (FN) custa 100x mais do que um falso alarme (FP). O modelo otimiza para o custo total, não para a contagem total de erros.

Essa é a abordagem mais fundamentada quando você consegue estimar custos do mundo real. Um diagnóstico de câncer perdido tem um custo muito diferente de um falso alarme que leva a uma biópsia extra. Tornar esses custos explícitos força os tradeoffs corretos.

### Fluxograma de Decisão

```mermaid
flowchart TD
    A[Início: Conjunto Desbalanceado] --> B{Quão desbalanceado?}
    B -->|"< 70/30"| C["Leve: tentar pesos de classe primeiro"]
    B -->|"70/30 a 95/5"| D["Moderado: SMOTE + pesos de classe"]
    B -->|"> 95/5"| E["Severo: combinar múltiplas estratégias"]
    C --> F{Dados suficientes?}
    D --> F
    E --> F
    F -->|"< 1000 amostras"| G["Sobreamostragem ou SMOTE, evitar subamostragem"]
    F -->|"1000-10000"| H["SMOTE + ajuste de limiar"]
    F -->|"> 10000"| I["Subamostragem OK, ou pesos de classe"]
    G --> J[Treinar + Avaliar com F1/AUPRC]
    H --> J
    I --> J
    J --> K{Recall alto o suficiente?}
    K -->|Não| L[Reduzir limiar]
    K -->|Sim| M{Precisão aceitável?}
    M -->|Não| N[Aumentar limiar ou adicionar features]
    M -->|Sim| O[Entregar]
```

```figure
class-imbalance
```

## Construa na prática

### Passo 1: Gerar um conjunto de dados desbalanceado

```python
import numpy as np


def make_imbalanced_data(n_majority=950, n_minority=50, seed=42):
    rng = np.random.RandomState(seed)

    X_maj = rng.randn(n_majority, 2) * 1.0 + np.array([0.0, 0.0])
    X_min = rng.randn(n_minority, 2) * 0.8 + np.array([2.5, 2.5])

    X = np.vstack([X_maj, X_min])
    y = np.concatenate([np.zeros(n_majority), np.ones(n_minority)])

    shuffle_idx = rng.permutation(len(y))
    return X[shuffle_idx], y[shuffle_idx]
```

### Passo 2: SMOTE do zero

```python
def euclidean_distance(a, b):
    return np.sqrt(np.sum((a - b) ** 2))


def find_k_neighbors(X, idx, k):
    distances = []
    for i in range(len(X)):
        if i == idx:
            continue
        d = euclidean_distance(X[idx], X[i])
        distances.append((i, d))
    distances.sort(key=lambda x: x[1])
    return [d[0] for d in distances[:k]]


def smote(X_minority, k=5, n_synthetic=100, seed=42):
    rng = np.random.RandomState(seed)
    n_samples = len(X_minority)
    k = min(k, n_samples - 1)
    synthetic = []

    for _ in range(n_synthetic):
        idx = rng.randint(0, n_samples)
        neighbors = find_k_neighbors(X_minority, idx, k)
        neighbor_idx = neighbors[rng.randint(0, len(neighbors))]
        t = rng.random()
        new_point = X_minority[idx] + t * (X_minority[neighbor_idx] - X_minority[idx])
        synthetic.append(new_point)

    return np.array(synthetic)
```

### Passo 3: Sobreamostragem e subamostragem aleatórias

```python
def random_oversample(X, y, seed=42):
    rng = np.random.RandomState(seed)
    classes, counts = np.unique(y, return_counts=True)
    max_count = counts.max()

    X_resampled = list(X)
    y_resampled = list(y)

    for cls, count in zip(classes, counts):
        if count < max_count:
            cls_indices = np.where(y == cls)[0]
            n_needed = max_count - count
            chosen = rng.choice(cls_indices, size=n_needed, replace=True)
            X_resampled.extend(X[chosen])
            y_resampled.extend(y[chosen])

    X_out = np.array(X_resampled)
    y_out = np.array(y_resampled)
    shuffle = rng.permutation(len(y_out))
    return X_out[shuffle], y_out[shuffle]


def random_undersample(X, y, seed=42):
    rng = np.random.RandomState(seed)
    classes, counts = np.unique(y, return_counts=True)
    min_count = counts.min()

    X_resampled = []
    y_resampled = []

    for cls in classes:
        cls_indices = np.where(y == cls)[0]
        chosen = rng.choice(cls_indices, size=min_count, replace=False)
        X_resampled.extend(X[chosen])
        y_resampled.extend(y[chosen])

    X_out = np.array(X_resampled)
    y_out = np.array(y_resampled)
    shuffle = rng.permutation(len(y_out))
    return X_out[shuffle], y_out[shuffle]
```

### Passo 4: Regressão logística com pesos de classe

```python
def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-np.clip(z, -500, 500)))


def logistic_regression_weighted(X, y, weights, lr=0.01, epochs=200):
    n_samples, n_features = X.shape
    w = np.zeros(n_features)
    b = 0.0

    for _ in range(epochs):
        z = X @ w + b
        pred = sigmoid(z)
        error = pred - y
        weighted_error = error * weights

        gradient_w = (X.T @ weighted_error) / n_samples
        gradient_b = np.mean(weighted_error)

        w -= lr * gradient_w
        b -= lr * gradient_b

    return w, b


def compute_class_weights(y):
    classes, counts = np.unique(y, return_counts=True)
    n_samples = len(y)
    n_classes = len(classes)
    weight_map = {}
    for cls, count in zip(classes, counts):
        weight_map[cls] = n_samples / (n_classes * count)
    return np.array([weight_map[yi] for yi in y])
```

### Passo 5: Ajuste de limiar

```python
def find_optimal_threshold(y_true, y_probs, metric="f1"):
    best_threshold = 0.5
    best_score = -1.0

    for threshold in np.arange(0.05, 0.96, 0.01):
        y_pred = (y_probs >= threshold).astype(int)
        tp = np.sum((y_pred == 1) & (y_true == 1))
        fp = np.sum((y_pred == 1) & (y_true == 0))
        fn = np.sum((y_pred == 0) & (y_true == 1))

        if metric == "f1":
            precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
            recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
            score = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0.0
        elif metric == "recall":
            score = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        elif metric == "precision":
            score = tp / (tp + fp) if (tp + fp) > 0 else 0.0

        if score > best_score:
            best_score = score
            best_threshold = threshold

    return best_threshold, best_score
```

### Passo 6: Funções de avaliação

```python
def confusion_matrix_values(y_true, y_pred):
    tp = np.sum((y_pred == 1) & (y_true == 1))
    tn = np.sum((y_pred == 0) & (y_true == 0))
    fp = np.sum((y_pred == 1) & (y_true == 0))
    fn = np.sum((y_pred == 0) & (y_true == 1))
    return tp, tn, fp, fn


def compute_metrics(y_true, y_pred):
    tp, tn, fp, fn = confusion_matrix_values(y_true, y_pred)
    accuracy = (tp + tn) / (tp + tn + fp + fn)
    precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0.0

    denom = np.sqrt(float((tp + fp) * (tp + fn) * (tn + fp) * (tn + fn)))
    mcc = (tp * tn - fp * fn) / denom if denom > 0 else 0.0

    return {
        "accuracy": accuracy,
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "mcc": mcc,
    }
```

### Passo 7: Comparar todas as abordagens

```python
X, y = make_imbalanced_data(950, 50, seed=42)
split = int(0.8 * len(y))
X_train, X_test = X[:split], X[split:]
y_train, y_test = y[:split], y[split:]

# Baseline: sem tratamento
w_base, b_base = logistic_regression_weighted(
    X_train, y_train, np.ones(len(y_train)), lr=0.1, epochs=300
)
probs_base = sigmoid(X_test @ w_base + b_base)
preds_base = (probs_base >= 0.5).astype(int)

# Sobreamostragem
X_over, y_over = random_oversample(X_train, y_train)
w_over, b_over = logistic_regression_weighted(
    X_over, y_over, np.ones(len(y_over)), lr=0.1, epochs=300
)
preds_over = (sigmoid(X_test @ w_over + b_over) >= 0.5).astype(int)

# SMOTE
minority_mask = y_train == 1
X_minority = X_train[minority_mask]
synthetic = smote(X_minority, k=5, n_synthetic=len(y_train) - 2 * int(minority_mask.sum()))
X_smote = np.vstack([X_train, synthetic])
y_smote = np.concatenate([y_train, np.ones(len(synthetic))])
w_sm, b_sm = logistic_regression_weighted(
    X_smote, y_smote, np.ones(len(y_smote)), lr=0.1, epochs=300
)
preds_smote = (sigmoid(X_test @ w_sm + b_sm) >= 0.5).astype(int)

# Pesos de classe
sample_weights = compute_class_weights(y_train)
w_cw, b_cw = logistic_regression_weighted(
    X_train, y_train, sample_weights, lr=0.1, epochs=300
)
probs_cw = sigmoid(X_test @ w_cw + b_cw)
preds_cw = (probs_cw >= 0.5).astype(int)

# Ajuste de limiar (ajustado em uma fatia de validação do conjunto de treino, não do conjunto de teste)
val_split = int(0.75 * len(y_train))
X_tr, X_val = X_train[:val_split], X_train[val_split:]
y_tr, y_val = y_train[:val_split], y_train[val_split:]
w_val, b_val = logistic_regression_weighted(
    X_tr, y_tr, compute_class_weights(y_tr), lr=0.1, epochs=300
)
probs_val = sigmoid(X_val @ w_val + b_val)
best_thresh, best_f1 = find_optimal_threshold(y_val, probs_val, metric="f1")
preds_thresh = (probs_cw >= best_thresh).astype(int)
```

O arquivo de código executa tudo isso em um único script e imprime os resultados.

## Use na prática

Com o scikit-learn e o imbalanced-learn, essas técnicas são comandos de uma linha:

```python
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, f1_score
from sklearn.model_selection import train_test_split
from imblearn.over_sampling import SMOTE
from imblearn.under_sampling import RandomUnderSampler
from imblearn.pipeline import Pipeline

X_train, X_test, y_train, y_test = train_test_split(X, y, stratify=y)

model_weighted = LogisticRegression(class_weight="balanced")
model_weighted.fit(X_train, y_train)
print(classification_report(y_test, model_weighted.predict(X_test)))

smote = SMOTE(random_state=42)
X_resampled, y_resampled = smote.fit_resample(X_train, y_train)
model_smote = LogisticRegression()
model_smote.fit(X_resampled, y_resampled)
print(classification_report(y_test, model_smote.predict(X_test)))

pipeline = Pipeline([
    ("smote", SMOTE()),
    ("model", LogisticRegression(class_weight="balanced")),
])
pipeline.fit(X_train, y_train)
print(classification_report(y_test, pipeline.predict(X_test)))
```

As implementações do zero mostram exatamente o que cada técnica faz. SMOTE é apenas interpolação k-NN na classe minoritária. Pesos de classe multiplicam a perda. O ajuste de limiar é um loop sobre pontos de corte. Nenhuma mágica.

## Entregue

Esta lição produz:
- `outputs/skill-imbalanced-data.md` -- um checklist de decisão para lidar com problemas de classificação desbalanceada

## Exercícios

1. **Borderline-SMOTE**: modifique a implementação do SMOTE para gerar amostras sintéticas apenas para pontos minoritários que estejam próximos da fronteira de decisão (aqueles cujos $k$-vizinhos mais próximos incluem amostras da classe majoritária). Compare os resultados com o SMOTE padrão em um conjunto de dados onde as classes se sobrepõem.

2. **Otimização por matriz de custo**: implemente aprendizado sensível ao custo onde a matriz de custo é um parâmetro. Crie uma função que receba uma matriz de custo e retorne previsões ótimas que minimizem o custo esperado. Teste com diferentes razões de custo (1:10, 1:100, 1:1000) e plote como o tradeoff precisão-recall muda.

3. **Calibração de limiar**: implemente o escalonamento de Platt (ajuste uma regressão logística nas saídas brutas do modelo para produzir probabilidades calibradas). Compare a curva precisão-recall antes e depois da calibração. Mostre que a calibração não altera o ranking (a AUC permanece a mesma), mas torna as probabilidades mais significativas.

4. **Ensemble com bagging balanceado**: treine múltiplos modelos, cada um em uma amostra bootstrap balanceada (todos os minoritários + subconjunto aleatório dos majoritários). Tire a média das previsões. Compare essa abordagem com um único modelo usando SMOTE. Meça tanto o desempenho quanto a variância entre execuções.

5. **Experimento de razão de desbalanceamento**: pegue um conjunto de dados balanceado e aumente progressivamente a razão de desbalanceamento (50/50, 70/30, 90/10, 95/5, 99/1). Para cada razão, treine com e sem SMOTE. Plote F1 vs. razão de desbalanceamento para ambas as abordagens. Em qual razão o SMOTE começa a fazer uma diferença significativa?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Desbalanceamento de classes | "Uma classe tem muito mais amostras" | A distribuição de classes no conjunto de dados é significativamente assimétrica, fazendo com que os modelos favoreçam a classe majoritária |
| SMOTE | "Sobreamostragem sintética" | Cria novas amostras minoritárias interpolando entre amostras minoritárias existentes e seus $k$-vizinhos minoritários mais próximos |
| Pesos de classe (Class weights) | "Tornar erros em classes raras mais caros" | Multiplicar a função de perda por pesos específicos de classe para que o modelo penalize mais fortemente erros na classe minoritária |
| Ajuste de limiar (Threshold tuning) | "Mover a fronteira de decisão" | Alterar o ponto de corte de probabilidade para classificação do padrão 0.5 para um valor que otimize a métrica desejada |
| Tradeoff precisão-recall | "Você não pode ter ambos" | Reduzir o limiar captura mais positivos (maior recall), mas também sinaliza mais falsos positivos (menor precisão), e vice-versa |
| AUPRC | "Área sob a curva PR" | Resume a curva precisão-recall em um único número; mais informativa do que a AUC-ROC quando as classes estão fortemente desbalanceadas |
| Coeficiente de Correlação de Matthews | "A métrica equilibrada" | Uma correlação entre rótulos previstos e reais que produz pontuação alta apenas quando o modelo tem bom desempenho em ambas as classes |
| Aprendizado sensível ao custo | "Erros diferentes custam quantias diferentes" | Incorporar custos reais de erro de classificação no objetivo de treinamento para que o modelo otimize pelo custo total, não pela contagem de erros |
| Sobreamostragem aleatória | "Duplicar a minoria" | Repetir amostras da classe minoritária para equilibrar as contagens de classes; simples, mas traz risco de overfitting nos pontos duplicados |

## Leitura complementar

- [SMOTE: Synthetic Minority Over-sampling Technique (Chawla et al., 2002)](https://arxiv.org/abs/1106.1813) -- o artigo original do SMOTE, ainda o trabalho mais citado sobre aprendizado desbalanceado
- [Learning from Imbalanced Data (He & Garcia, 2009)](https://ieeexplore.ieee.org/document/5128907) -- levantamento abrangente cobrindo amostragem, aprendizado sensível ao custo e abordagens algorítmicas
- [Documentação do imbalanced-learn](https://imbalanced-learn.org/stable/) -- biblioteca Python com variantes do SMOTE, estratégias de subamostragem e integração com pipelines
- [The Precision-Recall Plot Is More Informative than the ROC Plot (Saito & Rehmsmeier, 2015)](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0118432) -- quando e por que preferir curvas PR em vez de curvas ROC para problemas desbalanceados
