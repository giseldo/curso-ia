# Teoria da Informação

> A teoria da informação mede a surpresa. Funções de perda são construídas sobre ela.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1, Lição 06 (Probabilidade)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Calcular entropia, entropia cruzada e divergência KL do zero e explicar a relação entre elas
- Derivar por que minimizar a perda de entropia cruzada é equivalente a maximizar a log-verossimilhança
- Calcular informação mútua entre atributos e um alvo para ranquear a importância dos atributos
- Explicar perplexidade como o tamanho efetivo do vocabulário a partir do qual um modelo de linguagem escolhe

## O problema

Você chama `CrossEntropyLoss()` em todo modelo de classificação que treina. Você vê "perplexidade" em todo artigo de modelo de linguagem. Você lê sobre divergência KL em VAEs, destilação e RLHF. Esses não são conceitos desconexos. São todos a mesma ideia vestindo chapéus diferentes.

A teoria da informação fornece a linguagem para raciocinar sobre incerteza, compressão e previsão. Claude Shannon a inventou em 1948 para resolver problemas de comunicação. Acontece que treinar uma rede neural é um problema de comunicação: o modelo está tentando transmitir o rótulo correto através de um canal ruidoso de pesos aprendidos.

Esta lição constrói cada fórmula do zero para que você veja de onde elas vêm e por que funcionam.

## O conceito

### Conteúdo de Informação (Surpresa)

Quando algo improvável acontece, isso carrega mais informação. Uma moeda cair cara? Nada surpreendente. Ganhar na loteria? Muito surpreendente.

O conteúdo de informação de um evento com probabilidade $p$ é:

```math
I(x) = -\log(p(x))
```

Usar log na base 2 dá bits. Usar log natural dá nats. Mesma ideia, unidades diferentes.

```
Evento                   Probabilidade   Surpresa (bits)
Cara em moeda honesta    0.5             1.0
Tirar 6 no dado          0.167           2.58
Evento de 1 em 1000      0.001           9.97
Evento certo             1.0             0.0
```

Eventos certos carregam zero informação. Você já sabia que eles aconteceriam.

### Entropia (Surpresa Média)

A entropia é a surpresa esperada através de todos os resultados possíveis de uma distribuição.

```math
H(P) = -\sum_{x} p(x) \log(p(x))
```

Uma moeda honesta tem entropia máxima para uma variável binária: 1 bit. Uma moeda viciada (99% cara) tem entropia baixa: 0.08 bits. Você já sabe o que vai acontecer, então cada lançamento não diz quase nada.

```math
\begin{aligned}
\text{Moeda honesta:} \quad & H = -(0.5 \log_2(0.5) + 0.5 \log_2(0.5)) = 1.0 \text{ bit} \\
\text{Moeda viciada:} \quad & H = -(0.99 \log_2(0.99) + 0.01 \log_2(0.01)) = 0.08 \text{ bits}
\end{aligned}
```

A entropia mede a incerteza irredutível em uma distribuição. Você não consegue comprimir abaixo dela.

### Entropia Cruzada (A Função de Perda que Você Usa Todo Dia)

A entropia cruzada mede a surpresa média quando você usa a distribuição $Q$ para codificar eventos que na verdade vêm da distribuição $P$.

```math
H(P, Q) = -\sum_{x} p(x) \log(q(x))
```

$P$ é a distribuição verdadeira (os rótulos). $Q$ são as previsões do seu modelo. Se $Q$ corresponder a $P$ perfeitamente, a entropia cruzada é igual à entropia. Qualquer incompatibilidade a torna maior.

Na classificação, $P$ é um vetor one-hot (a classe verdadeira tem probabilidade 1, todo o resto 0). Isso simplifica a entropia cruzada para:

```math
H(P, Q) = -\log(q(\text{true\_class}))
```

Essa é a fórmula inteira da perda de entropia cruzada para classificação. Maximize a probabilidade prevista da classe correta.

