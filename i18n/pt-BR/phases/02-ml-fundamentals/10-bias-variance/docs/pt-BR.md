# Tradeoff Viés-Variância

> Todo erro de modelo vem de uma de três fontes: viés, variância ou ruído. Você só pode controlar as duas primeiras.

**Tipo:** Aprendizado
**Linguagem:** Python
**Pré-requisitos:** Fase 2, Lições 01-09 (fundamentos de ML, regressão, classificação, avaliação)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Derivar a decomposição viés-variância do erro de previsão esperado e explicar o papel do ruído irredutível
- Diagnosticar se um modelo sofre de viés alto ou variância alta usando padrões de erro de treinamento e teste
- Explicar como técnicas de regularização (L1, L2, dropout, early stopping) trocam viés por variância
- Implementar experimentos que visualizam o tradeoff viés-variância em modelos de complexidade crescente

## O problema

Você treinou um modelo. Ele tem algum erro nos dados de teste. De onde vem esse erro?

Se seu modelo é simples demais (regressão linear em um conjunto de dados curvo), ele errará consistentemente o padrão verdadeiro. Isso é viés (bias). Se seu modelo é complexo demais (polinômio de grau 20 em 15 pontos de dados), ele se ajustará perfeitamente aos dados de treinamento, mas dará previsões descontroladamente diferentes em novos dados. Isso é variância (variance).

Você não pode minimizar ambos ao mesmo tempo para uma capacidade fixa do modelo. Empurre o viés para baixo e a variância sobe. Empurre a variância para baixo e o viés sobe. Entender esse tradeoff é a habilidade de diagnóstico mais útil em machine learning. Ela diz se você deve tornar seu modelo mais complexo ou menos complexo, se deve obter mais dados ou criar features melhores, se deve regularizar mais ou menos.

## O conceito

### Viés: Erro Sistemático

O viés mede o quão distante a previsão média do seu modelo está do valor verdadeiro. Se você treinasse o mesmo modelo em muitos conjuntos de treinamento diferentes extraídos da mesma distribuição e calculasse a média das previsões, o viés é a lacuna entre essa média e a verdade.

Viés alto significa que o modelo é rígido demais para capturar o padrão real. Uma linha reta ajustada a uma parábola sempre perderá a curva, não importa quantos dados você dê a ela. Isso é underfitting.

```
High bias (underfitting):
  Model always predicts roughly the same wrong thing.
  Training error: HIGH
  Test error: HIGH
  Gap between them: SMALL
```

### Variância: Sensibilidade aos Dados de Treinamento

A variância mede o quanto suas previsões mudam quando você treina em diferentes subconjuntos de dados. Se pequenas mudanças no conjunto de treinamento causam grandes mudanças no modelo, a variância é alta.

Variância alta significa que o modelo está se ajustando ao ruído nos dados de treinamento, não ao sinal subjacente. Um polinômio de grau 20 passará por cada ponto de treinamento, mas oscilará descontroladamente entre eles. Isso é overfitting.

```
High variance (overfitting):
  Model fits training data perfectly but fails on new data.
  Training error: LOW
  Test error: HIGH
  Gap between them: LARGE
```

### A Decomposição

Para qualquer ponto $x$, o erro de previsão esperado sob perda quadrática se decompõe exatamente:

```math
\begin{aligned}
& \text{Expected Error} = \text{Bias}^2 + \text{Variance} + \text{Irreducible Noise} \\[6pt]
& \text{where:} \\
& \quad \text{Bias}^2 = (\mathbb{E}[\hat{f}(x)] - f(x))^2 \\
& \quad \text{Variance} = \mathbb{E}[(\hat{f}(x) - \mathbb{E}[\hat{f}(x)])^2] \\
& \quad \text{Noise} = \mathbb{E}[(y - f(x))^2] \quad (\sigma^2)
\end{aligned}
```

