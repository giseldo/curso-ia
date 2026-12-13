# Diferença Temporal — Q-Learning e SARSA

> Monte Carlo espera até o episódio terminar. TD atualiza após cada passo fazendo bootstrapping da próxima estimativa de valor. O Q-learning é off-policy e otimista; o SARSA é on-policy e cauteloso. Ambos têm uma linha de código. Ambos sustentam todo método de deep RL nesta fase.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 9 · 01 (MDPs), Fase 9 · 02 (Programação Dinâmica), Fase 9 · 03 (Monte Carlo)
**Tempo:** ~75 minutos

## O problema

Monte Carlo funciona, mas tem duas exigências caras. Precisa de episódios que terminem e só atualiza depois que o retorno final chega. Se seu episódio tem 1.000 passos, o MC espera 1.000 passos para atualizar qualquer coisa. Tem alta variância, baixo viés e é lento na prática.

A programação dinâmica tem o perfil oposto — backups com bootstrapping e variância zero — mas exige um modelo conhecido.

O aprendizado por diferença temporal (TD) fica no meio do caminho. A partir de uma única transição $(s, a, r, s')$, forme um alvo de um passo $r + \gamma V(s')$ e empurre $V(s)$ nessa direção. Sem modelo. Sem episódios completos. Há viés por usar um $V$ aproximado do lado direito, mas variância drasticamente menor que a do MC e atualizações online desde o primeiro passo.

Esse é o pivô em torno do qual gira todo o RL moderno — DQN, A2C, PPO, SAC. O restante da Fase 9 consiste em camadas de aproximação de funções e truques construídos sobre a atualização de TD de um passo que você escreverá nesta lição.

## O conceito

![Q-learning vs SARSA: max off-policy vs Q(s', a') on-policy](../assets/td.svg)

**A atualização TD(0) para V:**

```math
V(s) \leftarrow V(s) + \alpha [r + \gamma V(s') - V(s)]
```

