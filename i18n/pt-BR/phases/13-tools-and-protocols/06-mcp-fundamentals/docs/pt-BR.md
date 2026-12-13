# Fundamentos do MCP: Requisições Stateless e JSON-RPC

> O MCP moderno não tem handshake e não tem sessão de protocolo. Cada requisição precisa carregar metadados suficientes para ser entendida, autorizada, roteada e tentada novamente por conta própria.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13, Lições 01 a 05
**Tempo:** ~55 minutos

## Objetivos de aprendizagem

- Distinguir as primitivas de servidor do MCP de seus recursos do lado do cliente.
- Construir requisições e respostas JSON-RPC 2.0 válidas para o MCP `2026-07-28`.
- Anexar versão do protocolo, capacidades do cliente e identidade do cliente a cada requisição.
- Usar `server/discover` e tratar `UnsupportedProtocolVersionError` sem um handshake.
- Rastrear uma requisição independente da validação até um resultado completo.

## O problema

Um servidor MCP pode receber duas requisições consecutivas de clientes diferentes, com capacidades diferentes, no mesmo processo ou worker HTTP. Se o servidor lembrar o que a requisição anterior declarou, ele pode aplicar as permissões erradas ou retornar o formato de transmissão errado.

O MCP `2026-07-28` remove essa ambiguidade. O núcleo do protocolo é stateless. Um servidor precisa decidir como tratar a requisição atual a partir da requisição atual, não do histórico da conexão.

Isso muda o modelo mental. A sequência antiga era conexão primeiro, handshake segundo, operações terceiro. A sequência moderna é mais simples:

1. O cliente envia uma requisição autodescritiva.
2. O servidor valida a versão e as capacidades dessa requisição.
3. O servidor trata o método.
4. O servidor retorna um resultado tipado ou um erro JSON-RPC.

A próxima requisição repete o mesmo processo do zero.

## O conceito

### Primitivas de servidor

Servidores MCP expõem três primitivas primárias:

1. **Ferramentas (Tools)** são ações controladas pelo modelo, descobertas com `tools/list` e invocadas com `tools/call`.
2. **Recursos (Resources)** são dados endereçados por URI, descobertos com `resources/list` e recuperados com `resources/read`.
3. **Prompts** são templates reutilizáveis, descobertos com `prompts/list` e renderizados com `prompts/get`.

Roots, sampling e logging permanecem no schema `2026-07-28` por compatibilidade, mas estão depreciados. Novas implementações devem usar entradas explícitas de ferramenta ou recurso para roots, APIs diretas de provedor de modelo para sampling e stderr ou OpenTelemetry para logging. Elicitation continua disponível via Requisições de Múltiplas Viagens (Multi Round-Trip Requests), onde um servidor retorna uma requisição de entrada e o cliente tenta novamente a operação original. Um servidor moderno nunca inicia uma requisição JSON-RPC independente.

### Envelopes JSON-RPC

O MCP usa JSON-RPC 2.0:

- Requisição: `{jsonrpc, id, method, params}`
- Resposta: `{jsonrpc, id, result}` ou `{jsonrpc, id, error}`
- Notificação: `{jsonrpc, method, params}` sem `id`

O `id` da requisição correlaciona uma resposta. Ele não cria uma sessão de protocolo.

### Metadados obrigatórios da requisição

Toda requisição moderna carrega um objeto `_meta` dentro de `params`:

```json
{
  "jsonrpc": "2.0",
  "id": 7,
  "method": "tools/list",
  "params": {
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {},
      "io.modelcontextprotocol/clientInfo": {
        "name": "course-client",
        "version": "1.0.0"
      }
    }
  }
}
```

A versão do protocolo e as capacidades do cliente são obrigatórias. A identidade do cliente é recomendada. São dados autodeclarados de exibição e depuração, não uma credencial de segurança.

O servidor não deve inferir nenhum desses valores a partir de uma requisição anterior, de um processo stdio, de uma conexão HTTP ou de um cabeçalho de transporte isoladamente.

### Resultados completos e identidade do servidor

Todo resultado moderno bem-sucedido inclui `resultType`. Um resultado final normal usa `"complete"`. Servidores também devem se identificar nos metadados do resultado:

```json
{
  "jsonrpc": "2.0",
  "id": 7,
  "result": {
    "resultType": "complete",
    "tools": [],
    "ttlMs": 30000,
    "cacheScope": "public",
    "_meta": {
      "io.modelcontextprotocol/serverInfo": {
        "name": "notes-server",
        "version": "1.0.0"
      }
    }
  }
}
```

`tools/list`, `resources/list`, `prompts/list`, `resources/templates/list`, `resources/read` e `server/discover` são resultados cacheáveis. Eles incluem `ttlMs` e `cacheScope`. Um padrão seguro é `ttlMs: 0` e `cacheScope: "private"`. Itens de lista devem ter ordenação determinística para que respostas equivalentes produzam chaves de cache estáveis e contexto de modelo estável.

### Descoberta sem handshake

Todo servidor moderno precisa implementar `server/discover`. O cliente pode chamá-lo antes de outro método para recuperar:

- `supportedVersions`
- `capabilities` do servidor
- `instructions` opcionais de uso
- identidade do servidor em `_meta` do resultado
- dicas de cache

A descoberta é útil, mas não é um portão obrigatório. Um cliente pode enviar `tools/list` primeiro porque essa requisição já carrega sua versão de protocolo e capacidades.

Se a versão solicitada não for suportada, o servidor retorna o código JSON-RPC `-32022` com:

```json
{
  "requested": "2027-01-01",
  "supported": ["2026-07-28"]
}
```

