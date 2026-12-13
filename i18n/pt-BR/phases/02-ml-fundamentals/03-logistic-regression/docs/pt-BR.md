# Regressão Logística

> A regressão logística curva uma linha reta em uma curva em S para responder a perguntas de sim ou não com probabilidades.

**Tipo:** Construção
**Linguagens:** Python, Julia, Rust
**Pré-requisitos:** Fase 2 Lições 1-2 (O Que É ML, Regressão Linear)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar regressão logística do zero usando a função sigmoide e a perda de entropia cruzada binária (binary cross-entropy)
- Calcular e interpretar precisão (precision), revocação (recall), F1 score e a matriz de confusão para classificação binária
- Explicar por que o MSE falha na classificação e por que a entropia cruzada binária produz uma superfície de custo convexa
- Construir um modelo de regressão softmax para classificação multiclasse e avaliar os tradeoffs do ajuste de limiar (threshold)

## O problema

Você quer prever se um tumor é maligno ou benigno dado o seu tamanho. Você tenta regressão linear. Ela retorna números como 0,3 ou 1,7 ou -0,5. O que esses números significam? 1,7 é "muito maligno"? -0,5 é "muito benigno"? A regressão linear retorna números ilimitados. A classificação precisa de probabilidades limitadas entre 0 e 1, e uma decisão clara: sim ou não.

A regressão logística resolve isso. Ela pega a mesma combinação linear ($wx + b$) e a passa pela função sigmoide, que comprime qualquer número para o intervalo (0, 1). A saída é uma probabilidade. Você define um limiar (geralmente 0,5) e toma uma decisão.

Este é um dos algoritmos mais amplamente usados na prática. Apesar do nome, a regressão logística é um algoritmo de classificação, não de regressão. O nome vem da função logística (sigmoide) que ela utiliza.

## O conceito

### Por que a regressão linear falha na classificação

Imagine prever aprovação/reprovação (1/0) com base nas horas de estudo. A regressão linear ajusta uma linha através dos dados:

```
hours:  1   2   3   4   5   6   7   8   9   10
actual: 0   0   0   0   1   1   1   1   1   1
```

Um ajuste linear pode produzir previsões como -0,2 na hora 1 e 1,3 na hora 10. Esses valores não são probabilidades. Eles vão abaixo de 0 e acima de 1. Pior ainda, um único outlier (alguém que estudou 50 horas) arrastaria a linha inteira, mudando as previsões para todo mundo.

A classificação precisa de uma função que:
- Retorne valores entre 0 e 1 (probabilidades)
- Crie uma transição acentuada (uma fronteira de decisão)
- Não seja distorcida por outliers distantes da fronteira

### A Função Sigmoide

A função sigmoide faz exatamente isso:

```math
\sigma(z) = \frac{1}{1 + e^{-z}}
```

Propriedades:
- Quando $z$ é grande e positivo, $\sigma(z)$ se aproxima de 1
- Quando $z$ é grande e negativo, $\sigma(z)$ se aproxima de 0
- Quando $z = 0$, $\sigma(z) = 0.5$
- A saída está sempre entre 0 e 1
- A função é suave e diferenciável em todos os pontos

A derivada tem uma forma conveniente: $\sigma'(z) = \sigma(z) (1 - \sigma(z))$. Isso torna o cálculo do gradiente eficiente.

### Regressão Logística = Modelo Linear + Sigmoide

O modelo calcula $z = wx + b$ (igual à regressão linear) e, em seguida, aplica a sigmoide:

```mermaid
flowchart LR
    X[Features de entrada x] --> L["Linear: z = wx + b"]
    L --> S["Sigmoide: p = 1/(1+e^-z)"]
    S --> D{"p >= 0.5?"}
    D -->|Sim| P[Prever 1]
    D -->|Não| N[Prever 0]
```

A saída $p$ é interpretada como $P(y=1 \mid x)$, a probabilidade de a entrada pertencer à classe 1. A fronteira de decisão é onde $wx + b = 0$, o que faz a sigmoide retornar exatamente 0,5.