### Divergência KL (Distância entre Distribuições)

A divergência KL mede quanta surpresa extra você obtém ao usar $Q$ em vez de $P$.

```math
\begin{aligned}
D_{KL}(P \,\|\, Q) &= \sum_{x} p(x) \log(p(x) / q(x)) \\
&= H(P, Q) - H(P)
\end{aligned}
```

Entropia cruzada é entropia mais divergência KL. Como a entropia da distribuição verdadeira é constante durante o treinamento, minimizar a entropia cruzada é o mesmo que minimizar a divergência KL. Você está empurrando a distribuição do seu modelo em direção à distribuição verdadeira.

A divergência KL não é simétrica: $D_{KL}(P \Vert Q) \ne D_{KL}(Q \Vert P)$. Ela não é uma métrica de distância verdadeira.

### Informação Mútua

A informação mútua mede o quanto saber uma variável diz sobre outra.

```math
\begin{aligned}
I(X; Y) &= H(X) - H(X \mid Y) \\
&= H(X) + H(Y) - H(X, Y)
\end{aligned}
```

Se $X$ e $Y$ forem independentes, a informação mútua é zero. Saber uma não diz nada sobre a outra. Se forem perfeitamente correlacionadas, a informação mútua é igual à entropia de qualquer uma das variáveis.

Na seleção de atributos, alta informação mútua entre um atributo e o alvo significa que o atributo é útil. Baixa informação mútua significa que é ruído.

### Entropia Condicional

$H(Y \mid X)$ mede quanta incerteza resta sobre $Y$ depois que você observa $X$.

```math
H(Y \mid X) = H(X,Y) - H(X)
```

Dois extremos:
- Se $X$ determina $Y$ completamente, então $H(Y \mid X) = 0$. Saber $X$ elimina toda a incerteza sobre $Y$. Exemplo: $X$ = temperatura em Celsius, $Y$ = temperatura em Fahrenheit.
- Se $X$ não diz nada sobre $Y$, então $H(Y \mid X) = H(Y)$. Saber $X$ não reduz sua incerteza em nada. Exemplo: $X$ = lançamento de moeda, $Y$ = clima de amanhã.

A entropia condicional é sempre não negativa e nunca excede $H(Y)$:

```math
0 \le H(Y \mid X) \le H(Y)
```

Em machine learning, a entropia condicional aparece em árvores de decisão. Em cada divisão, o algoritmo escolhe o atributo $X$ que minimiza $H(Y \mid X)$ — o atributo que remove mais incerteza sobre o rótulo $Y$.

### Entropia Conjunta

$H(X,Y)$ é a entropia da distribuição conjunta de $X$ e $Y$ juntos.

```math
H(X,Y) = -\sum_{x} \sum_{y} p(x,y) \log(p(x,y))
```

Propriedade fundamental:

```math
H(X,Y) \le H(X) + H(Y)
```

A igualdade vale quando $X$ e $Y$ são independentes. Se eles compartilham informação, a entropia conjunta é menor que a soma das entropias individuais. A entropia "faltante" é exatamente a informação mútua.

```mermaid
graph TD
    subgraph "Diagrama de Venn da Informação"
        direction LR
        HX["H(X)"]
        HY["H(Y)"]
        MI["I(X;Y)<br/>Informação<br/>Mútua"]
        HXgY["H(X|Y)<br/>= H(X) - I(X;Y)"]
        HYgX["H(Y|X)<br/>= H(Y) - I(X;Y)"]
        HXY["H(X,Y) = H(X) + H(Y) - I(X;Y)"]
    end

    HXgY --- MI
    MI --- HYgX
    HX -.- HXgY
    HX -.- MI
    HY -.- MI
    HY -.- HYgX
    HXY -.- HXgY
    HXY -.- MI
    HXY -.- HYgX
```

