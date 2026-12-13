# Group chat e seleção de falante

> A orquestração por conversa compartilhada coloca N agentes em uma só conversa; uma função seletora (LLM, round-robin ou personalizada) escolhe quem fala em seguida. Este é o arquétipo da conversa multiagente emergente — os agentes não conhecem seu papel em um grafo estático, apenas reagem ao pool compartilhado. O AutoGen GroupChat e o AG2 GroupChat são as implementações de referência: a semântica do GroupChat do AutoGen v0.2 foi preservada no fork AG2; o AutoGen v0.4 a reescreveu como um modelo de atores orientado a eventos. A Microsoft colocou o AutoGen em modo de manutenção em fevereiro de 2026 e o fundiu com o Semantic Kernel no Microsoft Agent Framework (RC em fevereiro de 2026). A primitiva GroupChat sobrevive tanto no AG2 quanto no Microsoft Agent Framework — aprenda uma vez, use em todo lugar.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 16 · 04 (Modelo primitivo)
**Tempo:** ~60 minutos

## O problema

Grafos estáticos (LangGraph) são ótimos quando o fluxo de trabalho é conhecido. Conversas reais não são estáticas: às vezes o programador pergunta ao revisor, às vezes ao pesquisador, às vezes ao redator. Codificar à mão todo handoff possível produz uma explosão de arestas. Você quer *agentes reagindo a um pool compartilhado*, com alguma função decidindo quem fala em seguida.

É exatamente isso que o AutoGen GroupChat faz.

## O conceito

### A forma

```
              ┌─── shared pool ────┐
              │   m1  m2  m3  ...  │
              └─────────┬──────────┘
                        │ (everyone reads all)
      ┌───────┬─────────┼─────────┬───────┐
      ▼       ▼         ▼         ▼       ▼
    Agent A  Agent B  Agent C  Agent D  Selector
                                           │
                                           ▼
                                  "next speaker = C"
```

Todo agente vê todas as mensagens. Uma função seletora é invocada a cada turno para escolher quem fala em seguida.

### Os três sabores de seletor

**Round-robin.** Ciclo fixo. Determinístico. Escala linearmente em N, mas ignora o contexto — o programador recebe a vez mesmo quando o tópico é revisão jurídica.

**Selecionado por LLM.** Uma chamada a um LLM que lê o pool recente e retorna o melhor próximo falante. Ciente do contexto, mas lento: cada turno adiciona uma chamada de LLM. O padrão do AutoGen.

**Personalizado.** Uma função Python com a lógica que você quiser. Típico: selecionado por LLM com regras de fallback (por exemplo, "sempre dê a vez ao verificador depois do programador").

### A API ConversableAgent

```
agent = ConversableAgent(
    name="coder",
    system_message="You write Python.",
    llm_config={...},
)
chat = GroupChat(agents=[coder, reviewer, tester], messages=[])
manager = GroupChatManager(groupchat=chat, llm_config={...})
```

O `GroupChatManager` guarda o seletor. Quando um agente completa um turno, o gerente chama o seletor, que retorna o próximo agente. O loop continua até uma condição de término.

### Término

Três padrões comuns:

- **Máximo de rodadas.** Limite rígido de turnos totais.
- **Token "TERMINATE".** Agentes podem emitir uma mensagem sentinela; o gerente para quando uma aparece.
- **Checagem de objetivo atingido.** Um verificador leve roda a cada turno e encerra o chat quando termina.

### Linhagem: forks e fusões

No início de 2025, a Microsoft começou uma grande reescrita do AutoGen (v0.4) em torno de um modelo de atores orientado a eventos. A comunidade fez um fork da semântica do GroupChat do AutoGen v0.2 como AG2, preservando a API que os primeiros adotantes já tinham integrado.

Em fevereiro de 2026, a Microsoft anunciou que o AutoGen entraria em modo de manutenção, com o modelo de atores orientado a eventos sendo incorporado ao **Microsoft Agent Framework** (RC em fevereiro de 2026, agora fundido com o Semantic Kernel). O conceito de GroupChat sobrevive nas duas trilhas; os detalhes de implementação diferem. O AG2 é o upstream preferido para código compatível com a v0.2.

### Quando o GroupChat se encaixa

- **Conversas emergentes.** Você não quer pré-conectar todo possível próximo falante.
- **Tarefas de papéis misturados.** O programador pergunta ao pesquisador, o pesquisador pergunta ao arquivista, o arquivista pergunta de volta ao programador. O fluxo não é um DAG.
- **Resolução exploratória de problemas.** Pense em "reunião de brainstorm", não em "linha de montagem".

### Quando falha

