# Pipelines de ML

> Um modelo não é um produto. Um pipeline é. O pipeline é tudo, desde os dados brutos até a previsão em produção, e cada etapa deve ser reprodutível.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 2, Lição 12 (Ajuste de Hiperparâmetros)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Construir um pipeline de ML do zero que encadeie imputação, escalonamento, codificação e treinamento de modelo em um único objeto reprodutível
- Identificar cenários de vazamento de dados (data leakage) e explicar como pipelines os previnem ao ajustar transformadores apenas nos dados de treino
- Construir um `ColumnTransformer` que aplique pré-processamentos diferentes para features numéricas e categóricas
- Implementar serialização de pipeline e demonstrar que o mesmo pipeline ajustado produz resultados idênticos no treinamento e em produção

## O problema

Você tem um notebook que carrega dados, preenche valores ausentes com a mediana, escala features, treina um modelo e imprime a acurácia. Funciona. Você coloca em produção.

Um mês depois, alguém retreina o modelo e obtém resultados diferentes. A mediana foi calculada no conjunto de dados completo, incluindo dados de teste (vazamento de dados). Os parâmetros de escalonamento não foram salvos, então a inferência usa estatísticas diferentes. O código de engenharia de features foi copiado e colado entre treinamento e inferência (serving), e as cópias divergiram. Uma coluna categórica ganhou um novo valor em produção que o codificador nunca viu.

Esses problemas não são hipotéticos. São os motivos mais comuns pelos quais sistemas de ML falham em produção. Pipelines resolvem todos eles ao empacotar cada etapa de transformação em um único objeto ordenado e reprodutível.

## O conceito

### O que é um Pipeline

Um pipeline é uma sequência ordenada de transformações de dados seguida por um modelo. Cada etapa recebe a saída da etapa anterior como entrada. O pipeline inteiro é ajustado uma única vez nos dados de treinamento. Na inferência, o mesmo pipeline ajustado transforma os novos dados e produz previsões.

```mermaid
flowchart LR
    A[Dados Brutos] --> B[Imputar Valores Ausentes]
    B --> C[Escalar Features Numéricas]
    C --> D[Codificar Categóricas]
    D --> E[Treinar Modelo]
    E --> F[Previsão]
```

O pipeline garante:
- Transformações são ajustadas apenas nos dados de treinamento (sem vazamento)
- As mesmas transformações são aplicadas na inferência
- O objeto inteiro pode ser serializado e implantado como um único artefato
- A validação cruzada aplica o pipeline por fold, prevenindo vazamentos sutis

### Vazamento de Dados (Data Leakage): O Assassino Silencioso

O vazamento de dados acontece quando informações do conjunto de teste ou de dados futuros contaminam o treinamento. Pipelines previnem as formas mais comuns.

**Com vazamento (errado):**
```python
X = df.drop("target", axis=1)
y = df["target"]

scaler = StandardScaler()
X_scaled = scaler.fit_transform(X)

X_train, X_test = X_scaled[:800], X_scaled[800:]
y_train, y_test = y[:800], y[800:]
```

O scaler viu os dados de teste. A média e o desvio padrão incluem amostras de teste. Isso infla as estimativas de acurácia.

**Correto:**
```python
X_train, X_test = X[:800], X[800:]

scaler = StandardScaler()
X_train_scaled = scaler.fit_transform(X_train)
X_test_scaled = scaler.transform(X_test)
```

Com um pipeline, você não precisa pensar nisso. O pipeline cuida disso automaticamente.

### Pipeline do sklearn

O `Pipeline` do sklearn encadeia transformadores e um estimador. Ele expõe `.fit()`, `.predict()` e `.score()` que aplicam todas as etapas em ordem.

```python
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression

pipe = Pipeline([
    ("scaler", StandardScaler()),
    ("model", LogisticRegression()),
])

pipe.fit(X_train, y_train)
predictions = pipe.predict(X_test)
```

Quando você chama `pipe.fit(X_train, y_train)`:
1. O scaler chama `fit_transform` em `X_train`
2. O modelo chama `fit` em `X_train` escalado

