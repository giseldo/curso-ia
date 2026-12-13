# Métodos de Amostragem

> Amostragem é como a IA explora o espaço de possibilidades.

**Tipo:** Construção (Build)
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1, Lições 06-07 (Probabilidade, Teorema de Bayes)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Implementar amostragem por CDF inversa, rejeição e importância do zero usando apenas números aleatórios uniformes
- Construir amostragem por temperatura, top-k e top-p (nucleus) para geração de tokens em modelos de linguagem
- Explicar o truque da reparametrização e por que ele permite backpropagation através da amostragem em VAEs
- Executar MCMC Metropolis-Hastings para amostrar de uma distribuição alvo não normalizada

## O problema

Um modelo de linguagem termina de processar seu prompt e produz um vetor de 50.000 logits. Um para cada token no vocabulário. Agora ele precisa escolher um. Como?

Se ele sempre escolher o token de maior probabilidade, toda resposta será idêntica. Determinística. Entediante. Se escolher uniformemente ao acaso, a saída será algaravia. A resposta mora em algum lugar entre esses extremos, e esse lugar é controlado pela amostragem.

A amostragem não se limita à geração de texto. Aprendizado por reforço estima gradientes de política amostrando trajetórias. VAEs aprendem representações latentes amostrando de distribuições aprendidas e fazendo backpropagation através da aleatoriedade. Modelos de difusão geram imagens amostrando ruído e removendo o ruído iterativamente. Métodos de Monte Carlo estimam integrais que não possuem solução analítica fechada. Algoritmos MCMC exploram distribuições a posteriori de alta dimensão impossíveis de enumerar.

Todo sistema de IA generativa é um sistema de amostragem. A estratégia de amostragem determina a qualidade, a diversidade e a controlabilidade da saída. Esta lição constrói do zero todos os principais métodos de amostragem, começando por números aleatórios uniformes e terminando com as técnicas que alimentam LLMs e modelos generativos modernos.

## O conceito

### Por que a amostragem importa

A amostragem aparece em quatro papéis fundamentais na IA e no aprendizado de máquina:

**Geração.** Modelos de linguagem, modelos de difusão e GANs produzem saídas por meio de amostragem. O algoritmo de amostragem controla diretamente criatividade, coerência e diversidade. Temperatura, top-k e nucleus sampling são os botões que engenheiros ajustam diariamente.

**Treinamento.** A descida de gradiente estocástica amostra mini-batches. O dropout amostra neurônios para desativar. A aumentação de dados amostra transformações aleatórias. A amostragem por importância repondera amostras para reduzir a variância do gradiente em aprendizado por reforço (PPO, TRPO).

**Estimação.** Muitas quantidades em ML não têm solução fechada. A perda esperada sobre uma distribuição de dados, a função de partição de um modelo baseado em energia, a evidência na inferência bayesiana. A estimação de Monte Carlo aproxima tudo isso tirando a média sobre amostras.

**Exploração.** Algoritmos MCMC exploram distribuições a posteriori na inferência bayesiana. Estratégias evolutivas amostram perturbações de parâmetros. A amostragem de Thompson equilibra exploração e aproveitamento (exploration e exploitation) em bandits.

O desafio central: você só consegue amostrar diretamente de distribuições simples (uniforme, normal). Para todo o resto, precisa de um método para converter amostras simples em amostras da sua distribuição alvo.

### Amostragem aleatória uniforme

Todo método de amostragem começa aqui. Um gerador de números aleatórios uniformes produz valores em $[0, 1)$ onde todo subintervalo de igual comprimento tem igual probabilidade.

```
U ~ Uniform(0, 1)

P(a <= U <= b) = b - a    para 0 <= a <= b <= 1

Propriedades:
  E[U] = 0.5
  Var(U) = 1/12
```

Para amostrar uniformemente de um conjunto discreto de $n$ itens, gere $U$ e retorne $\lfloor n U \rfloor$. Para amostrar de um intervalo contínuo $[a, b]$, calcule $a + (b - a) U$.

O insight fundamental: um único número aleatório uniforme contém exatamente a quantidade certa de aleatoriedade para produzir uma amostra de qualquer distribuição. O truque é encontrar a transformação certa.

### Método da CDF inversa (Amostragem por transformação inversa)

A função de distribuição acumulada (CDF) mapeia valores para probabilidades:

```
F(x) = P(X <= x)

Propriedades:
  F é não decrescente
  F(-inf) = 0
  F(+inf) = 1
  F mapeia a reta real para [0, 1]
```

A CDF inversa mapeia probabilidades de volta para valores. Se $U \sim \text{Uniform}(0, 1)$, então $X = F^{-1}(U)$ segue a distribuição alvo.