O cliente seleciona uma versão moderna mutuamente suportada e tenta novamente com um novo id de requisição JSON-RPC.

### Ciclo de vida de uma requisição

Rastreie uma requisição moderna nesta ordem:

1. Faça o parse de um envelope JSON-RPC.
2. Confirme que `jsonrpc` é `"2.0"`, existe um `id`, `method` é uma string e `params` é um objeto.
3. Exija a string de versão e o objeto de capacidades em `params._meta`; metadados malformados ou ausentes geram `-32602`.
4. Em uma fronteira HTTP, compare os cabeçalhos de versão, método e nome aplicável com o corpo. Uma divergência gera `-32020`, mesmo quando um dos dois valores de versão não é suportado.
5. Após estabelecer a igualdade, rejeite uma versão correspondente mas não suportada com `-32022`.
6. Verifique as capacidades exigidas, depois roteie por `method` e valide os argumentos específicos do método.
7. Autentique e autorize a operação concreta antes que seu handler execute.
8. Retorne um resultado completo com identidade do servidor.
9. Esqueça os metadados de protocolo com escopo de requisição.

Essa ordem evita que dois componentes interpretem chamadas diferentes. Um gateway não deve autorizar `Mcp-Name: notes.read` enquanto a origem executa `params.name: notes.delete`. Ela também mantém entrada malformada, confusão de cabeçalhos, negociação de versão, falha de capacidade, autorização e falha de handler como evidências distintas.

Fechar o stdin ou uma resposta HTTP encerra a atividade de transporte. Isso não termina uma sessão de protocolo porque o MCP moderno não tem sessão de protocolo.

### Compatibilidade legada explícita

Versões até `2025-11-25` usam `initialize`, `notifications/initialized`, capacidades com escopo de conexão e, no Streamable HTTP anterior, sessões de protocolo opcionais. Esse comportamento ainda é relevante quando um cliente de dupla era conversa com um servidor antigo.

Mantenha as eras separadas. Uma requisição moderna é identificada pelos metadados obrigatórios por requisição. Uma conexão legada é selecionada apenas pelo caminho de fallback documentado. Não envie `initialize` como padrão para um servidor `2026-07-28`.

"Stateless", portanto, tem um significado específico por era. Em `2026-07-28`, é um invariante de protocolo: toda requisição comum é interpretável de forma independente e nenhuma sessão MCP existe. Em versões até `2025-11-25`, a inicialização e as capacidades negociadas pertencem a uma conexão, portanto um adaptador de compatibilidade pode reter esse estado de conexão legado. Uma implementação de dupla era não é uma única máquina de estados permissiva. É um núcleo moderno stateless ao lado de um adaptador legado isolado, com uma decisão explícita de seleção antes que qualquer um dos parsers execute.

Nenhum dos significados proíbe estado durável de aplicação. Um fluxo de trabalho, tarefa ou rascunho pode viver atrás de uma alça opaca em um armazenamento compartilhado. O cliente envia essa alça como entrada comum, e cada réplica autentica e autoriza seu uso. Contexto de protocolo não deve vazar para esse armazenamento como substituto da sessão removida.

```figure
mcp-tool-call
```

## Use na prática

`code/main.py` constrói, valida, rastreia e despacha mensagens MCP modernas sem um framework. Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

Observe três invariantes na saída:

- Toda requisição repete seus campos `_meta`.
- Todo resultado bem-sucedido tem `resultType: "complete"` e inclui identidade do servidor.
- O resultado da lista é ordenado de forma determinística e tem dicas de cache explícitas.

## Entregue

Esta lição entrega `outputs/skill-mcp-handshake-tracer.md`. O nome histórico do arquivo permanece estável, mas o artefato agora é um rastreador de requisições stateless. Ele audita cada mensagem de forma independente e rotula tráfego de handshake legado apenas quando está genuinamente presente.

## Exercícios

1. Altere a versão de protocolo de uma requisição para `2027-01-01`. Confirme que o código de erro é `-32022` e que os dados anunciam a versão suportada.
2. Remova `io.modelcontextprotocol/clientCapabilities` da segunda requisição. Confirme que o servidor não reutiliza capacidades da primeira requisição.
3. Inverta o registro de ferramentas em memória. Confirme que `tools/list` ainda retorna a mesma ordem determinística.
4. Altere `cacheScope` de `public` para `private`. Explique quais contextos de autorização podem reutilizar a resposta em cada caso.
5. Adicione um teste opcional de omissão de `clientInfo`. A requisição deve permanecer válida porque a identidade do cliente é recomendada, não obrigatória.

## Termos-chave

| Termo | Significado |
|-------|-------------|
| Protocolo stateless | Toda requisição fornece os metadados necessários para interpretá-la |
| Metadados da requisição | Versão, capacidades do cliente e identidade recomendada do cliente em `params._meta` |
| `server/discover` | Método obrigatório do servidor para versões, capacidades, instruções e identidade |
| `resultType` | Discriminador em todo resultado moderno bem-sucedido |
| Resultado cacheável | Resultado que inclui as dicas obrigatórias `ttlMs` e `cacheScope` |
| Era de protocolo | Metadados modernos por requisição ou inicialização legada com escopo de conexão |
| Tempo de vida do transporte | Tempo de vida do processo, conexão ou stream de resposta, não estado de sessão de protocolo |
| `-32022` | Erro de versão de protocolo não suportada com versões solicitada e suportadas |

## Leitura adicional

- [MCP Architecture](https://modelcontextprotocol.io/specification/2026-07-28/architecture)
- [MCP Base Protocol](https://modelcontextprotocol.io/specification/2026-07-28/basic)
- [MCP Server Discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover)
- [MCP 2026-07-28 Changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
