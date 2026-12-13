# Naive Bayes

> A suposição "ingênua" (naive) está errada, e funciona mesmo assim. Essa é a beleza dela.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 2, Lições 01-07 (classificação, teorema de Bayes)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Implementar Multinomial Naive Bayes do zero com suavização de Laplace para classificação de texto
- Explicar por que a suposição ingênua de independência é matematicamente incorreta, mas produz classificações de classe corretas na prática
- Comparar as variantes Multinomial, Bernoulli e Gaussian Naive Bayes e selecionar a mais adequada para um determinado tipo de feature
- Avaliar o Naive Bayes em comparação com a regressão logística em dados esparsos de alta dimensionalidade e explicar o tradeoff viés-variância em ação

## O problema

Você precisa classificar textos. E-mails em spam ou não-spam. Avaliações de clientes em positivas ou negativas. Tickets de suporte em categorias. Você tem milhares de features (uma por palavra) e dados de treinamento limitados.

A maioria dos classificadores engasga aqui. A regressão logística precisa de amostras suficientes para estimar milhares de pesos de forma confiável. Árvores de decisão dividem uma palavra por vez e sofrem overfitting severo. KNN em 10.000 dimensões não faz sentido porque cada ponto está igualmente distante de todos os outros pontos.

O Naive Bayes lida com isso. Ele faz uma suposição matematicamente errada (que cada feature é independente de todas as outras features dada a classe) e ainda assim supera modelos "mais inteligentes" na classificação de texto, especialmente com conjuntos de treinamento pequenos. Ele treina em uma única passagem pelos dados. Escala para milhões de features. Produz estimativas de probabilidade (embora frequentemente mal calibradas devido à suposição de independência).

Entender por que uma suposição errada leva a boas previsões ensina algo fundamental sobre aprendizado de máquina: o melhor modelo não é o mais correto teoricamente, é aquele com o melhor tradeoff viés-variância para os seus dados.

## O conceito

### Teorema de Bayes (Revisão Rápida)

O teorema de Bayes inverte probabilidades condicionais:

```math
P(\text{class} \mid \text{features}) = \frac{P(\text{features} \mid \text{class}) \cdot P(\text{class})}{P(\text{features})}
```

Queremos `P(class | features)` -- a probabilidade de um documento pertencer a uma classe dadas as palavras nele. Podemos calcular isso a partir de:
- `P(features | class)` -- a verossimilhança de observar essas palavras em documentos dessa classe
- `P(class)` -- a probabilidade a priori da classe (quão comum é spam em geral?)
- `P(features)` -- a evidência, igual para todas as classes, então podemos ignorá-la ao comparar

A classe com o maior `P(class | features)` vence.

### A Suposição Ingênua de Independência

Calcular `P(features | class)` exatamente exige estimar a probabilidade conjunta de todas as features juntas. Com um vocabulário de 10.000 palavras, você precisaria estimar uma distribuição sobre $2^{10{,}000}$ combinações possíveis. Impossível.

A suposição ingênua: toda feature é condicionalmente independente dada a classe.

```math
P(w_1, w_2, \ldots, w_n \mid \text{class}) = P(w_1 \mid \text{class}) \cdot P(w_2 \mid \text{class}) \cdots P(w_n \mid \text{class})
```

Em vez de uma distribuição conjunta impossível, você estima $n$ distribuições simples por feature. Cada uma precisa apenas de uma contagem.

Essa suposição é obviamente errada. As palavras "machine" e "learning" não são independentes em nenhum documento. Mas o classificador não precisa de estimativas de probabilidade corretas. Ele precisa de rankings corretos -- qual classe tem a maior probabilidade. A suposição de independência introduz erros sistemáticos, mas esses erros afetam todas as classes de maneira semelhante, então o ranking permanece correto.

### Por que Ainda Funciona

Três razões:

1. **Ranking acima de calibração.** A classificação precisa apenas que a classe no topo do ranking esteja correta. Mesmo que $P(\text{spam}) = 0.99999$ quando a probabilidade real é 0.7, o classificador ainda escolhe spam corretamente. Não precisamos de probabilidades exatas. Precisamos do vencedor correto.

