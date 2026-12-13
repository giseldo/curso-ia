# Teorema de Bayes

> Probabilidade é sobre o que você espera. O teorema de Bayes é sobre o que você aprende.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1, Lição 06 (Fundamentos de Probabilidade)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Aplicar o teorema de Bayes para calcular probabilidades a posteriori a partir de priors, verossimilhanças e evidências
- Construir um classificador de texto Naive Bayes do zero com suavização de Laplace e computação em espaço logarítmico
- Comparar estimação MLE e MAP e explicar como MAP corresponde à regularização L2
- Implementar atualização bayesiana sequencial usando priors conjugados Beta-Binomial para testes A/B

## O problema

Um exame médico tem 99% de precisão. Você testa positivo. Quais são as chances de você realmente ter a doença?

A maioria das pessoas diz 99%. A resposta real depende de quão rara é a doença. Se 1 em 10.000 pessoas a têm, um resultado positivo dá apenas cerca de 1% de chance de estar doente. Os outros 99% dos resultados positivos são falsos alarmes de pessoas saudáveis.

Isso não é uma pegadinha. É o teorema de Bayes. Todo filtro de spam, todo diagnóstico médico, todo modelo de machine learning que quantifica incerteza usa exatamente esse raciocínio. Você começa com uma crença. Você vê evidências. Você atualiza.

Se você construir sistemas de ML sem entender isso, vai interpretar mal as saídas dos modelos, definir limiares ruins e entregar previsões excessivamente confiantes.

## O conceito

### Da probabilidade conjunta a Bayes

Você já sabe da Lição 06 que a probabilidade condicional é:

```math
P(A \mid B) = \frac{P(A \text{ and } B)}{P(B)}
```

E simetricamente:

```math
P(B \mid A) = \frac{P(A \text{ and } B)}{P(A)}
```

Ambas as expressões compartilham o mesmo numerador: $P(A \text{ and } B)$. Iguale-as e reorganize:

```math
\begin{aligned}
P(A \text{ and } B) &= P(A \mid B) \cdot P(B) = P(B \mid A) \cdot P(A) \\[4pt]
&\text{Portanto:} \\[4pt]
P(A \mid B) &= \frac{P(B \mid A) \cdot P(A)}{P(B)}
\end{aligned}
```

Esse é o teorema de Bayes. Quatro quantidades, uma equação.

### As quatro partes

| Parte | Nome | O que significa |
|-------|------|-----------------|
| $P(A \mid B)$ | Posteriori | Sua crença atualizada sobre $A$ após ver a evidência $B$ |
| $P(B \mid A)$ | Verossimilhança (Likelihood) | O quão provável é a evidência $B$ se $A$ for verdadeiro |
| $P(A)$ | Priori (Prior) | Sua crença sobre $A$ antes de ver qualquer evidência |
| $P(B)$ | Evidência | Probabilidade total de observar $B$ sob todas as possibilidades |

O termo de evidência $P(B)$ atua como um normalizador. Você pode expandi-lo usando a lei da probabilidade total:

```math
P(B) = P(B \mid A) \cdot P(A) + P(B \mid \text{not } A) \cdot P(\text{not } A)
```

### Exemplo do exame médico

Uma doença afeta 1 em 10.000 pessoas. O exame tem 99% de precisão (detecta 99% das pessoas doentes, dá falsos positivos em 1% das vezes).

```math
\begin{aligned}
P(\text{sick}) &= 0.0001 \quad \text{(priori: a doença é rara)} \\
P(\text{positive} \mid \text{sick}) &= 0.99 \quad \text{(verossimilhança: o exame detecta)} \\
P(\text{positive} \mid \text{healthy}) &= 0.01 \quad \text{(taxa de falso positivo)} \\[6pt]
P(\text{positive}) &= P(\text{positive} \mid \text{sick}) \cdot P(\text{sick}) + P(\text{positive} \mid \text{healthy}) \cdot P(\text{healthy}) \\
&= 0.99 \cdot 0.0001 + 0.01 \cdot 0.9999 \\
&= 0.000099 + 0.009999 \\
&= 0.010098 \\[6pt]
P(\text{sick} \mid \text{positive}) &= P(\text{positive} \mid \text{sick}) \cdot P(\text{sick}) / P(\text{positive}) \\
&= 0.99 \cdot 0.0001 / 0.010098 \\
&= 0.0098 \\
&= 0.98\%
\end{aligned}
```

