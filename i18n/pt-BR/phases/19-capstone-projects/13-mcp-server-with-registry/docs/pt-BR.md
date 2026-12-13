# Capstone 13: Servidor MCP stateless com registry e governança

> MCP em produção não é um único processo de servidor. É uma cadeia de contratos: metadados publicáveis, descoberta ao vivo, um envelope de requisição stateless, autorização, política, auditoria e evidência de deploy.

**Tipo:** Capstone
**Linguagens:** Modelos de referência em Python e TypeScript; qualquer linguagem de produção
**Pré-requisitos:** Fase 11, Fase 13, Fase 14, Fase 17 e Fase 18
**Aprofundamentos obrigatórios de MCP:** [Lição 28: Contratos de ferramentas](../../../13-tools-and-protocols/28-mcp-tool-contracts-and-content/docs/en.md), [Lição 29: Confiabilidade](../../../13-tools-and-protocols/29-mcp-reliability-cancellation-and-flow-control/docs/en.md), [Lição 30: Cadeia de suprimentos do registry](../../../13-tools-and-protocols/30-mcp-registry-supply-chain-and-drift/docs/en.md) e [Lição 31: Operações de conformidade](../../../13-tools-and-protocols/31-mcp-conformance-versioning-and-operations/docs/en.md)
**Protocolo alvo:** MCP `2026-07-28`
**Tempo:** ~25 horas

## Objetivos de aprendizagem

- Implementar o envelope stateless de requisição e resultado do MCP.
- Manter os metadados do Registry separados da descoberta ao vivo do protocolo.
- Construir uma descoberta de ferramentas determinística e ciente de cache.
- Impor política de issuer, audience, escopo e aprovação em toda chamada de ferramenta.
- Fazer deploy de Streamable HTTP sem afinidade de sessão.
- Provar o comportamento nas fronteiras de wire, autorização, política, registry e auditoria.

## Caminho obrigatório de pré-requisitos de MCP

Conclua as quatro lições vinculadas da Fase 13, em ordem, antes de tratar este capstone como pronto para produção:

1. A [Lição 28](../../../13-tools-and-protocols/28-mcp-tool-contracts-and-content/docs/en.md) define os contratos de ferramenta, schema, conteúdo, paginação, completion, roteamento e erro que este servidor deve expor.
2. A [Lição 29](../../../13-tools-and-protocols/29-mcp-reliability-cancellation-and-flow-control/docs/en.md) define corridas de cancelamento, deadlines, idempotência, backpressure, retry e comportamento de reconexão.
3. A [Lição 30](../../../13-tools-and-protocols/30-mcp-registry-supply-chain-and-drift/docs/en.md) define namespace, proveniência, admission pin, status do Registry, drift, ledger e evidência de rollback.
4. A [Lição 31](../../../13-tools-and-protocols/31-mcp-conformance-versioning-and-operations/docs/en.md) define transcrições golden e negativas, eras de versão estritas, verificações diferenciais de SDK, prova de proxy, redação, health e gate de release.

O capstone integra esses artefatos. Ele não os substitui por um único teste de SDK no caminho feliz.

## O problema

Uma plataforma interna precisa de ferramentas de dados somente leitura e de um pequeno conjunto de ferramentas que alteram estado. Os desenvolvedores precisam ser capazes de descobrir o servidor, entender como se conectar, inspecionar suas capacidades ao vivo e chamar apenas as operações que estão autorizados a usar.

A parte difícil não é registrar uma função. A parte difícil é manter seis verdades diferentes alinhadas:

1. `server.json` diz onde o servidor pode ser instalado ou acessado.
2. `server/discover` diz o que o processo ao vivo suporta agora.
3. Cada requisição diz qual revisão de protocolo e quais capacidades de cliente ela usa.
4. A autorização vincula um chamador ao issuer, recurso e escopos corretos.
5. A política decide se esta ação específica pode ser executada.
6. A evidência de auditoria registra o que cruzou a fronteira sem vazar segredos ou payloads sensíveis.