2. **Alto viés, baixa variância.** A suposição de independência é um prior forte. Ela restringe fortemente o modelo, o que evita overfitting. Com dados de treinamento limitados, um modelo ligeiramente errado, porém estável, vence um modelo teoricamente correto, mas altamente instável. Esse é o tradeoff viés-variância em ação.

3. **Redundância de features se cancela.** Features correlacionadas fornecem evidência redundante. O classificador conta essa evidência em dobro, mas conta em dobro para a classe correta também. Se "machine" e "learning" sempre aparecem juntas, ambas fornecem evidência para a classe "tech". O NB as conta duas vezes, mas as conta duas vezes para a classe certa.

Uma quarta razão prática: o Naive Bayes é extremamente rápido. O treinamento é uma única passagem pelos dados contando frequências. A previsão é uma multiplicação de matrizes. Você pode treinar em um milhão de documentos em segundos. Essa velocidade significa que você pode iterar mais rápido, testar mais conjuntos de features e executar mais experimentos do que com modelos mais lentos.

### A Matemática Passo a Passo

Vamos acompanhar um exemplo concreto. Suponha que temos duas classes: spam e não-spam. Nosso vocabulário tem três palavras: "free", "money", "meeting".

Dados de treinamento:
- E-mails de spam mencionam "free" 80 vezes, "money" 60 vezes, "meeting" 10 vezes (150 palavras no total)
- E-mails de não-spam mencionam "free" 5 vezes, "money" 10 vezes, "meeting" 100 vezes (115 palavras no total)
- 40% dos e-mails são spam, 60% são não-spam

Com suavização de Laplace ($\alpha=1$):

```math
\begin{aligned}
P(\text{free} \mid \text{spam}) &= (80 + 1) / (150 + 3) = 81/153 = 0.529 \\
P(\text{money} \mid \text{spam}) &= (60 + 1) / (150 + 3) = 61/153 = 0.399 \\
P(\text{meeting} \mid \text{spam}) &= (10 + 1) / (150 + 3) = 11/153 = 0.072 \\[6pt]
P(\text{free} \mid \text{not-spam}) &= (5 + 1) / (115 + 3) = 6/118 = 0.051 \\
P(\text{money} \mid \text{not-spam}) &= (10 + 1) / (115 + 3) = 11/118 = 0.093 \\
P(\text{meeting} \mid \text{not-spam}) &= (100 + 1) / (115 + 3) = 101/118 = 0.856
\end{aligned}
```

Um novo e-mail contém: "free" (2 vezes), "money" (1 vez), "meeting" (0 vezes).

```math
\begin{aligned}
\log P(\text{spam} \mid \text{email}) &= \log(0.4) + 2 \log(0.529) + 1 \log(0.399) + 0 \log(0.072) \\
&= -0.916 + 2(-0.637) + (-0.919) + 0 \\
&= -3.109 \\[6pt]
\log P(\text{not-spam} \mid \text{email}) &= \log(0.6) + 2 \log(0.051) + 1 \log(0.093) + 0 \log(0.856) \\
&= -0.511 + 2(-2.976) + (-2.375) + 0 \\
&= -8.838
\end{aligned}
```

Spam vence por uma grande margem. A palavra "free" aparecendo duas vezes é uma evidência forte para spam. Note que "meeting" não aparecer contribui com zero para ambas as somas logarítmicas ($0 \cdot \log P$) -- no Multinomial NB, palavras ausentes não têm efeito. É o Bernoulli NB que modela explicitamente a ausência de palavras.

### Três Variantes

O Naive Bayes vem em três variantes. Cada uma modela `P(feature | class)` de maneira diferente.

#### Multinomial Naive Bayes

Modela cada feature como uma contagem. Melhor para dados de texto onde as features são frequências de palavras ou valores TF-IDF.

```math
P(\text{word}_i \mid \text{class}) = \frac{\text{count of } \text{word}_i \text{ in class} + \alpha}{\text{total words in class} + \alpha \cdot \text{vocab\_size}}
```

O `alpha` é a suavização de Laplace (explicada abaixo). Esta variante é o padrão de trabalho para classificação de texto.

#### Gaussian Naive Bayes