- $f(x)$ é a função verdadeira
- $\hat{f}(x)$ é a previsão do seu modelo
- $\mathbb{E}[\ldots]$ é a expectância sobre diferentes conjuntos de treinamento
- $y$ é o rótulo observado (função verdadeira mais ruído)

O termo de ruído é irredutível. Nenhum modelo pode fazer melhor que $\sigma^2$ em dados ruidosos. Seu trabalho é encontrar o equilíbrio certo entre $\text{bias}^2$ e variância.

### Complexidade do Modelo vs Erro

```mermaid
graph LR
    A[Modelo Simples] -->|aumentar complexidade| B[Ponto Ideal]
    B -->|aumentar complexidade| C[Modelo Complexo]

    style A fill:#f9f,stroke:#333
    style B fill:#9f9,stroke:#333
    style C fill:#f99,stroke:#333
```

A clássica curva em forma de U:

| Complexidade | Viés | Variância | Erro Total |
|--------------|------|-----------|------------|
| Muito baixa | ALTO | BAIXA | ALTO (underfitting) |
| Na medida certa | MODERADO | MODERADA | MENOR |
| Muito alta | BAIXO | ALTA | ALTO (overfitting) |

### Regularização como Controle de Viés-Variância

A regularização aumenta deliberadamente o viés para reduzir a variância. Ela restringe o modelo para que ele não possa perseguir ruído.

- **L2 (Ridge):** Encolhe todos os pesos em direção a zero. Mantém todas as features, mas reduz sua influência.
- **L1 (Lasso):** Empurra alguns pesos exatamente para zero. Realiza seleção de features.
- **Dropout:** Desativa neurônios aleatoriamente durante o treinamento. Força representações redundantes.
- **Early stopping:** Interrompe o treinamento antes que o modelo se ajuste completamente aos dados de treinamento.

A força da regularização (lambda, taxa de dropout, número de épocas) controla diretamente onde você se posiciona na curva viés-variância. Mais regularização significa mais viés, menos variância.

### Dupla Descida (Double Descent): A Perspectiva Moderna

A teoria clássica diz: após o ponto ideal, mais complexidade sempre prejudica. Mas pesquisas desde 2019 mostraram algo inesperado. Se você continuar aumentando a capacidade do modelo muito além do limiar de interpolação (onde o modelo tem parâmetros suficientes para ajustar perfeitamente os dados de treinamento), o erro de teste pode diminuir novamente.

```mermaid
graph LR
    A[Zona de Underfit] --> B[Ponto Ideal Clássico]
    B --> C[Limiar de Interpolação]
    C --> D[Dupla Descida - Erro Cai Novamente]

    style A fill:#fdd,stroke:#333
    style B fill:#dfd,stroke:#333
    style C fill:#fdd,stroke:#333
    style D fill:#dfd,stroke:#333
```

Esse fenômeno de "dupla descida" (double descent) explica por que redes neurais massivamente superparametrizadas (com muito mais parâmetros do que exemplos de treinamento) ainda generalizam bem. O tradeoff clássico viés-variância não está errado, mas está incompleto para o regime moderno.

Observações-chave sobre a dupla descida:
- Acontece em modelos lineares, árvores de decisão e redes neurais
- Mais dados podem na verdade prejudicar na região de interpolação (dupla descida por amostra)
- Mais épocas de treinamento também podem causá-la (dupla descida por época)
- A regularização suaviza o pico, mas não o elimina

Por que isso acontece? No limiar de interpolação, o modelo tem exatamente a capacidade suficiente para ajustar todos os pontos de treinamento. Ele é forçado a uma solução muito específica que passa por cada ponto, e pequenas perturbações nos dados causam grandes mudanças no ajuste. É aqui que a variância atinge o pico. Além do limiar, o modelo tem muitas soluções possíveis que ajustam os dados perfeitamente. O algoritmo de aprendizado (por exemplo, descida de gradiente com regularização implícita) tende a escolher a mais simples entre elas. Esse viés implícito para soluções simples é o motivo pelo qual modelos superparametrizados generalizam.

