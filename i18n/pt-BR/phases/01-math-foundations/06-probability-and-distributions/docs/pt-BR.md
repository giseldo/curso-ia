# Probabilidade e Distribuições

> A probabilidade é a linguagem que a IA usa para expressar incerteza.

**Tipo:** Aprender
**Linguagem:** Python
**Pré-requisitos:** Fase 1, Lições 01-04
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Implementar PMFs e PDFs do zero para distribuições de Bernoulli, categórica, Poisson, uniforme e normal
- Calcular valor esperado, variância e usar o Teorema do Limite Central para explicar por que as gaussianas dominam
- Construir funções softmax e log-softmax com o truque de estabilidade numérica (subtrair o logit máximo)
- Calcular a perda de entropia cruzada a partir de logits e conectá-la à log-verossimilhança negativa

## O problema

Um classificador gera `[0.03, 0.91, 0.06]`. Um modelo de linguagem escolhe a próxima palavra entre 50.000 candidatas. Um modelo de difusão gera imagens amostrando de distribuições aprendidas. Tudo isso é probabilidade em ação.

Toda previsão que um modelo faz é uma distribuição de probabilidade. Toda função de perda mede o quão distante a distribuição prevista está da verdadeira. Todo passo de treinamento ajusta parâmetros para fazer uma distribuição se parecer mais com outra. Sem probabilidade, você não consegue ler um único artigo de ML, depurar um único modelo ou entender por que sua perda de treinamento virou NaN.

## O conceito

### Eventos, Espaços Amostrais e Probabilidade

O espaço amostral $S$ é o conjunto de todos os resultados possíveis. Um evento é um subconjunto do espaço amostral. A probabilidade mapeia eventos para números entre 0 e 1.

```
Lançamento de moeda:
  S = {H, T}
  P(H) = 0.5,  P(T) = 0.5

Lançamento de um dado:
  S = {1, 2, 3, 4, 5, 6}
  P(even) = P({2, 4, 6}) = 3/6 = 0.5
```

Três axiomas definem toda a probabilidade:
1. $P(A) \ge 0$ para qualquer evento $A$
2. $P(S) = 1$ (algo sempre acontece)
3. $P(A \text{ or } B) = P(A) + P(B)$ quando $A$ e $B$ não podem ocorrer simultaneamente

Todo o resto (teorema de Bayes, expectativas, distribuições) decorre dessas três regras.

### Probabilidade Condicional e Independência

$P(A \mid B)$ é a probabilidade de $A$ dado que $B$ aconteceu.

```
P(A|B) = P(A and B) / P(B)

Exemplo: baralho de cartas
  P(King | Face card) = P(King and Face card) / P(Face card)
                      = (4/52) / (12/52)
                      = 4/12 = 1/3
```

Dois eventos são independentes quando saber um não diz nada sobre o outro:

```math
\begin{aligned}
\text{Independentes:} \quad & P(A \mid B) = P(A) \\
\text{Equivalente a:} \quad & P(A \text{ and } B) = P(A) \cdot P(B)
\end{aligned}
```

Lançamentos de moeda são independentes. Retirar cartas sem reposição não é.

### Funções Massa de Probabilidade vs. Funções Densidade de Probabilidade

Variáveis aleatórias discretas têm uma função massa de probabilidade (PMF). Cada resultado tem uma probabilidade específica que você pode ler diretamente.

```
PMF: P(X = k)

Dado honesto:
  P(X = 1) = 1/6
  P(X = 2) = 1/6
  ...
  P(X = 6) = 1/6

  Soma de todas as probabilidades = 1
```

Variáveis aleatórias contínuas têm uma função densidade de probabilidade (PDF). A densidade em um único ponto não é uma probabilidade. A probabilidade vem da integração da densidade sobre um intervalo.

```
PDF: f(x)

P(a <= X <= b) = integral de f(x) de a até b

f(x) pode ser maior que 1 (densidade, não probabilidade)
integral de -inf até +inf de f(x) dx = 1
```

Essa distinção importa em ML. Saídas de classificação são PMFs (escolhas discretas). Espaços latentes de VAE usam PDFs (contínuos).

### Distribuições Comuns

**Bernoulli:** uma tentativa, dois resultados. Modela classificação binária.