Menos de 1%. A priori domina. Quando uma condição é rara, mesmo exames precisos produzem em sua maioria falsos positivos. É por isso que médicos pedem exames de confirmação.

### Exemplo de filtro de spam

Você recebe um e-mail contendo a palavra "lottery". É spam?

```math
\begin{aligned}
P(\text{spam}) &= 0.3 \quad \text{(30\% dos e-mails são spam)} \\
P(\text{"lottery"} \mid \text{spam}) &= 0.05 \quad \text{(5\% dos spams contêm "lottery")} \\
P(\text{"lottery"} \mid \text{not spam}) &= 0.001 \quad \text{(0.1\% dos e-mails legítimos contêm "lottery")} \\[6pt]
P(\text{"lottery"}) &= 0.05 \cdot 0.3 + 0.001 \cdot 0.7 \\
&= 0.015 + 0.0007 \\
&= 0.0157 \\[6pt]
P(\text{spam} \mid \text{"lottery"}) &= 0.05 \cdot 0.3 / 0.0157 \\
&= 0.955 \\
&= 95.5\%
\end{aligned}
```

Uma palavra desloca a probabilidade de 30% para 95.5%. Um filtro de spam real aplica Bayes em centenas de palavras simultaneamente.

### Naive Bayes: suposição de independência

O Naive Bayes estende isso para múltiplos atributos assumindo que todos os atributos são condicionalmente independentes dada a classe:

```math
P(\text{class} \mid \text{feature}_1, \text{feature}_2, \ldots, \text{feature}_n) = \frac{P(\text{class}) \cdot P(\text{feature}_1 \mid \text{class}) \cdot P(\text{feature}_2 \mid \text{class}) \cdots P(\text{feature}_n \mid \text{class})}{P(\text{feature}_1, \text{feature}_2, \ldots, \text{feature}_n)}
```

A parte "ingênua" (naive) é a suposição de independência. Em texto, ocorrências de palavras não são independentes ("New" e "York" são correlacionadas). Mas a suposição funciona surpreendentemente bem na prática porque o classificador só precisa ranquear classes, não produzir probabilidades calibradas.

Como o denominador é o mesmo para todas as classes, você pode ignorá-lo e apenas comparar numeradores:

```math
\text{score}(\text{class}) = P(\text{class}) \cdot \prod_i P(\text{feature}_i \mid \text{class})
```

Escolha a classe com a maior pontuação.

### Estimação por Máxima Verossimilhança (MLE)

Como você obtém $P(\text{feature} \mid \text{class})$ a partir dos dados de treinamento? Contando.

```math
P(\text{"free"} \mid \text{spam}) = \frac{\text{número de e-mails spam contendo "free"}}{\text{total de e-mails spam}}
```

Isso é MLE: escolher os valores de parâmetros que tornam os dados observados mais prováveis. Você está maximizando a função de verossimilhança, o que para contagens discretas se reduz à frequência relativa.

Problema: se uma palavra nunca aparecer em spam durante o treinamento, o MLE dá a ela probabilidade zero. Uma única palavra não vista zera o produto inteiro. Resolva isso com suavização de Laplace:

```math
P(\text{word} \mid \text{class}) = \frac{\text{count}(\text{word}, \text{class}) + 1}{\text{total\_words\_in\_class} + \text{vocabulary\_size}}
```

Somar 1 a cada contagem garante que nenhuma probabilidade seja zero.

