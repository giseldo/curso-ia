# Detecção de Anomalias

> O normal é fácil de definir. O anormal é tudo o que não se encaixa.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 2, Lições 01-09
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Implementar métodos de detecção de anomalias por Z-score, IQR e Isolation Forest do zero
- Distinguir entre anomalias pontuais, contextuais e coletivas e selecionar o método de detecção adequado para cada uma
- Explicar por que a detecção de anomalias é formulada como modelagem de dados normais em vez de classificação de anomalias
- Comparar a detecção de anomalias não supervisionada com a classificação supervisionada e avaliar o tradeoff entre cobertura de novas anomalias e precisão

## O problema

Um cartão de crédito é usado em Nova York às 14h e depois em Tóquio às 14h05. Um sensor de fábrica marca 150 graus quando a faixa normal é 80-120. Um servidor envia 50.000 requisições por segundo quando a média diária é 200.

Essas são anomalias. Encontrá-las importa. Fraudes custam bilhões. Falhas de equipamentos custam tempo de inatividade. Intrusões de rede custam dados.

O desafio: você raramente tem exemplos rotulados de anomalias. Fraudes representam 0.1% das transações. Falhas de equipamentos acontecem poucas vezes por ano. Você não pode treinar um classificador padrão porque quase não há nada na classe "anomalia" para aprender. Mesmo que você tenha alguns rótulos, as anomalias que você já viu não são os únicos tipos que você encontrará. O esquema de fraude de amanhã é diferente do de hoje.

A detecção de anomalias inverte o problema. Em vez de aprender o que é anormal, aprenda o que é normal. Qualquer coisa que se desvie do normal é suspeita. Isso funciona sem rótulos, adapta-se a novos tipos de anomalias e escala para conjuntos de dados massivos.

## O conceito

### Tipos de Anomalias

Nem todas as anomalias são iguais:

- **Anomalias pontuais (Point anomalies).** Um único ponto de dados que é incomum independentemente do contexto. Uma leitura de temperatura de 500 graus. Uma transação de $50.000 em uma conta que normalmente gasta $50.
- **Anomalias contextuais (Contextual anomalies).** Um ponto de dados que é incomum dado o seu contexto. Uma temperatura de 90 graus é normal no verão, anômala no inverno. Mesmo valor, contexto diferente.
- **Anomalias coletivas (Collective anomalies).** Uma sequência de pontos de dados que é incomum como grupo, mesmo que cada ponto individual possa ser normal. Cinco falhas de login é normal. Cinquenta seguidas é um ataque de força bruta.

A maioria dos métodos detecta anomalias pontuais. Anomalias contextuais precisam de features de tempo ou localização. Anomalias coletivas precisam de métodos cientes de sequência.

```mermaid
flowchart TD
    A[Tipos de Anomalias] --> B[Anomalia Pontual]
    A --> C[Anomalia Contextual]
    A --> D[Anomalia Coletiva]

    B --> B1["Valor único incomum<br/>Temperatura: 500F"]
    C --> C1["Incomum no contexto<br/>90F em Janeiro"]
    D --> D1["Sequência incomum<br/>50 logins falhos"]

    style B fill:#fdd,stroke:#333
    style C fill:#ffd,stroke:#333
    style D fill:#fdf,stroke:#333
```

### A Formulação Não Supervisionada

Na classificação padrão, você tem rótulos para ambas as classes. Na detecção de anomalias, você normalmente tem uma de três situações:

1. **Totalmente não supervisionada.** Nenhum rótulo. Você ajusta o detector em todos os dados e espera que as anomalias sejam raras o suficiente para não corromper o modelo "normal".
2. **Semissupervisionada.** Você tem um conjunto de dados limpo apenas com dados normais. Você ajusta nesse conjunto limpo e pontua todo o resto. Essa é a configuração mais forte quando possível.
3. **Fracamente supervisionada.** Você tem algumas anomalias rotuladas. Use-as para avaliação, não para treinamento. Treine de forma não supervisionada e depois meça precisão/recall no subconjunto rotulado.

O insight principal: a detecção de anomalias é fundamentalmente diferente da classificação. Você está modelando a distribuição dos dados normais, não a fronteira de decisão entre duas classes.

### Supervisionado vs. Não Supervisionado: O Tradeoff

Se você tiver anomalias rotuladas, deve usá-las para treinamento (classificação supervisionada) ou apenas para avaliação (detecção não supervisionada)?

