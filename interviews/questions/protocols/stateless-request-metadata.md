---
id: stateless-request-metadata
title: Por que toda requisição MCP repete seus metadados
card: protocols
kind: concept
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [ml-breadth, system-design]
tags: [mcp, stateless, json-rpc, discovery, protocol-version]
minutes: 8
lessons: [phases/13-tools-and-protocols/06-mcp-fundamentals, phases/13-tools-and-protocols/07-building-an-mcp-server]
manuals: []
practice: []
cheatsheet: [mcp, mcp-server-build]
related: [protocols/two-error-layers, protocols/post-only-streamable-http]
updated: 2026-11-03
---

Um colega porta um servidor MCP da revisão de 2025. O porte mantém o handshake `initialize` e armazena as capacidades declaradas do cliente no objeto de conexão para requisições posteriores. Todos os testes antigos passam. O que quebra na revisão atual e onde os metadados precisam morar em vez disso?

## Short answer

A revisão atual não tem handshake nem sessão de protocolo. Um servidor que lembra capacidades de uma mensagem anterior pode aplicar as permissões erradas ou o formato de rede errado à requisição seguinte, que pode vir de outro cliente no mesmo processo ou cair em outro worker. Toda requisição carrega `io.modelcontextprotocol/protocolVersion` e `io.modelcontextprotocol/clientCapabilities` em `params._meta`, e o servidor os valida em cada requisição e os esquece depois de responder.

## Full answer

### A requisição é a unidade de interpretação

```json
{
  "jsonrpc": "2.0",
  "id": 7,
  "method": "tools/list",
  "params": {
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {},
      "io.modelcontextprotocol/clientInfo": {"name": "course-client", "version": "1.0.0"}
    }
  }
}
```

A versão e as capacidades são obrigatórias. `clientInfo` é recomendado, autodeclarado e nunca uma credencial. O servidor não pode inferir nada disso a partir de uma requisição anterior, um processo stdio, uma conexão HTTP ou um cabeçalho de transporte isolado.

### O que o servidor retorna

Todo resultado bem-sucedido inclui `resultType: "complete"` e deve carregar `io.modelcontextprotocol/serverInfo` em seu `_meta`. Os resultados de lista, `resources/read` e `server/discover` também carregam `ttlMs` e `cacheScope`, com ordenação determinística para que resultados iguais gerem chaves de cache estáveis.

### Descoberta é um método, não um gate

Todo servidor precisa implementar `server/discover`. Ele retorna `supportedVersions`, capacidades, instruções opcionais e identidade do servidor. Um cliente pode chamá-lo primeiro, mas também pode enviar `tools/list` de imediato, porque essa requisição já carrega seus metadados.

### Os códigos de erro que substituem negociação

| Caso | Código |
|---|---|
| metadados ausentes ou malformados | `-32602` |
| cabeçalho diverge do corpo em uma fronteira HTTP | `-32020` |
| versão casada porém não suportada | `-32022`, com `requested` e `supported` |

O cliente escolhe uma versão suportada por ambos em `supported` e tenta novamente com um novo id de requisição.

### Mantenha as eras separadas

Revisões até `2025-11-25` usam `initialize`, `notifications/initialized` e capacidades com escopo de conexão. Um servidor dual-era pode manter esse caminho como um adaptador legado isolado que ele seleciona apenas quando recebe `initialize`. Ele nunca roteia uma requisição atual pelo caminho do handshake e nunca carimba `resultType` em resultados legados.

### Estado de aplicação ainda é permitido

Um fluxo de trabalho ou um rascunho pode morar atrás de um handle opaco em um armazenamento compartilhado. O cliente envia o handle como argumento comum, e toda réplica autentica e autoriza seu uso. Contexto de protocolo não pode vazar para esse armazenamento como substituto da sessão removida.

## Follow-ups

- **Level 2:** `clientInfo` é obrigatório, e você pode autorizar com base nele? Expected: é recomendado, não obrigatório; é dado de exibição e depuração e nunca uma credencial.
- **Level 2:** Um cliente envia `tools/list` sem chamar `server/discover`. O servidor rejeita? Expected: não; a requisição carrega sua versão e capacidades, então a descoberta não é um gate.
- **Level 3:** O que fechar stdin ou encerrar uma resposta HTTP termina? Expected: apenas atividade de transporte; não há sessão de protocolo para encerrar, e a próxima requisição ainda precisa se autodescrever.
- **Level 4:** Onde um fluxo de múltiplos passos guarda seu estado agora? Expected: atrás de um handle opaco cunhado pelo servidor em um armazenamento durável compartilhado, retornado como resultado normal, vinculado ao principal autenticado, expirado e autorizado em todo uso.

## Wrong answers

- "Stateless significa que o servidor não pode guardar nenhum estado." Estado durável de aplicação atrás de um handle explícito é permitido. Apenas contexto oculto de protocolo foi removido.
- "Envie `initialize` primeiro para ficar seguro com todo servidor." Um servidor atual não deve receber `initialize` por padrão. Legado é um fallback documentado para um par fixado.
- "A conexão identifica o cliente, então uma checagem de capacidade por conexão basta." Dois clientes podem compartilhar um processo ou worker HTTP em sequência, e uma requisição remota pode cair em qualquer réplica.

## Taught in

A [lição de fundamentos](../../../phases/13-tools-and-protocols/06-mcp-fundamentals/) rastreia uma requisição da validação até um resultado completo, e a [lição de servidor](../../../phases/13-tools-and-protocols/07-building-an-mcp-server/) constrói o loop de despacho.
