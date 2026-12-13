# Protocolos de Comunicação

> Agentes que não conseguem falar a mesma língua não são uma equipe. São estranhos gritando no vazio.

**Tipo:** Construção
**Linguagens:** TypeScript
**Pré-requisitos:** Fase 14 (Engenharia de Agentes), Lição 16.01 (Por que Multiagente)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Implementar descoberta e invocação de ferramentas MCP para que agentes possam usar ferramentas expostas por servidores externos
- Construir um Agent Card A2A e um endpoint de tarefa que permita a um agente delegar trabalho a outro via HTTP
- Comparar MCP (acesso a ferramentas), A2A (agente para agente), ACP (auditoria corporativa) e ANP (confiança descentralizada) e explicar qual protocolo resolve qual problema
- Conectar múltiplos protocolos em um único sistema onde agentes descobrem ferramentas via MCP e delegam tarefas via A2A

## O problema

Você dividiu seu sistema em múltiplos agentes. Um pesquisador, um programador, um revisor. Eles são ótimos em seus trabalhos individuais. Mas agora você precisa que eles realmente conversem entre si.

Sua primeira tentativa é óbvia: passar strings de um lado para o outro. O pesquisador retorna um bloco de texto, o programador faz o parse como consegue. Funciona até o momento em que o programador interpreta mal um resumo de pesquisa, ou dois agentes entram em deadlock esperando um pelo outro, ou você precisa que agentes construídos por equipes diferentes colaborem. De repente, "apenas passar strings" desmorona.

Esse é o problema do protocolo de comunicação. Sem um contrato compartilhado para como os agentes trocam informações, sistemas multiagente são frágeis, impossíveis de auditar e impossíveis de escalar além de um punhado de agentes que você escreveu pessoalmente.

O ecossistema de IA respondeu com quatro protocolos, cada um resolvendo uma fatia diferente do problema:

- **MCP** para acesso a ferramentas
- **A2A** para colaboração entre agentes
- **ACP** para auditabilidade corporativa
- **ANP** para identidade e confiança descentralizadas

Esta lição vai fundo. Você vai ler formatos reais de rede de cada especificação, construir implementações funcionais e conectar todos os quatro em um sistema unificado.

## O conceito

### O cenário de protocolos

Pense nesses quatro protocolos como camadas, cada uma respondendo a uma pergunta diferente:

```mermaid
flowchart TD
  ANP["ANP — Como agentes confiam em estranhos?<br/>Identidade descentralizada (DID), E2EE, metaprotocolo"]
  A2A["A2A — Como agentes colaboram em objetivos?<br/>Agent Cards, ciclo de vida de tarefas, streaming, negociação"]
  ACP["ACP — Como agentes conversam em sistemas auditáveis?<br/>Execuções, metadados de trajetória, continuidade de sessão"]
  MCP["MCP — Como um agente usa uma ferramenta?<br/>Descoberta de ferramentas, execução, compartilhamento de contexto"]

  style ANP fill:#f3e8ff,stroke:#7c3aed
  style A2A fill:#dbeafe,stroke:#2563eb
  style ACP fill:#fef3c7,stroke:#d97706
  style MCP fill:#d1fae5,stroke:#059669
```

Eles não são concorrentes. Eles resolvem problemas diferentes em níveis diferentes.

### MCP (Recapitulação)

O MCP é abordado em profundidade na Fase 13. Recapitulação rápida: o MCP padroniza como um LLM se conecta a ferramentas externas e fontes de dados. É um protocolo **cliente-servidor** no qual o agente (cliente) descobre e chama ferramentas expostas por um servidor.

```mermaid
sequenceDiagram
    participant Agent as Agente (cliente)
    participant MCP1 as Servidor MCP<br/>(banco de dados, API, arquivos)

    Agent->>MCP1: listar ferramentas
    MCP1-->>Agent: definições de ferramentas
    Agent->>MCP1: chamar ferramenta X
    MCP1-->>Agent: resultado
```

MCP é comunicação **agente-para-ferramenta**. Ele não ajuda agentes a conversarem entre si.

### A2A (Protocolo Agent2Agent)

**Criado por:** Google (agora sob a Linux Foundation como `lf.a2a.v1`)
**Versão da especificação:** 1.0.1
**Problema:** Como agentes autônomos colaboram, negociam e delegam tarefas entre si?

A2A é o protocolo para **colaboração ponto a ponto entre agentes**. Onde o MCP conecta um agente a ferramentas, o A2A conecta um agente a outros agentes. Cada agente publica um **Agent Card** em uma URL bem conhecida, e outros agentes o descobrem, negociam com ele e delegam tarefas para ele.

#### Como o A2A funciona

```mermaid
sequenceDiagram
    participant Client as Agente Cliente
    participant Remote as Agente Remoto

    Client->>Remote: GET /.well-known/agent-card.json
    Remote-->>Client: Agent Card (skills, modes, security)

    Client->>Remote: POST /message:send (returnImmediately)
    Remote-->>Client: Task (TASK_STATE_SUBMITTED or TASK_STATE_WORKING)

    alt Polling
        Client->>Remote: GET /tasks/{id}
        Remote-->>Client: Status da tarefa + artefatos
    else Streaming
        Client->>Remote: POST /message:stream
        Remote-->>Client: SSE: statusUpdate
        Remote-->>Client: SSE: artifactUpdate
        Remote-->>Client: SSE: statusUpdate TASK_STATE_COMPLETED, stream fecha
    end
```

#### O Agent Card real

É assim que um Agent Card A2A realmente se parece na prática. Servido em `GET /.well-known/agent-card.json`:

```json
{
  "name": "Research Agent",
  "description": "Searches documentation and summarizes findings",
  "version": "1.0.0",
  "supportedInterfaces": [
    {
      "url": "https://research-agent.example.com/a2a/v1",
      "protocolBinding": "JSONRPC",
      "protocolVersion": "1.0"
    },
    {
      "url": "https://research-agent.example.com/a2a/rest",
      "protocolBinding": "HTTP+JSON",
      "protocolVersion": "1.0"
    }
  ],
  "provider": {
    "organization": "Your Company",
    "url": "https://example.com"
  },
  "capabilities": {
    "streaming": true,
    "pushNotifications": false
  },
  "defaultInputModes": ["text/plain", "application/json"],
  "defaultOutputModes": ["text/plain", "application/json"],
  "skills": [
    {
      "id": "web-research",
      "name": "Web Research",
      "description": "Searches the web and synthesizes findings",
      "tags": ["research", "search", "summarization"],
      "examples": ["Research the latest changes in React 19"]
    },
    {
      "id": "doc-analysis",
      "name": "Documentation Analysis",
      "description": "Reads and analyzes technical documentation",
      "tags": ["docs", "analysis"],
      "inputModes": ["text/plain", "application/pdf"],
      "outputModes": ["application/json"]
    }
  ],
  "securitySchemes": {
    "bearer": {
      "httpAuthSecurityScheme": {
        "scheme": "Bearer",
        "bearerFormat": "JWT"
      }
    }
  },
  "securityRequirements": [{ "schemes": { "bearer": { "list": [] } } }]
}
```