Quando você chama `pipe.predict(X_test)`:
1. O scaler chama `transform` (não `fit_transform`) em `X_test`
2. O modelo chama `predict` em `X_test` escalado

O scaler nunca vê os dados de teste durante o ajuste. Esse é o ponto principal.

### ColumnTransformer: Pipelines Diferentes para Colunas Diferentes

Conjuntos de dados reais têm colunas numéricas e categóricas que precisam de pré-processamentos diferentes. O `ColumnTransformer` lida com isso.

```python
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import StandardScaler, OneHotEncoder
from sklearn.impute import SimpleImputer

numeric_pipe = Pipeline([
    ("impute", SimpleImputer(strategy="median")),
    ("scale", StandardScaler()),
])

categorical_pipe = Pipeline([
    ("impute", SimpleImputer(strategy="most_frequent")),
    ("encode", OneHotEncoder(handle_unknown="ignore")),
])

preprocessor = ColumnTransformer([
    ("num", numeric_pipe, ["age", "income", "score"]),
    ("cat", categorical_pipe, ["city", "gender", "plan"]),
])

full_pipeline = Pipeline([
    ("preprocess", preprocessor),
    ("model", GradientBoostingClassifier()),
])
```

O parâmetro `handle_unknown="ignore"` no `OneHotEncoder` é crítico para produção. Quando uma nova categoria aparece (uma cidade que o modelo nunca viu), ele produz um vetor de zeros em vez de quebrar a aplicação.

### Rastreamento de Experimentos (Experiment Tracking)

Um pipeline torna o treinamento reprodutível, mas você também precisa rastrear o que aconteceu entre experimentos: quais hiperparâmetros foram usados, qual versão do conjunto de dados, quais foram as métricas e qual código estava rodando.

**MLflow** é a solução open-source mais comum:

```python
import mlflow

with mlflow.start_run():
    mlflow.log_param("max_depth", 5)
    mlflow.log_param("n_estimators", 100)
    mlflow.log_param("learning_rate", 0.1)

    pipe.fit(X_train, y_train)
    accuracy = pipe.score(X_test, y_test)

    mlflow.log_metric("accuracy", accuracy)
    mlflow.sklearn.log_model(pipe, "model")
```

Cada execução é registrada com parâmetros, métricas, artefatos e o modelo completo. Você pode comparar execuções, reproduzir qualquer experimento e implantar qualquer versão do modelo.

**Weights & Biases (wandb)** fornece a mesma funcionalidade com um painel hospedado:

```python
import wandb

wandb.init(project="my-pipeline")
wandb.config.update({"max_depth": 5, "n_estimators": 100})

pipe.fit(X_train, y_train)
accuracy = pipe.score(X_test, y_test)

wandb.log({"accuracy": accuracy})
```

### Versionamento de Modelos

Após o rastreamento de experimentos, você precisa gerenciar versões de modelos. Qual modelo está em produção? Qual está em homologação (staging)? Qual foi o da semana passada?

O Model Registry do MLflow fornece:
- **Rastreamento de versão:** Cada modelo salvo recebe um número de versão
- **Transições de estágio:** "Staging", "Production", "Archived"
- **Fluxo de aprovação:** Modelos devem ser promovidos explicitamente para produção
- **Rollback:** Volta para uma versão anterior instantaneamente

### Versionamento de Dados com DVC

Código é versionado com git. Dados também devem ser versionados, mas o git não lida bem com arquivos grandes. O DVC (Data Version Control) resolve isso.

```text
dvc init
dvc add data/training.csv
git add data/training.csv.dvc data/.gitignore
git commit -m "Track training data"
dvc push
```

O DVC armazena os dados reais em armazenamento remoto (S3, GCS, Azure) e mantém um pequeno arquivo `.dvc` no git que registra o hash. Quando você faz checkout de um commit do git, `dvc checkout` restaura os dados exatos que foram usados.

Isso significa que cada commit do git fixa tanto o código quanto os dados. Reprodutibilidade total.

### Experimentos Reprodutíveis

