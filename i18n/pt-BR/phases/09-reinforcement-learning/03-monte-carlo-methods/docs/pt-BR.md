# Métodos de Monte Carlo — Aprendendo a partir de Episódios Completos

> A programação dinâmica precisa de um modelo. Monte Carlo não precisa de nada além de episódios. Execute a política, observe os retornos, faça a média. A ideia mais simples em RL — e a que desbloqueia tudo o que vem depois.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 9 · 01 (MDPs), Fase 9 · 02 (Programação Dinâmica)
**Tempo:** ~75 minutos

## O problema

A programação dinâmica é elegante, mas assume que você pode consultar $P(s' \mid s, a)$ para cada estado e ação. Quase nada no mundo real funciona assim. Um robô não consegue calcular analiticamente a distribuição sobre pixels da câmera após um torque em uma junta. Um algoritmo de precificação não consegue integrar sobre todas as reações possíveis de clientes. Um LLM não consegue enumerar todas as continuações possíveis após um token.

Você precisa de um método que exija apenas a capacidade de *amostrar* do ambiente. Execute a política. Obtenha uma trajetória `s_0, a_0, r_1, s_1, a_1, r_2, …, s_T`. Use-a para estimar valores. Isso é Monte Carlo.

A mudança de DP para MC é filosoficamente importante: passamos de *modelo conhecido + backup exato* para *rollouts amostrados + retorno médio*. A variância sobe, mas a aplicabilidade explode. Todo algoritmo de RL depois desta lição — TD, Q-learning, REINFORCE, PPO, GRPO — é, no fundo, um estimador de Monte Carlo, às vezes com bootstrapping em camadas acima.

## O conceito

![Monte Carlo: rollout, calcular retornos, fazer média; primeira visita vs toda visita](../assets/monte-carlo.svg)

**A ideia central, em uma linha:** $V^\pi(s) = \mathbb E_\pi[G_t \mid s_t = s] \approx (1/N) \sum_i G^{(i)}(s)$, onde $G^{(i)}(s)$ são os retornos observados após visitas a $s$ sob a política $\pi$.

**MC de primeira visita (*first-visit*) vs toda visita (*every-visit*).** Dado um episódio que visita o estado $s$ várias vezes, o MC de primeira visita conta apenas o retorno a partir da primeira visita; o MC de toda visita conta todas as visitas. O MC de primeira visita é não enviesado (*unbiased*). O MC de toda visita pode ter um leve viés após um número finito de episódios, porque calcula a média de um número aleatório de retornos por episódio e esse número pode se correlacionar com os retornos, mas ambos convergem para $V^\pi(s)$ quando o número de visitas tende ao infinito. O de primeira visita é mais simples de analisar (amostras iid). O de toda visita usa mais dados por episódio e normalmente converge mais rápido na prática.

**Média incremental.** Em vez de armazenar todos os retornos, atualize a média corrente:

```math
V_n(s) = V_{n-1}(s) + (1/n) [G_n - V_{n-1}(s)]
```

Reorganize: $V_{\text{new}} = V_{\text{old}} + \alpha \cdot (\text{target} - V_{\text{old}})$ com $\alpha = 1/n$. Troque $1/n$ por um tamanho de passo constante $\alpha \in (0, 1)$ e você obtém um estimador de MC não estacionário que acompanha mudanças em $\pi$. Esse movimento é todo o salto de MC para TD e para todo algoritmo moderno de RL.

**Exploração agora é um problema.** A DP tocava todo estado por enumeração. O MC só vê os estados que a política visita. Se $\pi$ é determinística, regiões inteiras do espaço de estados nunca são amostradas e suas estimativas de valor permanecem em zero para sempre. Três correções, em ordem histórica:

1. **Inícios exploratórios (*exploring starts*).** Comece cada episódio a partir de um par (s, a) aleatório. Garante cobertura; irrealista na prática (não dá para "reiniciar" um robô em um estado arbitrário).
2. **ε-greedy.** Aja de forma gulosa em relação ao Q atual, mas com probabilidade $\epsilon$ escolha uma ação aleatória. Todos os pares estado-ação são amostrados assintoticamente.
3. **MC off-policy.** Colete dados sob uma política de comportamento $\mu$ e aprenda sobre a política-alvo $\pi$ via *importance sampling*. Alta variância, mas é a ponte para métodos com replay buffer como o DQN.

**Controle de Monte Carlo.** Avaliar → melhorar → avaliar, exatamente como a iteração de política, mas a avaliação é baseada em amostragem:

1. Execute $\pi$, obtenha um episódio.
2. Atualize $Q(s, a)$ a partir dos retornos observados.
3. Torne $\pi$ ε-greedy em relação a $Q$.
4. Repita.

Converge para $Q^{\ast}$ e $\pi^{\ast}$ com probabilidade 1 sob condições brandas (todo par visitado infinitas vezes, $\alpha$ satisfazendo Robbins-Monro).

```figure
epsilon-greedy
```

## Construa na prática

### Passo 1: rollout → lista de (s, a, r)

```python
def rollout(env, policy, max_steps=200):
    trajectory = []
    s = env.reset()
    for _ in range(max_steps):
        a = policy(s)
        s_next, r, done = env.step(s, a)
        trajectory.append((s, a, r))
        s = s_next
        if done:
            break
    return trajectory
```

Sem modelo, apenas `env.reset()` e `env.step(s, a)`. Mesma interface de um ambiente gym, mas simplificada.

### Passo 2: calcular retornos (varredura reversa)

```python
def returns_from(trajectory, gamma):
    returns = []
    G = 0.0
    for _, _, r in reversed(trajectory):
        G = r + gamma * G
        returns.append(G)
    return list(reversed(returns))
```

Uma passada, $O(T)$. A recorrência reversa $G_t = r_{t+1} + \gamma G_{t+1}$ evita somar tudo novamente.

### Passo 3: avaliação de MC de primeira visita

```python
def mc_policy_evaluation(env, policy, episodes, gamma=0.99):
    V = defaultdict(float)
    counts = defaultdict(int)
    for _ in range(episodes):
        trajectory = rollout(env, policy)
        returns = returns_from(trajectory, gamma)
        seen = set()
        for t, ((s, _, _), G) in enumerate(zip(trajectory, returns)):
            if s in seen:
                continue
            seen.add(s)
            counts[s] += 1
            V[s] += (G - V[s]) / counts[s]
    return V
```

Três linhas fazem o trabalho: marcar o estado como visto na primeira visita, incrementar a contagem, atualizar a média corrente.

### Passo 4: controle de MC ε-greedy (on-policy)

```python
def mc_control(env, episodes, gamma=0.99, epsilon=0.1):
    Q = defaultdict(lambda: {a: 0.0 for a in ACTIONS})
    counts = defaultdict(lambda: {a: 0 for a in ACTIONS})

    def policy(s):
        if random() < epsilon:
            return choice(ACTIONS)
        return max(Q[s], key=Q[s].get)

    for _ in range(episodes):
        trajectory = rollout(env, policy)
        returns = returns_from(trajectory, gamma)
        seen = set()
        for (s, a, _), G in zip(trajectory, returns):
            if (s, a) in seen:
                continue
            seen.add((s, a))
            counts[s][a] += 1
            Q[s][a] += (G - Q[s][a]) / counts[s][a]
    return Q, policy
```

### Passo 5: comparar com o padrão-ouro de DP

Sua estimativa de MC para $V^\pi$ deve concordar com o resultado de DP da Lição 02 conforme episódios → ∞. Na prática: 50.000 episódios no GridWorld 4×4 deixam você a `~0.1` da resposta de DP.

## Armadilhas

- **Episódios infinitos.** O MC exige que os episódios *terminem*. Se sua política puder entrar em loop infinito, limite `max_steps` e trate o limite como falha implícita. O GridWorld com política aleatória frequentemente estoura o tempo — isso é normal, apenas garanta que você o contabilize corretamente.
- **Variância.** O MC usa retornos completos. Em episódios longos, a variância é enorme — uma recompensa azarada no final desloca $V(s_0)$ na mesma magnitude. Métodos TD (Lição 04) reduzem isso com bootstrapping.
- **Cobertura de estados.** Um MC guloso em um Q recém-inicializado com empates só tentará uma única ação. Você *precisa* explorar (ε-greedy, inícios exploratórios, UCB).
- **Políticas não estacionárias.** Se $\pi$ muda (como no controle de MC), retornos antigos pertencem a uma política diferente. O MC com α constante lida com isso; o MC com média amostral não.
- **Importance sampling off-policy.** Os pesos $\pi(a \mid s)/\mu(a \mid s)$ se multiplicam ao longo de uma trajetória. A variância explode com o horizonte. Limite com IS ponderado por decisão ou mude para TD.

## Use na prática

O papel dos métodos de Monte Carlo em 2026:

| Caso de uso | Por que MC |
|-------------|------------|
| Jogos de horizonte curto (blackjack, pôquer) | Episódios terminam naturalmente; os retornos são limpos. |
| Avaliação offline de uma política registrada | Média dos retornos descontados sobre trajetórias armazenadas. |
| Monte Carlo Tree Search (AlphaZero) | Rollouts de MC a partir das folhas da árvore guiam a seleção. |
| Avaliação de RL para LLMs | Calcular a recompensa média sobre conclusões amostradas para uma dada política. |
| Estimativa de baseline no PPO | O alvo de vantagem $A_t = G_t - V(s_t)$ usa um $G_t$ de MC. |
| Ensino de RL | Algoritmo mais simples que realmente funciona — remova o bootstrapping para enxergar o núcleo. |

Algoritmos modernos de deep RL (PPO, SAC) interpolam entre MC puro (retornos completos) e TD puro (bootstrap de um passo) via retornos de $n$ passos ou GAE. Ambos os extremos são instâncias do mesmo estimador.

## Entregue

Salve como `outputs/skill-mc-evaluator.md`:

```markdown
---
name: mc-evaluator
description: Evaluate a policy via Monte Carlo rollouts and produce a convergence report with DP-comparison if available.
version: 1.0.0
phase: 9
lesson: 3
tags: [rl, monte-carlo, evaluation]
---

Given an environment (episodic, with reset+step API) and a policy, output:

1. Method. First-visit vs every-visit MC. Reason.
2. Episode budget. Target number, variance diagnostic, expected standard error.
3. Exploration plan. ε schedule (if needed) or exploring starts.
4. Gold-standard comparison. DP-optimal V* if tabular; otherwise a bound from a Q-learning / PPO baseline.
5. Termination check. Max-step cap, timeouts, handling of non-terminating trajectories.

Refuse to run MC on non-episodic tasks without a finite horizon cap. Refuse to report V^π estimates from fewer than 100 episodes per state for tabular tasks. Flag any policy with zero-variance actions as an exploration risk.
```

## Exercícios

1. **Fácil.** Implemente a avaliação de MC de primeira visita da política aleatória uniforme no GridWorld 4×4. Execute 10.000 episódios. Plote $V(0,0)$ em função da contagem de episódios contra a resposta de DP.
2. **Médio.** Implemente o controle de MC ε-greedy com $\epsilon \in \lbrace 0.01, 0.1, 0.3 \rbrace$. Compare o retorno médio após 20.000 episódios. Como é o formato da curva? Onde fica o compromisso entre viés e variância?
3. **Difícil.** Implemente MC *off-policy* com importance sampling: colete dados sob a política aleatória uniforme $\mu$ e estime $V^\pi$ para a política ótima determinística $\pi$. Compare IS simples vs IS por decisão vs IS ponderado. Qual tem menor variância?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Monte Carlo | "Amostragem aleatória" | Estimar esperanças calculando a média sobre amostras iid da distribuição. |
| Retorno $G_t$ | "Recompensa futura" | Soma das recompensas descontadas do passo $t$ até o fim do episódio: $\sum_{k\ge 0} \gamma^k r_{t+k+1}$. |
| MC de primeira visita | "Contar cada estado uma vez" | Apenas a primeira visita em um episódio contribui para a estimativa de valor. |
| MC de toda visita | "Usar todas as visitas" | Toda visita contribui; levemente enviesado para amostras finitas, consistente no limite e mais eficiente em amostras. |
| ε-greedy | "Ruído de exploração" | Escolhe a ação gulosa com prob $1-\epsilon$; ação aleatória com prob $\epsilon$. |
| Importance sampling | "Corrigir amostragem da distribuição errada" | Reponderar retornos pelos produtos $\pi(a \mid s)/\mu(a \mid s)$ para estimar $V^\pi$ a partir de dados de $\mu$. |
| On-policy | "Aprender com meus próprios dados" | Política-alvo = política de comportamento. MC clássico, PPO, SARSA. |
| Off-policy | "Aprender com dados de outra política" | Política-alvo ≠ política de comportamento. MC com importance sampling, Q-learning, DQN. |

## Leitura adicional

- [Sutton & Barto (2018). Ch. 5 — Monte Carlo Methods](http://incompleteideas.net/book/RLbook2020.pdf) — o tratamento canônico.
- [Singh & Sutton (1996). Reinforcement Learning with Replacing Eligibility Traces](https://link.springer.com/article/10.1007/BF00114726) — análise de primeira visita vs toda visita.
- [Precup, Sutton, Singh (2000). Eligibility Traces for Off-Policy Policy Evaluation](http://incompleteideas.net/papers/PSS-00.pdf) — MC off-policy e controle de variância.
- [Mahmood et al. (2014). Weighted Importance Sampling for Off-Policy Learning](https://arxiv.org/abs/1404.6362) — estimadores modernos de IS com baixa variância.
- [Tesauro (1995). TD-Gammon, A Self-Teaching Backgammon Program](https://dl.acm.org/doi/10.1145/203330.203343) — a primeira demonstração empírica em larga escala de self-play com MC/TD convergindo para nível sobre-humano; precursor conceitual de todas as lições na segunda metade desta fase.