```
Algoritmo:
  1. Gere u ~ Uniform(0, 1)
  2. Retorne F_inversa(u)

Por que funciona:
  P(X <= x) = P(F_inversa(U) <= x) = P(U <= F(x)) = F(x)
```

**Exemplo da distribuição exponencial:**

```
PDF: f(x) = lambda * exp(-lambda * x),   x >= 0
CDF: F(x) = 1 - exp(-lambda * x)

Resolva F(x) = u para x:
  u = 1 - exp(-lambda * x)
  exp(-lambda * x) = 1 - u
  x = -ln(1 - u) / lambda

Como (1 - U) e U têm a mesma distribuição:
  x = -ln(u) / lambda
```

Isso funciona perfeitamente quando você consegue escrever $F^{-1}$ em forma fechada. Para a distribuição normal, não existe CDF inversa em forma fechada, então usamos outros métodos (Box-Muller ou aproximação numérica).

**Versão discreta:** Para distribuições discretas, construa a CDF como uma soma acumulada, gere $U$ e encontre o primeiro índice em que a soma acumulada ultrapassa $U$. É assim que `sample_categorical` funciona na Lição 06.

### Amostragem por rejeição (Rejection Sampling)

Quando você não consegue inverter a CDF, mas consegue avaliar a PDF alvo a menos de uma constante, a amostragem por rejeição funciona.

```
Distribuição alvo:     p(x)  (pode avaliar, possivelmente não normalizada)
Distribuição proposta: q(x)  (pode amostrar)
Limitante:             M tal que p(x) <= M * q(x) para todo x

Algoritmo:
  1. Amostre x ~ q(x)
  2. Amostre u ~ Uniform(0, 1)
  3. Se u < p(x) / (M * q(x)), aceite x
  4. Caso contrário, rejeite e volte ao passo 1

Taxa de aceitação = Z/M, onde Z é a integral de p(x)
                  (Z = 1, então a taxa é 1/M, quando p é normalizada)
```

Quanto mais justo for o limitante $M$, maior a taxa de aceitação. Em baixas dimensões (1-3), a amostragem por rejeição funciona bem. Em altas dimensões, a taxa de aceitação cai exponencialmente porque a maior parte do volume da proposta é rejeitada. Essa é a maldição da dimensionalidade na amostragem por rejeição.

**Exemplo: amostrando de uma normal truncada.** Use uma proposta uniforme sobre o intervalo truncado. O envelope $M$ é o máximo da PDF normal naquele intervalo.

**Exemplo: amostrando de um semicírculo.** Proponha uniformemente no retângulo delimitador. Aceite se o ponto cair dentro do semicírculo. É assim que Monte Carlo calcula $\pi$: a taxa de aceitação é igual à razão das áreas $\pi/4$.

### Amostragem por importância (Importance Sampling)

Às vezes você não precisa de amostras da distribuição alvo $p(x)$. Você precisa estimar uma esperança sob $p(x)$, e tem amostras de uma distribuição diferente $q(x)$.

```
Objetivo: estimar E_p[f(x)] = integral de f(x) * p(x) dx

Reescreva:
  E_p[f(x)] = integral de f(x) * (p(x)/q(x)) * q(x) dx
            = E_q[f(x) * w(x)]

onde w(x) = p(x) / q(x) são os pesos de importância.

Estimador:
  E_p[f(x)] ~ (1/N) * sum(f(x_i) * w(x_i))    onde x_i ~ q(x)
```

Isso é crítico em aprendizado por reforço. No PPO (Proximal Policy Optimization), você coleta trajetórias sob uma política antiga $\pi_{\text{old}}$, mas quer otimizar uma política nova $\pi_{\text{new}}$. O peso de importância é $\pi_{\text{new}}(a \mid s) / \pi_{\text{old}}(a \mid s)$. O PPO limita (clips) esses pesos para evitar que a nova política se afaste demais da antiga.

A variância do estimador de amostragem por importância depende de quão semelhante $q$ é a $p$. Se $q$ for muito diferente de $p$, poucas amostras recebem pesos enormes e dominam a estimativa. A amostragem por importância autonormalizada divide pela soma dos pesos para reduzir esse problema:

```math
\mathbb{E}_p[f(x)] \approx \frac{\sum_i w_i \, f(x_i)}{\sum_i w_i}
```

### Estimação de Monte Carlo

A estimação de Monte Carlo aproxima integrais tirando a média de amostras aleatórias. A lei dos grandes números garante a convergência.

```
Objetivo: estimar I = integral de g(x) dx sobre o domínio D

Método:
  1. Amostre x_1, ..., x_N uniformemente de D
  2. I ~ (Volume de D / N) * sum(g(x_i))

Erro: O(1 / sqrt(N))   independentemente da dimensão
```

A taxa de erro é independente da dimensão. É por isso que métodos de Monte Carlo dominam em altas dimensões, onde a integração baseada em grade é impossível.

