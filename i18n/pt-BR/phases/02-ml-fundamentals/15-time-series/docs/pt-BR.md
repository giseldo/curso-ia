# Fundamentos de Séries Temporais

> O desempenho passado prevê resultados futuros -- se você verificar a estacionariedade primeiro.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 2, Lições 01-09
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Decompor uma série temporal em componentes de tendência, sazonalidade e resíduo e testar sua estacionariedade
- Implementar features de atraso (lag features) e estatísticas móveis para converter uma série temporal em um problema de aprendizado supervisionado
- Construir um framework de validação walk-forward que impeça que dados futuros vazem para o treinamento
- Explicar por que divisões aleatórias de treino/teste são inválidas para séries temporais e demonstrar a diferença de desempenho em relação a divisões temporais adequadas

## O problema

Você tem dados ordenados pelo tempo. Vendas diárias, temperatura horária, uso de CPU por minuto, preços semanais de ações. Você quer prever o próximo valor, a próxima semana, o próximo trimestre.

Você recorre ao seu kit padrão de ML: divisão aleatória de treino/teste, validação cruzada, matriz de features entra, previsão sai. Cada etapa está errada.

Séries temporais quebram as suposições nas quais o ML padrão se apoia. As amostras não são independentes -- a temperatura de hoje depende da de ontem. Divisões aleatórias vazam informações do futuro para o passado. Features que parecem ótimas no backtest falham em produção porque dependem de padrões que mudam ao longo do tempo.

Um modelo que obtém 95% de acurácia com validação cruzada aleatória pode obter 55% com uma avaliação baseada no tempo adequada. A diferença não é um detalhe técnico. É a diferença entre um modelo que funciona no papel e um que funciona em produção.

Esta lição cobre os fundamentos: o que torna os dados temporais diferentes, como avaliar modelos honestamente e como transformar uma série temporal em features que modelos padrão de ML possam consumir.

## O conceito

### O que Torna as Séries Temporais Diferentes

O ML padrão assume dados i.i.d. -- independentes e identicamente distribuídos. Cada amostra é retirada da mesma distribuição, independentemente de outras amostras. Séries temporais violam ambos:

- **Não são independentes.** O preço de uma ação hoje depende do de ontem. As vendas desta semana se correlacionam com as da semana passada.
- **Não são identicamente distribuídas.** A distribuição muda ao longo do tempo. As vendas em dezembro são diferentes das vendas em março.

Essas violações não são menores. Elas mudam a forma como você constrói features, como avalia modelos e quais algoritmos funcionam.

```mermaid
flowchart LR
    subgraph IID["ML Padrão (i.i.d.)"]
        direction TB
        S1[Amostra 1] ~~~ S2[Amostra 2]
        S2 ~~~ S3[Amostra 3]
    end
    subgraph TS["Série Temporal (não i.i.d.)"]
        direction LR
        T1[t=1] --> T2[t=2]
        T2 --> T3[t=3]
        T3 --> T4[t=4]
    end

    style S1 fill:#dfd
    style S2 fill:#dfd
    style S3 fill:#dfd
    style T1 fill:#ffd
    style T2 fill:#ffd
    style T3 fill:#ffd
    style T4 fill:#ffd
```

No ML padrão, as amostras são intercambiáveis. Embaralhá-las não muda nada. Em séries temporais, a ordem é tudo. Embaralhar destrói o sinal.

### Componentes de uma Série Temporal

Toda série temporal é uma combinação de:

```mermaid
flowchart TD
    A[Série Temporal Observada] --> B[Tendência]
    A --> C[Sazonalidade]
    A --> D[Resíduo/Ruído]

    B --> E[Direção de longo prazo: sobe, desce, estável]
    C --> F[Padrões repetitivos: diário, semanal, anual]
    D --> G[Variação aleatória após remover tendência e sazonalidade]
```

