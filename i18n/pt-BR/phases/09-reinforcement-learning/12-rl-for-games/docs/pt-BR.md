# RL para Jogos — AlphaZero, MuZero e a Era do Raciocínio em LLMs

> 1992: TD-Gammon venceu campeões humanos no gamão com TD puro. 2016: AlphaGo venceu Lee Sedol. 2017: AlphaZero dominou xadrez, shogi e Go do zero. 2025: DeepSeek-R1 provou que a mesma receita, com GRPO no lugar de PPO, funciona em raciocínio. Jogos são o benchmark que impulsiona todo avanço nesta fase.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 9 · 05 (DQN), Fase 9 · 08 (PPO), Fase 9 · 09 (RLHF), Fase 9 · 10 (MARL)
**Tempo:** ~120 minutos

## O problema

Jogos têm tudo o que o RL deseja. Recompensa limpa (vitória/derrota). Episódios infinitos (reinícios em self-play). Simulação perfeita (o jogo *é* o simulador). Espaços de ações discretos ou contínuos pequenos. Estrutura multiagente que força robustez adversarial.

E jogos são a forma como todo grande avanço de RL foi testado. TD-Gammon (gamão, 1992). Atari-DQN (2013). AlphaGo (2016). AlphaZero (2017). OpenAI Five (Dota 2, 2019). AlphaStar (StarCraft II, 2019). MuZero (modelo aprendido, 2019). AlphaTensor (multiplicação de matrizes, 2022). AlphaDev (algoritmos de ordenação, 2023). DeepSeek-R1 (raciocínio matemático, 2025) — a demonstração mais recente de que técnicas de RL para jogos funcionam em texto.

Este projeto final examina as três arquiteturas marcantes — AlphaZero, MuZero e GRPO — sob uma única lente unificadora: **self-play + busca + melhoria de política**. Cada uma generaliza a anterior; o GRPO, em particular, é a receita do AlphaZero aplicada ao raciocínio em LLMs, com tokens como ações e verificação matemática como sinal de vitória.

## O conceito

![AlphaZero ↔ MuZero ↔ GRPO: mesmo loop, ambientes diferentes](../assets/rl-games.svg)

**O loop unificador.**

```
while True:
    trajectory = self_play(current_policy, search)     # joga partida contra si mesmo
    policy_target = search.improved_policy(trajectory) # busca melhora a política bruta
    policy_net.update(policy_target, value_target)     # supervisionado na saída da busca
```

**AlphaZero (2017).** Silver et al. Dado um jogo (xadrez, shogi, Go) com regras conhecidas:

- Rede de política e valor: uma torre $f_\theta(s) \to (p, v)$. $p$ é uma priori sobre jogadas legais. $v$ é o resultado esperado da partida.
- Monte Carlo Tree Search (MCTS): a cada jogada, expanda uma árvore de continuações possíveis. Use $(p, v)$ como priori + bootstrap. Selecione nós por UCB (PUCT): $a^{\ast} = \arg\max_a Q(s, a) + c \cdot p(a \mid s) \cdot \sqrt{N(s)} / (1 + N(s, a))$.
- Self-play: jogue partidas agente contra agente. Na jogada $t$, a distribuição de visitas do MCTS $\pi_t$ se torna o alvo de treinamento da política.
- Perda: $L = (v - z)^2 - \pi \cdot \log p + c \cdot \lVert \theta \rVert^2$. $z$ é o resultado da partida (+1 / 0 / -1).

Zero conhecimento humano. Zero heurísticas artesanais. Uma única receita que dominou xadrez, shogi e Go após algumas dezenas de milhões de partidas de self-play cada.

**MuZero (2019).** Schrittwieser et al. Remove a exigência de que as regras sejam conhecidas.

- Em vez de um ambiente fixo, aprenda um *modelo de dinâmica latente* $(h, g, f)$:
  - $h(s)$: codifica a observação em estado latente.
  - $g(s_{\text{latent}}, a)$: prediz o próximo estado latente + recompensa.
  - $f(s_{\text{latent}})$: prediz a priori de política + valor.
