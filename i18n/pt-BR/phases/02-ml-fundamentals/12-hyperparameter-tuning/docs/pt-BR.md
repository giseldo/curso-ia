# Ajuste de Hiperparâmetros

> Hiperparâmetros são os botões que você ajusta antes do treinamento começar. Ajustá-los bem é a diferença entre um modelo medíocre e um excelente.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 2, Lição 11 (Métodos Ensemble)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar busca em grade (grid search), busca aleatória (random search) e otimização bayesiana do zero e comparar sua eficiência amostral
- Explicar por que a busca aleatória supera a busca em grade quando a maioria dos hiperparâmetros possui baixa dimensionalidade efetiva
- Construir um loop de otimização bayesiana usando um modelo substituto (surrogate model) e uma função de aquisição para guiar a busca
- Projetar uma estratégia de ajuste de hiperparâmetros que evite overfitting no conjunto de validação por meio de validação cruzada adequada

## O problema

Seu modelo de gradient boosting possui taxa de aprendizado, número de árvores, profundidade máxima, mínimo de amostras por folha, razão de subamostragem e razão de amostragem de colunas. São seis hiperparâmetros. Se cada um tiver 5 valores razoáveis, a grade terá $5^6 = 15{,}625$ combinações. Treinar cada uma leva 10 segundos. Isso dá 43 horas de computação para testar todas.

A busca em grade é a abordagem óbvia e a pior em escala. A busca aleatória se sai melhor com menos computação. A otimização bayesiana se sai ainda melhor ao aprender com avaliações anteriores. Saber qual estratégia usar, e quais hiperparâmetros realmente importam, economiza dias de tempo de GPU desperdiçado.

## O conceito

### Parâmetros vs. Hiperparâmetros

Parâmetros são aprendidos durante o treinamento (pesos, vieses, limiares de divisão). Hiperparâmetros são definidos antes do início do treinamento e controlam como o aprendizado acontece.

| Hiperparâmetro | O que controla | Faixa típica |
|---------------|----------------|--------------|
| Taxa de aprendizado (learning rate) | Tamanho do passo por atualização | 0.001 a 1.0 |
| Número de árvores/épocas | Por quanto tempo treinar | 10 a 10.000 |
| Profundidade máxima | Complexidade do modelo | 1 a 30 |
| Regularização ($\lambda$) | Prevenção de overfitting | 0.0001 a 100 |
| Tamanho do batch | Ruído na estimativa do gradiente | 16 a 512 |
| Taxa de dropout | Fração de neurônios desativados | 0.0 a 0.5 |

### Busca em Grade (Grid Search)

A busca em grade avalia cada combinação dos valores especificados. É exaustiva e fácil de entender, mas escala exponencialmente com o número de hiperparâmetros.

```text
Grade para 2 hiperparâmetros:

  learning_rate: [0.01, 0.1, 1.0]
  max_depth:     [3, 5, 7]

  Avaliações: 3 x 3 = 9 combinações

  (0.01, 3)  (0.01, 5)  (0.01, 7)
  (0.1,  3)  (0.1,  5)  (0.1,  7)
  (1.0,  3)  (1.0,  5)  (1.0,  7)
```

A busca em grade tem uma falha fundamental: se um hiperparâmetro importa e o outro não, a maioria das avaliações é desperdiçada. Você obtém apenas 3 valores únicos do parâmetro importante a partir de 9 avaliações.

### Busca Aleatória (Random Search)

A busca aleatória amostra hiperparâmetros a partir de distribuições em vez de uma grade. Com o mesmo orçamento de 9 avaliações, você obtém 9 valores únicos de cada hiperparâmetro.

```mermaid
flowchart LR
    subgraph Grid Search
        G1[3 taxas de aprendizado únicas]
        G2[3 profundidades máximas únicas]
        G3[9 avaliações no total]
    end

    subgraph Random Search
        R1[9 taxas de aprendizado únicas]
        R2[9 profundidades máximas únicas]
        R3[9 avaliações no total]
    end
```

Por que a busca aleatória supera a busca em grade (Bergstra & Bengio, 2012):

- A maioria dos hiperparâmetros tem baixa dimensionalidade efetiva. Geralmente apenas 1 ou 2 de 6 hiperparâmetros importam para um determinado problema.
- A busca em grade desperdiça avaliações em dimensões sem importância.
- A busca aleatória cobre as dimensões importantes de forma mais densa para o mesmo orçamento.
- Com 60 tentativas aleatórias, você tem 95% de chance de encontrar um ponto dentro de 5% do ótimo (se houver um no espaço de busca).