Um experimento reprodutível exige quatro coisas:

1. **Sementes aleatórias fixas:** Defina sementes para `numpy`, `random` e o framework (`torch`, `sklearn`)
2. **Dependências fixadas:** `requirements.txt` ou `poetry.lock` com versões exatas
3. **Dados versionados:** DVC ou similar
4. **Arquivos de configuração:** Todos os hiperparâmetros em uma configuração, não hardcoded

```python
import numpy as np
import random

def set_seed(seed=42):
    random.seed(seed)
    np.random.seed(seed)
    try:
        import torch
        torch.manual_seed(seed)
        torch.cuda.manual_seed_all(seed)
        torch.backends.cudnn.deterministic = True
    except ImportError:
        pass
```

### Do Notebook para o Pipeline de Produção

```mermaid
flowchart TD
    A[Jupyter Notebook] --> B[Extrair funções]
    B --> C[Construir objeto Pipeline]
    C --> D[Adicionar arquivo de config para hiperparâmetros]
    D --> E[Adicionar rastreamento de experimentos]
    E --> F[Adicionar validação de dados]
    F --> G[Adicionar testes]
    G --> H[Empacotar para implantação]

    style A fill:#fdd,stroke:#333
    style H fill:#dfd,stroke:#333
```

A progressão típica:

1. **Exploração em notebook:** Experimentos rápidos, visualizações, ideias de features
2. **Extrair funções:** Mover pré-processamento, engenharia de features e avaliação para módulos
3. **Construir Pipeline:** Encadear transformações em um `Pipeline` do sklearn ou classe customizada
4. **Gerenciamento de configuração:** Mover todos os hiperparâmetros para um config YAML/JSON
5. **Rastreamento de experimentos:** Adicionar registro com MLflow ou wandb
6. **Validação de dados:** Verificar esquema, distribuições e padrões de valores ausentes antes do treinamento
7. **Testes:** Testes unitários para transformadores, testes de integração para o pipeline completo
8. **Implantação (Deployment):** Serializar o pipeline, envolver em uma API (FastAPI, Flask), containerizar

### Erros Comuns em Pipelines

| Erro | Por que é ruim | Solução |
|------|----------------|---------|
| Ajustar em todos os dados antes de dividir | Vazamento de dados | Usar Pipeline com `cross_val_score` |
| Engenharia de features fora do pipeline | Transformações diferentes no treino vs. inferência | Colocar todas as transformações no Pipeline |
| Não tratar categorias desconhecidas | Falha em produção com novos valores | `OneHotEncoder(handle_unknown="ignore")` |
| Nomes de colunas hardcoded | Quebra quando o esquema muda | Usar listas de nomes de colunas da configuração |
| Sem validação de dados | Previsões silenciosamente erradas em dados ruins | Adicionar verificações de esquema antes da previsão |
| Distorção treino/inferência (training/serving skew) | Modelo vê features diferentes em produção | Um único objeto Pipeline para ambos |

```figure
f3-pipeline-flow
```

## Construa na prática

O código em `code/pipeline.py` constrói um pipeline de ML completo do zero:

### Passo 1: Transformador Customizado

```python
class CustomTransformer:
    def __init__(self):
        self.means = None
        self.stds = None

    def fit(self, X):
        self.means = np.mean(X, axis=0)
        self.stds = np.std(X, axis=0)
        self.stds[self.stds == 0] = 1.0
        return self

    def transform(self, X):
        return (X - self.means) / self.stds

    def fit_transform(self, X):
        return self.fit(X).transform(X)
```

### Passo 2: Pipeline do Zero

```python
class PipelineFromScratch:
    def __init__(self, steps):
        self.steps = steps

    def fit(self, X, y=None):
        X_current = X.copy()
        for name, step in self.steps[:-1]:
            X_current = step.fit_transform(X_current)
        name, model = self.steps[-1]
        model.fit(X_current, y)
        return self

    def predict(self, X):
        X_current = X.copy()
        for name, step in self.steps[:-1]:
            X_current = step.transform(X_current)
        name, model = self.steps[-1]
        return model.predict(X_current)
```