- O MCTS roda no *espaço latente aprendido*. Mesma busca, mesmo loop de treinamento.
- Funciona em Go, xadrez, shogi *e* Atari — um algoritmo, sem conhecimento das regras.

**Stochastic MuZero (2022).** Adiciona dinâmica estocástica e nós de chance; estende para jogos da classe do gamão.

**Muesli, Gumbel MuZero (2022–2024).** Melhorias em eficiência amostral e busca determinística.

**GRPO (2024–2025).** Receita do DeepSeek-R1. Mesmo loop com formato de AlphaZero, aplicado ao raciocínio em modelos de linguagem:

- "Jogo": responder a um problema de matemática / código / raciocínio. "Vitória" = verificador (caso de teste passa, resposta numérica bate) retorna 1.
- Política: o LLM. Ações: tokens. Estado: prompt + resposta até o momento.
- Sem crítico ($V_\phi$ estilo PPO). Em vez disso, para cada prompt, amostre $G$ conclusões da política. Calcule a recompensa de cada uma. Use a **vantagem relativa ao grupo** $A_i = (r_i - \text{mean}_r) / \text{std}_r$ como sinal para a atualização estilo REINFORCE.
- Penalidade KL em relação à política de referência para evitar deriva (como no RLHF).
- Perda completa:

  $L_{\text{GRPO}}(\theta) = -\mathbb E_{q, \lbrace o_i \rbrace} \left[ \frac{1}{G} \sum_i A_i \cdot \log \pi_\theta(o_i \mid q) \right] + \beta \cdot \mathrm{KL}(\pi_\theta \Vert \pi_{\text{ref}})$

Sem modelo de recompensa aprendido, sem crítico, sem MCTS. Um verificador baseado em regras fornece a recompensa, o baseline relativo ao grupo substitui o crítico e o passo de busca é removido. Iguala ou supera a qualidade de PPO-RLHF em benchmarks de raciocínio por uma fração do custo computacional.

**A receita completa do R1.** O DeepSeek-R1 (DeepSeek 2025) traz dois modelos em um único artigo:

- **R1-Zero.** Parte do modelo base DeepSeek-V3. Sem SFT. Aplica GRPO diretamente com dois componentes de recompensa: *recompensa de acurácia* (baseada em regras — a resposta final corresponde ao número correto / o código passou nos testes unitários) e *recompensa de formato* (a conclusão envolveu sua cadeia de pensamento em tags `<think>…</think>`). Ao longo de milhares de passos, o comprimento médio da resposta cresce de ~100 para ~10.000 tokens e as pontuações em benchmarks de matemática sobem para níveis próximos ao o1-preview. O modelo aprende a raciocinar do zero. O lado negativo: suas cadeias de pensamento são frequentemente ilegíveis, misturam idiomas e carecem de polimento estilístico.
- **R1.** Corrige os problemas de legibilidade do R1-Zero com um pipeline de quatro estágios:
  1. **SFT de partida fria (*cold-start*).** Colete alguns milhares de demonstrações longas de CoT com formatação limpa. Faça fine-tuning supervisionado do modelo base nelas. Isso dá um ponto de partida legível.
  2. **GRPO orientado a raciocínio.** Aplique GRPO com as recompensas de acurácia+formato mais uma recompensa de *consistência de idioma* para evitar troca de idiomas (*code-switching*).
  3. **Amostragem por rejeição + rodada 2 de SFT.** Amostre ~600K trajetórias de raciocínio do checkpoint de RL, mantenha apenas aquelas com respostas finais corretas e CoT legível, e combine com ~200K exemplos de SFT que não são de raciocínio (escrita, QA, autocognição). Faça fine-tuning do modelo base novamente.
  4. **GRPO de espectro completo.** Mais uma rodada de RL cobrindo tanto raciocínio (recompensas baseadas em regras) quanto alinhamento geral (recompensas baseadas em preferência de utilidade/inocuidade).

