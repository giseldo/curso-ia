# Model Context Protocol (MCP)

> O MCP dá a um host de IA um único protocolo para descobrir e invocar ferramentas, recursos e prompts. A revisão 2026-07-28 torna esse protocolo stateless: o contexto de capacidade e versão viaja com cada requisição, não em um handshake vinculado à conexão.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 11 · 09 (Function Calling), Fase 11 · 03 (Saídas Estruturadas)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Distinguir um host MCP, cliente, servidor, transporte e primitiva de servidor.
- Construir uma requisição JSON-RPC com os metadados exigidos pelo MCP 2026-07-28.
- Usar `server/discover` para inspecionar versões, identidade e capacidades.
- Retornar resultados tipados e conscientes de cache a partir de ferramentas, recursos e prompts.
- Explicar como o MCP stateless moderno interopera com servidores da era de handshake.
- Escolher fronteiras seguras de estado, transporte e aprovação para um servidor.

## O problema

Sua aplicação precisa de uma consulta a banco de dados, uma operação de calendário e um leitor de arquivos. Sem um protocolo compartilhado, todo host de IA precisa de cola customizada de descoberta, invocação, erros, transporte e autorização para essas mesmas capacidades.

O MCP reduz essa matriz de integração. Um servidor publica uma superfície JSON-RPC padrão. Um cliente em conformidade pode descobrir a superfície, apresentá-la a um modelo ou usuário, invocá-la e interpretar o resultado sem um adaptador específico do servidor.

A fronteira importante é fácil de perder. O MCP padroniza a comunicação. Ele não decide qual ferramenta o modelo deve chamar, não torna conteúdo não confiável seguro nem transforma uma requisição stateless em estado durável da aplicação. Seu host e seu servidor continuam donos dessas decisões.

## O conceito

![MCP host, stateless request, and server primitives](../assets/mcp-architecture.svg)

### As três primitivas do servidor

1. **Tools** são ações invocáveis. Cada ferramenta tem um nome, descrição, entrada em JSON Schema e handler.
2. **Resources** são conteúdos nomeados e endereçados por URI que um cliente pode ler.
3. **Prompts** são templates reutilizáveis que um host pode expor a um usuário.

O host é a aplicação de IA. Um cliente MCP dentro desse host fala com um servidor. O transporte carrega mensagens JSON-RPC entre eles.

### Requisições stateless substituem o handshake

O MCP 2026-07-28 remove `initialize` e `notifications/initialized`. Ele também remove sessões no nível do protocolo. Toda requisição carrega o contexto necessário para interpretá-la em `params._meta`:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/list",
  "params": {
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {},
      "io.modelcontextprotocol/clientInfo": {
        "name": "lesson-client",
        "version": "1.0.0"
      }
    }
  }
}
```

A versão do protocolo e as capacidades do cliente são obrigatórias. A identidade do cliente é recomendada. Um `_meta` ausente, um campo obrigatório ausente ou um campo obrigatório com o tipo errado é malformado e retorna Invalid Params (`-32602`). Uma string de versão bem-formada que o servidor não suporta retorna `UnsupportedProtocolVersionError` (`-32022`). Um servidor pode processar uma requisição válida sem recuperar um registro de negociação anterior.

Stateless não significa que uma aplicação nunca pode manter estado. Significa que o estado não fica escondido atrás de uma conexão MCP ou `Mcp-Session-Id`. Se um fluxo de trabalho precisa de continuidade, o servidor emite um handle opaco e o cliente passa esse handle como um argumento comum de ferramenta em chamadas posteriores. A autorização ainda deve ser verificada em toda requisição.

### Descoberta e seleção de versão

Todo servidor moderno implementa `server/discover`. O resultado anuncia versões suportadas, capacidades e identidade do servidor:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "resultType": "complete",
    "supportedVersions": ["2026-07-28"],
    "capabilities": {
      "tools": {},
      "resources": {},
      "prompts": {}
    },
    "ttlMs": 3600000,
    "cacheScope": "public",
    "_meta": {
      "io.modelcontextprotocol/serverInfo": {
        "name": "demo-server",
        "version": "1.0.0"
      }
    }
  }
}
```