Modela cada feature como uma distribuição normal. Melhor para features contínuas.

```math
P(x_i \mid \text{class}) = \frac{1}{\sqrt{2 \pi \cdot \text{var}}} \cdot \exp\left(-\frac{(x_i - \text{mean})^2}{2 \cdot \text{var}}\right)
```

Cada classe recebe sua própria média e variância por feature. Isso funciona bem quando as features realmente seguem uma curva em sino dentro de cada classe.

#### Bernoulli Naive Bayes

Modela cada feature como binária (presente ou ausente). Melhor para textos curtos ou vetores de features binárias.

```math
P(\text{word}_i \mid \text{class}) = \frac{\text{docs in class containing } \text{word}_i + \alpha}{\text{total docs in class} + 2 \alpha}
```

Diferente do Multinomial, o Bernoulli penaliza explicitamente a ausência de uma palavra. Se "free" tipicamente aparece em spam, mas está ausente deste e-mail, o Bernoulli conta isso como evidência contra spam.

### Quando Usar Cada Variante

| Variante | Tipo de Feature | Melhor Para | Exemplo |
|----------|----------------|-------------|---------|
| Multinomial | Contagens ou frequências | Classificação de texto, bag-of-words | Spam de e-mail, classificação de tópicos |
| Gaussian | Valores contínuos | Dados tabulares com features próximas da normal | Classificação Iris, dados de sensores |
| Bernoulli | Binária (0/1) | Textos curtos, vetores de features binárias | Spam de SMS, features de presença/ausência |

### Suavização de Laplace

O que acontece quando uma palavra aparece nos dados de teste, mas nunca apareceu nos dados de treinamento para uma determinada classe?

Sem suavização: `P(word | class) = 0/N = 0`. Um único zero multiplicado por todo o produto torna `P(class | features) = 0`, independentemente de todas as outras evidências. Uma única palavra não vista destrói a previsão inteira, não importa quanta outra evidência a apoie.

A suavização de Laplace adiciona uma pequena contagem `alpha` (geralmente 1) a cada contagem de feature:

```math
P(\text{word}_i \mid \text{class}) = \frac{\text{count}(\text{word}_i, \text{class}) + \alpha}{\text{total\_words\_in\_class} + \alpha \cdot \text{vocab\_size}}
```

Com $\alpha=1$, toda palavra recebe pelo menos uma probabilidade mínima. A palavra "descombobular" aparecendo em um e-mail de teste não zera mais a probabilidade de spam. A suavização tem uma interpretação bayesiana: equivale a colocar um prior uniforme de Dirichlet nas distribuições de palavras.

Um alpha maior significa suavização mais forte (distribuições mais uniformes). Um alpha menor significa que o modelo confia mais nos dados. Alpha é um hiperparâmetro que você ajusta.

O efeito do alpha:

| Alpha | Efeito | Quando usar |
|-------|--------|-------------|
| 0.001 | Quase nenhuma suavização, confia nos dados | Conjunto de treinamento muito grande, nenhuma feature inédita esperada |
| 0.1 | Suavização leve | Conjunto de treinamento grande |
| 1.0 | Suavização de Laplace padrão | Ponto de partida padrão |
| 10.0 | Suavização forte, achata distribuições | Conjunto de treinamento muito pequeno, muitas features inéditas esperadas |

### Computação no Espaço Logarítmico

Multiplicar centenas de probabilidades (cada uma menor que 1) causa underflow de ponto flutuante. O produto se torna zero em ponto flutuante, embora o valor verdadeiro seja um número positivo muito pequeno.

A solução: trabalhar no espaço logarítmico. Em vez de multiplicar probabilidades, some seus logaritmos:

```math
\log P(\text{class} \mid x_1, x_2, \ldots, x_n) = \log P(\text{class}) + \sum_i \log P(x_i \mid \text{class})
```

Isso transforma a previsão em um produto escalar:

```text
log_scores = X @ log_feature_probs.T + log_class_priors
prediction = argmax(log_scores)
```

Multiplicação de matrizes. É por isso que a previsão do Naive Bayes é tão rápida -- é a mesma operação de um modelo linear de camada única.

### Naive Bayes vs. Regressão Logística

