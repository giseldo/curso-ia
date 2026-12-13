# Orquestração por Grafo com Estado — Execução Durável e Checkpoints

> O agente é uma máquina de estados; nós são funções; arestas são transições; o estado recebe checkpoint após cada nó. Retome de qualquer falha no último checkpoint bem-sucedido. O LangGraph é a referência de 2026 para esse modelo de orquestração com estado de baixo nível.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib)
**Pré-requisitos:** Fase 14 · 01 (Loop do Agente), Fase 14 · 12 (Padrões de Workflow)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Descrever o modelo central do LangGraph: máquina de estados com estado tipado, nós de função, arestas condicionais e checkpoints pós-nó.
- Nomear as quatro capacidades que a documentação destaca: execução durável, streaming, human-in-the-loop, memória abrangente.
- Explicar as três topologias de orquestração que o LangGraph suporta: supervisor, peer-to-peer (swarm), hierárquica (subgrafos aninhados).
- Implementar um grafo de estados em stdlib com estado tipado, arestas condicionais e um ciclo de checkpoint/retomada.

## O problema

Agentes e workflows compartilham um problema: quando uma execução de 40 passos falha no passo 38, você quer retomar do passo 38, não começar do zero. Modelos de estado de segunda classe deixam operadores improvisando retentativas ao redor de uma biblioteca que assume execuções limpas.

A resposta de design do LangGraph: o estado é um objeto tipado de primeira classe, mutações são explícitas e checkpoints persistem após cada nó. Retomar é uma chamada `load_state(session_id)`.

## O conceito

### O grafo

Um grafo é definido por:

- **Tipo de estado.** Um dicionário tipado (ou modelo Pydantic) que todo nó lê e muta.
- **Nós.** Funções puras `(state) -> state_update`. Atualizações são mescladas ao estado após o retorno.
- **Arestas.** Transições condicionais ou diretas entre nós.
- **Entrada e saída.** Nós sentinela `START` e `END` marcam a fronteira.

Exemplo: um agente com nós `classify`, `refund`, `bug`, `sales`, `done` — um workflow de roteamento como um grafo.

### Execução durável

Após cada nó retornar, o runtime serializa o estado e o grava em um checkpointer (SQLite, Postgres, Redis, customizado). Em uma falha no passo N, o runtime pode chamar `resume(session_id)` e continuar do passo N+1 com o estado exato.

A documentação do LangGraph destaca explicitamente usuários em produção onde isso importa: Klarna, Uber, J.P. Morgan. A alegação não é o formato de grafo; é que o formato de grafo mais checkpointing torna a recuperação barata.

### Streaming

Todo nó pode emitir saída parcial. O grafo faz streaming de eventos delta por nó para o chamador para que UIs se atualizem conforme o grafo roda.

### Human-in-the-loop

Inspecione e modifique o estado entre nós. Implementações: pausar antes de um nó crítico, expor o estado a um humano, aceitar modificações, retomar. O checkpointer torna isso fácil porque o estado já está serializado.

### Memória

Curto prazo (dentro de uma execução — histórico da conversa no estado) e longo prazo (entre execuções — persistente via checkpointer mais um armazenamento separado de longo prazo). O LangGraph se integra a sistemas de memória externos (Mem0, customizados) via ferramentas.

### Três topologias

1. **Supervisor.** Um LLM roteador central despacha para subagentes especialistas. `create_supervisor()` em `langgraph-supervisor` (embora a equipe do LangChain em 2026 recomende fazer isso diretamente por chamadas de ferramentas para maior controle de contexto).
2. **Swarm / peer-to-peer.** Agentes fazem handoff diretamente via uma superfície compartilhada de ferramentas. Sem roteador central.
3. **Hierárquica.** Supervisores gerenciando sub-supervisores, implementados como subgrafos aninhados.

### Onde esse padrão dá errado