**Supervisionado (tratar como classificação):**
- Captura os tipos exatos de anomalias que você já viu antes
- Maior precisão em tipos de anomalias conhecidos
- Perde completamente tipos inéditos de anomalias
- Exige retreinamento quando novos tipos de anomalias surgem
- Precisa de exemplos suficientes de anomalias (muitas vezes poucos disponíveis)

**Não supervisionado (modelar o normal, sinalizar desvios):**
- Captura qualquer desvio do normal, incluindo tipos inéditos
- Não requer anomalias rotuladas
- Maior taxa de falsos positivos (nem tudo que é incomum é ruim)
- Mais robusto à mudança de distribuição (distribution shift)

Na prática, os melhores sistemas combinam ambos: detecção não supervisionada para ampla cobertura, modelos supervisionados para tipos conhecidos de alta prioridade e revisão humana para casos ambíguos.

### Método Z-Score

A abordagem mais simples. Calcule a média e o desvio padrão de cada feature. Sinalize qualquer ponto que esteja a mais de $k$ desvios padrão da média.

```text
z_score = (x - mean) / std
anomaly if |z_score| > threshold
```

O limiar padrão é 3.0 (99.7% dos dados normais caem dentro de 3 desvios padrão para uma distribuição gaussiana).

**Pontos fortes:** Simples. Rápido. Interpretável ("este valor está 4.5 desvios padrão acima do normal").

**Pontos fracos:** Assume que os dados são normalmente distribuídos. Sensível a outliers nos dados de treinamento (os outliers deslocam a média e inflam o desvio padrão, tornando-os mais difíceis de detectar). Falha em distribuições multimodais.

**Quando funciona bem:** Monitoramento de feature única onde os dados têm formato aproximado de sino. Tempos de resposta de servidor, tolerâncias de fabricação, leituras de sensores com linhas de base estáveis.

**Quando falha:** Dados multi-cluster (dois escritórios com temperaturas de base diferentes), dados assimétricos (valores de transação onde $1000 é raro mas não anômalo), dados com outliers no conjunto de treinamento.

### Método IQR

Mais robusto que o Z-score. Usa o intervalo interquartil (interquartile range) em vez de média e desvio padrão.

```text
Q1 = 25th percentile
Q3 = 75th percentile
IQR = Q3 - Q1
lower_bound = Q1 - factor * IQR
upper_bound = Q3 + factor * IQR
anomaly if x < lower_bound or x > upper_bound
```

O fator padrão é 1.5.

**Pontos fortes:** Robusto a outliers (percentis não são afetados por valores extremos). Funciona em distribuições assimétricas. Sem suposição de normalidade.

**Pontos fracos:** Apenas univariado (aplica-se a cada feature independentemente). Não consegue detectar anomalias que são incomuns apenas quando as features são consideradas em conjunto (um ponto pode ser normal em cada feature individualmente, mas anômalo no espaço conjunto).

**Nota prática:** O fator 1.5 no IQR corresponde aos bigodes (whiskers) em um box plot. Pontos fora dos bigodes são potenciais outliers. Usar 3.0 em vez de 1.5 torna o detector mais conservador (menos sinalizações, menos falsos positivos). O fator certo depende da sua tolerância a falsos alarmes.

### Isolation Forest

O insight principal: anomalias são poucas e diferentes. Em um particionamento aleatório dos dados, anomalias são mais fáceis de isolar -- elas precisam de menos divisões aleatórias para serem separadas do restante.

```mermaid
flowchart TD
    A[Todos os Pontos de Dados] --> B{Feature Aleatória + Divisão Aleatória}
    B --> C[Partição Esquerda]
    B --> D[Partição Direita]
    C --> E{Feature Aleatória + Divisão Aleatória}
    E --> F[Ponto Normal - profundo na árvore]
    E --> G[Mais divisões necessárias...]
    D --> H["Anomalia - isolada rapidamente (caminho curto)"]

    style H fill:#fdd,stroke:#333
    style F fill:#dfd,stroke:#333
```

**Como funciona:**
1. Construa muitas árvores aleatórias (uma isolation forest)
2. Em cada nó, escolha uma feature aleatória e um valor de divisão aleatório entre o mínimo e o máximo da feature
3. Continue dividindo até que cada ponto esteja isolado (em sua própria folha)
4. Anomalias têm comprimentos médios de caminho mais curtos em todas as árvores