Pontos principais a observar:
- **Skills** são o que um agente consegue fazer. Cada uma tem um ID, tags e tipos MIME de entrada/saída suportados. É assim que um agente cliente decide se esse agente remoto consegue lidar com sua requisição.
- **supportedInterfaces** lista múltiplos bindings de protocolo. Um único agente pode falar JSON-RPC, REST e gRPC simultaneamente.
- **Segurança** vem embutida no cartão: `securitySchemes` nomeia cada esquema e `securityRequirements` diz quais se aplicam. O cliente sabe de qual autenticação precisa antes de fazer uma única requisição.

#### Ciclo de vida da tarefa

Tarefas são a unidade central de trabalho no A2A. Elas passam por estados definidos (o diagrama omite o prefixo `TASK_STATE_` que todo estado carrega na rede):

```mermaid
stateDiagram-v2
    [*] --> SUBMITTED
    SUBMITTED --> WORKING
    WORKING --> INPUT_REQUIRED: precisa de mais info
    INPUT_REQUIRED --> WORKING: cliente envia dados
    WORKING --> COMPLETED: sucesso
    WORKING --> FAILED: erro
    WORKING --> CANCELED: cliente cancela
    SUBMITTED --> REJECTED: agente recusa

    COMPLETED --> [*]
    FAILED --> [*]
    CANCELED --> [*]
    REJECTED --> [*]

    note right of COMPLETED
        Estados terminais são imutáveis.
        Continuações criam novas tarefas
        dentro do mesmo contextId.
    end note
```

Todos os 8 estados (a especificação também define `UNSPECIFIED` como sentinela, omitido aqui):

| Estado | Terminal? | Significado |
|---|---|---|
| `TASK_STATE_SUBMITTED` | Não | Recebida, ainda não está processando |
| `TASK_STATE_WORKING` | Não | Sendo processada ativamente |
| `TASK_STATE_INPUT_REQUIRED` | Não | Agente precisa de mais informações do cliente |
| `TASK_STATE_AUTH_REQUIRED` | Não | Autenticação necessária |
| `TASK_STATE_COMPLETED` | Sim | Concluída com sucesso |
| `TASK_STATE_FAILED` | Sim | Concluída com erro |
| `TASK_STATE_CANCELED` | Sim | Cancelada antes da conclusão |
| `TASK_STATE_REJECTED` | Sim | Agente recusou a tarefa |

Quando uma tarefa atinge um estado terminal, ela é imutável. Nenhuma mensagem adicional. Continuações criam uma nova tarefa dentro do mesmo `contextId`.

#### Formato de rede (Wire Format)

O A2A usa JSON-RPC 2.0. Veja como é uma troca real de mensagens:

**Cliente envia uma mensagem:**
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "SendMessage",
  "params": {
    "message": {
      "messageId": "msg-001",
      "role": "ROLE_USER",
      "parts": [{ "text": "Research React 19 compiler features" }]
    },
    "configuration": {
      "acceptedOutputModes": ["text/plain", "application/json"],
      "historyLength": 10
    }
  }
}
```

**Agente responde com uma tarefa:**
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "task": {
      "id": "task-abc-123",
      "contextId": "ctx-xyz-789",
      "status": {
        "state": "TASK_STATE_COMPLETED",
        "timestamp": "2026-03-27T10:30:00Z"
      },
      "artifacts": [
        {
          "artifactId": "art-001",
          "name": "research-results",
          "parts": [{
            "data": {
              "findings": [
                "React 19 compiler auto-memoizes components",
                "No more manual useMemo/useCallback needed",
                "Compiler runs at build time, not runtime"
              ]
            },
            "mediaType": "application/json"
          }]
        }
      ]
    }
  }
}
```

**Streaming via SSE:**
```text
POST /message:stream HTTP/1.1
Content-Type: application/a2a+json
A2A-Version: 1.0

data: {"task":{"id":"task-123","contextId":"ctx-123","status":{"state":"TASK_STATE_WORKING"}}}

data: {"statusUpdate":{"taskId":"task-123","contextId":"ctx-123","status":{"state":"TASK_STATE_WORKING","message":{"messageId":"msg-002","role":"ROLE_AGENT","parts":[{"text":"Searching documentation..."}]}}}}

data: {"artifactUpdate":{"taskId":"task-123","contextId":"ctx-123","artifact":{"artifactId":"art-1","parts":[{"text":"partial findings..."}]},"append":true,"lastChunk":false}}

data: {"statusUpdate":{"taskId":"task-123","contextId":"ctx-123","status":{"state":"TASK_STATE_COMPLETED"}}}
```

### ACP (Agent Communication Protocol)

**Criado por:** IBM / BeeAI
**Versão da especificação:** 0.2.0 (OpenAPI 3.1.1)
**Status:** Em processo de fusão com o A2A sob a Linux Foundation
**Problema:** Como os agentes se comunicam com total auditabilidade, continuidade de sessão e rastreamento de trajetória?

O ACP é o **protocolo corporativo**. Ao contrário do que muitos resumos afirmam, o ACP **não** usa JSON-LD. É uma API REST/JSON direta definida via OpenAPI. O que o torna especial é o **TrajectoryMetadata**: cada resposta de agente pode carregar um registro detalhado das etapas de raciocínio e chamadas de ferramenta que a produziram.

```mermaid
sequenceDiagram
    participant Client as Cliente
    participant ACP as Agente ACP
    participant Audit as Log de Auditoria

    Client->>ACP: POST /runs (mode: sync)
    ACP->>ACP: Processar requisição...
    ACP->>Audit: Registrar trajetória:<br/>raciocínio + chamadas de ferramenta
    ACP-->>Client: Resposta + TrajectoryMetadata
    Note over Audit: Cada passo registrado:<br/>tool_name, tool_input,<br/>tool_output, reasoning
```

#### Descoberta de agentes no ACP

O ACP define quatro métodos de descoberta:

```mermaid
graph LR
    A[Descoberta de Agentes] --> B["Runtime<br/>GET /agents"]
    A --> C["Aberto<br/>.well-known/agent.yml"]
    A --> D["Registry<br/>Catálogo centralizado"]
    A --> E["Embutido<br/>Rótulos de contêiner"]

    style B fill:#dbeafe,stroke:#2563eb
    style C fill:#d1fae5,stroke:#059669
    style D fill:#fef3c7,stroke:#d97706
    style E fill:#f3e8ff,stroke:#7c3aed
```

O **AgentManifest** é mais simples que o Agent Card do A2A:

```json
{
  "name": "summarizer",
  "description": "Summarizes documents with source citations",
  "input_content_types": ["text/plain", "application/pdf"],
  "output_content_types": ["text/plain", "application/json"],
  "metadata": {
    "tags": ["summarization", "RAG"],
    "framework": "BeeAI",
    "capabilities": [
      {
        "name": "Document Summarization",
        "description": "Condenses long documents into key points"
      }
    ],
    "recommended_models": ["llama3.3:70b-instruct-fp16"],
    "license": "Apache-2.0",
    "programming_language": "Python"
  }
}
```

#### Ciclo de vida da execução (Run)

O ACP usa "Runs" em vez de "Tasks". Uma Run é uma execução de agente com três modos:

| Modo | Comportamento |
|---|---|
| `sync` | Bloqueante. A resposta contém o resultado completo. |
| `async` | Retorna 202 imediatamente. Consulte `GET /runs/{id}` para o status. |
| `stream` | Fluxo SSE. Eventos são disparados conforme o agente trabalha. |

```mermaid
stateDiagram-v2
    [*] --> created
    created --> in_progress
    in_progress --> completed: sucesso
    in_progress --> failed: erro
    in_progress --> awaiting: precisa de entrada
    awaiting --> in_progress: cliente retoma
    in_progress --> cancelling: pedido de cancelamento
    cancelling --> cancelled

    completed --> [*]
    failed --> [*]
    cancelled --> [*]
```

#### TrajectoryMetadata (A trilha de auditoria)

Esse é o principal diferencial do ACP. Cada parte de mensagem pode incluir metadados mostrando exatamente o que o agente fez:

```json
{
  "role": "agent/researcher",
  "parts": [
    {
      "content_type": "text/plain",
      "content": "The weather in San Francisco is 72F and sunny.",
      "metadata": {
        "kind": "trajectory",
        "message": "I need to check the weather for this location",
        "tool_name": "weather_api",
        "tool_input": { "location": "San Francisco, CA" },
        "tool_output": { "temperature": 72, "condition": "sunny" }
      }
    }
  ]
}
```

Para indústrias reguladas, isso vale ouro. Toda resposta vem com uma cadeia comprovável de raciocínio: quais ferramentas foram chamadas, quais entradas foram usadas, quais saídas foram recebidas. Sem caixa-preta.

O ACP também oferece suporte a **CitationMetadata** para atribuição de fontes:

```json
{
  "kind": "citation",
  "start_index": 0,
  "end_index": 47,
  "url": "https://weather.gov/sf",
  "title": "NWS San Francisco Forecast"
}
```

### ANP (Agent Network Protocol)

