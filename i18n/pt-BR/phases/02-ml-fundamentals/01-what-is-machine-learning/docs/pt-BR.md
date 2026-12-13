# O Que É Machine Learning

> Machine learning é ensinar computadores a encontrar padrões nos dados em vez de escrever regras manualmente.

**Tipo:** Aprendizado
**Linguagens:** Python
**Pré-requisitos:** Fase 1 (Fundamentos Matemáticos)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Explicar a diferença entre aprendizado supervisionado, não supervisionado e por reforço e identificar qual tipo se aplica a um determinado problema
- Implementar um classificador pelo centroide mais próximo (nearest centroid) do zero e avaliá-lo contra um baseline aleatório
- Distinguir entre tarefas de classificação e regressão e selecionar a função de perda adequada para cada uma
- Avaliar se um determinado problema de negócio é adequado para ML ou se é melhor resolvido com regras determinísticas

## O problema

Você quer construir um filtro de spam. A abordagem tradicional: sentar e escrever centenas de regras. "Se o e-mail contém 'DINHEIRO GRÁTIS', marque como spam. Se tem mais de 3 pontos de exclamação, marque como spam." Você passa semanas escrevendo regras. Então os spammers mudam o texto. Suas regras quebram. Você escreve mais regras. O ciclo nunca termina.

O machine learning inverte isso. Em vez de escrever regras, você dá ao computador milhares de e-mails rotulados ("spam" ou "não spam") e deixa que ele descubra as regras por conta própria. O computador encontra padrões nos quais você nunca teria pensado. Quando os spammers mudam de tática, você retreina com novos dados em vez de reescrever código.

Essa mudança de "programar regras" para "aprender com dados" é o núcleo do machine learning. Todo mecanismo de recomendação, assistente de voz, carro autônomo e modelo de linguagem funciona dessa maneira.

## O conceito

### Aprendendo com dados, não com regras

A programação tradicional e o machine learning resolvem problemas em direções opostas.

```mermaid
flowchart LR
    subgraph Traditional["Programação Tradicional"]
        direction LR
        R[Regras] --> P1[Programa]
        D1[Dados] --> P1
        P1 --> O1[Saída]
    end

    subgraph ML["Machine Learning"]
        direction LR
        D2[Dados] --> P2[Algoritmo de Aprendizado]
        O2[Saída Esperada] --> P2
        P2 --> M[Modelo / Regras]
    end
```

Programação tradicional: você escreve as regras. O programa as aplica aos dados para produzir a saída.

Machine learning: você fornece os dados e as saídas esperadas. O algoritmo descobre as regras.

O "modelo" que sai do treinamento É o conjunto de regras, codificado como números (pesos, parâmetros). Ele generaliza a partir dos exemplos que viu para fazer previsões em dados que nunca viu.

### Os três tipos de machine learning

```mermaid
flowchart TD
    ML[Machine Learning] --> SL[Aprendizado Supervisionado]
    ML --> UL[Aprendizado Não Supervisionado]
    ML --> RL[Aprendizado por Reforço]

    SL --> C[Classificação]
    SL --> R[Regressão]

    UL --> CL[Clusterização]
    UL --> DR[Redução de Dimensionalidade]

    RL --> PO[Otimização de Política]
    RL --> VL[Aprendizado de Valor]
```

**Aprendizado Supervisionado**: Você tem pares de entrada e saída. O modelo aprende a mapear entradas em saídas.
- "Aqui estão 10.000 fotos rotuladas como gato ou cachorro. Aprenda a diferenciá-las."
- "Aqui estão características de casas e seus preços. Aprenda a prever o preço."

**Aprendizado Não Supervisionado**: Você tem apenas entradas. Sem rótulos. O modelo encontra estrutura por conta própria.
- "Aqui estão 10.000 históricos de compras de clientes. Encontre agrupamentos naturais."
- "Aqui estão pontos de dados com 1.000 dimensões. Reduza para 2 dimensões mantendo a estrutura."

