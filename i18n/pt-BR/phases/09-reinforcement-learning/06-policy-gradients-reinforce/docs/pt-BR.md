# Gradiente de Política — REINFORCE do Zero

> Pare de estimar o valor. Parametrize a política diretamente, calcule o gradiente do retorno esperado e suba o morro. Williams (1992) escreveu isso em um único teorema. É por causa dele que existem o PPO, o GRPO e todo loop de RL para LLMs.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 3 · 03 (Backpropagation), Fase 9 · 03 (Monte Carlo), Fase 9 · 04 (Aprendizado TD)
**Tempo:** ~75 minutos

## O problema

Q-learning e DQN parametrizam a função de *valor*. Você escolhe ações por `argmax Q`. Isso funciona bem para ações discretas e estados discretos. Quebra quando as ações são contínuas (como fazer `argmax` sobre um torque de 10 dimensões?) ou quando você quer uma política estocástica (`argmax` é determinístico por construção).

Gradientes de política (*policy gradients*) parametrizam a *política* diretamente. $\pi_\theta(a \mid s)$ é uma rede neural que gera uma distribuição sobre ações. Amostre dela para agir. Calcule o gradiente do retorno esperado em relação a $\theta$. Suba o gradiente. Sem `argmax`. Sem recursão de Bellman. Apenas subida de gradiente em $J(\theta) = \mathbb E_{\pi_\theta}[G]$.

O teorema do REINFORCE (Williams 1992) diz que esse gradiente é computável: $\nabla J(\theta) = \mathbb E_\pi[ G \cdot \nabla_\theta \log \pi_\theta(a \mid s) ]$. Execute um episódio. Calcule o retorno. Multiplique por $\nabla \log \pi_\theta(a \mid s)$ a cada passo. Faça a média. Subida de gradiente. Pronto.

Todo algoritmo de RL para LLMs em 2026 — PPO, DPO, GRPO — é um refinamento do REINFORCE. Dominá-lo na ponta dos dedos é o pré-requisito para o restante desta fase, e para a Fase 10 · 07 (implementação de RLHF) e Fase 10 · 08 (DPO).

## O conceito

![Gradiente de política: política softmax, gradiente de log-π, atualização ponderada pelo retorno](../assets/policy-gradient.svg)

**O teorema do gradiente de política.** Para qualquer política $\pi_\theta$ parametrizada por $\theta$:

```math
\nabla J(\theta) = \mathbb{E}_{\tau \sim \pi_\theta}[ \sum_{t=0}^{T} G_t \cdot \nabla_\theta \log \pi_\theta(a_t \mid s_t) ]
```

onde $G_t = \sum_{k=t}^{T} \gamma^{k-t} r_{k+1}$ é o retorno descontado a partir do passo $t$. A esperança é sobre trajetórias completas $\tau$ amostradas de $\pi_\theta$.

**A prova é curta.** Diferencie $J(\theta) = \sum_\tau P(\tau; \theta) G(\tau)$ sob a esperança. Use $\nabla P(\tau; \theta) = P(\tau; \theta) \nabla \log P(\tau; \theta)$ (o truque da derivada logarítmica, *log-derivative trick*). Fatore $\log P(\tau; \theta) = \sum \log \pi_\theta(a_t \mid s_t) + \text{termos do ambiente que não dependem de } \theta$. Os termos do ambiente desaparecem. Duas linhas de álgebra entregam o teorema.

**Truques de redução de variância.** O REINFORCE puro tem uma variância brutal — os retornos são ruidosos, $\nabla \log \pi$ é ruidoso, e o produto dos dois é muito ruidoso. Duas correções padrão:

1. **Subtração de baseline.** Substitua $G_t$ por $G_t - b(s_t)$ para qualquer baseline $b(s_t)$ que não dependa de $a_t$. É não enviesado porque $\mathbb{E}[b(s_t) \cdot \nabla \log \pi(a_t \mid s_t)] = 0$. Escolha típica: $b(s_t) = \hat{V}(s_t)$ aprendido por um crítico → actor-critic (Lição 07).
2. **Reward-to-go.** Substitua $\sum_t G_t \cdot \nabla \log \pi_\theta(a_t \mid s_t)$ por $\sum_t G_t^{\text{from } t} \cdot \nabla \log \pi_\theta(a_t \mid s_t)$. Apenas retornos futuros importam para uma dada ação — recompensas passadas contribuem com ruído de média zero.

Combinados, você obtém:

```math
\nabla J \approx (1/N) \sum_{i=1}^{N} \sum_{t=0}^{T_i} [ G_t^{(i)} - \hat{V}(s_t^{(i)}) ] \cdot \nabla_\theta \log \pi_\theta(a_t^{(i)} \mid s_t^{(i)})
```

que é o REINFORCE com baseline — o ancestral direto do A2C (Lição 07) e do PPO (Lição 08).

