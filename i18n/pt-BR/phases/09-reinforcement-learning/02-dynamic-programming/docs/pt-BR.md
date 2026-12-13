# Programação Dinâmica — Iteração de Política e Iteração de Valor

> Programação dinâmica é RL com trapaça. Você já conhece as funções de transição e de recompensa; basta iterar a equação de Bellman até que $V$ ou $\pi$ parem de se mover. É a referência que todo método baseado em amostragem tenta alcançar.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 9 · 01 (MDPs)
**Tempo:** ~75 minutos

## O problema

Você tem um MDP com um modelo conhecido: pode consultar $P(s' \mid s, a)$ e $R(s, a, s')$ para qualquer par estado-ação. Um gerente de estoque conhece a distribuição de demanda. Um jogo de tabuleiro tem transições determinísticas. Um gridworld tem quatro linhas de Python. Você tem um *modelo*.

O RL livre de modelo (*model-free RL* — Q-learning, PPO, REINFORCE) foi inventado para o caso em que você não tem um modelo — você só consegue amostrar do ambiente. Mas, quando você tem um, existem métodos mais rápidos e melhores: programação dinâmica. Bellman os projetou em 1957. Eles ainda definem a corretude: quando as pessoas dizem "política ótima para este MDP", querem dizer a política que a programação dinâmica retornaria.

Você precisa deles em 2026 por três motivos. Primeiro, todo ambiente tabular na pesquisa em RL (GridWorld, FrozenLake, CliffWalking) é resolvido com DP para produzir a política padrão-ouro. Segundo, valores exatos permitem *depurar* métodos de amostragem: se a estimativa do Q-learning para $V^{\ast}(s_0)$ discorda da resposta de DP em 30%, o seu Q-learning tem um bug. Terceiro, métodos modernos de offline RL e planejamento (MCTS, a busca do AlphaZero, RL baseado em modelo na Fase 9 · 10) iteram um backup de Bellman sobre um modelo aprendido ou fornecido.

## O conceito

![Iteração de política e iteração de valor, lado a lado](../assets/dp.svg)

**Dois algoritmos, ambos baseados em iteração de ponto fixo sobre Bellman.**

**Iteração de política (*policy iteration*).** Alterna dois passos até a política parar de mudar.

