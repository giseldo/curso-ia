# RL Multiagente

> O RL de agente único assume que o ambiente é estacionário. Coloque dois agentes aprendendo no mesmo mundo e essa premissa quebra: cada agente faz parte do ambiente do outro, e ambos estão mudando. RL multiagente é o conjunto de truques para fazer o aprendizado convergir quando a propriedade de Markov deixa de valer.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 9 · 04 (Q-learning), Fase 9 · 06 (REINFORCE), Fase 9 · 07 (Actor-Critic)
**Tempo:** ~45 minutos

## O problema

Um robô aprendendo a navegar em uma sala é um problema de RL de agente único. Um time de futebol não é. AlphaStar contra oponentes de StarCraft não é. Um marketplace de agentes fazendo lances não é. Dois carros negociando um cruzamento de quatro vias não é. Problemas do mundo real com muitos contra muitos não são.

Em todo cenário multiagente, da perspectiva de qualquer agente individual, os outros agentes *fazem parte* do ambiente. À medida que eles aprendem e mudam seu comportamento, o ambiente se torna não estacionário. A propriedade de Markov — "o próximo estado depende apenas do estado atual e da minha ação" — é violada porque o próximo estado também depende do que os *outros* agentes escolheram, e suas políticas são alvos móveis.

Isso quebra as provas de convergência tabular (a garantia do Q-learning assume um ambiente estacionário). Também quebra o deep RL ingênuo: os agentes ficam perseguindo uns aos outros em loops e nunca convergem para uma política estável. Você precisa de técnicas específicas para multiagente: treinamento centralizado / execução descentralizada, baselines contrafactuais, *league play*, *self-play*.

Aplicações em 2026: enxames de robôs, roteamento de tráfego, frotas de veículos autônomos, simuladores de mercado, sistemas multiagente com LLMs (Fase 16) e qualquer jogo com mais de um jogador inteligente.

## O conceito

![Quatro regimes de MARL: independente, crítico centralizado, self-play, liga](../assets/marl.svg)

**Formalismo: Jogo de Markov (*Markov Game*).** Uma generalização do MDP: estados $S$, uma ação conjunta $a = (a_1, \ldots, a_n)$, transição $P(s' \mid s, a)$ e recompensas por agente $R_i(s, a, s')$. Cada agente $i$ maximiza seu próprio retorno sob sua própria política $\pi_i$. Se as recompensas são idênticas, é **totalmente cooperativo**. Se soma zero, é **adversarial**. Se misto, é **soma geral**.

**Desafios centrais:**

