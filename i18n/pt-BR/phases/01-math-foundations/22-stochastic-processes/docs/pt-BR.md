# Processos Estocásticos

> Aleatoriedade com estrutura. A matemática por trás de passeios aleatórios, cadeias de Markov e modelos de difusão.

**Tipo:** Aprendizado (Learn)
**Linguagem:** Python
**Pré-requisitos:** Fase 1, Lições 06-07 (probabilidade, Bayes)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Simular passeios aleatórios 1D e 2D e verificar a escala $\sqrt{n}$ do deslocamento
- Construir um simulador de cadeia de Markov e calcular sua distribuição estacionária via decomposição em autovalores
- Implementar MCMC Metropolis-Hastings e dinâmica de Langevin para amostrar de distribuições alvo
- Conectar o processo direto de difusão ao movimento browniano e explicar como o processo reverso gera dados

## O problema

Muitos sistemas de IA envolvem aleatoriedade que evolui ao longo do tempo. Não aleatoriedade estática — aleatoriedade estruturada e sequencial, onde cada passo depende do que veio antes.

Modelos de linguagem geram tokens um de cada vez. Cada token depende do contexto anterior. O modelo gera uma distribuição de probabilidade, amostra dela e segue em frente. Isso é um processo estocástico.

Modelos de difusão adicionam ruído a uma imagem passo a passo até que ela se torne estática pura. Depois, eles revertem o processo, removendo o ruído passo a passo até que uma nova imagem surja. O processo direto é uma cadeia de Markov. O processo reverso é uma cadeia de Markov aprendida rodando para trás.

Agentes de aprendizado por reforço tomam ações em um ambiente. Cada ação leva a um novo estado com alguma probabilidade. O agente segue uma política aleatória em um mundo aleatório. Tudo isso é um processo de decisão de Markov.

A amostragem MCMC — a espinha dorsal da inferência bayesiana — constrói uma cadeia de Markov cuja distribuição estacionária é a posteriori da qual você deseja amostrar.

Tudo isso se baseia em quatro ideias fundamentais:
1. Passeios aleatórios (random walks) — o processo estocástico mais simples
2. Cadeias de Markov — aleatoriedade estruturada com uma matriz de transição
3. Dinâmica de Langevin — descida de gradiente com ruído
4. Metropolis-Hastings — amostragem de qualquer distribuição

## O conceito

### Passeios Aleatórios (Random Walks)

Comece na posição 0. A cada passo, jogue uma moeda honesta. Cara: mova para a direita (+1). Coroa: mova para a esquerda (-1).

Após $n$ passos, sua posição é a soma de $n$ valores aleatórios $\pm 1$. A posição esperada é 0 (o passeio é não viesado). Mas a distância esperada da origem cresce como $\sqrt{n}$.

Isso é contraintuitivo. O passeio é justo — sem tendência em nenhuma direção. Mas, ao longo do tempo, ele vagueia cada vez mais longe de onde começou. O desvio padrão após $n$ passos é $\sqrt{n}$.

```
Passo 0:     Posição = 0
Passo 1:     Posição = +1 ou -1
Passo 2:     Posição = +2, 0, ou -2
...
Passo 100:   Distância esperada da origem ~ 10 (sqrt(100))
Passo 10000: Distância esperada da origem ~ 100 (sqrt(10000))
```

**Em 2D**, o passeio move-se para cima, baixo, esquerda ou direita com igual probabilidade. A mesma escala $\sqrt{n}$ aplica-se à distância da origem. O caminho traça um padrão semelhante a um fractal.

**Por que $\sqrt{n}$?** Cada passo é +1 ou -1 com igual probabilidade. Após $n$ passos, a posição é $S_n = X_1 + X_2 + \cdots + X_n$, onde cada $X_i$ é $\pm 1$. A variância de cada passo é 1, e os passos são independentes, portanto $\mathop{\mathrm{Var}}(S_n) = n$. Desvio padrão = $\sqrt{n}$. Pelo teorema do limite central, $S_n / \sqrt{n}$ converge para uma distribuição normal padrão.

Essa escala $\sqrt{n}$ aparece por toda parte em ML. O ruído do SGD escala como `1/sqrt(batch_size)`. Dimensões de embedding escalam como $\sqrt{d}$. A raiz quadrada é a assinatura de adições aleatórias independentes.