- **Tendência (Trend):** A direção de longo prazo. Receita crescendo 10% ao ano. Temperatura global subindo.
- **Sazonalidade (Seasonality):** Padrões repetitivos em intervalos fixos. Vendas no varejo disparam em dezembro. Uso de ar-condicionado atinge o pico em julho.
- **Resíduo (Residual):** O que resta após remover tendência e sazonalidade. Se o resíduo parecer ruído branco, a decomposição capturou o sinal.

### Estacionariedade

Uma série temporal é estacionária se suas propriedades estatísticas (média, variância, autocorrelação) não mudam ao longo do tempo. A maioria dos métodos de previsão assume estacionariedade.

**Por que isso importa:** Uma série não estacionária tem uma média que deriva. Um modelo treinado em dados de janeiro aprendeu uma média diferente do que fevereiro mostrará. Ele estará sistematicamente errado.

**Como verificar:** Calcule a média móvel e o desvio padrão móvel ao longo de janelas. Se eles derivarem, a série não é estacionária.

**Como corrigir:** Diferenciação (differencing). Em vez de modelar os valores brutos, modele a mudança entre valores consecutivos:

```math
\text{diff}[t] = \text{value}[t] - \text{value}[t-1]
```

Se uma rodada de diferenciação não tornar a série estacionária, aplique-a novamente (diferenciação de segunda ordem). A maioria das séries do mundo real precisa de no máximo duas rodadas.

**Exemplo:**

Série original: `[100, 102, 106, 112, 120]`
Primeira diferença: `[2, 4, 6, 8]` (ainda com tendência de alta)
Segunda diferença: `[2, 2, 2]` (constante -- estacionária)

A série original tinha uma tendência quadrática. A primeira diferenciação a transformou em uma tendência linear. A segunda diferenciação a tornou plana. Na prática, você raramente precisa de mais de duas rodadas.

**Teste formal:** O teste Augmented Dickey-Fuller (ADF) é o teste estatístico padrão para estacionariedade. A hipótese nula é "a série é não estacionária". Um p-valor abaixo de 0.05 significa que você pode rejeitar a hipótese nula e concluir estacionariedade. Não implementamos o ADF do zero (ele requer tabelas de distribuição assintótica), mas a abordagem de estatísticas móveis em nosso código fornece uma verificação visual prática.

### Autocorrelação

A autocorrelação mede o quanto um valor no tempo $t$ se correlaciona com o valor no tempo $t-k$ ($k$ passos no passado). A função de autocorrelação (ACF) plota essa correlação para cada lag $k$.

**A ACF informa:**
- Até quão longe no passado a série se lembra. Se a ACF cair para zero após o lag 5, valores de mais de 5 passos atrás são irrelevantes.
- Se existe sazonalidade. Se a ACF tiver um pico no lag 12 (dados mensais), há sazonalidade anual.
- Quantas lag features criar. Use lags até onde a ACF se torna desprezível.

**PACF (Função de Autocorrelação Parcial)** remove correlações indiretas. Se hoje se correlaciona com 3 dias atrás apenas porque ambos se correlacionam com ontem, a PACF no lag 3 será zero, enquanto a ACF no lag 3 não será.

### Lag Features: Transformando Séries Temporais em Aprendizado Supervisionado

Modelos padrão de ML precisam de uma matriz de features `X` e um alvo `y`. Séries temporais dão a você uma única coluna de valores. A ponte são as lag features.

Pegue a série `[10, 12, 14, 13, 15]` e crie features de lag-1 e lag-2:

| lag_2 | lag_1 | target |
|-------|-------|--------|
| 10    | 12    | 14     |
| 12    | 14    | 13     |
| 14    | 13    | 15     |

Agora você tem um problema padrão de regressão. Qualquer modelo de ML (regressão linear, random forest, gradient boosting) pode prever o alvo a partir dos lags.