**Parametrização de política softmax.** Para ações discretas, a escolha padrão:

```math
\pi_\theta(a \mid s) = \exp(f_\theta(s, a)) / \sum_{a'} \exp(f_\theta(s, a'))
```

onde $f_\theta$ é qualquer rede neural que gera uma pontuação por ação. O gradiente tem uma forma limpa:

```math
\nabla_\theta \log \pi_\theta(a \mid s) = \nabla_\theta f_\theta(s, a) - \sum_{a'} \pi_\theta(a' \mid s) \nabla_\theta f_\theta(s, a')
```

ou seja, a pontuação da ação tomada menos seu valor esperado sob a política.

**Política gaussiana para ações contínuas.** $\pi_\theta(a \mid s) = N(\mu_\theta(s), \sigma_\theta(s))$. $\nabla \log N(a; \mu, \sigma)$ tem forma fechada. É tudo o que o SAC da Fase 9 · 07 precisa.

```figure
policy-gradient-landscape
```

## Construa na prática

### Passo 1: rede de política softmax

```python
def policy_logits(theta, state_features):
    return [dot(theta[a], state_features) for a in range(N_ACTIONS)]

def softmax(logits):
    m = max(logits)
    exps = [exp(l - m) for l in logits]
    Z = sum(exps)
    return [e / Z for e in exps]
```

Use uma política linear (um vetor de pesos por ação) para um ambiente tabular. Para Atari, troque por uma CNN e mantenha a cabeça softmax.

### Passo 2: amostragem e log-probabilidade

```python
def sample_action(probs, rng):
    x = rng.random()
    cum = 0
    for a, p in enumerate(probs):
        cum += p
        if x <= cum:
            return a
    return len(probs) - 1

def log_prob(probs, a):
    return log(probs[a] + 1e-12)
```

### Passo 3: rollout capturando as log-probs

```python
def rollout(theta, env, rng, gamma):
    trajectory = []
    s = env.reset()
    while not done:
        logits = policy_logits(theta, s)
        probs = softmax(logits)
        a = sample_action(probs, rng)
        s_next, r, done = env.step(s, a)
        trajectory.append((s, a, r, probs))
        s = s_next
    return trajectory
```

### Passo 4: atualização do REINFORCE

```python
def reinforce_step(theta, trajectory, gamma, lr, baseline=0.0):
    returns = compute_returns(trajectory, gamma)
    for (s, a, _, probs), G in zip(trajectory, returns):
        advantage = G - baseline
        grad_log_pi_a = [-p for p in probs]
        grad_log_pi_a[a] += 1.0
        for i in range(N_ACTIONS):
            for j in range(len(s)):
                theta[i][j] += lr * advantage * grad_log_pi_a[i] * s[j]
```

O gradiente $\nabla \log \pi(a \mid s) = e_a - \pi(\cdot \mid s)$ (one-hot de $a$ menos probabilidades) é o coração dos gradientes de política softmax. Grave isso na memória muscular.

### Passo 5: baselines

Uma média móvel de $G$ sobre episódios recentes já é redução de variância suficiente para colocar um GridWorld 4×4 para rodar; leva ~500 episódios para convergir. Evolua o baseline para um $\hat{V}(s)$ aprendido e você obtém actor-critic.

## Armadilhas

- **Explosão de gradientes.** Os retornos podem ser enormes. Sempre normalize $G$ para `~N(0, 1)` no batch antes de multiplicar por $\nabla \log \pi$.
- **Colapso de entropia.** A política converge para uma ação quase determinística cedo demais, para de explorar e fica presa. Correção: adicione um bônus de entropia $\beta \cdot H(\pi(\cdot \mid s))$ ao objetivo.
- **Alta variância.** O REINFORCE puro precisa de milhares de episódios. Um baseline com crítico (Lição 07) ou a região de confiança do TRPO/PPO (Lição 08) é a correção padrão.
- **Ineficiência amostral.** Ser on-policy significa descartar cada transição após uma única atualização. Correções off-policy via importance sampling reaproveitam os dados, ao custo de variância (a razão do PPO é um peso de IS recortado).
- **Gradientes não estacionários.** O mesmo gradiente de 100 episódios atrás usa um $\pi$ antigo. Métodos on-policy atualizam a cada poucos rollouts por esse motivo.
- **Atribuição de crédito.** Sem reward-to-go, recompensas passadas contribuem com ruído. Sempre use reward-to-go.

## Use na prática

Em 2026, o REINFORCE raramente é executado diretamente, mas sua fórmula de gradiente está em toda parte:

| Caso de uso | Método derivado |
|-------------|-----------------|
| Controle contínuo | PPO / SAC com política gaussiana |
| RLHF para LLMs | PPO com penalidade KL, rodando sobre política em nível de token |
| Raciocínio em LLMs (DeepSeek) | GRPO — REINFORCE com baseline relativo ao grupo, sem crítico |
| Multiagente | REINFORCE com crítico centralizado (MADDPG, COMA) |
| Robótica com ações discretas | A2C, A3C, PPO |
| Cenários apenas com preferências | DPO — REINFORCE reescrito como perda de verossimilhança de preferência, sem amostragem |