Uma palavra que nunca apareceu em nenhuma mensagem de treinamento não está no vocabulário. `predict` a ignora, pois ela não fornece evidência para nenhuma das classes.

### Máximo a Posteriori (MAP)

O MLE pergunta: quais parâmetros maximizam $P(\text{data} \mid \text{parameters})$?

O MAP pergunta: quais parâmetros maximizam $P(\text{parameters} \mid \text{data})$?

Pelo teorema de Bayes:

```math
P(\text{parameters} \mid \text{data}) \propto P(\text{data} \mid \text{parameters}) \cdot P(\text{parameters})
```

O MAP adiciona uma priori sobre os próprios parâmetros. Se você acredita que os parâmetros devem ser pequenos, você codifica isso como uma priori que penaliza valores grandes. Isso é idêntico à regularização L2 em ML. A penalidade "ridge" na regressão ridge é literalmente uma priori gaussiana sobre os pesos.

| Estimação | Otimiza | Equivalente em ML |
|-----------|---------|-------------------|
| MLE | $P(\text{data} \mid \text{params})$ | Treinamento sem regularização |
| MAP | $P(\text{data} \mid \text{params}) \cdot P(\text{params})$ | Regularização L2 / L1 |

### Bayesiano vs. frequentista: a diferença prática

Frequentistas tratam parâmetros como incógnitas fixas. Eles perguntam: "Se eu repetisse esse experimento muitas vezes, o que aconteceria?"

Bayesianos tratam parâmetros como distribuições. Eles perguntam: "Dado o que observei, o que eu acredito sobre os parâmetros?"

Para construir sistemas de ML, a diferença prática:

| Aspecto | Frequentista | Bayesiano |
|---------|--------------|-----------|
| Saída | Estimativa pontual | Distribuição sobre valores |
| Incerteza | Intervalos de confiança (sobre o procedimento) | Intervalos de credibilidade (sobre o parâmetro) |
| Poucos dados | Pode sofrer overfitting | A priori atua como regularização |
| Computação | Geralmente mais rápido | Frequentemente requer amostragem (MCMC) |

A maior parte do ML em produção é frequentista (SGD, estimativas pontuais). Métodos bayesianos brilham quando você precisa de incerteza calibrada (decisões médicas, sistemas críticos de segurança) ou quando dados são escassos (few-shot learning, cold start).

### Por que o pensamento bayesiano importa para ML

A conexão é mais profunda que uma analogia:

**Prioris são regularização.** Uma priori gaussiana nos pesos é regularização L2. Uma priori de Laplace é L1. Toda vez que você adiciona um termo de regularização, está fazendo uma afirmação bayesiana sobre quais valores de parâmetros espera.

**Posterioris são incerteza.** Uma única probabilidade prevista não diz nada sobre o quão confiante o modelo está nessa estimativa. Métodos bayesianos dão uma distribuição: "Eu acho que $P(\text{spam})$ está entre 0.8 e 0.95."

**Atualizações de Bayes são aprendizado online.** A posteriori de hoje vira a priori de amanhã. Quando seu modelo vê novos dados, ele atualiza suas crenças incrementalmente em vez de retreinar do zero.

**Comparação de modelos é bayesiana.** Critério de informação bayesiano (BIC), verossimilhança marginal e fatores de Bayes usam raciocínio bayesiano para escolher entre modelos sem overfitting.

```figure
bayes-update
```

## Construa na prática

### Passo 1: Função do teorema de Bayes

```python
def bayes(prior, likelihood, false_positive_rate):
    evidence = likelihood * prior + false_positive_rate * (1 - prior)
    posterior = likelihood * prior / evidence
    return posterior

result = bayes(prior=0.0001, likelihood=0.99, false_positive_rate=0.01)
print(f"P(sick|positive) = {result:.4f}")
```

### Passo 2: Classificador Naive Bayes

