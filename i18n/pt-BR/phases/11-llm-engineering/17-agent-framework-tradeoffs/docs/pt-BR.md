# Tradeoffs entre Frameworks de Agentes — Orquestração por Grafo, Papel e Ator

> Todo framework vende a mesma demo (agente de pesquisa gera um relatório) e esconde o mesmo bug (o esquema de estado briga com a camada de orquestração). Escolha o framework cujas abstrações correspondem ao formato do seu problema; todo o resto é cola que você escreve duas vezes.

**Tipo:** Conceito
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Phase 11 · 09 (Function Calling), Phase 11 · 16 (LangGraph)
**Tempo:** ~45 minutos

## O problema

Você tem uma tarefa que precisa de mais de uma chamada de LLM. Talvez seja um fluxo de pesquisa (planejar, buscar, resumir, citar). Talvez seja um pipeline de revisão de código (analisar diff, criticar, corrigir, validar). Talvez seja um assistente de múltiplos turnos que reserva voos, escreve e-mails e envia relatórios de despesas. Você escolhe um framework.

Três dias depois, você descobre que as abstrações do framework vazam. O CrewAI lhe dá papéis, mas briga com você quando o "pesquisador" precisa passar um plano estruturado para o "redator". O AutoGen lhe dá chat entre agentes, mas não tem estado de primeira classe, então seu checkpoint é um pickle de um log de conversa. O LangGraph lhe dá um grafo de estados, mas força você a nomear cada transição antes mesmo de saber o que o agente vai fazer. O Agno lhe dá uma abstração de agente único que grita quando você tenta fazer fanout para três workers concorrentes.

A correção não é "escolher o melhor framework". É alinhar a abstração central do framework ao formato do seu problema. Esta lição desenha esse mapa.

## O conceito

![Matriz de frameworks de agentes: abstração central vs formato do problema](../assets/framework-matrix.svg)

Quatro frameworks dominam o cenário de 2026. Suas abstrações centrais não são iguais.

| Framework | Abstração central | Melhor encaixe | Pior encaixe |
|-----------|-------------------|----------------|--------------|
| **LangGraph** | `StateGraph` — estado tipado, nós, arestas condicionais, checkpointer. | Fluxos com estado explícito e interrupções human-in-the-loop; agentes de produção que precisam de depuração com viagem no tempo. | Brainstorming solto, guiado por papéis, onde a topologia é desconhecida. |
| **CrewAI** | `Crew` — papéis (objetivo, história), tarefas, processo (sequencial ou hierárquico). | Fluxos de RPG ou guiados por persona com um plano curto linear/hierárquico. | Qualquer coisa com estado além do histórico de turnos da equipe; ramificações complexas. |
| **AutoGen** | Par `ConversableAgent` — dois ou mais agentes que falam em turnos até uma condição de saída. | *Diálogo* multiagente (professor-aluno, proponente-crítico, ator-revisor) onde o raciocínio emerge do chat. | Fluxos determinísticos com um DAG conhecido; qualquer coisa que precise de estado durável entre reinicializações. |
| **Agno** | `Agent` — um único LLM + ferramentas + memória, composável em equipes. | Agentes únicos rápidos de construir e equipes leves; forte multimodalidade e drivers de armazenamento embutidos. | Grafos profundos, explicitamente ramificados, com reducers customizados. |

### O que "abstração" realmente significa

A abstração central de um framework é aquilo que você desenha no quadro branco quando apresenta a arquitetura.

- **LangGraph** → você desenha um grafo. Nós são passos, arestas são transições e o objeto de estado em todo ponto é tipado. O modelo mental é uma máquina de estados.
- **CrewAI** → você desenha um organograma. Cada papel tem uma descrição de cargo e um gerente roteia tarefas. O modelo mental é uma pequena equipe de especialistas.
- **AutoGen** → você desenha uma DM do Slack. Dois agentes trocam mensagens; um terceiro entra se você precisar de um moderador. O modelo mental é um chat.
- **Agno** → você desenha uma única caixa com ferramentas penduradas nela. Coloque caixas lado a lado para formar uma equipe. O modelo mental é "agente com baterias incluídas".

### A questão do estado

O estado é onde a maioria das escolhas de framework quebra em produção.

- **LangGraph.** Estado tipado (`TypedDict` ou modelo Pydantic), reducers por campo, checkpointer de primeira classe (SQLite/Postgres/Redis). Retomada, interrupção e viagem no tempo vêm de graça. *(Veja Phase 11 · 16.)*
- **CrewAI.** O estado flui como strings entre tarefas via campo `context`, ou estruturado via `output_pydantic`. Não há armazenamento durável por equipe pronto de fábrica; você acopla o seu próprio se a equipe precisar sobreviver a uma reinicialização.
- **AutoGen.** O estado é o histórico do chat e qualquer `context` definido pelo usuário. Transcrições de conversa persistem; estado arbitrário de fluxo de trabalho não persiste, a menos que você escreva adaptadores.
- **Agno.** Drivers de armazenamento embutidos (SQLite, Postgres, Mongo, Redis, DynamoDB) anexados a um `Agent` via `storage=` — sessões de conversa e memórias de usuário persistem automaticamente. Não é um checkpointer completo de grafo; é um armazenamento de sessão.