### Otimização Bayesiana

A busca aleatória ignora os resultados anteriores. Ela não aprende que taxas de aprendizado altas causam divergência ou que profundidade 3 supera consistentemente a profundidade 10. A otimização bayesiana usa avaliações passadas para decidir onde buscar em seguida.

```mermaid
flowchart TD
    A[Definir espaço de busca] --> B[Avaliar pontos aleatórios iniciais]
    B --> C[Ajustar modelo substituto aos resultados]
    C --> D[Usar função de aquisição para escolher o próximo ponto]
    D --> E[Avaliar o modelo nesse ponto]
    E --> F{Orçamento esgotado?}
    F -->|Não| C
    F -->|Sim| G[Retornar os melhores hiperparâmetros encontrados]
```

Os dois componentes-chave:

**Modelo substituto (surrogate model):** Um modelo barato de avaliar (geralmente um processo gaussiano) que aproxima a função objetivo cara. Ele fornece tanto uma previsão quanto uma estimativa de incerteza em qualquer ponto do espaço de busca.

**Função de aquisição (acquisition function):** Decide onde avaliar em seguida equilibrando explotação (buscar perto de bons pontos conhecidos) e exploração (buscar onde a incerteza é alta). Escolhas comuns:

- **Expected Improvement (EI):** Quanta melhoria em relação ao melhor resultado atual esperamos neste ponto?
- **Upper Confidence Bound (UCB):** Previsão somada a um múltiplo da incerteza. UCB maior significa ponto promissor ou pouco explorado.
- **Probability of Improvement (PI):** Qual é a probabilidade de este ponto superar o melhor atual?

A otimização bayesiana normalmente encontra hiperparâmetros melhores do que a busca aleatória com 2 a 5 vezes menos avaliações. O custo de ajustar o modelo substituto é desprezível em comparação com o treinamento do modelo real.

### Parada Antecipada (Early Stopping)

Nem toda execução de treinamento precisa terminar. Se uma configuração é claramente ruim após 10 épocas, interrompa-a e siga em frente. Isso é parada antecipada no contexto de busca de hiperparâmetros.

Estratégias:
- **Baseada em paciência (patience-based):** Para se a perda de validação não melhorar por N épocas consecutivas
- **Poda pela mediana (median pruning):** Para se o resultado intermediário da tentativa for pior do que a mediana das tentativas concluídas no mesmo passo
- **Hyperband:** Aloca orçamentos pequenos para muitas configurações e, em seguida, aumenta progressivamente o orçamento para as melhores

O Hyperband é particularmente eficaz. Ele inicia 81 configurações com 1 época cada, mantém o terço superior, dá a elas 3 épocas, mantém o terço superior e assim por diante. Isso encontra boas configurações de 10 a 50 vezes mais rápido do que avaliar todas as configurações com o orçamento completo.

### Agendadores de Taxa de Aprendizado (Learning Rate Schedulers)

A taxa de aprendizado é quase sempre o hiperparâmetro mais importante. Em vez de mantê-la fixa, os agendadores (schedulers) a ajustam durante o treinamento.

| Agendador | Fórmula | Quando usar |
|-----------|---------|-------------|
| Step decay | Multiplica por 0.1 a cada N épocas | Treinamento clássico de CNNs |
| Cosine annealing | $\text{lr} \cdot 0.5 \cdot (1 + \cos(\pi t / T))$ | Padrão moderno |
| Warmup + decay | Aumento linear seguido de decaimento cosseno | Transformers |
| One-cycle | Aumenta e depois diminui ao longo de um ciclo | Convergência rápida |
| Reduce on plateau | Reduz por um fator quando a métrica estagna | Padrão seguro |

### Importância dos Hiperparâmetros

Nem todos os hiperparâmetros importam igualmente. Pesquisas sobre random forests (Probst et al., 2019) e gradient boosting mostram padrões consistentes:

**Alta importância:**
- Taxa de aprendizado (sempre ajuste primeiro)
- Número de estimadores / épocas (use parada antecipada em vez de ajustar)
- Força da regularização

