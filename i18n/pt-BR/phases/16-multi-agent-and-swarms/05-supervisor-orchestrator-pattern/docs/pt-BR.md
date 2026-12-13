# Padrão Supervisor / Orquestrador-Worker

> Um agente líder planeja e delega; workers especializados executam em contextos paralelos e reportam de volta. Este é o padrão por trás do sistema Research da Anthropic (Claude Opus 4 como líder, Sonnet 4 como subagentes), medido em +90,2% sobre o Opus 4 de agente único em avaliações internas de pesquisa. O post de engenharia da Anthropic relata que 80% da variância no BrowseComp é explicada apenas pelo uso de tokens — o multiagente vence em grande parte porque cada subagente recebe uma janela de contexto nova. Esta lição constrói o padrão supervisor a partir das primitivas e cobre as lições de engenharia de 2026 vindas de implantações em produção.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib, `threading`), TypeScript
**Pré-requisitos:** Fase 16 · 04 (Modelo primitivo)
**Tempo:** ~75 minutos

## O problema

Pesquisa é a tarefa prototípica em que sistemas de agente único falham. Você pergunta "o que mudou em sistemas multiagente entre 2023 e 2026?". Um único agente lê cinco artigos em sequência, preenche metade do contexto com o texto deles e depois precisa raciocinar sobre todos juntos. Ele esquece o primeiro artigo quando chega ao quinto. Não consegue paralelizar.

O padrão supervisor resolve isso: um agente líder planeja a busca, delega cada subpergunta a um worker e sintetiza. Cada worker recebe sua própria janela de 200 mil tokens para uma pergunta estreita. O líder nunca vê os artigos brutos — apenas os resumos dos workers.

O sistema Research de produção da Anthropic relata +90,2% em avaliações internas de pesquisa em comparação com um único Opus 4. O mesmo post observa que 80% da variância do BrowseComp é explicada *apenas pelo uso de tokens*. Contexto novo por subagente é o mecanismo principal.

## O conceito

### O padrão

```
                  ┌──────────────┐
                  │   Lead       │  plans, decomposes,
                  │  (Opus 4)    │  synthesizes
                  └──┬────┬───┬──┘
                     │    │   │
             ┌───────┘    │   └───────┐
             ▼            ▼           ▼
       ┌─────────┐  ┌─────────┐  ┌─────────┐
       │ Worker1 │  │ Worker2 │  │ Worker3 │
       │(Sonnet) │  │(Sonnet) │  │(Sonnet) │
       └─────────┘  └─────────┘  └─────────┘
          fresh       fresh        fresh
          context     context      context
```

O líder nunca lê o material bruto. Os workers nunca veem o trabalho uns dos outros até o líder sintetizar. Cada seta é um handoff com um artefato estreito.

### Por que funciona

Três mecanismos:

1. **Contexto novo por subagente.** Um worker que explora "herança do FIPA-ACL" não carrega os 40 mil tokens que o líder gastou planejando. Ele recebe uma janela de 200 mil para uma única pergunta.
2. **Especialização via prompt.** O prompt do líder é "decomponha e sintetize", não "pesquise". O prompt de cada worker é estreito: "descubra o que mudou em X". Prompts focados produzem saídas focadas.
3. **Paralelismo.** Os workers rodam de forma concorrente. O tempo de relógio é aproximadamente `max(worker_times) + plan + synthesis`, não `sum(worker_times)`.

### Lições de engenharia (Anthropic 2025)

O post da Anthropic lista várias lições de produção que continuam relevantes em 2026:

- **Escale o esforço conforme a complexidade da consulta.** Consultas simples: um agente, 3 a 10 chamadas de ferramenta. Consultas complexas: 10+ agentes. O líder deve estimar isso, não quem chama.
- **Amplo e depois estreito.** Decomponha primeiro em subperguntas amplas e depois crie mais workers por subpergunta se a resposta justificar profundidade.
- **Implantações arco-íris (rainbow).** Agentes são de longa duração e têm estado. O blue-green tradicional não funciona. A Anthropic usa rainbow: rollout gradual de novas versões enquanto as antigas são drenadas.
- **O uso de tokens domina.** Multiagente consome ~15× os tokens de um agente único. Só use quando o valor da tarefa justificar o custo.

### A virada nativa de grafos

O LangGraph lançou originalmente uma biblioteca `langgraph-supervisor` com um helper de alto nível `create_supervisor`. Em 2025, a LangChain passou a recomendar implementar o padrão supervisor diretamente via tool calling, porque as chamadas de ferramenta dão mais controle sobre *o que o supervisor vê* (engenharia de contexto). A biblioteca ainda funciona; a documentação agora recomenda a forma com tool calling.

### Os modos de falha

- **O líder alucina o plano.** Se o líder gera subperguntas que não decompõem a pergunta real, os workers fazem pesquisa precisa sobre o alvo errado.
- **Workers exploram demais.** Sem limites de escopo explícitos, os workers se desviam da subpergunta atribuída e poluem a etapa de síntese.
- **Conflitos de síntese.** Dois workers retornam fatos contraditórios. O líder deve ou perguntar de novo (adicionar uma rodada) ou registrar a discordância explicitamente. Escolher um lado em silêncio é a pior falha: o usuário nunca fica sabendo que houve discordância.

### Quando o supervisor é a escolha errada