As relações:
- $H(X,Y) = H(X) + H(Y \mid X) = H(Y) + H(X \mid Y)$
- $I(X;Y) = H(X) - H(X \mid Y) = H(Y) - H(Y \mid X)$
- $H(X,Y) = H(X) + H(Y) - I(X;Y)$

### Informação Mútua (Aprofundamento)

A informação mútua $I(X;Y)$ quantifica o quanto saber uma variável reduz a incerteza sobre a outra.

```math
\begin{aligned}
I(X;Y) &= H(X) - H(X \mid Y) \\
&= H(Y) - H(Y \mid X) \\
&= H(X) + H(Y) - H(X,Y) \\
&= \sum_{x} \sum_{y} p(x,y) \log\left(\frac{p(x,y)}{p(x) \, p(y)}\right)
\end{aligned}
```

Propriedades:
- $I(X;Y) \ge 0$ sempre. Você nunca perde informação ao observar algo.
- $I(X;Y) = 0$ se e somente se $X$ e $Y$ são independentes.
- $I(X;Y) = I(Y;X)$. É simétrica, ao contrário da divergência KL.
- $I(X;X) = H(X)$. Uma variável compartilha toda a sua informação consigo mesma.

**Informação mútua para seleção de atributos.** Em ML, você quer atributos que sejam informativos sobre o alvo. A informação mútua oferece uma maneira fundamentada de ranquear atributos:

1. Para cada atributo $X_i$, calcule $I(X_i; Y)$ onde $Y$ é a variável alvo.
2. Ranqueie os atributos pela pontuação de MI.
3. Mantenha os $k$ melhores atributos.

Isso funciona para qualquer relação entre atributo e alvo — linear, não linear, monotônica ou não. A correlação de Pearson só captura relações lineares. A MI captura qualquer dependência, mas com dados finitos sua estimativa precisa de amostras suficientes e de uma discretização (binning) sensata.

| Método | Detecta | Custo computacional | Lida com categóricos? |
|--------|---------|---------------------|-----------------------|
| Correlação de Pearson | Relações lineares | $O(n)$ | Não |
| Correlação de Spearman | Relações monotônicas | $O(n \log n)$ | Não |
| Informação mútua | Qualquer dependência estatística | $O(n \log n)$ com binning | Sim |

### Label Smoothing e Entropia Cruzada

A classificação padrão usa alvos rígidos (hard targets): [0, 0, 1, 0]. A classe verdadeira recebe probabilidade 1, todo o resto recebe 0. O label smoothing substitui isso por alvos suaves (soft targets):

```math
\text{soft\_target} = (1 - \epsilon) \cdot \text{hard\_target} + \epsilon / \text{num\_classes}
```

Com $\epsilon = 0.1$ e 4 classes:
- Alvo rígido: [0, 0, 1, 0]
- Alvo suave:  [0.025, 0.025, 0.925, 0.025]

Sob a perspectiva da teoria da informação, o label smoothing aumenta a entropia da distribuição alvo. Alvos one-hot rígidos têm entropia 0 — não há incerteza. Alvos suaves têm entropia positiva.

Por que isso ajuda:
- Evita que o modelo leve logits a valores extremos (logits infinitos seriam necessários para corresponder perfeitamente a um alvo one-hot sob entropia cruzada)
- Atua como regularização: o modelo não pode ter 100% de confiança
- Melhora a calibração: as probabilidades previstas refletem melhor a incerteza real
- Reduz a lacuna entre o comportamento de treinamento e de inferência

A perda de entropia cruzada com label smoothing torna-se:

```math
L = (1 - \epsilon) \cdot \text{CE}(\text{hard\_target}, \text{prediction}) + \epsilon \cdot H_{\text{uniform}}(\text{prediction})
```

O segundo termo penaliza previsões que estão longe da uniforme — uma regularização direta sobre a confiança.

### Por que a Entropia Cruzada É A Perda de Classificação

Três perspectivas, mesma conclusão.

