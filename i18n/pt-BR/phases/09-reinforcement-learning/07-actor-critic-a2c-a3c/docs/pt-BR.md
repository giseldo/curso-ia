# Actor-Critic — A2C e A3C

> O REINFORCE é ruidoso. Adicione um crítico que aprende $\hat{V}(s)$, subtraia-o do retorno e você obtém uma vantagem que tem a mesma esperança, mas variância muito menor. Isso é actor-critic. O A2C executa de forma síncrona; o A3C executa entre threads. Ambos são o modelo mental para todo método moderno de deep RL.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 9 · 04 (Aprendizado TD), Fase 9 · 06 (REINFORCE)
**Tempo:** ~75 minutos

## O problema

O REINFORCE puro funciona, mas sua variância é terrível. Os retornos de Monte Carlo $G_t$ podem oscilar por um fator de 10 entre episódios. Multiplicar esse ruído por $\nabla \log \pi$ e tirar a média produz um estimador de gradiente que leva milhares de episódios para mover a política a mesma distância que você percorreria com muito menos atualizações de DQN.

A variância vem do uso de retornos brutos. Se você subtrair um baseline $b(s_t)$ — qualquer função do estado, incluindo um valor aprendido — a esperança permanece inalterada e a variância cai. O melhor baseline tratável é $\hat{V}(s_t)$. Agora a quantidade que multiplica $\nabla \log \pi$ é a *vantagem* (*advantage*):

```math
A(s, a) = G - \hat{V}(s)
```

Uma ação é boa se produziu retorno acima da média; ruim se ficou abaixo. O REINFORCE com um crítico aprendido é *actor-critic*. O crítico fornece ao ator um professor de baixa variância. Essa é a base de todo método profundo de política após 2015 (A2C, A3C, PPO, SAC, IMPALA).

## O conceito

![Actor-critic: rede de política mais rede de valor, resíduo TD como vantagem](../assets/actor-critic.svg)

**Duas redes, uma perda compartilhada:**

- **Ator** $\pi_\theta(a \mid s)$: a política. Amostrada para agir. Treinada com gradiente de política.
- **Crítico** $V_\phi(s)$: estima o retorno esperado a partir do estado. Treinado para minimizar $(V_\phi(s) - \text{target})^2$.

**A vantagem.** Duas formas padrão:

- *Vantagem MC:* $A_t = G_t - V_\phi(s_t)$. Não enviesada, maior variância.
- *Vantagem TD:* $A_t = r_{t+1} + \gamma V_\phi(s_{t+1}) - V_\phi(s_t)$. Enviesada (usa $V_\phi$), variância muito menor. Também chamada de *resíduo TD* $\delta_t$.

**Vantagem de n passos.** Interpole entre as duas:

```math
A_t^{(n)} = r_{t+1} + \gamma r_{t+2} + \ldots + \gamma^{n-1} r_{t+n} + \gamma^n V_\phi(s_{t+n}) - V_\phi(s_t)
```

$n = 1$ é TD puro. $n = \infty$ é MC. A maioria das implementações usa $n = 5$ para Atari, $n = 2048$ para PPO no MuJoCo.

**Generalized Advantage Estimation (GAE).** Schulman et al. (2016) propuseram uma média exponencialmente ponderada sobre todas as vantagens de n passos:

```math
A_t^{\text{GAE}} = \sum_{l=0}^{\infty} (\gamma \lambda)^l \delta_{t+l}
```

com $\lambda \in [0, 1]$. $\lambda = 0$ é TD (baixa variância, alto viés). $\lambda = 1$ é MC (alta variância, sem viés). $\lambda = 0.95$ é o padrão de 2026 — ajuste até que o seletor de viés/variância esteja onde você deseja.

**A2C: synchronous advantage actor-critic.** Colete $T$ passos em $N$ ambientes paralelos. Calcule as vantagens para cada passo. Atualize ator e crítico no batch combinado. Repita. O irmão mais simples e mais escalável do A3C.

**A3C: asynchronous advantage actor-critic.** Mnih et al. (2016). Crie $N$ threads trabalhadoras, cada uma rodando um ambiente. Cada worker calcula gradientes localmente em seu próprio rollout e os aplica de forma assíncrona a um servidor de parâmetros compartilhado. Não precisa de replay buffer — os workers se descorrelacionam executando trajetórias diferentes. O A3C provou que era possível treinar em CPUs em escala. Em 2026, o A2C baseado em GPU (ambientes paralelos em batch) domina porque GPUs querem batches grandes.

**A perda combinada.**