```math
\begin{aligned}
P(X = 1) &= p \\
P(X = 0) &= 1 - p \\
\text{Média} = p, &\quad \text{Variância} = p(1-p)
\end{aligned}
```

**Categórica:** uma tentativa, $k$ resultados. Modela classificação multiclasse (saída do softmax).

```math
\begin{aligned}
& P(X = i) = p_i, \quad \text{onde } \textstyle\sum_i p_i = 1 \\
& \text{Exemplo: } P(\text{cat}) = 0.7, \quad P(\text{dog}) = 0.2, \quad P(\text{bird}) = 0.1
\end{aligned}
```

**Uniforme:** todos os resultados igualmente prováveis. Usada para inicialização aleatória.

```math
\begin{aligned}
\text{Discreta:} \quad & P(X = k) = 1/n \text{ para } k \in \lbrace 1, \ldots, n \rbrace \\
\text{Contínua:} \quad & f(x) = 1/(b-a) \text{ para } x \in [a, b]
\end{aligned}
```

**Normal (Gaussiana):** a curva em sino. Parametrizada pela média ($\mu$) e variância ($\sigma^2$).

```
f(x) = (1 / sqrt(2*pi*sigma^2)) * exp(-(x - mu)^2 / (2*sigma^2))

Normal padrão: mu = 0, sigma = 1
  68% dos dados dentro de 1 sigma
  95% dentro de 2 sigma
  99.7% dentro de 3 sigma
```

**Poisson:** contagens de eventos raros em um intervalo fixo. Modela taxas de eventos.

```math
\begin{aligned}
P(X = k) &= \frac{\lambda^k e^{-\lambda}}{k!} \\
\text{Média} = \lambda, &\quad \text{Variância} = \lambda
\end{aligned}
```

### Valor Esperado e Variância

O valor esperado é a média ponderada dos resultados.

```math
\begin{aligned}
\text{Discreta:} \quad & \mathbb{E}[X] = \sum_i x_i \, P(X = x_i) \\
\text{Contínua:} \quad & \mathbb{E}[X] = \int x \, f(x) \, dx
\end{aligned}
```

A variância mede a dispersão em torno da média.

```math
\begin{aligned}
\mathrm{Var}(X) &= \mathbb{E}[(X - \mathbb{E}[X])^2] = \mathbb{E}[X^2] - (\mathbb{E}[X])^2 \\
\text{Desvio padrão} &= \sqrt{\mathrm{Var}(X)}
\end{aligned}
```

Em ML, o valor esperado aparece como a função de perda (perda média sobre a distribuição dos dados). A variância informa sobre a estabilidade do modelo. Alta variância nos gradientes significa treinamento ruidoso.

### Distribuições Conjuntas e Marginais

Uma distribuição conjunta $P(X, Y)$ descreve duas variáveis aleatórias juntas.

Exemplo de PMF conjunta ($X$ = clima, $Y$ = guarda-chuva):

| | $Y=0$ (sem guarda-chuva) | $Y=1$ (guarda-chuva) | Marginal $P(X)$ |
|---|---|---|---|
| $X=0$ (sol) | 0.40 | 0.10 | $P(X=0) = 0.50$ |
| $X=1$ (chuva) | 0.05 | 0.45 | $P(X=1) = 0.50$ |
| **Marginal $P(Y)$** | $P(Y=0) = 0.45$ | $P(Y=1) = 0.55$ | 1.00 |

A distribuição marginal soma sobre a outra variável:

```math
P(X = x) = \sum_{y} P(X = x, Y = y)
```

Os totais das linhas e colunas na tabela acima são as marginais.

### Por que a Distribuição Normal aparece em todo lugar

O Teorema do Limite Central: a média de muitas variáveis aleatórias independentes da mesma distribuição, uma vez centralizada e escalada por $\sqrt{n}$, aproxima-se de uma distribuição normal, qualquer que seja o formato da distribuição original, desde que sua variância seja finita. O mesmo vale para a soma centralizada e escalada.

```
Jogue 1 dado:  distribuição uniforme (plana)
Média de 2 dados:  triangular (com pico)
Média de 30 dados: curva em sino quase perfeita

Isso funciona para QUALQUER distribuição inicial com variância finita.
```