**Estimando pi:**

```
Amostre (x, y) uniformemente em [-1, 1] x [-1, 1]
Conte quantos caem dentro do círculo unitário: x^2 + y^2 <= 1
pi ~ 4 * (contagem dentro) / (contagem total)
```

**Estimando esperanças:**

```
E[f(X)] ~ (1/N) * sum(f(x_i))    onde x_i ~ p(x)

A média amostral converge para a esperança verdadeira.
Variância do estimador = Var(f(X)) / N
```

### Markov Chain Monte Carlo (MCMC): Metropolis-Hastings

MCMC constrói uma cadeia de Markov cuja distribuição estacionária é a distribuição alvo $p(x)$. Após passos suficientes, as amostras da cadeia são (aproximadamente) amostras de $p(x)$.

```
Alvo: p(x)       (conhecida a menos de uma constante de normalização)
Proposta: q(x'|x)  (como propor o próximo estado dado o estado atual)

Algoritmo de Metropolis-Hastings:
  1. Comece em algum x_0
  2. Para t = 1, 2, ..., T:
     a. Proponha x' ~ q(x'|x_t)
     b. Calcule a razão de aceitação:
        alpha = [p(x') * q(x_t|x')] / [p(x_t) * q(x'|x_t)]
     c. Aceite com probabilidade min(1, alpha):
        - Se u < alpha (u ~ Uniform(0,1)): x_{t+1} = x'
        - Caso contrário: x_{t+1} = x_t
  3. Descarte as primeiras B amostras (burn-in)
  4. Retorne as amostras restantes
```