**Média importância:**
- Profundidade máxima / número de camadas
- Mínimo de amostras por folha / weight decay
- Razão de subamostragem (subsample ratio)

**Baixa importância:**
- Máximo de features (para random forests)
- Escolha específica de função de ativação
- Tamanho do batch (dentro de uma faixa razoável)

Ajuste os importantes primeiro, deixe o restante nos valores padrão.

### Estratégia Prática

```mermaid
flowchart TD
    A[Começar com os padrões] --> B[Busca aleatória grossa: 20-50 tentativas]
    B --> C[Identificar hiperparâmetros importantes]
    C --> D[Busca aleatória fina ou bayesiana: 50-100 tentativas no espaço reduzido]
    D --> E[Modelo final com os melhores hiperparâmetros]
    E --> F[Retreinar em todos os dados de treino]
```

O fluxo de trabalho concreto:

1. **Comece com os padrões da biblioteca.** Eles são escolhidos por profissionais experientes e geralmente já entregam 80% do caminho.
2. **Busca aleatória grossa.** Faixas amplas, 20 a 50 tentativas. Use parada antecipada para encerrar execuções ruins rapidamente.
3. **Analise os resultados.** Quais hiperparâmetros se correlacionam com o desempenho? Estreite o espaço de busca.
4. **Busca fina.** Otimização bayesiana ou busca aleatória focada no espaço reduzido. 50 a 100 tentativas.
5. **Retreine em todos os dados de treinamento** com os melhores hiperparâmetros encontrados.

### Integração com Validação Cruzada

Ajustar hiperparâmetros em uma única divisão de validação é arriscado. Os melhores hiperparâmetros podem sofrer overfitting no fold de validação específico. A validação cruzada aninhada (nested cross-validation) resolve isso usando dois loops:

- **Loop externo** (avaliação): divide os dados em treino+validação e teste. Reporta desempenho sem viés.
- **Loop interno** (ajuste): divide treino+validação em treino e validação. Encontra os melhores hiperparâmetros.

```mermaid
flowchart TD
    D[Conjunto Completo] --> O1[Fold Externo 1: Teste]
    D --> O2[Fold Externo 2: Teste]
    D --> O3[Fold Externo 3: Teste]
    D --> O4[Fold Externo 4: Teste]
    D --> O5[Fold Externo 5: Teste]

    O1 --> I1[CV interna de 5 folds nos dados restantes]
    I1 --> T1[Melhores hiperparâmetros para o fold 1]
    T1 --> E1[Avaliar no fold de teste externo 1]

    O2 --> I2[CV interna de 5 folds nos dados restantes]
    I2 --> T2[Melhores hiperparâmetros para o fold 2]
    T2 --> E2[Avaliar no fold de teste externo 2]
```

Cada fold externo encontra seus próprios melhores hiperparâmetros de forma independente. As pontuações externas são uma estimativa imparcial do desempenho de generalização.

Com o sklearn:

```python
from sklearn.model_selection import cross_val_score, GridSearchCV
from sklearn.ensemble import GradientBoostingRegressor

inner_cv = GridSearchCV(
    GradientBoostingRegressor(),
    param_grid={
        "learning_rate": [0.01, 0.05, 0.1],
        "max_depth": [2, 3, 5],
        "n_estimators": [50, 100, 200],
    },
    cv=5,
    scoring="neg_mean_squared_error",
)

outer_scores = cross_val_score(
    inner_cv, X, y, cv=5, scoring="neg_mean_squared_error"
)

print(f"Nested CV MSE: {-outer_scores.mean():.4f} +/- {outer_scores.std():.4f}")
```

Isso é caro (5 folds externos x 5 folds internos x 27 pontos da grade = 675 ajustes de modelo), mas fornece uma estimativa de desempenho confiável. Use quando for reportar resultados finais em artigos ou quando o impacto da decisão for alto.

### Dicas Práticas

**Comece pela taxa de aprendizado.** Ela é sempre o hiperparâmetro mais importante para métodos baseados em gradiente. Uma taxa de aprendizado ruim torna todo o resto irrelevante. Fixe os outros hiperparâmetros nos valores padrão e varie a taxa de aprendizado primeiro.

**Use distribuições log-uniformes para taxa de aprendizado e regularização.** A diferença entre 0.001 e 0.01 importa tanto quanto a diferença entre 0.1 e 1.0. Buscar linearmente desperdiça orçamento na extremidade maior.