Features adicionais que você pode criar:
- **Estatísticas móveis:** média, desvio padrão, mínimo, máximo nos últimos $k$ valores
- **Features de calendário:** dia da semana, mês, is_holiday, is_weekend
- **Valores diferenciados:** mudança em relação ao passo anterior
- **Estatísticas expansivas:** média acumulada, soma acumulada
- **Features de razão:** valor atual / média móvel (quão distante da média recente)
- **Features de interação:** `lag_1 * day_of_week` (efeitos do dia da semana sobre o momento)

**Quantos lags?** Use a função de autocorrelação. Se a ACF for significativa até o lag 10, use pelo menos 10 lags. Se houver sazonalidade semanal, inclua o lag 7 (e possivelmente 14). Mais lags dão ao modelo mais histórico, mas também mais features para ajustar, aumentando o risco de overfitting.

**A armadilha do alinhamento do alvo.** Ao criar lag features, o alvo deve ser o valor no tempo $t$, e todas as features devem usar valores no tempo $t-1$ ou anterior. Se você incluir acidentalmente o valor no tempo $t$ como uma feature, terá um preditor perfeito -- e um modelo completamente inútil. Esse é o bug mais comum na engenharia de features para séries temporais.

### Validação Walk-Forward

Este é o conceito mais importante desta lição. A validação cruzada k-fold padrão atribui amostras aleatoriamente ao treino e ao teste. Para séries temporais, isso vaza informações futuras.

```mermaid
flowchart TD
    subgraph WRONG["Divisão Aleatória (ERRADO)"]
        direction LR
        W1[Jan] --> W2[Mar]
        W2 --> W3[Fev]
        W3 --> W4[Mai]
        W4 --> W5[Abr]
        style W1 fill:#fdd
        style W3 fill:#fdd
        style W5 fill:#fdd
        style W2 fill:#dfd
        style W4 fill:#dfd
    end

    subgraph RIGHT["Walk-Forward (CORRETO)"]
        direction LR
        R1["Treino: Jan-Mar"] --> R2["Teste: Abr"]
        R3["Treino: Jan-Abr"] --> R4["Teste: Mai"]
        R5["Treino: Jan-Mai"] --> R6["Teste: Jun"]
        style R1 fill:#dfd
        style R2 fill:#fdd
        style R3 fill:#dfd
        style R4 fill:#fdd
        style R5 fill:#dfd
        style R6 fill:#fdd
    end
```

Validação walk-forward:
1. Treine nos dados até o tempo $t$
2. Preveja no tempo $t+1$ (ou $t+1$ até $t+k$ para múltiplos passos)
3. Deslize a janela para frente
4. Repita

Cada fold de teste contém apenas dados que vêm depois de todos os dados de treinamento. Sem vazamento do futuro. Isso fornece uma estimativa honesta de como o modelo se comportará quando implantado.

A **janela expansiva (expanding window)** usa todos os dados históricos para treinamento (a janela cresce). A **janela deslizante (sliding window)** usa uma janela de treinamento de tamanho fixo (a janela desliza). Use janela expansiva quando acreditar que dados mais antigos ainda são relevantes. Use janela deslizante quando o mundo muda e dados antigos prejudicam.

### Intuição sobre ARIMA

ARIMA é o modelo clássico de séries temporais. Ele possui três componentes:

- **AR (Autoregressivo):** Prevê a partir de valores passados. AR(p) usa os últimos $p$ valores.
- **I (Integrado):** Diferenciação para atingir estacionariedade. I(d) aplica $d$ rodadas de diferenciação.
- **MA (Média Móvel):** Prevê a partir de erros de previsão passados. MA(q) usa os últimos $q$ erros.

ARIMA(p, d, q) combina todos os três. Você escolhe $p$, $d$, $q$ com base na análise ACF/PACF ou busca automatizada (auto-ARIMA).

Não implementaremos o ARIMA do zero -- ele exige otimização numérica além do escopo desta lição. O insight principal é entender o que cada componente faz para que você possa interpretar resultados do ARIMA e saber quando usá-lo.

