# O Modelo de Primitivas Multiagente

> Quatro primitivas, nada mais — o agente, o handoff, o estado compartilhado, o orquestrador — abrangem um espaço de design quadridimensional, e os principais frameworks multiagente lançados em 2026 (AutoGen, LangGraph, CrewAI, OpenAI Agents SDK, Microsoft Agent Framework) são pontos dentro dele. Esta lição constrói essas primitivas do zero, executa um sistema simples com todas as quatro e depois mapeia cada grande framework nos mesmos eixos para que você consiga ler qualquer novo lançamento em um parágrafo.

**Tipo:** Aprendizado
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 (Engenharia de Agentes), Fase 16 · 01 (Por que Multiagente)
**Tempo:** ~60 minutos

## O problema

A cada seis meses um novo framework multiagente é lançado. AutoGen em 2023. CrewAI em 2024. LangGraph e OpenAI Swarm em 2024. Google ADK em abril de 2025. Microsoft Agent Framework RC em fevereiro de 2026. Cada comunicado à imprensa afirma ser "a abstração certa".

Se você tentar aprendê-los um de cada vez, vai se esgotar. As APIs parecem diferentes. As documentações discordam sobre o que é um "agente". Um framework chama sua memória compartilhada de "blackboard", outro chama de "message pool", um terceiro chama de "StateGraph". Você começa a suspeitar que a área está apenas girando em círculos.

Não está. Por baixo do marketing, as quatro primitivas são estáveis. Aprenda-as uma vez e leia qualquer novo framework em um parágrafo.

## O conceito

### As quatro primitivas

1. **Agente** — um prompt de sistema mais uma lista de ferramentas. Sem estado (stateless); cada execução começa a partir do seu prompt de sistema e do histórico atual de mensagens.
2. **Handoff** — uma transferência estruturada de controle de um agente para outro. Mecanicamente, uma chamada de ferramenta que retorna um novo agente ou uma aresta de grafo que segue uma condição.
3. **Estado compartilhado** — qualquer estrutura de dados que mais de um agente consegue ler (às vezes escrever). Pool de mensagens, blackboard, armazenamento chave-valor, memória vetorial.
4. **Orquestrador** — quem decide quem fala em seguida. Opções: um grafo explícito (determinístico), um seletor de falante via LLM (flexível), a chamada de handoff do último falante (OpenAI Swarm) ou um escalonador sobre uma fila (arquitetura de enxame).

Esse é todo o espaço de design. Cada framework escolhe padrões para cada eixo; o restante é sintaxe de superfície.

### Como cada framework de 2026 se mapeia para isso

| Framework | Agente | Handoff | Estado compartilhado | Orquestrador |
|-----------|--------|---------|----------------------|--------------|
| OpenAI Swarm / Agents SDK | `Agent(instructions, tools)` | ferramenta retorna Agent | problema do chamador | a próxima chamada de handoff do LLM |
| AutoGen v0.4 / AG2 | `ConversableAgent` | seletor de falante no GroupChat | pool de mensagens | função seletora (LLM ou round-robin) |
| CrewAI | `Agent(role, goal, backstory)` | `Process.Sequential / Hierarchical` | saídas de Task encadeadas | LLM gerente ou ordem estática |
| LangGraph | função de nó | aresta de grafo + condição | redutor de `StateGraph` | o grafo, determinístico |
| Microsoft Agent Framework | agente + padrões de orquestração | específico do padrão | thread / contexto | específico do padrão |
| Google ADK | agente + cartão A2A | tarefa A2A | artefatos A2A | o host decide |

As diferenças de superfície parecem enormes. Por baixo: os mesmos quatro botões.

### Por que isso importa

Quando você enxerga as primitivas, comparar frameworks vira uma lista de verificação curta:

- O orquestrador confia no LLM para rotear (Swarm) ou fixa o roteamento em código (LangGraph)?
- O estado compartilhado é histórico completo (GroupChat) ou projetado (redutor do StateGraph)?
- Os agentes podem modificar os prompts uns dos outros (gerente do CrewAI) ou apenas fazer handoff (Swarm)?

Essas três perguntas respondem a 80% de qual framework se encaixa em um determinado problema. Você para de procurar "o melhor framework multiagente" e começa a projetar para o eixo que realmente importa.