Ambos são classificadores lineares para texto. A diferença está no que eles modelam.

| Aspecto | Naive Bayes | Regressão Logística |
|---------|-------------|---------------------|
| Tipo | Generativo (modela $P(X \mid Y)$) | Discriminativo (modela $P(Y \mid X)$) |
| Treinamento | Contar frequências | Otimizar função de perda |
| Poucos dados | Melhor (prior forte ajuda) | Pior (não há dados suficientes para estimar pesos) |
| Muitos dados | Pior (suposição errada prejudica) | Melhor (fronteira flexível) |
| Features | Assume independência | Lida com correlações |
| Velocidade | Passagem única, muito rápido | Otimização iterativa |
| Calibração | Probabilidades ruins | Probabilidades melhores |

Regra prática: comece com Naive Bayes. Se você tiver dados suficientes e o NB estagnar, mude para regressão logística.

### Pipeline de Classificação

```mermaid
flowchart LR
    A[Texto Bruto] --> B[Tokenizar]
    B --> C[Construir Vocabulário]
    C --> D[Contar Frequências de Palavras]
    D --> E[Aplicar Suavização]
    E --> F[Calcular Log-Probabilidades]
    F --> G[Prever: argmax P classe dadas palavras]

    style A fill:#f9f,stroke:#333
    style G fill:#9f9,stroke:#333
```

Na prática, trabalhamos no espaço logarítmico para evitar underflow de ponto flutuante. Em vez de multiplicar muitas probabilidades pequenas, somamos seus logaritmos:

```math
\log P(\text{class} \mid \text{features}) = \log P(\text{class}) + \sum_i \log P(\text{feature}_i \mid \text{class})
```

```figure
naive-bayes
```

## Construa na prática

O código em `code/naive_bayes.py` implementa tanto `MultinomialNB` quanto `GaussianNB` do zero.

### MultinomialNB

A implementação do zero:

1. **fit(X, y)**: Para cada classe, conta a frequência de cada feature. Adiciona suavização de Laplace. Calcula log-probabilidades. Armazena os priors das classes (log das frequências das classes).

2. **predict_log_proba(X)**: Para cada amostra, calcula $\log P(\text{class})$ + soma de $\log P(\text{feature}_i \mid \text{class})$ para todas as classes. Isso é uma multiplicação de matrizes: `X @ log_probs.T + log_priors`.

3. **predict(X)**: Retorna a classe com a maior log-probabilidade.

```python
class MultinomialNB:
    def __init__(self, alpha=1.0):
        self.alpha = alpha

    def fit(self, X, y):
        classes = np.unique(y)
        n_classes = len(classes)
        n_features = X.shape[1]

        self.classes_ = classes
        self.class_log_prior_ = np.zeros(n_classes)
        self.feature_log_prob_ = np.zeros((n_classes, n_features))

        for i, c in enumerate(classes):
            X_c = X[y == c]
            self.class_log_prior_[i] = np.log(X_c.shape[0] / X.shape[0])
            counts = X_c.sum(axis=0) + self.alpha
            self.feature_log_prob_[i] = np.log(counts / counts.sum())

        return self
```

O insight principal: após o ajuste, a previsão é apenas uma multiplicação de matrizes mais um viés. É por isso que o Naive Bayes é tão rápido.

### GaussianNB

Para features contínuas, estimamos a média e a variância por classe e por feature:

```python
class GaussianNB:
    def __init__(self):
        pass

    def fit(self, X, y):
        classes = np.unique(y)
        self.classes_ = classes
        self.means_ = np.zeros((len(classes), X.shape[1]))
        self.vars_ = np.zeros((len(classes), X.shape[1]))
        self.priors_ = np.zeros(len(classes))

        for i, c in enumerate(classes):
            X_c = X[y == c]
            self.means_[i] = X_c.mean(axis=0)
            self.vars_[i] = X_c.var(axis=0) + 1e-9
            self.priors_[i] = X_c.shape[0] / X.shape[0]

        return self
```

A previsão usa a PDF gaussiana por feature, multiplicada entre as features (somada no espaço logarítmico).

### Demonstração: Classificação de Texto