**Visão da teoria da informação.** A entropia cruzada mede quantos bits você desperdiça usando a distribuição do seu modelo em vez da distribuição verdadeira. Minimizá-la torna seu modelo o codificador mais eficiente da realidade.

**Visão da máxima verossimilhança.** Para $N$ amostras de treinamento com classes verdadeiras $y_i$:

```math
\begin{aligned}
\text{Verossimilhança} &= \prod_i q(y_i) \\
\text{Log-verossimilhança} &= \sum_i \log(q(y_i)) \\
\text{Log-verossimilhança negativa} &= -\sum_i \log(q(y_i))
\end{aligned}
```

Essa última linha é a perda de entropia cruzada. Minimizar a entropia cruzada = maximizar a verossimilhança dos dados de treinamento sob seu modelo.

**Visão do gradiente.** O gradiente da entropia cruzada em relação aos logits é simplesmente (previsto - verdadeiro). Limpo, estável e rápido de calcular. É por isso que combina perfeitamente com softmax.

### Bits vs. Nats

A única diferença é a base do logaritmo.

```
log base 2   -> bits      (tradição da teoria da informação)
log base e   -> nats      (convenção de machine learning)
log base 10  -> hartleys  (raramente usado)
```

1 nat = $1/\ln(2)$ bits = 1.4427 bits. PyTorch e TensorFlow usam log natural (nats) por padrão.

### Perplexidade

Perplexidade é a exponencial da entropia cruzada. Ela diz o número efetivo de escolhas igualmente prováveis entre as quais o modelo está incerto.

```math
\begin{aligned}
\text{Perplexidade} &= 2^{H(P,Q)} \quad \text{(se usar bits)} \\
\text{Perplexidade} &= e^{H(P,Q)} \quad \text{(se usar nats)}
\end{aligned}
```

Um modelo de linguagem com perplexidade 50 está, em média, tão confuso quanto estaria se tivesse que escolher uniformemente entre 50 próximos tokens possíveis. Menor é melhor.

O GPT-2 alcançou perplexidade ~30 em benchmarks comuns. Modelos modernos estão na casa de um dígito para domínios bem representados.

```figure
entropy-kl
```

## Construa na prática

### Passo 1: Conteúdo de informação e entropia

```python
import math

def information_content(p, base=2):
    if p <= 0 or p > 1:
        return float('inf') if p <= 0 else 0.0
    return -math.log(p) / math.log(base)

def entropy(probs, base=2):
    return sum(
        p * information_content(p, base)
        for p in probs if p > 0
    )

fair_coin = [0.5, 0.5]
biased_coin = [0.99, 0.01]
fair_die = [1/6] * 6

print(f"Fair coin entropy:   {entropy(fair_coin):.4f} bits")
print(f"Biased coin entropy: {entropy(biased_coin):.4f} bits")
print(f"Fair die entropy:    {entropy(fair_die):.4f} bits")
```

### Passo 2: Entropia cruzada e divergência KL

```python
def cross_entropy(p, q, base=2):
    total = 0.0
    for pi, qi in zip(p, q):
        if pi > 0:
            if qi <= 0:
                return float('inf')
            total += pi * (-math.log(qi) / math.log(base))
    return total

def kl_divergence(p, q, base=2):
    return cross_entropy(p, q, base) - entropy(p, base)

true_dist = [0.7, 0.2, 0.1]
good_model = [0.6, 0.25, 0.15]
bad_model = [0.1, 0.1, 0.8]

print(f"Entropy of true dist:     {entropy(true_dist):.4f} bits")
print(f"CE (good model):          {cross_entropy(true_dist, good_model):.4f} bits")
print(f"CE (bad model):           {cross_entropy(true_dist, bad_model):.4f} bits")
print(f"KL divergence (good):     {kl_divergence(true_dist, good_model):.4f} bits")
print(f"KL divergence (bad):      {kl_divergence(true_dist, bad_model):.4f} bits")
```

### Passo 3: Entropia cruzada como perda de classificação