Se qualquer uma delas sofrer drift, a plataforma pode listar um servidor inalcançável, rotear um cliente incompatível, aceitar um token emitido para outro recurso ou expor uma ação destrutiva sem a revisão esperada.

## As duas camadas de descoberta

O Registry e o servidor MCP ao vivo respondem a perguntas diferentes.

| Camada | Contrato | Pergunta que responde |
|---|---|---|
| Publicação | `server.json` e API do Registry | O que é este servidor, onde está seu pacote ou endpoint remoto e como ele é configurado? |
| Runtime | `server/discover` | Quais versões de protocolo, capacidades, extensões e identidade de servidor este processo suporta? |

O Registry oficial usa um schema `server.json` versionado. Uma entrada remota pode nomear uma URL Streamable HTTP:

```json
{
  "$schema": "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
  "name": "com.example/internal-readonly",
  "title": "Internal Read-Only Tools",
  "description": "Read-only incident and data lookup tools.",
  "version": "1.0.0",
  "remotes": [
    {
      "type": "streamable-http",
      "url": "https://mcp.internal.example.com/readonly"
    }
  ]
}
```

A versão do schema do Registry e a revisão do protocolo MCP são independentes. Não reescreva uma data para coincidir com a outra. Valide cada documento contra o seu próprio contrato.

A validade do schema não prova a propriedade do namespace. Um publisher verificado para `example.com` usa o namespace de DNS reverso `com.example/*` ou um de seus namespaces filhos. O fluxo de autenticação do Registry prova essa propriedade. Manter os rótulos do domínio na ordem usual nomeia um namespace diferente.

A função `validate_registry_document` do modelo stdlib é, de propósito, um validador parcial de perfil remoto. Ela verifica os campos obrigatórios oficiais `name`, `description` e `version`; o `title` opcional; as restrições publicadas de nome e tamanho; o formato de versão concreta; e o formato de URL HTTP(S) de cada remote `streamable-http` ou `sse`. Ela exige ainda uma lista `remotes` não vazia, porque este capstone sempre faz probe ao vivo de um remote. `validate_publisher_namespace` verifica separadamente o nome contra o domínio verificado do publisher, enquanto `validate_runtime_alignment` compara o nome e a versão da publicação com o `serverInfo` ao vivo. O schema oficial também suporta registros somente de pacote e mais campos de remote. Antes da publicação, valide o documento inteiro com o JSON Schema oficial fixado ou com o `mcp-publisher`; não apresente este subconjunto sem dependências como validação completa de schema.

O servidor deve implementar `server/discover`; um cliente pode chamá-lo antes de outros métodos. O cliente deste capstone faz isso depois de resolver o endpoint, e recebe a revisão atual do protocolo e as capacidades ao vivo:

```json
{
  "resultType": "complete",
  "supportedVersions": ["2026-07-28"],
  "capabilities": {
    "tools": {
      "listChanged": false
    }
  },
  "_meta": {
    "io.modelcontextprotocol/serverInfo": {
      "name": "com.example/internal-readonly",
      "version": "1.0.0"
    }
  },
  "ttlMs": 3600000,
  "cacheScope": "public"
}
```

Um catálogo privado pode indexar dados extras de propriedade, revisão ou ciclo de vida, mas não deve inventar esses dados como campos de wire do MCP nem campos raiz do `server.json`. Armazene a política organizacional ao lado do registro publicado. Quando metadados customizados públicos forem necessários, use a extensão `_meta.io.modelcontextprotocol.registry/publisher-provided` do Registry e respeite seu limite de 4 KB.

## Núcleo MCP stateless

A revisão MCP `2026-07-28` remove as sessões de protocolo e o handshake `initialize` / `notifications/initialized`. Ela também remove o `Mcp-Session-Id`.

Cada requisição carrega o contexto do protocolo em `params._meta`:

```json
{
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientCapabilities": {},
  "io.modelcontextprotocol/clientInfo": {
    "name": "internal-platform-client",
    "version": "1.0.0"
  }
}
```

A versão e as capacidades são fatos da requisição, não da conexão. Um load balancer pode enviar requisições consecutivas a réplicas saudáveis diferentes, porque qualquer réplica consegue validar a requisição a partir da própria mensagem.

Resultados comuns incluem `resultType: "complete"`. Os servidores devem colocar sua identidade em `_meta.io.modelcontextprotocol/serverInfo` em cada resultado. Uma versão de protocolo ausente ou que não seja string é params inválidos `-32602`. O erro `-32022` é apenas para uma string fornecida mas não suportada, com exatamente `{"supported": ["2026-07-28"], "requested": "..."}` como seus dados.

### Descoberta com cache

`tools/list` deve ser determinístico para o mesmo conjunto efetivo de ferramentas. O resultado inclui:

- `ttlMs`, uma dica de frescor para o cliente;
- `cacheScope`, `public` ou `private`;
- uma ordem estável de ferramentas, para que listas idênticas possam reutilizar prompt caches;
- `resultType: "complete"` e metadados de identidade do servidor.

A autorização por usuário normalmente deve produzir `cacheScope: "private"`. Não coloque a visibilidade de ferramentas específica do usuário atrás de um cache público compartilhado.

## Streamable HTTP

Um servidor de rede expõe um único endpoint MCP que aceita POST. Cada requisição ou notificação JSON-RPC recebe seu próprio POST.

Para uma requisição, o servidor devolve um único objeto JSON ou um stream SSE restrito àquela requisição. Uma requisição `subscriptions/listen` de longa duração carrega as notificações de mudança que o cliente optou por receber. Não há stream GET independente, DELETE de sessão, header de sessão nem replay por `Last-Event-ID` no transporte atual.

Cada requisição inclui:

- `MCP-Protocol-Version`, correspondendo aos metadados do corpo;
- `Mcp-Method`, correspondendo ao método JSON-RPC;
- `Mcp-Name` para `tools/call`, `resources/read` e `prompts/get`;
- `Accept: application/json, text/event-stream`.

Rejeite headers espelhados divergentes com o erro `-32020` especificado. Valide o `Origin`, vincule servidores de desenvolvimento local ao loopback, autentique clientes remotos e trate uma resposta SSE restrita à requisição que foi fechada como cancelamento.

```mermaid
flowchart LR
  R[Registry API] --> J[server.json]
  J --> C[MCP client]
  C --> D[server/discover]
  C --> L[tools/list]
  C --> G[Authorization and policy gateway]
  G --> RO[Read-only MCP replicas]
  G --> RW[State-changing MCP replicas]
  RO --> A[Audit sink]
  RW --> H[Approval record]
  RW --> A
```

```figure
cf-mcp-gate
```

## Autorização e política

Metadados de transporte não são autorização. Valide a autorização em toda chamada.

Para servidores remotos:

1. Descubra os metadados do recurso protegido.
2. Selecione o servidor de autorização para esse recurso.
3. Prefira Client ID Metadata Documents para o registro de clientes. Trate o Dynamic Client Registration como suporte de compatibilidade.
4. Envie o resource indicator durante a autorização.
5. Valide um valor `iss` retornado contra o servidor de autorização registrado para o fluxo.
6. Indexe as credenciais de cliente por issuer. Nunca reutilize dados de registro entre issuers.
7. Valide issuer, audience ou resource, expiração e escopos do token no servidor MCP.
8. Aplique uma segunda decisão de política à ferramenta concreta e aos argumentos.

Anotações de ferramenta como `readOnlyHint` e `destructiveHint` ajudam os clientes a apresentar o risco. Elas não são controles de autorização confiáveis.

### Aprovação é um registro, não um escopo mágico

