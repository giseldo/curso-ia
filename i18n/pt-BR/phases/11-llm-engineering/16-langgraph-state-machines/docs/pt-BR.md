# Máquinas de Estado para Agentes — Grafos, Nós e Checkpoints

> Um loop ReAct escrito à mão é um `while True`. O mesmo loop escrito como um grafo explícito é algo em que você pode criar checkpoints, interromper, ramificar e fazer viagem no tempo. O agente não mudou. A estrutura ao redor dele mudou.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Phase 11 · 09 (Function Calling), Phase 11 · 14 (Model Context Protocol)
**Tempo:** ~75 minutos

## O problema

Você coloca um agente com function calling em produção. Ele funciona por três turnos e então algo dá errado: o modelo tenta usar uma ferramenta que retorna 500, o usuário muda de ideia no meio da tarefa ou o agente decide reembolsar um pedido sem a aprovação de um humano. O loop `while True:` não tem ganchos. Você não consegue pausá-lo, não consegue retrocedê-lo e não consegue ramificar para testar "e se o modelo tivesse escolhido a outra ferramenta?". No momento em que você leva isso além de uma demo, o agente vira uma caixa-preta que ou funcionou ou falhou.

O próximo passo é óbvio assim que você o enxerga. O agente já é uma máquina de estados — prompt de sistema mais histórico de mensagens, mais chamadas de ferramenta pendentes, mais a próxima ação. Torne a máquina de estados explícita: nós para "o modelo pensa", "uma ferramenta executa", "um humano aprova", e arestas para as transições condicionais entre eles. Assim que o grafo é explícito, a estrutura ao redor ganha quatro coisas de graça: checkpointing (salvar o estado entre passos), interrupções (pausar para um humano), streaming (transmitir tokens e eventos intermediários) e viagem no tempo (retroceder para um estado anterior e tentar outro ramo).

A implementação de referência dessa abstração é o LangGraph. Ele não é um framework de agentes no sentido do LangChain ("aqui está um AgentExecutor, boa sorte"). Ele é um runtime de grafos com estado de primeira classe, persistência de primeira classe e interrupções de primeira classe. O loop do agente é algo que você desenha, não algo que você escreve na mão.

## O conceito

![LangGraph StateGraph: nós, arestas e o checkpointer](../assets/langgraph-stategraph.svg)

Um `StateGraph` tem três elementos.

1. **Estado (State).** Um dicionário tipado (TypedDict ou modelo Pydantic) que flui pelo grafo. Todo nó recebe o estado completo e retorna uma atualização parcial, que o LangGraph mescla usando um *reducer* por campo — `operator.add` para listas que devem acumular, sobrescrita por padrão.
2. **Nós (Nodes).** Funções Python `state -> partial_state`. Cada uma é um passo discreto: "chamar o modelo", "executar ferramentas", "resumir".
3. **Arestas (Edges).** Transições entre nós. Arestas estáticas vão para um único lugar. Arestas condicionais recebem uma função roteadora `state -> next_node_name` para que o grafo possa ramificar com base na saída do modelo.

Você compila o grafo. A compilação vincula a topologia, anexa um checkpointer (opcional, mas essencial em produção) e retorna um executável (`runnable`). Você o invoca com um estado inicial e um `thread_id`. Cada passo da execução persiste um checkpoint indexado por `(thread_id, checkpoint_id)`.

### Os quatro superpoderes

**Checkpointing.** Toda transição de nó grava o novo estado em um armazenamento (em memória para testes, Postgres/Redis/SQLite para produção). Retome chamando o grafo novamente com o mesmo `thread_id`. O grafo continua exatamente de onde pausou.

**Interrupções (Interrupts).** Marque um nó com `interrupt_before=["human_review"]` e a execução para antes de esse nó rodar. O estado persiste. Sua API responde ao usuário com "aguardando aprovação". Uma requisição posterior para o mesmo `thread_id` com `Command(resume=...)` retoma a execução. A documentação atual do LangGraph também descreve uma chamada dinâmica `interrupt()` colocada dentro de um nó, e grafa o salvamento em memória como `InMemorySaver`; `MemorySaver`, usado abaixo, é a mesma classe com seu nome anterior.