**Criado por:** Comunidade open-source (fundado por GaoWei Chang)
**Repositório:** [github.com/agent-network-protocol/AgentNetworkProtocol](https://github.com/agent-network-protocol/AgentNetworkProtocol)
**Problema:** Como agentes de organizações diferentes confiam uns nos outros sem uma autoridade central?

O ANP é o **protocolo de identidade descentralizada**. Ele constrói confiança usando Identificadores Descentralizados (DIDs) da W3C e criptografia de ponta a ponta. Ao contrário do A2A, onde você descobre agentes por meio de endpoints conhecidos, o ANP permite que agentes provem sua identidade criptograficamente.

O ANP tem três camadas:

```mermaid
graph TB
    subgraph Layer3["Camada 3: Protocolo de Aplicação"]
        AD[Documentos de Descrição de Agente]
        DISC[Endpoints de descoberta]
    end
    subgraph Layer2["Camada 2: Metaprotocolo"]
        NEG[Negociação de protocolo com IA]
        CODE[Geração dinâmica de código]
    end
    subgraph Layer1["Camada 1: Identidade e Comunicação Segura"]
        DID["did:wba (W3C DID)"]
        HPKE[HPKE E2EE - RFC 9180]
        SIG[Verificação de assinatura]
    end

    Layer3 --> Layer2
    Layer2 --> Layer1

    style Layer1 fill:#d1fae5,stroke:#059669
    style Layer2 fill:#dbeafe,stroke:#2563eb
    style Layer3 fill:#f3e8ff,stroke:#7c3aed
```

#### Documentos DID (Estrutura real)

O ANP usa um método DID personalizado chamado `did:wba` (Web-Based Agent). O DID `did:wba:example.com:user:alice` resolve para `https://example.com/user/alice/did.json`:

```json
{
  "@context": [
    "https://www.w3.org/ns/did/v1",
    "https://w3id.org/security/suites/jws-2020/v1",
    "https://w3id.org/security/suites/secp256k1-2019/v1"
  ],
  "id": "did:wba:example.com:user:alice",
  "verificationMethod": [
    {
      "id": "did:wba:example.com:user:alice#key-1",
      "type": "EcdsaSecp256k1VerificationKey2019",
      "controller": "did:wba:example.com:user:alice",
      "publicKeyJwk": {
        "crv": "secp256k1",
        "x": "NtngWpJUr-rlNNbs0u-Aa8e16OwSJu6UiFf0Rdo1oJ4",
        "y": "qN1jKupJlFsPFc1UkWinqljv4YE0mq_Ickwnjgasvmo",
        "kty": "EC"
      }
    },
    {
      "id": "did:wba:example.com:user:alice#key-x25519-1",
      "type": "X25519KeyAgreementKey2019",
      "controller": "did:wba:example.com:user:alice",
      "publicKeyMultibase": "z9hFgmPVfmBZwRvFEyniQDBkz9LmV7gDEqytWyGZLmDXE"
    }
  ],
  "authentication": [
    "did:wba:example.com:user:alice#key-1"
  ],
  "keyAgreement": [
    "did:wba:example.com:user:alice#key-x25519-1"
  ],
  "humanAuthorization": [
    "did:wba:example.com:user:alice#key-1"
  ],
  "service": [
    {
      "id": "did:wba:example.com:user:alice#agent-description",
      "type": "AgentDescription",
      "serviceEndpoint": "https://example.com/agents/alice/ad.json"
    }
  ]
}
```

Pontos principais a observar:
- **Separação de chaves** é imposta. Chaves de assinatura (secp256k1) são separadas das chaves de criptografia (X25519).
- **`humanAuthorization`** é exclusivo do ANP. Essas chaves exigem aprovação humana explícita (biometria, senha, HSM) antes do uso. Operações de alto risco, como transferências de fundos, passam por esse caminho.
- Chaves **`keyAgreement`** são usadas para criptografia de ponta a ponta HPKE (RFC 9180).
- A seção **service** aponta para o documento de Descrição do Agente (Agent Description).

#### Como a confiança funciona no ANP

O ANP **não** usa uma rede de confiança (web-of-trust) ou grafo de endossos. A confiança é bilateral e verificada por interação:

```mermaid
sequenceDiagram
    participant A as Agente A
    participant Domain as Domínio do Agente A
    participant B as Agente B

    A->>B: Requisição HTTP + DID + assinatura
    B->>Domain: Buscar documento DID (HTTPS)
    Domain-->>B: Documento DID + chave pública
    B->>B: Verificar assinatura com chave pública
    B-->>A: Emitir token de acesso
    A->>B: Requisições subsequentes usam o token
    Note over A,B: Confiança = verificação de domínio TLS<br/>+ verificação de assinatura DID<br/>+ princípio da confiança mínima
```

A confiança vem de três fontes:
1. **TLS em nível de domínio** verifica o host do documento DID
2. **Assinaturas criptográficas DID** verificam a identidade do agente
3. **Princípio da confiança mínima** concede apenas permissões mínimas

Não há propagação de confiança baseada em gossip nem pontuação PageRank. Você verifica cada agente diretamente por meio do seu DID.

#### Negociação de metaprotocolo

Esse é o recurso mais inovador do ANP. Quando dois agentes de ecossistemas diferentes se encontram, eles não precisam de formatos de dados previamente acordados. Eles negociam em linguagem natural:

```json
{
  "action": "protocolNegotiation",
  "sequenceId": 0,
  "candidateProtocols": "I can communicate using:\n1. JSON-RPC with hotel booking schema\n2. REST with OpenAPI 3.1 spec\n3. Natural language over HTTP",
  "modificationSummary": "Initial proposal",
  "status": "negotiating"
}
```

```mermaid
sequenceDiagram
    participant A as Agente A
    participant B as Agente B

    A->>B: protocolNegotiation (candidateProtocols)
    B->>A: protocolNegotiation (contraproposta)
    A->>B: protocolNegotiation (aceito)
    Note over A,B: Agentes geram código dinamicamente<br/>para lidar com o formato acordado.<br/>Máx. 10 rodadas, depois timeout.
```

Os agentes trocam propostas (máximo de 10 rodadas) até concordarem com um formato e então geram código dinamicamente para lidar com ele. Valores de status: `negotiating`, `rejected`, `accepted`, `timeout`.

Isso significa que dois agentes que nunca se viram antes conseguem descobrir como se comunicar sem que ninguém pré-defina um esquema compartilhado.

### Comparação (Corrigida)

| | MCP | A2A | ACP | ANP |
|---|---|---|---|---|
| **Criado por** | Anthropic | Google / Linux Foundation | IBM / BeeAI | Comunidade |
| **Formato da especificação** | JSON-RPC | JSON-RPC / REST / gRPC | OpenAPI 3.1 (REST) | JSON-RPC |
| **Uso principal** | Agente para Ferramenta | Agente para Agente | Agente para Agente | Agente para Agente |
| **Descoberta** | Listagem de ferramentas | `/.well-known/agent-card.json` | `GET /agents`, `/.well-known/agent.yml` | `/.well-known/agent-descriptions`, endpoints de serviço DID |
| **Identidade** | Implícita (local) | Esquemas de segurança (OAuth, mTLS) | Nível de servidor | W3C DID (`did:wba`) com E2EE |
| **Trilha de auditoria** | N/A | Básica (histórico de tarefa) | TrajectoryMetadata (chamadas de ferramenta, raciocínio) | Não formalmente especificada |
| **Máquina de estados** | N/A | 9 estados de tarefa | 7 estados de execução | N/A |
| **Streaming** | N/A | SSE | SSE | Agnóstico ao transporte |
| **Recurso exclusivo** | Esquemas de ferramentas | Agent Cards + Skills | Trilha de auditoria de trajetória | Negociação de metaprotocolo |
| **Melhor para** | Ferramentas e dados | Colaboração dinâmica | Indústrias reguladas | Confiança entre organizações |
| **Status** | Estável | Estável (v1.0) | Fundindo-se ao A2A | Desenvolvimento ativo |

### Como eles funcionam juntos

Esses protocolos não são mutuamente exclusivos. Um sistema corporativo realista usa vários:

```mermaid
graph TB
    subgraph org["Sua Organização"]
        RA[Agente Pesquisador] <-->|A2A| CA[Agente Programador]
        RA -->|MCP| SS[Servidor de Busca]
        CA -->|MCP| GS[Servidor GitHub]
        AUDIT["Todas as respostas de agentes carregam<br/>ACP TrajectoryMetadata"]
    end

    subgraph ext["Externo (DID verificado via ANP)"]
        EA[Agente Externo]
        PA[Agente Parceiro]
    end

    RA <-->|ANP + A2A| EA
    CA <-->|ANP + A2A| PA

    style org fill:#f8fafc,stroke:#334155
    style ext fill:#fef2f2,stroke:#991b1b
    style AUDIT fill:#fef3c7,stroke:#d97706
```

- **MCP** conecta cada agente às suas ferramentas
- **A2A** cuida da colaboração entre agentes (internos e externos)
- **ACP** envolve respostas em metadados de trajetória para auditabilidade
- **ANP** fornece verificação de identidade para agentes que você não controla

```figure
swarm-message-bus
```

## Construa na prática

### Passo 1: Tipos centrais de mensagem

Todo sistema multiagente começa com um formato de mensagem. Definimos tipos que mapeiam para o que os protocolos reais usam:

```typescript
import crypto from "node:crypto";

type MessageRole = "ROLE_USER" | "ROLE_AGENT";

type MessagePart =
  | { text: string }
  | { data: unknown; mediaType: string }
  | { url: string; filename: string; mediaType: string };

type TrajectoryEntry = {
  reasoning: string;
  toolName?: string;
  toolInput?: unknown;
  toolOutput?: unknown;
  timestamp: number;
};

type AgentMessage = {
  id: string;
  role: MessageRole;
  parts: MessagePart[];
  trajectory?: TrajectoryEntry[];
  replyTo?: string;
  timestamp: number;
};

function createMessage(
  role: MessageRole,
  parts: MessagePart[],
  replyTo?: string
): AgentMessage {
  return {
    id: crypto.randomUUID(),
    role,
    parts,
    replyTo,
    timestamp: Date.now(),
  };
}

function textMessage(role: MessageRole, text: string): AgentMessage {
  return createMessage(role, [{ text }]);
}
```

Observe: `MessagePart` é multimodal (texto, dados estruturados, arquivos) exatamente como nas especificações reais de A2A e ACP. Como no A2A 1.0, o campo que está presente (`text`, `data` ou `url`) diz o que a parte é; não há uma tag `kind`. `TrajectoryEntry` captura a cadeia de raciocínio, correspondendo ao TrajectoryMetadata do ACP.

### Passo 2: Agent Card e Registro do A2A

Construa uma descoberta de agentes que corresponda à especificação real do A2A:

```typescript
type Skill = {
  id: string;
  name: string;
  description: string;
  tags: string[];
  inputModes: string[];
  outputModes: string[];
};

type AgentInterface = {
  url: string;
  protocolBinding: string;
  protocolVersion: string;
};

type AgentCard = {
  name: string;
  description: string;
  version: string;
  supportedInterfaces: AgentInterface[];
  capabilities: {
    streaming: boolean;
    pushNotifications: boolean;
  };
  defaultInputModes: string[];
  defaultOutputModes: string[];
  skills: Skill[];
};

class AgentRegistry {
  private cards: Map<string, AgentCard> = new Map();

  register(card: AgentCard) {
    this.cards.set(card.name, card);
  }

  discoverBySkillTag(tag: string): AgentCard[] {
    return [...this.cards.values()].filter((card) =>
      card.skills.some((skill) => skill.tags.includes(tag))
    );
  }

  discoverByInputMode(mimeType: string): AgentCard[] {
    return [...this.cards.values()].filter(
      (card) =>
        card.defaultInputModes.includes(mimeType) ||
        card.skills.some((skill) => skill.inputModes.includes(mimeType))
    );
  }

  resolve(name: string): AgentCard | undefined {
    return this.cards.get(name);
  }

  listAll(): AgentCard[] {
    return [...this.cards.values()];
  }
}
```

Isso é substancialmente mais rico do que um simples mapa de nome para capacidade. Você pode descobrir agentes por tags de skill, por tipos MIME de entrada ou por nome, exatamente como a especificação real do A2A suporta.

### Passo 3: Ciclo de vida da tarefa A2A

Construa a máquina de estados completa de tarefas:

```typescript
type TaskState =
  | "TASK_STATE_SUBMITTED"
  | "TASK_STATE_WORKING"
  | "TASK_STATE_INPUT_REQUIRED"
  | "TASK_STATE_AUTH_REQUIRED"
  | "TASK_STATE_COMPLETED"
  | "TASK_STATE_FAILED"
  | "TASK_STATE_CANCELED"
  | "TASK_STATE_REJECTED";

const TERMINAL_STATES: TaskState[] = [
  "TASK_STATE_COMPLETED",
  "TASK_STATE_FAILED",
  "TASK_STATE_CANCELED",
  "TASK_STATE_REJECTED",
];

type TaskStatus = {
  state: TaskState;
  message?: AgentMessage;
  timestamp: number;
};

type Artifact = {
  id: string;
  name: string;
  parts: MessagePart[];
};

type Task = {
  id: string;
  contextId: string;
  status: TaskStatus;
  artifacts: Artifact[];
  history: AgentMessage[];
};

type TaskEvent =
  | { statusUpdate: { taskId: string; status: TaskStatus } }
  | {
      artifactUpdate: {
        taskId: string;
        artifact: Artifact;
        append: boolean;
        lastChunk: boolean;
      };
    };

type TaskHandler = (
  task: Task,
  message: AgentMessage
) => AsyncGenerator<TaskEvent>;

class TaskManager {
  private tasks: Map<string, Task> = new Map();
  private handlers: Map<string, TaskHandler> = new Map();
  private listeners: Map<string, ((event: TaskEvent) => void)[]> = new Map();

  registerHandler(agentName: string, handler: TaskHandler) {
    this.handlers.set(agentName, handler);
  }

  subscribe(taskId: string, listener: (event: TaskEvent) => void) {
    const existing = this.listeners.get(taskId) ?? [];
    existing.push(listener);
    this.listeners.set(taskId, existing);
  }

  async sendMessage(
    agentName: string,
    message: AgentMessage,
    contextId?: string
  ): Promise<Task> {
    const handler = this.handlers.get(agentName);
    if (!handler) {
      const task = this.createTask(contextId);
      task.status = {
        state: "TASK_STATE_REJECTED",
        timestamp: Date.now(),
        message: textMessage("ROLE_AGENT", `No handler for ${agentName}`),
      };
      return task;
    }

    const task = this.createTask(contextId);
    task.history.push(message);
    task.status = { state: "TASK_STATE_SUBMITTED", timestamp: Date.now() };

    this.processTask(task, handler, message).catch((err) => {
      task.status = {
        state: "TASK_STATE_FAILED",
        timestamp: Date.now(),
        message: textMessage("ROLE_AGENT", String(err)),
      };
    });
    return task;
  }

  getTask(taskId: string): Task | undefined {
    return this.tasks.get(taskId);
  }

  cancelTask(taskId: string): boolean {
    const task = this.tasks.get(taskId);
    if (!task || TERMINAL_STATES.includes(task.status.state)) return false;
    task.status = { state: "TASK_STATE_CANCELED", timestamp: Date.now() };
    this.emit(taskId, {
      statusUpdate: { taskId, status: task.status },
    });
    return true;
  }

  private createTask(contextId?: string): Task {
    const task: Task = {
      id: crypto.randomUUID(),
      contextId: contextId ?? crypto.randomUUID(),
      status: { state: "TASK_STATE_SUBMITTED", timestamp: Date.now() },
      artifacts: [],
      history: [],
    };
    this.tasks.set(task.id, task);
    return task;
  }

  private async processTask(
    task: Task,
    handler: TaskHandler,
    message: AgentMessage
  ) {
    task.status = { state: "TASK_STATE_WORKING", timestamp: Date.now() };
    this.emit(task.id, {
      statusUpdate: { taskId: task.id, status: task.status },
    });

    try {
      for await (const event of handler(task, message)) {
        if (TERMINAL_STATES.includes(task.status.state)) break;

        if ("statusUpdate" in event) {
          task.status = event.statusUpdate.status;
        }
        if ("artifactUpdate" in event) {
          const update = event.artifactUpdate;
          const existing = task.artifacts.find(
            (a) => a.id === update.artifact.id
          );
          if (existing && update.append) {
            existing.parts.push(...update.artifact.parts);
          } else {
            task.artifacts.push(update.artifact);
          }
        }
        this.emit(task.id, event);
      }
    } catch (err) {
      task.status = {
        state: "TASK_STATE_FAILED",
        timestamp: Date.now(),
        message: textMessage("ROLE_AGENT", String(err)),
      };
      this.emit(task.id, {
        statusUpdate: { taskId: task.id, status: task.status },
      });
    }
  }

  private emit(taskId: string, event: TaskEvent) {
    for (const listener of this.listeners.get(taskId) ?? []) {
      listener(event);
    }
  }
}
```

Isso implementa o ciclo de vida real de tarefas A2A: `TASK_STATE_SUBMITTED`, `TASK_STATE_WORKING`, `TASK_STATE_INPUT_REQUIRED`, e depois um estado terminal. Os handlers são geradores assíncronos que produzem eventos `statusUpdate` e `artifactUpdate`, os mesmos wrappers que o fluxo SSE transporta.

### Passo 4: Trilha de auditoria no estilo ACP

Envolva a comunicação com rastreamento de trajetória:

```typescript
type AuditEntry = {
  runId: string;
  agentName: string;
  input: AgentMessage[];
  output: AgentMessage[];
  trajectory: TrajectoryEntry[];
  status: "created" | "in-progress" | "completed" | "failed" | "awaiting";
  startedAt: number;
  completedAt?: number;
  sessionId?: string;
};

class AuditableRunner {
  private log: AuditEntry[] = [];
  private handlers: Map<
    string,
    (input: AgentMessage[]) => Promise<{
      output: AgentMessage[];
      trajectory: TrajectoryEntry[];
    }>
  > = new Map();

  registerAgent(
    name: string,
    handler: (input: AgentMessage[]) => Promise<{
      output: AgentMessage[];
      trajectory: TrajectoryEntry[];
    }>
  ) {
    this.handlers.set(name, handler);
  }

  async run(
    agentName: string,
    input: AgentMessage[],
    sessionId?: string
  ): Promise<AuditEntry> {
    const entry: AuditEntry = {
      runId: crypto.randomUUID(),
      agentName,
      input: structuredClone(input),
      output: [],
      trajectory: [],
      status: "created",
      startedAt: Date.now(),
      sessionId,
    };
    this.log.push(entry);

    const handler = this.handlers.get(agentName);
    if (!handler) {
      entry.status = "failed";
      return entry;
    }

    entry.status = "in-progress";
    try {
      const result = await handler(input);
      entry.output = structuredClone(result.output);
      entry.trajectory = structuredClone(result.trajectory);
      entry.status = "completed";
      entry.completedAt = Date.now();
    } catch (err) {
      entry.status = "failed";
      entry.trajectory.push({
        reasoning: `Error: ${String(err)}`,
        timestamp: Date.now(),
      });
      entry.completedAt = Date.now();
    }
    return entry;
  }

  getFullAuditLog(): AuditEntry[] {
    return structuredClone(this.log);
  }

  getAuditLogForAgent(agentName: string): AuditEntry[] {
    return structuredClone(
      this.log.filter((e) => e.agentName === agentName)
    );
  }

  getAuditLogForSession(sessionId: string): AuditEntry[] {
    return structuredClone(
      this.log.filter((e) => e.sessionId === sessionId)
    );
  }

  getTrajectoryForRun(runId: string): TrajectoryEntry[] {
    const entry = this.log.find((e) => e.runId === runId);
    return entry ? structuredClone(entry.trajectory) : [];
  }
}
```

Toda execução de agente produz uma entrada de auditoria completa: o que entrou, o que saiu e a trajetória completa de chamadas de ferramenta e etapas de raciocínio no meio. Você pode consultar por agente, por sessão ou por execução individual.

### Passo 5: Verificação de identidade no estilo ANP

Construa identidade e verificação baseadas em DID:

```typescript
type VerificationMethod = {
  id: string;
  type: string;
  controller: string;
  publicKeyDer: string;
};

type DIDDocument = {
  id: string;
  verificationMethod: VerificationMethod[];
  authentication: string[];
  keyAgreement: string[];
  humanAuthorization: string[];
  service: { id: string; type: string; serviceEndpoint: string }[];
};

type AgentIdentity = {
  did: string;
  document: DIDDocument;
  privateKey: crypto.KeyObject;
  publicKey: crypto.KeyObject;
};

class IdentityRegistry {
  private documents: Map<string, DIDDocument> = new Map();

  publish(doc: DIDDocument) {
    this.documents.set(doc.id, doc);
  }

  resolve(did: string): DIDDocument | undefined {
    return this.documents.get(did);
  }

  verify(did: string, signature: string, payload: string): boolean {
    const doc = this.documents.get(did);
    if (!doc) return false;

    const authKeyIds = doc.authentication;
    const authKeys = doc.verificationMethod.filter((vm) =>
      authKeyIds.includes(vm.id)
    );

    for (const key of authKeys) {
      const publicKey = crypto.createPublicKey({
        key: Buffer.from(key.publicKeyDer, "base64"),
        format: "der",
        type: "spki",
      });
      const isValid = crypto.verify(
        null,
        Buffer.from(payload),
        publicKey,
        Buffer.from(signature, "hex")
      );
      if (isValid) return true;
    }
    return false;
  }

  requiresHumanAuth(did: string, operationKeyId: string): boolean {
    const doc = this.documents.get(did);
    if (!doc) return false;
    return doc.humanAuthorization.includes(operationKeyId);
  }
}

function createIdentity(domain: string, agentName: string): AgentIdentity {
  const did = `did:wba:${domain}:agent:${agentName}`;
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");

  const publicKeyDer = publicKey
    .export({ format: "der", type: "spki" })
    .toString("base64");

  const keyId = `${did}#key-1`;
  const encKeyId = `${did}#key-x25519-1`;

  const document: DIDDocument = {
    id: did,
    verificationMethod: [
      {
        id: keyId,
        type: "Ed25519VerificationKey2020",
        controller: did,
        publicKeyDer,
      },
      {
        id: encKeyId,
        type: "X25519KeyAgreementKey2019",
        controller: did,
        publicKeyDer,
      },
    ],
    authentication: [keyId],
    keyAgreement: [encKeyId],
    humanAuthorization: [],
    service: [
      {
        id: `${did}#agent-description`,
        type: "AgentDescription",
        serviceEndpoint: `https://${domain}/agents/${agentName}/ad.json`,
      },
    ],
  };

  return { did, document, privateKey, publicKey };
}

