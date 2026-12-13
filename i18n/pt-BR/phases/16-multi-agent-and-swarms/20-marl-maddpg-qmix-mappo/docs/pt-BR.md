# MARL — MADDPG, QMIX, MAPPO

> A herança de aprendizado por reforço da coordenação multiagente, que ainda informa sistemas de agentes LLM em 2026. **MADDPG** (Lowe et al., NeurIPS 2017, arXiv:1706.02275) introduziu o Treinamento Centralizado, Execução Descentralizada (CTDE): cada crítico vê os estados e ações de todos os agentes durante o treinamento; em tempo de teste apenas os atores locais executam. Funciona para cenários cooperativos, competitivos e mistos. **QMIX** (Rashid et al., ICML 2018, arXiv:1803.11485) é decomposição de valor com uma rede de mistura monotônica; os Qs por agente se combinam em um Q conjunto para que `argmax` se distribua de forma limpa — dominante no *StarCraft Multi-Agent Challenge* (SMAC). **MAPPO** (Yu et al., NeurIPS 2022, arXiv:2103.01955) é PPO com uma função de valor centralizada; "surpreendentemente eficaz" em *particle-world*, SMAC, *Google Research Football* e Hanabi com ajuste mínimo. Estes sustentam políticas de treinamento para equipes de agentes que precisam agir de forma descentralizada. O MAPPO é a **linha de base padrão de MARL cooperativo em 2026**. Esta lição constrói cada um em um pequeno brinquedo de *grid-world* e fixa as três ideias na memória muscular antes de tocar no treinamento de agentes LLM.

**Tipo:** Aprender
**Linguagens:** Python (stdlib, implementações pequenas sem NumPy), TypeScript
**Pré-requisitos:** Fase 09 (Aprendizado por Reforço), Fase 16 · 09 (Redes de Enxame Paralelas)
**Tempo:** ~90 minutos

## O problema

Sistemas de agentes LLM treinam cada vez mais políticas para coordenação inter-agentes: quando delegar, quando agir, qual par chamar. A literatura que ensina como treinar tais políticas é *Multi-Agent Reinforcement Learning* (MARL), que precede a onda dos LLMs e possui um conjunto pequeno de algoritmos dominantes.

Ler artigos de MARL sem o vocabulário de padrões é doloroso. Treinamento centralizado com execução descentralizada (CTDE), decomposição de valor e críticos centralizados não são jargões — são respostas específicas para problemas específicos:

- RL independente (cada agente aprende sozinho) é não estacionário da perspectiva de cada agente. Ruim.
- RL centralizado (um agente controla tudo) não escala e viola restrições de execução.
- O CTDE obtém o melhor dos dois: treina com informação global, implanta com políticas locais.

## O conceito

### Três ambientes usados pelos artigos

- **Particle World (*multi-agent particle env*).** Física 2D simples com tarefas cooperativas/competitivas. Campo de testes original do MADDPG.
- **StarCraft Multi-Agent Challenge (SMAC).** Microgerenciamento cooperativo, observação parcial. Campo de testes do QMIX. Ações discretas, estados contínuos.
- **Google Research Football, Hanabi, MPE.** Linhas de base do MAPPO.

Ambientes diferentes têm tipos diferentes de ação/observação. Os algoritmos se ajustam de acordo.

### MADDPG (2017) — o padrão CTDE

Cada agente `i` tem um ator `mu_i(o_i)` que mapeia sua própria observação para uma ação. Cada agente também tem um crítico `Q_i(x, a_1, ..., a_n)` que vê todas as observações e todas as ações durante o treinamento. O ator é atualizado por gradiente de política contra a avaliação do crítico.

```text
actor update:    grad_theta_i J = E[grad_theta mu_i(o_i) * grad_a_i Q_i(x, a_1..n) at a_i=mu_i(o_i)]
critic update:   TD on Q_i(x, a_1..n) given next-state joint estimate
```

Por que CTDE: em tempo de treinamento, sabemos as ações de todos; usamos isso para reduzir a variância em cada crítico. Em tempo de implantação, cada agente vê apenas `o_i` e chama `mu_i(o_i)`.

Modo de falha: críticos crescem com N agentes (a entrada inclui todas as ações). Não escala além de ~10 agentes sem aproximações.

### QMIX (2018) — decomposição de valor

Apenas cooperativo. O valor de ação conjunto `Q_tot` é uma função de mistura monotônica dos Q-valores por agente:

```math
Q_{\text{tot}}(\tau, a) = f\big(Q_1(\tau_1, a_1), \ldots, Q_n(\tau_n, a_n)\big), \quad \frac{\partial f}{\partial Q_i} \ge 0
```