**Streaming.** `graph.stream(state, mode="updates")` produz deltas de estado conforme acontecem. `mode="messages"` transmite os tokens do LLM dentro dos nós de modelo. `mode="values"` produz snapshots completos. Você escolhe o que exibir na sua interface.

**Viagem no tempo (Time-travel).** `graph.get_state_history(thread_id)` retorna o histórico completo de checkpoints. Passe qualquer `checkpoint_id` anterior para `graph.invoke` e você bifurca a partir daquele ponto. Ótimo para depuração ("e se o modelo tivesse escolhido a ferramenta B?") e para testes de regressão que reproduzem traces de produção.

### Reducers são o ponto-chave

Todo campo de estado tem um reducer. Na maioria das vezes o padrão basta — um novo valor sobrescreve o antigo. Mas listas de mensagens precisam de `operator.add` para que novas mensagens sejam anexadas em vez de substituir as anteriores. Arestas paralelas mesclam suas atualizações por meio do reducer. Se dois nós atualizarem `messages` e você tiver esquecido o `Annotated[list, add_messages]`, o segundo vence silenciosamente e você perde metade do turno. O reducer é a única coisa sutil da biblioteca; acerte nisso e todo o resto se compõe naturalmente.

### O grafo ReAct em quatro nós

Um agente ReAct de produção tem quatro nós e duas arestas:

1. `agent` — chama o LLM com o histórico atual de mensagens. Retorna a mensagem do assistente (que pode conter `tool_calls`).
2. `tools` — executa quaisquer `tool_calls` da última mensagem do assistente e anexa os resultados como mensagens de ferramenta.
3. Uma aresta condicional saindo de `agent` que roteia para `tools` se a última mensagem tiver `tool_calls`, ou para `END` caso contrário.
4. Uma aresta estática de `tools` de volta para `agent`.

É só isso. Você obtém o loop ReAct completo (Thought → Action → Observation → Thought → …) com checkpointing, interrupções e streaming em cerca de 40 linhas de código.

### StateGraph vs Send (fanout)

`Send(node_name, state)` permite que um nó despache subgrafos paralelos. Exemplo: o agente decide consultar três retrievers ao mesmo tempo. Cada `Send` dispara uma execução paralela do nó de destino; suas saídas são mescladas pelo reducer de estado. É assim que o LangGraph expressa o padrão orchestrator-workers sem primitivas de threading.

### Subgrafos

Um grafo compilado pode ser um nó dentro de outro grafo. O grafo externo vê um único nó; o grafo interno tem seu próprio estado e seus próprios checkpoints. É assim que times constroem agentes supervisor-worker: o grafo supervisor roteia a intenção do usuário para um subgrafo worker específico de cada domínio.

```figure
l5-state-graph-ledger
```

## Construa na prática

### Passo 1: estado e nós

```python
from typing import Annotated, TypedDict
from langchain_core.messages import AnyMessage, HumanMessage, AIMessage
from langgraph.graph import StateGraph, END
from langgraph.graph.message import add_messages
from langgraph.prebuilt import ToolNode
from langgraph.checkpoint.memory import MemorySaver

class State(TypedDict):
    messages: Annotated[list[AnyMessage], add_messages]

def agent_node(state: State) -> dict:
    response = llm.invoke(state["messages"])
    return {"messages": [response]}

def should_continue(state: State) -> str:
    last = state["messages"][-1]
    return "tools" if getattr(last, "tool_calls", None) else END

tool_node = ToolNode(tools=[search_web, read_file])

graph = StateGraph(State)
graph.add_node("agent", agent_node)
graph.add_node("tools", tool_node)
graph.set_entry_point("agent")
graph.add_conditional_edges("agent", should_continue, {"tools": "tools", END: END})
graph.add_edge("tools", "agent")

app = graph.compile(checkpointer=MemorySaver())
```

`add_messages` é o reducer que faz a lista de mensagens acumular em vez de sobrescrever. Esquecê-lo é o bug mais comum em LangGraph.

