# A2A — O protocolo Agent-to-Agent

> O Google anunciou o A2A em abril de 2025; em abril de 2026 a especificação está em https://a2a-protocol.org/latest/specification/ e mais de 150 organizações a apoiam. O A2A é o complemento horizontal do MCP (Lição 13): enquanto o MCP é vertical (agente ↔ ferramentas), o A2A é peer-to-peer (agente ↔ agente). Ele define Agent Cards (descoberta), tasks com artifacts (texto, dados estruturados, vídeo), ciclos de vida opacos de tarefas e autenticação. Sistemas de produção combinam cada vez mais MCP com A2A. O Google Cloud incorporou suporte a A2A ao Vertex AI Agent Builder durante 2025-2026.

**Tipo:** Aprender + Construir
**Linguagens:** Python (stdlib, `http.server`, `json`), TypeScript
**Pré-requisitos:** Fase 16 · 04 (Modelo primitivo)
**Tempo:** ~75 minutos

## O problema

Seu agente precisa chamar outro agente em outro sistema. Como? Você pode expor um endpoint HTTP, definir um schema JSON sob medida e torcer para que o outro lado fale a mesma língua. Cada par de agentes vira uma integração customizada.

O A2A é o protocolo de rede universal para essa chamada. Descoberta padrão, modelo de tarefa padrão, transporte padrão, artifacts padrão. Como HTTP+REST, mas para agentes como cidadãos de primeira classe.

## O conceito

### Os quatro elementos

**Agent Card.** Um documento JSON em `/.well-known/agent-card.json` que descreve o agente: nome, habilidades (skills), `supportedInterfaces` (URL do endpoint, binding de protocolo, versão do protocolo), tipos de mídia padrão de entrada e saída e requisitos de autenticação (`securitySchemes` mais `securityRequirements`). A descoberta acontece lendo o card.

```http
GET /.well-known/agent-card.json HTTP/1.1
Host: agent.example.com
```

```json
{
  "name": "code-review-agent",
  "description": "Reviews Python and TypeScript code.",
  "version": "1.0.0",
  "supportedInterfaces": [
    {
      "url": "https://agent.example.com",
      "protocolBinding": "HTTP+JSON",
      "protocolVersion": "1.0"
    }
  ],
  "capabilities": {"streaming": false, "pushNotifications": false},
  "securitySchemes": {
    "bearer": {"httpAuthSecurityScheme": {"scheme": "Bearer"}}
  },
  "securityRequirements": [{"schemes": {"bearer": {"list": []}}}],
  "defaultInputModes": ["text/plain", "application/json"],
  "defaultOutputModes": ["application/json"],
  "skills": [
    {
      "id": "review-python",
      "name": "Review Python",
      "description": "Reviews Python code.",
      "tags": ["code-review", "python"]
    },
    {
      "id": "review-typescript",
      "name": "Review TypeScript",
      "description": "Reviews TypeScript code.",
      "tags": ["code-review", "typescript"]
    }
  ]
}
```

**Task.** A unidade de trabalho. Um objeto assíncrono e com estado, com um ciclo de vida: `TASK_STATE_SUBMITTED` → `TASK_STATE_WORKING` → `TASK_STATE_COMPLETED` / `TASK_STATE_FAILED` / `TASK_STATE_CANCELED`. Um cliente envia uma mensagem, o servidor cria a task, e o cliente faz polling ou se inscreve para receber atualizações.

**Artifact.** O tipo de resultado produzido por uma task. Texto, JSON estruturado, imagem, vídeo, áudio. Artifacts são tipados: cada parte carrega um entre `text`, `raw`, `url` ou `data` e pode nomear seu `mediaType`, de modo que diferentes modalidades são de primeira classe.

**Ciclo de vida opaco.** O A2A não prescreve *como* o agente remoto resolve a tarefa. O cliente vê as transições de estado e os artifacts; a implementação é livre para usar qualquer framework.

### A divisão MCP/A2A

- **MCP** (Lição 13): agente ↔ ferramenta. O agente lê/escreve via JSON-RPC em um servidor de ferramentas. Sem estado por padrão.
- **A2A**: agente ↔ agente. Protocolo entre pares; ambos os lados são agentes com seu próprio raciocínio.