O código gera dados sintéticos de bag-of-words simulando duas classes (artigos de tecnologia vs. artigos de esportes). Cada classe tem uma distribuição de frequência de palavras diferente. O `MultinomialNB` os classifica usando contagens de palavras.

Os dados sintéticos funcionam assim: criamos 200 "palavras" (colunas de features). As palavras 0-39 têm alta frequência em artigos de tecnologia e baixa em esportes. As palavras 80-119 têm alta frequência em esportes e baixa em tecnologia. As palavras 40-79 têm frequência média em ambos. Isso cria um cenário realista onde algumas palavras são fortes indicadores de classe e outras são ruído.

### Demonstração: Features Contínuas

O código gera dados semelhantes ao Iris (3 classes, 4 features, agrupamentos gaussianos). O `GaussianNB` classifica usando média e variância por classe. Cada classe tem um centro diferente (vetor de médias) e uma dispersão diferente (variância), imitando dados do mundo real onde as medições diferem sistematicamente entre categorias.

O código também demonstra:
- **Comparação de suavização:** Treinando `MultinomialNB` com diferentes valores de alpha para mostrar o efeito da força de suavização na acurácia.
- **Experimento de tamanho de treinamento:** Como a acurácia do NB melhora à medida que os dados de treinamento crescem de 20 para 1600 amostras. O NB atinge uma acurácia decente mesmo com pouquíssimas amostras -- essa é sua principal vantagem.
- **Matriz de confusão:** Precisão, recall e F1-score por classe para mostrar onde o NB comete erros.

### Velocidade de Previsão

A previsão do Naive Bayes é uma multiplicação de matrizes. Para $n$ amostras com $d$ features e $k$ classes:
- MultinomialNB: uma multiplicação de matrizes $(n \times d) \mathbin{@} (d \times k) = O(n \cdot d \cdot k)$
- GaussianNB: $n \cdot k$ avaliações de PDF gaussiana, cada uma sobre $d$ features = $O(n \cdot d \cdot k)$

Ambos são lineares em todas as dimensões. Compare isso ao KNN (que requer cálculo de distância para todos os pontos de treinamento) ou SVM com kernel RBF (que requer avaliação de kernel contra todos os vetores de suporte). O NB é ordens de grandeza mais rápido em tempo de previsão.

## Use na prática

Com o sklearn, ambas as variantes são comandos de uma linha:

```python
from sklearn.naive_bayes import GaussianNB, MultinomialNB

gnb = GaussianNB()
gnb.fit(X_train, y_train)
print(f"GaussianNB accuracy: {gnb.score(X_test, y_test):.3f}")

mnb = MultinomialNB(alpha=1.0)
mnb.fit(X_train_counts, y_train)
print(f"MultinomialNB accuracy: {mnb.score(X_test_counts, y_test):.3f}")
```

Para classificação de texto com sklearn:

```python
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import Pipeline

text_clf = Pipeline([
    ("vectorizer", CountVectorizer()),
    ("classifier", MultinomialNB(alpha=1.0)),
])

text_clf.fit(train_texts, train_labels)
accuracy = text_clf.score(test_texts, test_labels)
```

O código em `naive_bayes.py` compara as implementações do zero com o sklearn nos mesmos dados para verificar a corretude.

### TF-IDF com Naive Bayes

Contagens brutas de palavras dão a cada palavra o mesmo peso por ocorrência. Mas palavras comuns como "o" e "é" aparecem frequentemente em todas as classes -- elas não carregam informação. O TF-IDF (Term Frequency - Inverse Document Frequency) reduz o peso de palavras comuns e aumenta o peso de palavras raras e discriminativas.

```python
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import Pipeline

text_clf = Pipeline([
    ("tfidf", TfidfVectorizer()),
    ("classifier", MultinomialNB(alpha=0.1)),
])
```

Os valores TF-IDF são não-negativos, portanto funcionam com o `MultinomialNB`. A combinação de TF-IDF + `MultinomialNB` é uma das linhas de base (baselines) mais fortes para classificação de texto. Frequentemente supera modelos mais complexos em conjuntos de dados com menos de 10.000 amostras de treinamento.

### BernoulliNB para Textos Curtos

