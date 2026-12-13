# O Modelo de Atores para Agentes — Mensagens Assíncronas e Runtimes Tipados

> Agentes como atores: troca assíncrona de mensagens, handlers orientados a eventos, isolamento de falhas, concorrência natural. O AutoGen v0.4 (Microsoft Research, jan/2025) redesenhou a orquestração de agentes em torno desse modelo; o framework agora está em modo de manutenção, com o Microsoft Agent Framework (preview público out/2025) como seu sucessor em produção.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 01 (Loop do Agente), Fase 14 · 12 (Padrões de Workflow)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Descrever o modelo de atores: agentes como atores, mensagens como o único IPC, isolamento de falhas por ator.
- Nomear as três camadas de API do AutoGen v0.4 — Core, AgentChat, Extensions — e para que cada uma serve.
- Explicar por que desacoplar a entrega de mensagens do seu processamento traz isolamento de falhas e concorrência natural.
- Implementar um runtime de atores em stdlib em Python e portar um fluxo de revisão de código com dois agentes para ele.

## O problema

A maioria dos frameworks de agentes é síncrona: um agente produz, um agente consome, em uma pilha de chamadas. Falhas derrubam a pilha. Concorrência é enxertada por fora. Distribuição exige reescrita.

A resposta do AutoGen v0.4: o modelo de atores. Cada agente é um ator com uma caixa de entrada privada. Mensagens são a única interação. O runtime desacopla entrega de processamento. Falhas ficam isoladas a um ator. Concorrência é nativa. Distribuição é apenas um transporte diferente.

## O conceito

### Atores

Um ator possui:

- Um estado privado (nunca tocado diretamente de fora).
- Uma caixa de entrada (fila de mensagens).
- Um handler: `receive(message) -> effects`, onde efeitos podem ser "responder", "enviar para outro ator", "criar novo ator", "atualizar estado", "parar a si mesmo".

Dois atores não podem compartilhar memória. Eles só podem enviar mensagens.

### Três camadas de API

O AutoGen v0.4 divide sua superfície em três:

1. **Core.** Framework de atores de baixo nível. `AgentRuntime`, `Agent`, `Message`, `Topic`. Troca assíncrona de mensagens, orientada a eventos.
2. **AgentChat.** API de alto nível orientada a tarefas (substituta para o `ConversableAgent` da v0.2). `AssistantAgent`, `UserProxyAgent`, `RoundRobinGroupChat`, `SelectorGroupChat`.
3. **Extensions.** Integrações — OpenAI, Anthropic, Azure, ferramentas, memória.

### Por que desacoplar importa

No modelo v0.2, chamar `agent_a.chat(agent_b)` bloqueia `agent_a` sincronamente até `agent_b` retornar. Na v0.4, `send(agent_b, msg)` coloca a mensagem na caixa de entrada de `agent_b` e retorna. O runtime entrega depois. Três consequências:

- **Isolamento de falhas.** A queda do Agente B não derruba o Agente A — o runtime captura a falha no handler de B e decide o que fazer (registrar log, tentar novamente, enviar para dead-letter).
- **Concorrência natural.** Muitas mensagens em trânsito ao mesmo tempo; atores processam suas caixas de entrada concorrentemente.
- **Pronto para distribuição.** Caixa de entrada + transporte é a mesma abstração quer o ator esteja no mesmo processo ou em outro host.

### Topologias

- **RoundRobinGroupChat.** Agentes se revezam em uma rotação fixa.
- **SelectorGroupChat.** Um agente seletor escolhe quem vai em seguida com base no contexto da conversa.
- **Magentic-One.** Equipe multiagente de referência para navegação web, execução de código e manipulação de arquivos. Construída sobre o AgentChat.

### Observabilidade

O suporte a OpenTelemetry é embutido. Toda mensagem emite um span; chamadas de ferramentas carregam atributos `gen_ai.*` conforme as convenções semânticas OTel GenAI de 2026 (Lição 23).