Sistemas multiagente de produção usam os dois. Um par A2A chama ferramentas MCP do seu lado. A divisão mantém as duas preocupações separadas.

### Fluxo de descoberta

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Agent server
    C->>S: GET /.well-known/agent-card.json
    S-->>C: Agent Card JSON
    C->>S: POST /message:send (returnImmediately)
    S-->>C: task, TASK_STATE_SUBMITTED
    C->>S: GET /tasks/{id}
    S-->>C: TASK_STATE_WORKING
    C->>S: GET /tasks/{id}
    S-->>C: TASK_STATE_COMPLETED, artifacts
```

Essas são as rotas do binding HTTP+JSON, e toda requisição carrega `A2A-Version: 1.0`. Por padrão, `SendMessage` bloqueia até a task atingir um estado terminal ou interrompido, então um cliente que faz polling define `configuration.returnImmediately` para receber a task de volta imediatamente.

Ou com streaming: `POST /message:stream` retorna Server-Sent Events (primeiro uma `task`, depois eventos `statusUpdate` e `artifactUpdate`), e `/tasks/{id}:subscribe` reconecta a uma task em execução. O stream fecha quando a task atinge um estado terminal; não há flag `final`.

### Autenticação

O A2A suporta três padrões comuns:

- **Bearer token**: OAuth2 ou opaco (`httpAuthSecurityScheme` ou `oauth2SecurityScheme`).
- **mTLS**: TLS mútuo; organizações provam identidade uma para a outra (`mtlsSecurityScheme`).
- **API key**: uma chave em um header, parâmetro de query ou cookie (`apiKeySecurityScheme`).

A autenticação é declarada no Agent Card: `securitySchemes` nomeia cada esquema e `securityRequirements` diz quais um cliente deve satisfazer. Os clientes descobrem e cumprem.

### Mais de 150 organizações em abril de 2026

A adoção empresarial impulsionou a escala do A2A. A manchete: o A2A se tornou a forma como sistemas de agentes corporativos cruzam fronteiras de confiança. O Google Cloud lançou suporte a A2A no Vertex AI Agent Builder; o Microsoft Agent Framework o suporta; a maioria dos grandes frameworks (LangGraph, CrewAI, AutoGen) oferece adaptadores A2A.

### Onde o A2A vence

- **Chamadas entre organizações.** O agente da empresa A chama o agente da empresa B. Sem A2A, cada par é um contrato sob medida.
- **Frameworks heterogêneos.** Agente LangGraph chama agente CrewAI chama agente Python customizado. O A2A normaliza.
- **Artifacts tipados.** Resultado em vídeo, JSON estruturado, áudio — tudo de primeira classe.
- **Tarefas de longa duração.** Ciclo de vida opaco + polling tornam diretas as tarefas que duram horas.

### Onde o A2A sofre

- **Microchamadas sensíveis à latência.** O ciclo de vida do A2A é assíncrono. Agente-para-agente em submilissegundos não se encaixa; use RPC direto.
- **Agentes fortemente acoplados no mesmo processo.** Se os dois agentes rodam no mesmo processo Python, o round-trip HTTP do A2A é exagero.
- **Equipes pequenas.** O overhead da especificação é real; agentes apenas internos podem não precisar da formalidade.

### A2A vs ACP, ANP, NLIP

Várias especificações relacionadas surgiram em 2024-2026:

- **ACP** (IBM/Linux Foundation) — predecessor do A2A, escopo mais estreito.
- **ANP** (Agent Network Protocol) — focado em descoberta entre pares, descentralizado em primeiro lugar.
- **NLIP** (Ecma Natural Language Interaction Protocol, padronizado em dezembro de 2025) — tipo de conteúdo em linguagem natural.

O A2A é o protocolo entre pares mais adotado em abril de 2026. Veja arXiv:2505.02279 (Liu et al., "A Survey of Agent Interoperability Protocols") para a comparação.

```figure
sw-agent-card-discovery
```

## Construa na prática

`code/main.py` implementa um servidor e um cliente A2A mínimos usando `http.server` e JSON, no binding HTTP+JSON 1.0. O servidor:

- expõe `/.well-known/agent-card.json`,
- aceita `POST /message:send`,
- gerencia o estado das tasks,
- retorna artifacts em `GET /tasks/{id}`.

O cliente:

- busca o Agent Card,
- envia uma mensagem com `returnImmediately`,
- faz polling até a conclusão,
- lê o artifact.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

O script inicia o servidor em uma thread de segundo plano e depois executa o cliente contra ele. Você vê o fluxo completo: descoberta, envio, polling, artifact.

## Use na prática

`outputs/skill-a2a-integrator.md` projeta uma integração A2A: conteúdo do Agent Card, schemas de tasks, escolha de autenticação, streaming vs polling.

## Entregue

Checklist:

- **Fixe a versão da especificação.** O A2A ainda está evoluindo; cada entrada de `supportedInterfaces` declara seu `protocolVersion`, e os clientes enviam `A2A-Version: 1.0`.
- **Criação de task idempotente.** Envios duplicados (retentativas de rede) devem produzir uma única task. Deduplique pelo `messageId` do cliente.
- **Schemas de artifacts.** Declare quais formatos o agente retorna; os consumidores devem validar.
- **Rate limits + autenticação.** O A2A é voltado ao público; aplique a segurança web padrão.
- **Dead-letter para tasks com falha.** Inspecione padrões ao longo do tempo para encontrar tipos de falha recorrentes.

## Exercícios

1. Execute `code/main.py`. Confirme que o cliente descobre o servidor e recebe o artifact correto.
2. Adicione uma segunda skill ao servidor (por exemplo, "summarize"). Atualize o Agent Card. Escreva um cliente que escolha a skill com base no tipo de tarefa. Uma requisição 1.0 não tem campo de skill, então o servidor roteia pelas partes da mensagem.
3. Implemente `POST /message:stream`: responda com Server-Sent Events (primeiro uma `task`, depois eventos `statusUpdate`) e feche o stream em um estado terminal. O que o cliente precisa fazer de diferente?
4. Leia a especificação A2A (https://a2a-protocol.org/latest/specification/). Identifique três coisas que a especificação exige e que esta demo não implementa.
5. Compare o A2A (descoberta por Agent Card) com o MCP (listagem de capacidades no lado do servidor via `listTools`). Qual é a troca entre agentes autodescritivos e sondagem de capacidades?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| A2A | "Agent-to-agent" | Protocolo entre pares para agentes chamarem outros agentes entre sistemas. Google, 2025. |
| Agent Card | "O cartão de visita do agente" | JSON em `/.well-known/agent-card.json` que descreve skills, `supportedInterfaces` e autenticação. |
| Task | "A unidade de trabalho" | Objeto assíncrono com estado e ciclo de vida; artifacts produzidos na conclusão. |
| Artifact | "O resultado" | Saída tipada: texto, JSON estruturado, imagem, vídeo, áudio. Mídia de primeira classe. |
| Ciclo de vida opaco | "Como se resolve é problema do agente" | O cliente vê as transições de estado; o servidor é livre para escolher framework/ferramentas. |
| Descoberta | "Encontrar o agente" | `GET /.well-known/agent-card.json` retorna o card. |
| MCP vs A2A | "Ferramentas vs pares" | MCP: vertical agente ↔ ferramenta. A2A: horizontal agente ↔ agente. |
| ACP / ANP / NLIP | "Protocolos irmãos" | Especificações adjacentes; o A2A é o mais adotado em 2026. |

## Leitura complementar

- [A2A specification](https://a2a-protocol.org/latest/specification/) — a especificação canônica
- [A2A v1.0.1 release](https://github.com/a2aproject/A2A/tree/v1.0.1): o `docs/specification.md` e o `specification/a2a.proto` com tag que esta lição segue
- [Google Developers Blog — A2A announcement](https://developers.googleblog.com/en/a2a-a-new-era-of-agent-interoperability/) — post de lançamento de abril de 2025
- [A2A GitHub repo](https://github.com/a2aproject/A2A) — implementações de referência e SDKs
- [Liu et al. — A Survey of Agent Interoperability Protocols](https://arxiv.org/html/2505.02279v1) — comparação entre MCP, ACP, A2A e ANP