Para textos curtos (tweets, SMS, mensagens de chat), o `BernoulliNB` pode superar o `MultinomialNB`. Textos curtos têm baixas contagens de palavras, portanto a informação de frequência na qual o `MultinomialNB` confia é ruidosa. O `BernoulliNB` se importa apenas com presença ou ausência, o que é mais confiável em textos curtos.

```python
from sklearn.naive_bayes import BernoulliNB
from sklearn.feature_extraction.text import CountVectorizer

text_clf = Pipeline([
    ("vectorizer", CountVectorizer(binary=True)),
    ("classifier", BernoulliNB(alpha=1.0)),
])
```

A flag `binary=True` no `CountVectorizer` converte todas as contagens para 0/1. Sem ela, o `BernoulliNB` ainda funciona, mas recebe contagens para as quais não foi projetado.

### Calibrando Probabilidades do NB

As probabilidades do NB são mal calibradas. Quando o NB diz $P(\text{spam}) = 0.95$, a probabilidade real pode ser 0.7. Se você precisar de estimativas de probabilidade confiáveis (por exemplo, para definir um limiar ou combinar com outros modelos), use o `CalibratedClassifierCV` do sklearn:

```python
from sklearn.calibration import CalibratedClassifierCV

calibrated_nb = CalibratedClassifierCV(MultinomialNB(), cv=5, method="sigmoid")
calibrated_nb.fit(X_train, y_train)
proba = calibrated_nb.predict_proba(X_test)
```

Isso ajusta uma regressão logística sobre as pontuações brutas do NB usando validação cruzada. As probabilidades resultantes ficam muito mais próximas das frequências reais das classes.

### Armadilhas Comuns

1. **Valores de features negativos.** O `MultinomialNB` exige features não-negativas. Se você tiver valores negativos (como TF-IDF com certas configurações ou features padronizadas), use `GaussianNB` ou desloque as features para serem positivas.

2. **Features com variância zero.** O `GaussianNB` divide pela variância. Se uma feature tiver variância zero para uma classe (todos os valores idênticos), o cálculo de probabilidade quebra. O código adiciona um pequeno termo de suavização (`1e-9`) a todas as variâncias para evitar isso.

3. **Desbalanceamento de classes.** Se 99% dos e-mails são não-spam, o prior $P(\text{not-spam}) = 0.99$ é tão forte que supera a evidência da verossimilhança. Você pode definir os priors das classes manualmente ou usar o parâmetro `class_prior` no sklearn.

4. **Escalonamento de features.** O `MultinomialNB` não precisa de escalonamento (ele trabalha com contagens). O `GaussianNB` também não precisa de escalonamento (ele estima estatísticas por feature). Essa é uma vantagem sobre regressão logística e SVM, que são sensíveis às escalas das features.

## Entregue

Esta lição produz:
- `outputs/skill-naive-bayes-chooser.md` -- uma skill de decisão para escolher a variante correta de NB
- `code/naive_bayes.py` -- `MultinomialNB` e `GaussianNB` do zero, com comparação ao sklearn

### Quando o Naive Bayes Falha

O NB falha quando a suposição de independência causa rankings incorretos (não apenas probabilidades incorretas). Isso acontece quando:

1. **Fortes interações entre features.** Se a classe depender da combinação de duas features, mas não de qualquer uma isoladamente (padrões do tipo XOR), o NB perderá o padrão completamente. Cada feature sozinha não fornece evidência, e o NB não consegue combiná-las de forma não linear.

2. **Features altamente correlacionadas com evidências opostas.** Se a feature A diz "spam" e a feature B diz "não-spam", mas A e B são perfeitamente correlacionadas (sempre concordam na realidade), o NB verá evidências conflitantes onde não há nenhuma.

3. **Conjuntos de treinamento muito grandes.** Com dados suficientes, modelos discriminativos como a regressão logística aprendem a verdadeira fronteira de decisão e superam o NB. A suposição de independência que ajudou com poucos dados agora segura o modelo.

Na prática, esses modos de falha são raros na classificação de texto. Features de texto são numerosas, individualmente fracas e os erros da suposição de independência tendem a se cancelar. Para dados tabulares com poucas features fortemente correlacionadas, considere regressão logística ou modelos baseados em árvores primeiro.