**Use parada antecipada em vez de ajustar n_estimators.** Para boosting e redes neurais, defina `n_estimators` ou épocas com um valor alto e deixe a parada antecipada decidir quando parar. Isso remove um hiperparâmetro da busca.

**Alocação de orçamento.** Gaste 60% do seu orçamento de ajuste nos 2 hiperparâmetros mais importantes. Gaste os 40% restantes em todo o resto. Os 2 principais respondem pela maior parte da variação de desempenho.

**A escala importa.** Nunca busque o tamanho do batch em escala logarítmica (16, 32, 64 estão ótimos). Sempre busque a taxa de aprendizado em escala logarítmica. Combine a distribuição de busca com a forma como o hiperparâmetro afeta o modelo.

| Tipo de Modelo | Principais Hiperparâmetros | Busca Recomendada | Orçamento |
|----------------|---------------------------|-------------------|-----------|
| Random Forest | n_estimators, max_depth, min_samples_leaf | Busca aleatória, 50 tentativas | Baixo (treino rápido) |
| Gradient Boosting | learning_rate, n_estimators, max_depth | Bayesiana, 100 tentativas + early stopping | Médio |
| Rede Neural | learning_rate, weight_decay, batch_size | Bayesiana ou aleatória, 100+ tentativas | Alto (treino lento) |
| SVM | C, gamma (kernel RBF) | Grade em escala log, 25-50 tentativas | Baixo (2 params) |
| Lasso/Ridge | alpha | Busca 1D em escala log, 20 tentativas | Muito baixo |
| XGBoost | learning_rate, max_depth, subsample, colsample | Bayesiana, 100-200 tentativas + early stopping | Médio |

**Na dúvida:** busca aleatória com 2x o número de hiperparâmetros em tentativas (por exemplo, 6 hiperparâmetros = no mínimo 12+ tentativas). Você vai se surpreender com a frequência com que a busca aleatória com 50 tentativas supera uma busca em grade cuidadosamente projetada.

```figure
k-fold-cv
```

## Construa na prática

### Passo 1: Busca em Grade do Zero

O código em `code/tuning.py` implementa busca em grade, busca aleatória e um otimizador bayesiano simples do zero.

```python
def grid_search(model_fn, param_grid, X_train, y_train, X_val, y_val):
    keys = list(param_grid.keys())
    values = list(param_grid.values())
    best_score = -float("inf")
    best_params = None
    n_evals = 0

    for combo in itertools.product(*values):
        params = dict(zip(keys, combo))
        model = model_fn(**params)
        model.fit(X_train, y_train)
        score = evaluate(model, X_val, y_val)
        n_evals += 1

        if score > best_score:
            best_score = score
            best_params = params

    return best_params, best_score, n_evals
```

### Passo 2: Busca Aleatória do Zero

```python
def random_search(model_fn, param_distributions, X_train, y_train,
                  X_val, y_val, n_iter=50, seed=42):
    rng = np.random.RandomState(seed)
    best_score = -float("inf")
    best_params = None

    for _ in range(n_iter):
        params = {k: sample(v, rng) for k, v in param_distributions.items()}
        model = model_fn(**params)
        model.fit(X_train, y_train)
        score = evaluate(model, X_val, y_val)

        if score > best_score:
            best_score = score
            best_params = params

    return best_params, best_score, n_iter
```

### Passo 3: Otimização Bayesiana (Simplificada)

A ideia central: ajustar um processo gaussiano aos pares observados `(hiperparâmetro, pontuação)` e, em seguida, usar uma função de aquisição para decidir onde olhar em seguida.