Um cliente pode chamar outro método diretamente e tratar um erro de versão, mas a descoberta torna explícitas a exibição de capacidades e a seleção de versão. Uma versão não suportada retorna `UnsupportedProtocolVersionError` com código `-32022`. Seus dados contêm `supported`, um array de revisões do servidor, e `requested`, a revisão rejeitada.

Em stdio, um cliente de duas eras sonda com `server/discover`. Um resultado de descoberta ou um erro moderno reconhecido como `UnsupportedProtocolVersionError` identifica um servidor moderno. Qualquer erro ou timeout que não seja reconhecido como moderno permite fallback para o fluxo `initialize` de 2025-11-25. O comportamento legado é código de compatibilidade, não o padrão moderno.

### Resultados são explícitos

Todo resultado central de 2026-07-28 tem `resultType`:

- `complete` significa que a operação terminou.
- `input_required` significa que o servidor precisa de outra viagem de ida e volta através do padrão Multi Round-Trip Requests. Servidores centrais podem retorná-lo apenas de `tools/call`, `resources/read` ou `prompts/get`.

Clientes devem tratar um resultado legado que omite `resultType` como completo.

Servidores devem incluir `io.modelcontextprotocol/serverInfo` no `_meta` de todo resultado. Essa identidade é autodeclarada e serve para exibição, logging e depuração, não para decisões de segurança.

Resultados de listagem e leitura também carregam `ttlMs` e `cacheScope`. Uma ordem determinística de `tools/list` mais uma dica de atualização permite que clientes façam cache da descoberta com segurança e melhora a estabilidade do prompt-cache. `cacheScope: public` permite caching compartilhado; `private` confina a reutilização ao contexto chamador.

### O formato de fio (wire format) e transporte

O MCP usa JSON-RPC 2.0 sobre stdio ou Streamable HTTP.

- Uma requisição tem `jsonrpc`, `id`, `method` e `params`.
- Uma resposta tem o `id` correspondente e `result` ou `error`.
- Uma notificação não tem `id` e não espera resposta.

O Streamable HTTP moderno expõe um endpoint que aceita POST. Cada mensagem JSON-RPC recebe seu próprio POST. Um POST de requisição recebe um objeto JSON ou um stream Server-Sent Events com escopo de requisição que termina com a resposta final. Um POST de notificação aceito recebe HTTP 202 sem corpo de resposta; esta revisão central não define notificações cliente-para-servidor sobre Streamable HTTP.

Não há stream GET autônomo de MCP, endpoint DELETE de sessão, `Mcp-Session-Id` ou replay `Last-Event-ID` em 2026-07-28. Notificações de mudança de longa duração usam um POST `subscriptions/listen` cuja resposta permanece aberta como um stream SSE.

### Entrada do cliente sem requisições iniciadas pelo servidor

Revisões mais antigas permitiam que um servidor enviasse requisições como `sampling/createMessage`, `roots/list` ou `elicitation/create` por um stream. O protocolo atual usa Multi Round-Trip Requests (MRTR) no lugar. Uma chamada de ferramenta elegível, leitura de recurso ou obtenção de prompt retorna `resultType: input_required` com pelo menos um de `inputRequests` ou `requestState`. O cliente coleta qualquer entrada solicitada, tenta novamente o método original com um novo ID JSON-RPC e os `inputResponses` correspondentes, e ecoa o `requestState` exato quando um foi fornecido. Se nenhum `inputRequests` estava presente, a retentativa omite `inputResponses`.

Roots, Sampling e Logging permanecem funcionais, mas estão depreciados, portanto novas implementações não devem adotá-los. Requisições existentes de Roots ou Sampling viajam dentro de `inputRequests` de MRTR, nunca como requisições JSON-RPC independentes de servidor para cliente. Prefira parâmetros explícitos de arquivo ou diretório, URIs de recurso, configuração de servidor e integração direta com provedor de modelo. Use stderr para diagnósticos em stdio e OpenTelemetry para telemetria em produção.