### Perda de Entropia Cruzada Binária (Binary Cross-Entropy)

Você não pode usar MSE para regressão logística. O MSE com uma sigmoide cria uma superfície de custo não convexa com muitos mínimos locais. Em vez disso, use entropia cruzada binária (log loss):

```math
\text{Loss} = -\frac{1}{n} \sum \left( y \log(p) + (1-y) \log(1-p) \right)
```

Por que isso funciona:
- Quando $y=1$ e $p$ está próximo de 1: $\log(1) = 0$, então a perda está próxima de 0 (correto, custo baixo)
- Quando $y=1$ e $p$ está próximo de 0: $\log(0)$ se aproxima de menos infinito, então a perda é enorme (errado, custo alto)
- Quando $y=0$ e $p$ está próximo de 0: $\log(1) = 0$, então a perda está próxima de 0 (correto, custo baixo)
- Quando $y=0$ e $p$ está próximo de 1: $\log(0)$ se aproxima de menos infinito, então a perda é enorme (errado, custo alto)

Essa função de perda é convexa para a regressão logística, então todo mínimo local é um mínimo global e a descida de gradiente não pode ficar presa em um mínimo ruim. Em dados perfeitamente separáveis, a perda continua caindo à medida que os pesos crescem, então não existe um mínimo finito; a regularização L2 resolve isso e torna o mínimo único.

### Descida de Gradiente para Regressão Logística

Os gradientes para a entropia cruzada binária com sigmoide têm uma forma limpa:

```math
\begin{aligned}
\frac{\partial L}{\partial w} &= \frac{1}{n} \sum (p - y) \, x \\
\frac{\partial L}{\partial b} &= \frac{1}{n} \sum (p - y)
\end{aligned}
```

Estes parecem idênticos aos gradientes da regressão linear. A diferença é que $p = \sigma(wx + b)$ em vez de $p = wx + b$. A sigmoide introduz a não linearidade, mas a regra de atualização do gradiente permanece a mesma.

```mermaid
flowchart TD
    A[Inicializar w=0, b=0] --> B[Forward pass: z = wx+b, p = sigmoid z]
    B --> C[Calcular perda: entropia cruzada binária]
    C --> D["Calcular gradientes: dw = (1/n) * sum((p-y)*x)"]
    D --> E[Atualizar: w = w - lr*dw, b = b - lr*db]
    E --> F{Convergiu?}
    F -->|Não| B
    F -->|Sim| G[Modelo treinado]
```

### A Fronteira de Decisão

Para uma entrada 2D (duas features), a fronteira de decisão é a linha onde:

```math
w_1 x_1 + w_2 x_2 + b = 0
```

Pontos de um lado são classificados como 1, pontos do outro lado como 0. A regressão logística sempre produz uma fronteira de decisão linear. Se você precisar de uma fronteira curva, adicione features polinomiais ou use um modelo não linear.

### Classificação Multiclasse com Softmax

A regressão logística binária lida com duas classes. Para $k$ classes, use a função softmax:

```math
\text{softmax}(z_i) = \frac{e^{z_i}}{\sum_j e^{z_j}}
```

Cada classe tem seu próprio vetor de pesos. O modelo calcula uma pontuação $z_i$ para cada classe e, em seguida, o softmax converte as pontuações em probabilidades que somam 1. A classe prevista é aquela com a maior probabilidade.

A função de perda torna-se a entropia cruzada categórica:

```math
\text{Loss} = -\frac{1}{n} \sum \sum_k y_k \log(p_k)
```

onde $y_k$ é 1 para a classe verdadeira e 0 para todas as outras (codificação one-hot).

### Métricas de Avaliação

A acurácia sozinha não é suficiente. Para um conjunto de dados com 95% negativos e 5% positivos, um modelo que sempre prevê negativo obtém 95% de acurácia, mas é inútil.

**Matriz de Confusão**:

| | Previsto Positivo | Previsto Negativo |
|---|---|---|
| Realmente Positivo | Verdadeiro Positivo (TP) | Falso Negativo (FN) |
| Realmente Negativo | Falso Positivo (FP) | Verdadeiro Negativo (TN) |

**Precisão (Precision)**: De todos os positivos previstos, quantos são realmente positivos?
```math
\text{Precision} = \frac{TP}{TP + FP}
```

**Revocação (Recall / Sensibilidade)**: De todos os positivos reais, quantos nós capturamos?
```math
\text{Recall} = \frac{TP}{TP + FN}
```

**F1 Score**: Média harmônica entre precisão e revocação. Equilibra ambas as métricas.
```math
F_1 = 2 \cdot \frac{\text{Precision} \cdot \text{Recall}}{\text{Precision} + \text{Recall}}
```

Quando priorizar:
- **Precisão**: quando falsos positivos são caros (filtro de spam, você não quer bloquear e-mail legítimo)
- **Revocação**: quando falsos negativos são caros (rastreamento de câncer, você não quer deixar passar um tumor)
- **F1**: quando você precisa de uma única métrica equilibrada

```figure
logistic-sigmoid
```

## Construa na prática

### Passo 1: Função sigmoide e geração de dados

```python
import random
import math

def sigmoid(z):
    z = max(-500, min(500, z))
    return 1.0 / (1.0 + math.exp(-z))


random.seed(42)
N = 200
X = []
y = []

for _ in range(N // 2):
    X.append([random.gauss(2, 1), random.gauss(2, 1)])
    y.append(0)

for _ in range(N // 2):
    X.append([random.gauss(5, 1), random.gauss(5, 1)])
    y.append(1)

combined = list(zip(X, y))
random.shuffle(combined)
X, y = zip(*combined)
X = list(X)
y = list(y)

print(f"Generated {N} samples (2 classes, 2 features)")
print(f"Class 0 center: (2, 2), Class 1 center: (5, 5)")
print(f"First 5 samples:")
for i in range(5):
    print(f"  Features: [{X[i][0]:.2f}, {X[i][1]:.2f}], Label: {y[i]}")
```

### Passo 2: Regressão logística do zero

```python
class LogisticRegression:
    def __init__(self, n_features, learning_rate=0.01):
        self.weights = [0.0] * n_features
        self.bias = 0.0
        self.lr = learning_rate
        self.loss_history = []

    def predict_proba(self, x):
        z = sum(w * xi for w, xi in zip(self.weights, x)) + self.bias
        return sigmoid(z)

    def predict(self, x, threshold=0.5):
        return 1 if self.predict_proba(x) >= threshold else 0

    def compute_loss(self, X, y):
        n = len(y)
        total = 0.0
        for i in range(n):
            p = self.predict_proba(X[i])
            p = max(1e-15, min(1 - 1e-15, p))
            total += y[i] * math.log(p) + (1 - y[i]) * math.log(1 - p)
        return -total / n

    def fit(self, X, y, epochs=1000, print_every=200):
        n = len(y)
        n_features = len(X[0])
        for epoch in range(epochs):
            dw = [0.0] * n_features
            db = 0.0
            for i in range(n):
                p = self.predict_proba(X[i])
                error = p - y[i]
                for j in range(n_features):
                    dw[j] += error * X[i][j]
                db += error
            for j in range(n_features):
                self.weights[j] -= self.lr * (dw[j] / n)
            self.bias -= self.lr * (db / n)
            loss = self.compute_loss(X, y)
            self.loss_history.append(loss)
            if epoch % print_every == 0:
                print(f"  Epoch {epoch:4d} | Loss: {loss:.4f} | w: [{self.weights[0]:.3f}, {self.weights[1]:.3f}] | b: {self.bias:.3f}")
        return self

    def accuracy(self, X, y):
        correct = sum(1 for i in range(len(y)) if self.predict(X[i]) == y[i])
        return correct / len(y)


split = int(0.8 * N)
X_train, X_test = X[:split], X[split:]
y_train, y_test = y[:split], y[split:]

print("\n=== Training Logistic Regression ===")
model = LogisticRegression(n_features=2, learning_rate=0.1)
model.fit(X_train, y_train, epochs=1000, print_every=200)

print(f"\nTrain accuracy: {model.accuracy(X_train, y_train):.4f}")
print(f"Test accuracy:  {model.accuracy(X_test, y_test):.4f}")
print(f"Weights: [{model.weights[0]:.4f}, {model.weights[1]:.4f}]")
print(f"Bias: {model.bias:.4f}")
```

