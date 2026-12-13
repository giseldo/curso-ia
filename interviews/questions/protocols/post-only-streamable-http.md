---
id: post-only-streamable-http
title: Sessões sticky, streams GET e retomada no fio moderno
card: protocols
kind: concept
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, ml-breadth]
tags: [mcp, streamable-http, transport, sse, subscriptions]
minutes: 9
lessons: [phases/13-tools-and-protocols/09-mcp-transports]
manuals: []
practice: []
cheatsheet: [mcp-client-transports]
related: [protocols/stateless-request-metadata, protocols/draft-lost-across-replicas]
updated: 2026-11-03
---

Um time de plataforma implanta um servidor MCP sobre Streamable HTTP atrás de um balanceador de carga com duas réplicas. Eles configuram roteamento com afinidade chaveado em `Mcp-Session-Id`, mantêm um stream `GET /mcp` avulso para avisos de alteração e planejam retomar um stream quebrado com `Last-Event-ID`. Quais desses pertencem à revisão atual, e o que substitui o resto?

## Short answer

Nenhum dos três pertence à revisão atual. O endpoint aceita apenas POST: `GET /mcp` e `DELETE /mcp` retornam `405`, `Mcp-Session-Id` é ignorado e nunca cunhado, e `Last-Event-ID` é ignorado porque streams não são retomados. Notificações de mudança chegam em um POST `subscriptions/listen` aberto pelo cliente cuja resposta permanece aberta como SSE, e um stream caído é substituído por uma nova requisição listen e uma nova busca dos dados afetados.

## Full answer

### O barramento moderno em uma tabela

| Mensagem | Formato HTTP |
|---|---|
| qualquer requisição JSON-RPC | um novo POST com uma mensagem no corpo |
| a resposta | `application/json` com uma resposta, ou `text/event-stream` com notificações relacionadas e então a resposta final |
| uma notificação aceita | `202 Accepted` sem corpo |
| `GET` ou `DELETE` no endpoint | `405 Method Not Allowed` |

O cliente anuncia ambos os tipos de resposta com `Accept: application/json, text/event-stream`.

### Por que afinidade não é necessária

Toda requisição carrega sua versão de protocolo e capacidades do cliente em `params._meta`, então qualquer worker saudável consegue validá-la. Três cabeçalhos espelham o corpo para roteamento e política: `MCP-Protocol-Version`, `Mcp-Method` e `Mcp-Name` para `tools/call`, `resources/read` e `prompts/get`. O servidor compara cada cabeçalho com o corpo antes de executar. Um cabeçalho ausente ou divergente é HTTP `400` com JSON-RPC `-32020`.

### De onde vêm as notificações

O cliente envia `subscriptions/listen` como uma requisição normal com um filtro `notifications`, por exemplo `toolsListChanged: true` e uma lista de `resourceSubscriptions`. A primeira mensagem no stream é `notifications/subscriptions/acknowledged`. Todo evento e o resultado final carregam `io.modelcontextprotocol/subscriptionId`, igual ao id da requisição listen. Quando o stream cai, o cliente reemite a requisição com um novo id e busca novamente ferramentas, recursos ou prompts. `resources/subscribe` pertence à era legada.

### O que significa um stream quebrado no escopo da requisição

A requisição em voo está perdida. O cliente pode emitir uma nova requisição com um novo id JSON-RPC quando uma nova tentativa for segura. Ele não deve tentar retomada de stream, e o servidor não deve adicionar ids SSE para replay.

### Mais duas regras na fronteira

- Valide `Origin` com correspondência exata, e retorne `403` quando estiver presente e não permitido. Servidores locais escutam em `127.0.0.1`. Isso defende contra DNS rebinding e não é autenticação.
- Mantenha uma ponte legada HTTP+SSE, se precisar de uma, em endpoints separados, e nunca descreva seu stream GET, id de sessão ou replay como parte da revisão atual.

## Follow-ups

- **Level 2:** Como um cliente cancela uma requisição em voo sobre este transporte? Expected: fechando o stream de resposta daquela requisição; não há POST de cancelamento.
- **Level 3:** Por que um teste `startswith` na origem confiável é inseguro? Expected: ele aceita um sufixo controlado por atacante no nome do host; faça correspondência exata da origem canônica.
- **Level 3:** Um cliente dual-era recebe `405` de um servidor desconhecido. Ele faz fallback para o antigo endpoint GET? Expected: só depois de ler o corpo; um erro JSON-RPC moderno reconhecido prova que o servidor é moderno, e apenas um corpo vazio ou não reconhecido justifica a tentativa legada.
- **Level 4:** Um fluxo precisa de estado entre duas chamadas em duas réplicas. Onde ele mora? Expected: atrás de um handle opaco cunhado pelo servidor em um armazenamento compartilhado, retornado como resultado comum, vinculado ao principal, expirado e autorizado em cada uso.

## Wrong answers

- "Roteamento com afinidade é inofensivo, então mantenha como rede de segurança." Ele esconde um bug de corretude até que um rollout, reagendamento ou failover mova a próxima requisição para outra réplica.
- "Adicione ids de evento SSE para que clientes possam retomar." Streams modernos não são retomáveis. Uma requisição perdida é tentada de novo com um novo id quando a operação permite.
- "Validação de origem autentica o chamador." Ela bloqueia apenas DNS rebinding. Um serviço de rede ainda autentica e autoriza toda requisição.

## Taught in

A [lição de transportes](../../../phases/13-tools-and-protocols/09-mcp-transports/) define o endpoint apenas POST, os cabeçalhos espelhados e o stream `subscriptions/listen`.