A monotonicidade garante que `argmax_a Q_tot` possa ser calculado por cada agente escolhendo `argmax_{a_i} Q_i` independentemente. Essa é **exatamente a propriedade de execução descentralizada** de que você precisa. Em tempo de treinamento, uma rede de mistura produz `Q_tot` a partir dos Qs por agente.

Por que o QMIX vence no SMAC: o microgerenciamento cooperativo de StarCraft tem agentes homogêneos, observações locais e recompensa global — encaixe perfeito para decomposição de valor.

Modo de falha: a restrição de monotonicidade é restritiva; algumas tarefas têm estruturas de recompensa que não são monotonicamente decomponíveis (um agente se sacrificando pela equipe). Extensões (QTRAN, QPLEX) relaxam isso.

### MAPPO (2022) — o padrão subestimado

Multi-Agent PPO: PPO com uma função de valor centralizada. Cada agente tem sua própria política; todos os agentes compartilham (ou têm por agente) funções de valor que veem o estado completo. Yu et al. 2022 compararam o MAPPO contra MADDPG, QMIX e suas extensões em cinco benchmarks e descobriram:

- O MAPPO iguala ou supera métodos de MARL *off-policy* em *particle-world*, SMAC, *Google Research Football*, Hanabi e MPE.
- Ajuste mínimo de hiperparâmetros necessário.
- Treinamento estável; reproduzível entre sementes (*seeds*).

A comunidade subestimou o MARL *on-policy* até este artigo. Em 2026, o MAPPO é a linha de base padrão para MARL cooperativo; qualquer novo método precisa superá-lo.

### Por que engenheiros de agentes LLM devem se importar

Três usos diretos:

1. **Treinamento de roteador.** Um meta-agente escolhe qual subagente lida com uma tarefa. Este é um problema de MARL com N subagentes descentralizados e um roteador centralizado. O MAPPO se encaixa.
2. **Emergência de papéis.** Em simulações de agentes generativos, treinar agentes para adotar papéis complementares ao longo do tempo é um problema de MARL disfarçado. A decomposição de valor estilo QMIX força a complementaridade por construção.
3. **Uso multiagente de ferramentas.** Quando agentes compartilham ferramentas e competem por orçamento, treiná-los via CTDE produz políticas locais implantáveis que respeitam restrições de recursos.

Ressalva prática: em 2026, a maioria dos sistemas de agentes LLM em produção usa prompts para suas políticas em vez de treiná-las. O MARL entra quando você tem (a) muitos dados de interação, (b) um sinal de recompensa claro e (c) disposição para investir em infraestrutura de treinamento.

### CTDE como padrão de design além do RL

Mesmo sem treinamento, o CTDE é um padrão arquitetural útil:

- Durante o *design*, assuma visibilidade total da equipe.
- Em *runtime*, imponha execução descentralizada: cada agente vê apenas `o_i`.

O padrão força você a manter explícito o estado por agente e a pensar sobre observabilidade parcial desde o início. Muitos sistemas multiagente em produção assumem silenciosamente estado compartilhado em todo lugar — a disciplina do CTDE previne isso.

### O problema da não estacionariedade

Quando múltiplos agentes aprendem simultaneamente, o ambiente de cada agente (que inclui as políticas dos outros) é não estacionário. Provas clássicas de RL de agente único quebram. Todos os algoritmos de MARL desta lição endereçam isso:

- MADDPG: o crítico global vê todas as ações, então sua estimativa de valor é estacionária.
- QMIX: a decomposição de valor move o aprendizado para um espaço de Q-conjunto onde a otimalidade é bem definida.
- MAPPO: a função de valor centralizada amortece a variância vinda das mudanças de política dos outros.

Em sistemas de agentes LLM, a não estacionariedade se manifesta como "meu agente funcionava no mês passado, agora que o outro agente *upstream* mudou, o meu se comporta mal". Treinar MARL com CTDE é a correção fundamentada; correções em nível de prompt são mais rápidas, mas menos duráveis.

### O que esta lição NÃO cobre

Treinar redes reais é um tópico da Fase 09. Esta lição constrói versões com políticas roteirizadas que demonstram os padrões de CTDE, decomposição de valor e valor centralizado sem atualizações de gradiente. O objetivo é internalizar os padrões antes de pegar uma biblioteca completa de MARL (PyMARL, MARLlib, RLlib multi-agent).

```figure
sw-ctde
```

## Construa na prática

`code/main.py` implementa três demonstrações de padrões, todas em um pequeno *grid-world* cooperativo de 2 agentes:

- Ambiente: 2 agentes em uma grade 4x4, uma pílula de recompensa. Recompensa = 1 se qualquer agente alcançar a pílula; a tarefa termina.
- `IndependentAgents` — cada agente trata os outros como ambiente. Linha de base.
- `MADDPGStyle` — crítico centralizado calcula um valor conjunto; políticas de ator atualizam a partir dele. Melhoria de política roteirizada.
- `QMIXStyle` — decomposição de valor com um misturador monotônico.
- `MAPPOStyle` — função de valor centralizada; políticas atualizam contra a linha de base compartilhada.

