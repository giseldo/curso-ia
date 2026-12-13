# MDPs, Estados, Ações e Recompensas

> Um Processo de Decisão de Markov (MDP) é composto por cinco elementos: estados, ações, transições, recompensas e um fator de desconto. Tudo em aprendizado por reforço — Q-learning, PPO, DPO, GRPO — otimiza sobre essa estrutura. Aprenda-a uma vez e entenda o restante do aprendizado por reforço sem esforço.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1 · 06 (Probabilidade e Distribuições), Fase 2 · 01 (Taxonomia de ML)
**Tempo:** ~45 minutos

## O problema

Você está desenvolvendo um bot de xadrez. Ou um planejador de estoque. Ou um agente de trading. Ou o loop de PPO que treina um modelo de raciocínio. Quatro domínios diferentes, um fato surpreendente: todos os quatro se reduzem ao mesmo objeto matemático.

O aprendizado supervisionado fornece pares `(x, y)` e pede que você ajuste uma função. O aprendizado por reforço não fornece rótulos — apenas um fluxo contínuo de estados, as ações que você tomou e uma recompensa escalar. A jogada venceu a partida? A decisão de reabastecimento economizou dinheiro? A operação gerou lucro? O token que o LLM acabou de produzir levou a uma recompensa maior do juiz?

Você não consegue aprender com esse fluxo até formalizá-lo. "O que eu vi", "o que eu fiz", "o que aconteceu depois", "quão bom isso foi" — cada um precisa se tornar um objeto sobre o qual você possa raciocinar. Essa formalização é um Processo de Decisão de Markov (MDP). Todo algoritmo de RL nesta fase, incluindo os loops de RLHF e GRPO no final, otimiza sobre essa estrutura.

## O conceito

![Processo de decisão de Markov: estados, ações, transições, recompensas, desconto](../assets/mdp.svg)

**Os cinco objetos.**