```python
import math
from collections import defaultdict

class NaiveBayes:
    def __init__(self, smoothing=1.0):
        self.smoothing = smoothing
        self.class_counts = defaultdict(int)
        self.word_counts = defaultdict(lambda: defaultdict(int))
        self.class_word_totals = defaultdict(int)
        self.vocab = set()

    def train(self, documents, labels):
        for doc, label in zip(documents, labels):
            self.class_counts[label] += 1
            words = doc.lower().split()
            for word in words:
                self.word_counts[label][word] += 1
                self.class_word_totals[label] += 1
                self.vocab.add(word)

    def predict(self, document):
        words = [word for word in document.lower().split() if word in self.vocab]
        total_docs = sum(self.class_counts.values())
        vocab_size = len(self.vocab)
        best_class = None
        best_score = float("-inf")
        for cls in self.class_counts:
            score = math.log(self.class_counts[cls] / total_docs)
            for word in words:
                count = self.word_counts[cls].get(word, 0)
                total = self.class_word_totals[cls]
                score += math.log((count + self.smoothing) / (total + self.smoothing * vocab_size))
            if score > best_score:
                best_score = score
                best_class = cls
        return best_class
```

Log-probabilidades previnem underflow. Multiplicar muitas probabilidades pequenas produz números pequenos demais para ponto flutuante. Somar log-probabilidades é numericamente estável e matematicamente equivalente.

### Passo 3: Treinar com dados de spam

```python
train_docs = [
    "win free money now",
    "free lottery ticket winner",
    "claim your prize today free",
    "urgent offer free cash",
    "congratulations you won free",
    "meeting tomorrow at noon",
    "project update attached",
    "can we schedule a call",
    "quarterly report review",
    "lunch on thursday sounds good",
    "team standup notes attached",
    "please review the pull request",
]

train_labels = [
    "spam", "spam", "spam", "spam", "spam",
    "ham", "ham", "ham", "ham", "ham", "ham", "ham",
]

classifier = NaiveBayes()
classifier.train(train_docs, train_labels)

test_messages = [
    "free money waiting for you",
    "meeting rescheduled to friday",
    "you won a free prize",
    "please review the attached report",
]

for msg in test_messages:
    print(f"  '{msg}' -> {classifier.predict(msg)}")
```

### Passo 4: Inspecionar as probabilidades aprendidas

```python
def show_top_words(classifier, cls, n=5):
    vocab_size = len(classifier.vocab)
    total = classifier.class_word_totals[cls]
    probs = {}
    for word in classifier.vocab:
        count = classifier.word_counts[cls].get(word, 0)
        probs[word] = (count + classifier.smoothing) / (total + classifier.smoothing * vocab_size)
    sorted_words = sorted(probs.items(), key=lambda x: x[1], reverse=True)
    for word, prob in sorted_words[:n]:
        print(f"    {word}: {prob:.4f}")

print("\nTop spam words:")
show_top_words(classifier, "spam")
print("\nTop ham words:")
show_top_words(classifier, "ham")
```

## Use na prática

O Scikit-learn fornece implementações de Naive Bayes prontas para produção:

```python
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.naive_bayes import MultinomialNB
from sklearn.metrics import classification_report

vectorizer = CountVectorizer()
X_train = vectorizer.fit_transform(train_docs)
clf = MultinomialNB()
clf.fit(X_train, train_labels)

X_test = vectorizer.transform(test_messages)
predictions = clf.predict(X_test)
for msg, pred in zip(test_messages, predictions):
    print(f"  '{msg}' -> {pred}")
```

Mesmo algoritmo. O `CountVectorizer` cuida da tokenização e construção do vocabulário. O `MultinomialNB` cuida da suavização e log-probabilidades internamente. Sua versão do zero faz a mesma coisa em 40 linhas.

## Entregue

A classe NaiveBayes construída aqui demonstra todo o pipeline: tokenização, estimação de probabilidade com suavização de Laplace e previsão em espaço logarítmico. O código em `code/bayes.py` executa de ponta a ponta sem dependências além da biblioteca padrão do Python. A versão em TypeScript em `code/bayes.ts` usa apenas a biblioteca padrão do Node.