**Por que funciona:** Pontos normais vivem em regiões densas. Muitas divisões aleatórias são necessárias para isolar um deles de seus vizinhos. Anomalias vivem em regiões esparsas. Uma ou duas divisões aleatórias bastam para isolá-las.

A pontuação de anomalia baseia-se no comprimento médio do caminho em todas as árvores, normalizado pelo comprimento esperado do caminho de uma árvore binária de busca aleatória:

```math
\text{score}(x) = 2^{-\text{average\_path\_length}(x) / c(n)}
```

Onde `c(n)` é o comprimento esperado do caminho para $n$ amostras. Pontuação perto de 1 significa anomalia. Pontuação perto de 0.5 significa normal. Pontuação perto de 0 significa muito normal (profundo em clusters densos).

**Pontos fortes:** Sem suposições de distribuição. Funciona em altas dimensões. Escala bem (sublinear no tamanho da amostra porque cada árvore usa uma subamostra). Lida com tipos mistos de features.

**Pontos fracos:** Tem dificuldade com anomalias em regiões densas (efeito de mascaramento). A divisão aleatória é menos eficaz quando muitas features são irrelevantes.

**Hiperparâmetros principais:**
- `n_estimators`: Número de árvores. 100 geralmente é suficiente. Mais árvores dão pontuações mais estáveis, porém computação mais lenta.
- `max_samples`: Número de amostras por árvore. 256 é o padrão no artigo original. Valores menores tornam árvores individuais menos precisas, mas aumentam a diversidade. A subamostragem é o que torna o Isolation Forest rápido -- cada árvore vê uma pequena fração dos dados.
- `contamination`: Fração esperada de anomalias. Usado apenas para definir o limiar. Não afeta as pontuações em si.

### Local Outlier Factor (LOF)

O LOF compara a densidade local ao redor de um ponto com a densidade ao redor de seus vizinhos. Um ponto em uma região esparsa cercada por regiões densas é anômalo.

**Como funciona:**
1. Para cada ponto, encontre seus $k$ vizinhos mais próximos
2. Calcule a densidade de alcançabilidade local (quão densa é a vizinhança)
3. Compare a densidade de cada ponto com as densidades de seus vizinhos
4. Se um ponto tiver densidade muito menor que seus vizinhos, ele é um outlier

**Pontuação LOF:**
- LOF próximo de 1.0 significa densidade semelhante à dos vizinhos (normal)
- LOF maior que 1.0 significa densidade menor que a dos vizinhos (potencialmente anômalo)
- LOF muito maior que 1.0 (por exemplo, 2.0+) significa densidade significativamente menor (provável anomalia)

A parte "local" é crítica. Considere um conjunto de dados com dois clusters: um cluster denso de 1000 pontos e um cluster esparso de 50 pontos. Um ponto na borda do cluster esparso não é globalmente incomum -- ele tem 50 vizinhos. Mas ele é localmente incomum se seus vizinhos imediatos forem mais densos do que ele. O LOF captura essa nuance que métodos globais deixam passar.

**Pontos fortes:** Detecta anomalias locais (pontos que são incomuns em sua vizinhança, mesmo que não sejam globalmente incomuns). Funciona em clusters de diferentes densidades.

**Pontos fracos:** Lento em conjuntos de dados grandes ($O(n^2)$ para implementação ingênua). Sensível à escolha de $k$. Não funciona bem em dimensões muito altas (a maldição da dimensionalidade afeta cálculos de distância).

### Comparação

| Método | Suposições | Velocidade | Lida com Altas Dimensões | Detecta Anomalias Locais |
|--------|------------|------------|--------------------------|--------------------------|
| Z-score | Distribuição normal | Muito rápido | Sim (por feature) | Não |
| IQR | Nenhuma (por feature) | Muito rápido | Sim (por feature) | Não |
| Isolation Forest | Nenhuma | Rápido | Sim | Parcialmente |
| LOF | Distância é significativa | Lento | Mal | Sim |

### Desafios de Avaliação

Avaliar detectores de anomalias é mais difícil do que avaliar classificadores:

- **Desbalanceamento extremo de classes.** Com 0.1% de anomalias, prever "normal" para tudo dá 99.9% de acurácia. A acurácia é inútil.
- **AUROC é enganoso.** Com forte desbalanceamento, o AUROC pode parecer bom mesmo quando o modelo perde a maioria das anomalias em limiares práticos.
- **Métricas melhores:** Precision@k (dos top $k$ itens sinalizados, quantos são anomalias reais), AUPRC (área sob a curva precisão-recall) e recall a uma taxa fixa de falsos positivos.

```mermaid
flowchart LR
    A[Dados Brutos] --> B[Treinar Apenas com Dados Normais]
    B --> C[Pontuar Todos os Dados de Teste]
    C --> D[Ordenar por Pontuação de Anomalia]
    D --> E[Avaliar Top-K Itens Sinalizados]
    E --> F[Precision at K / AUPRC]

    style A fill:#f9f,stroke:#333
    style F fill:#9f9,stroke:#333
```

### Pipeline de Detecção de Anomalias

Na prática, a detecção de anomalias segue este fluxo de trabalho:

1. **Coletar dados de linha de base (baseline).** Idealmente, um período em que você sabe que não há (ou há pouquíssimas) anomalias.
2. **Engenharia de features.** Features brutas mais features derivadas (estatísticas móveis, features de tempo, razões).
3. **Treinar o detector.** Ajustar nos dados de linha de base. O modelo aprende como é o "normal".
4. **Pontuar novos dados.** Cada nova observação recebe uma pontuação de anomalia.
5. **Seleção de limiar.** Escolha o ponto de corte da pontuação. Essa é uma decisão de negócio: limiar mais alto significa menos falsos alarmes, mas mais anomalias perdidas.
6. **Alertar e investigar.** Pontos sinalizados vão para revisão humana ou resposta automatizada.
7. **Coleta de feedback.** Registre se os itens sinalizados eram anomalias verdadeiras ou falsos alarmes. Use esses dados para avaliar o detector e ajustar o limiar ao longo do tempo.

O pipeline nunca está "pronto". Distribuições de dados mudam, novos tipos de anomalias surgem e limiares precisam de ajuste. Trate a detecção de anomalias como um sistema vivo, não um modelo único.

```figure
f3-anomaly-fence
```

## Construa na prática

O código em `code/anomaly_detection.py` implementa Z-score, IQR e Isolation Forest do zero.

### Detector Z-Score

```python
def zscore_detect(X, threshold=3.0):
    mean = X.mean(axis=0)
    std = X.std(axis=0)
    std[std == 0] = 1.0
    z = np.abs((X - mean) / std)
    return z.max(axis=1) > threshold
```

Simples e vetorizado. Sinaliza um ponto se qualquer feature exceder o limiar.

### Detector IQR

```python
def iqr_detect(X, factor=1.5):
    q1 = np.percentile(X, 25, axis=0)
    q3 = np.percentile(X, 75, axis=0)
    iqr = q3 - q1
    iqr[iqr == 0] = 1.0
    lower = q1 - factor * iqr
    upper = q3 + factor * iqr
    outside = (X < lower) | (X > upper)
    return outside.any(axis=1)
```

### Isolation Forest do Zero

A implementação do zero constrói árvores de isolamento que particionam aleatoriamente o espaço de features:

```python
def _c_factor(n):
    if n <= 1:
        return 0.0
    if n == 2:
        return 1.0
    return 2.0 * (np.log(n - 1) + 0.5772156649) - 2.0 * (n - 1.0) / n


class IsolationTree:
    def __init__(self, max_depth):
        self.max_depth = max_depth

    def fit(self, X, depth=0):
        n, p = X.shape
        if depth >= self.max_depth or n <= 1:
            self.is_leaf = True
            self.size = n
            return self
        self.is_leaf = False
        self.feature = np.random.randint(p)
        x_min = X[:, self.feature].min()
        x_max = X[:, self.feature].max()
        if x_min == x_max:
            self.is_leaf = True
            self.size = n
            return self
        self.threshold = np.random.uniform(x_min, x_max)
        left_mask = X[:, self.feature] < self.threshold
        self.left = IsolationTree(self.max_depth).fit(X[left_mask], depth + 1)
        self.right = IsolationTree(self.max_depth).fit(X[~left_mask], depth + 1)
        return self

    def path_length(self, x, depth=0):
        if self.is_leaf:
            return depth + _c_factor(self.size)
        if x[self.feature] < self.threshold:
            return self.left.path_length(x, depth + 1)
        return self.right.path_length(x, depth + 1)
```