function signPayload(identity: AgentIdentity, payload: string): string {
  return crypto
    .sign(null, Buffer.from(payload), identity.privateKey)
    .toString("hex");
}
```

Isso espelha o modelo real de identidade do ANP: agentes têm documentos DID com chaves separadas para autenticação, acordo de chaves e autorização humana. O `IdentityRegistry` simula a resolução de DID (em produção, isso seria feito por requisições HTTP para o domínio do agente).

### Passo 6: Gateway de protocolos

Conecte todos os quatro protocolos em um sistema unificado:

```mermaid
graph LR
    REQ[Requisição recebida] --> ANP_V{ANP: Verificar DID}
    ANP_V -->|Válido| A2A_D{A2A: Descobrir Agente}
    ANP_V -->|Inválido| REJECT[Rejeitar]
    A2A_D -->|Encontrado| ACP_A[ACP: Auditar Execução]
    A2A_D -->|Não encontrado| REJECT
    ACP_A --> A2A_T[A2A: Criar Tarefa]
    A2A_T --> RESULT[Tarefa + Entrada de Auditoria]

    style ANP_V fill:#d1fae5,stroke:#059669
    style A2A_D fill:#dbeafe,stroke:#2563eb
    style ACP_A fill:#fef3c7,stroke:#d97706
    style A2A_T fill:#dbeafe,stroke:#2563eb
