# Deep Q-Networks (DQN)

> 2013: Mnih treinou uma rede de Q-learning diretamente sobre pixels brutos e venceu todos os agentes clássicos de RL em sete jogos de Atari. 2015: estendeu para 49 jogos, publicou na Nature e deu início à era do deep RL. DQN é Q-learning mais três truques que tornam a aproximação de funções estável.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 3 · 03 (Backpropagation), Fase 9 · 04 (Q-learning, SARSA)
**Tempo:** ~75 minutos

## O problema

O Q-learning tabular precisa de um Q-value separado para cada par (estado, ação). Um tabuleiro de xadrez tem ~10⁴³ estados. Um quadro de Atari tem 210×160×3 = 100.800 features. O RL tabular morre em milhares de estados, quanto mais em bilhões.

A solução é óbvia em retrospecto: substituir a tabela Q por uma rede neural, $Q(s, a; \theta)$. Mas o "óbvio em retrospecto" levou décadas. A aproximação de funções ingênua com Q-learning diverge sob a "tríade mortal" (*deadly triad*) — aproximação de funções + bootstrapping + aprendizado off-policy. Mnih et al. (2013, 2015) identificaram três truques de engenharia que estabilizam o aprendizado:

1. **Experience replay** descorrelaciona as transições.
2. **Rede-alvo (*target network*)** congela o alvo de bootstrap.
3. **Recorte de recompensa (*reward clipping*)** normaliza as magnitudes dos gradientes.

O DQN no Atari foi a primeira vez que uma única arquitetura com um único conjunto de hiperparâmetros resolveu dezenas de problemas de controle a partir de pixels brutos. Tudo o que foi construído em "deep RL" desde então — DDQN, Rainbow, Dueling, Distributional, R2D2, Agent57 — está empilhado sobre essa base de três truques.

## O conceito

![Loop de treinamento do DQN: ambiente, replay buffer, rede online, rede-alvo, perda TD de Bellman](../assets/dqn.svg)

**O objetivo.** O DQN minimiza a perda TD de um passo em uma função Q neural:

```math
L(\theta) = \mathbb{E}_{(s,a,r,s') \sim D}[ (r + \gamma \max_{a'} Q(s', a'; \theta^-) - Q(s, a; \theta))^2 ]
```

$\theta$ = rede online, atualizada a cada passo por descida de gradiente. $\theta^-$ = rede-alvo, copiada periodicamente de $\theta$ (a cada ~10.000 passos). $D$ = replay buffer de transições passadas.

**Os três truques, em ordem de importância:**

**Experience replay.** Um buffer circular de `~10⁶` transições. Cada passo de treinamento amostra um minibatch uniformemente ao acaso. Isso quebra a correlação temporal (quadros sucessivos são quase idênticos), permite que a rede aprenda várias vezes com transições raras de alta recompensa e descorrelaciona atualizações consecutivas de gradiente. Sem ele, o TD on-policy com rede neural diverge no Atari.

**Rede-alvo (*target network*).** Usar a mesma rede $Q(\cdot; \theta)$ dos dois lados da equação de Bellman faz o alvo se mover a cada atualização — "correr atrás do próprio rabo". A solução: manter uma segunda rede $Q(\cdot; \theta^-)$ com pesos congelados. A cada $C$ passos, copie $\theta \to \theta^-$. Isso estabiliza o alvo de regressão por milhares de passos de gradiente de cada vez. Atualizações suaves $\theta^- \leftarrow \tau \theta + (1-\tau) \theta^-$ (usadas em DDPG, SAC) são uma variante mais contínua.

**Reward clipping.** As magnitudes de recompensa no Atari variam de 1 a 1000+. Recortar para $\lbrace-1, 0, +1 \rbrace$ impede que qualquer jogo domine o gradiente. É inadequado quando a magnitude da recompensa importa; funciona bem no Atari, onde apenas o sinal importa.

**Double DQN.** Hasselt (2016) corrige o viés de maximização: use a rede online para *selecionar* a ação e a rede-alvo para *avaliá-la*.

```math
\text{target} = r + \gamma Q(s', \arg\max_{a'} Q(s', a'; \theta); \theta^-)
```

Substituição direta, consistentemente melhor. Use por padrão.

**Outras melhorias (Rainbow, 2017):** *prioritized replay* (amostrar mais transições com alto erro de TD), arquitetura *dueling* (cabeças separadas para $V(s)$ e vantagem), *noisy networks* (exploração aprendida), retornos de n passos, Q distribucional (C51/QR-DQN), bootstrapping multipasso. Cada uma acrescenta alguns pontos percentuais; os ganhos são aproximadamente aditivos.

```figure
f3-dqn-stability
```

## Construa na prática

O código aqui usa apenas stdlib, sem numpy — usamos um MLP de uma única camada oculta escrito à mão em um pequeno GridWorld contínuo, de modo que cada passo de treinamento roda em microssegundos. O algoritmo é idêntico ao DQN do Atari em escala.