É por isso que:
- Erros de medição são aproximadamente normais (muitas pequenas fontes independentes)
- Inicializações de pesos em redes neurais usam distribuições normais
- O ruído de gradiente no SGD é aproximadamente normal (soma de muitos gradientes de amostras)
- A distribuição normal é a distribuição de máxima entropia para uma dada média e variância

### Log-Probabilidades

Probabilidades brutas causam problemas numéricos. Multiplicar muitas probabilidades pequenas rapidamente sofre underflow para zero.

```math
\begin{aligned}
P(\text{sentence}) &= P(\text{word}_1) \cdot P(\text{word}_2) \cdot \ldots \cdot P(\text{word}_n) \\
&= 0.01 \cdot 0.003 \cdot 0.02 \cdot \ldots \\
&\to 0.0 \quad \text{(underflow após } \sim 30 \text{ termos)}
\end{aligned}
```

Log-probabilidades resolvem isso. Multiplicações viram adições.

```math
\begin{aligned}
\log P(\text{sentence}) &= \log P(\text{word}_1) + \log P(\text{word}_2) + \ldots + \log P(\text{word}_n) \\
&= -4.6 + -5.8 + -3.9 + \ldots \\
&\to \text{número finito (sem underflow)}
\end{aligned}
```

Regras:
- $\log(a \cdot b) = \log(a) + \log(b)$
- log-probabilidades são sempre $\le 0$ (já que $0 < P \le 1$)
- Mais negativo = menos provável
- A perda de entropia cruzada é a log-probabilidade negativa da classe correta

### Softmax como Distribuição de Probabilidade

Redes neurais produzem pontuações brutas (logits). O softmax as converte em uma distribuição de probabilidade válida.

```
softmax(z_i) = exp(z_i) / sum(exp(z_j) para todo j)

Propriedades:
  - Todas as saídas estão em (0, 1)
  - Todas as saídas somam 1
  - Preserva a ordenação relativa das entradas
  - exp() amplifica diferenças entre logits
```

O truque do softmax: subtraia o logit máximo antes de exponenciar para evitar overflow.

```
z = [100, 101, 102]
exp(102) = overflow

z_shifted = z - max(z) = [-2, -1, 0]
exp(0) = 1  (seguro)

Mesmo resultado, sem overflow.
```

O log-softmax combina softmax e log para estabilidade numérica. O PyTorch usa isso internamente para a perda de entropia cruzada.

### Amostragem (Sampling)

Amostragem significa sortear valores aleatórios de uma distribuição. Em ML:
- O dropout sorteia aleatoriamente quais neurônios zerar
- O aumento de dados (data augmentation) sorteia transformações aleatórias
- Modelos de linguagem sorteiam o próximo token da distribuição prevista
- Modelos de difusão sorteiam ruído e removem o ruído progressivamente

Amostrar de distribuições arbitrárias requer técnicas como amostragem por transformada inversa, amostragem por rejeição ou o truque de reparametrização (usado em VAEs).

```figure
gaussian-pdf
```

## Construa na prática

### Passo 1: Fundamentos de probabilidade

```python
import math
import random

def factorial(n):
    result = 1
    for i in range(2, n + 1):
        result *= i
    return result

def combinations(n, k):
    return factorial(n) // (factorial(k) * factorial(n - k))

def conditional_probability(p_a_and_b, p_b):
    return p_a_and_b / p_b

p_king_given_face = conditional_probability(4/52, 12/52)
print(f"P(King | Face card) = {p_king_given_face:.4f}")
```

### Passo 2: PMF e PDF do zero

```python
def bernoulli_pmf(k, p):
    return p if k == 1 else (1 - p)

def categorical_pmf(k, probs):
    return probs[k]

def poisson_pmf(k, lam):
    return (lam ** k) * math.exp(-lam) / factorial(k)

def uniform_pdf(x, a, b):
    if a <= x <= b:
        return 1.0 / (b - a)
    return 0.0

def normal_pdf(x, mu, sigma):
    coeff = 1.0 / (sigma * math.sqrt(2 * math.pi))
    exponent = -0.5 * ((x - mu) / sigma) ** 2
    return coeff * math.exp(exponent)
```