### Passo 3: Validação Cruzada com Pipeline

O código demonstra como a validação cruzada com um pipeline previne vazamento de dados: o scaler é ajustado separadamente nos dados de treinamento de cada fold.

### Passo 4: Pipeline Completo de Produção com sklearn

Um pipeline completo com `ColumnTransformer`, múltiplos caminhos de pré-processamento e um modelo, treinado com validação cruzada adequada e registro de experimentos.

## Entregue

Esta lição produz:
- `outputs/prompt-ml-pipeline.md` -- uma skill para construir e depurar pipelines de ML
- `code/pipeline.py` -- um pipeline completo do zero até o sklearn

## Exercícios

1. Construa um pipeline que lide com um conjunto de dados com 3 colunas numéricas e 2 colunas categóricas. Use `ColumnTransformer` para aplicar imputação pela mediana + escalonamento às numéricas e imputação pelo valor mais frequente + one-hot encoding às categóricas. Treine com validação cruzada de 5 folds.

2. Introduza vazamento de dados deliberadamente: ajuste o scaler no conjunto de dados completo antes de dividir. Compare a pontuação de validação cruzada (com vazamento) com a pontuação de validação cruzada do pipeline (limpa). Qual é o tamanho da diferença?

3. Serialize seu pipeline com `joblib.dump`. Carregue-o em um script separado e execute previsões. Verifique se as previsões são idênticas.

4. Adicione um transformador customizado ao pipeline que crie features polinomiais (grau 2) para as duas colunas numéricas mais importantes. Onde ele deve ficar no pipeline?

5. Configure o rastreamento com MLflow para o pipeline. Execute 5 experimentos com hiperparâmetros diferentes. Use a interface do MLflow (`mlflow ui`) para comparar as execuções e escolher o melhor modelo.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Pipeline | "Cadeia de transformações + modelo" | Uma sequência ordenada de transformadores ajustados e um modelo, aplicada como uma unidade para prevenir vazamento |
| Vazamento de dados (Data leakage) | "Info de teste vazou para o treino" | Usar informações de fora do conjunto de treinamento para construir o modelo, inflando estimativas de desempenho |
| ColumnTransformer | "Pré-processamento diferente por coluna" | Aplica diferentes pipelines a diferentes subconjuntos de colunas, combinando os resultados |
| Rastreamento de experimentos | "Registrar suas execuções" | Registrar parâmetros, métricas, artefatos e versões de código para cada execução de treinamento |
| MLflow | "Rastrear e implantar modelos" | Plataforma open-source para rastreamento de experimentos, registro de modelos e implantação |
| DVC | "Git para dados" | Sistema de controle de versão para arquivos de dados grandes, armazenando hashes no git e os dados em armazenamento remoto |
| Model registry | "Catálogo de versões de modelos" | Um sistema que rastreia versões de modelos com rótulos de estágio (staging, production, archived) |
| Distorção treino/inferência | "Funcionava no notebook" | Diferenças entre como os dados são processados durante o treinamento versus a inferência, causando erros silenciosos |
| Reprodutibilidade | "Mesmo código, mesmo resultado" | A capacidade de obter resultados idênticos a partir do mesmo código, dados e configuração |

## Leitura complementar

- [Documentação de Pipeline do scikit-learn](https://scikit-learn.org/stable/modules/compose.html) -- a referência oficial de pipelines
- [Documentação do MLflow](https://mlflow.org/docs/latest/index.html) -- rastreamento de experimentos e registro de modelos
- [Documentação do DVC](https://dvc.org/doc) -- versionamento de dados
- [Sculley et al., Hidden Technical Debt in Machine Learning Systems (2015)](https://papers.nips.cc/paper/2015/hash/86df7dcfd896fcaf2674f757a2463eba-Abstract.html) -- o artigo seminal sobre a complexidade de sistemas de ML
- [Google ML Best Practices: Rules of ML](https://developers.google.com/machine-learning/guides/rules-of-ml) -- conselhos práticos para ML em produção