```math
L(\theta, \phi) = -\mathbb{E}[ A_t \cdot \log \pi_\theta(a_t \mid s_t) ] + c_v \cdot \mathbb{E}[(V_\phi(s_t) - G_t)^2] - c_e \cdot \mathbb{E}[H(\pi_\theta(\cdot \mid s_t))]
```

Três termos: perda do gradiente de política, regressão de valor, bônus de entropia. `c_v ~ 0.5`, `c_e ~ 0.01` são pontos de partida canônicos.

```figure
actor-critic
```

## Construa na prática

### Passo 1: um crítico

Crítico linear $V_\phi(s) = w \cdot \text{features}(s)$ atualizado com MSE:

```python
def critic_update(w, x, target, lr):
    v_hat = dot(w, x)
    err = target - v_hat
    for j in range(len(w)):
        w[j] += lr * err * x[j]
    return v_hat
```

Em um ambiente tabular, o crítico converge em algumas centenas de episódios. No Atari, substitua o crítico linear por um tronco CNN compartilhado + cabeça de valor.

### Passo 2: vantagem de n passos

Dado um rollout de comprimento $T$ e um $V(s_T)$ final com bootstrapping:

```python
def compute_advantages(rewards, values, gamma=0.99, lam=0.95, last_value=0.0):
    advantages = [0.0] * len(rewards)
    gae = 0.0
    for t in reversed(range(len(rewards))):
        next_v = values[t + 1] if t + 1 < len(values) else last_value
        delta = rewards[t] + gamma * next_v - values[t]
        gae = delta + gamma * lam * gae
        advantages[t] = gae
    returns = [a + v for a, v in zip(advantages, values)]
    return advantages, returns
```

`returns` é o alvo do crítico. `advantages` é o que multiplica $\nabla \log \pi$.

### Passo 3: atualização combinada

```python
for step_i, (x, a, _r, probs) in enumerate(traj):
    adv = advantages[step_i]
    target_v = returns[step_i]

    # crítico
    critic_update(w, x, target_v, lr_v)

    # ator
    for i in range(N_ACTIONS):
        grad_logpi = (1.0 if i == a else 0.0) - probs[i]
        for j in range(N_FEAT):
            theta[i][j] += lr_a * adv * grad_logpi * x[j]
```

On-policy, um rollout por atualização, taxas de aprendizado separadas para ator e crítico.

### Passo 4: paralelização (A3C vs A2C)

- **A3C:** suba $N$ threads. Cada uma roda seu próprio ambiente e sua própria passagem direta. Periodicamente envie atualizações de gradiente para um mestre compartilhado. Sem travas (*locks*) no mestre — condições de corrida são aceitáveis, apenas adicionam ruído.
- **A2C:** rode $N$ instâncias de ambiente em um único processo, empilhe observações em um batch `[N, obs_dim]`, faça forward pass em batch e backward pass em batch. Maior utilização de GPU, determinístico, mais fácil de raciocinar sobre. O padrão em 2026.

Nosso código didático é single-thread para clareza; reescrever para A2C em batch leva três linhas de numpy.

## Armadilhas

- **Viés do crítico antes do gradiente do ator.** Se o crítico é aleatório, seu baseline não é informativo e você está treinando em ruído puro. Aqueça o crítico por algumas centenas de passos antes de ligar o gradiente de política, ou use uma taxa de aprendizado baixa para o ator.
- **Normalização de vantagem.** Normalize as vantagens para média zero e desvio padrão unitário por batch. Estabiliza o treinamento massivamente a custo quase zero.
- **Tronco compartilhado.** Use um extrator de features compartilhado para ator e crítico em entradas de imagem. Cabeças separadas. As features compartilhadas se beneficiam de ambas as perdas.
- **Contrato on-policy.** O A2C reutiliza os dados por exatamente uma atualização. Mais do que isso e seu gradiente fica enviesado (a correção por importance sampling é o que o PPO adiciona).
- **Colapso de entropia.** Sem $c_e > 0$, a política fica quase determinística em algumas centenas de atualizações e para de explorar.
- **Escala da recompensa.** As magnitudes da vantagem dependem da escala da recompensa. Normalize recompensas (por exemplo, dividindo pelo desvio padrão corrente) para manter magnitudes de gradiente consistentes entre tarefas.

## Use na prática

A2C/A3C raramente são a escolha final em 2026, mas são a arquitetura que tudo o que vem depois refina:

| Método | Relação com o A2C |
|--------|-------------------|
| PPO | A2C + razão de importância recortada para atualizações em múltiplas épocas |
| IMPALA | A3C + correção off-policy V-trace |
| SAC (Fase 9 · 07) | A2C off-policy com um crítico de valor suave (*soft-value*) |
| GRPO (Fase 9 · 12) | A2C sem o crítico — vantagem relativa ao grupo |
| DPO | A2C colapsado em uma perda de ranqueamento de preferência, sem amostragem |
| AlphaStar / OpenAI Five | A2C com treinamento em liga + pré-treinamento por imitação |

Se você vir "advantage" em um artigo de 2026, pense em actor-critic.

## Entregue

Salve como `outputs/skill-actor-critic-trainer.md`:

```markdown
---
name: actor-critic-trainer
description: Produce an A2C / A3C / GAE configuration for a given environment, with advantage estimation and loss weights specified.
version: 1.0.0
phase: 9
lesson: 7
tags: [rl, actor-critic, gae]
---

Given an environment and compute budget, output:

1. Parallelism. A2C (GPU batched) vs A3C (CPU async) and the number of workers.
2. Rollout length T. Steps per env per update.
3. Advantage estimator. n-step or GAE(λ); specify λ.
4. Loss weights. `c_v` (value), `c_e` (entropy), gradient clip.
5. Learning rates. Actor and critic (separate if using).

Refuse single-worker A2C on environments with horizon > 1000 (too on-policy, too slow). Refuse to ship without advantage normalization. Flag any run with `c_e = 0` and observed entropy < 0.1 as entropy-collapsed.
```

## Exercícios

1. **Fácil.** Treine actor-critic com vantagem MC $(G_t - V(s_t))$ no GridWorld 4×4. Compare a eficiência amostral com o REINFORCE com baseline de média móvel da Lição 06.
2. **Médio.** Mude para a vantagem de resíduo TD $(r + \gamma V(s') - V(s))$. Meça a variância dos batches de vantagem. Em quanto ela cai?
3. **Difícil.** Implemente GAE(λ). Varra $\lambda \in \lbrace 0, 0.5, 0.9, 0.95, 1.0 \rbrace$. Plote o retorno final vs eficiência amostral. Onde está o ponto ideal entre viés e variância para esta tarefa?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Ator | "A rede de política" | $\pi_\theta(a \mid s)$, atualizada por gradiente de política. |
| Crítico | "A rede de valor" | $V_\phi(s)$, atualizada por regressão MSE para retornos / alvos de TD. |
| Vantagem (*advantage*) | "Quanto melhor que a média" | $A(s, a) = Q(s, a) - V(s)$ ou seus estimadores. Multiplicador de $\nabla \log \pi$. |
| Resíduo TD | "δ" | $\delta_t = r + \gamma V(s') - V(s)$; estimativa de vantagem de um passo. |
| GAE | "O botão de interpolação" | Soma exponencialmente ponderada de vantagens de n passos, parametrizada por $\lambda$. |
| A2C | "Actor-critic síncrono" | Em batch entre ambientes; um passo de gradiente por rollout. |
| A3C | "Actor-critic assíncrono" | Threads trabalhadoras enviam gradientes para um servidor de parâmetros compartilhado. Artigo original; menos comum em 2026. |
| Bootstrap | "Usar V no horizonte" | Truncar o rollout, adicionar $\gamma^n V(s_{t+n})$ para fechar a soma. |

## Leitura adicional

- [Mnih et al. (2016). Asynchronous Methods for Deep Reinforcement Learning](https://arxiv.org/abs/1602.01783) — A3C, o artigo original de actor-critic assíncrono.
- [Schulman et al. (2016). High-Dimensional Continuous Control Using Generalized Advantage Estimation](https://arxiv.org/abs/1506.02438) — GAE.
- [Sutton & Barto (2018). Ch. 13 — Actor-Critic Methods](http://incompleteideas.net/book/RLbook2020.pdf) — fundamentos; combine com o Cap. 9 sobre aproximação de funções quando o crítico for uma rede neural.
- [Espeholt et al. (2018). IMPALA](https://arxiv.org/abs/1802.01561) — actor-critic distribuído escalável com correção off-policy V-trace.
- [OpenAI Baselines / Stable-Baselines3](https://stable-baselines3.readthedocs.io/) — implementações de produção de A2C/PPO que valem a leitura.
- [Konda & Tsitsiklis (2000). Actor-Critic Algorithms](https://papers.nips.cc/paper/1786-actor-critic-algorithms) — o resultado fundamental de convergência para a decomposição actor-critic em duas escalas de tempo.