```python
class SimpleBayesianOptimizer:
    def __init__(self, search_space, n_initial=5):
        self.search_space = search_space
        self.n_initial = n_initial
        self.X_observed = []
        self.y_observed = []

    def _kernel(self, x1, x2, length_scale=1.0):
        dists = np.sum((x1[:, None, :] - x2[None, :, :]) ** 2, axis=2)
        return np.exp(-0.5 * dists / length_scale ** 2)

    def _fit_gp(self, X_new):
        X_obs = np.array(self.X_observed)
        y_obs = np.array(self.y_observed)
        y_mean = y_obs.mean()
        y_centered = y_obs - y_mean

        K = self._kernel(X_obs, X_obs) + 1e-4 * np.eye(len(X_obs))
        K_star = self._kernel(X_new, X_obs)

        L = np.linalg.cholesky(K)
        alpha = np.linalg.solve(L.T, np.linalg.solve(L, y_centered))
        mu = K_star @ alpha + y_mean

        v = np.linalg.solve(L, K_star.T)
        var = 1.0 - np.sum(v ** 2, axis=0)
        var = np.maximum(var, 1e-6)

        return mu, var

    def _expected_improvement(self, mu, var, best_y):
        sigma = np.sqrt(var)
        z = (mu - best_y) / (sigma + 1e-10)
        ei = sigma * (z * norm_cdf(z) + norm_pdf(z))
        return ei

    def suggest(self):
        if len(self.X_observed) < self.n_initial:
            return sample_random(self.search_space)

        candidates = [sample_random(self.search_space) for _ in range(500)]
        X_cand = np.array([to_vector(c) for c in candidates])
        mu, var = self._fit_gp(X_cand)
        ei = self._expected_improvement(mu, var, max(self.y_observed))
        return candidates[np.argmax(ei)]

    def observe(self, params, score):
        self.X_observed.append(to_vector(params))
        self.y_observed.append(score)
```

O modelo substituto GP fornece duas coisas em cada ponto candidato: uma pontuação prevista (`mu`) e uma incerteza (`var`). O Expected Improvement equilibra isso: ele favorece pontos onde o modelo prevê pontuações altas OU onde a incerteza é alta. No início, a maioria dos pontos tem alta incerteza, então o otimizador explora. Mais tarde, ele se concentra na região mais promissora.

### Passo 4: Comparar Todos os Métodos

Execute todos os três métodos na mesma função objetivo sintética e compare. Essa comparação usa um wrapper simplificado que chama cada otimizador com uma função objetivo direta (sem treinamento de modelo), portanto a API difere das implementações baseadas em modelo acima:

```python
def synthetic_objective(params):
    lr = params["learning_rate"]
    depth = params["max_depth"]
    return -(np.log10(lr) + 2) ** 2 - (depth - 4) ** 2 + 10

param_grid = {
    "learning_rate": [0.001, 0.01, 0.1, 1.0],
    "max_depth": [2, 3, 4, 5, 6, 7, 8],
}

grid_best = None
grid_score = -float("inf")
grid_history = []
for combo in itertools.product(*param_grid.values()):
    params = dict(zip(param_grid.keys(), combo))
    score = synthetic_objective(params)
    grid_history.append((params, score))
    if score > grid_score:
        grid_score = score
        grid_best = params

param_dist = {
    "learning_rate": ("log_float", 0.001, 1.0),
    "max_depth": ("int", 2, 8),
}

rand_best = None
rand_score = -float("inf")
rand_history = []
rng = np.random.RandomState(42)
for _ in range(28):
    params = {k: sample(v, rng) for k, v in param_dist.items()}
    score = synthetic_objective(params)
    rand_history.append((params, score))
    if score > rand_score:
        rand_score = score
        rand_best = params

optimizer = SimpleBayesianOptimizer(param_dist, n_initial=5)
bayes_history = []
for _ in range(28):
    params = optimizer.suggest()
    score = synthetic_objective(params)
    optimizer.observe(params, score)
    bayes_history.append((params, score))
bayes_score = max(s for _, s in bayes_history)

print(f"{'Method':<20} {'Best Score':>12} {'Evaluations':>12}")
print("-" * 50)
print(f"{'Grid Search':<20} {grid_score:>12.4f} {len(grid_history):>12}")
print(f"{'Random Search':<20} {rand_score:>12.4f} {len(rand_history):>12}")
print(f"{'Bayesian Opt':<20} {bayes_score:>12.4f} {len(bayes_history):>12}")
```

Com o mesmo orçamento, a otimização bayesiana geralmente encontra a melhor pontuação mais rápido porque não desperdiça avaliações em regiões claramente ruins. A busca aleatória cobre mais terreno que a busca em grade. A busca em grade só vence quando você tem pouquíssimos hiperparâmetros e pode se dar ao luxo de ser exaustivo.

## Use na prática

### Optuna na Prática

Optuna é a biblioteca recomendada para ajuste sério de hiperparâmetros. Ela suporta poda (pruning), busca distribuída e visualização prontas para uso.