### Quando Usar o Quê

| Abordagem | Melhor Para | Lida com Sazonalidade | Lida com Features Externas |
|-----------|-------------|-----------------------|---------------------------|
| Lag features + ML | Tabular com muitas features externas | Com features de calendário | Sim |
| ARIMA | Série univariada única, curto prazo | Variante SARIMA | Não (ARIMAX para casos limitados) |
| Suavização exponencial | Tendência simples + sazonalidade | Sim (Holt-Winters) | Não |
| Prophet | Previsão de negócios, feriados | Sim (termos de Fourier) | Limitado |
| Redes neurais (LSTM, Transformer) | Sequências longas, muitas séries | Aprendida | Sim |

Para a maioria dos problemas práticos, lag features + gradient boosting é o ponto de partida mais forte. Lida com features externas naturalmente, não exige estacionariedade e é fácil de depurar.

### Horizontes de Previsão e Estratégias

A previsão de passo único prevê um passo de tempo à frente. A previsão de múltiplos passos prevê vários passos. Existem três estratégias:

**Recursiva (iterada):** Prevê um passo à frente e usa a previsão como entrada para o próximo passo. Simples, mas os erros se acumulam -- cada previsão usa a previsão anterior, então os erros se compõem.

**Direta:** Treina um modelo separado para cada horizonte. Modelo-1 prevê $t+1$, Modelo-5 prevê $t+5$. Sem acúmulo de erros, mas cada modelo tem menos amostras de treinamento e eles não compartilham informações.

**Multi-output:** Treina um único modelo que gera todos os horizontes simultaneamente. Compartilha informações entre horizontes, mas exige um modelo que suporte múltiplas saídas (ou uma função de perda customizada).

Para a maioria dos problemas práticos, comece com recursiva para horizontes curtos (1-5 passos) e direta para horizontes mais longos.

### Erros Comuns em Séries Temporais

| Erro | Por que acontece | Como corrigir |
|------|------------------|---------------|
| Divisão aleatória treino/teste | Hábito do ML padrão | Usar validação walk-forward ou divisão temporal |
| Usar features futuras | Feature no tempo $t$ incluída por engano | Auditar cada feature quanto ao alinhamento temporal |
| Overfitting na sazonalidade | Modelo memoriza padrões de calendário | Separar pelo menos um ciclo sazonal completo no teste |
| Ignorar mudanças de escala | Receita dobra, mas padrões permanecem | Modelar variação percentual em vez de valor absoluto |
| Muitas lag features | "Mais histórico é melhor" | Usar ACF para determinar lags relevantes |
| Não diferenciar | "O modelo vai descobrir sozinho" | Modelos de árvore lidam com tendências; lineares precisam de estacionariedade |

```figure
f3-series-decompose
```

## Construa na prática

O código em `code/time_series.py` implementa os blocos fundamentais do zero.

### Criador de Lag Features

```python
def make_lag_features(series, n_lags):
    n = len(series)
    X = np.full((n, n_lags), np.nan)
    for lag in range(1, n_lags + 1):
        X[lag:, lag - 1] = series[:-lag]
    valid = ~np.isnan(X).any(axis=1)
    return X[valid], series[valid]
```

Isso converte uma série 1D em uma matriz de features onde cada linha tem os últimos `n_lags` valores como features e o valor atual como alvo.

### Validação Cruzada Walk-Forward

```python
def walk_forward_split(n_samples, n_splits=5, min_train=50):
    assert min_train < n_samples, "min_train must be less than n_samples"
    step = max(1, (n_samples - min_train) // n_splits)
    for i in range(n_splits):
        train_end = min_train + i * step
        test_end = min(train_end + step, n_samples)
        if train_end >= n_samples:
            break
        yield slice(0, train_end), slice(train_end, test_end)
```

Cada divisão garante que os dados de treinamento venham estritamente antes dos dados de teste. A janela de treinamento se expande a cada fold.