O resultado iguala o o1 em AIME e MATH-500 com pesos abertos, e é pequeno o suficiente para destilar. O mesmo artigo também libera seis modelos densos destilados (de Qwen-1.5B até Llama-70B) fazendo SFT nos traços de raciocínio do R1 — sem RL no aluno. A destilação de um professor forte de RL vence consistentemente o RL do zero na escala do aluno.

**Por que GRPO em vez de PPO para raciocínio.** Três motivos no artigo DeepSeekMath (fev. 2024): (1) nenhuma rede de valor para treinar, reduzindo a memória pela metade; (2) o baseline do grupo lida naturalmente com a recompensa esparsa de fim de trajetória que tarefas de raciocínio produzem; (3) a normalização por prompt torna as vantagens comparáveis entre problemas de dificuldades muito diferentes, o que o único crítico do PPO não consegue fazer.

**Sem busca vs baseado em busca.** Os jogos se ramificaram:

- *Jogos de informação perfeita com longos horizontes* (Go, xadrez): ainda baseados em busca. AlphaZero / MuZero dominam.
- *Raciocínio em LLMs*: sem MCTS ainda em produção; GRPO em rollouts completos, best-of-N para computação na inferência. Process reward models (PRMs) apontam para a volta de busca em nível de passo.

```figure
f3-selfplay-ladder
```

## Construa na prática

O código em `code/main.py` implementa o **GRPO em miniatura**: um bandit com múltiplos grupos de amostras. O algoritmo é o mesmo de um LLM; apenas a política e o ambiente são mais simples. Ele ensina a *perda* e a *vantagem relativa ao grupo*, que é a inovação de 2024 do DeepSeekMath.

### Passo 1: um pequeno ambiente verificador

```python
QUESTIONS = [
    {"prompt": "q1", "correct": 3},
    {"prompt": "q2", "correct": 1},
]

def verify(prompt_idx, answer_token):
    return 1.0 if answer_token == QUESTIONS[prompt_idx]["correct"] else 0.0
```

No GRPO real, o verificador executa testes unitários ou verifica igualdade matemática.

### Passo 2: política: softmax sobre K tokens de resposta por prompt

```python
def policy_probs(theta, p_idx):
    return softmax(theta[p_idx])
```

Equivalente à saída da camada final de um LLM condicionado a um prompt.

### Passo 3: amostragem em grupo e vantagem relativa ao grupo

```python
def grpo_step(theta, p_idx, G=8, beta=0.01, lr=0.1, rng=None):
    probs = policy_probs(theta, p_idx)
    samples = [sample(probs, rng) for _ in range(G)]
    rewards = [verify(p_idx, s) for s in samples]
    mean_r = sum(rewards) / G
    std_r = stddev(rewards) + 1e-8
    advs = [(r - mean_r) / std_r for r in rewards]

    for a, A in zip(samples, advs):
        grad = onehot(a) - probs
        for i in range(len(probs)):
            theta[p_idx][i] += lr * A * grad[i]
    # penalidade KL: puxar theta em direção à referência
    for i in range(len(probs)):
        theta[p_idx][i] -= beta * (theta[p_idx][i] - reference[p_idx][i])
```

A vantagem relativa ao grupo é o truque do DeepSeek de 2024. Não precisa de crítico. O "baseline" é a média do grupo, e a normalização usa o desvio padrão do grupo.

### Passo 4: comparar com o baseline do REINFORCE (sem valor)

Mesma configuração, mesmo custo computacional, REINFORCE puro. O GRPO converge mais rápido e de forma mais estável.

### Passo 5: observar entropia e KL

Mesmos diagnósticos do RLHF: KL média em relação à referência, entropia da política, recompensa ao longo do tempo. Assim que estabilizarem, o treinamento terminou.

## Armadilhas