```python
import optuna

def objective(trial):
    lr = trial.suggest_float("learning_rate", 1e-4, 1e-1, log=True)
    n_est = trial.suggest_int("n_estimators", 50, 500)
    max_depth = trial.suggest_int("max_depth", 2, 10)

    model = GradientBoostingRegressor(
        learning_rate=lr,
        n_estimators=n_est,
        max_depth=max_depth,
    )
    model.fit(X_train, y_train)
    return mean_squared_error(y_val, model.predict(X_val))

study = optuna.create_study(direction="minimize")
study.optimize(objective, n_trials=100)

print(f"Best params: {study.best_params}")
print(f"Best MSE: {study.best_value:.4f}")
```

Principais recursos do Optuna:
- `suggest_float(..., log=True)` para parâmetros melhor buscados em escala logarítmica (taxa de aprendizado, regularização)
- `suggest_int` para parâmetros inteiros
- `suggest_categorical` para escolhas discretas
- `MedianPruner` integrado para parada antecipada de tentativas ruins
- `study.trials_dataframe()` para análise

### Optuna com Poda (Pruning)

A poda interrompe tentativas pouco promissoras antecipadamente, economizando muita computação. Aqui está o padrão:

```python
import optuna
from sklearn.model_selection import cross_val_score

def objective(trial):
    params = {
        "learning_rate": trial.suggest_float("lr", 1e-4, 0.5, log=True),
        "max_depth": trial.suggest_int("max_depth", 2, 10),
        "n_estimators": trial.suggest_int("n_estimators", 50, 500),
        "subsample": trial.suggest_float("subsample", 0.5, 1.0),
    }

    model = GradientBoostingRegressor(**params)
    scores = cross_val_score(model, X_train, y_train, cv=3,
                             scoring="neg_mean_squared_error")
    mean_score = -scores.mean()

    trial.report(mean_score, step=0)
    if trial.should_prune():
        raise optuna.TrialPruned()

    return mean_score

pruner = optuna.pruners.MedianPruner(n_startup_trials=10, n_warmup_steps=5)
study = optuna.create_study(direction="minimize", pruner=pruner)
study.optimize(objective, n_trials=200)
```

O `MedianPruner` interrompe uma tentativa se seu valor intermediário for pior que a mediana de todas as tentativas concluídas no mesmo passo. A poda exige chamar `trial.report()` para relatar métricas intermediárias e `trial.should_prune()` para verificar se a tentativa deve ser interrompida. O parâmetro `n_startup_trials=10` garante que pelo menos 10 tentativas sejam concluídas totalmente antes de a poda entrar em ação. Isso normalmente economiza de 40% a 60% da computação total.

### Ajustadores Integrados do sklearn

Para experimentos rápidos, o sklearn fornece `GridSearchCV`, `RandomizedSearchCV` e `HalvingRandomSearchCV`:

```python
from sklearn.model_selection import RandomizedSearchCV
from scipy.stats import loguniform, randint

param_dist = {
    "learning_rate": loguniform(1e-4, 0.5),
    "max_depth": randint(2, 10),
    "n_estimators": randint(50, 500),
}

search = RandomizedSearchCV(
    GradientBoostingRegressor(),
    param_dist,
    n_iter=100,
    cv=5,
    scoring="neg_mean_squared_error",
    random_state=42,
    n_jobs=-1,
)
search.fit(X_train, y_train)
print(f"Best params: {search.best_params_}")
print(f"Best CV MSE: {-search.best_score_:.4f}")
```

Use `loguniform` do scipy para taxa de aprendizado e regularização. Use `randint` para hiperparâmetros inteiros. A flag `n_jobs=-1` paraleliza em todos os núcleos da CPU.

### Erros Comuns no Ajuste de Hiperparâmetros

**Vazamento de dados (data leakage) através do pré-processamento.** Se você ajustar um scaler no conjunto de dados completo antes da validação cruzada, informações do fold de validação vazam para o treinamento. Sempre coloque o pré-processamento dentro de um `Pipeline` para que seja ajustado apenas no fold de treinamento.

**Overfitting no conjunto de validação.** Executar milhares de tentativas treina efetivamente no conjunto de validação. Use validação cruzada aninhada para estimativas finais de desempenho ou separe um conjunto de teste que você nunca toca durante o ajuste.

**Buscar em uma faixa muito estreita.** Se o melhor valor estiver na borda do seu espaço de busca, você não buscou de forma ampla o suficiente. O valor ótimo pode estar fora da sua faixa. Sempre verifique se os melhores parâmetros estão nas extremidades.