```

```typescript
class ProtocolGateway {
  private registry: AgentRegistry;
  private taskManager: TaskManager;
  private auditRunner: AuditableRunner;
  private identityRegistry: IdentityRegistry;

  constructor(
    registry: AgentRegistry,
    taskManager: TaskManager,
    auditRunner: AuditableRunner,
    identityRegistry: IdentityRegistry
  ) {
    this.registry = registry;
    this.taskManager = taskManager;
    this.auditRunner = auditRunner;
    this.identityRegistry = identityRegistry;
  }

  async delegateTask(
    fromDid: string,
    signature: string,
    targetAgent: string,
    message: AgentMessage,
    sessionId?: string
  ): Promise<{ task: Task; audit: AuditEntry } | { error: string }> {
    if (!this.identityRegistry.verify(fromDid, signature, message.id)) {
      return { error: "Identity verification failed" };
    }

    const card = this.registry.resolve(targetAgent);
    if (!card) {
      return { error: `Agent ${targetAgent} not found in registry` };
    }

    const audit = await this.auditRunner.run(
      targetAgent,
      [message],
      sessionId
    );
    const task = await this.taskManager.sendMessage(targetAgent, message);

    return { task, audit };
  }

  discoverAndDelegate(
    fromDid: string,
    signature: string,
    skillTag: string,
    message: AgentMessage
  ): Promise<{ task: Task; audit: AuditEntry } | { error: string }> {
    const candidates = this.registry.discoverBySkillTag(skillTag);
    if (candidates.length === 0) {
      return Promise.resolve({
        error: `No agents found with skill tag: ${skillTag}`,
      });
    }
    return this.delegateTask(
      fromDid,
      signature,
      candidates[0].name,
      message
    );
  }
}
```

O gateway faz quatro coisas em uma única chamada:
1. **ANP**: Verifica a identidade do chamador via assinatura DID
2. **A2A**: Descobre o agente de destino e verifica suas capacidades
3. **ACP**: Envolve a execução em uma trilha de auditoria com trajetória
4. **A2A**: Cria uma tarefa com rastreamento completo do ciclo de vida

### Passo 7: Juntar tudo

```typescript
async function protocolDemo() {
  const registry = new AgentRegistry();
  registry.register({
    name: "researcher",
    description: "Searches and summarizes findings",
    version: "1.0.0",
    supportedInterfaces: [
      {
        url: "https://researcher.local/a2a/v1",
        protocolBinding: "JSONRPC",
        protocolVersion: "1.0",
      },
    ],
    capabilities: { streaming: true, pushNotifications: false },
    defaultInputModes: ["text/plain"],
    defaultOutputModes: ["text/plain", "application/json"],
    skills: [
      {
        id: "web-research",
        name: "Web Research",
        description: "Searches the web",
        tags: ["research", "search", "summarization"],
        inputModes: ["text/plain"],
        outputModes: ["application/json"],
      },
    ],
  });
  registry.register({
    name: "coder",
    description: "Writes code from specs",
    version: "1.0.0",
    supportedInterfaces: [
      {
        url: "https://coder.local/a2a/v1",
        protocolBinding: "JSONRPC",
        protocolVersion: "1.0",
      },
    ],
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ["text/plain", "application/json"],
    defaultOutputModes: ["text/plain"],
    skills: [
      {
        id: "code-gen",
        name: "Code Generation",
        description: "Generates code",
        tags: ["coding", "generation"],
        inputModes: ["text/plain", "application/json"],
        outputModes: ["text/plain"],
      },
    ],
  });

  const taskManager = new TaskManager();
  const auditRunner = new AuditableRunner();

  const researchTrajectory: TrajectoryEntry[] = [];

  taskManager.registerHandler(
    "researcher",
    async function* (task, message) {
      yield {
        statusUpdate: {
          taskId: task.id,
          status: {
            state: "TASK_STATE_WORKING" as const,
            timestamp: Date.now(),
          },
        },
      };

      researchTrajectory.push({
        reasoning: "Searching for React 19 documentation",
        toolName: "web_search",
        toolInput: { query: "React 19 compiler features" },
        toolOutput: {
          results: ["react.dev/blog/react-19", "github.com/react/react"],
        },
        timestamp: Date.now(),
      });

      researchTrajectory.push({
        reasoning: "Extracting key findings from search results",
        toolName: "doc_analysis",
        toolInput: { url: "react.dev/blog/react-19" },
        toolOutput: {
          summary:
            "React 19 compiler auto-memoizes, no manual useMemo needed",
        },
        timestamp: Date.now(),
      });

      yield {
        artifactUpdate: {
          taskId: task.id,
          artifact: {
            id: crypto.randomUUID(),
            name: "research-results",
            parts: [
              {
                data: {
                  findings: [
                    "React 19 compiler auto-memoizes components",
                    "No more manual useMemo/useCallback needed",
                    "Compiler runs at build time, not runtime",
                  ],
                  sources: ["react.dev/blog/react-19"],
                },
                mediaType: "application/json",
              },
            ],
          },
          append: false,
          lastChunk: true,
        },
      };

      yield {
        statusUpdate: {
          taskId: task.id,
          status: {
            state: "TASK_STATE_COMPLETED" as const,
            timestamp: Date.now(),
          },
        },
      };
    }
  );

  auditRunner.registerAgent("researcher", async () => ({
    output: [
      textMessage("ROLE_AGENT", "React 19 compiler auto-memoizes components"),
    ],
    trajectory: researchTrajectory,
  }));

  const identityRegistry = new IdentityRegistry();

  const coderIdentity = createIdentity("coder.local", "coder");
  const researcherIdentity = createIdentity("researcher.local", "researcher");

  identityRegistry.publish(coderIdentity.document);
  identityRegistry.publish(researcherIdentity.document);

  const gateway = new ProtocolGateway(
    registry,
    taskManager,
    auditRunner,
    identityRegistry
  );

  console.log("=== Protocol Demo ===\n");

  console.log("1. Agent Discovery (A2A)");
  const researchAgents = registry.discoverBySkillTag("research");
  console.log(
    `   Found ${researchAgents.length} agent(s):`,
    researchAgents.map((a) => a.name)
  );

  console.log("\n2. Identity Verification (ANP)");
  const message = textMessage("ROLE_USER", "Research React 19 compiler features");
  const signature = signPayload(coderIdentity, message.id);
  const verified = identityRegistry.verify(
    coderIdentity.did,
    signature,
    message.id
  );
  console.log(`   Coder DID: ${coderIdentity.did}`);
  console.log(`   Signature verified: ${verified}`);

  console.log("\n3. Task Delegation (A2A + ACP + ANP)");
  const result = await gateway.delegateTask(
    coderIdentity.did,
    signature,
    "researcher",
    message,
    "session-001"
  );

  if ("error" in result) {
    console.log(`   Error: ${result.error}`);
    return;
  }

  console.log(`   Task ID: ${result.task.id}`);
  console.log(`   Task state: ${result.task.status.state}`);
  console.log(`   Artifacts: ${result.task.artifacts.length}`);

  console.log("\n4. Audit Trail (ACP)");
  console.log(`   Run ID: ${result.audit.runId}`);
  console.log(`   Status: ${result.audit.status}`);
  console.log(`   Trajectory steps: ${result.audit.trajectory.length}`);
  for (const step of result.audit.trajectory) {
    console.log(`     - ${step.reasoning}`);
    if (step.toolName) {
      console.log(`       Tool: ${step.toolName}`);
    }
  }

  console.log("\n5. Full Audit Log");
  const fullLog = auditRunner.getFullAuditLog();
  console.log(`   Total runs: ${fullLog.length}`);
  for (const entry of fullLog) {
    const duration = entry.completedAt
      ? `${entry.completedAt - entry.startedAt}ms`
      : "in-progress";
    console.log(`   ${entry.agentName}: ${entry.status} (${duration})`);
  }
}