### Passo 3: Valor esperado e variância

```python
def expected_value(values, probabilities):
    return sum(v * p for v, p in zip(values, probabilities))

def variance(values, probabilities):
    mu = expected_value(values, probabilities)
    return sum(p * (v - mu) ** 2 for v, p in zip(values, probabilities))

die_values = [1, 2, 3, 4, 5, 6]
die_probs = [1/6] * 6
mu = expected_value(die_values, die_probs)
var = variance(die_values, die_probs)
print(f"Die: E[X] = {mu:.4f}, Var(X) = {var:.4f}, SD = {var**0.5:.4f}")
```

### Passo 4: Amostragem de distribuições

```python
def sample_bernoulli(p, n=1):
    return [1 if random.random() < p else 0 for _ in range(n)]

def sample_categorical(probs, n=1):
    cumulative = []
    total = 0
    for p in probs:
        total += p
        cumulative.append(total)
    samples = []
    for _ in range(n):
        r = random.random()
        for i, c in enumerate(cumulative):
            if r <= c:
                samples.append(i)
                break
    return samples

def sample_normal_box_muller(mu, sigma, n=1):
    samples = []
    for _ in range(n):
        u1 = random.random()
        u2 = random.random()
        z = math.sqrt(-2 * math.log(u1)) * math.cos(2 * math.pi * u2)
        samples.append(mu + sigma * z)
    return samples
```

### Passo 5: Softmax e log-probabilidades

```python
def softmax(logits):
    max_logit = max(logits)
    shifted = [z - max_logit for z in logits]
    exps = [math.exp(z) for z in shifted]
    total = sum(exps)
    return [e / total for e in exps]

def log_softmax(logits):
    max_logit = max(logits)
    shifted = [z - max_logit for z in logits]
    log_sum_exp = max_logit + math.log(sum(math.exp(z) for z in shifted))
    return [z - log_sum_exp for z in logits]

def cross_entropy_loss(logits, target_index):
    log_probs = log_softmax(logits)
    return -log_probs[target_index]
```

### Passo 6: Demonstração do Teorema do Limite Central

```python
def demonstrate_clt(dist_fn, n_samples, n_averages):
    averages = []
    for _ in range(n_averages):
        samples = [dist_fn() for _ in range(n_samples)]
        averages.append(sum(samples) / len(samples))
    return averages
```

### Passo 7: Visualização

```python
import matplotlib.pyplot as plt

xs = [mu + sigma * (i - 500) / 100 for i in range(1001)]
ys = [normal_pdf(x, mu, sigma) for x, mu, sigma in ...]
plt.plot(xs, ys)
```

Implementações completas com todas as visualizações estão em `code/probability.py`.

## Use na prática

Com NumPy e SciPy, tudo acima vira código de uma linha:

```python
import numpy as np
from scipy import stats

normal = stats.norm(loc=0, scale=1)
samples = normal.rvs(size=10000)
print(f"Mean: {np.mean(samples):.4f}, Std: {np.std(samples):.4f}")
print(f"P(X < 1.96) = {normal.cdf(1.96):.4f}")

logits = np.array([2.0, 1.0, 0.1])
from scipy.special import softmax, log_softmax
probs = softmax(logits)
log_probs = log_softmax(logits)
print(f"Softmax: {probs}")
print(f"Log-softmax: {log_probs}")
```

Você construiu tudo isso do zero. Agora você sabe o que as chamadas de biblioteca estão fazendo.

## Exercícios

1. Implemente amostragem por transformada inversa para a distribuição exponencial. Verifique amostrando 10.000 valores e comparando o histograma com a PDF verdadeira.

2. Construa uma tabela de distribuição conjunta para dois dados viciados. Calcule as distribuições marginais e verifique se os dados são independentes.

3. Calcule a perda de entropia cruzada para um classificador de 5 classes que gera logits `[2.0, 0.5, -1.0, 3.0, 0.1]` quando a classe correta é o índice 3. Depois verifique sua resposta com `nn.CrossEntropyLoss` do PyTorch.

4. Escreva uma função que recebe uma lista de log-probabilidades e retorna a sequência mais provável, a log-probabilidade total e a probabilidade bruta equivalente. Teste com uma sentença de 50 palavras onde cada palavra tem probabilidade 0.01.