### Passo 3: Matriz de confusão e métricas do zero

```python
class ClassificationMetrics:
    def __init__(self, y_true, y_pred):
        self.tp = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 1)
        self.tn = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 0)
        self.fp = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 1)
        self.fn = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 0)

    def accuracy(self):
        total = self.tp + self.tn + self.fp + self.fn
        return (self.tp + self.tn) / total if total > 0 else 0

    def precision(self):
        denom = self.tp + self.fp
        return self.tp / denom if denom > 0 else 0

    def recall(self):
        denom = self.tp + self.fn
        return self.tp / denom if denom > 0 else 0

    def f1(self):
        p = self.precision()
        r = self.recall()
        return 2 * p * r / (p + r) if (p + r) > 0 else 0

    def print_confusion_matrix(self):
        print(f"\n  Confusion Matrix:")
        print(f"                  Predicted")
        print(f"                  Pos   Neg")
        print(f"  Actual Pos     {self.tp:4d}  {self.fn:4d}")
        print(f"  Actual Neg     {self.fp:4d}  {self.tn:4d}")

    def print_report(self):
        self.print_confusion_matrix()
        print(f"\n  Accuracy:  {self.accuracy():.4f}")
        print(f"  Precision: {self.precision():.4f}")
        print(f"  Recall:    {self.recall():.4f}")
        print(f"  F1 Score:  {self.f1():.4f}")


y_pred_test = [model.predict(x) for x in X_test]
print("\n=== Classification Report (Test Set) ===")
metrics = ClassificationMetrics(y_test, y_pred_test)
metrics.print_report()
```

### Passo 4: Análise da fronteira de decisão

```python
print("\n=== Decision Boundary ===")
w1, w2 = model.weights
b = model.bias
print(f"Decision boundary: {w1:.4f}*x1 + {w2:.4f}*x2 + {b:.4f} = 0")
if abs(w2) > 1e-10:
    print(f"Solved for x2:     x2 = {-w1/w2:.4f}*x1 + {-b/w2:.4f}")

print("\nSample predictions near the boundary:")
test_points = [
    [3.0, 3.0],
    [3.5, 3.5],
    [4.0, 4.0],
    [2.5, 2.5],
    [5.0, 5.0],
]
for point in test_points:
    prob = model.predict_proba(point)
    pred = model.predict(point)
    print(f"  [{point[0]}, {point[1]}] -> prob={prob:.4f}, class={pred}")
```

### Passo 5: Multiclasse com softmax