- **Tarefas sequenciais.** Se a etapa 2 realmente precisa da saída da etapa 1, o paralelismo não traz nada. Use um pipeline (CrewAI Sequential, grafo linear do LangGraph).
- **Consultas simples.** Um agente único as resolve mais rápido e mais barato. Use a verificação de "escalar esforço" do líder antes de criar workers.
- **Determinismo estrito.** O supervisor usa delegação escolhida por LLM. Grafos estáticos são melhores quando auditoria/replay importam mais que adaptabilidade.

```figure
supervisor-hierarchy
```

## Construa na prática

`code/main.py` implementa um supervisor com três workers paralelos usando `threading`. O líder decompõe uma consulta em subperguntas, os workers rodam de forma concorrente em cada subpergunta e o líder sintetiza. Sem LLMs reais — os workers são roteirizados para simular buscar e resumir.

Estrutura principal:

- `Lead.plan(query)` divide uma consulta em 3 subperguntas.
- `Worker.run(sub_q)` retorna um resumo falso (poderia ser qualquer agente que usa ferramentas em produção).
- `Lead.run(query)` dispara os workers em threads, faz o join e sintetiza.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

A saída mostra o plano, os traces paralelos dos workers com timestamps de início/fim e a síntese final. Dá para ver os ganhos de tempo de relógio: três workers de 0,3 segundo rodam em ~0,35 segundo, não em 0,9.

## Use na prática

`outputs/skill-supervisor-designer.md` recebe uma consulta do usuário e produz um design do padrão supervisor: prompt de sistema do líder, papéis dos workers, regras de decomposição em subperguntas e o template de síntese. Use antes de construir um novo sistema de agentes no estilo pesquisa.

## Entregue

Checklist antes de implantar um padrão supervisor:

- **Pareamento de modelos.** Líder em um modelo de nível de raciocínio (classe Opus, classe `o3`). Workers em um modelo mais rápido e barato (Sonnet, `o4-mini`).
- **Timeout de worker.** Qualquer worker que exceder 2× o tempo mediano é encerrado; o líder o recria com escopo mais estreito ou segue sem ele.
- **Limite de tokens por worker.** Um limite rígido (digamos 10× a entrada esperada da síntese) evita que um worker descontrolado estoure o orçamento.
- **Observabilidade.** Faça trace do plano do líder, das chamadas de ferramenta de cada worker e da síntese. Essa é a base de qualquer depuração posterior.
- **Rollout rainbow.** Agentes de longa duração com estado precisam de transição gradual de versão, não de troca a quente.

## Exercícios

1. Execute `code/main.py` e depois modifique o líder para criar 5 workers em vez de 3. Observe o efeito no tempo de relógio. Em que número de workers o overhead de criação supera a economia do paralelismo nesta demo?
2. Implemente um timeout de worker: encerre qualquer worker que rode mais de 0,5 segundo e faça o líder sintetizar os resultados restantes. Que observabilidade você precisa para saber que um worker foi cortado?
3. Adicione uma etapa de detecção de conflito à síntese do líder: se dois workers retornarem respostas contraditórias, o líder registra a discordância em vez de escolher uma. Como detectar contradição sem chamar um LLM?
4. Leia o post de engenharia do sistema Research da Anthropic. Liste três práticas que esta demo de brinquedo precisaria adotar para rodar em produção.
5. Compare o `create_supervisor` do LangGraph (legado) com a nova recomendação via tool calling. Qual dá mais controle sobre o que o supervisor vê? Por que a Anthropic passa explicitamente apenas as subrespostas, e não o contexto bruto dos workers, para a síntese?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| Supervisor | "Agente líder" | Um agente orquestrador que planeja, delega e sintetiza. Não faz o trabalho em si. |
| Worker | "Subagente" | Um agente focado, invocado pelo supervisor com escopo estreito e sua própria janela de contexto. |
| Orquestrador-worker | "Padrão supervisor" | A mesma coisa, com outro nome. A literatura de 2026 usa ambos. |
| Contexto novo | "Janela limpa" | O contexto de um worker parte do seu prompt de sistema e da pergunta atribuída, não do histórico do líder. |
| Implantação rainbow | "Rollout gradual" | Agentes de longa duração com estado precisam de drenagem e substituição versionadas, não de blue-green. |
| Dominância de tokens | "Contexto é a variável" | 80% da variância em avaliações de pesquisa vem do total de tokens usados, não da escolha do modelo, segundo a Anthropic. |
| Escalar esforço | "Ajustar o número de agentes à complexidade" | O líder estima a dificuldade da consulta e cria 1 ou 10+ workers de acordo. |
| Conflito de síntese | "Workers discordam" | Dois workers retornam fatos contraditórios; o líder deve expor a discordância, não escolher um em silêncio. |

## Leitura complementar

- [Anthropic engineering — How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) — a referência de produção para o padrão supervisor
- [LangGraph workflows and agents](https://docs.langchain.com/oss/python/langgraph/workflows-agents) — o supervisor com tool calling é agora a forma recomendada
- [LangGraph supervisor reference](https://reference.langchain.com/python/langgraph-supervisor) — o helper legado, ainda usado em produção em 2026
- [OpenAI cookbook — Orchestrating Agents: Routines and Handoffs](https://developers.openai.com/cookbook/examples/orchestrating_agents) — variante de supervisor baseada em handoffs