### A questão da ramificação

Todo agente não trivial ramifica. Quem decide o ramo importa.

- **LangGraph** — você decide, via arestas condicionais. O roteamento é uma função Python com ramos nomeados. Ramos são de primeira classe no grafo compilado; o checkpointer registra qual ramo foi seguido.
- **CrewAI** — o gerente decide no modo hierárquico; no modo sequencial você decide em tempo de construção. O roteamento fica implícito na lista de tarefas; não existe um "if" de primeira classe fora do prompt do gerente.
- **AutoGen** — os agentes decidem via chat. A ramificação emerge de quem fala em seguida. `GroupChatManager` seleciona o próximo orador; você pode escrever um `speaker_selection_method` à mão, mas o padrão é guiado por LLM.
- **Agno** — o agente decide por qual ferramenta chamar em seguida. Equipes têm um modo coordinator/router/collaborator; ramificações além disso ficam por conta do desenvolvedor.

### A questão da observabilidade

- **LangGraph** — OpenTelemetry via LangSmith ou qualquer exportador OTel. Toda transição de nó é um span de trace; checkpoints funcionam também como traces reproduzíveis. LangSmith é a opção oficial; Langfuse/Phoenix também têm adaptadores.
- **CrewAI** — OpenTelemetry de primeira classe desde o fim de 2025; integrações com Langfuse, Phoenix, Opik, AgentOps.
- **AutoGen** — integração OpenTelemetry via `autogen-core`; AgentOps e Opik têm conectores. A granularidade do tracing é por mensagem de agente, não por nó.
- **Agno** — flag embutida `monitoring=True` além de exportadores OpenTelemetry; integração estreita com Langfuse para traces de sessão.

### Custo e latência

Todos os quatro frameworks adicionam sobrecarga por chamada (lógica do framework, validação, serialização). Ordem aproximada de sobrecarga crescente: Agno ≈ LangGraph < CrewAI ≈ AutoGen. A diferença é dominada por quanto roteamento extra via LLM o framework faz. O gerente hierárquico do CrewAI gasta tokens decidindo quem vai em seguida; o `GroupChatManager` do AutoGen faz o mesmo. O LangGraph só gasta tokens onde você escreve `llm.invoke`. O caminho de agente único do Agno é enxuto.

Quando o custo por execução importa, prefira roteamento explícito (arestas do LangGraph, `speaker_selection_method` do AutoGen) em vez de roteamento selecionado por LLM.

### Interoperabilidade

- **LangGraph** ↔ ferramentas, retrievers e LLMs do **LangChain**. Adaptador MCP de primeira classe (ferramentas importadas como servidores MCP).
- **CrewAI** ↔ ferramentas herdam de `BaseTool`; ferramentas do LangChain, LlamaIndex e MCP se adaptam todas para dentro. Delegação de equipe para equipe via `allow_delegation=True`.
- **AutoGen** → `FunctionTool` encapsula qualquer callable Python; adaptador MCP disponível. Acoplamento forte com o ecossistema AG2 para padrões agente-para-agente.
- **Agno** → decorador `@tool` ou subclasse de BaseTool; adaptador MCP; ferramentas podem ser compartilhadas entre agentes e equipes.

## A habilidade

> Você consegue explicar, em uma frase, por que um determinado framework é o certo para um determinado problema de agente.

Checklist pré-construção:

1. **Desenhe o formato.** Isso é um grafo (estado tipado, transições nomeadas)? Uma encenação de papéis (especialistas passam trabalho adiante)? Um chat (agentes conversam até terminar)? Um único agente com ferramentas?
2. **Decida quem ramifica.** Ramificação decidida pelo desenvolvedor → LangGraph. Decidida por agente-gerente → CrewAI hierárquico. Emergente do chat → AutoGen. Decidida por chamada de ferramenta → Agno.
3. **Verifique o orçamento de estado.** Você precisa retomar de um checkpoint? Viagem no tempo? Interrupções humanas no meio da execução? Se sim, LangGraph é o padrão; sessões do Agno cobrem estado com escopo de conversa.
4. **Verifique o orçamento de custo.** Roteamento selecionado por LLM custa tokens extras por turno. Se o agente roda milhares de vezes por dia, prefira roteamento explícito.
5. **Orce a sobrecarga do framework.** Todo framework é mais uma dependência. Se a tarefa é duas chamadas de LLM e uma ferramenta, escreva 30 linhas de Python puro; nenhum framework é mais barato do que nenhum framework.

Recuse-se a escolher um framework antes de conseguir desenhar o grafo, o organograma, o chat ou a caixa do agente. Recuse-se a escolher um que o force a brigar com o modelo de estado dele para fazer aquilo de que você realmente precisa.

## A matriz de decisão