| Regime | Parâmetros vs Amostras | Comportamento |
|--------|------------------------|---------------|
| Subparametrizado | $p \ll n$ | O tradeoff clássico se aplica |
| Limiar de interpolação | $p \sim n$ | A variância atinge o pico, o erro de teste dispara |
| Superparametrizado | $p \gg n$ | A regularização implícita entra em ação, o erro de teste cai |

Para fins práticos: se você estiver usando redes neurais ou grandes ensembles de árvores, não pare no limiar de interpolação. Fique bem abaixo dele (com regularização explícita) ou vá bem além dele. O pior lugar para estar é exatamente no limiar.

### Diagnosticando Seu Modelo

```mermaid
flowchart TD
    A[Comparar erro de treino vs erro de teste] --> B{Lacuna grande?}
    B -->|Sim| C[Variância alta - overfitting]
    B -->|Não| D{Ambos os erros altos?}
    D -->|Sim| E[Viés alto - underfitting]
    D -->|Não| F[Bom ajuste]

    C --> G[Mais dados / Regularizar / Modelo mais simples]
    E --> H[Mais features / Modelo complexo / Menos regularização]
    F --> I[Implantar]
```

| Sintoma | Diagnóstico | Correção |
|---------|-------------|----------|
| Erro de treino alto, erro de teste alto | Viés | Mais features, modelo complexo, menos regularização |
| Erro de treino baixo, erro de teste alto | Variância | Mais dados, regularização, modelo mais simples, dropout |
| Erro de treino baixo, erro de teste baixo | Bom ajuste | Entregar |
| Erro de treino caindo, erro de teste subindo | Overfitting em progresso | Early stopping |

### Estratégias Práticas

**Quando o viés é o problema:**
- Adicione features polinomiais ou de interação
- Use um modelo mais flexível (ensemble de árvores em vez de linear)
- Reduza a força da regularização
- Treine por mais tempo (se ainda não convergiu)

**Quando a variância é o problema:**
- Obtenha mais dados de treinamento
- Use bagging (florestas aleatórias)
- Aumente a regularização (lambda maior, mais dropout)
- Seleção de features (remova features ruidosas)
- Use validação cruzada para detectar cedo

### Métodos de Ensemble e Redução de Variância

Métodos de ensemble são a ferramenta mais prática para combater a variância.

**Bagging (Bootstrap Aggregating)** treina vários modelos em diferentes amostras bootstrap dos dados de treinamento e, em seguida, faz a média de suas previsões. Cada modelo individual tem variância alta, mas a média tem variância muito menor. Florestas aleatórias são bagging aplicado a árvores de decisão.

Por que funciona matematicamente: se você fizer a média de $N$ previsões independentes, cada uma com variância $\sigma^2$, a variância da média é $\sigma^2 / N$. Os modelos não são verdadeiramente independentes (todos veem dados semelhantes), então a redução é menor que $1/N$, mas ainda é substancial.

**Boosting** reduz o viés construindo modelos sequencialmente, onde cada novo modelo foca nos erros do ensemble até o momento. Gradient boosting e AdaBoost são os principais exemplos. O boosting pode sofrer overfitting se você adicionar modelos demais, então você precisa de early stopping ou regularização.

| Método | Efeito Principal | Mudança no Viés | Mudança na Variância |
|--------|------------------|-----------------|----------------------|
| Bagging | Reduz variância | Sem mudança | Diminui |
| Boosting | Reduz viés | Diminui | Pode aumentar |
| Stacking | Reduz ambos | Depende do meta-aprendiz | Depende dos modelos base |
| Dropout | Bagging implícito | Leve aumento | Diminui |