A quantidade entre colchetes é o erro de TD $\delta = r + \gamma V(s') - V(s)$. É o análogo online de $G_t - V(s_t)$ no MC. A convergência exige que $\alpha$ satisfaça Robbins-Monro ($\sum \alpha = \infty$, $\sum \alpha^2 < \infty$) e que todos os estados sejam visitados infinitas vezes.

**Q-learning.** Um método de TD off-policy para controle:

```math
Q(s, a) \leftarrow Q(s, a) + \alpha [r + \gamma \max_{a'} Q(s', a') - Q(s, a)]
```

O `max` assume que a política *gulosa* será seguida de $s'$ em diante, independentemente da ação que o agente realmente tome. Esse desacoplamento faz o Q-learning aprender $Q^{\ast}$ enquanto o agente explora via ε-greedy. Mnih et al. (2015) converteram isso em deep Q-learning no Atari (Lição 05).

**SARSA.** Um método de TD on-policy:

```math
Q(s, a) \leftarrow Q(s, a) + \alpha [r + \gamma Q(s', a') - Q(s, a)]
```

O nome vem da tupla $(s, a, r, s', a')$. O SARSA usa a ação $a'$ que o agente *realmente* toma em seguida, não o `argmax` guloso. Converge para $Q^\pi$ para qualquer política ε-greedy $\pi$ que esteja executando, a qual, no limite $\epsilon \to 0$, se torna $Q^{\ast}$.

**A diferença no cliff-walking.** Na tarefa clássica do penhasco (*cliff-walking*, cair do penhasco = recompensa -100), o Q-learning aprende o caminho ótimo rente à borda do penhasco, mas ocasionalmente sofre a penalidade durante a exploração. O SARSA aprende um caminho mais seguro a um passo de distância do penhasco, pois incorpora o ruído de exploração em seu Q-value. Com treinamento, ambos chegam ao ótimo quando $\epsilon \to 0$. Na prática isso importa: quando há exploração acontecendo em produção, o comportamento do SARSA é mais conservador.

**Expected SARSA.** Substitua $Q(s', a')$ pelo seu valor esperado sob $\pi$:

```math
Q(s, a) \leftarrow Q(s, a) + \alpha [r + \gamma \sum_{a'} \pi(a' \mid s') Q(s', a') - Q(s, a)]
```

Menor variância que o SARSA (sem amostragem de $a'$), mesmo alvo on-policy. Frequentemente é o padrão em livros-texto modernos.

**TD de n passos e TD(λ).** Interpolam entre TD(0) e MC esperando $n$ passos antes de fazer bootstrapping. $n=1$ é TD, $n=\infty$ é MC. TD(λ) faz a média sobre todos os $n$ com pesos geométricos $(1-\lambda)\lambda^{n-1}$. A maioria dos métodos de deep RL usa $n$ entre 3 e 20.

```figure
qlearning-gridworld
```

## Construa na prática

### Passo 1: SARSA com política ε-greedy

```python
def sarsa(env, episodes, alpha=0.1, gamma=0.99, epsilon=0.1):
    Q = defaultdict(lambda: {a: 0.0 for a in ACTIONS})

    def choose(s):
        if random() < epsilon:
            return choice(ACTIONS)
        return max(Q[s], key=Q[s].get)

    for _ in range(episodes):
        s = env.reset()
        a = choose(s)
        while True:
            s_next, r, done = env.step(s, a)
            a_next = choose(s_next) if not done else None
            target = r + (gamma * Q[s_next][a_next] if not done else 0.0)
            Q[s][a] += alpha * (target - Q[s][a])
            if done:
                break
            s, a = s_next, a_next
    return Q
```

Oito linhas. A *única* diferença em relação ao Q-learning é a linha do `target`.

### Passo 2: Q-learning

```python
def q_learning(env, episodes, alpha=0.1, gamma=0.99, epsilon=0.1):
    Q = defaultdict(lambda: {a: 0.0 for a in ACTIONS})
    for _ in range(episodes):
        s = env.reset()
        while True:
            a = choose(s, Q, epsilon)
            s_next, r, done = env.step(s, a)
            target = r + (gamma * max(Q[s_next].values()) if not done else 0.0)
            Q[s][a] += alpha * (target - Q[s][a])
            if done:
                break
            s = s_next
    return Q
```

O `max` desacopla o alvo do comportamento. Esse único símbolo é a diferença entre on-policy e off-policy.

### Passo 3: curvas de aprendizado

Acompanhe o retorno médio a cada 100 episódios. O Q-learning converge mais rápido no GridWorld determinístico simples; o SARSA é mais conservador no cliff-walking. No GridWorld 4×4 em `code/main.py`, ambos ficam próximos do ótimo após ~2.000 episódios com $\alpha=0.1, \epsilon=0.1$.

### Passo 4: comparar com a verdade de DP

Execute a iteração de valor (Lição 02) para obter $Q^{\ast}$. Verifique $\max_{s,a} \lvert Q_{\text{learned}}(s,a) - Q^{\ast}(s,a) \rvert$. Um agente de TD tabular saudável chega a `~0.5` no GridWorld 4×4 após 10.000 episódios.

## Armadilhas

- **Valores iniciais de Q importam.** Inicialização otimista ($Q = 0$ para uma tarefa com recompensa negativa) incentiva exploração. Inicialização pessimista pode prender uma política gulosa para sempre.
- **Agenda de α.** Um $\alpha$ constante funciona bem para problemas não estacionários. Decair $\alpha_n = 1/n$ dá convergência na teoria, mas é lento demais na prática — mantenha $\alpha$ em `[0.05, 0.3]` e monitore a curva de aprendizado.
- **Agenda de ε.** Comece alto ($\epsilon=1.0$) e decaia para $\epsilon=0.05$. "GLIE" (*greedy in the limit with infinite exploration*) é a condição de convergência.
- **Viés de maximização no Q-learning.** O operador `max` é enviesado para cima quando $Q$ é ruidoso. Leva à superestimação — o Double Q-learning de Hasselt (usado pelo DDQN na Lição 05) corrige isso com duas tabelas Q.
- **Episódios não terminais.** TD pode aprender sem estados terminais, mas você precisa limitar passos ou tratar o bootstrapping corretamente no limite. Padrão: tratar o limite como não terminal e continuar fazendo bootstrapping.
- **Hashing de estados.** Se os estados são tuplas/tensores, use uma chave hashável (tupla, não lista; tupla de floats arredondados, não brutos).

## Use na prática

O panorama de TD em 2026:

| Tarefa | Método | Motivo |
|--------|--------|--------|
| Ambientes tabulares pequenos | Q-learning | Aprende a política ótima diretamente. |
| On-policy crítico para segurança | SARSA / Expected SARSA | Conservador durante a exploração. |
| Estado de alta dimensão | DQN (Fase 9 · 05) | Função Q com rede neural, replay buffer e rede-alvo. |
| Ações contínuas | SAC / TD3 (Fase 9 · 07) | Atualização de TD em uma rede Q; rede de política emite ações. |
| RL para LLMs (baseado em modelo de recompensa) | PPO / GRPO (Fase 9 · 08, 12) | Actor-critic com vantagem estilo TD via GAE. |
| Offline RL | CQL / IQL (Fase 9 · 08) | Q-learning com regularização conservadora. |

Noventa por cento do "RL" que você lê nos artigos de 2026 é alguma elaboração de Q-learning ou SARSA. Domine a atualização tabular na ponta dos dedos antes de ir mais fundo.

## Entregue

Salve como `outputs/skill-td-agent.md`:

```markdown
---
name: td-agent
description: Pick between Q-learning, SARSA, Expected SARSA for a tabular or small-feature RL task.
version: 1.0.0
phase: 9
lesson: 4
tags: [rl, td-learning, q-learning, sarsa]
---

Given a tabular or small-feature environment, output:

1. Algorithm. Q-learning / SARSA / Expected SARSA / n-step variant. One-sentence reason tied to on-policy vs off-policy and variance.
2. Hyperparameters. α, γ, ε, decay schedule.
3. Initialization. Q_0 value (optimistic vs zero) and justification.
4. Convergence diagnostic. Target learning curve, `|Q - Q*|` check if DP is possible.
5. Deployment caveat. How will exploration behave at inference? Is SARSA's conservatism needed?

Refuse to apply tabular TD to state spaces > 10⁶. Refuse to ship a Q-learning agent without a max-bias caveat. Flag any agent trained with ε held at 1.0 throughout (no exploitation phase).
```

## Exercícios

1. **Fácil.** Implemente Q-learning e SARSA no GridWorld 4×4. Plote as curvas de aprendizado (retorno médio por 100 episódios) para 2.000 episódios. Quem converge mais rápido?
2. **Médio.** Construa um ambiente de cliff-walking (4×12, última linha é o penhasco com recompensa -100 e retorno ao início). Compare as políticas finais do Q-learning e do SARSA. Registre os caminhos que cada um toma. Qual fica mais perto do penhasco?
3. **Difícil.** Implemente o Double Q-learning. Em um GridWorld com recompensa ruidosa (ruído gaussiano $\sigma=5$ adicionado à recompensa por passo), mostre que o Q-learning superestima $V^{\ast}(0,0)$ por uma margem significativa, enquanto o Double Q-learning não.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Erro de TD | "O sinal de atualização" | $\delta = r + \gamma V(s') - V(s)$, o resíduo com bootstrapping. |
| TD(0) | "TD de um passo" | Atualiza após cada transição usando apenas a estimativa do próximo estado. |
| Q-learning | "RL off-policy 101" | Atualização de TD com `max` sobre ações do próximo estado; aprende $Q^{\ast}$ independentemente da política de comportamento. |
| SARSA | "Q-learning on-policy" | Atualização de TD usando a próxima ação real; aprende $Q^\pi$ para a política ε-greedy $\pi$ atual. |
| Expected SARSA | "O SARSA de baixa variância" | Substitui o $a'$ amostrado por sua esperança sob $\pi$. |
| GLIE | "Agenda de exploração correta" | Guloso no Limite com Exploração Infinita; necessário para convergência do Q-learning. |
| Bootstrapping | "Usar a estimativa atual no alvo" | O que distingue TD de MC. Fonte de viés, mas redução massiva de variância. |
| Viés de maximização | "O Q-learning superestima" | `max` sobre estimativas ruidosas é enviesado para cima; corrigido pelo Double Q-learning. |

## Leitura adicional

- [Watkins & Dayan (1992). Q-learning](https://link.springer.com/article/10.1007/BF00992698) — o artigo original e a prova de convergência.
- [Sutton & Barto (2018). Ch. 6 — Temporal-Difference Learning](http://incompleteideas.net/book/RLbook2020.pdf) — TD(0), SARSA, Q-learning, Expected SARSA.
- [Hasselt (2010). Double Q-learning](https://papers.nips.cc/paper_files/paper/2010/hash/091d584fced301b442654dd8c23b3fc9-Abstract.html) — correção para o viés de maximização.
- [Seijen, Hasselt, Whiteson, Wiering (2009). A Theoretical and Empirical Analysis of Expected SARSA](https://ieeexplore.ieee.org/document/4927542) — motivação do Expected SARSA.
- [Rummery & Niranjan (1994). On-line Q-learning using connectionist systems](https://www.researchgate.net/publication/2500611_On-Line_Q-Learning_Using_Connectionist_Systems) — o artigo que criou o SARSA (então chamado de "modified connectionist Q-learning").
- [Sutton & Barto (2018). Ch. 7 — n-step Bootstrapping](http://incompleteideas.net/book/RLbook2020.pdf) — generaliza TD(0) para TD(n), o caminho do Q-learning até traços de elegibilidade e, mais tarde, GAE no PPO.