O comprimento do caminho para isolar um ponto determina sua pontuação de anomalia. Caminhos mais curtos significam mais anômalo.

A classe `IsolationForest` encapsula múltiplas árvores:

```python
class IsolationForest:
    def __init__(self, n_estimators=100, max_samples=256, seed=42):
        self.n_estimators = n_estimators
        self.max_samples = max_samples
        self.seed = seed
        self.trees = []
        self.n_train = 0

    def fit(self, X):
        self.n_train = X.shape[0]
        rng = np.random.RandomState(self.seed)
        self.trees = []
        sample_size = min(self.max_samples, X.shape[0])
        max_depth = int(np.ceil(np.log2(sample_size)))
        for _ in range(self.n_estimators):
            idx = rng.choice(X.shape[0], size=sample_size, replace=False)
            tree = IsolationTree(max_depth=max_depth)
            tree.fit(X[idx])
            self.trees.append(tree)
        return self

    def anomaly_score(self, X):
        avg_path = np.zeros(X.shape[0])
        for tree in self.trees:
            for i in range(X.shape[0]):
                avg_path[i] += tree.path_length(X[i])
        avg_path /= self.n_estimators
        c = _c_factor(min(self.max_samples, self.n_train))
        return 2.0 ** (-avg_path / c) if c > 0 else np.zeros(X.shape[0])
```

O fator de normalização `c(n)` (`_c_factor` no código) é o comprimento esperado do caminho de uma busca malsucedida em uma árvore binária de busca com $n$ elementos. Ele é igual a `2 * H(n-1) - 2*(n-1)/n` onde `H` é o número harmônico. O código usa a aproximação padrão `H(i) ≈ ln(i) + 0.5772` (constante de Euler), como faz o artigo original do Isolation Forest. Essa normalização garante que as pontuações sejam comparáveis entre conjuntos de dados de diferentes tamanhos.

### Cenários de Demonstração

O código gera múltiplos cenários de teste:

1. **Cluster único com outliers.** Um cluster gaussiano 2D com anomalias injetadas longe do centro. Todos os métodos devem funcionar aqui.
2. **Dados multimodais.** Três clusters de tamanhos e densidades diferentes. Pontos entre clusters são anômalos. O Z-score tem dificuldades porque as faixas por feature são amplas.
3. **Dados de alta dimensionalidade.** 50 features, mas as anomalias diferem em apenas 5 delas. Testa se os métodos conseguem encontrar anomalias em um subconjunto de features.

Cada demonstração compara todos os métodos usando precisão, recall, F1 e Precision@k.

## Use na prática

Com o sklearn (usando implementações de biblioteca, não do zero):

```python
from sklearn.ensemble import IsolationForest
from sklearn.neighbors import LocalOutlierFactor

iso = IsolationForest(n_estimators=100, contamination=0.05, random_state=42)
iso.fit(X_train)
predictions = iso.predict(X_test)

lof = LocalOutlierFactor(n_neighbors=20, contamination=0.05, novelty=True)
lof.fit(X_train)
predictions = lof.predict(X_test)
```

Note que `contamination` define a fração esperada de anomalias. Defini-la corretamente importa -- muito baixa perde anomalias, muito alta cria falsos alarmes.

O código em `anomaly_detection.py` compara as implementações do zero com o sklearn nos mesmos dados.

### Parâmetro Contamination do sklearn

O parâmetro `contamination` no sklearn determina o limiar para converter pontuações contínuas de anomalia em previsões binárias. Ele não altera as pontuações subjacentes.

```python
iso_5 = IsolationForest(contamination=0.05)
iso_10 = IsolationForest(contamination=0.10)
```

Ambos produzem as mesmas pontuações de anomalia. Mas `iso_5` sinaliza os top 5% enquanto `iso_10` sinaliza os top 10%. Se você não souber a taxa real de anomalias (geralmente não sabe), defina `contamination` como `"auto"` e trabalhe diretamente com as pontuações brutas. Defina seu próprio limiar com base no tradeoff de custo entre falsos positivos e falsos negativos.

### One-Class SVM

Outro detector de anomalias não supervisionado que vale a pena conhecer. O One-Class SVM ajusta uma fronteira ao redor dos dados normais em um espaço de features de alta dimensionalidade (usando o truque do kernel).