**Conexão com o movimento browniano.** Pegue um passeio aleatório com tamanho de passo $1/\sqrt{n}$ e $n$ passos por unidade de tempo. Conforme $n$ vai para o infinito, o passeio converge para o movimento browniano $B(t)$ — um processo em tempo contínuo onde $B(t)$ tem distribuição normal com média 0 e variância $t$.

O movimento browniano é a base matemática da difusão. Ele modela a agitação aleatória de partículas em um fluido, as flutuações dos preços de ações e — crucialmente — o processo de ruído em modelos de difusão.

**Ruína do apostador (Gambler's ruin).** Um caminhante aleatório começando na posição $k$, com barreiras absorventes em 0 e $N$. Qual é a probabilidade de alcançar $N$ antes de 0? Para um passeio justo: $P(\text{alcançar } N) = k/N$. Isso é surpreendentemente simples e elegante. Conecta-se à teoria dos martingales — o passeio aleatório justo é um martingale (valor futuro esperado = valor atual).

### Cadeias de Markov

Uma cadeia de Markov é um sistema que transiciona entre estados de acordo com probabilidades fixas. A propriedade principal: o próximo estado depende apenas do estado atual, não do histórico.

```math
P(X_{t+1} = j \mid X_t = i, X_{t-1} = \ldots) = P(X_{t+1} = j \mid X_t = i)
```

Esta é a propriedade de Markov. Ela significa que você pode descrever toda a dinâmica com uma matriz de transição $P$:

```math
P[i][j] = \text{probabilidade de ir do estado } i \text{ para o estado } j
```

Cada linha de $P$ soma 1 (você precisa ir para algum lugar).

**Exemplo -- Clima:**

```
Estados: Ensolarado (0), Chuvoso (1), Nublado (2)

P = [[0.7, 0.1, 0.2],    (se ensolarado: 70% ensolarado, 10% chuvoso, 20% nublado)
     [0.3, 0.4, 0.3],    (se chuvoso:    30% ensolarado, 40% chuvoso, 30% nublado)
     [0.4, 0.2, 0.4]]    (se nublado:    40% ensolarado, 20% chuvoso, 40% nublado)
```

Comece em qualquer estado. Após muitas transições, a distribuição dos estados converge para a distribuição estacionária $\pi$, onde $\pi P = \pi$. Este é o autovetor à esquerda de $P$ com autovalor 1.

Para a cadeia do clima, a distribuição estacionária é [0.55, 0.18, 0.27] — no longo prazo, faz sol 55% do tempo, independentemente do estado inicial.

```mermaid
graph LR
    S["Ensolarado"] -->|0.7| S
    S -->|0.1| R["Chuvoso"]
    S -->|0.2| C["Nublado"]
    R -->|0.3| S
    R -->|0.4| R
    R -->|0.3| C
    C -->|0.4| S
    C -->|0.2| R
    C -->|0.4| C
```

**Calculando a distribuição estacionária.** Há duas abordagens:

1. **Método da potência**: multiplique qualquer distribuição inicial por $P$ repetidamente. Após iterações suficientes, ela converge.
2. **Método dos autovalores**: encontre o autovetor à esquerda de $P$ com autovalor 1. Este é o autovetor de $P^T$ com autovalor 1.

Ambas as abordagens exigem que a cadeia satisfaça condições de convergência.

**Condições de convergência.** Uma cadeia de Markov converge para uma distribuição estacionária única se for:
- **Irredutível**: todo estado é alcançável a partir de qualquer outro estado
- **Aperiódica**: a cadeia não cicla com um período fixo

A maioria das cadeias que você encontra em ML satisfaz ambas as condições.

**Estados absorventes.** Um estado é absorvente se, uma vez que você entra nele, nunca mais sai ($P[i][i] = 1$). Cadeias de Markov absorventes modelam processos com estados terminais — um jogo que termina, um cliente que cancela (churn), uma sequência de tokens que atinge o token de fim de texto.

**Tempo de mistura (Mixing time).** Quantos passos até a cadeia ficar "próxima" da distribuição estacionária? Formalmente, o número de passos até que a distância de variação total da estacionariedade caia abaixo de algum limiar. Mistura rápida = poucos passos necessários. Para uma cadeia reversível, o gap espectral de $P$ (1 menos a maior magnitude de autovalor diferente do autovalor 1) controla o tempo de mistura. Gap maior = mistura mais rápida.

### Conexão com Modelos de Linguagem

A geração de tokens em um modelo de linguagem é aproximadamente um processo de Markov. Dado o contexto atual, o modelo gera uma distribuição sobre o próximo token. A temperatura controla a nitidez:

```math
P(\text{token}_i) = \frac{\exp(\text{logit}_i / \text{temperatura})}{\sum_j \exp(\text{logit}_j / \text{temperatura})}
```

- Temperatura = 1.0: distribuição padrão
- Temperatura < 1.0: mais nítida (mais determinística)
- Temperatura > 1.0: mais achatada (mais aleatória)
- Temperatura $\to 0$: argmax (gulosa)

A amostragem top-k trunca para os $k$ tokens de maior probabilidade. A amostragem top-p (nucleus) trunca para o menor conjunto de tokens cuja probabilidade acumulada excede $p$. Ambas modificam as probabilidades de transição de Markov.

### Movimento Browniano

O limite em tempo contínuo do passeio aleatório. A posição $B(t)$ tem três propriedades:
1. $B(0) = 0$
2. $B(t) - B(s)$ tem distribuição normal com média 0 e variância $t - s$ (para $t > s$)
3. Incrementos em intervalos disjuntos são independentes

O movimento browniano é contínuo, mas em nenhum lugar diferenciável — ele treme em todas as escalas. O caminho tem dimensão fractal 2 no plano.

Em simulação discreta, você aproxima o movimento browniano por:

```math
B(t + dt) = B(t) + \sqrt{dt} \, z, \quad \text{onde } z \sim \mathcal{N}(0, 1)
```

A escala $\sqrt{dt}$ é importante. Ela vem do teorema do limite central aplicado a passeios aleatórios.

### Dinâmica de Langevin

A descida de gradiente encontra o mínimo de uma função. A dinâmica de Langevin encontra a distribuição de probabilidade proporcional a $\exp(-U(x)/T)$, onde $U$ é uma função de energia e $T$ é a temperatura.

```math
x_{t+1} = x_t - dt \, \nabla U(x_t) + \sqrt{2 T \, dt} \, z_t
```

Duas forças agem sobre a partícula:
1. **Força do gradiente** ($-dt \cdot \nabla U$): empurra em direção à baixa energia (como descida de gradiente)
2. **Força aleatória** ($\sqrt{2T dt} \cdot z$): empurra em direções aleatórias (exploração)

À temperatura $T = 0$, isso é descida de gradiente pura. Em alta temperatura, é quase um passeio aleatório. Na temperatura certa, a partícula explora a paisagem de energia e passa mais tempo em regiões de baixa energia.

**Conexão com modelos de difusão.** O processo direto de um modelo de difusão é:

```math
x_t = \sqrt{\alpha_t} \, x_{t-1} + \sqrt{1 - \alpha_t} \cdot \text{ruído}
```

Esta é uma cadeia de Markov que mistura gradualmente os dados com ruído. Após passos suficientes, $x_T$ é ruído Gaussiano puro.

O processo reverso — ir do ruído de volta aos dados — também é uma cadeia de Markov, mas suas probabilidades de transição são aprendidas por uma rede neural. A rede aprende a prever o ruído que foi adicionado em cada passo e então o subtrai.

```mermaid
graph LR
    subgraph "Processo Direto (adiciona ruído)"
        X0["x_0 (dados)"] -->|"+ ruído"| X1["x_1"]
        X1 -->|"+ ruído"| X2["x_2"]
        X2 -->|"..."| XT["x_T (ruído puro)"]
    end
    subgraph "Processo Reverso (remove ruído)"
        XT2["x_T (ruído)"] -->|"rede neural"| XR2["x_{T-1}"]
        XR2 -->|"rede neural"| XR1["x_{T-2}"]
        XR1 -->|"..."| XR0["x_0 (dados gerados)"]
    end
```

### MCMC: Markov Chain Monte Carlo

Às vezes você precisa amostrar de uma distribuição $p(x)$ que consegue avaliar (a menos de uma constante), mas da qual não consegue amostrar diretamente. Distribuições a posteriori bayesianas são o exemplo clássico — você conhece a verossimilhança vezes a priori, mas a constante de normalização é intratável.

**Metropolis-Hastings** constrói uma cadeia de Markov cuja distribuição estacionária é $p(x)$:

1. Comece em alguma posição $x$
2. Proponha uma nova posição $x'$ a partir de uma distribuição proposta $Q(x' \mid x)$
3. Calcule a razão de aceitação: $a = p(x') Q(x \mid x') / (p(x) Q(x' \mid x))$
4. Aceite $x'$ com probabilidade $\min(1, a)$. Caso contrário, permaneça em $x$.
5. Repita.

Se $Q$ for simétrica (ex.: $Q(x' \mid x) = Q(x \mid x') = \mathcal{N}(x, \sigma^2)$), a razão simplifica-se para $a = p(x') / p(x)$. Você só precisa da razão das probabilidades — a constante de normalização se cancela.

A cadeia tem garantia de convergir para $p(x)$ sob condições brandas. Mas a convergência pode ser lenta se a proposta for pequena demais (passeio aleatório) ou grande demais (alta rejeição). Ajustar a proposta é a arte do MCMC.

**Por que funciona.** A razão de aceitação garante o balanço detalhado: a probabilidade de estar em $x$ e mover-se para $x'$ é igual à probabilidade de estar em $x'$ e mover-se para $x$. O balanço detalhado implica que $p(x)$ é a distribuição estacionária da cadeia. Então, após passos suficientes, as amostras vêm de $p(x)$.

**Considerações práticas:**
- **Burn-in**: descarte as primeiras $N$ amostras. A cadeia precisa de tempo para atingir a distribuição estacionária a partir de seu ponto inicial.
- **Thinning (desbaste)**: mantenha cada $k$-ésima amostra para reduzir a autocorrelação.
- **Múltiplas cadeias**: execute várias cadeias de diferentes pontos iniciais. Se elas convergirem para a mesma distribuição, você tem evidência de convergência.
- **Taxa de aceitação**: para propostas Gaussianas em $d$ dimensões, a taxa de aceitação ótima é cerca de 23% (Roberts & Rosenthal, 2001). Alta demais significa que a cadeia mal se move. Baixa demais significa que ela rejeita tudo.

### Processos estocásticos na IA

| Processo | Aplicação em IA |
|---|---|
| Passeio aleatório | Exploração em RL, embeddings Node2Vec |
| Cadeia de Markov | Geração de texto, amostragem MCMC |
| Movimento browniano | Modelos de difusão (processo direto) |
| Dinâmica de Langevin | Modelos generativos baseados em score, SGLD |
| Processo de decisão de Markov | Aprendizado por reforço |
| Metropolis-Hastings | Inferência bayesiana, amostragem a posteriori |

```figure
random-walk-diffusion
```

## Construa na prática

### Passo 1: Simulador de passeio aleatório

```python
import numpy as np

def random_walk_1d(n_steps, seed=None):
    rng = np.random.RandomState(seed)
    steps = rng.choice([-1, 1], size=n_steps)
    positions = np.concatenate([[0], np.cumsum(steps)])
    return positions


def random_walk_2d(n_steps, seed=None):
    rng = np.random.RandomState(seed)
    directions = rng.choice(4, size=n_steps)
    dx = np.zeros(n_steps)
    dy = np.zeros(n_steps)
    dx[directions == 0] = 1   # direita
    dx[directions == 1] = -1  # esquerda
    dy[directions == 2] = 1   # cima
    dy[directions == 3] = -1  # baixo
    x = np.concatenate([[0], np.cumsum(dx)])
    y = np.concatenate([[0], np.cumsum(dy)])
    return x, y
```

O passeio 1D armazena somas acumuladas. Cada passo é +1 ou -1. Após $n$ passos, a posição é a soma. A variância cresce linearmente com $n$, logo o desvio padrão cresce como $\sqrt{n}$.

### Passo 2: Cadeia de Markov

```python
class MarkovChain:
    def __init__(self, transition_matrix, state_names=None):
        self.P = np.array(transition_matrix, dtype=float)
        self.n_states = len(self.P)
        self.state_names = state_names or [str(i) for i in range(self.n_states)]

    def step(self, current_state, rng=None):
        if rng is None:
            rng = np.random.RandomState()
        probs = self.P[current_state]
        return rng.choice(self.n_states, p=probs)

    def simulate(self, start_state, n_steps, seed=None):
        rng = np.random.RandomState(seed)
        states = [start_state]
        current = start_state
        for _ in range(n_steps):
            current = self.step(current, rng)
            states.append(current)
        return states

    def stationary_distribution(self):
        eigenvalues, eigenvectors = np.linalg.eig(self.P.T)
        idx = np.argmin(np.abs(eigenvalues - 1.0))
        stationary = np.real(eigenvectors[:, idx])
        stationary = stationary / stationary.sum()
        return np.abs(stationary)
```

A distribuição estacionária é o autovetor à esquerda de $P$ com autovalor 1. Nós o encontramos calculando os autovetores de $P^T$ (transpor transforma autovetores à esquerda em autovetores à direita).

### Passo 3: Dinâmica de Langevin

```python
def langevin_dynamics(grad_U, x0, dt, temperature, n_steps, seed=None):
    rng = np.random.RandomState(seed)
    x = np.array(x0, dtype=float)
    trajectory = [x.copy()]
    for _ in range(n_steps):
        noise = rng.randn(*x.shape)
        x = x - dt * grad_U(x) + np.sqrt(2 * temperature * dt) * noise
        trajectory.append(x.copy())
    return np.array(trajectory)
```

O gradiente empurra $x$ em direção à baixa energia. O ruído evita que ele fique preso. No equilíbrio, a distribuição das amostras é proporcional a $\exp(-U(x)/\text{temperature})$.

### Passo 4: Metropolis-Hastings

```python
def metropolis_hastings(target_log_prob, proposal_std, x0, n_samples, seed=None):
    rng = np.random.RandomState(seed)
    x = np.array(x0, dtype=float)
    samples = [x.copy()]
    accepted = 0
    for _ in range(n_samples - 1):
        x_proposed = x + rng.randn(*x.shape) * proposal_std
        log_ratio = target_log_prob(x_proposed) - target_log_prob(x)
        if np.log(rng.rand()) < log_ratio:
            x = x_proposed
            accepted += 1
        samples.append(x.copy())
    acceptance_rate = accepted / (n_samples - 1)
    return np.array(samples), acceptance_rate
```

O algoritmo propõe um novo ponto, verifica se ele tem maior probabilidade (ou aceita com probabilidade proporcional à razão) e repete. A taxa de aceitação deve ficar em torno de 23-50% para uma boa mistura.

## Use na prática

Na prática, você usa bibliotecas estabelecidas para esses algoritmos. Mas entender a mecânica importa para depurar e ajustar hiperparâmetros.

```python
import numpy as np

rng = np.random.RandomState(42)
walk = np.cumsum(rng.choice([-1, 1], size=10000))
print(f"Final position: {walk[-1]}")
print(f"Expected distance: {np.sqrt(10000):.1f}")
print(f"Actual distance: {abs(walk[-1])}")
```

### numpy para matrizes de transição

```python
import numpy as np

P = np.array([[0.7, 0.1, 0.2],
              [0.3, 0.4, 0.3],
              [0.4, 0.2, 0.4]])

distribution = np.array([1.0, 0.0, 0.0])
for _ in range(100):
    distribution = distribution @ P

print(f"Stationary distribution: {np.round(distribution, 4)}")
```

Multiplique a distribuição inicial por $P$ repetidamente. Após iterações suficientes, ela converge para a distribuição estacionária independentemente de onde você começou. Esse é o método da potência para encontrar o autovetor à esquerda dominante.

### Conexões com frameworks reais

- **Difusão no PyTorch:** O `DDPMScheduler` em `diffusers` da Hugging Face implementa as cadeias de Markov direta e reversa
- **NumPyro / PyMC:** Usam MCMC (amostrador NUTS, que aprimora o Metropolis-Hastings) para inferência bayesiana
- **Gymnasium (RL):** A função `step` do ambiente define um processo de decisão de Markov

### Verificando a convergência de cadeias de Markov

```python
import numpy as np

P = np.array([[0.9, 0.1], [0.3, 0.7]])

eigenvalues = np.linalg.eigvals(P)
spectral_gap = 1 - sorted(np.abs(eigenvalues))[-2]
print(f"Eigenvalues: {eigenvalues}")
print(f"Spectral gap: {spectral_gap:.4f}")
print(f"Approximate mixing time: {1/spectral_gap:.1f} steps")
```

O gap espectral informa quão rápido a cadeia esquece seu estado inicial. Um gap de 0.2 significa aproximadamente 5 passos para misturar. Um gap de 0.01 significa aproximadamente 100 passos. Sempre verifique isso antes de rodar simulações longas — uma cadeia que mistura devagar desperdiça computação.

## Entregue

Esta lição produz:
- `outputs/prompt-stochastic-process-advisor.md` -- um prompt que ajuda a identificar qual framework de processo estocástico se aplica a um dado problema

## Conexões

| Conceito | Onde aparece |
|---|---|
| Passeio aleatório | Embeddings de grafo Node2Vec, exploração em RL |
| Cadeia de Markov | Geração de tokens em LLMs, amostragem MCMC |
| Movimento browniano | Processo direto de difusão em DDPM, modelos baseados em EDE |
| Dinâmica de Langevin | Modelos generativos baseados em score, stochastic gradient Langevin dynamics (SGLD) |
| Distribuição estacionária | Alvo de convergência MCMC, PageRank |
| Metropolis-Hastings | Amostragem a posteriori bayesiana, simulated annealing |
| Temperatura | Amostragem em LLM, exploração de Boltzmann em RL, simulated annealing |
| Tempo de mistura | Velocidade de convergência do MCMC, análise de gap espectral |
| Estado absorvente | Token de fim de sequência, estados terminais em RL |
| Balanço detalhado | Garantia de corretude para amostradores MCMC |

Modelos de difusão merecem atenção especial. O DDPM (Ho et al., 2020) define uma cadeia de Markov direta:

```math
q(x_t \mid x_{t-1}) = \mathcal{N}\left(x_t; \sqrt{1-\beta_t} \, x_{t-1}, \beta_t I\right)
```

onde $\beta_t$ é um cronograma de ruído. Após $T$ passos, $x_T$ é aproximadamente $\mathcal{N}(0, I)$. O processo reverso é parametrizado por uma rede neural que prevê o ruído:

```math
p_\theta(x_{t-1} \mid x_t) = \mathcal{N}\left(x_{t-1}; \mu_\theta(x_t, t), \sigma_t^2 I\right)
```

Cada passo da geração é um passo em uma cadeia de Markov aprendida. Entender cadeias de Markov significa entender como e por que modelos de difusão geram dados.

O SGLD (Stochastic Gradient Langevin Dynamics) combina descida de gradiente em mini-batches com ruído de Langevin. Em vez de calcular o gradiente completo, você usa uma estimativa estocástica e adiciona ruído calibrado. Conforme a taxa de aprendizado decai, o SGLD faz a transição de otimização para amostragem — você obtém amostras aproximadas da posteriori bayesiana de graça. Essa é uma das formas mais simples de obter estimativas de incerteza de uma rede neural.

O insight central em todas essas conexões: processos estocásticos não são apenas ferramentas teóricas. Eles são os mecanismos computacionais dentro dos sistemas modernos de IA. Quando você ajusta a temperatura de um LLM, está ajustando uma cadeia de Markov. Quando treina um modelo de difusão, está aprendendo a reverter um processo semelhante ao movimento browniano. Quando executa inferência bayesiana, está construindo uma cadeia que converge para a posteriori.

## Exercícios

1. **Simular 1000 passeios aleatórios de 10000 passos.** Plote a distribuição das posições finais. Verifique se ela é aproximadamente Gaussiana com média 0 e desvio padrão $\sqrt{10000} = 100$.

2. **Construir um gerador de texto usando uma cadeia de Markov.** Treine em um pequeno corpus: para cada palavra, conte as transições para a próxima palavra. Construa a matriz de transição. Gere novas frases amostrando da cadeia.

3. **Implementar simulated annealing** usando Metropolis-Hastings. Comece em temperatura alta (aceite quase tudo) e resfrie gradualmente (aceite apenas melhorias). Use-o para encontrar o mínimo de uma função com muitos mínimos locais.

4. **Comparar a dinâmica de Langevin em diferentes temperaturas.** Amostre de um potencial de poço duplo $U(x) = (x^2 - 1)^2$. Em baixa temperatura, as amostras se agrupam em um poço. Em alta temperatura, espalham-se por ambos. Encontre a temperatura crítica onde a cadeia mistura entre os poços.

5. **Implementar o processo direto de difusão.** Comece com um sinal 1D (ex.: uma onda senoidal). Adicione ruído progressivamente ao longo de 100 passos com um cronograma linear de ruído. Mostre como o sinal se degrada até virar ruído puro. Depois implemente um removedor de ruído simples que reverta o processo (mesmo um ingênuo que apenas subtraia o ruído estimado).

### Dicas

**Exercício 1.** Chame `random_walk_1d(10000, seed=i)` para 1000 sementes e guarde cada posição final. Verifique se a média está próxima de 0, o desvio padrão próximo de 100 e se cerca de 68% das posições finais estão entre -100 e 100.

**Exercício 2.** Conte cada par de palavras e depois divida cada linha pelo seu total para que toda linha some 1. Passe a matriz para `MarkovChain(transition_matrix, state_names)` e chame `simulate`. Verifique que todo par de palavras na sua saída também ocorre no corpus.

**Exercício 3.** Aceite um ponto pior com probabilidade $\exp(-\Delta / T)$ e multiplica $T$ por um fator como 0.99 após cada passo. Teste em uma função cujo mínimo você conhece e confira sua resposta com uma busca em grade fina.

**Exercício 4.** O gradiente é $4x(x^2 - 1)$, então passe isso para `langevin_dynamics(grad_U, x0, dt, temperature, n_steps)`. A barreira em $x = 0$ tem altura 1, então conte com que frequência o sinal de $x$ muda para temperaturas de 0.05 a 1 e procure a temperatura onde a contagem começa a subir rapidamente.

**Exercício 5.** Chame `diffusion_forward(signal, 100)` e calcule $\bar{\alpha}$ no último passo como o produto de $(1 - \beta_t)$. Se $\bar{\alpha}$ estiver longe de 0, o sinal ainda não é ruído puro, então aumente `beta_end`. Teste seu removedor de ruído primeiro com o ruído verdadeiro: então $(x_t - \sqrt{1 - \bar{\alpha}_t} \epsilon)/\sqrt{\bar{\alpha}_t}$ deve devolver o sinal original exatamente.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| Passeio aleatório | "Movimento de cara ou coroa" | Um processo onde a posição muda por incrementos aleatórios a cada passo |
| Propriedade de Markov | "Sem memória" | O futuro depende apenas do estado presente, não do histórico |
| Matriz de transição | "A tabela de probabilidades" | $P[i][j]$ = probabilidade de mover do estado $i$ para o estado $j$ |
| Distribuição estacionária | "A média de longo prazo" | A distribuição $\pi$ onde $\pi P = \pi$ — o equilíbrio da cadeia |
| Movimento browniano | "Tremulação aleatória" | O limite em tempo contínuo de um passeio aleatório, $B(t) \sim \mathcal{N}(0, t)$ |
| Dinâmica de Langevin | "Descida de gradiente com ruído" | Regra de atualização que combina gradiente determinístico e perturbação aleatória |
| MCMC | "Caminhar em direção ao alvo" | Construir uma cadeia de Markov cuja distribuição estacionária é a que você deseja |
| Metropolis-Hastings | "Propor e aceitar/rejeitar" | Algoritmo MCMC que usa razões de aceitação para garantir convergência |
| Temperatura | "O botão de aleatoriedade" | Parâmetro que controla o compromisso entre exploração e aproveitamento |
| Processo de difusão | "Entra ruído, sai ruído" | Direto: adiciona ruído gradualmente. Reverso: remove gradualmente. Gera dados. |

## Leitura complementar

- **Ho, Jain, Abbeel (2020)** -- "Denoising Diffusion Probabilistic Models." O artigo DDPM que iniciou a revolução dos modelos de difusão. Derivação clara das cadeias de Markov direta e reversa.
- **Song & Ermon (2019)** -- "Generative Modeling by Estimating Gradients of the Data Distribution." Abordagem baseada em score usando dinâmica de Langevin para amostragem.
- **Roberts & Rosenthal (2004)** -- "General state space Markov chains and MCMC algorithms." A teoria por trás de quando e por que o MCMC funciona.
- **Norris (1997)** -- "Markov Chains." O livro-texto padrão. Cobre convergência, distribuições estacionárias e tempos de atingimento.
- **Welling & Teh (2011)** -- "Bayesian Learning via Stochastic Gradient Langevin Dynamics." Combina SGD com dinâmica de Langevin para inferência bayesiana escalável.