### Prioris Conjugadas

Quando a priori e a posteriori pertencem à mesma família de distribuições, a priori é chamada de "conjugada". Isso torna a atualização bayesiana algebricamente limpa — você obtém uma posteriori em forma fechada sem integração numérica.

| Verossimilhança | Priori Conjugada | Posteriori | Exemplo |
|-----------------|------------------|------------|---------|
| Bernoulli | $\text{Beta}(a, b)$ | $\text{Beta}(a + \text{successes}, b + \text{failures})$ | Estimação de viés de moeda |
| Normal (variância conhecida) | $\text{Normal}(\mu_0, \sigma_0)$ | Normal(média ponderada, variância menor) | Calibração de sensor |
| Poisson | $\text{Gamma}(a, b)$ | $\text{Gamma}(a + \text{sum of counts}, b + n)$ | Modelagem de taxas de chegada |
| Multinomial | $\text{Dirichlet}(\alpha)$ | $\text{Dirichlet}(\alpha + \text{counts})$ | Modelagem de tópicos, modelos de linguagem |

Por que isso importa: sem prioris conjugadas, você precisa de amostragem Monte Carlo ou inferência variacional para aproximar a posteriori. Com prioris conjugadas, você apenas atualiza dois números.

A distribuição Beta é a priori conjugada mais comum na prática. $\text{Beta}(a, b)$ representa sua crença sobre um parâmetro de probabilidade. A média é $a/(a+b)$. Quanto maior $a+b$, mais concentrada (confiante) é a distribuição.

Casos especiais da priori Beta:
- $\text{Beta}(1, 1)$ = uniforme. Você não tem opinião sobre o parâmetro.
- $\text{Beta}(10, 10)$ = com pico em 0.5. Você acredita fortemente que o parâmetro está perto de 0.5.
- $\text{Beta}(1, 10)$ = enviesada para 0. Você acredita que o parâmetro é pequeno.

A regra de atualização é extremamente simples:

```math
\begin{aligned}
\text{Priori:} \quad & \text{Beta}(a, b) \\
\text{Dados:} \quad & s \text{ sucessos}, f \text{ falhas} \\
\text{Posteriori:} \quad & \text{Beta}(a + s, b + f)
\end{aligned}
```

Sem integrais. Sem amostragem. Apenas adição.

### Atualização Bayesiana Sequencial

A inferência bayesiana é naturalmente sequencial. A posteriori de hoje vira a priori de amanhã. É assim que sistemas reais aprendem incrementalmente sem reprocessar todos os dados históricos.

Exemplo concreto: estimar se uma moeda é honesta.

**Dia 1: Sem dados ainda.**
Comece com $\text{Beta}(1, 1)$ — uma priori uniforme. Você não tem opinião.
- Média da priori: 0.5
- A priori é plana ao longo de [0, 1]

**Dia 2: Observe 7 caras, 3 coroas.**
$\text{Posterior} = \text{Beta}(1 + 7, 1 + 3) = \text{Beta}(8, 4)$
- Média da posteriori: $8/12 = 0.667$
- Evidências sugerem que a moeda é enviesada para cara

**Dia 3: Observe mais 5 caras, 5 coroas.**
Use a posteriori de ontem como a priori de hoje.
$\text{Posterior} = \text{Beta}(8 + 5, 4 + 5) = \text{Beta}(13, 9)$
- Média da posteriori: $13/22 = 0.591$
- Os novos dados equilibrados puxaram a estimativa de volta para 0.5

```mermaid
graph LR
    A["Priori<br/>Beta(1,1)<br/>média = 0.50"] -->|"7H, 3T"| B["Posteriori 1<br/>Beta(8,4)<br/>média = 0.67"]
    B -->|"vira priori"| C["Priori 2<br/>Beta(8,4)"]
    C -->|"5H, 5T"| D["Posteriori 2<br/>Beta(13,9)<br/>média = 0.59"]
```