```figure
mcp-nxm-collapse
```

## Construa na prática

### Passo 1: registrar uma superfície de servidor

O registro permanece simples mesmo que o contrato de requisição tenha mudado:

```python
server = MCPServer("demo-server")

@server.tool(
    "add",
    "Add two integers.",
    {
        "type": "object",
        "properties": {
            "a": {"type": "integer"},
            "b": {"type": "integer"}
        },
        "required": ["a", "b"]
    }
)
def add(a: int, b: int) -> dict:
    return {"sum": a + b}
```

A implementação entregue em `code/main.py` também registra um recurso e um prompt. Ela usa deliberadamente a biblioteca padrão para que você possa ver cada envelope em vez de delegar o protocolo a um SDK.

### Passo 2: anexar metadados a toda requisição

```python
def request(method, params=None):
    body_params = dict(params or {})
    body_params["_meta"] = {
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientCapabilities": {},
        "io.modelcontextprotocol/clientInfo": {
            "name": "demo-client",
            "version": "1.0.0"
        }
    }
    return {
        "jsonrpc": "2.0",
        "id": 1,
        "method": method,
        "params": body_params
    }
```

Não faça cache desses metadados apenas em um objeto de conexão. O servidor os valida em cada requisição.

### Passo 3: opcionalmente descobrir antes de listar

Chame `server/discover`, escolha uma versão suportada e então chame `tools/list`. Um `tools/list` direto também é válido se você já conhece a versão e consegue tratar `-32022`.

A demo retorna listas de ferramentas em ordem alfabética por nome e anexa `ttlMs`, `cacheScope`, `resultType` e identidade do servidor. Uma chamada de ferramenta retorna um resultado completo e não cacheável porque sua saída pode depender do estado atual.

### Passo 4: mapear a mesma requisição para HTTP

Um POST remoto de `tools/call` inclui cabeçalhos que espelham o corpo JSON-RPC:

```http
POST /mcp HTTP/1.1
Content-Type: application/json
Accept: application/json, text/event-stream
MCP-Protocol-Version: 2026-07-28
Mcp-Method: tools/call
Mcp-Name: add
```

O cabeçalho `MCP-Protocol-Version` deve corresponder à versão em `_meta`. `Mcp-Method` é obrigatório em toda requisição JSON-RPC e deve corresponder a `method`. `Mcp-Name` é obrigatório apenas para `tools/call`, `resources/read` e `prompts/get`, onde deve corresponder ao nome da ferramenta, URI do recurso ou nome do prompt. Um cabeçalho obrigatório ausente ou incompatível retorna HTTP 400 com código `HeaderMismatch` `-32020`.

### Passo 5: impor segurança fora do estado do protocolo

- Valide autorização e audiência em toda requisição HTTP.
- Vincule servidores locais a localhost e valide `Origin` em Streamable HTTP.
- Marque ferramentas mutantes com `destructiveHint: true` e exija aprovação do host.
- Passe o escopo de diretório e arquivo explicitamente em vez de depender do Roots depreciado.
- Trate recursos e saídas de ferramentas como dados não confiáveis.
- Mantenha stdout reservado para JSON-RPC sob stdio; escreva diagnósticos em stderr.

## Use na prática

Execute a lição a partir do seu diretório:

```bash
python3 code/main.py
npx tsx code/main.ts
cd code
python3 -m unittest discover tests -v
```

A primeira linha deve reportar a descoberta de `demo-server` no protocolo `2026-07-28`. Depois inspecione `MCPClient.request`: ele reconstrói `_meta` para cada chamada. Remova os metadados de uma requisição e observe o servidor rejeitá-la.

## Entregue

`outputs/skill-mcp-server-designer.md` transforma um domínio em um design MCP stateless. Seu critério de aceitação exige um resultado de descoberta, política de metadados por requisição, listas determinísticas conscientes de cache, handles de estado explícitos, cabeçalhos de transporte, autorização e regras de aprovação.