## Exercícios

1. **Experimento de suavização.** Treine o `MultinomialNB` em dados de texto com valores de alpha de 0.01, 0.1, 1.0, 10.0 e 100.0. Plote acurácia vs. alpha. Onde o desempenho atinge o pico? Por que um alpha muito alto prejudica?

2. **Teste de independência de features.** Pegue um conjunto de dados de texto real. Escolha duas palavras que são obviamente correlacionadas ("machine" e "learning"). Calcule $P(\text{word}_1 \mid \text{class}) \cdot P(\text{word}_2 \mid \text{class})$ e compare com $P(\text{word}_1 \text{ AND } \text{word}_2 \mid \text{class})$. Quão errada está a suposição de independência? Isso afeta a acurácia de classificação?

3. **Implementação Bernoulli.** Estenda o código com uma classe `BernoulliNB`. Converta bag-of-words para binário (presente/ausente) e compare a acurácia com o `MultinomialNB` em dados de texto. Quando o Bernoulli vence?

4. **NB vs. Regressão Logística.** Treine ambos em dados de texto. Comece com 100 amostras de treinamento e aumente até 10.000. Plote acurácia vs. tamanho do conjunto de treinamento para ambos. Em que ponto a Regressão Logística ultrapassa o Naive Bayes?

5. **Filtro de spam.** Construa um classificador de spam completo: tokenize o texto bruto do e-mail, construa o vocabulário, crie features bag-of-words, treine o `MultinomialNB`, avalie com precisão e recall (não apenas acurácia -- por quê?).

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Naive Bayes | "Classificador probabilístico simples" | Um classificador que aplica o teorema de Bayes com a suposição de que as features são condicionalmente independentes dada a classe |
| Independência condicional | "Features não se afetam" | $P(A, B \mid C) = P(A \mid C) \cdot P(B \mid C)$ -- saber $B$ não diz nada de novo sobre $A$ uma vez que você conhece $C$ |
| Suavização de Laplace | "Suavização add-one" | Adicionar uma pequena contagem a cada feature para evitar que probabilidades zero dominem a previsão |
| Prior | "O que você acreditava antes de ver dados" | $P(\text{class})$ -- a probabilidade de cada classe antes de observar quaisquer features |
| Verossimilhança (Likelihood) | "Quão bem os dados se ajustam" | $P(\text{features} \mid \text{class})$ -- a probabilidade de observar essas features se a classe for conhecida |
| Posterior | "O que você acredita após ver dados" | $P(\text{class} \mid \text{features})$ -- a probabilidade atualizada da classe após observar as features |
| Modelo generativo | "Modela como os dados são gerados" | Um modelo que aprende $P(X \mid Y)$ e $P(Y)$, depois usa o teorema de Bayes para obter $P(Y \mid X)$ |
| Modelo discriminativo | "Modela a fronteira de decisão" | Um modelo que aprende diretamente $P(Y \mid X)$ sem modelar como $X$ é gerado |
| Log-probabilidade | "Evitar underflow" | Trabalhar com $\log P$ em vez de $P$ para evitar que o produto de muitos números pequenos vire zero em ponto flutuante |

## Leitura complementar

- [Documentação de Naive Bayes do scikit-learn](https://scikit-learn.org/stable/modules/naive_bayes.html) -- todas as três variantes com detalhes matemáticos
- [McCallum and Nigam, A Comparison of Event Models for Naive Bayes Text Classification (1998)](https://www.cs.cmu.edu/~knigam/papers/multinomial-aaaiws98.pdf) -- a comparação clássica de Multinomial vs. Bernoulli para texto
- [Rennie et al., Tackling the Poor Assumptions of Naive Bayes Text Classifiers (2003)](https://people.csail.mit.edu/jrennie/papers/icml03-nb.pdf) -- melhorias no NB para texto
- [Ng and Jordan, On Discriminative vs. Generative Classifiers (2001)](https://ai.stanford.edu/~ang/papers/nips01-discriminativegenerative.pdf) -- prova que o NB converge mais rápido que a regressão logística com menos dados