Para propostas simétricas $(q(x' \mid x) = q(x \mid x'))$, a razão simplifica-se para $p(x')/p(x)$. Esse é o algoritmo de Metropolis original.

**Por que funciona.** A regra de aceitação garante o balanço detalhado (detailed balance): a probabilidade de estar em $x$ e mover-se para $x'$ é igual à probabilidade de estar em $x'$ e mover-se para $x$. O balanço detalhado implica que $p(x)$ é a distribuição estacionária da cadeia.

**Considerações práticas:**
- Burn-in: descarte as primeiras amostras antes que a cadeia atinja o equilíbrio
- Thinning (desbaste): mantenha apenas cada $k$-ésima amostra para reduzir autocorrelação
- Escala da proposta: pequena demais e a cadeia se move devagar (alta aceitação, exploração lenta); grande demais e a maioria das propostas é rejeitada (baixa aceitação, presa no lugar)
- A taxa de aceitação ótima para uma proposta Gaussiana em altas dimensões é aproximadamente 0.234

### Amostragem de Gibbs (Gibbs Sampling)

A amostragem de Gibbs é um caso especial de MCMC para distribuições multivariadas. Em vez de propor um movimento em todas as dimensões de uma vez, ela atualiza uma variável por vez a partir de sua distribuição condicional.

```
Alvo: p(x_1, x_2, ..., x_d)

Algoritmo:
  Para cada iteração t:
    Amostre x_1^{t+1} ~ p(x_1 | x_2^t, x_3^t, ..., x_d^t)
    Amostre x_2^{t+1} ~ p(x_2 | x_1^{t+1}, x_3^t, ..., x_d^t)
    ...
    Amostre x_d^{t+1} ~ p(x_d | x_1^{t+1}, x_2^{t+1}, ..., x_{d-1}^{t+1})
```

A amostragem de Gibbs exige que você consiga amostrar de cada distribuição condicional $p(x_i \mid x_{-i})$. Isso é direto para muitos modelos:
- Redes bayesianas: condicionais seguem da estrutura do grafo
- Misturas Gaussianas: condicionais são Gaussianas
- Modelos de Ising: a condicional de cada spin depende apenas de seus vizinhos

A taxa de aceitação é sempre 1 (toda proposta é aceita) porque amostrar da condicional exata satisfaz automaticamente o balanço detalhado.

**Limitação.** Quando variáveis são altamente correlacionadas, a amostragem de Gibbs mistura lentamente porque atualizar uma variável por vez não permite grandes movimentos diagonais pela distribuição.

### Amostragem por temperatura (usada em LLMs)

Modelos de linguagem produzem logits $z_1, \ldots, z_V$ para cada token no vocabulário. O softmax converte esses logits em probabilidades. A temperatura reescala os logits antes do softmax:

```
p_i = exp(z_i / T) / sum(exp(z_j / T))

T = 1.0: softmax padrão (distribuição original)
T -> 0:  argmax (determinístico, sempre escolhe o maior logit)
T -> inf: uniforme (todos os tokens igualmente prováveis)
T < 1.0: aguça a distribuição (mais confiante, menos diversa)
T > 1.0: achata a distribuição (menos confiante, mais diversa)
```

**Por que funciona.** Dividir logits por $T < 1$ amplifica as diferenças entre os logits. Se $z_1 = 2$ e $z_2 = 1$, dividir por $T = 0.5$ resulta em $z_1/T = 4$ e $z_2/T = 2$, tornando a diferença maior. Após o softmax, o token de maior logit recebe uma fatia muito maior.

**Na prática:**
- $T = 0.0$: decodificação gulosa (greedy), melhor para perguntas e respostas factuais
- $T = 0.3\text{-}0.7$: levemente criativa, boa para geração de código
- $T = 0.7\text{-}1.0$: equilibrada, boa para conversação geral
- $T = 1.0\text{-}1.5$: escrita criativa, brainstorming
- $T > 1.5$: cada vez mais aleatória, raramente útil

A temperatura não muda quais tokens são possíveis. Ela muda a massa de probabilidade alocada a cada token.

### Amostragem Top-k

A amostragem top-k restringe o conjunto de candidatos aos $k$ tokens com as maiores probabilidades, então renormaliza e amostra desse conjunto restrito.

```
Algoritmo:
  1. Calcule probabilidades softmax para todos os V tokens
  2. Ordene os tokens por probabilidade (decrescente)
  3. Mantenha apenas os top k tokens
  4. Renormalize: p_i' = p_i / sum(p_j para j em top-k)
  5. Amostre da distribuição renormalizada

k = 1:  decodificação gulosa
k = V:  sem filtragem (amostragem padrão)
k = 40: configuração típica, remove a cauda longa de tokens improváveis
```

O top-k evita que o modelo selecione tokens extremamente improváveis (erros de digitação, absurdos) que existem na cauda longa da distribuição do vocabulário. O problema: $k$ é fixo independentemente do contexto. Quando o modelo está confiante (um token tem 95% de probabilidade), $k = 40$ ainda permite 39 alternativas. Quando o modelo está incerto (probabilidade espalhada por 1000 tokens), $k = 40$ corta opções plausíveis.

### Amostragem Top-p (Nucleus)

A amostragem top-p ajusta dinamicamente o tamanho do conjunto de candidatos. Em vez de manter um número fixo de tokens, ela mantém o menor conjunto de tokens cuja probabilidade acumulada excede $p$.

```
Algoritmo:
  1. Calcule probabilidades softmax para todos os V tokens
  2. Ordene os tokens por probabilidade (decrescente)
  3. Encontre o menor k tal que a soma das top-k probabilidades >= p
  4. Mantenha apenas esses k tokens
  5. Renormalize e amostre

p = 0.9:  mantém tokens que cobrem 90% da massa de probabilidade
p = 1.0:  sem filtragem
p = 0.1:  muito restritivo, quase guloso
```

Quando o modelo está confiante, o nucleus sampling mantém poucos tokens (talvez 2-3). Quando o modelo está incerto, mantém muitos (talvez 200). Esse comportamento adaptativo é o motivo pelo qual o nucleus sampling geralmente produz texto melhor que o top-k.

**Combinações comuns:**
- Temperatura 0.7 + top-p 0.9: boa configuração de uso geral
- Temperatura 0.0 (guloso): melhor para tarefas determinísticas
- Temperatura 1.0 + top-k 50: configuração original do artigo de Fan et al. (2018)

Top-k e top-p podem ser combinados. Aplique top-k primeiro e depois top-p sobre o conjunto restante.

### Truque da reparametrização (usado em VAEs)

Autoencoders variacionais (VAEs) aprendem codificando entradas em uma distribuição no espaço latente, amostrando dessa distribuição e decodificando a amostra de volta. O problema: você não consegue fazer backpropagation através de uma operação de amostragem.

```
Amostragem padrão (não diferenciável):
  z ~ N(mu, sigma^2)

  A aleatoriedade bloqueia o fluxo do gradiente.
  d/d_mu [amostra de N(mu, sigma^2)] = ???
```

O truque da reparametrização separa a aleatoriedade dos parâmetros:

```
Amostragem reparametrizada:
  epsilon ~ N(0, 1)          (ruído aleatório fixo, sem parâmetros)
  z = mu + sigma * epsilon   (função determinística dos parâmetros)

  Agora z é uma função determinística e diferenciável de mu e sigma.
  d(z)/d(mu) = 1
  d(z)/d(sigma) = epsilon

  Os gradientes fluem através de mu e sigma.
```

Isso funciona porque $\mathcal{N}(\mu, \sigma^2)$ tem a mesma distribuição que $\mu + \sigma \cdot \mathcal{N}(0, 1)$. O insight principal: mova a aleatoriedade para uma fonte sem parâmetros ($\epsilon$) e expresse a amostra como uma transformação diferenciável dos parâmetros.

**No loop de treinamento do VAE:**
1. O codificador gera $\mu$ e $\log(\sigma^2)$ para cada entrada
2. Amostre $\epsilon \sim \mathcal{N}(0, 1)$
3. Calcule $z = \mu + \sigma \epsilon$
4. Decodifique $z$ para reconstruir a entrada
5. Faça backpropagation pelos passos 4, 3, 2, 1 (possível porque o passo 3 é diferenciável)

Sem o truque da reparametrização, VAEs não poderiam ser treinados com backpropagation padrão. Esse único insight tornou os VAEs práticos.

### Gumbel-Softmax (Amostragem categórica diferenciável)

O truque da reparametrização funciona para distribuições contínuas (Gaussiana). Para distribuições categóricas discretas, precisamos de outra abordagem. O Gumbel-Softmax fornece uma aproximação diferenciável para amostragem categórica.

**O truque Gumbel-Max (não diferenciável):**

```
Para amostrar de uma distribuição categórica com log-probabilidades log(p_1), ..., log(p_k):
  1. Amostre g_i ~ Gumbel(0, 1) para cada categoria
     (g = -log(-log(u)), onde u ~ Uniform(0, 1))
  2. Retorne argmax(log(p_i) + g_i)

Isso produz amostras categóricas exatas.
```

**Gumbel-Softmax (aproximação diferenciável):**

```
Substitua o argmax rígido por um softmax suave:
  y_i = exp((log(p_i) + g_i) / tau) / sum(exp((log(p_j) + g_j) / tau))

tau (temperatura) controla a aproximação:
  tau -> 0:  aproxima-se de um vetor one-hot (categórico rígido)
  tau -> inf: aproxima-se da uniforme (1/k, 1/k, ..., 1/k)
  tau = 1.0: aproximação suave
```

O Gumbel-Softmax produz uma relaxação contínua de uma amostra discreta. A saída é um vetor de probabilidades (one-hot suave) em vez de um one-hot rígido. Os gradientes fluem através do softmax. Durante o forward pass no treinamento, você pode usar o estimador "straight-through": use o argmax rígido para o forward pass, mas os gradientes suaves do Gumbel-Softmax para o backward pass.

**Aplicações:**
- Variáveis latentes discretas em VAEs
- Busca por arquitetura neural (escolher operações discretas)
- Mecanismos de atenção rígida (hard attention)
- Aprendizado por reforço com ações discretas

### Amostragem estratificada (Stratified Sampling)

A amostragem padrão de Monte Carlo pode deixar lacunas no espaço amostral por acaso. A amostragem estratificada força uma cobertura uniforme dividindo o espaço em estratos e amostrando de cada um.

```
Monte Carlo padrão:
  Amostre N pontos uniformemente de [0, 1]
  Algumas regiões podem ter aglomerados, outras lacunas

Amostragem estratificada:
  Divida [0, 1] em N estratos iguais: [0, 1/N), [1/N, 2/N), ..., [(N-1)/N, 1)
  Amostre um ponto uniformemente dentro de cada estrato
  x_i = (i + u_i) / N   onde u_i ~ Uniform(0, 1),  i = 0, ..., N-1
```

A amostragem estratificada sempre tem variância menor ou igual em comparação ao Monte Carlo padrão:

```
Var(estratificada) <= Var(Monte Carlo padrão)

A melhoria é maior quando f(x) varia suavemente.
Para funções constantes por partes, a amostragem estratificada é exata.
```

**Aplicações:**
- Integração numérica (quase-Monte Carlo)
- Divisão de dados de treinamento (garantindo equilíbrio de classes em cada fold)
- Amostragem por importância com estratificação (combinando ambas as técnicas)
- NeRF (Neural Radiance Fields) usa amostragem estratificada ao longo dos raios da câmera

### Conexão com modelos de difusão

Modelos de difusão geram imagens por meio de um processo de amostragem. O processo direto (forward) adiciona ruído Gaussiano a uma imagem ao longo de $T$ passos até que ela se torne ruído puro. O processo reverso aprende a remover o ruído, recuperando a imagem original passo a passo.

```
Processo direto (conhecido):
  x_t = sqrt(alpha_t) * x_{t-1} + sqrt(1 - alpha_t) * epsilon
  onde epsilon ~ N(0, I)

  Após T passos: x_T ~ N(0, I)  (ruído puro)

Processo reverso (aprendido):
  x_{t-1} = (1/sqrt(alpha_t)) * (x_t - (1 - alpha_t)/sqrt(1 - alpha_bar_t) * epsilon_theta(x_t, t)) + sigma_t * z
  onde z ~ N(0, I)

  Cada passo de remoção de ruído é um passo de amostragem.
```

A conexão com os métodos desta lição:
- Cada passo de remoção de ruído usa o truque da reparametrização (amostrar ruído, aplicar transformação determinística)
- O cronograma de ruído $\lbrace \alpha_t \rbrace$ controla uma forma de recozimento de temperatura (temperature annealing)
- O treinamento usa estimação de Monte Carlo para aproximar o ELBO (evidence lower bound)
- A amostragem ancestral em modelos de difusão é uma cadeia de Markov (cada passo depende apenas do estado atual)

Todo o processo de geração de imagens é amostragem iterativa: comece do ruído e, a cada passo, amostre uma versão ligeiramente menos ruidosa condicionada ao modelo de remoção de ruído aprendido.

```figure
monte-carlo-pi
```

## Construa na prática

### Passo 1: Amostragem uniforme e por CDF inversa

```python
import math
import random

def sample_uniform(a, b):
    return a + (b - a) * random.random()

def sample_exponential_inverse_cdf(lam):
    u = random.random()
    return -math.log(u) / lam
```

Gere 10.000 amostras exponenciais e verifique se a média é $1/\lambda$.

### Passo 2: Amostragem por rejeição

```python
def rejection_sample(target_pdf, proposal_sample, proposal_pdf, M):
    while True:
        x = proposal_sample()
        u = random.random()
        if u < target_pdf(x) / (M * proposal_pdf(x)):
            return x
```

Use amostragem por rejeição para sortear de uma distribuição normal truncada. Verifique o formato construindo um histograma das amostras.

### Passo 3: Amostragem por importância

```python
def importance_sampling_estimate(f, target_pdf, proposal_pdf, proposal_sample, n):
    total = 0
    for _ in range(n):
        x = proposal_sample()
        w = target_pdf(x) / proposal_pdf(x)
        total += f(x) * w
    return total / n
```

Estime $\mathbb{E}[X^2]$ sob uma distribuição normal usando uma proposta uniforme. Compare com a resposta conhecida ($\mu^2 + \sigma^2$).

### Passo 4: Estimação de Monte Carlo para pi

```python
def monte_carlo_pi(n):
    inside = 0
    for _ in range(n):
        x = random.uniform(-1, 1)
        y = random.uniform(-1, 1)
        if x*x + y*y <= 1:
            inside += 1
    return 4 * inside / n
```

### Passo 5: MCMC Metropolis-Hastings

```python
def metropolis_hastings(target_log_pdf, proposal_sample, proposal_log_pdf, x0, n_samples, burn_in):
    samples = []
    x = x0
    for i in range(n_samples + burn_in):
        x_new = proposal_sample(x)
        log_alpha = (target_log_pdf(x_new) + proposal_log_pdf(x, x_new)
                     - target_log_pdf(x) - proposal_log_pdf(x_new, x))
        if math.log(random.random()) < log_alpha:
            x = x_new
        if i >= burn_in:
            samples.append(x)
    return samples
```

Amostre de uma distribuição bimodal (mistura de duas Gaussianas). Visualize a trajetória da cadeia.

### Passo 6: Amostragem de Gibbs

```python
def gibbs_sampling_2d(conditional_x_given_y, conditional_y_given_x, x0, y0, n_samples, burn_in):
    x, y = x0, y0
    samples = []
    for i in range(n_samples + burn_in):
        x = conditional_x_given_y(y)
        y = conditional_y_given_x(x)
        if i >= burn_in:
            samples.append((x, y))
    return samples
```

### Passo 7: Amostragem por temperatura

```python
def softmax(logits):
    max_l = max(logits)
    exps = [math.exp(z - max_l) for z in logits]
    total = sum(exps)
    return [e / total for e in exps]

def temperature_sample(logits, temperature):
    scaled = [z / temperature for z in logits]
    probs = softmax(scaled)
    return sample_from_probs(probs)
```

Mostre como a temperatura altera a distribuição de saída para um conjunto de logits de tokens.

### Passo 8: Amostragem top-k e top-p

```python
def top_k_sample(logits, k):
    indexed = sorted(enumerate(logits), key=lambda x: -x[1])
    top = indexed[:k]
    top_logits = [l for _, l in top]
    probs = softmax(top_logits)
    idx = sample_from_probs(probs)
    return top[idx][0]

def top_p_sample(logits, p):
    probs = softmax(logits)
    indexed = sorted(enumerate(probs), key=lambda x: -x[1])
    cumsum = 0
    selected = []
    for token_idx, prob in indexed:
        cumsum += prob
        selected.append((token_idx, prob))
        if cumsum >= p:
            break
    sel_probs = [pr for _, pr in selected]
    total = sum(sel_probs)
    sel_probs = [pr / total for pr in sel_probs]
    idx = sample_from_probs(sel_probs)
    return selected[idx][0]
```

### Passo 9: Truque da reparametrização

```python
def reparam_sample(mu, sigma):
    epsilon = random.gauss(0, 1)
    return mu + sigma * epsilon

def reparam_gradient(mu, sigma, epsilon):
    dz_dmu = 1.0
    dz_dsigma = epsilon
    return dz_dmu, dz_dsigma
```

Demonstre que os gradientes fluem através da amostra reparametrizada, mas não através da amostragem direta.

### Passo 10: Gumbel-Softmax

```python
def gumbel_sample():
    u = random.random()
    return -math.log(-math.log(u))

def gumbel_softmax(logits, temperature):
    gumbels = [math.log(p) + gumbel_sample() for p in logits]
    return softmax([g / temperature for g in gumbels])
```

Mostre como diminuir a temperatura faz a saída se aproximar de um vetor one-hot.

Implementações completas com todas as visualizações estão em `code/sampling.py`.

A versão em TypeScript está em `code/sampling.ts`. Ela usa seu próprio gerador aleatório com semente (seeded), portanto seus números aleatórios diferem da saída em Python.

## Use na prática

Com NumPy e SciPy, as versões de produção:

```python
import numpy as np

rng = np.random.default_rng(42)

exponential_samples = rng.exponential(scale=2.0, size=10000)
print(f"Exponential mean: {exponential_samples.mean():.4f} (expected 2.0)")

from scipy import stats
normal = stats.norm(loc=0, scale=1)
print(f"CDF at 1.96: {normal.cdf(1.96):.4f}")
print(f"Inverse CDF at 0.975: {normal.ppf(0.975):.4f}")

logits = np.array([2.0, 1.0, 0.5, 0.1, -1.0])
temperature = 0.7
scaled = logits / temperature
probs = np.exp(scaled - scaled.max()) / np.exp(scaled - scaled.max()).sum()
token = rng.choice(len(logits), p=probs)
print(f"Sampled token index: {token}")
```

Para MCMC em escala, use bibliotecas dedicadas:
- PyMC: modelagem bayesiana completa com NUTS (HMC adaptativo)
- emcee: amostrador MCMC em ensemble
- NumPyro/JAX: MCMC acelerado por GPU

Você construiu tudo isso do zero. Agora você sabe o que as chamadas de biblioteca estão fazendo.

## Exercícios

1. Implemente amostragem por CDF inversa para a distribuição de Cauchy. A CDF é $F(x) = 0.5 + \arctan(x)/\pi$. Gere 10.000 amostras e plote o histograma contra a PDF verdadeira. Observe as caudas pesadas (valores extremos longe do centro).

2. Use amostragem por rejeição para gerar amostras de uma distribuição Beta(2, 5) usando uma proposta Uniform(0, 1). Plote as amostras aceitas contra a PDF verdadeira da Beta. Qual é a taxa de aceitação teórica?

3. Estime a integral de $\sin(x)$ de 0 a $\pi$ usando Monte Carlo com 1.000, 10.000 e 100.000 amostras. Compare o erro em cada nível. Verifique que o erro escala como $O(1/\sqrt{N})$.

4. Implemente Metropolis-Hastings para amostrar de uma distribuição 2D $p(x, y)$ proporcional a $\exp(-(x^2 y^2 + x^2 + y^2 - 8x - 8y) / 2)$. Plote as amostras e a trajetória da cadeia. Experimente diferentes desvios padrão da proposta.

5. Construa uma demonstração completa de geração de texto: dado um vocabulário de 10 palavras com logits, gere sequências de 20 tokens usando (a) guloso (greedy), (b) temperatura=0.7, (c) top-k=3, (d) top-p=0.9. Compare a diversidade das saídas ao longo de 5 execuções.

### Dicas

**Exercício 1.** Resolva $u = F(x)$ para $x$, o que dá $x = \tan(\pi(u - 0.5))$. Verifique se a mediana amostral está próxima de 0 e se cerca de 6% das amostras têm $\lvert x \rvert > 10$, que é $1 - (2/\pi)\arctan(10)$.

**Exercício 2.** A densidade da Beta(2, 5) é $30x(1-x)^4$. Encontre seu maior valor na moda $x = 1/5$ e use esse valor como $M$ em `rejection_sample`. A taxa de aceitação teórica é $1/M$, então compare-a com a fração de propostas que você aceita.

**Exercício 3.** O valor exato é 2. Chame `monte_carlo_integral(math.sin, 0, math.pi, n)` para cada $n$ e repita cada execução com várias sementes. Quando $n$ cresce por um fator de 10, o erro médio deve cair por cerca de $\sqrt{10} \approx 3.2$.

**Exercício 4.** Escreva o logaritmo do alvo, que é $-(x^2 y^2 + x^2 + y^2 - 8x - 8y)/2$, e passe-o para `metropolis_hastings_2d`. Registre a taxa de aceitação para cada desvio padrão da proposta: um valor muito pequeno aceita quase todo passo, mas se move devagar, e um valor muito grande rejeita quase todo passo.

**Exercício 5.** A decodificação gulosa pega o índice do maior logit a cada passo. Use `temperature_sample`, `top_k_sample` e `top_p_sample` para os outros três métodos. O método guloso deve dar a mesma sequência em todas as 5 execuções, então conte as sequências distintas para cada método para medir a diversidade.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Amostragem (Sampling) | "Sortear valores aleatórios" | Gerar valores de acordo com uma distribuição de probabilidade. O mecanismo por trás de toda IA generativa |
| Distribuição uniforme | "Todos igualmente prováveis" | Todo valor em $[a, b]$ tem densidade de probabilidade igual a $1/(b-a)$. O ponto de partida para todos os métodos de amostragem |
| CDF inversa | "Transformação de probabilidade" | $F^{-1}(U)$ converte uma amostra uniforme em uma amostra de qualquer distribuição com CDF conhecida. Exata e eficiente |
| Amostragem por rejeição | "Propor e aceitar/rejeitar" | Gerar a partir de uma proposta simples, aceitar com probabilidade proporcional à razão alvo/proposta. Exata, mas desperdiça amostras |
| Amostragem por importância | "Reponderar amostras" | Estimar esperanças sob $p(x)$ usando amostras de $q(x)$ ponderando cada amostra por $p(x)/q(x)$. Central para o PPO em RL |
| Monte Carlo | "Tirar média de amostras aleatórias" | Aproximar integrais como médias amostrais. Erro $O(1/\sqrt{N})$ independentemente da dimensão |
| MCMC | "Passeio aleatório que converge" | Construir uma cadeia de Markov cuja distribuição estacionária é o alvo. Metropolis-Hastings é o algoritmo fundamental |
| Metropolis-Hastings | "Aceitar subidas, às vezes descidas" | Propor movimentos, aceitar com base na razão de densidades. O balanço detalhado garante convergência para a distribuição alvo |
| Amostragem de Gibbs | "Uma variável por vez" | Atualizar cada variável a partir de sua distribuição condicional mantendo as outras fixas. Taxa de aceitação de 100% |
| Temperatura | "Botão de confiança" | Divide logits por $T$ antes do softmax. $T<1$ aguça (mais confiante), $T>1$ achata (mais diverso) |
| Amostragem top-k | "Manter os k melhores" | Zerar todos exceto os $k$ tokens de maior probabilidade, renormalizar, amostrar. Tamanho fixo do conjunto candidato |
| Nucleus sampling (top-p) | "Manter os prováveis" | Manter o menor conjunto de tokens cuja probabilidade acumulada excede $p$. Tamanho adaptativo do conjunto candidato |
| Truque da reparametrização | "Mover a aleatoriedade para fora" | Escrever $z = \mu + \sigma \epsilon$ onde $\epsilon \sim \mathcal{N}(0,1)$. Torna a amostragem diferenciável. Essencial para o treinamento de VAEs |
| Gumbel-Softmax | "Amostragem categórica suave" | Aproximação diferenciável para amostragem categórica usando ruído Gumbel + softmax com temperatura |
| Amostragem estratificada | "Cobertura forçada" | Dividir o espaço amostral em estratos, amostrar de cada um. Sempre menor variância que o Monte Carlo ingênuo |
| Burn-in | "Período de aquecimento" | Amostras iniciais de MCMC descartadas antes de a cadeia atingir sua distribuição estacionária |
| Balanço detalhado | "Condição de reversibilidade" | $p(x) T(x \to y) = p(y) T(y \to x)$. Condição suficiente para $p$ ser a distribuição estacionária de uma cadeia de Markov |
| Amostragem por difusão | "Remoção iterativa de ruído" | Gerar dados começando do ruído e aplicando passos aprendidos de remoção de ruído. Cada passo é uma operação de amostragem condicional |

## Leitura complementar

- [Holbrook (2023): The Metropolis-Hastings Algorithm](https://arxiv.org/abs/2304.07010) - tutorial detalhado sobre os fundamentos de MCMC
- [Jang, Gu, Poole (2017): Categorical Reparameterization with Gumbel-Softmax](https://arxiv.org/abs/1611.01144) - artigo original do Gumbel-Softmax
- [Holtzman et al. (2020): The Curious Case of Neural Text Degeneration](https://arxiv.org/abs/1904.09751) - artigo do nucleus (top-p) sampling
- [Kingma & Welling (2014): Auto-Encoding Variational Bayes](https://arxiv.org/abs/1312.6114) - artigo do VAE que introduz o truque da reparametrização
- [Ho, Jain, Abbeel (2020): Denoising Diffusion Probabilistic Models](https://arxiv.org/abs/2006.11239) - DDPM conecta amostragem à geração de imagens