- **Estados** $S$. Tudo o que o agente precisa para decidir. No GridWorld, a célula. No xadrez, o tabuleiro. Em um LLM, a janela de contexto mais qualquer memória.
- **Ações** $A$. As escolhas. Mover para cima/baixo/esquerda/direita. Fazer uma jogada. Emitir um token.
- **Transições** $P(s' \mid s, a)$. Dado o estado $s$ e a ação $a$, a distribuição sobre o próximo estado. Determinística no xadrez, estocástica em estoque, quase determinística na decodificação de LLMs.
- **Recompensas** $R(s, a, s')$. O sinal escalar. Vitória = +1, derrota = -1. Receita menos custo. O termo da razão de log-verossimilhança no GRPO.
- **Desconto** $\gamma \in [0, 1)$. Quanto a recompensa futura vale em comparação com a presente. $\gamma = 0.99$ compra um horizonte de ~100 passos; $\gamma = 0.9$ compra ~10.

**A propriedade de Markov** $P(s_{t+1} \mid s_t, a_t) = P(s_{t+1} \mid s_0, a_0, \ldots, s_t, a_t)$. O futuro depende apenas do estado presente. Se não depender, a representação do estado está incompleta — não é uma falha do método, é uma falha do estado.

**Políticas e retornos.** Uma política $\pi(a \mid s)$ mapeia estados para distribuições de ações. O retorno $G_t = r_t + \gamma r_{t+1} + \gamma^2 r_{t+2} + \ldots$ é a soma descontada das recompensas futuras. O valor $V^\pi(s) = \mathbb{E}[G_t \mid s_t = s]$ é o retorno esperado partindo de $s$ sob a política $\pi$. O Q-value $Q^\pi(s, a) = \mathbb{E}[G_t \mid s_t = s, a_t = a]$ é o retorno esperado começando com uma ação específica. Todo algoritmo de RL estima uma dessas duas grandezas e, em seguida, melhora $\pi$ de acordo.

**As equações de Bellman.** As equações de ponto fixo que tudo nesta fase utiliza:

```math
\begin{aligned}
V^\pi(s) &= \sum_a \pi(a \mid s) \sum_{s', r} P(s', r \mid s, a) [r + \gamma V^\pi(s')] \\
Q^\pi(s, a) &= \sum_{s', r} P(s', r \mid s, a) [r + \gamma \sum_{a'} \pi(a' \mid s') Q^\pi(s', a')]
\end{aligned}
```

Elas dividem o retorno esperado em "recompensa deste passo" mais "valor descontado de onde você vai parar". Recursivo. Todo algoritmo na Fase 9 ou itera essa equação até a convergência (programação dinâmica), ou amostra dela (Monte Carlo), ou faz bootstrapping de um passo (diferença temporal).

```figure
discount-horizon
```

## Construa na prática

### Passo 1: um pequeno MDP determinístico

Um GridWorld 4×4. O agente começa no canto superior esquerdo, o estado terminal fica no canto inferior direito, a recompensa é -1 por passo e as ações são `{up, down, left, right}`. Veja `code/main.py`.

```python
GRID = 4
TERMINAL = (3, 3)
ACTIONS = {"up": (-1, 0), "down": (1, 0), "left": (0, -1), "right": (0, 1)}

def step(state, action):
    if state == TERMINAL:
        return state, 0.0, True
    dr, dc = ACTIONS[action]
    r, c = state
    nr = min(max(r + dr, 0), GRID - 1)
    nc = min(max(c + dc, 0), GRID - 1)
    return (nr, nc), -1.0, (nr, nc) == TERMINAL
```

Cinco linhas. Esse é o ambiente inteiro. Transições determinísticas, penalidade constante por passo, estado terminal absorvente.

### Passo 2: executar um rollout de uma política

Uma política é uma função do estado para uma distribuição de ações. A mais simples: aleatória uniforme.

```python
def uniform_policy(state):
    return {a: 0.25 for a in ACTIONS}

def rollout(policy, max_steps=200):
    s, total, steps = (0, 0), 0.0, 0
    for _ in range(max_steps):
        a = sample(policy(s))
        s, r, done = step(s, a)
        total += r
        steps += 1
        if done:
            break
    return total, steps
```

Execute a política aleatória 1000 vezes. O retorno médio fica em torno de -60 a -80 para esse tabuleiro 4×4. O retorno ótimo é -6 (caminho em linha reta para baixo e para a direita). Fechar essa lacuna é tudo o que faremos na Fase 9.

### Passo 3: calcular `V^π` exatamente via equação de Bellman

Para MDPs pequenos, a equação de Bellman é um sistema linear. Enumere os estados, aplique a esperança matemática e itere até os valores pararem de mudar.

```python
def policy_evaluation(policy, gamma=0.99, tol=1e-6):
    V = {s: 0.0 for s in all_states()}
    while True:
        delta = 0.0
        for s in all_states():
            if s == TERMINAL:
                continue
            v = 0.0
            for a, pi_a in policy(s).items():
                s_next, r, _ = step(s, a)
                v += pi_a * (r + gamma * V[s_next])
            delta = max(delta, abs(v - V[s]))
            V[s] = v
        if delta < tol:
            return V
```

Isso é avaliação iterativa de política (*iterative policy evaluation*). É o primeiro algoritmo em Sutton & Barto e a base teórica de todo método de RL que vem a seguir.

### Passo 4: `γ` é um hiperparâmetro com significado físico

O horizonte efetivo é aproximadamente $1 / (1 - \gamma)$. $\gamma = 0.9$ → 10 passos. $\gamma = 0.99$ → 100 passos. $\gamma = 0.999$ → 1000 passos.

Se for baixo demais, o agente age de forma míope. Se for alto demais, a atribuição de crédito (*credit assignment*) fica ruidosa, porque muitos passos iniciais compartilham responsabilidade por recompensas muito distantes no futuro. O RLHF de LLMs normalmente usa $\gamma = 1$ porque os episódios são curtos e limitados. Tarefas de controle usam `0.95–0.99`. Jogos de estratégia de longo horizonte usam `0.999`.

## Armadilhas

- **Estado não markoviano.** Se você precisa das últimas três observações para decidir, o "estado" não é apenas a observação atual. Correção: empilhe quadros (o DQN no Atari empilha 4) ou use um estado recorrente (LSTM/GRU sobre observações).
- **Recompensas esparsas.** Recompensas apenas na vitória tornam o aprendizado quase impossível em espaços de estados grandes. Modele recompensas intermediárias (*reward shaping*) ou faça bootstrap com aprendizado por imitação (Fase 9 · 09).
- **Reward hacking.** Otimizar uma recompensa proxy frequentemente produz comportamentos patológicos. O agente de corrida de barcos da OpenAI girava em círculos coletando bônus para sempre em vez de terminar a corrida. Sempre defina a recompensa a partir do resultado-alvo, não do proxy.
- **Especificação incorreta do desconto.** $\gamma = 1$ em uma tarefa de horizonte infinito torna todo valor infinito. Sempre imponha um horizonte finito ou $\gamma < 1$.
- **Escala da recompensa.** Recompensas de {+100, -100} vs {+1, -1} produzem políticas ótimas idênticas, mas magnitudes de gradiente muito diferentes. Normalize aproximadamente para `[-1, 1]` antes de conectar ao PPO/DQN.

## Use na prática

A stack de 2026 reduz todo pipeline de RL a um MDP antes de tocar em código:

| Situação | Estado | Ação | Recompensa | γ |
|----------|--------|------|------------|---|
| Controle (locomoção, manipulação) | Ângulos + velocidades das juntas | Torques contínuos | Modelada específica da tarefa | 0.99 |
| Jogos (xadrez, Go, pôquer) | Tabuleiro + histórico | Jogada legal | Vitória=+1 / derrota=-1 | 1.0 (finito) |
| Estoque / precificação | Estoque + demanda | Quantidade do pedido | Receita - custo | 0.95 |
| RLHF para LLMs | Tokens de contexto | Próximo token | Pontuação do modelo de recompensa no final | 1.0 (episódio ~200 tokens) |
| GRPO para raciocínio | Prompt + resposta parcial | Próximo token | Verificador 0/1 no final | 1.0 |

Escreva a quíntupla antes de escrever qualquer loop de treinamento. A maioria dos relatos de bug do tipo "RL não funciona" remonta a uma formulação de MDP que já estava quebrada no papel.

## Entregue

Salve como `outputs/skill-mdp-modeler.md`:

```markdown
---
name: mdp-modeler
description: Given a task description, produce a Markov Decision Process spec and flag formulation risks before training.
version: 1.0.0
phase: 9
lesson: 1
tags: [rl, mdp, modeling]
---

Given a task (control / game / recommendation / LLM fine-tuning), output:

1. State. Exact feature vector or tensor spec. Justify Markov property.
2. Action. Discrete set or continuous range. Dimensionality.
3. Transition. Deterministic, stochastic-with-known-model, or sample-only.
4. Reward. Function and source. Sparse vs shaped. Terminal vs per-step.
5. Discount. Value and horizon justification.

Refuse to ship any MDP where the state is non-Markovian without explicit mention of frame-stacking or recurrent state. Refuse any reward that was not defined in terms of the target outcome. Flag any `γ ≥ 1.0` on an infinite-horizon task. Flag any reward range >100x the typical step reward as a likely gradient-explosion source.
```

## Exercícios

1. **Fácil.** Implemente o GridWorld 4×4 e o rollout com política aleatória em `code/main.py`. Execute 10.000 episódios. Relate a média e o desvio padrão do retorno. Compare com o retorno ótimo (-6).
2. **Médio.** Execute `policy_evaluation` com $\gamma \in \lbrace 0.5, 0.9, 0.99 \rbrace$ para a política aleatória uniforme. Imprima `V` como uma grade 4×4 para cada valor. Explique por que os valores dos estados próximos ao terminal crescem mais rápido com um $\gamma$ maior.
3. **Difícil.** Torne o GridWorld estocástico: cada ação escorrega para uma direção adjacente com probabilidade $p = 0.1$. Reavalie a política uniforme. `V[start]` fica melhor ou pior? Por quê?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| MDP | "Configuração de aprendizado por reforço" | Tupla $(S, A, P, R, \gamma)$ que satisfaz a propriedade de Markov. |
| Estado | "O que o agente vê" | Estatística suficiente para a dinâmica futura sob a classe de políticas escolhida. |
| Política | "Comportamento do agente" | Distribuição condicional $\pi(a \mid s)$ ou mapeamento determinístico $s \to a$. |
| Retorno | "Recompensa total" | Soma descontada $\sum \gamma^t r_t$ a partir do passo atual. |
| Valor | "Quão bom é um estado" | Retorno esperado sob $\pi$ partindo de $s$. |
| Q-value | "Quão boa é uma ação" | Retorno esperado sob $\pi$ partindo de $s$ com a primeira ação $a$. |
| Equação de Bellman | "Recursão de programação dinâmica" | Decomposição de ponto fixo de valor / Q em recompensa de um passo mais valor descontado do sucessor. |
| Desconto $\gamma$ | "Futuro vs presente" | Peso geométrico sobre recompensas distantes no futuro; horizonte efetivo $\approx 1/(1-\gamma)$. |

## Leitura adicional

- [Sutton & Barto (2018). Reinforcement Learning: An Introduction, 2nd ed.](http://incompleteideas.net/book/RLbook2020.pdf) — o livro-texto clássico. O Cap. 3 cobre MDPs e equações de Bellman; o Cap. 1 motiva a hipótese da recompensa que fundamenta todas as lições seguintes.
- [Bellman (1957). Dynamic Programming](https://press.princeton.edu/books/paperback/9780691146683/dynamic-programming) — a origem da equação de Bellman.
- [OpenAI Spinning Up — Part 1: Key Concepts](https://spinningup.openai.com/en/latest/spinningup/rl_intro.html) — introdução concisa a MDPs sob a ótica de deep RL.
- [Puterman (2005). Markov Decision Processes](https://onlinelibrary.wiley.com/doi/book/10.1002/9780470316887) — a referência de pesquisa operacional sobre MDPs e métodos de solução exata.
- [Littman (1996). Algorithms for Sequential Decision Making (PhD thesis)](https://cs.brown.edu/media/filer_public/d1/a6/d1a6f66a-289a-4b81-9596-417114843489/littman.pdf) — a derivação mais clara de MDPs como uma especialização de programação dinâmica.