### Modelo Autoregressivo Simples

Um modelo AR puro é apenas regressão linear sobre lag features:

```python
class SimpleAR:
    def __init__(self, n_lags=5):
        self.n_lags = n_lags
        self.weights = None
        self.bias = None

    def fit(self, series):
        X, y = make_lag_features(series, self.n_lags)
        # Resolver via equações normais
        X_b = np.column_stack([np.ones(len(X)), X])
        theta = np.linalg.lstsq(X_b, y, rcond=None)[0]
        self.bias = theta[0]
        self.weights = theta[1:]
        return self
```

Isso é conceitualmente idêntico à regressão linear da Lição 02, mas aplicado a versões defasadas no tempo da mesma variável.

### Verificação de Estacionariedade

O código calcula estatísticas móveis para avaliar visual e numericamente a estacionariedade:

```python
def check_stationarity(series, window=50):
    rolling_mean = np.array([
        series[max(0, i - window):i].mean()
        for i in range(1, len(series) + 1)
    ])
    rolling_std = np.array([
        series[max(0, i - window):i].std()
        for i in range(1, len(series) + 1)
    ])
    return rolling_mean, rolling_std
```

Se a média móvel derivar ou o desvio padrão móvel mudar, a série é não estacionária. Aplique diferenciação e verifique novamente.

O código também verifica a estacionariedade comparando a primeira metade e a segunda metade da série. Se as médias diferirem por mais de meio desvio padrão ou a razão de variância exceder 2x, a série é sinalizada como não estacionária.

### Autocorrelação

```python
def autocorrelation(series, max_lag=20):
    n = len(series)
    mean = series.mean()
    var = series.var()
    acf = np.zeros(max_lag + 1)
    for k in range(max_lag + 1):
        cov = np.mean((series[:n-k] - mean) * (series[k:] - mean))
        acf[k] = cov / var if var > 0 else 0
    return acf
```

## Use na prática

Com o sklearn, você usa lag features diretamente com qualquer regressor:

```python
from sklearn.linear_model import Ridge
from sklearn.ensemble import GradientBoostingRegressor

X, y = make_lag_features(series, n_lags=10)

for train_idx, test_idx in walk_forward_split(len(X)):
    model = Ridge(alpha=1.0)
    model.fit(X[train_idx], y[train_idx])
    predictions = model.predict(X[test_idx])
```

Para ARIMA, use `statsmodels`:

```python
from statsmodels.tsa.arima.model import ARIMA

model = ARIMA(train_series, order=(5, 1, 2))
fitted = model.fit()
forecast = fitted.forecast(steps=30)
```

O código em `time_series.py` demonstra ambas as abordagens e as compara usando validação walk-forward.

### TimeSeriesSplit do sklearn

O sklearn fornece `TimeSeriesSplit`, que implementa validação walk-forward:

```python
from sklearn.model_selection import TimeSeriesSplit

tscv = TimeSeriesSplit(n_splits=5)
for train_index, test_index in tscv.split(X):
    X_train, X_test = X[train_index], X[test_index]
    y_train, y_test = y[train_index], y[test_index]
    model.fit(X_train, y_train)
    score = model.score(X_test, y_test)
```

Isso é equivalente ao nosso `walk_forward_split` do zero, mas integrado ao framework de validação cruzada do sklearn. Você pode usá-lo com `cross_val_score`:

```python
from sklearn.model_selection import cross_val_score

scores = cross_val_score(model, X, y, cv=TimeSeriesSplit(n_splits=5))
print(f"Mean score: {scores.mean():.4f} +/- {scores.std():.4f}")
```

### Métricas de Avaliação

A previsão de séries temporais usa métricas de regressão, mas com contexto temporal:

- **MAE (Mean Absolute Error):** Média de $\lvert y_{\text{true}} - y_{\text{pred}} \rvert$. Fácil de interpretar nas unidades originais. "Em média, as previsões erram por 3.2 graus."
- **RMSE (Root Mean Squared Error):** Raiz quadrada do erro quadrático médio. Penaliza erros grandes mais do que o MAE. Use quando erros grandes são piores do que muitos erros pequenos.
- **MAPE (Mean Absolute Percentage Error):** Média de `|error / true_value| * 100`. Independente de escala, útil para comparar diferentes séries. Mas indefinido quando os valores verdadeiros são zero.
- **Comparação com baseline ingênuo:** Sempre compare com baselines simples. O baseline ingênuo sazonal prevê o valor de um período atrás (ontem, semana passada). Se o seu modelo não consegue vencer o ingênuo, algo está errado.

### Features Móveis

O código demonstra a adição de estatísticas móveis (média, desvio padrão, mínimo, máximo em janelas de 7 e 14 dias) às lag features. Elas fornecem ao modelo informações sobre tendências recentes e volatilidade que as lag features sozinhas não capturam.

Por exemplo, se a média móvel está subindo, isso sugere uma tendência de alta. Se o desvio padrão móvel está aumentando, sugere volatilidade crescente. Esses são os tipos de padrões que modelos baseados em árvores conseguem aprender, mas modelos lineares não.

## Entregue

Esta lição produz:
- `outputs/prompt-time-series-advisor.md` -- um prompt para estruturar problemas de séries temporais
- `code/time_series.py` -- lag features, validação walk-forward, modelo AR, verificações de estacionariedade

### Baselines que Você Precisa Vencer

Antes de construir qualquer modelo, estabeleça baselines:

1. **Último valor (persistência).** Prever que amanhã será igual a hoje. Para muitas séries, isso é surpreendentemente difícil de vencer.
2. **Ingênuo sazonal.** Prever que hoje será igual ao mesmo dia da semana passada (ou do ano passado). Se o seu modelo não vence isso, ele não aprendeu nenhum padrão útil além da sazonalidade.
3. **Média móvel.** Prever a média dos últimos $k$ valores. Suaviza ruídos, mas não consegue capturar mudanças repentinas.

Se o seu modelo sofisticado de ML perder para o baseline ingênuo sazonal, você tem um bug. Mais comumente: vazamento do futuro nas features, método de avaliação errado ou a série é realmente aleatória e imprevisível.

### Dicas Práticas

1. **Comece plotando.** Antes de qualquer modelagem, plote a série bruta. Procure tendências, sazonalidade, outliers, quebras estruturais (mudanças repentinas no comportamento). Uma inspeção visual de 30 segundos muitas vezes diz mais do que uma hora de análise automatizada.

2. **Diferencie primeiro, modele depois.** Se a série tiver uma tendência clara, diferencie-a antes de criar lag features. Modelos baseados em árvores conseguem lidar com tendências, mas modelos lineares sem um termo explícito de tendência não conseguem. Pare assim que a série estiver estacionária: cada rodada extra de diferenciação adiciona ruído e joga fora informações de nível.

3. **Reserve pelo menos um ciclo sazonal completo.** Se você tem sazonalidade semanal, seu conjunto de teste precisa de pelo menos uma semana completa. Se mensal, pelo menos um mês completo. Caso contrário, você não poderá avaliar se o modelo capturou o padrão sazonal.

4. **Monitore em produção.** Modelos de séries temporais degradam ao longo do tempo conforme o mundo muda. Acompanhe os erros de previsão de forma contínua. Quando os erros começarem a aumentar, retreine o modelo com dados recentes.

5. **Cuidado com mudanças de regime.** Um modelo treinado em dados pré-pandemia não preverá o comportamento pós-pandemia. Inclua indicadores de mudanças de regime conhecidas como features, ou use uma janela deslizante que esqueça dados antigos.