**Ignorar efeitos de interação.** Taxa de aprendizado e número de estimadores interagem fortemente no boosting. Uma taxa de aprendizado baixa precisa de mais estimadores. Ajustá-los independentemente dá resultados piores do que ajustá-los juntos.

**Não usar parada antecipada para modelos iterativos.** Para gradient boosting e redes neurais, defina `n_estimators` ou épocas com um valor alto e use parada antecipada. Isso é estritamente melhor do que ajustar o número de iterações como um hiperparâmetro.

## Exercícios

1. Execute busca em grade e busca aleatória com o mesmo orçamento total (por exemplo, 50 avaliações). Compare as melhores pontuações encontradas. Execute o experimento 10 vezes com sementes diferentes. Com que frequência a busca aleatória vence?

2. Implemente o Hyperband do zero. Comece com 81 configurações, cada uma treinada por 1 época. Mantenha o melhor 1/3 a cada rodada e triplique seu orçamento. Compare a computação total (soma de todas as épocas em todas as configurações) com a execução de 81 configurações pelo orçamento completo.

3. Adicione um agendador de taxa de aprendizado (cosine annealing) à implementação de gradient boosting da Lição 11. Ele ajuda em comparação com uma taxa de aprendizado fixa?

4. Use o Optuna para ajustar um `RandomForestClassifier` em um conjunto de dados real (por exemplo, o conjunto de dados de câncer de mama do sklearn). Use `optuna.visualization.plot_param_importances(study)` para ver quais hiperparâmetros mais importam. Ele corresponde ao ranking de importância desta lição?

5. Implemente uma função de aquisição simples (Expected Improvement) e demonstre exploração vs. explotação. Plote a média e a incerteza do modelo substituto e mostre onde o EI escolhe avaliar em seguida.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Hiperparâmetro | "Uma configuração que você escolhe" | Um valor definido antes do treinamento que controla o processo de aprendizado, não aprendido a partir dos dados |
| Busca em grade (Grid search) | "Testar todas as combinações" | Busca exaustiva sobre uma grade de parâmetros especificada. Custo exponencial. |
| Busca aleatória (Random search) | "Apenas amostrar aleatoriamente" | Amostrar hiperparâmetros de distribuições. Cobre dimensões importantes melhor do que a busca em grade. |
| Otimização bayesiana | "Busca inteligente" | Usa um modelo substituto da função objetivo para decidir onde avaliar em seguida, equilibrando exploração e explotação |
| Modelo substituto (Surrogate model) | "Uma aproximação barata" | Um modelo (geralmente processo gaussiano) que aproxima a função objetivo cara a partir de avaliações observadas |
| Função de aquisição | "Onde olhar em seguida" | Pontua pontos candidatos equilibrando melhoria esperada com incerteza. EI e UCB são escolhas comuns. |
| Parada antecipada (Early stopping) | "Parar de desperdiçar tempo" | Encerrar o treinamento antecipadamente quando o desempenho de validação para de melhorar |
| Hyperband | "Chave de torneio para configurações" | Alocação adaptativa de recursos: inicia muitas configurações com orçamentos pequenos, mantém as melhores e aumenta seus orçamentos |
| Agendador de taxa de aprendizado | "Mudar lr durante o treino" | Uma função que ajusta a taxa de aprendizado ao longo do treinamento para melhor convergência |

## Leitura complementar

- [Bergstra & Bengio: Random Search for Hyper-Parameter Optimization (2012)](https://jmlr.org/papers/v13/bergstra12a.html) -- o artigo que mostrou que a busca aleatória supera a busca em grade
- [Snoek et al., Practical Bayesian Optimization of Machine Learning Algorithms (2012)](https://arxiv.org/abs/1206.2944) -- otimização bayesiana para ML
- [Li et al., Hyperband: A Novel Bandit-Based Approach (2018)](https://jmlr.org/papers/v18/16-558.html) -- o artigo do Hyperband
- [Optuna: A Next-generation Hyperparameter Optimization Framework](https://arxiv.org/abs/1907.10902) -- o artigo do Optuna
- [Probst et al., Tunability: Importance of Hyperparameters (2019)](https://jmlr.org/papers/v20/18-444.html) -- quais hiperparâmetros importam