```python
class SoftmaxRegression:
    def __init__(self, n_features, n_classes, learning_rate=0.01):
        self.n_features = n_features
        self.n_classes = n_classes
        self.lr = learning_rate
        self.weights = [[0.0] * n_features for _ in range(n_classes)]
        self.biases = [0.0] * n_classes

    def softmax(self, scores):
        max_score = max(scores)
        exp_scores = [math.exp(s - max_score) for s in scores]
        total = sum(exp_scores)
        return [e / total for e in exp_scores]

    def predict_proba(self, x):
        scores = [
            sum(self.weights[k][j] * x[j] for j in range(self.n_features)) + self.biases[k]
            for k in range(self.n_classes)
        ]
        return self.softmax(scores)

    def predict(self, x):
        probs = self.predict_proba(x)
        return probs.index(max(probs))

    def fit(self, X, y, epochs=1000, print_every=200):
        n = len(y)
        for epoch in range(epochs):
            grad_w = [[0.0] * self.n_features for _ in range(self.n_classes)]
            grad_b = [0.0] * self.n_classes
            total_loss = 0.0
            for i in range(n):
                probs = self.predict_proba(X[i])
                for k in range(self.n_classes):
                    target = 1.0 if y[i] == k else 0.0
                    error = probs[k] - target
                    for j in range(self.n_features):
                        grad_w[k][j] += error * X[i][j]
                    grad_b[k] += error
                true_prob = max(probs[y[i]], 1e-15)
                total_loss -= math.log(true_prob)
            for k in range(self.n_classes):
                for j in range(self.n_features):
                    self.weights[k][j] -= self.lr * (grad_w[k][j] / n)
                self.biases[k] -= self.lr * (grad_b[k] / n)
            if epoch % print_every == 0:
                print(f"  Epoch {epoch:4d} | Loss: {total_loss / n:.4f}")
        return self

    def accuracy(self, X, y):
        correct = sum(1 for i in range(len(y)) if self.predict(X[i]) == y[i])
        return correct / len(y)


random.seed(42)
X_3class = []
y_3class = []

centers = [(1, 1), (5, 1), (3, 5)]
for label, (cx, cy) in enumerate(centers):
    for _ in range(50):
        X_3class.append([random.gauss(cx, 0.8), random.gauss(cy, 0.8)])
        y_3class.append(label)

combined = list(zip(X_3class, y_3class))
random.shuffle(combined)
X_3class, y_3class = zip(*combined)
X_3class = list(X_3class)
y_3class = list(y_3class)

split_3 = int(0.8 * len(X_3class))
X_train_3 = X_3class[:split_3]
y_train_3 = y_3class[:split_3]
X_test_3 = X_3class[split_3:]
y_test_3 = y_3class[split_3:]

print("\n=== Multi-class Softmax Regression (3 classes) ===")
softmax_model = SoftmaxRegression(n_features=2, n_classes=3, learning_rate=0.1)
softmax_model.fit(X_train_3, y_train_3, epochs=1000, print_every=200)
print(f"\nTrain accuracy: {softmax_model.accuracy(X_train_3, y_train_3):.4f}")
print(f"Test accuracy:  {softmax_model.accuracy(X_test_3, y_test_3):.4f}")

print("\nSample predictions:")
for i in range(5):
    probs = softmax_model.predict_proba(X_test_3[i])
    pred = softmax_model.predict(X_test_3[i])
    print(f"  True: {y_test_3[i]}, Predicted: {pred}, Probs: [{', '.join(f'{p:.3f}' for p in probs)}]")
```

### Passo 6: Ajuste de limiar (threshold tuning)

```python
print("\n=== Threshold Tuning ===")
print("Default threshold: 0.5. Adjusting the threshold trades precision for recall.\n")

thresholds = [0.3, 0.4, 0.5, 0.6, 0.7]
print(f"{'Threshold':>10} {'Accuracy':>10} {'Precision':>10} {'Recall':>10} {'F1':>10}")
print("-" * 52)

for t in thresholds:
    y_pred_t = [1 if model.predict_proba(x) >= t else 0 for x in X_test]
    m = ClassificationMetrics(y_test, y_pred_t)
    print(f"{t:>10.1f} {m.accuracy():>10.4f} {m.precision():>10.4f} {m.recall():>10.4f} {m.f1():>10.4f}")
```

## Use na prática

Agora a mesma coisa com scikit-learn.