```python
def softmax(logits):
    max_logit = max(logits)
    exps = [math.exp(z - max_logit) for z in logits]
    total = sum(exps)
    return [e / total for e in exps]

def cross_entropy_loss(true_class, logits):
    probs = softmax(logits)
    return -math.log(probs[true_class])

logits = [2.0, 1.0, 0.1]
true_class = 0

probs = softmax(logits)
loss = cross_entropy_loss(true_class, logits)

print(f"Logits:      {logits}")
print(f"Softmax:     {[f'{p:.4f}' for p in probs]}")
print(f"True class:  {true_class}")
print(f"Loss:        {loss:.4f} nats")
print(f"Perplexity:  {math.exp(loss):.2f}")
```

### Passo 4: Entropia cruzada é igual à log-verossimilhança negativa

```python
import random

random.seed(42)

n_samples = 1000
n_classes = 3
true_labels = [random.randint(0, n_classes - 1) for _ in range(n_samples)]
model_logits = [[random.gauss(0, 1) for _ in range(n_classes)] for _ in range(n_samples)]

ce_loss = sum(
    cross_entropy_loss(label, logits)
    for label, logits in zip(true_labels, model_logits)
) / n_samples

nll = -sum(
    math.log(softmax(logits)[label])
    for label, logits in zip(true_labels, model_logits)
) / n_samples

print(f"Cross-entropy loss:      {ce_loss:.6f}")
print(f"Negative log-likelihood: {nll:.6f}")
print(f"Difference:              {abs(ce_loss - nll):.2e}")
```

### Passo 5: Informação mútua

```python
def mutual_information(joint_probs, base=2):
    rows = len(joint_probs)
    cols = len(joint_probs[0])

    margin_x = [sum(joint_probs[i][j] for j in range(cols)) for i in range(rows)]
    margin_y = [sum(joint_probs[i][j] for i in range(rows)) for j in range(cols)]

    mi = 0.0
    for i in range(rows):
        for j in range(cols):
            pxy = joint_probs[i][j]
            if pxy > 0:
                mi += pxy * math.log(pxy / (margin_x[i] * margin_y[j])) / math.log(base)
    return mi

independent = [[0.25, 0.25], [0.25, 0.25]]
dependent = [[0.45, 0.05], [0.05, 0.45]]

print(f"MI (independent): {mutual_information(independent):.4f} bits")
print(f"MI (dependent):   {mutual_information(dependent):.4f} bits")
```

## Use na prática

Os mesmos conceitos usando NumPy, da forma como você vai usá-los na prática:

```python
import numpy as np

def np_entropy(p):
    p = np.asarray(p, dtype=float)
    mask = p > 0
    result = np.zeros_like(p)
    result[mask] = p[mask] * np.log(p[mask])
    return -result.sum()

def np_cross_entropy(p, q):
    p, q = np.asarray(p, dtype=float), np.asarray(q, dtype=float)
    mask = p > 0
    return -(p[mask] * np.log(q[mask])).sum()

def np_kl_divergence(p, q):
    return np_cross_entropy(p, q) - np_entropy(p)

true = np.array([0.7, 0.2, 0.1])
pred = np.array([0.6, 0.25, 0.15])
print(f"Entropy:    {np_entropy(true):.4f} nats")
print(f"Cross-ent:  {np_cross_entropy(true, pred):.4f} nats")
print(f"KL div:     {np_kl_divergence(true, pred):.4f} nats")
```

Você construiu do zero o que `torch.nn.CrossEntropyLoss()` faz internamente. Agora você sabe por que a perda cai durante o treinamento: a distribuição prevista pelo seu modelo está se aproximando da distribuição verdadeira, medida em nats de informação desperdiçada.

## Exercícios

1. Calcule a entropia do alfabeto inglês assumindo distribuição uniforme (26 letras). Depois estime-a usando frequências reais de letras. Qual é maior e por quê?

