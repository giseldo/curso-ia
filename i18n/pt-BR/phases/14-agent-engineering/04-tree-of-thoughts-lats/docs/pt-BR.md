# Tree of Thoughts e LATS: Busca Deliberada

> Uma única trajetória de chain-of-thought não tem espaço para retroceder (backtrack). O ToT (Yao et al., 2023) transforma o raciocínio em uma árvore com autoavaliação em cada nó. O LATS (Zhou et al., 2024) unifica ToT com ReAct e Reflexion sob Monte Carlo Tree Search. O Game of 24 vai de 4% (CoT) para 74% (ToT); o LATS atinge 92,7% pass@1 no HumanEval.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 01 (Loop do Agente), Fase 14 · 03 (Reflexion)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Enquadrar o raciocínio como busca: nós são "pensamentos", arestas são "expansões", valor é "quão promissor".
- Implementar uma busca em árvore BFS no estilo ToT em stdlib com pontuação de autoavaliação.
- Estender para um loop LATS MCTS de brinquedo com select / expand / simulate / backpropagate.
- Decidir quando a busca vale o multiplicador de tokens (Game of 24, geração de código) e quando uma única trajetória basta (perguntas e respostas simples).

## O problema

Chain-of-thought é uma caminhada linear. Se o primeiro passo estiver errado, todo passo subsequente trabalha sobre uma premissa ruim. No Game of 24 (usar quatro dígitos com + − × ÷ para chegar a 24), o GPT-4 com CoT atinge 4% de acurácia. O modelo escolhe a subexpressão errada cedo e não consegue se recuperar.

O que o raciocínio precisa é da capacidade de propor múltiplos candidatos, avaliá-los, escolher os promissores e retroceder quando becos sem saída aparecem. Isso é busca. Tree of Thoughts e LATS são as duas formulações canônicas.

## O conceito

### Tree of Thoughts (Yao et al., NeurIPS 2023)

Cada nó é um passo intermediário coerente ("um pensamento"). Cada nó pode se expandir em K pensamentos filhos. O LLM autoavalia cada nó com um prompt de pontuação. A busca explora a árvore — BFS, DFS ou beam search.

```
                     (root: "find 24 from 4 6 4 1")
                    /               |            \
           ("6 - 4 = 2")    ("4 + 1 = 5")    ("4 * 6 = 24")  <- Score: HIGH
              /   \              |                  |
          ...    ...          ...                finish
```

A autoavaliação é a peça estrutural. O artigo mostra três variantes: classificação `sure / likely / impossible`, pontuação numérica `1..10` e votação entre candidatos. Todas as três superam o CoT substancialmente no Game of 24 (4% -> 74% com GPT-4).

### LATS (Zhou et al., ICML 2024)

O LATS unifica ToT, ReAct e Reflexion sob MCTS. O LLM desempenha três papéis:

- **Política (Policy)**: propor próximas ações candidatas (estilo ReAct).
- **Função de valor (Value function)**: pontuar uma trajetória parcial (autoavaliação estilo ToT).
- **Self-reflector**: na falha, escrever uma reflexão em linguagem natural (estilo Reflexion) e usá-la para semear novamente rollouts futuros.

O feedback do ambiente (observações) se mistura na função de valor para que a busca seja informada por resultados reais de ferramentas, não apenas opiniões do modelo. Resultados na época do artigo: HumanEval pass@1 de 92,7% com GPT-4 (SOTA), média no WebShop de 75,9 com GPT-3.5 (aproximando-se de fine-tuning baseado em gradiente).

### MCTS, minimamente

Quatro fases por iteração:

1. **Select** — caminhar da raiz até uma folha usando UCT (upper confidence bound for trees).
2. **Expand** — gerar K filhos via política.
3. **Simulate** — fazer rollout a partir de um filho usando a política, pontuar a folha com a função de valor (ou recompensa do ambiente).
4. **Backpropagate** — atualizar contagens de visitas e estimativas de valor subindo pelo caminho.

Fórmula UCT: `Q(s, a) + c * sqrt(ln N(s) / N(s, a))`. O primeiro termo é explotação (exploitation); o segundo é exploração (exploration). Ajuste `c` por tarefa.

### A realidade do custo

Busca explode tokens. ToT no Game of 24 usa 100–1000x os tokens do CoT. O LATS é semelhante. Isso não é grátis; reserve a busca para:

- Tarefas em que uma única trajetória é demonstravelmente insuficiente (Game of 24, código complexo).
- Tarefas em que o tempo de relógio (wall-clock) importa menos do que a corretude.
- Tarefas com uma função de valor barata e confiável (testes unitários para código, alvo explícito para matemática).