**Regra prática:** se seu modelo base tem variância alta (árvores profundas, polinômios de grau alto), use bagging. Se seu modelo base tem viés alto (toco de decisão / shallow stumps, modelos lineares simples), use boosting.

### Curvas de Aprendizado

Curvas de aprendizado plotam o erro de treinamento e validação em função do tamanho do conjunto de treinamento. Elas são a ferramenta de diagnóstico mais prática que você tem. Ao contrário de uma única comparação treino/teste, as curvas de aprendizado mostram a trajetória do seu modelo e dizem se mais dados ajudarão.

```mermaid
flowchart TD
    subgraph HB["Curva de Aprendizado de Viés Alto"]
        direction LR
        HB1["N pequeno: ambos os erros altos"]
        HB2["N grande: ambos convergem para erro ALTO"]
        HB1 --> HB2
    end

    subgraph HV["Curva de Aprendizado de Variância Alta"]
        direction LR
        HV1["N pequeno: treino baixo, teste alto (lacuna grande)"]
        HV2["N grande: lacuna diminui, mas devagar"]
        HV1 --> HV2
    end

    subgraph GF["Curva de Aprendizado de Bom Ajuste"]
        direction LR
        GF1["N pequeno: alguma lacuna"]
        GF2["N grande: ambos convergem para erro BAIXO"]
        GF1 --> GF2
    end
```

Como lê-las:

| Cenário | Erro de Treino | Erro de Validação | Lacuna | O Que Significa | O Que Fazer |
|---------|----------------|-------------------|--------|-----------------|-------------|
| Viés alto | Alto | Alto | Pequena | O modelo não consegue capturar o padrão | Mais features, modelo complexo, menos regularização |
| Variância alta | Baixo | Alto | Grande | O modelo memoriza os dados de treinamento | Mais dados, regularização, modelo mais simples |
| Bom ajuste | Moderado | Moderado | Pequena | O modelo generaliza bem | Entregar |
| Variância alta, melhorando | Baixo | Diminuindo com mais dados | Encolhendo | Problema de variância que dados podem resolver | Coletar mais dados |
| Viés alto, plano | Alto | Alto e plano | Pequena e plana | Mais dados NÃO ajudarão | Mudar a arquitetura do modelo |

O insight crítico: se ambas as curvas estabilizaram em um platô e a lacuna é pequena, mas ambos os erros são altos, mais dados são inúteis. Você precisa de um modelo melhor. Se a lacuna é grande e ainda está diminuindo, mais dados ajudarão.

### Como Gerar Curvas de Aprendizado

Existem duas abordagens:

**Abordagem 1: Variar o tamanho do conjunto de treinamento, modelo fixo.** Mantenha o modelo e os hiperparâmetros constantes. Treine em subconjuntos cada vez maiores dos dados de treinamento. Meça o erro de treinamento e o erro de validação em cada tamanho. Esta é a curva de aprendizado padrão.

**Abordagem 2: Variar a complexidade do modelo, dados fixos.** Mantenha os dados constantes. Varra um parâmetro de complexidade (grau polinomial, profundidade da árvore, número de camadas). Meça o erro de treinamento e o erro de validação em cada complexidade. Esta é uma curva de validação e mostra o tradeoff viés-variância diretamente.

Ambas as abordagens se complementam. A primeira diz se mais dados ajudarão. A segunda diz se um modelo diferente ajudará. Execute ambas antes de tomar decisões sobre seu próximo passo.

```mermaid
flowchart TD
    A[Modelo com desempenho abaixo do esperado] --> B[Gerar curva de aprendizado]
    B --> C{Lacuna entre treino e val?}
    C -->|Lacuna grande, val ainda caindo| D[Mais dados ajudarão]
    C -->|Lacuna pequena, ambos altos| E[Mais dados NÃO ajudarão]
    C -->|Lacuna grande, val plana| F[Regularizar ou simplificar]
    E --> G[Gerar curva de validação]
    G --> H[Tentar modelo mais complexo]
```