### Dicas

**Exercício 1.** Sorteie `u` de uma distribuição uniforme e retorne $-\ln(1 - u) / \lambda$. Verifique que a média amostral fica próxima de $1/\lambda$ e que as barras do histograma seguem $\lambda e^{-\lambda x}$.

**Exercício 2.** Preencha uma tabela 6x6 onde cada célula é uma probabilidade e a soma de todas as células é 1, depois chame `joint_to_marginals`. Use `check_independence`: os dados são independentes apenas se cada célula for igual ao produto de suas duas marginais.

**Exercício 3.** Aplique `softmax` aos logits e calcule $-\ln$ da probabilidade no índice 3. O resultado deve ficar próximo de 0.421, que é o valor que `nn.CrossEntropyLoss` fornece para os mesmos logits e alvo.

**Exercício 4.** Some as log-probabilidades; não multiplique probabilidades brutas. Para 50 palavras com probabilidade 0.01, o total deve ser $50 \ln(0.01) \approx -230.26$, e a probabilidade bruta é $10^{-100}$.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Espaço amostral | "Todas as possibilidades" | O conjunto $S$ de todos os resultados possíveis de um experimento |
| PMF | "A função de probabilidade" | Uma função que fornece a probabilidade exata de cada resultado discreto, somando 1 |
| PDF | "A curva de probabilidade" | Uma função densidade para variáveis contínuas. Integre-a sobre um intervalo para obter probabilidade |
| Probabilidade condicional | "Probabilidade dado algo" | $P(A \mid B) = P(A \text{ and } B) / P(B)$. A base do pensamento bayesiano e do teorema de Bayes |
| Independência | "Elas não se afetam" | $P(A \text{ and } B) = P(A) \cdot P(B)$. Saber um evento não diz nada sobre o outro |
| Valor esperado | "A média" | A soma ponderada pela probabilidade de todos os resultados. A função de perda é um valor esperado |
| Variância | "O quão espalhado" | O desvio quadrático esperado em relação à média. Alta variância = estimativas ruidosas e instáveis |
| Distribuição normal | "A curva em sino" | $f(x) = (1/\sqrt{2\pi\sigma^2}) \cdot \exp(-(x-\mu)^2/(2\sigma^2))$. Aparece em todo lugar devido ao TLC |
| Teorema do Limite Central | "Médias ficam normais" | A média centralizada e escalada de muitas amostras independentes converge para uma distribuição normal para qualquer fonte com variância finita |
| Distribuição conjunta | "Duas variáveis juntas" | $P(X, Y)$ descreve a probabilidade de cada combinação de resultados de $X$ e $Y$ |
| Distribuição marginal | "Somar fora a outra variável" | $P(X) = \sum_y P(X, Y)$. Recupera a distribuição de uma variável a partir da conjunta |
| Log-probabilidade | "Log da probabilidade" | $\log P(x)$. Transforma produtos em somas, evitando underflow numérico em sequências longas |
| Softmax | "Transformar pontuações em probabilidades" | $\text{softmax}(z_i) = \exp(z_i) / \sum_j \exp(z_j)$. Mapeia logits reais para uma distribuição de probabilidade válida |
| Entropia cruzada | "A função de perda" | $-\sum p_{\text{true}} \cdot \log(p_{\text{predicted}})$. Mede o quão diferentes duas distribuições são. Menor é melhor |
| Logits | "Saídas brutas do modelo" | Pontuações não normalizadas antes do softmax. Nomeado a partir da função logística |
| Amostragem | "Sortear valores aleatórios" | Gerar valores de acordo com uma distribuição de probabilidade. Como os modelos geram saídas |

## Leitura complementar

- [3Blue1Brown: But what is the Central Limit Theorem?](https://www.youtube.com/watch?v=zeJD6dqJ5lo) - prova visual de por que médias se tornam normais
- [Stanford CS229 Probability Review](https://cs229.stanford.edu/section/cs229-prob.pdf) - referência concisa cobrindo tudo aqui e mais
- [The Log-Sum-Exp Trick](https://gregorygundersen.com/blog/2020/02/09/log-sum-exp/) - por que estabilidade numérica importa e como alcançá-la