1. *Avaliação:* dada a política $\pi$, calcule $V^\pi$ aplicando repetidamente $V(s) \leftarrow \sum_a \pi(a \mid s) \sum_{s',r} P(s',r \mid s,a) [r + \gamma V(s')]$ até convergir.
2. *Melhoria:* dado $V^\pi$, torne $\pi$ gulosa (*greedy*) em relação a $V^\pi$: $\pi(s) \leftarrow \arg\max_a \sum_{s',r} P(s',r \mid s,a) [r + \gamma V(s')]$.

A convergência é garantida porque (a) cada passo de melhoria ou mantém $\pi$ igual ou aumenta estritamente $V^\pi$ para algum estado, e (b) o espaço de políticas determinísticas é finito. Normalmente converge em ~5–20 iterações externas, mesmo para espaços de estados grandes.

**Iteração de valor (*value iteration*).** Colapsa avaliação e melhoria em uma única varredura. Aplique a equação de *otimalidade* de Bellman:

```math
V(s) \leftarrow \max_a \sum_{s',r} P(s',r \mid s,a) [r + \gamma V(s')]
```

Repita até $\max_s \lvert V_{\text{new}}(s) - V(s) \rvert < \epsilon$. Extraia a política ao final escolhendo a ação gulosa. É estritamente mais rápida por iteração — sem loop interno de avaliação — mas normalmente precisa de mais iterações para convergir.

**Iteração de política generalizada (GPI).** A visão unificadora. Função de valor e política ficam presas em um loop mútuo de melhoria; qualquer método que leve ambas à consistência mútua (iteração de valor assíncrona, iteração de política modificada, Q-learning, actor-critic, PPO) é uma instância de GPI.

**Por que $\gamma < 1$ importa.** O operador de Bellman é uma $\gamma$-contração na norma do supremo: $\lVert T V - T V' \rVert_\infty \le \gamma \lVert V - V' \rVert_\infty$. Contração implica ponto fixo único e convergência geométrica. Remova $\gamma < 1$ e você perde a garantia — precisará de um horizonte finito ou de um estado terminal absorvente.

```figure
value-iteration-gamma
```

## Construa na prática

### Passo 1: construir o modelo de MDP do GridWorld

Use o mesmo GridWorld 4×4 da Lição 01. Adicionamos uma variante estocástica: com probabilidade `0.1`, o agente escorrega para uma direção perpendicular aleatória.

```python
SLIP = 0.1

def transitions(state, action):
    if state == TERMINAL:
        return [(state, 0.0, 1.0)]
    outcomes = []
    for direction, prob in action_probs(action):
        outcomes.append((apply_move(state, direction), -1.0, prob))
    return outcomes
```

`transitions(s, a)` retorna uma lista de `(s', r, p)`. Esse é o modelo inteiro.

### Passo 2: avaliação de política

Dada uma política `π(s) = {action: prob}`, itere a equação de Bellman até $V$ parar de se mover:

```python
def policy_evaluation(policy, gamma=0.99, tol=1e-6):
    V = {s: 0.0 for s in states()}
    while True:
        delta = 0.0
        for s in states():
            v = sum(pi_a * sum(p * (r + gamma * V[s_prime])
                              for s_prime, r, p in transitions(s, a))
                   for a, pi_a in policy(s).items())
            delta = max(delta, abs(v - V[s]))
            V[s] = v
        if delta < tol:
            return V
```

### Passo 3: melhoria de política

Substitua $\pi$ pela política gulosa em relação a $V$. Se $\pi$ não mudou, retorne — estamos no ótimo.

```python
def policy_improvement(V, gamma=0.99):
    new_policy = {}
    for s in states():
        best_a = max(
            ACTIONS,
            key=lambda a: sum(p * (r + gamma * V[s_prime])
                              for s_prime, r, p in transitions(s, a)),
        )
        new_policy[s] = best_a
    return new_policy
```

### Passo 4: juntar tudo

```python
def policy_iteration(gamma=0.99):
    policy = {s: "up" for s in states()}   # início arbitrário
    for _ in range(100):
        V = policy_evaluation(lambda s: {policy[s]: 1.0}, gamma)
        new_policy = policy_improvement(V, gamma)
        if new_policy == policy:
            return V, policy
        policy = new_policy
```

Convergência típica em 4×4: 4–6 iterações externas. Produz $V^{\ast}(0,0) \approx -6$ e uma política que reduz estritamente a contagem de passos.

### Passo 5: iteração de valor (a versão em um único loop)

```python
def value_iteration(gamma=0.99, tol=1e-6):
    V = {s: 0.0 for s in states()}
    while True:
        delta = 0.0
        for s in states():
            v = max(sum(p * (r + gamma * V[s_prime])
                       for s_prime, r, p in transitions(s, a))
                   for a in ACTIONS)
            delta = max(delta, abs(v - V[s]))
            V[s] = v
        if delta < tol:
            break
    policy = policy_improvement(V, gamma)
    return V, policy
```

Mesmo ponto fixo, menos linhas de código.

## Armadilhas

- **Esquecer de tratar estados terminais.** Se você aplicar Bellman a um estado absorvente, ele ainda escolherá uma "melhor ação" que não muda nada. Proteja com `if s == terminal: V[s] = 0`.
- **Convergência na norma do supremo vs L2.** Use `max |V_new - V|`, não a média. A garantia teórica vale para a norma do supremo.
- **Atualizações in-place vs síncronas.** Atualizar `V[s]` in-place (Gauss-Seidel) converge mais rápido do que um dicionário separado `V_new` (Jacobi). Código de produção usa in-place.
- **Empates na política.** Se duas ações têm o mesmo Q-value, `argmax` pode desempatar de forma diferente a cada iteração, fazendo a verificação de "política estável" oscilar. Use um desempate estável (primeira ação em uma ordem fixa).
- **Explosão do espaço de estados.** DP tem custo $O(\lvert S \rvert \cdot \lvert A \rvert)$ por varredura. Funciona até ~10⁷ estados. Além disso, você precisa de aproximação de funções (Fase 9 · 05 em diante).

## Use na prática

Em 2026, DP é a linha de base de corretude e o loop interno de planejadores:

| Caso de uso | Método |
|-------------|--------|
| Resolver exatamente um MDP tabular pequeno | Iteração de valor (mais simples) ou iteração de política (menos passos externos) |
| Verificar uma implementação de Q-learning / PPO | Comparar com o $V^{\ast}$ ótimo de DP em um ambiente simples |
| RL baseado em modelo (Fase 9 · 10) | Backup de Bellman sobre um modelo de transição aprendido |
| Planejamento no AlphaZero / MuZero | Monte Carlo Tree Search = backup de Bellman assíncrono |
| Offline RL (CQL, IQL) | Q-iteration conservador — DP com penalidade para ações OOD |

Toda vez que alguém diz "a função de valor ótima", quer dizer "o ponto fixo de DP". Quando vir $V^{\ast}$ ou $Q^{\ast}$ em um artigo, imagine esse loop.

## Entregue

Salve como `outputs/skill-dp-solver.md`:

```markdown
---
name: dp-solver
description: Solve a small tabular MDP exactly via policy iteration or value iteration. Report convergence behavior.
version: 1.0.0
phase: 9
lesson: 2
tags: [rl, dynamic-programming, bellman]
---

Given an MDP with a known model, output:

1. Choice. Policy iteration vs value iteration. Reason tied to |S|, |A|, γ.
2. Initialization. V_0, starting policy. Convergence sensitivity.
3. Stopping. Sup-norm tolerance ε. Expected number of sweeps.
4. Verification. V*(s_0) computed exactly. Greedy policy extracted.
5. Use. How this baseline will be used to debug/evaluate sampling-based methods.

Refuse to run DP on state spaces > 10⁷. Refuse to claim convergence without a sup-norm check. Flag any γ ≥ 1 on an infinite-horizon task as a guarantee violation.
```

## Exercícios

1. **Fácil.** Execute a iteração de valor no GridWorld 4×4 com $\gamma \in \lbrace 0.9, 0.99 \rbrace$. Quantas varreduras são necessárias até $\max \lvert \Delta V \rvert < 10^{-6}$? Imprima $V^{\ast}$ como uma grade 4×4.
2. **Médio.** Compare iteração de política vs iteração de valor no GridWorld *estocástico* (probabilidade de escorregar `0.1`). Conte: varreduras, tempo de execução (*wall-clock*) e $V^{\ast}(0,0)$ final. Qual converge mais rápido em iterações? E em tempo real?
3. **Difícil.** Construa a iteração de política modificada: no passo de avaliação, execute apenas $k$ varreduras em vez de ir até a convergência. Plote o erro de $V^{\ast}(0,0)$ vs $k$ para $k \in \lbrace 1, 2, 5, 10, 50 \rbrace$. O que a curva revela sobre o compromisso entre avaliação e melhoria?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Iteração de política | "Algoritmo de DP" | Alternância entre avaliação ($V^\pi$) e melhoria ($\pi$ gulosa em relação a $V^\pi$) até a política parar de mudar. |
| Iteração de valor | "DP mais rápido" | Backup de otimalidade de Bellman aplicado em uma varredura; converge para $V^{\ast}$ geometricamente. |
| Operador de Bellman | "A recursão" | $(T V)(s) = \max_a \sum P (r + \gamma V(s'))$; uma $\gamma$-contração na norma do supremo. |
| Contração | "Por que DP converge" | Qualquer operador $T$ com $\lVert T x - T y \rVert \le \gamma \lVert x - y \rVert$ tem um único ponto fixo. |
| GPI | "Tudo é DP" | Iteração de Política Generalizada: qualquer método que leve $V$ e $\pi$ à consistência mútua. |
| Atualização síncrona | "Estilo Jacobi" | Usa o $V$ antigo durante toda a varredura; fácil de analisar, mas mais lento. |
| Atualização in-place | "Estilo Gauss-Seidel" | Usa $V$ conforme ele é atualizado; converge mais rápido na prática. |

## Leitura adicional

- [Sutton & Barto (2018). Ch. 4 — Dynamic Programming](http://incompleteideas.net/book/RLbook2020.pdf) — a apresentação canônica de iteração de política e iteração de valor.
- [Bertsekas (2019). Reinforcement Learning and Optimal Control](http://www.athenasc.com/rlbook_athena.html) — tratamento rigoroso dos argumentos de mapeamento de contração.
- [Puterman (2005). Markov Decision Processes](https://onlinelibrary.wiley.com/doi/book/10.1002/9780470316887) — iteração de política modificada e sua análise de convergência.
- [Howard (1960). Dynamic Programming and Markov Processes](https://mitpress.mit.edu/9780262582300/dynamic-programming-and-markov-processes/) — o artigo original de iteração de política.
- [Bertsekas & Tsitsiklis (1996). Neuro-Dynamic Programming](http://www.athenasc.com/ndpbook.html) — a ponte entre DP e DP aproximada / deep RL usada por todas as lições seguintes.