Uma chamada que altera estado precisa de um registro de aprovação vinculado ao ator, à ferramenta, aos argumentos normalizados ou a um digest deles, ao ambiente de destino, à expiração e a uma política de uso único ou repetido. Uma mensagem de chat sozinha não é prova de aprovação.

O modelo Python faz o hash de um JSON canônico com chaves ordenadas e depois vincula esse digest ao subject do token, ao nome da ferramenta, à URL do servidor e à expiração. Reutilizar o registro depois de alterar um único argumento falha antes de o handler ser executado. A aprovação é uma evidência separada, não um escopo adicionado ao token de acesso.

Mantenha as ferramentas de alto risco em uma superfície revisável separadamente quando isso reduzir materialmente o raio de impacto. A separação só é útil se credenciais, política, identidade de deploy e controles de auditoria também forem separados.

## Construa na prática

### 1. Modele os metadados de publicação

Crie e valide por schema o `server.json`. Inclua um nome estável dentro do namespace autenticado para o publisher, além de versão, descrição, metadados oficiais de `repository` ou `packages` quando aplicável e um transporte remoto ou stdio. Mantenha segredos como entradas declaradas de variáveis de ambiente, nunca como valores literais.

### 2. Implemente a descoberta ao vivo

Implemente `server/discover` antes de qualquer RPC de funcionalidade. Anuncie as versões de protocolo suportadas, capacidades, extensões e a identidade do servidor. Adicione um caso de rejeição de versão usando `-32022`.

### 3. Implemente o envelope stateless

Exija a versão do protocolo e as capacidades do cliente em toda requisição. Devolva `resultType` e a identidade do servidor em todo resultado. Remova estado de inicialização, caches de capacidades com escopo de conexão e identificadores de sessão.

### 4. Construa a superfície de ferramentas

Comece com duas ferramentas somente leitura e uma que altera estado. Dê a cada uma um JSON Schema limitado, uma descrição precisa, um formato de resultado determinístico e anotações honestas. Adicione schemas de saída quando os clientes dependerem de resultados estruturados.

### 5. Adicione listagem ciente de cache

Devolva as ferramentas em ordem estável, com `ttlMs` e `cacheScope`. Exercite separadamente a expiração do cache e o comportamento da notificação de mudança de lista.

### 6. Adicione autorização e política

Valide issuer, audience, expiração e escopo. Execute uma decisão de política para cada chamada de ferramenta. Vincule as aprovações a ações de alto risco exatas. Negue aprovações ausentes ou vencidas antes de executar um handler.

### 7. Separe a validação de registry e de runtime

Valide o registro estático `server.json` e depois faça probe do endpoint remoto com `server/discover`. Reporte o drift quando o remote publicado, a identidade, a versão ou as capacidades exigidas divergirem do processo ao vivo.

### 8. Adicione evidência de auditoria

Registre ator, issuer, recurso, ferramenta, decisão de política, identificador da requisição, contexto de trace, latência e resultado. Redija ou faça digest de argumentos e resultados sensíveis antes de persistir. Mantenha o sink de auditoria fora do contexto visível ao modelo.

### 9. Exercite o escalonamento horizontal

Coloque duas réplicas stateless atrás de um load balancer. Envie pelo menos 100 requisições concorrentes. Demonstre que a correção não depende de afinidade. Se uma ferramenta precisar de estado entre chamadas, emita um handle opaco explícito e armazene-o em um sistema durável compartilhado.

### 10. Cruze o wire de verdade

Execute verificações de conformidade contra o binário real do servidor. Capture os headers e os corpos JSON das requisições, não apenas objetos do SDK. Exercite versão errada, headers divergentes, escopo ausente, audience errada, argumentos malformados, falha de handler, cancelamento e expiração de cache.

## Pacote de evidências obrigatório

Uma entrega está incompleta até conter todas as cinco classes de evidência:

| Evidência | Prova mínima | Lição de origem |
|---|---|---|
| Wire | Headers brutos e corpos JSON-RPC redigidos para casos golden e negativos, incluindo falha de tipo de metadados, divergência de header, versão não suportada, `resultType` ausente ou desconhecido, notificação sem resposta e correspondência de ID de resposta | [Lição 31](../../../13-tools-and-protocols/31-mcp-conformance-versioning-and-operations/docs/en.md) |
| Proxy | O mesmo caso estável executado diretamente e pelo intermediário implantado, com status e digests de corpo de ingress, origem e egress; prove que erros de protocolo não são colapsados em respostas 500 genéricas e que o streaming não é bufferizado | [Lições 29](../../../13-tools-and-protocols/29-mcp-reliability-cancellation-and-flow-control/docs/en.md) e [31](../../../13-tools-and-protocols/31-mcp-conformance-versioning-and-operations/docs/en.md) |
| Admissão | Namespace de publisher verificado, digest imutável do registro do Registry, proveniência do artefato ou remote, observação ao vivo da identidade e das capacidades via `server/discover`, pin do descritor, status atual do Registry e evento no ledger de admissão | [Lição 30](../../../13-tools-and-protocols/30-mcp-registry-supply-chain-and-drift/docs/en.md) |
| Retry | Uma corrida entre cancelamento e conclusão, timeout explícito, retry seguro de leitura, chave de idempotência de mutação, refetch na reconexão e prova de que o cancelamento de requisição não pode virar silenciosamente cancelamento de tarefa durável | [Lição 29](../../../13-tools-and-protocols/29-mcp-reliability-cancellation-and-flow-control/docs/en.md) |
| Rollback | Versão anterior exata, digests de admissão e de artefato, pin do descritor, status ativo no Registry, janela atual de health, resultado da restauração de rota e evidência de decisão redigida | [Lições 30](../../../13-tools-and-protocols/30-mcp-registry-supply-chain-and-drift/docs/en.md) e [31](../../../13-tools-and-protocols/31-mcp-conformance-versioning-and-operations/docs/en.md) |

Armazene um digest do pacote redigido junto com o release. Se qualquer classe estiver faltando, segure o release. Não deduza o comportamento do proxy a partir de um dispatcher em processo, a admissão a partir da presença no Registry, a segurança de retry a partir de um novo id JSON-RPC, nem a prontidão de rollback a partir de "o deployment anterior".

## Modelos de referência locais

O modelo Python demonstra metadados de registry, validação de namespace de publisher em DNS reverso, verificações de identidade da publicação ao runtime, descoberta ao vivo, listagem determinística de ferramentas, metadados por requisição, verificações de issuer confiável, audience, expiração e escopo, aprovações vinculadas à ação, um validador parcial documentado do Registry, política e auditoria, sem abrir um socket de rede:

```bash
cd phases/19-capstone-projects/13-mcp-server-with-registry
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

O projeto TypeScript expõe o formato JSON-RPC stateless sobre stdio sem um SDK MCP. Seu caminho `tools/call` impõe os mesmos schemas de entrada limitados anunciados por `tools/list`; argumentos inválidos para uma ferramenta conhecida devolvem um resultado completo com `isError: true` sem invocar o executor:

```bash
cd phases/19-capstone-projects/13-mcp-server-with-registry/code/ts
npm install
npm run typecheck
npm test
npm run demo
```

Esses modelos provam a lógica de contrato local. Não provam headers HTTP, troca OAuth, publicação no Registry, integração com OPA, balanceamento de carga nem recebimento pelo collector.

## Exemplo de wire

```http
POST /mcp HTTP/1.1
Host: mcp.internal.example.com
Content-Type: application/json
Accept: application/json, text/event-stream
MCP-Protocol-Version: 2026-07-28
Mcp-Method: tools/call
Mcp-Name: postgres.readonly
Authorization: Bearer REDACTED