### Passo 1: replay buffer

```python
class ReplayBuffer:
    def __init__(self, capacity):
        self.buf = []
        self.capacity = capacity
    def push(self, s, a, r, s_next, done):
        if len(self.buf) == self.capacity:
            self.buf.pop(0)
        self.buf.append((s, a, r, s_next, done))
    def sample(self, batch, rng):
        return rng.sample(self.buf, batch)
```

Capacidade de ~10⁶ para o Atari, como no DQN original (que coleta 50.000 transições antes de começar a aprender); 5.000 bastam para o nosso ambiente simples.

### Passo 2: uma pequena rede Q (MLP manual)

```python
class QNet:
    def __init__(self, n_in, n_hidden, n_actions, rng):
        self.W1 = [[rng.gauss(0, 0.3) for _ in range(n_in)] for _ in range(n_hidden)]
        self.b1 = [0.0] * n_hidden
        self.W2 = [[rng.gauss(0, 0.3) for _ in range(n_hidden)] for _ in range(n_actions)]
        self.b2 = [0.0] * n_actions
    def forward(self, x):
        h = [max(0.0, sum(w * xi for w, xi in zip(row, x)) + b) for row, b in zip(self.W1, self.b1)]
        q = [sum(w * hi for w, hi in zip(row, h)) + b for row, b in zip(self.W2, self.b2)]
        return q, h
```

Passagem direta (*forward pass*): linear → ReLU → linear. Essa é a rede inteira.

### Passo 3: a atualização do DQN

```python
def train_step(online, target, batch, gamma, lr):
    grads = zeros_like(online)
    for s, a, r, s_next, done in batch:
        q, h = online.forward(s)
        if done:
            y = r
        else:
            q_next, _ = target.forward(s_next)
            y = r + gamma * max(q_next)
        td_error = q[a] - y
        accumulate_grads(grads, online, s, h, a, td_error)
    apply_sgd(online, grads, lr / len(batch))
```

A estrutura é o Q-learning da Lição 04 com duas diferenças: (a) fazemos backpropagation através de um $Q(\cdot; \theta)$ diferenciável em vez de indexar uma tabela, (b) o alvo usa $Q(\cdot; \theta^-)$.

### Passo 4: o loop externo

Para cada episódio, aja de forma ε-greedy em $Q(\cdot; \theta)$, insira transições no buffer, amostre um minibatch, dê um passo de gradiente e sincronize periodicamente $\theta^- \leftarrow \theta$. O padrão:

```python
for episode in range(N):
    s = env.reset()
    while not done:
        a = epsilon_greedy(online, s, epsilon)
        s_next, r, done = env.step(s, a)
        buffer.push(s, a, r, s_next, done)
        if len(buffer) >= batch:
            train_step(online, target, buffer.sample(batch), gamma, lr)
        if steps % sync_every == 0:
            target = copy(online)
        s = s_next
```

No nosso pequeno GridWorld com estado one-hot de 16 dimensões, o agente aprende uma política quase ótima em ~500 episódios. No Atari, escale isso para 200M de quadros e adicione um extrator de features CNN.

## Armadilhas

- **Tríade mortal.** Aproximação de funções + off-policy + bootstrapping pode divergir. O DQN mitiga isso com rede-alvo + replay; não remova nenhum dos dois.
- **Exploração.** ε precisa decair, tipicamente de 1.0 para 0.01 ao longo dos primeiros ~10% do treinamento. Sem exploração inicial suficiente, a rede Q converge para uma bacia local.
- **Superestimação.** `max` sobre um Q ruidoso é enviesado para cima. Sempre use Double DQN em produção.
- **Escala da recompensa.** Recorte ou normalize as recompensas; a magnitude do gradiente é proporcional à magnitude da recompensa.
- **Partida fria do replay buffer.** Não treine até que o buffer tenha alguns milhares de transições. Gradientes iniciais em ~20 amostras sofrem overfitting.
- **Frequência de sincronização da rede-alvo.** Frequente demais ≈ sem rede-alvo; raro demais ≈ alvos obsoletos. O DQN no Atari usa 10.000 passos de ambiente. Regra prática: sincronize a cada ~1/100 do horizonte de treinamento.
- **Pré-processamento da observação.** O DQN no Atari empilha 4 quadros para tornar o estado markoviano. Qualquer ambiente com informação de velocidade precisa de empilhamento de quadros ou estado recorrente.

## Use na prática

Em 2026, o DQN raramente é o estado da arte, mas continua sendo o algoritmo off-policy de referência:

| Tarefa | Método escolhido | Por que não DQN? |
|--------|------------------|------------------|
| Estilo Atari com ações discretas | Rainbow DQN ou Muesli | Mesma estrutura, mais truques. |
| Controle contínuo | SAC / TD3 (Fase 9 · 07) | O DQN não tem rede de política. |
| On-policy / alto throughput | PPO (Fase 9 · 08) | Sem replay buffer; mais fácil de escalar. |
| Offline RL | CQL / IQL / Decision Transformer | Alvos Q conservadores, sem explosões de bootstrapping. |
| Grandes espaços de ações discretas (recomendação) | DQN com embedding de ação, ou IMPALA | Funciona; os detalhes de engenharia importam. |
| RL para LLMs | PPO / GRPO | Nível de sequência, não de passo; perda diferente. |

As lições continuam viajando. Replay e redes-alvo aparecem em SAC, TD3, DDPG, SAC-X, no buffer de self-play do AlphaZero e em todo método de offline RL. O recorte de recompensa sobrevive como normalização de vantagem no PPO. A arquitetura é o modelo-base.

## Entregue

Salve como `outputs/skill-dqn-trainer.md`:

```markdown
---
name: dqn-trainer
description: Produce a DQN training config (buffer, target sync, ε schedule, reward clipping) for a discrete-action RL task.
version: 1.0.0
phase: 9
lesson: 5
tags: [rl, dqn, deep-rl]
---

Given a discrete-action environment (observation shape, action count, horizon, reward scale), output:

1. Network. Architecture (MLP / CNN / Transformer), feature dim, depth.
2. Replay buffer. Capacity, minibatch size, warmup size.
3. Target network. Sync strategy (hard every C steps or soft τ).
4. Exploration. ε start / end / schedule length.
5. Loss. Huber vs MSE, gradient clip value, reward clipping rule.
6. Double DQN. On by default unless explicit reason to disable.

Refuse to ship a DQN with no target network, no replay buffer, or ε held at 1. Refuse continuous-action tasks (route to SAC / TD3). Flag any reward range > 10× per-step mean as needing clipping or scale normalization.
```

## Exercícios

1. **Fácil.** Execute `code/main.py`. Plote a curva de retorno por episódio. Quantos episódios leva até a média móvel ultrapassar -10?
2. **Médio.** Desative a rede-alvo (use a rede online nos dois lados do alvo de Bellman). Meça a instabilidade do treinamento — o retorno oscila ou diverge?
3. **Difícil.** Adicione o Double DQN: use a rede online para escolher `argmax a'` e a rede-alvo para avaliar. Compare o viés de `Q(s_0, best_a)` vs o $V^{\ast}(s_0)$ verdadeiro após 1.000 episódios com vs sem Double DQN em um GridWorld com recompensa ruidosa.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| DQN | "Deep Q-learning" | Q-learning com função Q neural, replay buffer e rede-alvo. |
| Experience replay | "Transições embaralhadas" | Buffer circular amostrado uniformemente a cada passo de gradiente; descorrelaciona dados. |
| Rede-alvo | "Bootstrap congelado" | Cópia periódica de Q usada no alvo de Bellman; estabiliza o treinamento. |
| Tríade mortal | "Por que o RL diverge" | Aproximação de funções + bootstrapping + off-policy = sem garantia de convergência. |
| Double DQN | "Correção do viés de maximização" | A rede online seleciona a ação; a rede-alvo a avalia. |
| Dueling DQN | "Cabeças V e A" | Decompõe Q = V + A - mean(A); mesma saída, melhor fluxo de gradiente. |
| Rainbow | "Todos os truques" | DDQN + PER + dueling + n-step + noisy + distribucional em um só algoritmo. |
| PER | "Prioritized Replay" | Amostra transições proporcionalmente à magnitude do erro de TD. |

## Leitura adicional

- [Mnih et al. (2013). Playing Atari with Deep Reinforcement Learning](https://arxiv.org/abs/1312.5602) — o artigo do workshop da NeurIPS de 2013 que iniciou o deep RL.
- [Mnih et al. (2015). Human-level control through deep reinforcement learning](https://www.nature.com/articles/nature14236) — o artigo da Nature, DQN em 49 jogos.
- [Hasselt, Guez, Silver (2016). Deep Reinforcement Learning with Double Q-learning](https://arxiv.org/abs/1509.06461) — DDQN.
- [Wang et al. (2016). Dueling Network Architectures](https://arxiv.org/abs/1511.06581) — dueling DQN.
- [Hessel et al. (2018). Rainbow: Combining Improvements in Deep RL](https://arxiv.org/abs/1710.02298) — o artigo que empilha os truques.
- [Sutton & Barto (2018). Ch. 9 — On-policy Prediction with Approximation](http://incompleteideas.net/book/RLbook2020.pdf) — o tratamento de livro-texto da "tríade mortal" (aproximação de funções + bootstrapping + off-policy) que a rede-alvo e o replay buffer do DQN foram projetados para domar.
- [CleanRL DQN implementation](https://docs.cleanrl.dev/rl-algorithms/dqn/) — implementação de referência em arquivo único usada em estudos de ablação; ótima leitura para acompanhar a versão do zero desta lição.