**Aprendizado por Reforço**: Um agente toma ações em um ambiente e recebe recompensas ou penalidades. Ele aprende uma estratégia (política) para maximizar a recompensa total.
- "Jogue este jogo. +1 por vencer, -1 por perder. Descubra uma estratégia."
- "Controle este braço robótico. +1 por pegar o objeto, -0,01 por cada segundo perdido."

A maior parte do que você construirá na prática usa aprendizado supervisionado. O aprendizado não supervisionado é comum para pré-processamento e exploração. O aprendizado por reforço alimenta IA para jogos, robótica e RLHF para modelos de linguagem.

### Além dos três grandes tipos

As três categorias acima são bem definidas, mas o ML no mundo real frequentemente mistura as fronteiras.

**Aprendizado semissupervisionado** usa um pequeno conjunto de dados rotulados e um grande conjunto de dados não rotulados. Você pode ter 100 imagens médicas rotuladas e 100.000 não rotuladas. As técnicas incluem:

- **Propagação de rótulos (Label propagation):** Constrói um grafo conectando pontos de dados semelhantes. Os rótulos se espalham dos nós rotulados para os vizinhos não rotulados através do grafo.
- **Pseudorrotulagem (Pseudo-labeling):** Treina um modelo nos dados rotulados, usa-o para prever rótulos para os dados não rotulados e, em seguida, retreina com tudo. O modelo inicializa seu próprio conjunto de treinamento.
- **Regularização por consistência (Consistency regularization):** O modelo deve dar a mesma previsão para uma entrada e para uma versão levemente perturbada dessa entrada. Isso funciona mesmo sem rótulos.

**Aprendizado autossupervisionado (Self-supervised learning)** cria supervisão a partir dos próprios dados. Nenhum rótulo humano é necessário. O modelo cria sua própria tarefa de previsão a partir da estrutura dos dados.

- **Modelagem de linguagem mascarada (BERT):** Esconde 15% das palavras em uma frase e treina o modelo para prever as palavras ausentes. Os "rótulos" vêm do texto original.
- **Aprendizado contrastivo (SimCLR):** Pega uma imagem e cria duas versões aumentadas (augmented). Treina o modelo para reconhecer que vieram da mesma imagem enquanto as distingue de versões aumentadas de outras imagens.
- **Previsão do próximo token (GPT):** Prevê a próxima palavra dadas todas as palavras anteriores. Cada documento de texto se torna um exemplo de treinamento.

Essas não são categorias separadas dos três grandes tipos. São estratégias que combinam ideias supervisionadas e não supervisionadas. O aprendizado autossupervisionado é tecnicamente supervisionado (o modelo prevê algo), mas os rótulos são gerados automaticamente, não por humanos.

### Classificação vs Regressão

Essas são as duas principais tarefas de aprendizado supervisionado.

| Aspecto | Classificação | Regressão |
|--------|---------------|-----------|
| Saída | Categorias discretas | Números contínuos |
| Exemplo | "Este e-mail é spam?" | "Qual será o preço da casa?" |
| Espaço de saída | {gato, cachorro, pássaro} | Qualquer número real |
| Função de perda | Entropia cruzada, acurácia | Erro quadrático médio (MSE), MAE |
| Decisão | Fronteiras entre classes | Uma curva que se ajusta aos dados |

A classificação responde "qual categoria?". A regressão responde "quanto?".

Alguns problemas podem ser formulados de qualquer uma das formas. Prever se uma ação vai subir ou cair é classificação. Prever o preço exato é regressão.

### O fluxo de trabalho de ML

Todo projeto de machine learning segue o mesmo pipeline, independentemente do algoritmo.

```mermaid
flowchart LR
    A[Coletar Dados] --> B[Limpar e Explorar]
    B --> C[Engenharia de Features]
    C --> D[Dividir Dados]
    D --> E[Treinar Modelo]
    E --> F[Avaliar]
    F -->|Não está bom o suficiente| C
    F -->|Bom o suficiente| G[Implantar]
    G --> H[Monitorar]
    H -->|Desempenho cai| A
```

**Coletar Dados**: Reunir dados brutos. Mais dados quase sempre é melhor, mas qualidade importa mais que quantidade.