Quando você lê `loss = -advantage * log_prob` em um script de treinamento de 2026, isso é REINFORCE com baseline. Artigos inteiros (DPO, GRPO, RLOO) são truques de redução de variância sobre essa única linha.

## Entregue

Salve como `outputs/skill-policy-gradient-trainer.md`:

```markdown
---
name: policy-gradient-trainer
description: Produce a REINFORCE / actor-critic / PPO training config for a given task and diagnose variance issues.
version: 1.0.0
phase: 9
lesson: 6
tags: [rl, policy-gradient, reinforce]
---

Given an environment (discrete / continuous actions, horizon, reward stats), output:

1. Policy head. Softmax (discrete) or Gaussian (continuous) with parameter counts.
2. Baseline. None (vanilla), running mean, learned `V̂(s)`, or A2C critic.
3. Variance controls. Reward-to-go on by default, return normalization, gradient clip value.
4. Entropy bonus. Coefficient β and decay schedule.
5. Batch size. Episodes per update; on-policy data freshness contract.

Refuse REINFORCE-no-baseline on horizons > 500 steps. Refuse continuous-action control with a softmax head. Flag any run with `β = 0` and observed policy entropy < 0.1 as entropy-collapsed.
```

## Exercícios

1. **Fácil.** Implemente o REINFORCE no GridWorld 4×4 com uma política softmax linear. Treine por 1.000 episódios sem baseline. Plote a curva de aprendizado; meça a variância (desvio padrão dos retornos).
2. **Médio.** Adicione um baseline de média móvel. Treine novamente. Compare a eficiência amostral e a variância com a execução pura. Em quanto o baseline reduz os passos até a convergência?
3. **Difícil.** Adicione um bônus de entropia $\beta \cdot H(\pi)$. Varra $\beta \in \lbrace 0, 0.01, 0.1, 1.0 \rbrace$. Plote o retorno final e a entropia da política. Onde está o ponto ideal nesta tarefa?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Gradiente de política | "Treinar a política diretamente" | $\nabla J(\theta) = \mathbb{E}[G \cdot \nabla \log \pi_\theta(a \mid s)]$; derivado do truque da derivada logarítmica. |
| REINFORCE | "O algoritmo original de PG" | Williams (1992); retornos de Monte Carlo multiplicados pelo gradiente da log-política. |
| Truque da derivada logarítmica | "Estimador de função escore" | $\nabla P(\tau;\theta) = P(\tau;\theta) \cdot \nabla \log P(\tau;\theta)$; torna tratáveis os gradientes de esperanças. |
| Baseline | "Redução de variância" | Qualquer $b(s)$ subtraído de $G$; não enviesado porque $\mathbb{E}[b \cdot \nabla \log \pi] = 0$. |
| Reward-to-go | "Só retornos futuros contam" | $G_t^{\text{from } t}$ em vez do $G_0$ completo; correto e de menor variância. |
| Bônus de entropia | "Incentivar exploração" | O termo $+\beta \cdot H(\pi(\cdot \mid s))$ impede que a política entre em colapso. |
| On-policy | "Treinar no que acabou de ver" | A esperança do gradiente é em relação à política atual — não pode reutilizar dados antigos diretamente. |
| Vantagem (*advantage*) | "Quanto melhor que a média" | $A(s, a) = G(s, a) - V(s)$; a quantidade com sinal que o REINFORCE com baseline multiplica. |

## Leitura adicional

- [Williams (1992). Simple Statistical Gradient-Following Algorithms for Connectionist Reinforcement Learning](https://link.springer.com/article/10.1007/BF00992696) — o artigo original do REINFORCE.
- [Sutton et al. (2000). Policy Gradient Methods for Reinforcement Learning with Function Approximation](https://papers.nips.cc/paper_files/paper/1999/hash/464d828b85b0bed98e80ade0a5c43b0f-Abstract.html) — o teorema moderno do gradiente de política com aproximação de funções.
- [Sutton & Barto (2018). Ch. 13 — Policy Gradient Methods](http://incompleteideas.net/book/RLbook2020.pdf) — apresentação em livro-texto.
- [OpenAI Spinning Up — VPG / REINFORCE](https://spinningup.openai.com/en/latest/algorithms/vpg.html) — exposição pedagógica clara com código PyTorch.
- [Peters & Schaal (2008). Reinforcement Learning of Motor Skills with Policy Gradients](https://homes.cs.washington.edu/~todorov/courses/amath579/reading/PolicyGradient.pdf) — redução de variância e a visão de gradiente natural que conecta o REINFORCE à família de região de confiança (TRPO, PPO).