### Passo 2: execute com uma thread

```python
config = {"configurable": {"thread_id": "user-42"}}
for event in app.stream(
    {"messages": [HumanMessage("find the Anthropic headquarters address")]},
    config,
    stream_mode="updates",
):
    print(event)
```

Cada atualização é um dicionário `{node_name: state_delta}`. Seu frontend pode transmitir isso para a UI para que os usuários vejam "agente pensando… chamando search_web… resultado obtido… respondendo."

### Passo 3: adicione uma interrupção human-in-the-loop

Marque um nó para que a execução pause antes de ele rodar.

```python
app = graph.compile(
    checkpointer=MemorySaver(),
    interrupt_before=["tools"],  # pausa antes de toda chamada de ferramenta
)

state = app.invoke({"messages": [HumanMessage("delete the production database")]}, config)
# state["__interrupt__"] está definido. Inspecione as chamadas de ferramenta propostas.
# Se aprovado:
from langgraph.types import Command
app.invoke(Command(resume=True), config)
# Se negado: escreva uma mensagem de rejeição e retome
app.update_state(config, {"messages": [AIMessage("Blocked by human reviewer.")]})
```

O estado, o checkpoint e a thread persistem todos através da interrupção. Nada fica apenas em memória fora do momento da execução.

### Passo 4: viagem no tempo para depuração

```python
history = list(app.get_state_history(config))
for snapshot in history:
    print(snapshot.values["messages"][-1].content[:80], snapshot.config)

# Bifurque a partir de um checkpoint anterior
target = history[3].config  # três passos atrás
for event in app.stream(None, target, stream_mode="values"):
    pass  # reproduz a partir daquele ponto em diante
```

Passar `None` como entrada reproduz a partir do checkpoint fornecido; passar um valor anexa-o como uma atualização ao estado daquele checkpoint antes de retomar. É assim que você reproduz uma execução ruim do agente sem reexecutar a conversa inteira.

### Passo 5: troque o checkpointer para produção

```python
from langgraph.checkpoint.postgres import PostgresSaver

with PostgresSaver.from_conn_string("postgresql://...") as checkpointer:
    checkpointer.setup()
    app = graph.compile(checkpointer=checkpointer)
```

SQLite, Redis e Postgres já vêm prontos. `MemorySaver` é para testes. Qualquer coisa que precise persistir entre reinicializações pede um armazenamento real.

## A habilidade

> Você constrói agentes como grafos, não como loops `while True`.

Antes de recorrer ao LangGraph, faça um design de 60 segundos:

1. **Nomeie os nós.** Toda decisão discreta ou ação com efeito colateral é um nó. "Agente pensa", "ferramenta executa", "revisor aprova", "resposta faz streaming". Se você não consegue listá-los, a tarefa ainda não tem formato de agente.
2. **Declare o estado.** Um `TypedDict` mínimo com um reducer para cada campo de lista. Não enfie tudo dentro de `messages`; eleve campos específicos da tarefa (um `plan` de trabalho, um contador de `budget`, uma lista `retrieved_docs`) para o nível raiz.
3. **Desenhe as arestas.** Estáticas, a menos que o próximo passo dependa da saída do modelo. Toda aresta condicional precisa de uma função roteadora com ramos nomeados.
4. **Escolha um checkpointer desde o início.** `MemorySaver` para testes, Postgres/Redis/SQLite para qualquer outra coisa. Não coloque em produção sem um — sem checkpointer não há retomada, não há interrupção e não há viagem no tempo.
5. **Decida as interrupções antes de as ferramentas rodarem, não depois.** Aprovações vão na aresta de entrada de um nó com efeito colateral para que você possa cancelar antes do dano; validações vão na aresta de saída do modelo para que você possa rejeitar chamadas ruins de forma barata.
6. **Faça streaming por padrão.** `mode="updates"` para a UI, `mode="messages"` para streaming em nível de token dentro de nós de modelo, `mode="values"` para snapshots completos durante avaliações.

Recuse-se a colocar em produção um agente LangGraph sem checkpointer. Recuse-se a colocar no ar um que interrompa *depois* do efeito colateral. Recuse-se a publicar um campo `messages` sem `add_messages` como seu reducer.