**Limpar e Explorar**: Lidar com valores ausentes, remover duplicatas, visualizar distribuições, identificar anomalias. Essa etapa frequentemente consome de 60% a 80% do tempo total do projeto.

**Engenharia de Features**: Transformar dados brutos em features que o modelo possa usar. Transformar datas em dia da semana. Normalizar colunas numéricas. Codificar variáveis categóricas. Boas features importam mais do que algoritmos sofisticados.

**Dividir Dados**: Dividir em conjuntos de treinamento, validação e teste. O modelo treina nos dados de treinamento, você ajusta hiperparâmetros nos dados de validação e relata o desempenho final nos dados de teste.

**Treinar Modelo**: Alimentar um algoritmo com os dados de treinamento. O algoritmo ajusta parâmetros internos para minimizar uma função de perda.

**Avaliar**: Medir o desempenho nos dados de validação/teste. Se o desempenho não for aceitável, volte e tente diferentes features, algoritmos ou hiperparâmetros.

**Implantar**: Colocar o modelo em produção onde ele faz previsões em novos dados.

**Monitorar**: Acompanhar o desempenho ao longo do tempo. As distribuições de dados mudam (data drift) e os modelos se degradam. Quando o desempenho cai, retreine.

### Divisões de treinamento, validação e teste

Este é o conceito mais importante em que iniciantes erram. Você deve avaliar seu modelo em dados que ele nunca viu durante o treinamento. Caso contrário, você estará medindo memorização, não aprendizado.

```mermaid
flowchart LR
    subgraph Dataset["Conjunto de Dados Completo (100%)"]
        direction LR
        TR["Conjunto de Treinamento (70%)"]
        VA["Conjunto de Validação (15%)"]
        TE["Conjunto de Teste (15%)"]
    end

    TR -->|Treinar modelo| M[Modelo]
    M -->|Ajustar hiperparâmetros| VA
    VA -->|Avaliação final| TE
```

| Divisão | Propósito | Quando usada | Tamanho típico |
|---------|-----------|--------------|----------------|
| Treinamento | O modelo aprende com estes dados | Durante o treinamento | 60-80% |
| Validação | Ajustar hiperparâmetros, comparar modelos | Após cada execução de treinamento | 10-20% |
| Teste | Estimativa final e imparcial de desempenho | Uma vez, bem no final | 10-20% |

O conjunto de teste é sagrado. Você olha para ele exatamente uma vez. Se você continuar ajustando seu modelo com base no desempenho de teste, estará efetivamente treinando no conjunto de teste e seus números relatados não terão significado.

Para conjuntos de dados pequenos, use validação cruzada k-fold: divida os dados em $k$ partes, treine em $k-1$ partes, valide na parte restante, rotacione e calcule a média dos resultados.

### Overfitting vs Underfitting

```mermaid
flowchart LR
    subgraph UF["Underfitting"]
        U1["Modelo muito simples"]
        U2["Viés alto"]
        U3["Perde padrões"]
    end

    subgraph GF["Bom Ajuste"]
        G1["Complexidade certa"]
        G2["Equilibrado"]
        G3["Generaliza bem"]
    end

    subgraph OF["Overfitting"]
        O1["Modelo muito complexo"]
        O2["Variância alta"]
        O3["Memoriza ruído"]
    end

    UF -->|Aumentar complexidade| GF
    GF -->|Complexidade demais| OF
```

**Underfitting**: O modelo é simples demais para capturar os padrões nos dados. Uma linha reta tentando se ajustar a uma relação curva. O erro de treinamento é alto. O erro de teste é alto.

**Overfitting**: O modelo é complexo demais e memoriza os dados de treinamento, incluindo seu ruído. Uma curva sinuosa que passa por cada ponto de treinamento, mas falha em novos dados. O erro de treinamento é baixo. O erro de teste é alto.

**Bom ajuste (Good fit)**: O modelo captura padrões reais sem memorizar ruído. O erro de treinamento e o erro de teste são ambos razoavelmente baixos.

Sinais de overfitting:
- A acurácia de treinamento é muito maior que a acurácia de validação
- O modelo tem bom desempenho nos dados de treinamento, mas ruim em novos dados
- Adicionar mais dados de treinamento melhora o desempenho (o modelo estava memorizando, não aprendendo)