- **Não estacionariedade.** $P(s' \mid s, a_i)$ do ponto de vista do agente $i$ depende de $\pi_{-i}$, que está mudando.
- **Atribuição de crédito.** Com uma recompensa compartilhada, qual agente a causou?
- **Coordenação de exploração.** Os agentes precisam explorar estratégias complementares, não explorar redundantemente o mesmo estado.
- **Escalabilidade.** O espaço de ações conjuntas cresce exponencialmente em $n$.
- **Observabilidade parcial.** Cada agente vê apenas sua própria observação; o estado global fica oculto.

**Quatro regimes dominantes:**

**1. Q-learning independente / PPO independente (IQL, IPPO).** Cada agente aprende seu próprio Q ou política, tratando os outros como parte do ambiente. Simples, às vezes funciona (especialmente com experience replay atuando como um truque de suavização da modelagem dos outros agentes). Convergência teórica: nenhuma. Na prática: bom para tarefas fracamente acopladas, ruim para tarefas fortemente acopladas.

**2. Treinamento centralizado, execução descentralizada (CTDE).** Paradigma moderno mais comum. Cada agente tem sua própria *política* $\pi_i$ que condiciona na observação local $o_i$ — execução descentralizada padrão em produção. Durante o *treinamento*, um crítico centralizado $Q(s, a_1, \ldots, a_n)$ condiciona no estado global completo e na ação conjunta. Exemplos:
- **MADDPG** (Lowe et al. 2017): DDPG com um crítico centralizado por agente.
- **COMA** (Foerster et al. 2017): baseline contrafactual — pergunta "qual teria sido minha recompensa se eu tivesse tomado a ação $a'$ em vez desta?" — isola a minha contribuição.
- **MAPPO** / **IPPO** com crítico compartilhado (Yu et al. 2022): PPO com função de valor centralizada. Dominante em 2026 para MARL cooperativo.
- **QMIX** (Rashid et al. 2018): decomposição de valor — $Q_{\text{tot}}(s, a) = f(Q_1(s, a_1), \ldots, Q_n(s, a_n))$ com mistura monotônica.

**3. Self-play.** Duas cópias do mesmo agente jogam uma contra a outra. A política do oponente *é* a minha política de um snapshot passado. AlphaGo / AlphaZero / MuZero. OpenAI Five. Funciona melhor para jogos de soma zero; o sinal de treinamento é simétrico.

**4. League play.** Uma extensão do self-play para ambientes de soma geral / adversariais: mantenha uma população de políticas passadas e atuais, amostre um oponente da liga e treine contra ele. Adiciona *exploiters* (especializados em vencer o melhor atual) e *main exploiters* (especializados em vencer os exploiters). AlphaStar (StarCraft II). Necessário quando o jogo admite ciclos estratégicos do tipo "pedra-papel-tesoura".

**Comunicação.** Permitir que agentes enviem mensagens aprendidas $m_i$ uns aos outros. Funciona em cenários cooperativos. Foerster et al. (2016) mostraram que a comunicação diferenciável entre agentes pode ser treinada de ponta a ponta. Os sistemas multiagente baseados em LLMs de hoje (Fase 16) essencialmente se comunicam em linguagem natural.

```figure
f3-marl-orbit
```

## Construa na prática

Esta lição usa um GridWorld 6×6 com dois agentes cooperativos. Eles começam em cantos opostos e devem alcançar um objetivo compartilhado. Recompensa compartilhada: `-1` por passo enquanto qualquer um dos agentes ainda estiver se movendo, `+10` quando ambos chegarem. Veja `code/main.py`.

### Passo 1: o ambiente multiagente

```python
class CoopGridWorld:
    def __init__(self):
        self.size = 6
        self.goal = (5, 5)

    def reset(self):
        return ((0, 0), (5, 0))  # dois agentes

    def step(self, state, actions):
        a1, a2 = state
        new1 = move(a1, actions[0])
        new2 = move(a2, actions[1])
        done = (new1 == self.goal) and (new2 == self.goal)
        reward = 10.0 if done else -1.0
        return (new1, new2), reward, done
```

O espaço de ações *conjuntas* é `|A|² = 16`. O estado global são duas posições.

### Passo 2: Q-learning independente

Cada agente mantém sua própria tabela Q indexada pelo estado conjunto. A cada passo: ambos escolhem ações ε-greedy, coletam a transição conjunta e cada um atualiza seu próprio Q com a recompensa compartilhada.

```python
def independent_q(env, episodes, alpha, gamma, epsilon):
    Q1, Q2 = defaultdict(default_q), defaultdict(default_q)
    for _ in range(episodes):
        s = env.reset()
        done = False
        while not done:
            a1 = epsilon_greedy(Q1, s, epsilon)
            a2 = epsilon_greedy(Q2, s, epsilon)
            s_next, r, done = env.step(s, (a1, a2))
            if done:
                Q1[s][a1] += alpha * (r - Q1[s][a1])
                Q2[s][a2] += alpha * (r - Q2[s][a2])
                break
            target1 = r + gamma * max(Q1[s_next].values())
            target2 = r + gamma * max(Q2[s_next].values())
            Q1[s][a1] += alpha * (target1 - Q1[s][a1])
            Q2[s][a2] += alpha * (target2 - Q2[s][a2])
            s = s_next
```

Funciona nesta tarefa porque as recompensas são densas e alinhadas. Falha em tarefas fortemente acopladas (por exemplo, quando um agente precisa *esperar* pelo outro).

### Passo 3: Q centralizado com atualização de valor decomposta

Use um único Q sobre ações conjuntas $Q(s, a_1, a_2)$. Atualize a partir da recompensa compartilhada. Descentralize na execução marginalizando: $\pi_i(s) = \arg\max_{a_i} \max_{a_{-i}} Q(s, a_1, a_2)$. Troca um espaço de ações conjuntas exponencial por uma visão global *correta*.

### Passo 4: self-play simples (2 agentes adversariais)

Mesmo agente, dois papéis. Treine o agente A contra o agente B; após $K$ episódios, copie os pesos de A para B. Treinamento simétrico, progresso consistente. A receita do AlphaZero em miniatura.

## Armadilhas

- **Replay não estacionário.** O experience replay com agentes independentes é pior do que em agente único porque transições antigas foram geradas por oponentes já obsoletos. Correção: re-rotule ou pondere por recência.
- **Ambiguidade na atribuição de crédito.** Recompensa compartilhada após um episódio longo; não há forma clara de dizer qual agente contribuiu. Correção: baselines contrafactuais (COMA), ou modelagem de recompensa por agente.
- **Deriva / perseguição de políticas.** A melhor resposta de cada agente muda com a atualização do outro. Correção: crítico centralizado, taxas de aprendizado baixas ou congelar um agente por vez.
- **Reward hacking via coordenação.** Agentes encontram brechas coordenadas que o projetista não previu. Agentes de leilão convergem para dar lance zero. Correção: desenho cuidadoso de recompensas, restrições comportamentais.
- **Redundância de exploração.** Ambos os agentes exploram os mesmos pares estado-ação. Correção: bônus de entropia por agente ou condicionamento por papel.
- **Ciclos de liga.** Self-play puro pode ficar preso em um ciclo de dominância. Correção: league play com oponentes diversos.
- **Explosão amostral.** `n` agentes × espaço de estados × ações conjuntas. Aproxime com aproximação de funções; espaços de ações fatorados (uma cabeça de saída de política por agente).

## Use na prática

O mapa de aplicações de MARL em 2026:

| Domínio | Método | Notas |
|---------|--------|-------|
| Navegação / manipulação cooperativa | MAPPO / QMIX | CTDE; crítico compartilhado + atores descentralizados. |
| Jogos de dois jogadores (xadrez, Go, pôquer) | Self-play com MCTS (AlphaZero) | Soma zero; treinamento simétrico. |
| Multiplayer complexo (Dota, StarCraft) | League play + pré-treinamento por imitação | OpenAI Five, AlphaStar. |
| Frotas de veículos autônomos | CTDE MAPPO / PPO com atenção | Observabilidade parcial; tamanhos de equipe variáveis. |
| Mercados de leilão | Equilíbrio de teoria dos jogos + RL | Mean-field RL quando `n` → ∞. |
| Sistemas multiagente com LLMs (Fase 16) | Comunicação em linguagem natural + condicionamento por papel | Loop de RL na camada de planejamento dos agentes. |

Em 2026, a maior área de crescimento do MARL é baseada em LLMs: enxames de agentes de modelos de linguagem negociando, debatendo, construindo software. O RL aparece como otimização de preferência sobre saídas em *nível de trajetória*, não em nível de token (Fase 16 · 03).

## Entregue

Salve como `outputs/skill-marl-architect.md`:

```markdown
---
name: marl-architect
description: Pick the right multi-agent RL regime (IPPO, CTDE, self-play, league) for a given task.
version: 1.0.0
phase: 9
lesson: 10
tags: [rl, multi-agent, marl, self-play]
---

Given a task with `n` agents, output:

1. Regime classification. Cooperative / adversarial / general-sum. Justify.
2. Algorithm. IPPO / MAPPO / QMIX / self-play / league. Reason tied to coupling tightness and reward structure.
3. Information access. Centralized training (what global info goes to the critic)? Decentralized execution?
4. Credit assignment. Counterfactual baseline, value decomposition, or reward shaping.
5. Exploration plan. Per-agent entropy, population-based training, or league.

Refuse independent Q-learning on tightly-coupled cooperative tasks. Refuse to recommend self-play for general-sum with cycle risks. Flag any MARL pipeline without a fixed-opponent eval (cherry-picked self-play numbers are common).
```

## Exercícios

1. **Fácil.** Treine Q-learning independente no GridWorld cooperativo de 2 agentes. Quantos episódios leva até o retorno médio > 0? Plote a curva de aprendizado conjunta.
2. **Médio.** Adicione uma tarefa de "coordenação": o objetivo só é alcançado quando ambos os agentes pisam nele no mesmo turno. O Q independente ainda converge? O que quebra?
3. **Difícil.** Implemente um crítico centralizado para treinamento estilo MAPPO e compare a velocidade de convergência com o PPO independente na tarefa de coordenação.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Jogo de Markov | "MDP multiagente" | $(S, A_1, \ldots, A_n, P, R_1, \ldots, R_n)$; cada agente tem sua própria recompensa. |
| CTDE | "Treinamento centralizado, execução descentralizada" | Crítico conjunto no treinamento; a política de cada agente usa apenas observação local. |
| IPPO | "PPO independente" | Cada agente executa PPO separadamente. Baseline simples; frequentemente subestimado. |
| MAPPO | "PPO multiagente" | PPO com uma função de valor centralizada condicionada no estado global. |
| QMIX | "Decomposição monotônica de valor" | $Q_{\text{tot}} = f_{\text{monotone}}(Q_1, \ldots, Q_n)$ permite argmax descentralizado. |
| COMA | "Multiagente contrafactual" | Vantagem = meu Q menos o Q esperado marginalizando sobre minha ação. |
| Self-play | "Agente vs eu passado" | Agente único, dois papéis; padrão para jogos de soma zero. |
| League play | "Treinamento populacional" | Armazena políticas passadas, amostra oponentes do pool; lida com ciclos de estratégia. |

## Leitura adicional

- [Lowe et al. (2017). Multi-Agent Actor-Critic for Mixed Cooperative-Competitive Environments (MADDPG)](https://arxiv.org/abs/1706.02275) — CTDE com crítico centralizado.
- [Foerster et al. (2017). Counterfactual Multi-Agent Policy Gradients (COMA)](https://arxiv.org/abs/1705.08926) — baselines contrafactuais para atribuição de crédito.
- [Rashid et al. (2018). QMIX: Monotonic Value Function Factorisation](https://arxiv.org/abs/1803.11485) — decomposição de valor com monotonicidade.
- [Yu et al. (2022). The Surprising Effectiveness of PPO in Cooperative Multi-Agent Games (MAPPO)](https://arxiv.org/abs/2103.01955) — o PPO é surpreendentemente forte para MARL.
- [Vinyals et al. (2019). Grandmaster level in StarCraft II using multi-agent reinforcement learning (AlphaStar)](https://www.nature.com/articles/s41586-019-1724-z) — league play em escala.
- [Silver et al. (2017). Mastering the game of Go without human knowledge (AlphaGo Zero)](https://www.nature.com/articles/nature24270) — self-play puro em jogos de soma zero.
- [Sutton & Barto (2018). Ch. 15 — Neuroscience & Ch. 17 — Frontiers](http://incompleteideas.net/book/RLbook2020.pdf) — inclui o breve tratamento do livro-texto sobre cenários multiagente e o problema da não estacionariedade que o CTDE foi projetado para resolver.
- [Zhang, Yang & Başar (2021). Multi-Agent Reinforcement Learning: A Selective Overview](https://arxiv.org/abs/1911.10635) — levantamento cobrindo MARL cooperativo, competitivo e misto com resultados de convergência.