Se a sua tarefa tem uma única resposta certa e um avaliador ruidoso, a busca frequentemente piora as coisas — ela encontra uma resposta errada com "boa pontuação".

### Posicionamento em 2026

A maioria dos agentes em produção não executa LATS. Eles executam ReAct com verificação ancorada em ferramentas (CRITIC, Lição 05). A busca aparece em nichos especializados:

- Agentes de código que rodam testes como função de valor (estilo HumanEval).
- Agentes de deep-research que exploram múltiplos caminhos de consulta.
- Workflows pesados em planejamento dentro de subgrafos do LangGraph.

O AlphaEvolve (Lição 11) é o extremo de 2025: busca evolutiva sobre código, aptidão verificável por máquina, ganhos de fronteira (primeira melhoria em matmul 4x4 em 56 anos).

```figure
tree-of-thoughts
```

## Construa na prática

`code/main.py` implementa:

- Um pequeno BFS de ToT em uma tarefa estilizada de "escolher operações aritméticas".
- Um loop LATS MCTS de brinquedo na mesma tarefa (Select / Expand / Simulate / Backpropagate) com seleção UCT.
- Uma função de valor que compõe uma pontuação simbólica mais uma pontuação de autoavaliação.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

O rastro mostra o ToT expandindo três candidatos por nó com BFS, comparado ao LATS convergindo para o melhor rollout via MCTS. Contagens de tokens impressas para ambos.

## Use na prática

O LangGraph entrega exploração estilo ToT como padrões de subgrafo; o blog da equipe do LangChain sobre LATS (maio de 2024) é o tutorial de referência. O LlamaIndex traz um agente `TreeOfThoughts`. Para a maioria dos agentes de produção em 2026, esse padrão vive atrás de um portão `if task_complexity > threshold: use_search()` — veja o padrão evaluator-optimizer na Lição 05.

## Entregue

`outputs/skill-search-policy.md` seleciona entre ReAct linear, ToT, LATS e busca evolutiva dados o formato da tarefa, o orçamento e a fidelidade do avaliador.

## Exercícios

1. Execute o LATS de brinquedo com UCT c=0.1 vs c=2.0. O que muda no rastro?
2. Troque a função de valor por um pontuador mais ruidoso (adicione ruído aleatório). O MCTS ainda encontra a melhor folha? Qual é a razão sinal-ruído mínima que ele tolera?
3. Implemente ToT com beam-search (mantenha o top-k em cada nível) e compare com BFS. Qual é melhor com um orçamento apertado de tokens?
4. Leia a Seção 5.1 do LATS. Reproduza a contagem de trajetórias no HumanEval: quantos rollouts são necessários para atingir o pass@1 reportado?
5. Leia a discussão do artigo do LATS sobre "when LATS helps less". Escreva uma regra de decisão de um parágrafo mapeando formato de tarefa para estratégia de busca.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Tree of Thoughts | "CoT com ramificações" | Yao et al. — árvore de nós de pensamento com autoavaliação |
| LATS | "MCTS para LLMs" | Zhou et al. — unifica ToT + ReAct + Reflexion sob MCTS |
| UCT | "Limite superior de confiança" | Fórmula de seleção que equilibra explotação (Q) e exploração (ln N / n) |
| Função de valor | "Quão bom é este estado" | Pontuação do LLM via prompt ou recompensa do ambiente; alimenta o backprop |
| Política | "Propositor de ações" | Gerador estilo ReAct; emite próximos pensamentos/ações candidatos |
| Rollout | "Trajetória simulada" | Caminhada de um nó até uma folha usando a política, pontuada com o valor |
| Backpropagate | "Atualizar ancestrais" | Empurra a recompensa da folha caminho acima, atualizando contagens de visitas e Q |
| Custo de busca | "Explosão de tokens" | 100–1000x o CoT no Game of 24; orce antes de adotar |

## Leitura adicional

- [Yao et al., Tree of Thoughts (arXiv:2305.10601)](https://arxiv.org/abs/2305.10601) — o artigo canônico
- [Zhou et al., LATS (arXiv:2310.04406)](https://arxiv.org/abs/2310.04406) — MCTS com feedback estilo Reflexion
- [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview) — padrões de subgrafo para busca
- [AlphaEvolve (arXiv:2506.13131)](https://arxiv.org/abs/2506.13131) — busca evolutiva com avaliadores programáticos