- **Reward hacking explorando o verificador.** O GRPO herda o risco do RLHF: se o verificador estiver errado ou for explorável, o LLM encontrará a brecha. Verificadores robustos (múltiplos casos de teste, provas formais) importam.
- **Tamanho de grupo pequeno demais.** A variância do baseline da média do grupo cai como $1/G$ (seu erro padrão como $1/\sqrt{G}$). Abaixo de $G = 4$, o sinal de vantagem é ruidoso; a escolha padrão é $G = 8$ a 64.
- **Viés de comprimento.** Conclusões de LLMs de comprimentos diferentes têm log-probabilidades diferentes. Normalize pela contagem de tokens, ou use log-probabilidade em nível de sequência, ou trunque para o comprimento máximo.
- **Ciclos de self-play puro.** Treinamento estilo AlphaZero pode ficar preso em loops de dominância em jogos de soma geral. Mitigado por pools diversos de oponentes (league play, Lição 10).
- **Descompasso entre busca e política.** O AlphaZero treina a política para imitar a saída da busca. Se a rede de política for pequena demais para representar a distribuição da busca, o treinamento estagna.
- **Piso computacional.** MuZero / AlphaZero exigem computação massiva. Uma única ablação costuma consumir centenas de horas de GPU. Existem demonstrações em miniatura (por exemplo, AlphaZero no Connect Four) para aprendizado.
- **Cobertura do verificador.** Testes unitários que passam para uma solução com bug reforçam o bug. Projete verificadores que capturem casos de borda.

## Use na prática

O panorama de RL para jogos em 2026, por domínio:

| Domínio | Método dominante |
|---------|------------------|
| Jogos de tabuleiro de soma zero para dois jogadores (Go, xadrez, shogi) | AlphaZero / MuZero / KataGo |
| Jogos de cartas de informação imperfeita (pôquer) | CFR + deep learning (DeepStack, Libratus, Pluribus) |
| Atari / jogos em pixels | Muesli / MuZero / IMPALA-PPO |
| Estratégia multiplayer em larga escala (Dota, StarCraft) | PPO + self-play + liga (OpenAI Five, AlphaStar) |
| Raciocínio matemático/código em LLMs | GRPO (DeepSeek-R1, Qwen-RL, replicações abertas) |
| Alinhamento de LLMs | DPO / RLHF-PPO (não GRPO; verificador é preferência, não verificável) |
| Robótica | PPO + DR (não é RL para jogos, mas usa as mesmas ferramentas de gradiente de política) |
| Problemas combinatórios | Variantes do AlphaZero (AlphaTensor, AlphaDev) |

A *receita* — self-play, melhoria aumentada por busca, destilação de política — abrange texto, pixels e controle físico. O GRPO é a instância mais jovem; mais estão chegando.

## Entregue

Salve como `outputs/skill-game-rl-designer.md`:

```markdown
---
name: game-rl-designer
description: Design a game-RL or reasoning-RL training pipeline (AlphaZero / MuZero / GRPO) for a given domain.
version: 1.0.0
phase: 9
lesson: 12
tags: [rl, alphazero, muzero, grpo, self-play]
---

Given a target (perfect-info game / imperfect-info / Atari / LLM reasoning / combinatorial), output:

1. Environment fit. Known rules? Markov? Stochastic? Multi-agent? Informs AlphaZero vs MuZero vs GRPO.
2. Search strategy. MCTS (PUCT with learned prior), Gumbel-sampled, best-of-N, or none.
3. Self-play plan. Symmetric self-play / league / offline data / verifier-generated.
4. Target signal. Game outcome / verifier reward / preference / learned model. Include robustness plan.
5. Diagnostics. Win rate vs baseline, ELO curve, verifier pass rate, KL to reference.

Refuse AlphaZero on imperfect-info games (route to CFR). Refuse GRPO without a trusted verifier. Refuse any game-RL pipeline without a fixed baseline opponent set (self-play ELO is uncalibrated otherwise).
```

## Exercícios