Correções para overfitting:
- Obter mais dados de treinamento
- Reduzir a complexidade do modelo (menos parâmetros, arquitetura mais simples)
- Regularização (adicionar uma penalidade para pesos grandes)
- Dropout (zerar neurônios aleatoriamente durante o treinamento)
- Early stopping (parar o treinamento quando o erro de validação começar a aumentar)

Correções para underfitting:
- Usar um modelo mais complexo
- Adicionar mais features
- Reduzir a regularização
- Treinar por mais tempo

### O Tradeoff Viés-Variância

Este é o arcabouço matemático por trás do overfitting e do underfitting.

**Viés (Bias)**: Erro decorrente de suposições erradas no modelo. Um modelo linear tem viés alto quando a relação verdadeira é não linear. Viés alto leva ao underfitting.

**Variância (Variance)**: Erro decorrente da sensibilidade a pequenas flutuações nos dados de treinamento. Um modelo com variância alta dá previsões muito diferentes quando treinado em diferentes subconjuntos de dados. Variância alta leva ao overfitting.

| Complexidade do modelo | Viés | Variância | Resultado |
|------------------------|------|-----------|-----------|
| Muito baixa (modelo linear para dados curvos) | Alto | Baixa | Underfitting |
| Na medida certa | Médio | Média | Boa generalização |
| Muito alta (polinômio de grau 20 para 10 pontos) | Baixo | Alta | Overfitting |

$\text{Total error} = \text{Bias}^2 + \text{Variance} + \text{Irreducible noise}$

Você não pode reduzir o ruído irredutível (é a aleatoriedade nos próprios dados). Você quer encontrar o ponto ideal onde $\text{bias}^2 + \text{variance}$ é minimizado.

### Teorema No Free Lunch

Não existe um único algoritmo que funcione melhor para todos os problemas. Um algoritmo que tem bom desempenho em uma classe de problemas terá desempenho ruim em outra. É por isso que cientistas de dados testam vários algoritmos e comparam resultados.

Na prática, a escolha depende de:
- Quantos dados você tem
- Quantas features existem
- Se a relação é linear ou não linear
- Se você precisa de interpretabilidade
- Quanto poder computacional você pode pagar

### Quando NÃO usar Machine Learning

ML é poderoso, mas nem sempre é a ferramenta certa. Antes de recorrer a um modelo, pergunte se você realmente precisa de um.

**Não use ML quando:**

- **As regras são simples e bem definidas.** Cálculo de impostos, algoritmos de ordenação, conversões de unidades. Se você consegue escrever a lógica em alguns `if`s, um modelo adiciona complexidade sem benefício.
- **Você não tem dados ou tem muito poucos dados.** ML precisa de exemplos para aprender. Com 10 pontos de dados, você não consegue treinar nada significativo. Colete dados primeiro.
- **O custo de errar é catastrófico e você precisa de corretude garantida.** Cálculo de dosagem médica, controle de reator nuclear, verificação criptográfica. Modelos de ML são probabilísticos. Eles às vezes vão errar. Se "às vezes errar" é inaceitável, use métodos determinísticos.
- **Uma tabela de consulta ou heurística resolve o problema.** Se um limiar simples ou uma tabela cobre 99% dos casos, adicionar ML aumenta o custo de manutenção sem melhoria significativa.
- **Você não consegue explicar a decisão e explicabilidade é exigida.** Setores regulados (empréstimos, seguros, justiça criminal) às vezes exigem que cada decisão seja totalmente explicável. Alguns modelos de ML são interpretáveis (regressão linear, árvores de decisão pequenas). A maioria não é.
- **O problema muda mais rápido do que você consegue retreinar.** Se as regras mudam diariamente e o retreinamento leva uma semana, o modelo estará sempre desatualizado.

Use este fluxograma de decisão:

```mermaid
flowchart TD
    A["Você tem dados?"] -->|Não| B["Colete dados primeiro ou use regras"]
    A -->|Sim| C["Consegue escrever as regras explicitamente?"]
    C -->|"Sim, e são simples"| D["Use regras. Pule o ML."]
    C -->|"Não, ou são muito complexas"| E["O custo dos erros é aceitável?"]
    E -->|"Não, precisa de corretude garantida"| F["Use métodos determinísticos"]
    E -->|Sim| G["Você precisa de explicabilidade?"]
    G -->|"Sim, estritamente"| H["Use apenas modelos interpretáveis"]
    G -->|"Não, ou parcialmente"| I["Use ML"]
    I --> J["Tem dados rotulados suficientes?"]
    J -->|Sim| K["Aprendizado supervisionado"]
    J -->|"Alguns rótulos"| L["Aprendizado semissupervisionado"]
    J -->|"Sem rótulos"| M["Não supervisionado ou autossupervisionado"]
```

```figure
f3-learning-boundary
```

## Construa na prática

O código em `code/ml_intro.py` implementa um classificador pelo centroide mais próximo (nearest centroid) do zero, o algoritmo de ML mais simples possível. Ele demonstra a ideia central: aprender com os dados e depois prever em novos dados.

### Passo 1: Classificador pelo centroide mais próximo do zero

O classificador pelo centroide mais próximo calcula o centro (média) de cada classe nos dados de treinamento. Para prever, ele atribui cada novo ponto à classe cujo centro está mais próximo.

```python
class NearestCentroid:
    def fit(self, X, y):
        self.classes = np.unique(y)
        self.centroids = np.array([
            X[y == c].mean(axis=0) for c in self.classes
        ])

    def predict(self, X):
        distances = np.array([
            np.sqrt(((X - c) ** 2).sum(axis=1))
            for c in self.centroids
        ])
        return self.classes[distances.argmin(axis=0)]
```

Esse é o algoritmo inteiro. `fit` calcula duas médias. `predict` calcula distâncias. Sem descida de gradiente, sem iteração, sem hiperparâmetros.

### Passo 2: Treinar em dados sintéticos

Geramos um conjunto de dados de classificação 2D com duas classes que se sobrepõem levemente. O classificador de centroide traça uma fronteira de decisão linear entre os centros das classes.

```python
rng = np.random.RandomState(42)
X_class0 = rng.randn(100, 2) + np.array([1.0, 1.0])
X_class1 = rng.randn(100, 2) + np.array([-1.0, -1.0])
X = np.vstack([X_class0, X_class1])
y = np.array([0] * 100 + [1] * 100)
```

### Passo 3: Comparar contra um baseline

Todo modelo de ML deve ser comparado contra um baseline trivial. Aqui, o baseline prevê uma classe aleatória. Se o seu modelo de ML não supera o chute aleatório, algo está errado.

```python
baseline_preds = rng.choice([0, 1], size=len(y_test))
baseline_acc = np.mean(baseline_preds == y_test)
```

O classificador de centroide deve obter cerca de 90%+ de acurácia neste conjunto de dados limpo. O baseline aleatório obtém cerca de 50%.

### Por que isso importa

O classificador pelo centroide mais próximo é trivialmente simples. Ele não tem hiperparâmetros, nem iteração, nem descida de gradiente. Ainda assim, ele captura o padrão fundamental de ML:

1. **Aprender** uma representação a partir dos dados de treinamento (os centroides)
2. **Prever** em novos dados usando essa representação (menor distância)
3. **Avaliar** contra um baseline (chute aleatório)

Todo algoritmo de ML, da regressão logística aos transformers, segue esse mesmo padrão de três etapas. A representação fica mais complexa, mas o fluxo de trabalho permanece o mesmo.

### Passo 4: O que o classificador de centroide não consegue fazer

O classificador pelo centroide mais próximo assume que cada classe forma um único agrupamento (blob). Ele traça fronteiras de decisão lineares. Ele falha quando:

- Classes têm múltiplos agrupamentos (por exemplo, o dígito "1" pode ser escrito de várias maneiras diferentes)
- A fronteira de decisão é não linear (por exemplo, uma classe envolve a outra)
- Features têm escalas muito diferentes (a distância é dominada pela feature de maior escala)