### A percepção sobre ausência de estado

Toda primitiva, exceto o estado compartilhado, é sem estado (stateless). Agente é uma função de (prompt, ferramentas). Handoff é uma chamada de função. Orquestrador é um escalonador. **A única coisa com estado no sistema é o estado compartilhado.** É aí que moram todos os bugs interessantes: envenenamento de memória (Lição 15), ordenação de mensagens, versionamento, contenção de escrita.

Frameworks que escondem o estado compartilhado (Swarm) empurram o problema para o chamador. Frameworks que o centralizam (checkpoint do LangGraph, pool do AutoGen) tornam-no inspecionável, mas transferem o custo de coordenação para a implementação do estado compartilhado.

### Anatomia de uma única primitiva

#### Agente

```text
Agent = (system_prompt, tools, model, optional_name)
```

Sem memória. Sem estado. Dois agentes com o mesmo prompt de sistema e as mesmas ferramentas são intercambiáveis. Tudo o que parece estado por agente está, na verdade, no estado compartilhado ou no protocolo de handoff.

#### Handoff

```text
Handoff = (from_agent, to_agent, reason, payload)
```

Três implementações dominam:

- **Retorno de função** — a ferramenta retorna o próximo agente. Esse é o padrão do OpenAI Swarm. Os agentes carregam o roteamento em seus esquemas de ferramentas.
- **Aresta de grafo** — LangGraph. As arestas são declarativas. O LLM produz um valor; uma condição seleciona o próximo nó.
- **Seleção de falante** — AutoGen GroupChat. Uma função seletora (às vezes ela própria uma chamada de LLM) lê o pool e escolhe quem fala em seguida.

#### Estado compartilhado

```text
SharedState = { messages: [], artifacts: {}, context: {} }
```

No mínimo, uma lista de mensagens. Frequentemente mais: artefatos estruturados (saídas de Task do CrewAI), contexto tipado (redutores do LangGraph), memória externa (MCP, banco vetorial).

Duas topologias: **pool completo** (todo agente vê toda mensagem) e **projetado** (agentes veem uma visão restrita ao seu papel). Pools completos são simples e escalam mal. Pools projetados escalam, mas exigem design de esquema antecipado.

#### Orquestrador

```text
Orchestrator = ({state, last_speaker}) -> next_agent
```

Quatro sabores:

- **Estático** — o grafo é fixado em tempo de construção (LangGraph determinístico, CrewAI Sequential).
- **Selecionado por LLM** — um LLM lê o pool e escolhe o próximo falante (AutoGen, CrewAI Hierarchical).
- **Orientado a handoff** — o agente atual decide chamando uma ferramenta de handoff (Swarm).
- **Orientado a fila** — trabalhadores puxam de uma fila compartilhada; nenhum próximo falante explícito (arquiteturas de enxame, Matrix).

### O que muda entre frameworks

Depois que as primitivas estão fixadas, as decisões de design restantes são:

- **Estratégia de memória** — efêmera vs checkpointing durável (checkpointer do LangGraph).
- **Limite de segurança** — quem pode aprovar um handoff (human-in-the-loop).
- **Contabilização de custos** — orçamentos de tokens por agente.
- **Observabilidade** — rastreamento de handoffs, persistência de estado para replay.

Tudo isso é implementável sobre as primitivas. Nenhuma dessas coisas é uma nova primitiva.

```figure
a5-primitive-radar
```

## Construa na prática

`code/main.py` implementa as quatro primitivas em ~150 linhas de Python usando apenas a biblioteca padrão. Sem LLM real — cada agente é uma política roteirizada para que o foco permaneça na estrutura de coordenação.

O arquivo exporta:

- `Agent` — uma dataclass com nome, prompt de sistema, ferramentas e função de política.
- `Handoff` — uma função que retorna um novo agente.
- `SharedState` — um pool de mensagens seguro para threads (thread-safe).
- `Orchestrator` — três variantes: `StaticOrchestrator`, `HandoffOrchestrator`, `LLMSelectorOrchestrator` (simulado).

A demonstração executa o mesmo pipeline de três agentes (pesquisar → escrever → revisar) por todos os três tipos de orquestrador e imprime o pool de mensagens ao final. Você pode ver que as saídas diferem apenas em *quem escolhe o próximo*; os agentes e o estado compartilhado são idênticos entre as execuções.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