```python
from sklearn.linear_model import LogisticRegression as SklearnLR
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score
from sklearn.metrics import confusion_matrix, classification_report
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
import numpy as np

np.random.seed(42)
X_0 = np.random.randn(100, 2) + [2, 2]
X_1 = np.random.randn(100, 2) + [5, 5]
X_sk = np.vstack([X_0, X_1])
y_sk = np.array([0] * 100 + [1] * 100)

X_tr, X_te, y_tr, y_te = train_test_split(X_sk, y_sk, test_size=0.2, random_state=42)

scaler = StandardScaler()
X_tr_sc = scaler.fit_transform(X_tr)
X_te_sc = scaler.transform(X_te)

lr = SklearnLR()
lr.fit(X_tr_sc, y_tr)
y_pred = lr.predict(X_te_sc)

print("=== Scikit-learn Logistic Regression ===")
print(f"Accuracy:  {accuracy_score(y_te, y_pred):.4f}")
print(f"Precision: {precision_score(y_te, y_pred):.4f}")
print(f"Recall:    {recall_score(y_te, y_pred):.4f}")
print(f"F1:        {f1_score(y_te, y_pred):.4f}")
print(f"\nConfusion Matrix:\n{confusion_matrix(y_te, y_pred)}")
print(f"\nClassification Report:\n{classification_report(y_te, y_pred)}")
```

Sua implementação do zero produz a mesma fronteira de decisão e métricas. O scikit-learn adiciona opções de solver (liblinear, lbfgs, saga), regularização automática, estratégias multiclasse (one-vs-rest, multinomial) e otimizações de estabilidade numérica.

## Entregue

Esta lição produz:
- `code/logistic_regression.py` - regressão logística do zero com métricas
- `code/main.rs` - o mesmo código em Rust, apenas stdlib. Execute com `rustc --edition 2021 code/main.rs && ./main`.

## Exercícios

1. Gere um conjunto de dados que NÃO seja linearmente separável (por exemplo, dois círculos concêntricos). Treine a regressão logística e observe sua falha. Em seguida, adicione features polinomiais ($x_1^2, x_2^2, x_1 x_2$) e treine novamente. Mostre que a acurácia melhora.
2. Implemente uma matriz de confusão multiclasse para o modelo softmax de 3 classes. Calcule a precisão e a revocação por classe. Qual classe é mais difícil de classificar?
3. Construa uma curva ROC do zero. Para 100 valores de limiar de 0 a 1, calcule a taxa de verdadeiros positivos e a taxa de falsos positivos. Calcule a AUC (área sob a curva) usando a regra do trapézio.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Regressão logística | "Regressão para classificação" | Um modelo linear seguido de uma função sigmoide que retorna probabilidades de classe |
| Função sigmoide | "A curva em S" | A função $1/(1+e^{-z})$ que mapeia qualquer número real para o intervalo (0, 1) |
| Entropia cruzada binária | "Log loss" | A função de perda $-[y \log(p) + (1-y) \log(1-p)]$ que penaliza severamente previsões confiantes erradas |
| Fronteira de decisão | "A linha divisória" | A superfície onde a probabilidade de saída do modelo é igual a 0,5, separando as classes previstas |
| Softmax | "Sigmoide multiclasse" | Uma função que converte um vetor de pontuações em probabilidades que somam 1 |
| Precisão (Precision) | "Quantos selecionados são relevantes" | $TP / (TP + FP)$, a fração de previsões positivas que são realmente positivas |
| Revocação (Recall) | "Quantos relevantes são selecionados" | $TP / (TP + FN)$, a fração de positivos reais que o modelo identifica corretamente |
| F1 score | "Acurácia equilibrada" | A média harmônica entre precisão e revocação: $2PR / (P+R)$ |
| Matriz de confusão | "O detalhamento de erros" | Uma tabela mostrando contagens de TP, TN, FP, FN para cada par de classes |
| Limiar (Threshold) | "O ponto de corte" | O valor de probabilidade acima do qual o modelo prevê a classe 1 (padrão 0,5, ajustável) |
| Codificação one-hot | "Colunas binárias para categorias" | Representar a classe $k$ como um vetor de zeros com um 1 na posição $k$ |
| Entropia cruzada categórica | "Log loss multiclasse" | A extensão da entropia cruzada binária para $k$ classes usando rótulos com codificação one-hot |