Todos os quatro executam os mesmos episódios e relatam a média de passos até o objetivo. As variantes CTDE convergem para caminhos mais curtos do que a linha de base independente.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

Saída esperada: agentes independentes levam ~6 passos em média; variantes CTDE convergem para ~3,5 passos (o ótimo para a grade 4x4 é 3). A diferença de padrão aparece apesar das políticas roteirizadas.

## Use na prática

`outputs/skill-marl-picker.md` é uma *skill* que escolhe um algoritmo MARL para uma dada tarefa multiagente: cooperativo vs competitivo, homogêneo vs heterogêneo, tipo de espaço de ações, escala, sinal de recompensa.

## Entregue

MARL em produção é raro. Quando você o usar:

- **Comece com MAPPO.** O artigo de 2022 estabeleceu-o como a linha de base; reproduzi-lo primeiro economiza semanas perseguindo métodos mais sofisticados.
- **Registre o fluxo de observação e ação de cada agente.** Depurar MARL sem rastros por agente é inviável.
- **Separe o código de treinamento do código de execução.** CTDE é uma disciplina; faça o caminho de execução realmente ver apenas `o_i`.
- **Aviso sobre *reward shaping*.** MARL é extremamente sensível ao design de recompensa. Um único bug de coordenação na modelagem da recompensa e os agentes aprendem a explorá-lo. Execute testes adversariais.
- **Para agentes LLM**, considere políticas em nível de prompt primeiro. Só invista em treinamento MARL quando dados de interação + sinal de recompensa + infraestrutura estiverem todos presentes.

## Exercícios

1. Execute `code/main.py`. Meça a diferença de passos até o objetivo entre agentes independentes e estilo MAPPO. A diferença cresce ou diminui em uma grade 6x6?
2. Implemente uma variante competitiva: dois agentes, uma pílula, apenas o primeiro a chegar ganha recompensa. Qual padrão lida com competição de forma limpa? Historicamente, o MADDPG.
3. Leia MADDPG (arXiv:1706.02275) Seção 3. Implemente a regra exata de atualização do crítico simbolicamente em pseudocódigo com suas próprias palavras.
4. Leia MAPPO (arXiv:2103.01955). Por que os autores argumentam que valor centralizado + PPO supera o MARL *off-policy* em seus benchmarks? Liste os três argumentos mais fortes.
5. Aplique CTDE como um padrão de design a um sistema hipotético de agentes LLM (ex.: agente pesquisador + resumidor + programador). Qual é a informação conjunta disponível em tempo de design que não está disponível em tempo de execução?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| MARL | "RL Multiagente" | Aprendizado por reforço para sistemas multiagente. |
| CTDE | "Treinamento Centralizado, Execução Descentralizada" | Treina com info global; implanta com políticas locais. |
| MADDPG | "DDPG Multiagente" | CTDE com crítico por agente vendo todas as observações + ações. |
| QMIX | "Decomposição de valor" | Mistura monotônica de Qs por agente. Cooperativo. |
| MAPPO | "PPO Multiagente" | PPO com função de valor centralizada. Linha de base padrão de 2026. |
| Decomposição de valor | "Soma de Qs individuais" | Q conjunto representado como uma função monotônica dos Qs por agente. |
| Não estacionariedade | "Alvos móveis" | O ambiente de cada agente muda conforme os outros aprendem. O problema central do MARL. |
| On-policy / off-policy | "Aprender do atual / replay" | PPO é *on-policy* (MAPPO); DDPG e Q-learning são *off-policy*. |
| SMAC | "StarCraft Multi-Agent Challenge" | Benchmark de microgerenciamento cooperativo; terreno nativo do QMIX. |

## Leitura adicional

- [Lowe et al. — Multi-Agent Actor-Critic for Mixed Cooperative-Competitive Environments](https://arxiv.org/abs/1706.02275) — MADDPG; NeurIPS 2017
- [Rashid et al. — QMIX: Monotonic Value Function Factorisation for Deep Multi-Agent Reinforcement Learning](https://arxiv.org/abs/1803.11485) — QMIX; ICML 2018
- [Yu et al. — The Surprising Effectiveness of PPO in Cooperative Multi-Agent Games](https://arxiv.org/abs/2103.01955) — MAPPO; NeurIPS 2022
- [Post no blog do BAIR sobre MAPPO](https://bair.berkeley.edu/blog/2021/07/14/mappo/) — apresentação acessível do resultado do MAPPO
- [Repositório SMAC](https://github.com/oxwhirl/smac) — *StarCraft Multi-Agent Challenge*
