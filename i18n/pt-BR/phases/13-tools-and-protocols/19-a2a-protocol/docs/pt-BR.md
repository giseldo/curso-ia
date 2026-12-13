# A2A — Protocolo Agent-to-Agent

> MCP é agente-para-ferramenta. A2A (Agent2Agent) é agente-para-agente — um protocolo aberto para permitir que agentes opacos construídos em frameworks diferentes colaborem. Lançado pelo Google em abril de 2025, doado à Linux Foundation em junho de 2025, alcançando a v1.0 em abril de 2026 com mais de 150 apoiadores incluindo AWS, Cisco, Microsoft, Salesforce, SAP e ServiceNow. Ele absorveu o ACP da IBM e adicionou a extensão de pagamentos AP2. Esta lição percorre o Agent Card, o ciclo de vida da Task e os três bindings de protocolo, usando os nomes de transmissão do A2A 1.0.1.

**Tipo:** Construção
**Linguagens:** Python (stdlib, harness de Agent Card + Task)
**Pré-requisitos:** Fase 13 · 06 (fundamentos de MCP), Fase 13 · 08 (cliente MCP)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Distinguir casos de uso agente-para-ferramenta (MCP) de agente-para-agente (A2A).
- Publicar um Agent Card em `/.well-known/agent-card.json` com skills e metadados `supportedInterfaces`.
- Percorrer o ciclo de vida da Task: `TASK_STATE_SUBMITTED`, `TASK_STATE_WORKING`, `TASK_STATE_INPUT_REQUIRED` e os estados terminais `TASK_STATE_COMPLETED`, `TASK_STATE_FAILED`, `TASK_STATE_CANCELED`, `TASK_STATE_REJECTED`.
- Usar Messages cujas Parts contêm cada uma um de `text`, `raw`, `url` ou `data`, e Artifacts como saídas.

## O problema

Um agente de atendimento ao cliente precisa delegar a redação de relatórios a um agente redator especializado. Opções pré-A2A:

- API REST personalizada. Funciona, mas cada pareamento é único.
- Base de código compartilhada. Exige que os dois agentes rodem o mesmo framework.
- MCP. Não se encaixa: o MCP serve para chamar ferramentas, não para dois agentes colaborarem preservando o raciocínio interno opaco de cada agente.

O A2A preenche essa lacuna. Ele modela a interação como um agente enviando uma Task para outro, com ciclo de vida, mensagens e artefatos. O estado interno do agente chamado permanece opaco — o chamador vê apenas transições de estado da tarefa e saídas eventuais.

A2A é o protocolo de "deixar agentes entre frameworks conversarem entre si". Ele não substitui o MCP; os dois são complementares.

## O conceito

### Agent Card

Todo agente em conformidade com A2A publica um cartão em `/.well-known/agent-card.json`:

```json
{
  "name": "research-agent",
  "description": "Summarizes academic papers and drafts citations.",
  "version": "1.2.0",
  "supportedInterfaces": [
    {
      "url": "https://research.example.com/a2a",
      "protocolBinding": "JSONRPC",
      "protocolVersion": "1.0"
    }
  ],
  "capabilities": {"streaming": true, "pushNotifications": true},
  "securitySchemes": {
    "bearer": {"httpAuthSecurityScheme": {"scheme": "Bearer"}}
  },
  "securityRequirements": [{"schemes": {"bearer": {"list": []}}}],
  "defaultInputModes": ["text/plain"],
  "defaultOutputModes": ["text/markdown"],
  "skills": [
    {
      "id": "summarize_paper",
      "name": "Summarize a paper",
      "description": "Read a paper PDF and produce a 3-paragraph summary.",
      "tags": ["research", "summarization"],
      "inputModes": ["text/plain", "application/pdf"],
      "outputModes": ["text/markdown"]
    }
  ]
}
```

A descoberta é baseada em URL: busque o cartão, escolha a primeira entrada de `supportedInterfaces` cujo `protocolBinding` seu cliente fala e enumere as skills. Modos de entrada e saída são tipos de mídia.

### Agent Cards assinados

Um cartão pode carregar um array `signatures`. Cada entrada é um JWS (RFC 7515) computado sobre o JSON canônico RFC 8785 do cartão, com o campo `signatures` omitido. Consumidores canonicalizam o cartão da mesma forma e verificam. Isso evita personificação.

### Ciclo de vida da Task

```text
TASK_STATE_SUBMITTED
  -> TASK_STATE_WORKING
  -> TASK_STATE_COMPLETED | TASK_STATE_FAILED | TASK_STATE_CANCELED | TASK_STATE_REJECTED

TASK_STATE_WORKING
  -> TASK_STATE_INPUT_REQUIRED
  -> TASK_STATE_WORKING (the client sends a message with the same taskId)
```