```figure
bias-variance
```

## Construa na prática

O código em `code/bias_variance.py` executa o experimento completo de decomposição viés-variância. Aqui está a abordagem, passo a passo.

### Passo 1: Gerar Dados Sintéticos de uma Função Conhecida

Usamos `f(x) = sin(1.5x) + 0.5x` com ruído gaussiano. Conhecer a função verdadeira nos permite calcular o viés e a variância exatos.

```python
def true_function(x):
    return np.sin(1.5 * x) + 0.5 * x

def generate_data(n_samples=30, noise_std=0.5, x_range=(-3, 3), seed=None):
    rng = np.random.RandomState(seed)
    x = rng.uniform(x_range[0], x_range[1], n_samples)
    y = true_function(x) + rng.normal(0, noise_std, n_samples)
    return x, y
```

### Passo 2: Amostragem Bootstrap e Ajuste Polinomial

Para cada grau polinomial, extraímos muitos conjuntos de treinamento bootstrap, ajustamos o polinômio e registramos as previsões em uma grade de teste fixa. Isso nos dá uma distribuição de previsões em cada ponto de teste.

```python
def fit_polynomial(x_train, y_train, degree, lam=0.0):
    X = np.column_stack([x_train ** d for d in range(degree + 1)])
    if lam > 0:
        penalty = lam * np.eye(X.shape[1])
        penalty[0, 0] = 0
        w = np.linalg.solve(X.T @ X + penalty, X.T @ y_train)
    else:
        w = np.linalg.lstsq(X, y_train, rcond=None)[0]
    return w
```

Ajustamos em 200 amostras bootstrap diferentes. Cada amostra bootstrap é extraída da mesma distribuição subjacente, mas contém pontos diferentes.

### Passo 3: Calculando a Decomposição $Bias^2$, Variância

Com 200 conjuntos de previsões em cada ponto de teste, podemos calcular a decomposição diretamente a partir da definição:

```python
mean_pred = predictions.mean(axis=0)
bias_sq = np.mean((mean_pred - y_true) ** 2)
variance = np.mean(predictions.var(axis=0))
total_error = np.mean(np.mean((predictions - y_true) ** 2, axis=1))
```

- `mean_pred` é $\mathbb{E}[\hat{f}(x)]$ estimado a partir das amostras bootstrap
- `bias_sq` é a lacuna quadrática entre a previsão média e a verdade
- `variance` é a dispersão média das previsões entre as amostras bootstrap
- `total_error` deve ser aproximadamente igual a $\text{bias}^2 + \text{variance} + \text{noise}$

### Passo 4: Curvas de Aprendizado

Curvas de aprendizado varrem o tamanho do conjunto de treinamento enquanto mantêm a complexidade do modelo fixa. Elas mostram se seu modelo é limitado por dados ou limitado por capacidade.

```python
def demo_learning_curves():
    sizes = [10, 15, 20, 30, 50, 75, 100, 150, 200, 300]
    degree = 5

    for n in sizes:
        train_errors = []
        test_errors = []
        for seed in range(50):
            x_train, y_train = generate_data(n_samples=n, seed=seed * 100)
            w = fit_polynomial(x_train, y_train, degree)
            train_pred = predict_polynomial(x_train, w)
            train_mse = np.mean((train_pred - y_train) ** 2)
            test_pred = predict_polynomial(x_test, w)
            test_mse = np.mean((test_pred - y_test) ** 2)
            train_errors.append(train_mse)
            test_errors.append(test_mse)
        # Média sobre as execuções dá o ponto da curva de aprendizado
```

Para um modelo de variância alta (grau 5 com poucos dados), você vê:
- O erro de treinamento começa baixo e aumenta à medida que mais dados tornam a memorização mais difícil
- O erro de teste começa alto e diminui à medida que o modelo obtém mais sinal
- A lacuna encolhe com mais dados