2. Um modelo gera logits [5.0, 2.0, 0.5] para uma amostra com classe verdadeira 1. Calcule a perda de entropia cruzada à mão e depois verifique com sua função `cross_entropy_loss`. Quais logits dariam perda zero?

3. Mostre que a divergência KL não é simétrica. Escolha duas distribuições $P$ e $Q$ e calcule $D_{KL}(P \Vert Q)$ e $D_{KL}(Q \Vert P)$. Explique por que elas diferem.

4. Construa uma função que calcula a perplexidade para uma sequência de previsões de tokens. Dada uma lista de pares (true_token_index, predicted_logits), retorne a perplexidade da sequência.

### Dicas

**Exercício 1.** Chame `entropy` com 26 probabilidades iguais; o resultado deve ser $\log_2 26 \approx 4.70$ bits. Frequências reais de letras não são uniformes, então a entropia com elas deve ser menor.

**Exercício 2.** Calcule `softmax` dos logits, depois $-\ln$ da probabilidade no índice 1, e compare com `cross_entropy_loss(1, logits)`; ambos devem ficar próximos de 3.06. A perda se aproxima de 0 apenas quando o logit da classe 1 é muito maior que os outros dois.

**Exercício 3.** Use duas distribuições pequenas com formatos diferentes, por exemplo $P = [0.9, 0.1]$ e $Q = [0.5, 0.5]$, e chame `kl_divergence` nas duas ordens. Os dois valores devem diferir, porque cada direção pondera a razão logarítmica por uma distribuição diferente.

**Exercício 4.** Para cada par, calcule `cross_entropy_loss(true_token_index, predicted_logits)`, tire a média e passe para `perplexity`. Teste com logits uniformes sobre $V$ tokens: a perplexidade deve ser $V$.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Conteúdo de informação | "Surpresa" | O número de bits (ou nats) necessários para codificar um evento: $-\log(p)$ |
| Entropia | "Aleatoriedade" | A surpresa média através de todos os resultados de uma distribuição. Mede incerteza irredutível. |
| Entropia cruzada | "A função de perda" | Surpresa média ao usar a distribuição do modelo $Q$ para codificar eventos da distribuição verdadeira $P$. |
| Divergência KL | "Distância entre distribuições" | Bits extras desperdiçados ao usar $Q$ em vez de $P$. É igual à entropia cruzada menos a entropia. Não é simétrica. |
| Informação mútua | "O quão relacionadas são X e Y" | Redução na incerteza sobre $X$ ao saber $Y$. Zero significa independentes. |
| Softmax | "Transformar logits em probabilidades" | Exponenciar e normalizar. Mapeia qualquer vetor real para uma distribuição de probabilidade válida. |
| Perplexidade | "O quão confuso o modelo está" | Exponencial da entropia cruzada. O tamanho efetivo do vocabulário a partir do qual o modelo está escolhendo em cada passo. |
| Bits | "Unidade de Shannon" | Informação medida com log na base 2. Um bit resolve um lançamento de moeda honesta. |
| Nats | "Unidade de ML" | Informação medida com log natural. Usado pelo PyTorch e TensorFlow por padrão. |
| Log-verossimilhança negativa | "Perda NLL" | Idêntica à perda de entropia cruzada para rótulos one-hot. Minimizá-la maximiza a probabilidade de previsões corretas. |

## Leitura complementar

- [Shannon 1948: A Mathematical Theory of Communication](https://people.math.harvard.edu/~ctm/home/text/others/shannon/entropy/entropy.pdf) - o artigo original, ainda legível
- [Visual Information Theory (Chris Olah)](https://colah.github.io/posts/2015-09-Visual-Information/) - melhor explicação visual de entropia e divergência KL
- [Documentação do CrossEntropyLoss no PyTorch](https://pytorch.org/docs/stable/generated/torch.nn.CrossEntropyLoss.html) - como o framework implementa o que você acabou de construir