A ordem das observações não importa. $\text{Beta}(1,1)$ atualizado com todas as 12 caras e 8 coroas de uma vez dá $\text{Beta}(13, 9)$ — o mesmo resultado. Atualização sequencial e atualização em lote (batch) são matematicamente equivalentes. Mas a atualização sequencial permite tomar decisões a cada passo sem armazenar dados brutos.

Essa é a base do aprendizado online em sistemas de ML em produção. Thompson sampling para bandits, sistemas de recomendação incrementais e detectores de anomalias em streaming usam todos esse padrão.

### Conexão com Testes A/B

Testes A/B são inferência bayesiana disfarçada.

Cenário: você está testando duas cores de botão. Variante A (azul) e Variante B (verde). Você quer saber qual recebe mais cliques.

O teste A/B bayesiano:

1. **Priori.** Comece com $\text{Beta}(1, 1)$ para ambas as variantes. Nenhuma preferência prévia.
2. **Dados.** Variante A: 50 cliques em 1000 visualizações. Variante B: 65 cliques em 1000 visualizações.
3. **Posterioris.**
   - A: $\text{Beta}(1 + 50, 1 + 950) = \text{Beta}(51, 951)$. Média = 0.051
   - B: $\text{Beta}(1 + 65, 1 + 935) = \text{Beta}(66, 936)$. Média = 0.066
4. **Decisão.** Calcule $P(B > A)$ — a probabilidade de que a taxa de conversão verdadeira de B seja maior que a de A.

Calcular $P(B > A)$ analiticamente é difícil. Mas Monte Carlo torna isso trivial:

```
1. Sorteie 100,000 amostras de Beta(51, 951)  -> samples_A
2. Sorteie 100,000 amostras de Beta(66, 936)  -> samples_B
3. P(B > A) = fração de amostras onde B > A
```

Se $P(B > A) > 0.95$, você publica a variante B. Se estiver entre 0.05 e 0.95, continua coletando dados. Se $P(B > A) < 0.05$, publica a variante A.

Vantagens sobre o teste A/B frequentista:
- Você obtém uma afirmação probabilística direta: "há 97% de chance de B ser melhor"
- Sem confusão com p-valor. Sem rodeios de "falhamos em rejeitar a hipótese nula".
- Você pode checar os resultados a qualquer momento sem inflar taxas de falsos positivos (sem o problema do "peeking")
- Você pode incorporar conhecimento prévio (ex.: testes anteriores sugerem que taxas de conversão costumam ser 3-8%)

| Aspecto | A/B Frequentista | A/B Bayesiano |
|---------|------------------|---------------|
| Saída | p-valor | $P(B > A)$ |
| Interpretação | "Quão surpreendentes são esses dados se A=B?" | "Qual a probabilidade de B ser melhor que A?" |
| Parada antecipada | Infla falsos positivos | Segura a qualquer momento (dada uma priori bem escolhida e modelo especificado corretamente) |
| Conhecimento prévio | Não utilizado | Codificado como priori Beta |
| Regra de decisão | $p < 0.05$ | $P(B > A) > \text{threshold}$ |

## Exercícios

1. **Múltiplos exames.** Um paciente testa positivo duas vezes em exames independentes (ambos com 99% de precisão, prevalência da doença de 1 em 10.000). Qual é $P(\text{sick})$ após ambos os exames? Use a posteriori do primeiro exame como a priori do segundo.

2. **Impacto da suavização.** Execute o classificador de spam com valores de suavização de 0.01, 0.1, 1.0 e 10.0. Como mudam as probabilidades das principais palavras? O que acontece com smoothing=0 e uma palavra que aparece apenas em ham?