{
  "jsonrpc": "2.0",
  "id": 42,
  "method": "tools/call",
  "params": {
    "name": "postgres.readonly",
    "arguments": {"sql": "SELECT 1"},
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {},
      "io.modelcontextprotocol/clientInfo": {
        "name": "internal-platform-client",
        "version": "1.0.0"
      }
    }
  }
}
```

## Entregue

Entregue um repositório contendo:

- um `server.json` válido segundo o schema;
- superfícies de servidor somente leitura e que alteram estado;
- `server/discover`, `tools/list` determinístico e `tools/call` controlado por política;
- um deploy Streamable HTTP com duas réplicas intercambiáveis;
- integração de autorização e aprovação;
- um publisher de Registry ou um adaptador de API de Registry privado;
- definições de política e registros de aprovação vinculados à ação;
- saída de auditoria redigida e propagação de trace;
- evidência de falhas de wire e de proxy;
- evidência de admissão, retry, health e rollback com um digest do pacote redigido.

| Peso | Critério | Evidência |
|---:|---|---|
| 25 | Correção do protocolo | Metadados de requisição stateless, descoberta, resultados, headers e casos negativos |
| 20 | Autorização | Casos de issuer, audience, expiração, escopo e aprovação vinculada à ação |
| 15 | Integridade do registry | `server.json` válido, registro de publicação, probe de descoberta ao vivo e relatório de drift |
| 15 | Política e segurança | Casos de permitir, negar, malformado, aprovação vencida e dados sensíveis |
| 15 | Escala e confiabilidade | Duas réplicas, sem dependência de afinidade, cancelamento, timeout e recuperação |
| 10 | Auditabilidade | Auditoria redigida no lado do receptor e evidência de trace |

## Exercícios

1. Altere a URL remota publicada deixando o servidor ao vivo inalterado. Faça a validação do registry reportar o drift exato.
2. Envie `tools/list` duas vezes com entradas idênticas e prove que a ordem das ferramentas é estável byte a byte. Depois deixe o `ttlMs` expirar e atualize.
3. Envie um corpo válido com um header `MCP-Protocol-Version` diferente. Retorne `-32020` e não invoque a política nem a ferramenta.
4. Emita um token para o servidor somente leitura e apresente-o ao servidor que altera estado. Prove que a validação de audience falha antes de o handler ser executado.
5. Vincule uma aprovação a um digest de argumentos normalizados. Altere um campo e prove que a aprovação não pode ser reutilizada.
6. Roteie chamadas consecutivas para réplicas alternadas. Substitua a memória oculta do processo por um handle compartilhado explícito onde quer que o fluxo precise de persistência.
7. Quebre uma conexão SSE restrita à requisição e tente de novo com um novo ID de requisição JSON-RPC. Verifique que nenhum caminho de recuperação por `Last-Event-ID` é usado.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|---|---|---|
| MCP stateless | "Nenhum estado em lugar nenhum" | Sem sessão de protocolo; o estado entre chamadas é explícito e gerenciado pelo servidor |
| `server.json` | "O manifesto de ferramentas" | Metadados do Registry para nomeação, empacotamento, configuração e transportes |
| `server/discover` | "O handshake" | Um RPC normal e obrigatório para versões e capacidades ao vivo, não um inicializador de sessão |
| Escopo de cache | "Posso fazer cache?" | Se um resultado cacheável é seguro para reutilização compartilhada ou privada |
| Decisão de política | "O token permite" | Uma decisão separada sobre ator, ferramenta, alvo, argumentos e contexto |
| Registro de aprovação | "Um humano clicou em sim" | Evidência vinculada a um ator e a uma ação consequente sob uma política de expiração |
| Handle explícito | "Um ID de sessão" | Dado comum de aplicação para estado nomeado gerenciado pelo servidor, não estado de conexão do protocolo |

## Leitura complementar

- [MCP 2026-07-28 key changes](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)
- [Server discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover)
- [MCP authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
- [Official Registry server.json requirements](https://github.com/modelcontextprotocol/registry/blob/main/docs/reference/server-json/official-registry-requirements.md)
- [Official Registry OpenAPI contract](https://registry.modelcontextprotocol.io/openapi.yaml)