### Status: modo de manutenção

Início de 2026: o AutoGen v0.7.x é estável para pesquisa e prototipagem. A Microsoft moveu o desenvolvimento ativo para o Microsoft Agent Framework, o sucessor em produção (preview público em 1º de out/2025; 1.0 GA estava previsto para o fim do 1º trimestre de 2026). Os padrões do AutoGen portam para frente de forma limpa — o modelo de atores é a ideia durável.

```figure
actor-mailbox
```

## Construa na prática

`code/main.py` implementa um runtime de atores em stdlib:

- `Message` — payload tipado com `sender`, `recipient`, `topic`, `body`.
- `Actor` — abstrato com `receive(message, runtime)`.
- `Runtime` — loop de eventos com fila compartilhada, entrega e isolamento de falhas.
- Uma demonstração com dois atores: `ReviewerAgent` revisa código, `ChecklistAgent` executa um checklist; eles trocam mensagens até o consenso.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

O rastro mostra a entrega de mensagens, uma falha simulada em um ator que não derruba o outro e a convergência para um veredito compartilhado.

## Use na prática

- **AutoGen v0.4/v0.7** (manutenção) — estável para pesquisa, prototipagem e padrões multiagente.
- **Microsoft Agent Framework** — o sucessor em produção (preview público out/2025); mesmas ideias de modelo de atores em uma API renovada.
- **Topologia swarm do LangGraph** (Lição 13) — padrão semelhante via handoffs por ferramentas compartilhadas.
- **Runtime de atores customizado** — quando você precisa de transporte específico (NATS, RabbitMQ, gRPC).

## Entregue

`outputs/skill-actor-runtime.md` gera um runtime mínimo de atores mais um template de equipe (RoundRobin ou Selector) para uma dada tarefa multiagente.

## Exercícios

1. Adicione uma fila de dead-letter (DLQ): quando um handler lançar exceção, estacione a mensagem com falha para inspeção humana. Com que frequência a DLQ é atingida no seu exemplo de brinquedo?
2. Implemente `SelectorGroupChat`: um ator seletor escolhe quem processa a próxima mensagem com base no estado da conversa.
3. Adicione transporte distribuído: troque a fila em processo por um servidor JSON-sobre-HTTP para que atores possam rodar em processos separados.
4. Conecte um span OTel por mensagem (ou um substituto no-op). Emita `gen_ai.agent.name`, `gen_ai.operation.name` conforme a Lição 23.
5. Leia o post de arquitetura do AutoGen v0.4. Porte seu exemplo de brinquedo para a API real `autogen_core`. O que você pulou que importa em produção?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Ator | "Agente" | Estado privado + caixa de entrada + handler; sem memória compartilhada |
| Mensagem | "Evento" | Payload tipado; a única forma de atores interagirem |
| Caixa de entrada | "Mailbox" | Fila por ator de mensagens pendentes |
| Runtime | "Host de agentes" | Loop de eventos que roteia mensagens e isola falhas |
| Tópico | "Canal" | Rota nomeada de publicação-assinatura entre atores |
| Isolamento de falhas | "Deixe quebrar" | A falha de um ator não derruba os outros |
| RoundRobinGroupChat | "Equipe de rotação fixa" | Agentes se revezam em ordem |
| SelectorGroupChat | "Equipe roteada por contexto" | Seletor escolhe quem vai em seguida |
| Magentic-One | "Equipe de referência" | Esquadrão multiagente para web + código + arquivos |

## Leitura adicional

- [AutoGen v0.4, Microsoft Research](https://www.microsoft.com/en-us/research/articles/autogen-v0-4-reimagining-the-foundation-of-agentic-ai-for-scale-extensibility-and-robustness/) — o post de redesenho
- [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview) — alternativa em formato de grafo
- [OpenTelemetry GenAI semantic conventions](https://opentelemetry.io/docs/specs/semconv/gen-ai/) — spans que o AutoGen emite por padrão