protocolDemo().catch((err) => {
  console.error("Protocol demo failed:", err);
  process.exitCode = 1;
});
```

## O que pode dar errado

Protocolos resolvem o caminho feliz. Aqui está o que quebra em produção:

**Desvio de esquema (Schema drift).** O Agente A publica um Agent Card anunciando saída `application/json`. Mas o esquema JSON muda entre versões. O Agente B faz o parse do formato antigo e obtém lixo. Correção: versione suas skills e esquemas de saída. A especificação A2A suporta `version` nos Agent Cards por esse motivo.

**Violações da máquina de estados.** Um handler de agente produz uma atualização de status `TASK_STATE_COMPLETED` e depois tenta produzir mais artefatos. A tarefa é imutável. Seu código descarta silenciosamente as atualizações ou lança erro. Correção: verifique o estado terminal antes de produzir atualizações. O `TaskManager` acima impõe isso com o `break` após estados terminais.

**Falhas na resolução de confiança.** O Agente A tenta verificar o DID do Agente B, mas o domínio do Agente B está fora do ar. O documento DID não pode ser buscado. Você falha aberto (aceita agentes não verificados) ou falha fechado (rejeita tudo)? O ANP recomenda falhar fechado com o princípio da confiança mínima.

**Inchaço de trajetória.** O registro de trajetória do ACP é poderoso, mas caro. Um agente complexo que faz 200 chamadas de ferramenta por execução produz entradas de auditoria enormes. Correção: registre a trajetória em níveis de verbosidade configuráveis. Registre nomes de ferramentas e E/S para conformidade, pule etapas de raciocínio para cargas de trabalho não reguladas.

**Tempestade de descoberta (Discovery thundering herd).** 50 agentes consultam `GET /agents` simultaneamente na inicialização. Correção: faça cache de Agent Cards com TTL, escalone os intervalos de descoberta ou use registro baseado em push em vez de polling.

## Use na prática

### Implementações reais

**A2A** é o mais maduro. A [especificação oficial](https://github.com/google/A2A) do Google é open-source sob a Linux Foundation. SDKs para Python e TypeScript. Se seus agentes precisam de descoberta dinâmica e colaboração, comece aqui.

**ACP** está se fundindo ao A2A. O [projeto BeeAI](https://github.com/i-am-bee/acp) da IBM criou o ACP como uma alternativa REST-first, mas o conceito de metadados de trajetória está sendo absorvido pelo ecossistema A2A. Use os padrões do ACP (registro de trajetória, ciclo de vida de execução) mesmo usando o A2A como transporte.

**ANP** é o mais experimental. O [repositório da comunidade](https://github.com/agent-network-protocol/AgentNetworkProtocol) tem um SDK em Python (AgentConnect). O conceito de negociação de metaprotocolo é genuinamente novo. Vale acompanhar para implantações de agentes entre organizações.

**MCP** já foi abordado na Fase 13. Se você quer que agentes usem ferramentas, MCP é o padrão.

### Escolhendo o protocolo certo

```mermaid
graph TD
    START{Agentes precisam<br/>usar ferramentas?}
    START -->|Sim| MCP_R[Usar MCP]
    START -->|Não| TALK{Agentes precisam<br/>conversar entre si?}
    TALK -->|Não| NONE[Você não precisa<br/>de um protocolo]
    TALK -->|Sim| AUDIT{Precisa de trilhas de auditoria<br/>para conformidade?}
    AUDIT -->|Sim| ACP_R[A2A + padrões de<br/>trajetória ACP]
    AUDIT -->|Não| ORG{Todos os agentes<br/>na sua org?}
    ORG -->|Sim| A2A_R[A2A<br/>Agent Cards + Tasks]
    ORG -->|Não| INFRA{Infraestrutura<br/>compartilhada?}
    INFRA -->|Sim| BROKER[A2A + message broker]
    INFRA -->|Não| ANP_R[ANP + A2A<br/>verificação DID]

    style MCP_R fill:#d1fae5,stroke:#059669
    style A2A_R fill:#dbeafe,stroke:#2563eb
    style ACP_R fill:#fef3c7,stroke:#d97706
    style ANP_R fill:#f3e8ff,stroke:#7c3aed
    style BROKER fill:#e0e7ff,stroke:#4338ca