3. **Adicionar atributos.** Estenda a classe NaiveBayes para também usar o comprimento da mensagem (curta/longa) como atributo junto com as contagens de palavras. Estime $P(\text{short} \mid \text{spam})$ e $P(\text{short} \mid \text{ham})$ a partir dos dados de treinamento e incorpore isso à pontuação da previsão.

4. **MAP à mão.** Dados os resultados observados (7 caras em 10 lançamentos de moeda), calcule a estimativa MAP do viés usando uma priori $\text{Beta}(2,2)$. Compare-a com a estimativa MLE ($7/10$).

### Dicas

**Exercício 1.** Chame `bayes` uma vez para obter a posteriori após o exame 1, depois chame novamente com essa posteriori como priori. `sequential_bayes(prior, likelihood, false_positive_rate, 2)` deve dar o mesmo valor, próximo de 0.5.

**Exercício 2.** Crie um `NaiveBayes(smoothing=s)` para cada valor, treine-o nos mesmos dados e imprima `top_words` para cada um. Com suavização 0, uma palavra que nunca aparece em spam recebe probabilidade 0, então seu log não é definido.

**Exercício 3.** Conte quantas mensagens spam e ham são curtas, divida pelo número de mensagens em cada classe e some o log dessa razão à pontuação em `predict`. Verifique que as duas probabilidades para cada classe somam 1.

**Exercício 4.** Com uma priori $\text{Beta}(\alpha, \beta)$, a estimativa MAP é $\frac{h + \alpha - 1}{n + \alpha + \beta - 2}$. Substitua $h = 7$, $n = 10$; o resultado deve ficar entre o MLE (0.7) e a moda da priori (0.5).

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Priori (Prior) | "Meu palpite inicial" | $P(\text{hypothesis})$ antes de observar evidências. Em ML: o termo de regularização. |
| Verossimilhança (Likelihood) | "O quão bem os dados se ajustam" | $P(\text{evidence} \mid \text{hypothesis})$. O quão prováveis são os dados observados sob uma hipótese específica. |
| Posteriori (Posterior) | "Minha crença atualizada" | $P(\text{hypothesis} \mid \text{evidence})$. A priori multiplicada pela verossimilhança e depois normalizada. |
| Evidência | "A constante normalizadora" | $P(\text{data})$ através de todas as hipóteses. Garante que a posteriori some 1. |
| Naive Bayes | "Aquele classificador simples de texto" | Um classificador que assume que atributos são independentes dada a classe. Funciona bem apesar da suposição falsa. |
| Suavização de Laplace | "Suavização add-one" | Somar uma pequena contagem a cada atributo para evitar probabilidades zero vindas de dados não vistos. |
| MLE | "Só usar as frequências" | Escolher parâmetros que maximizam $P(\text{data} \mid \text{parameters})$. Sem priori. Pode sofrer overfitting com poucos dados. |
| MAP | "MLE com uma priori" | Escolher parâmetros que maximizam $P(\text{data} \mid \text{parameters}) \cdot P(\text{parameters})$. Equivalente a MLE regularizado. |
| Log-probabilidade | "Trabalhar em espaço log" | Usar $\log(P)$ em vez de $P$ para evitar underflow de ponto flutuante ao multiplicar muitos números pequenos. |
| Falso positivo | "Um alarme falso" | O exame diz positivo, mas o estado verdadeiro é negativo. Origina a falácia da taxa base. |

## Leitura complementar

- [3Blue1Brown: Bayes' theorem](https://www.youtube.com/watch?v=HZGCoVF3YvM) - explicação visual com o exemplo do exame médico
- [Stanford CS229: Generative Learning Algorithms](https://cs229.stanford.edu/main_notes.pdf) - Naive Bayes e sua conexão com modelos discriminativos
- [Think Bayes](https://greenteapress.com/wp/think-bayes/) - livro gratuito, estatística bayesiana com código Python
- [scikit-learn Naive Bayes](https://scikit-learn.org/stable/modules/naive_bayes.html) - implementações de produção e quando usar cada variante