Para um modelo de viés alto (grau 1), ambos os erros convergem rapidamente para o mesmo valor alto e mais dados não ajudam.

### Passo 5: Varredura de Regularização

O código também inclui `demo_regularization_sweep()`, que fixa um polinômio de grau alto (grau 15) e varre a força de regularização Ridge de 0,001 a 100. Isso mostra o tradeoff viés-variância de um ângulo diferente: em vez de variar a complexidade do modelo, variamos a força da restrição.

```python
def demo_regularization_sweep():
    alphas = [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1.0, 5.0, 10.0, 50.0, 100.0]
    for alpha in alphas:
        results = bias_variance_decomposition([15], lam=alpha)
        r = results[15]
        print(f"alpha={alpha:.3f}  bias={r['bias_sq']:.4f}  var={r['variance']:.4f}")
```

Em alpha baixo, o polinômio de grau 15 fica quase sem restrições. A variância domina porque o modelo persegue ruído em cada amostra bootstrap. Em alpha alto, a penalidade é tão forte que o modelo efetivamente se torna uma função quase constante. O viés domina. O alpha ótimo fica entre esses extremos.

Esta é a mesma curva em U obtida ao variar o grau polinomial, mas controlada por um botão contínuo em vez de um discreto. Na prática, a regularização é a forma preferida de controlar o tradeoff porque permite controle refinado sem alterar o conjunto de features.

## Use na prática

O scikit-learn fornece `learning_curve` e `validation_curve` para automatizar esses diagnósticos sem escrever laços bootstrap.

### Curva de Validação: Varrer a Complexidade do Modelo

```python
from sklearn.model_selection import validation_curve
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import PolynomialFeatures
from sklearn.linear_model import Ridge

degrees = list(range(1, 16))
train_scores_all = []
val_scores_all = []

for d in degrees:
    pipe = make_pipeline(PolynomialFeatures(d), Ridge(alpha=0.01))
    train_scores, val_scores = validation_curve(
        pipe, X, y, param_name="polynomialfeatures__degree",
        param_range=[d], cv=5, scoring="neg_mean_squared_error"
    )
    train_scores_all.append(-train_scores.mean())
    val_scores_all.append(-val_scores.mean())
```

Isso fornece a curva do tradeoff viés-variância diretamente. Onde a pontuação de validação é pior em relação à pontuação de treino, a variância domina. Onde ambas são ruins, o viés domina.

### Curva de Aprendizado: Varrer o Tamanho do Conjunto de Treinamento

```python
from sklearn.model_selection import learning_curve

pipe = make_pipeline(PolynomialFeatures(5), Ridge(alpha=0.01))
train_sizes, train_scores, val_scores = learning_curve(
    pipe, X, y, train_sizes=np.linspace(0.1, 1.0, 10),
    cv=5, scoring="neg_mean_squared_error"
)
train_mse = -train_scores.mean(axis=1)
val_mse = -val_scores.mean(axis=1)
```

Plote `train_mse` e `val_mse` contra `train_sizes`. O formato diz tudo sobre o seu modelo.

### Validação Cruzada com Varredura de Regularização

```python
from sklearn.model_selection import cross_val_score

alphas = [0.001, 0.01, 0.1, 1.0, 10.0, 100.0]
for alpha in alphas:
    pipe = make_pipeline(PolynomialFeatures(10), Ridge(alpha=alpha))
    scores = cross_val_score(pipe, X, y, cv=5, scoring="neg_mean_squared_error")
    print(f"alpha={alpha:>7.3f}  MSE={-scores.mean():.4f} +/- {scores.std():.4f}")
```

Isso varre a força de regularização para uma complexidade fixa do modelo. Você verá o mesmo tradeoff viés-variância: alpha baixo significa variância alta, alpha alto significa viés alto.

### Juntando Tudo: Um Fluxo de Diagnóstico Completo