Clientes iniciam com `SendMessage`, e o servidor cria a Task. O agente chamado transita pelos estados; clientes fazem polling com `GetTask` ou transmitem por SSE com `SendStreamingMessage` e `SubscribeToTask`. Um fluxo carrega eventos `statusUpdate` e `artifactUpdate` e fecha quando a tarefa atinge um estado terminal. Não há flag `final`.

### Messages e Parts

Uma mensagem tem um `messageId`, um `role` (`ROLE_USER` ou `ROLE_AGENT`) e uma ou mais Parts. Cada Part contém exatamente um campo de conteúdo, e esse nome de campo é o tipo. Não há campo `kind`.

- `text`: conteúdo em texto plano.
- `raw`: bytes de arquivo, base64 em JSON, geralmente com `filename` e `mediaType`.
- `url`: um link para o conteúdo do arquivo.
- `data`: payload JSON estruturado (entrada estruturada para o agente chamado).

Exemplo:

```json
{
  "messageId": "msg-001",
  "role": "ROLE_USER",
  "parts": [
    {"text": "Summarize this paper."},
    {"raw": "...", "filename": "paper.pdf", "mediaType": "application/pdf"},
    {"data": {"targetLength": "3 paragraphs"}, "mediaType": "application/json"}
  ]
}
```

### Artifacts

Saídas são Artifacts, não strings brutas. Um Artifact é uma saída nomeada e tipada:

```json
{
  "artifactId": "art-001",
  "name": "summary",
  "parts": [{"text": "...", "mediaType": "text/markdown"}]
}
```

Artifacts podem ser transmitidos como pedaços (chunks). Cada evento `artifactUpdate` carrega o artifact mais `append` e `lastChunk`. O chamador acumula.

### Três bindings de protocolo

1. **JSON-RPC 2.0 sobre HTTP** (`JSONRPC`). POST para requisições, SSE para streaming. Os métodos são PascalCase: `SendMessage`, `SendStreamingMessage`, `GetTask`, `ListTasks`, `CancelTask`, `SubscribeToTask`, `CreateTaskPushNotificationConfig`, `GetTaskPushNotificationConfig`, `ListTaskPushNotificationConfigs`, `DeleteTaskPushNotificationConfig` e `GetExtendedAgentCard`.
2. **gRPC** (`GRPC`). Para ambientes corporativos onde gRPC é nativo. Mesmos nomes de método.
3. **HTTP+JSON/REST** (`HTTP+JSON`). URLs de recurso como `POST /message:send` e `GET /tasks/{id}`.

Todos os três bindings carregam o mesmo modelo de dados. Cada entrada `supportedInterfaces` nomeia um binding e sua `protocolVersion`. Clientes enviam o cabeçalho `A2A-Version: 1.0` em cada requisição, porque um servidor lê uma requisição sem ele como versão 0.3.

```http
POST /a2a HTTP/1.1
Host: research.example.com
Content-Type: application/json
A2A-Version: 1.0

{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "SendMessage",
  "params": {
    "message": {
      "messageId": "msg-001",
      "role": "ROLE_USER",
      "parts": [{"text": "Summarize this paper."}]
    }
  }
}
```

### Preservação de opacidade

Um princípio fundamental de design: o estado interno do agente chamado é opaco. O chamador vê o estado da tarefa e os artefatos. A cadeia de pensamento do agente chamado, suas chamadas de ferramenta, sua delegação de subagente — tudo invisível. Isso é diferente do MCP, onde chamadas de ferramenta são transparentes.

Justificativa: o A2A permite que concorrentes colaborem sem revelar detalhes internos. O A2A pode ser "chame este agente de atendimento ao cliente" sem que o chamador descubra como esse agente implementa o serviço.

### Linha do tempo

- **2025-04-09.** Google anuncia o A2A.
- **2025-06-23.** Doado à Linux Foundation.
- **2025-08.** Absorve o ACP da IBM.
- **2025-09.** Lançamento da extensão AP2 (Agent Payments).
- **2026-04.** v1.0 lançada com mais de 150 organizações apoiadoras.

### Relação com o MCP

| Dimensão | MCP | A2A |
|----------|-----|-----|
| Caso de uso | Agente-para-ferramenta | Agente-para-agente |
| Opacidade | Chamadas de ferramenta transparentes | Raciocínio interno opaco |
| Chamador típico | Runtime do agente | Outro agente |
| Estado | Resultado de chamada de ferramenta | Task com ciclo de vida |
| Autorização | OAuth 2.1 (Fase 13 · 16) | Agent Card `securitySchemes` + `securityRequirements` |
| Transporte | Stdio / Streamable HTTP | JSON-RPC / gRPC / HTTP+JSON |