## Continue o Mergulho Profundo em MCP

Esta lição fornece o modelo de protocolo. A Fase 13 transforma quatro fronteiras de produção em lições separadas de construir e verificar:

1. [MCP Tool Contracts and Content](../../../13-tools-and-protocols/28-mcp-tool-contracts-and-content/docs/en.md) cobre schemas de entrada fechados, conteúdo estruturado, metadados de roteamento, paginação opaca, autorização de completion e a diferença entre erros de protocolo e erros de domínio de ferramenta.
2. [MCP Reliability, Cancellation, and Flow Control](../../../13-tools-and-protocols/29-mcp-reliability-cancellation-and-flow-control/docs/en.md) cobre cancelamento de requisição, cancelamento de tarefa durável, prazos, idempotência, contrapressão, buffering de proxy e comportamento de reconexão.
3. [MCP Registry Supply Chain, Admission, Drift, and Rollback](../../../13-tools-and-protocols/30-mcp-registry-supply-chain-and-drift/docs/en.md) cobre prova de namespace, proveniência de artefato, pins imutáveis, drift ao vivo, status do Registry, evidência de admissão e rollback.
4. [MCP Conformance Engineering](../../../13-tools-and-protocols/31-mcp-conformance-versioning-and-operations/docs/en.md) cobre transcrições de fio douradas e negativas, eras estritas de versão, diferenciais de SDK, evidência de proxy, redação, health gates e rollback de release.

Siga-as em ordem quando o servidor cruzar uma fronteira de equipe ou de confiança. Juntas, elas avançam de "o método funciona" para "o contrato permanece seguro e diagnosticável durante toda a implantação".

## Exercícios

1. Adicione uma ferramenta `subtract` e confirme que `tools/list` permanece ordenada alfabeticamente.
2. Remova a chave de versão do protocolo e verifique Invalid Params (`-32602`). Depois envie a versão bem-formada mas não suportada `2025-11-25`, verifique `-32022`, confirme que `requested` ecoa essa revisão e escolha a partir de `supported`.
3. Adicione um `draftId` emitido pelo servidor a uma operação de criação, depois exija-o como argumento para atualização. Explique por que isso é estado da aplicação em vez de uma sessão de protocolo.
4. Retorne `input_required` de uma ferramenta que precisa de confirmação do usuário. Tente novamente a chamada original com um novo ID, uma entrada `inputResponses` e o `requestState` exato em vez de inventar uma requisição JSON-RPC de servidor para cliente.
5. Esboce um cliente stdio de duas eras. Trate um resultado ou erro moderno reconhecido como moderno, e permita fallback para `initialize` apenas para um erro não reconhecido ou timeout.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| MCP | "Protocolo de ferramentas para LLMs" | Protocolo JSON-RPC para descoberta de servidor, ferramentas, recursos, prompts e extensões |
| Host | "O app de IA" | É dono do modelo e da UI e monta um ou mais clientes MCP |
| Cliente | "O conector" | Fala MCP com um servidor em nome de um host |
| MCP Stateless | "Sem sessão" | Toda requisição carrega versão e capacidades; nenhum estado de protocolo é indexado por uma conexão |
| `server/discover` | "Sonda de capacidade" | Método obrigatório de servidor anunciando versões, capacidades e identidade |
| `resultType` | "Estado do resultado" | Marca um resultado como `complete` ou `input_required` |
| State handle | "ID do fluxo" | Identificador de aplicação emitido pelo servidor passado como um argumento comum |
| Streamable HTTP | "Transporte remoto" | Um endpoint POST com respostas JSON ou SSE com escopo de requisição |
| MRTR | "Perguntar e tentar de novo" | Solicitação de entrada embutida em um resultado, seguida por uma retentativa da operação original |

## Leitura complementar

- [MCP 2026-07-28 key changes](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- [MCP server discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover)
- [MCP Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)
- [MCP Multi Round-Trip Requests](https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr)
- [MCP deprecated features](https://modelcontextprotocol.io/specification/2026-07-28/deprecated)