- **Checkpoints pequenos demais.** Fazer checkpoint apenas dos turnos da conversa deixa o estado das ferramentas e escritas de memória irrecuperáveis. O estado completo precisa ser serializado.
- **Nós não determinísticos.** Retomar assume que as entradas do nó produzem a mesma atualização de estado. Sementes aleatórias, relógio de parede (wall-clock) e APIs externas precisam ser capturados.
- **Uso excessivo de arestas condicionais.** Um grafo com toda aresta condicional é uma máquina de estados impossível de raciocinar. Prefira cadeias lineares com ramificações ocasionais.

```figure
langgraph-state
```

## Construa na prática

`code/main.py` implementa um grafo com estado em stdlib:

- `State` — um dicionário tipado com `messages`, `step`, `route`, `output`, `human_approval`.
- `Node` — chamável que recebe o estado e retorna um dicionário de atualização.
- `StateGraph` — nós + arestas + arestas condicionais + execução + retomada.
- `SQLiteCheckpointer` (simulação em memória) — serializa o estado após cada nó; `load(session_id)` restaura.
- Um grafo de demonstração: classify -> branch(refund / bug / sales) -> human gate -> send.

Execute:

```
python3 code/main.py
```

O rastro mostra a primeira execução falhando no portão humano, persistência e depois retomada produzindo a saída final.

## Use na prática

- **LangGraph** — a referência, pronto para produção. Use `create_react_agent` (descontinuado desde o LangGraph 1.0 em favor de `langchain.agents.create_agent`), `create_supervisor`, ou construa seu próprio grafo.
- **AutoGen v0.4** (Lição 14) — alternativa de modelo de atores para cenários de alta concorrência.
- **Claude Agent SDK** (Lição 17) — harness gerenciado com armazenamento de sessão embutido.
- **Customizado** — quando você precisa de controle exato sobre o formato do estado ou o backend do checkpointer.

## Entregue

`outputs/skill-state-graph.md` gera um grafo de estados no formato LangGraph em qualquer runtime alvo com checkpointing e retomada conectados.

## Exercícios

1. Adicione uma aresta condicional de `classify` para `end` quando a confiança da classificação estiver abaixo de um limiar. Retome a execução após um humano definir `route` manualmente.
2. Troque a simulação estilo SQLite por um checkpointer SQLite real. Meça a sobrecarga de serialização por passo.
3. Implemente arestas paralelas: dois nós rodam concorrentemente, mesclados por um reducer customizado. O que o estado imutável traz aqui?
4. Leia a referência de `langgraph-supervisor`. Porte o exemplo de brinquedo para `create_supervisor`. Compare os formatos dos rastros.
5. Adicione streaming: cada nó emite estado parcial enquanto roda. Imprima os deltas conforme chegam.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Grafo de estados | "Agente como máquina de estados" | Estado tipado + nós + arestas + reducers |
| Checkpointer | "Backend de persistência" | Serializa o estado após cada nó; habilita retomada |
| Reducer | "Mesclador de estado" | Função que combina o estado atual com a atualização de um nó |
| Aresta condicional | "Ramificação" | Aresta escolhida por uma função do estado |
| Subgrafo | "Grafo aninhado" | Um grafo usado como nó dentro de outro grafo |
| Execução durável | "Retomar de falha" | Reiniciar no último nó bem-sucedido com o estado exato |
| Supervisor | "LLM roteador" | Despachante central para subagentes especialistas |
| Swarm | "Agentes P2P" | Agentes fazem handoff via ferramentas compartilhadas; sem roteador central |

## Leitura adicional

- [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview) — a documentação de referência
- [langgraph-supervisor reference](https://reference.langchain.com/python/langgraph/supervisor/) — API do padrão supervisor
- [AutoGen v0.4, Microsoft Research](https://www.microsoft.com/en-us/research/articles/autogen-v0-4-reimagining-the-foundation-of-agentic-ai-for-scale-extensibility-and-robustness/) — alternativa em modelo de atores
- [Claude Agent SDK overview](https://platform.claude.com/docs/en/agent-sdk/overview) — armazenamento de sessão e subagentes