Use MCP quando quiser invocar uma ferramenta específica. Use A2A quando quiser delegar uma tarefa inteira para outro agente. Muitos sistemas em produção usam ambos: um agente usa MCP para sua camada de ferramentas e A2A para sua camada de colaboração.

```figure
a2a-task-lifecycle
```

## Use na prática

`code/main.py` implementa um harness mínimo de A2A: o agente redator publica seu cartão, o agente de pesquisa envia a ele uma requisição `SendMessage` com uma parte PDF e uma instrução em texto, e a tarefa move-se por `TASK_STATE_WORKING` → `TASK_STATE_INPUT_REQUIRED` → `TASK_STATE_WORKING` → `TASK_STATE_COMPLETED` antes de retornar um artefato de texto. Tudo em stdlib; usa um transporte em memória para focar nos formatos de mensagem.

O que observar:

- Formato JSON do Agent Card.
- Atribuição de id de tarefa no servidor e transições de estado.
- Parts tipadas por qual campo de conteúdo está presente.
- Ramo `TASK_STATE_INPUT_REQUIRED` no meio da tarefa.
- Retorno do Artifact na conclusão.

## Entregue

Esta lição produz `outputs/skill-a2a-agent-spec.md`. Dado um novo agente que deve ser chamável por outros agentes, a skill produz o JSON do Agent Card, o esquema de skills e o blueprint do endpoint.

## Exercícios

1. Execute `code/main.py`. Rastreie o ciclo de vida completo da Task, incluindo a pausa `TASK_STATE_INPUT_REQUIRED` em que o agente chamado pede um esclarecimento.

2. Adicione um Agent Card assinado. Coloque uma entrada JWS em `signatures` com `alg` definido como `HS256`, assinando o JSON canônico do cartão sem o campo `signatures`. Escreva um verificador e confirme que ele falha em um cartão alterado.

3. Implemente streaming de tarefas com `SendStreamingMessage`: o agente redator emite a `task`, três chunks `artifactUpdate` e um `statusUpdate` com `TASK_STATE_COMPLETED`, depois fecha o fluxo. O chamador acumula os chunks.

4. Projete um agente A2A que encapsule um servidor MCP. Mapeie cada ferramenta MCP para uma skill A2A. Observe os trade-offs — qual opacidade é perdida?

5. Leia o anúncio do A2A v1.0 e identifique o único recurso que ainda não foi implementado por nenhum framework até abril de 2026. (Dica: relaciona-se à delegação de tarefas multi-hop.)

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| A2A | "Protocolo Agent-to-Agent" | Protocolo aberto para colaboração opaca entre agentes |
| Agent Card | "`/.well-known/agent-card.json`" | Metadados publicados descrevendo as skills e `supportedInterfaces` de um agente |
| Skill | "Uma unidade chamável" | Uma operação nomeada que o agente suporta (análoga à ferramenta MCP) |
| Task | "Unidade de delegação" | Um item de trabalho com ciclo de vida e artefato final |
| Message | "Entrada da tarefa" | Carrega Parts (`text`, `raw`, `url`, `data`) |
| Part | "Chunk tipado" | Exatamente um de `text` / `raw` / `url` / `data`, mais `mediaType` opcional; sem campo `kind` |
| Artifact | "Saída da tarefa" | Saída nomeada e tipada retornada na conclusão |
| AP2 | "Agent Payments Protocol" | Extensão de pagamentos construída sobre A2A; assinatura de cartão é núcleo A2A (`signatures`) |
| Opacidade | "Colaboração caixa-preta" | Os detalhes internos do agente chamado ficam ocultos do chamador |
| `TASK_STATE_INPUT_REQUIRED` | "Pausa da tarefa" | Estado interrompido quando o agente precisa de mais informações |

## Leitura complementar

- [a2a-protocol.org](https://a2a-protocol.org/latest/) — especificação canônica do A2A
- [a2aproject/A2A — GitHub](https://github.com/a2aproject/A2A) — implementações de referência e SDKs
- [Lançamento A2A v1.0.1](https://github.com/a2aproject/A2A/tree/v1.0.1): o `docs/specification.md` marcado e o `specification/a2a.proto` normativo que esta lição segue
- [Linux Foundation — comunicado de lançamento do A2A](https://www.linuxfoundation.org/press/linux-foundation-launches-the-agent2agent-protocol-project-to-enable-secure-intelligent-communication-between-ai-agents) — transferência de governança em junho de 2025
- [Google Cloud — atualização do protocolo A2A](https://cloud.google.com/blog/products/ai-machine-learning/agent2agent-protocol-is-getting-an-upgrade) — roadmap e impulso de parceiros
- [Google Dev — marco A2A 1.0](https://discuss.google.dev/t/the-a2a-1-0-milestone-ensuring-and-testing-backward-compatibility/352258) — notas de lançamento da v1.0 e orientação de retrocompatibilidade