Na prática, você executa esses diagnósticos em sequência:

1. Treine seu modelo. Calcule o erro de treino e de teste.
2. Se ambos forem altos: você tem um problema de viés. Pule para o passo 4.
3. Se o treino for baixo mas o teste for alto: você tem um problema de variância. Gere uma curva de aprendizado para ver se mais dados ajudarão. Se não, regularize.
4. Gere uma curva de validação varrendo seu principal parâmetro de complexidade. Encontre o ponto ideal.
5. No ponto ideal, gere uma curva de aprendizado. Se a lacuna ainda for grande, você precisa de mais dados ou regularização.
6. Experimente Ridge/Lasso com diferentes valores de alpha usando `cross_val_score`. Escolha o alpha onde o erro na validação cruzada for menor.

Isso leva 10-15 minutos de computação para a maioria dos conjuntos de dados tabulares e economiza horas de adivinhação.

## Entregue

Esta lição produz: `outputs/prompt-model-diagnostics.md`

## Exercícios

1. Execute a decomposição com `noise_std=0` (sem ruído). O que acontece com o termo de erro irredutível? A complexidade ótima muda?

2. Aumente o tamanho do conjunto de treinamento de 30 para 300. Como isso afeta o componente de variância? O grau polinomial ótimo muda?

3. Adicione regularização L2 (regressão Ridge) ao experimento. Para um polinômio fixo de grau alto (grau 15), varra lambda de 0 a 100. Plote $\text{bias}^2$ e variância em função de lambda.

4. Modifique a função verdadeira de um polinômio para `sin(x)`. Como a decomposição viés-variância muda? Ainda existe um grau ótimo claro?

5. Implemente um wrapper simples de bootstrap aggregating (bagging): treine 10 modelos em amostras bootstrap e faça a média das previsões. Mostre que isso reduz a variância sem aumentar muito o viés.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Viés (Bias) | "O modelo é simples demais" | Erro sistemático por suposições erradas. A lacuna entre a previsão média do modelo e a verdade. |
| Variância (Variance) | "O modelo está sofrendo overfitting" | Erro por sensibilidade aos dados de treinamento. O quanto as previsões mudam entre diferentes conjuntos de treinamento. |
| Erro irredutível | "Ruído nos dados" | Erro da aleatoriedade no verdadeiro processo gerador de dados. Nenhum modelo pode eliminá-lo. |
| Underfitting | "Não está aprendendo o suficiente" | O modelo tem viés alto. Ele perde o padrão real mesmo nos dados de treinamento. |
| Overfitting | "Decorando os dados" | O modelo tem variância alta. Ele se ajusta ao ruído nos dados de treinamento que não generaliza. |
| Regularização | "Restringindo o modelo" | Adicionar uma penalidade para reduzir a complexidade do modelo, trocando viés por menor variância. |
| Dupla descida (Double descent) | "Mais parâmetros podem ajudar" | O erro de teste diminui novamente quando a capacidade do modelo excede em muito o limiar de interpolação. |
| Complexidade do modelo | "O quão flexível o modelo é" | A capacidade de um modelo de se ajustar a padrões arbitrários. Controlada por arquitetura, features ou regularização. |

## Leitura complementar

- [Hastie, Tibshirani, Friedman: Elements of Statistical Learning, Ch. 7](https://hastie.su.domains/ElemStatLearn/) -- o tratamento definitivo da decomposição viés-variância
- [Belkin et al., Reconciling modern machine learning practice and the bias-variance trade-off (2019)](https://arxiv.org/abs/1812.11118) -- o artigo da dupla descida
- [Nakkiran et al., Deep Double Descent (2019)](https://arxiv.org/abs/1912.02292) -- dupla descida por época e por amostra
- [Scott Fortmann-Roe: Understanding the Bias-Variance Tradeoff](http://scott.fortmann-roe.com/docs/BiasVariance.html) -- explicação visual clara