6. **Aplique transformação logarítmica em séries assimétricas.** Receita, preços e contagens costumam ser assimétricos à direita. Aplicar o log estabiliza a variância e torna padrões multiplicativos em aditivos, com os quais modelos lineares conseguem lidar. Preveja no espaço logarítmico e depois exponencie para voltar às unidades originais.

## Exercícios

1. **Experimento de estacionariedade.** Gere uma série com uma tendência linear. Verifique a estacionariedade com estatísticas móveis. Aplique a primeira diferenciação. Verifique novamente. Quantas rodadas de diferenciação são necessárias para uma tendência quadrática?

2. **Seleção de lags.** Calcule a ACF em uma série sazonal (`period=7`). Quais lags têm a maior autocorrelação? Crie lag features usando apenas esses lags (não lags consecutivos). A acurácia melhora em comparação com o uso dos lags 1 a 7?

3. **Walk-forward vs. divisão aleatória.** Treine uma regressão Ridge em lag features. Avalie com divisão aleatória 80/20 e com validação walk-forward. Quanto a divisão aleatória superestima o desempenho?

4. **Engenharia de features.** Adicione média móvel (`window=7`), desvio padrão móvel (`window=7`) e features de dia da semana às lag features. Compare a acurácia com e sem esses extras usando validação walk-forward.

5. **Previsão de múltiplos passos.** Modifique o modelo AR para prever 5 passos à frente em vez de 1. Compare duas estratégias: (a) prever um passo, usar a previsão como entrada para o próximo passo (recursiva), e (b) treinar modelos separados para cada horizonte (direta). Qual é mais precisa?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Estacionariedade | "As estatísticas não mudam no tempo" | Uma série cuja média, variância e estrutura de autocorrelação são constantes ao longo do tempo |
| Diferenciação | "Subtrair valores consecutivos" | Calcular $y[t] - y[t-1]$ para remover tendências e atingir estacionariedade |
| Autocorrelação (ACF) | "Como uma série se correlaciona consigo mesma" | A correlação entre uma série temporal e uma cópia defasada dela mesma, em função do lag |
| Autocorrelação parcial (PACF) | "Apenas correlação direta" | Autocorrelação no lag $k$ após remover o efeito de todos os lags mais curtos |
| Lag features | "Valores passados como entradas" | Usar $y[t-1], y[t-2], \ldots, y[t-k]$ como features para prever $y[t]$ |
| Validação walk-forward | "Validação cruzada que respeita o tempo" | Avaliação onde os dados de treinamento sempre precedem cronologicamente os dados de teste |
| ARIMA | "O modelo clássico de séries temporais" | AutoRegressive Integrated Moving Average: combina valores passados (AR), diferenciação (I) e erros passados (MA) |
| Sazonalidade | "Padrões repetitivos de calendário" | Ciclos regulares e previsíveis em uma série temporal ligados a períodos de calendário (diário, semanal, anual) |
| Tendência | "A direção de longo prazo" | Um aumento ou diminuição persistente no nível da série ao longo do tempo |
| Janela expansiva | "Usar todo o histórico" | Validação walk-forward onde o conjunto de treinamento cresce a cada fold |
| Janela deslizante | "Histórico de tamanho fixo" | Validação walk-forward onde o conjunto de treinamento é uma janela de comprimento fixo que desliza para frente |

## Leitura complementar

- [Hyndman and Athanasopoulos, Forecasting: Principles and Practice (3rd ed.)](https://otexts.com/fpp3/) -- o melhor livro gratuito sobre previsão de séries temporais
- [scikit-learn Time Series Split](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.TimeSeriesSplit.html) -- o divisor walk-forward do sklearn
- [Documentação ARIMA do statsmodels](https://www.statsmodels.org/stable/generated/statsmodels.tsa.arima.model.ARIMA.html) -- implementação do ARIMA com diagnósticos
- [Makridakis et al., The M5 Competition (2022)](https://www.sciencedirect.com/science/article/pii/S0169207021001874) -- competição de previsão em larga escala comparando métodos de ML vs. métodos estatísticos