## Exercícios

1. **Fácil.** Implemente o grafo ReAct de quatro nós acima com uma ferramenta de calculadora e uma ferramenta de busca na web. Verifique que `list(app.get_state_history(config))` retorna pelo menos quatro checkpoints para uma conversa de dois turnos.
2. **Médio.** Adicione um nó `planner` que rode antes de `agent` e grave um `plan: list[str]` estruturado no estado. Faça `agent` marcar passos do plano como concluídos. Faça o teste falhar se `plan` for perdido entre uma retomada de checkpoint (reducer errado).
3. **Difícil.** Construa um grafo supervisor que roteie entre três subgrafos (`researcher`, `writer`, `reviewer`) usando `Send`. Cada subgrafo tem seu próprio estado e checkpointer. Adicione um `interrupt_before=["writer"]` no grafo externo para que um humano possa aprovar o resumo da pesquisa. Confirme que a viagem no tempo a partir de um checkpoint anterior reexecuta apenas o ramo bifurcado.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| StateGraph | "O grafo do LangGraph" | O objeto construtor ao qual você adiciona nós e arestas antes da compilação. |
| Reducer | "Como o campo se mescla" | Uma função `(old, new) -> merged` aplicada quando um nó retorna uma atualização para aquele campo; o padrão é sobrescrever, `add_messages` anexa. |
| Thread | "Um ID de conversa" | Uma string `thread_id` que delimita todos os checkpoints de uma sessão. |
| Checkpoint | "Um estado pausado" | Um snapshot persistido de todo o estado do grafo após uma transição de nó, indexado por `(thread_id, checkpoint_id)`. |
| Interrupt | "Pausar para um humano" | `interrupt_before` / `interrupt_after` param a execução na fronteira de um nó; retome com `Command(resume=...)`. |
| Time-travel | "Bifurcar de um passo anterior" | `graph.invoke(None, config_with_old_checkpoint_id)` reproduz a partir daquele checkpoint em diante. |
| Send | "Despacho paralelo de subgrafo" | Um construtor que um nó pode retornar para disparar N execuções paralelas de um nó de destino. |
| Subgraph | "Um grafo compilado como nó" | Um StateGraph compilado usado como nó em outro grafo; preserva seu próprio escopo de estado. |

## Leitura complementar

- [LangGraph documentation](https://langchain-ai.github.io/langgraph/) — referência canônica para StateGraph, reducers, checkpointers e interrupções.
- [LangGraph concepts: state, reducers, checkpointers](https://langchain-ai.github.io/langgraph/concepts/low_level/) — o modelo mental usado nesta lição, direto da fonte.
- [LangGraph Persistence and Checkpoints](https://langchain-ai.github.io/langgraph/concepts/persistence/) — detalhes sobre armazenamentos Postgres/SQLite/Redis, namespaces de checkpoint e IDs de thread.
- [LangGraph Human-in-the-loop](https://langchain-ai.github.io/langgraph/concepts/human_in_the_loop/) — `interrupt_before`, `interrupt_after`, `Command(resume=...)` e o padrão de edição de estado.
- [Yao et al., "ReAct: Synergizing Reasoning and Acting in Language Models" (ICLR 2023)](https://arxiv.org/abs/2210.03629) — o padrão que todo agente LangGraph implementa; leia pela justificativa do traço de raciocínio.
- [Anthropic — Building effective agents (Dec 2024)](https://www.anthropic.com/research/building-effective-agents) — quais formatos de grafo (cadeia, roteador, orchestrator-workers, evaluator-optimizer) preferir e quando.
- Phase 11 · 09 (Function Calling) — a primitiva de chamada de ferramenta que todo nó de agente LangGraph reutiliza.
- Phase 11 · 14 (Model Context Protocol) — descoberta externa de ferramentas que se conecta a um `ToolNode` do LangGraph via adaptador MCP.
- Phase 11 · 17 (Agent framework tradeoffs) — quando escolher LangGraph em vez de CrewAI, AutoGen ou Agno.