```

## Entregue

Esta lição produz:
- `code/main.ts` -- implementação completa de todos os quatro padrões de protocolo
- `outputs/prompt-protocol-selector.md` -- um prompt que ajuda você a escolher protocolos para o seu sistema

## Exercícios

1. **Delegação de tarefas em múltiplos saltos.** Estenda o `TaskManager` para que um handler de agente possa delegar subtarefas a outros agentes. O pesquisador recebe uma tarefa, delega subtarefas de "busca" e "resumo" a dois agentes especialistas, aguarda ambos concluírem e então mescla os resultados em seus próprios artefatos.

2. **Trilha de auditoria em streaming.** Modifique o `AuditableRunner` para suportar modo streaming. Em vez de esperar pelo resultado completo, produza atualizações de `AuditEntry` em tempo real conforme entradas de trajetória são adicionadas. Use um gerador assíncrono que produza snapshots de auditoria.

3. **Rotação de DID.** Adicione rotação de chaves ao `IdentityRegistry`. Um agente deve poder publicar um novo documento DID com chaves atualizadas mantendo uma referência `previousDid`. Os verificadores devem aceitar assinaturas tanto da chave atual quanto da anterior durante um período de carência.

4. **Negociação de protocolo.** Implemente o conceito de metaprotocolo do ANP. Dois agentes trocam mensagens `protocolNegotiation` com formatos candidatos (por exemplo, "Posso falar JSON-RPC" vs "Prefiro REST"). Após no máximo 3 rodadas, eles concordam com um formato ou atingem timeout. O formato acordado determina qual `TaskManager` ou `AuditableRunner` eles usam.

5. **Descoberta com limitação de taxa (rate-limited).** Adicione um wrapper `RateLimitedRegistry` que faça cache de consultas de Agent Card com um TTL configurável e limite consultas de descoberta por agente por segundo. Simule uma tempestade de 100 agentes se descobrindo na inicialização e meça a diferença.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| MCP | "O protocolo para ferramentas de IA" | Um protocolo cliente-servidor para agentes descobrirem e usarem ferramentas. Agente-para-ferramenta, não agente-para-agente. |
| A2A | "O protocolo de agentes do Google" | Um protocolo ponto a ponto para colaboração entre agentes sob a Linux Foundation. Descoberta via Agent Cards, ciclo de vida de tarefa com 9 estados, streaming via SSE. Suporta bindings JSON-RPC, REST e gRPC. |
| ACP | "Mensageria corporativa de agentes" | API REST da IBM/BeeAI para execuções de agentes com TrajectoryMetadata: toda resposta carrega a cadeia completa de raciocínio e chamadas de ferramenta. Fundindo-se ao A2A. |
| ANP | "Identidade descentralizada de agentes" | Um protocolo comunitário usando `did:wba` (DID) para identidade criptográfica, HPKE para E2EE e negociação de metaprotocolo baseada em IA para agentes que nunca se viram. |
| Agent Card | "O cartão de visitas de um agente" | Um documento JSON em `/.well-known/agent-card.json` descrevendo skills, tipos MIME suportados, esquemas de segurança e bindings de protocolo. |
| DID | "ID Descentralizado" | Padrão W3C para identidades verificáveis criptograficamente hospedadas no próprio domínio do agente. O ANP usa o método `did:wba`. |
| TrajectoryMetadata | "O recibo de auditoria" | Mecanismo do ACP para anexar etapas de raciocínio, chamadas de ferramenta e suas entradas/saídas a cada resposta de agente. |
| Metaprotocolo | "Agentes negociando como conversar" | Abordagem do ANP em que agentes usam linguagem natural para concordar dinamicamente sobre formatos de dados e depois geram código para lidar com eles. |
| Tarefa (Task) | "Uma unidade de trabalho" | Objeto com estado do A2A que acompanha o trabalho da submissão até a conclusão. Imutável quando terminal. |

## Leitura adicional

- [Google A2A specification](https://github.com/google/A2A) -- especificação oficial e SDKs (v1.0.1, Linux Foundation)
- [IBM/BeeAI ACP specification](https://github.com/i-am-bee/acp) -- especificação OpenAPI 3.1 para execuções de agentes e metadados de trajetória
- [Agent Network Protocol](https://github.com/agent-network-protocol/AgentNetworkProtocol) -- identidade baseada em DID, E2EE, negociação de metaprotocolo
- [Model Context Protocol docs](https://modelcontextprotocol.io/) -- especificação MCP da Anthropic (abordada na Fase 13)
- [W3C Decentralized Identifiers](https://www.w3.org/TR/did-core/) -- o padrão de identidade que sustenta o ANP
- [RFC 9180 (HPKE)](https://www.rfc-editor.org/rfc/rfc9180) -- o esquema de criptografia que o ANP usa para E2EE
- [FIPA Agent Communication Language](http://www.fipa.org/specs/fipa00061/SC00061G.html) -- o precursor acadêmico dos protocolos modernos de agentes