1. **Fácil.** Implemente o bandit GRPO em `code/main.py`. Treine em 2 prompts × 4 tokens de resposta cada. Converja em < 1.000 atualizações com $G=8$.
2. **Médio.** Conecte o PPO (recortado) e o REINFORCE puro. Compare a eficiência amostral e a variância da recompensa com o GRPO no mesmo bandit.
3. **Difícil.** Estenda para uma "cadeia de raciocínio" de comprimento 2: o agente emite dois tokens e o verificador recompensa o par. Meça como o GRPO lida com a atribuição de crédito ao longo de sequências de dois passos. (Dica: calcule a vantagem de grupo por *sequência completa* e propague para ambas as posições de token.)

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| MCTS | "Busca em árvore com rede aprendida" | Monte Carlo Tree Search; seleção UCB1/PUCT com prioris $(p, v)$ aprendidas. |
| AlphaZero | "Self-play + MCTS" | Rede de política e valor treinada para corresponder às visitas do MCTS e ao resultado da partida. |
| MuZero | "AlphaZero com modelo aprendido" | Mesmo loop, mas em espaço latente via dinâmica aprendida. |
| GRPO | "PPO sem crítico" | Group Relative Policy Optimization; REINFORCE com baseline da média do grupo + KL. |
| PUCT | "UCB do AlphaZero" | $Q + c \cdot p \cdot \sqrt{N} / (1 + N_a)$ — equilibra estimativa de valor com priori. |
| Self-play | "Agente vs eu passado" | Padrão para soma zero; sinal de treinamento simétrico. |
| League play | "Self-play populacional" | Políticas passadas + atuais + exploiters amostradas como oponentes. |
| Recompensa de verificador | "RL verificável" | A recompensa vem de um verificador determinístico (testes passam, resposta bate). |
| Recompensa de processo | "PRM" | Pontua cada passo de raciocínio, não apenas a resposta final. |

## Leitura adicional

- [Silver et al. (2017). Mastering the game of Go without human knowledge (AlphaGo Zero)](https://www.nature.com/articles/nature24270).
- [Silver et al. (2018). A general reinforcement learning algorithm that masters chess, shogi, and Go through self-play (AlphaZero)](https://www.science.org/doi/10.1126/science.aar6404).
- [Schrittwieser et al. (2020). Mastering Atari, Go, chess and shogi by planning with a learned model (MuZero)](https://www.nature.com/articles/s41586-020-03051-4).
- [Vinyals et al. (2019). Grandmaster level in StarCraft II (AlphaStar)](https://www.nature.com/articles/s41586-019-1724-z).
- [DeepSeek-AI (2024). DeepSeekMath: Pushing the Limits of Mathematical Reasoning in Open Language Models (GRPO)](https://arxiv.org/abs/2402.03300) — o artigo que introduziu o GRPO e o baseline relativo ao grupo.
- [DeepSeek-AI (2025). DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning](https://arxiv.org/abs/2501.12948) — a receita completa de quatro estágios do R1 mais a ablação R1-Zero.
- [Brown et al. (2019). Superhuman AI for multiplayer poker (Pluribus)](https://www.science.org/doi/10.1126/science.aay2400) — CFR + deep learning em escala.
- [Tesauro (1995). Temporal Difference Learning and TD-Gammon](https://dl.acm.org/doi/10.1145/203330.203343) — o artigo que começou tudo.
- [Hugging Face TRL — GRPOTrainer](https://huggingface.co/docs/trl/main/en/grpo_trainer) — a referência de produção para aplicar GRPO com funções de recompensa personalizadas.
- [Qwen Team (2024). Qwen2.5-Math — GRPO replication](https://github.com/QwenLM/Qwen2.5-Math) — replicação aberta da receita do R1 em múltiplas escalas.
- [Sutton & Barto (2018). Ch. 17 — Frontiers of Reinforcement Learning](http://incompleteideas.net/book/RLbook2020.pdf) — a formulação em livro-texto de self-play, busca e "recompensa projetada" que o R1 instancia na escala de LLMs.