Essas limitações motivam todos os outros algoritmos que você aprenderá. O K-nearest neighbors lida com múltiplos agrupamentos. Árvores de decisão lidam com fronteiras não lineares. O escalonamento de features resolve o problema de escala. Cada lição se baseia nas limitações da anterior.

## Use na prática

O scikit-learn fornece `NearestCentroid` e geradores de dados sintéticos:

```python
from sklearn.neighbors import NearestCentroid
from sklearn.datasets import make_classification
from sklearn.model_selection import train_test_split

X, y = make_classification(
    n_samples=500, n_features=2, n_redundant=0,
    n_clusters_per_class=1, random_state=42
)
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.3)

clf = NearestCentroid()
clf.fit(X_train, y_train)
print(f"Accuracy: {clf.score(X_test, y_test):.3f}")
```

## Entregue

Esta lição produz `outputs/prompt-ml-problem-framer.md` -- um prompt que transforma problemas vagos de negócio em tarefas concretas de ML. Dê a ele uma descrição de problema ("queremos reduzir o churn" ou "prever a demanda para o próximo trimestre") e ele identifica o tipo de aprendizado, define o alvo da previsão, lista features candidatas, escolhe uma métrica de sucesso, estabelece um baseline e sinaliza armadilhas como vazamento de dados (data leakage) ou desbalanceamento de classes. Use-o no início de qualquer projeto de ML para evitar construir a coisa errada.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Modelo | "A IA" | Uma função matemática com parâmetros aprendíveis que mapeia entradas em saídas |
| Treinamento | "Ensinar a IA" | Executar um algoritmo de otimização para ajustar os parâmetros do modelo de modo que as previsões correspondam às saídas conhecidas |
| Feature | "Uma coluna de entrada" | Uma propriedade mensurável dos dados que o modelo usa para fazer previsões |
| Rótulo (Label) | "A resposta" | A saída conhecida para um exemplo de treinamento, usada para calcular o sinal de erro |
| Hiperparâmetro | "Uma configuração que você ajusta" | Um parâmetro definido antes do treinamento que controla o processo de aprendizado (taxa de aprendizado, número de camadas) |
| Função de perda (Loss function) | "O quão errado o modelo está" | Uma função que mede a diferença entre as saídas previstas e reais, que o treinamento tenta minimizar |
| Overfitting | "Decorou a prova" | O modelo aprendeu ruído específico do treinamento em vez de padrões gerais, então falha em novos dados |
| Underfitting | "Não aprendeu nada" | O modelo é simples demais para capturar os padrões reais nos dados |
| Generalização | "Funciona em dados novos" | A capacidade do modelo de fazer previsões precisas em dados nos quais não foi treinado |
| Validação cruzada | "Testar em pedaços diferentes" | Dividir repetidamente os dados em folds de treino/teste e calcular a média dos resultados, dando uma estimativa de desempenho mais robusta |
| Regularização | "Manter pesos pequenos" | Adicionar um termo de penalidade à função de perda que desencoraja modelos excessivamente complexos |
| Data drift | "O mundo mudou" | A distribuição estatística dos dados recebidos muda ao longo do tempo, degradando o desempenho do modelo |

## Exercícios

1. Pegue qualquer conjunto de dados (por exemplo, Iris, Titanic). Divida-o em 70/15/15 para treino/validação/teste. Explique por que você não deve ajustar hiperparâmetros no conjunto de teste.
2. Liste três problemas do mundo real. Para cada um, identifique se é classificação, regressão ou clusterização, e se é supervisionado ou não supervisionado.
3. Um modelo obtém 99% de acurácia nos dados de treinamento, mas 60% nos dados de teste. Diagnostique o problema e liste três coisas que você tentaria para corrigi-lo.

## Leitura complementar

- [An Introduction to Statistical Learning](https://www.statlearning.com/) - livro gratuito cobrindo todos os métodos clássicos de ML com exemplos práticos
- [Google's Machine Learning Crash Course](https://developers.google.com/machine-learning/crash-course) - introdução visual concisa aos conceitos de ML
- [Scikit-learn User Guide](https://scikit-learn.org/stable/user_guide.html) - a referência prática para implementar ML em Python