```python
from sklearn.svm import OneClassSVM

oc_svm = OneClassSVM(kernel="rbf", gamma="auto", nu=0.05)
oc_svm.fit(X_train)
predictions = oc_svm.predict(X_test)
```

O parâmetro `nu` aproxima a fração de anomalias. O One-Class SVM funciona bem em conjuntos de dados pequenos a médios, mas não escala para dados muito grandes (a matriz do kernel cresce quadraticamente).

### Abordagem com Autoencoder (Prévia)

Autoencoders são redes neurais que aprendem a comprimir e reconstruir dados. Treine em dados normais. No momento do teste, anomalias têm alto erro de reconstrução porque a rede aprendeu a reconstruir apenas padrões normais.

Isso é abordado na Fase 3 (Deep Learning), mas o princípio é o mesmo: modele o que é normal, sinalize o que se desvia.

### Detecção de Anomalias em Ensemble

Assim como métodos ensemble melhoram a classificação (Lição 11), combinar múltiplos detectores de anomalias melhora a detecção. A abordagem mais simples:

1. Execute múltiplos detectores (Z-score, IQR, Isolation Forest, LOF)
2. Normalize as pontuações de cada detector para `[0, 1]`
3. Calcule a média das pontuações normalizadas
4. Sinalize pontos acima do limiar na pontuação média

Isso reduz falsos positivos porque métodos diferentes têm modos de falha diferentes. Um ponto sinalizado por todos os quatro métodos é quase certamente anômalo. Um ponto sinalizado por apenas um pode ser uma peculiaridade daquele método.

Ensembles mais sofisticados ponderam cada detector por sua confiabilidade estimada (medida em um conjunto de validação com anomalias conhecidas, se disponível).

### Considerações de Produção

1. **Deriva de limiar (threshold drift).** À medida que a distribuição dos dados muda, um limiar fixo fica desatualizado. Monitore a distribuição das pontuações de anomalia e ajuste periodicamente.
2. **Fadiga de alertas.** Muitos falsos alarmes e os operadores param de prestar atenção. Comece com um limiar alto (menos alertas, mais confiáveis) e reduza conforme a confiança aumenta.
3. **Abordagem ensemble.** Em produção, combine múltiplos detectores. Sinalize um ponto apenas se múltiplos métodos concordarem que ele é anômalo. Isso reduz significativamente os falsos positivos.
4. **Engenharia de features.** Features brutas raramente são suficientes. Adicione estatísticas móveis, razões, tempo desde o último evento e features específicas do domínio. Um bom conjunto de features importa mais do que a escolha do detector.
5. **Loop de feedback.** Quando operadores investigam itens sinalizados e os confirmam ou descartam, alimente isso de volta no sistema. Acumule dados rotulados ao longo do tempo para avaliar e melhorar o detector.

## Entregue

Esta lição produz:
- `outputs/skill-anomaly-detector.md` -- uma skill de decisão para escolher o detector certo
- `code/anomaly_detection.py` -- Z-score, IQR e Isolation Forest do zero, com comparação ao sklearn

### Escolhendo um Limiar

A pontuação de anomalia é contínua. Você precisa de um limiar para tomar decisões binárias. Essa é uma decisão de negócio, não técnica.

Considere dois cenários:
- **Detecção de fraude.** Perder uma fraude é caro (estornos, confiança do cliente). Falsos alarmes custam 5 minutos de um analista humano para investigar. Defina o limiar baixo para capturar mais fraudes, aceitando mais falsos alarmes.
- **Manutenção de equipamentos.** Um falso alarme significa uma parada desnecessária custando $50.000. Uma falha perdida significa um reparo de $500.000. Defina o limiar para equilibrar esses custos.

Em ambos os casos, o limiar ótimo depende da razão de custo entre falsos positivos e falsos negativos. Plote precisão e recall em diferentes limiares, sobreponha a função de custo e escolha o ponto de custo mínimo.

### Escalando para Produção

Para detecção de anomalias em tempo real em produção:

1. **Treinamento em lote, pontuação online.** Treine o modelo periodicamente (diariamente, semanalmente) em dados normais recentes. Pontue cada nova observação conforme ela chega.
2. **O cálculo de features deve corresponder.** Se você treinou com estatísticas móveis de 30 dias, precisa de 30 dias de histórico para calcular features para uma nova observação. Mantenha em buffer o histórico necessário.
3. **Monitoramento da distribuição de pontuações.** Acompanhe a distribuição das pontuações de anomalia ao longo do tempo. Se a pontuação mediana subir, os dados estão mudando ou o modelo está desatualizado.
4. **Explicabilidade.** Quando você sinalizar uma anomalia, diga o porquê. Z-score: "A feature X está 4.2 desvios padrão acima do normal." Isolation Forest: "Este ponto foi isolado em 3.1 divisões em média (pontos normais levam 8.5)."

## Exercícios

1. **Ajuste de limiar.** Execute o detector Z-score com limiares de 1.0 a 5.0 em passos de 0.5. Plote precisão e recall em cada limiar. Onde está o ponto ideal para seus dados?

2. **Anomalias multivariadas.** Crie dados 2D onde cada feature individualmente pareça normal, mas a combinação seja anômala (por exemplo, pontos longe da diagonal principal do cluster). Mostre que o Z-score por feature perde esses pontos, mas o Isolation Forest os captura.

3. **LOF do zero.** Implemente o Local Outlier Factor usando $k$-vizinhos mais próximos. Compare com o `LocalOutlierFactor` do sklearn nos mesmos dados. Use $k=10$ e $k=50$ -- como a escolha de $k$ afeta os resultados?

4. **Detecção de anomalias em streaming.** Modifique o detector Z-score para funcionar em um cenário de streaming: atualize a média e a variância correntes conforme novos pontos chegam (algoritmo online de Welford). Compare com o Z-score em lote nos mesmos dados.

5. **Avaliação no mundo real.** Pegue um conjunto de dados com anomalias conhecidas (fraude de cartão de crédito do Kaggle, por exemplo). Avalie todos os quatro métodos usando `precision@100`, `precision@500` e `AUPRC`. Qual método funciona melhor? Por quê?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Anomalia | "Outlier, ponto incomum" | Um ponto de dados que se desvia significativamente do padrão esperado de dados normais |
| Anomalia pontual | "Um único valor estranho" | Uma observação individual que é incomum independentemente do contexto |
| Anomalia contextual | "Valor normal, contexto errado" | Uma observação que é incomum dado o seu contexto (tempo, localização, etc.), mas pode ser normal em outro contexto |
| Isolation Forest | "Divisões aleatórias para achar outliers" | Um ensemble de árvores aleatórias que isola anomalias com menos divisões do que pontos normais |
| Local Outlier Factor | "Comparar densidade com vizinhos" | Um método que sinaliza pontos cuja densidade local é muito menor que a densidade de seus vizinhos |
| Z-score | "Desvios padrão da média" | $(x - \text{mean}) / \text{std}$, medindo quão longe um ponto está do centro em unidades de desvio padrão |
| IQR | "Intervalo interquartil" | $Q3 - Q1$, medindo a dispersão dos 50% centrais dos dados, usado para detecção robusta de outliers |
| Contamination | "Fração esperada de anomalias" | Um hiperparâmetro que diz ao detector qual proporção dos dados ele deve sinalizar como anômala |
| Precision@k | "Dos top k alertas, quantos são reais" | Precisão calculada apenas nos $k$ pontos mais suspeitos, útil para detecção de anomalias desbalanceada |
| AUPRC | "Área sob a curva precisão-recall" | Uma métrica que resume o desempenho precisão-recall em todos os limiares, melhor que AUROC para dados desbalanceados |

## Leitura complementar

- [Liu et al., Isolation Forest (2008)](https://cs.nju.edu.cn/zhouzh/zhouzh.files/publication/icdm08b.pdf) -- o artigo original do Isolation Forest
- [Breunig et al., LOF: Identifying Density-Based Local Outliers (2000)](https://dl.acm.org/doi/10.1145/342009.335388) -- o artigo original do LOF
- [Documentação de Outlier Detection do scikit-learn](https://scikit-learn.org/stable/modules/outlier_detection.html) -- visão geral de todos os detectores de anomalias do sklearn
- [Chandola et al., Anomaly Detection: A Survey (2009)](https://dl.acm.org/doi/10.1145/1541880.1541882) -- levantamento abrangente de métodos de detecção de anomalias
- [Goldstein and Uchida, A Comparative Evaluation of Unsupervised Anomaly Detection Algorithms (2016)](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0152173) -- comparação empírica de 10 métodos em conjuntos de dados reais