| Formato do problema | Framework preferido | Por quê |
|---------------------|---------------------|---------|
| DAG de fluxo com estado tipado, aprovações humanas, longa duração | LangGraph | Estado de primeira classe, checkpointer, interrupções, viagem no tempo. |
| Pipeline de pesquisa / redação com papéis distintos | CrewAI (sequencial) ou subgrafos do LangGraph | Papel-por-tarefa é barato de expressar no CrewAI; escale com LangGraph quando a ramificação ficar complexa. |
| Diálogo proponente-crítico ou professor-aluno | AutoGen | Chat entre dois agentes é seu formato nativo. |
| Agente único com ferramentas, sessões, memória | Agno | Configuração mais enxuta, armazenamento e memória embutidos. |
| Milhares de fanouts paralelos com reducers | LangGraph + `Send` | O único com uma API de despacho paralelo de primeira classe. |
| Protótipo rápido, sem compromisso com framework | Python puro + SDK do provedor | Nenhum framework é o framework mais rápido. |

```figure
l5-framework-fit
```

## Exercícios

1. **Fácil.** Pegue a mesma tarefa — "pesquise a sede da Anthropic, escreva um resumo de 200 palavras, cite as fontes" — e implemente-a em LangGraph (quatro nós: planejar, buscar, escrever, citar) e em CrewAI (três papéis: pesquisador, redator, editor). Relate o custo de tokens por execução e as linhas de código.
2. **Médio.** Construa a mesma tarefa em AutoGen (chat pesquisador ↔ redator, editor entra via `GroupChat`) e Agno (um único agente com `search_tools` e `write_tools`, além de um armazenamento de sessão). Classifique as quatro implementações em (a) custo por execução, (b) capacidade de retomar após uma queda, (c) capacidade de injetar uma aprovação humana antes do passo de escrita.
3. **Difícil.** Construa um script de árvore de decisão `pick_framework.py` que receba uma breve descrição do problema (JSON: `{has_typed_state, has_roles, has_dialogue, has_parallel_fanout, needs_resume}`) e retorne uma recomendação com justificativa em uma frase. Verifique-o em seis casos que você mesmo projetar.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Orchestration | "Como os agentes se coordenam" | A camada que decide qual nó/papel/agente executa em seguida. |
| Durable state | "Retomar após uma reinicialização" | Estado que sobrevive à morte do processo, anexado a um checkpoint ou armazenamento de sessão. |
| LLM-selected routing | "Deixar o modelo decidir" | Um LLM planejador escolhe o próximo passo a cada turno; flexível, mas paga tokens em toda decisão. |
| Explicit routing | "O desenvolvedor decide" | Uma função Python ou aresta estática escolhe o próximo passo; barato e auditável. |
| Crew | "Uma equipe do CrewAI" | Papéis + tarefas + processo (sequencial ou hierárquico) vinculados em um único executável. |
| GroupChat | "O chat multiagente do AutoGen" | Uma conversa gerenciada entre N agentes com um seletor de orador. |
| Team (Agno) | "Agno multiagente" | Modo Route / coordinate / collaborate sobre um conjunto de agentes. |
| StateGraph | "O grafo do LangGraph" | Abstração de estado tipado, nó, aresta condicional e checkpointer. |

## Leitura complementar

- [LangGraph documentation](https://langchain-ai.github.io/langgraph/) — StateGraph, checkpointers, interrupções, viagem no tempo.
- [CrewAI documentation](https://docs.crewai.com/) — Crews, Flows, Agents, Tasks, Processes.
- [AutoGen documentation](https://microsoft.github.io/autogen/) — ConversableAgent, GroupChat, teams, tools.
- [Agno documentation](https://docs.agno.com/) — Agent, Team, Workflow, armazenamento, memória.
- [Anthropic — Building effective agents (Dec 2024)](https://www.anthropic.com/research/building-effective-agents) — biblioteca de padrões (encadeamento de prompts, roteamento, paralelização, orchestrator-workers, evaluator-optimizer) agnóstica de framework.
- [Yao et al., "ReAct: Synergizing Reasoning and Acting" (ICLR 2023)](https://arxiv.org/abs/2210.03629) — o loop que todo framework enfeita.
- [Wu et al., "AutoGen: Enabling Next-Gen LLM Applications via Multi-Agent Conversation" (2023)](https://arxiv.org/abs/2308.08155) — o artigo de design do AutoGen.
- [Park et al., "Generative Agents: Interactive Simulacra of Human Behavior" (UIST 2023)](https://arxiv.org/abs/2304.03442) — base de encenação de papéis sobre a qual pilhas de persona no estilo CrewAI se apoiam.
- Phase 11 · 16 (LangGraph) — o framework contra o qual esta lição faz benchmark.
- Phase 11 · 19 (Reflexion) — um padrão que mapeia de forma limpa para o LangGraph, mas desajeitada para o CrewAI.
- Phase 11 · 22 (Production observability) — como instrumentar qualquer framework que você escolher.