- **Determinismo estrito.** O seletor LLM pode ser inconsistente. Mesmo prompt, execuções diferentes, próximos falantes diferentes.
- **Cascatas de bajulação.** Agentes cedem a quem falou com mais confiança. Contraponha com prompts explícitos.
- **Inchaço de contexto.** Todo agente lê toda mensagem; após 10 turnos o contexto é enorme. Use projeções (Lição 15) para delimitar as visões.
- **Falantes dominantes (hot speakers).** Um agente domina a conversa porque o seletor favorece suas especialidades. Introduza o equilíbrio de falantes como característica do seletor.

### Group chat vs supervisor

Mesmas primitivas, padrões diferentes:

- Supervisor: um agente planeja e os outros executam. O seletor é "pergunte ao planejador o que fazer".
- Group chat: todos os agentes são pares; o seletor é uma função sobre o pool compartilhado.

Ambos usam as quatro primitivas da Lição 04. O group chat tem como padrão a orquestração selecionada por LLM e estado compartilhado de pool completo.

```figure
swarm-speaker
```

## Construa na prática

`code/main.py` implementa um GroupChat do zero usando apenas stdlib. Três agentes (coder, reviewer, manager), variantes round-robin e selecionada por LLM, e término com um token `TERMINATE`.

A demo imprime a transcrição da conversa mais o rastro de decisão do seletor para as duas variantes.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

## Use na prática

`outputs/skill-groupchat-selector.md` configura um seletor de GroupChat para uma dada tarefa — round-robin vs selecionado por LLM vs personalizado, e quais entradas do seletor (mensagens recentes, especialidades dos agentes, contagem de turnos) usar.

## Entregue

Checklist:

- **Limite máximo de rodadas.** Sempre. 10-20 para tarefas típicas.
- **Métrica de equilíbrio de falantes.** Acompanhe turnos por agente; alerte quando o desequilíbrio exceder um limiar.
- **Token de término.** `TERMINATE` ou um agente verificador dedicado.
- **Projeção ou memória delimitada.** Após ~10 mensagens, considere dar a cada agente apenas uma visão delimitada para evitar inchaço de contexto.
- **Log do seletor.** Nas variantes selecionadas por LLM, registre tanto a entrada do seletor quanto sua escolha. Caso contrário, a depuração é impossível.

## Exercícios

1. Execute `code/main.py`. Compare a conversa sob round-robin vs selecionada por LLM. Qual agente domina em cada caso?
2. Adicione uma regra "max-speaks-per-agent" ao seletor. Como isso afeta a transcrição?
3. Implemente um término por objetivo atingido: pare quando o revisor retornar "approved". Com que frequência isso dispara antes do limite de rodadas?
4. Leia a documentação estável do AutoGen sobre GroupChat (https://microsoft.github.io/autogen/stable/user-guide/core-user-guide/design-patterns/group-chat.html). Identifique o seletor padrão usado pelo `GroupChatManager`.
5. Leia o repositório do AG2 (https://github.com/ag2ai/ag2) e compare seu GroupChat da v0.2 com a versão orientada a eventos da v0.4. Que propriedade concreta (vazão, tolerância a falhas, composabilidade) a v0.4 adiciona?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| GroupChat | "Agentes em uma sala de chat" | Pool de mensagens compartilhado + função seletora. Primitiva do AutoGen / AG2. |
| Seleção de falante | "Quem fala em seguida" | A função que escolhe o próximo agente. Round-robin, selecionada por LLM ou personalizada. |
| GroupChatManager | "O anfitrião da reunião" | Componente do AutoGen que guarda o seletor e itera sobre os turnos. |
| ConversableAgent | "O agente base" | Classe base do AutoGen; um agente que pode enviar e receber mensagens. |
| Token de término | "A palavra de 'parar'" | String sentinela (geralmente `TERMINATE`) que encerra o chat. |
| Falante dominante | "Um agente domina" | Modo de falha em que o seletor continua escolhendo o mesmo agente. |
| Inchaço de contexto | "O pool cresce sem limite" | Cada agente lê toda mensagem anterior; o contexto cresce com os turnos. |
| Projeção | "Visão delimitada" | Visão específica de papel sobre o pool compartilhado para evitar inchaço de contexto. |

## Leitura complementar

- [AutoGen group chat docs](https://microsoft.github.io/autogen/stable/user-guide/core-user-guide/design-patterns/group-chat.html) — a implementação de referência
- [AG2 repo](https://github.com/ag2ai/ag2) — continuação comunitária do AutoGen v0.2
- [Microsoft Agent Framework docs](https://learn.microsoft.com/en-us/agent-framework/) — o sucessor fundido, RC em fevereiro de 2026
- [AutoGen v0.4 release notes](https://microsoft.github.io/autogen/stable/) — detalhes da reescrita com modelo de atores orientado a eventos