Saída esperada: três execuções de orquestrador, uma por padrão. Cada uma imprime o pool final de mensagens. A execução orientada a handoff alcança menos agentes se o pesquisador decidir que terminou cedo — esse é o trade-off do roteamento por LLM em miniatura.

## Use na prática

`outputs/skill-primitive-mapper.md` é uma skill que lê qualquer base de código multiagente ou documentação de framework e retorna o mapeamento das quatro primitivas. Execute-a em um novo lançamento de framework para obter um entendimento em um parágrafo antes de ler a documentação em profundidade.

## Entregue

Antes de adotar um novo framework, escreva o mapeamento de primitivas para ele. Se você não conseguir, a documentação está incompleta ou o framework está inventando uma quinta primitiva (raro — verifique se há algum sabor de estado compartilhado que você ainda não viu).

Fixe o mapeamento no seu documento de arquitetura. Quando um novo membro da equipe entrar, envie o mapeamento antes da documentação da API. Quando versões do framework mudarem, faça o diff do mapeamento, não do changelog.

## Exercícios

1. Execute `code/main.py` três vezes com políticas de agente diferentes. Observe como a escolha do orquestrador muda quais agentes são executados.
2. Implemente um quarto tipo de orquestrador: um orientado a fila, no qual agentes consultam o estado compartilhado em busca de trabalho. Que deadlock pode acontecer e como você o detecta?
3. Pegue o quickstart do LangGraph (https://docs.langchain.com/oss/python/langgraph/workflows-agents) e reescreva-o como as quatro primitivas. Quais abstrações do LangGraph mapeiam 1:1 e quais são wrappers de conveniência?
4. Leia o cookbook do OpenAI Swarm (https://developers.openai.com/cookbook/examples/orchestrating_agents). Identifique qual das quatro primitivas o Swarm torna mais ergonômica e qual ele empurra para o chamador.
5. Encontre um framework nesta tabela que esconda totalmente o estado compartilhado. Explique o que quebra quando agentes precisam se coordenar entre handoffs sem reler o histórico.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Agente | "Um LLM com ferramentas" | Uma tripla `(system_prompt, tools, model)`. Sem estado. |
| Handoff | "Transferência de controle" | Uma chamada estruturada que nomeia o próximo agente e um payload opcional. Três implementações: retorno de função, aresta de grafo, seleção de falante. |
| Estado compartilhado | "Memória" / "contexto" | A única parte com estado de um sistema multiagente. Pool de mensagens ou blackboard. |
| Orquestrador | "Coordenador" | Quem decide quem executa em seguida. Grafo estático, seletor por LLM, orientado a handoff ou orientado a fila. |
| Primitiva | "Abstração" | Um dos quatro eixos que todo framework parametriza. Não é um recurso de framework. |
| Pool de mensagens | "Histórico de chat compartilhado" | Estado compartilhado com histórico completo. Fácil de raciocinar, escala mal. |
| Estado projetado | "Visão delimitada" | Visão específica por papel no estado compartilhado. Escala, exige design de esquema. |
| Seleção de falante | "Quem fala em seguida" | Padrão de orquestrador em que uma função (frequentemente um LLM) escolhe o próximo agente de um grupo. |

## Leitura adicional

- [OpenAI cookbook: Orchestrating Agents — Routines and Handoffs](https://developers.openai.com/cookbook/examples/orchestrating_agents) — a articulação mais clara de orquestração orientada a handoff
- [AutoGen stable docs](https://microsoft.github.io/autogen/stable/) — GroupChat + seleção de falante é a referência para orquestração selecionada por LLM
- [LangGraph workflows and agents](https://docs.langchain.com/oss/python/langgraph/workflows-agents) — orquestração por aresta de grafo e estado compartilhado baseado em redutores
- [CrewAI introduction](https://docs.crewai.com/en/introduction) — agentes role-goal-backstory, processos Sequential / Hierarchical
- [AG2 (community AutoGen continuation)](https://github.com/ag2ai/ag2) — a linha ativa do AutoGen v0.2 depois que a Microsoft moveu a v0.4 para manutenção
