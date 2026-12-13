---
id: a2a-version-header-missing
title: Dois erros de um cliente que esqueceu a versão
card: protocols
kind: debug
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer, ai-developer-relations-engineer]
rounds: [debugging, coding]
tags: [a2a, versioning, json-rpc, migration, headers]
minutes: 8
lessons: []
manuals: [a2a-101#s-version-and-extension-headers, a2a-101#s-from-0-3-to-1-0]
practice: []
cheatsheet: [a2a, a2a-and-agent-messaging]
related: [protocols/a2a-card-before-the-call, protocols/a2a-rejected-task-loop]
updated: 2026-11-03
---

Um cliente escrito para uma versão antiga do A2A chama um agente atual. Seu primeiro `SendMessage` carrega apenas os cabeçalhos `Host` e `Content-Type` e recebe HTTP 200 com um erro JSON-RPC, código `-32009`. Sua segunda chamada envia `A2A-Version: 1.0`, nomeia o método `message/send` e recebe o código `-32601`. Explique as duas respostas e cite as duas mudanças de que o cliente precisa.

## Short answer

Ambas as respostas são um servidor atual lendo um cliente antigo. Um `A2A-Version` vazio precisa ser lido como versão 0.3, e uma interface que serve apenas 1.0 responde `VersionNotSupportedError`; a execução registrada reportou a requisição como `0.3 (no header)` contra `supported: 1.0`. `message/send` é o nome antigo do método, e a 1.0 usa os nomes rpc em PascalCase como `SendMessage`, então a segunda chamada é método não encontrado. O cliente precisa enviar `A2A-Version: 1.0` em toda requisição e mudar para os nomes da 1.0.

## Full answer

### O cabeçalho de versão

`A2A-Version` e `A2A-Extensions` são parâmetros de serviço. Eles trafegam como cabeçalhos de requisição HTTP nos bindings JSON-RPC e HTTP+JSON e como chaves de metadados em minúsculas no gRPC. Uma versão é `Major.Minor`, e requisições, respostas e cards não devem carregar número de patch. O servidor tem dois deveres: processar a requisição com a semântica daquela versão e retornar `VersionNotSupportedError` quando a interface não a suporta. O erro é `-32009` em JSON-RPC, `400` em HTTP+JSON e `FAILED_PRECONDITION` em gRPC.

Nunca confie que o servidor vai recusar um cabeçalho ausente. Na comparação registrada entre SDKs, um servidor nunca lê o cabeçalho e outro aceita um ausente como 1.0. Três exemplos na própria especificação ainda enviam o valor antigo, então copie o valor do `protocolVersion` do card, não de um exemplo.

### O que mais mudou

| Área | Antigo | 1.0 |
|---|---|---|
| nomes de método | `message/send`, `tasks/get`, `tasks/resubscribe` | `SendMessage`, `GetTask`, `SubscribeToTask` |
| estados e papéis de tarefa | `"working"`, `"user"` | `TASK_STATE_WORKING`, `ROLE_USER` |
| partes | `TextPart`, `FilePart`, `DataPart` com `kind` | um `Part` cujo membro `text`, `raw`, `url` ou `data` nomeia o tipo |
| fim de um stream | `final: true` na última atualização de status | o binding fecha o stream |
| endpoint do card | `url`, `preferredTransport`, `additionalInterfaces` | `supportedInterfaces[]` com `url`, `protocolBinding`, `protocolVersion` |
| erros | problem details | um objeto `Status` com um detalhe `ErrorInfo`, mais `-32008` e `-32009` |

### A mudança que o guia de migração deixa passar

A antiga flag `blocking` tinha padrão false, então um envio retornava imediatamente. Sua substituta `returnImmediately` também tem padrão false, o que agora significa que o envio espera um estado terminal ou interrompido. Um cliente migrado que faz polling após um envio precisa definir `returnImmediately: true`, ou segura uma requisição aberta pela tarefa inteira.

### Servindo clientes antigos durante a transição

Cada SDK tem uma camada 0.3. O SDK de referência recebe uma flag em seus construtores de rota mais uma segunda `AgentInterface` com `protocolVersion` `0.3` no card, e roteia pelo nome do método antes da checagem de versão. Outros roteiam pelo cabeçalho ou por uma segunda URL. O proto é normativo onde o guia de migração cita um campo que o proto não tem.

## Follow-ups

- **Level 2:** Por que enviar `1.0` e não o release `1.0.1`? Expected: a versão é `Major.Minor`; nenhum número de patch trafega em requisições, respostas ou cards.
- **Level 3:** Depois da correção, os envios do cliente ficam travados pela duração de cada tarefa. Por quê? Expected: o padrão antigo de `blocking` era false e o novo padrão de `returnImmediately` também é false, que agora significa esperar; defina como true e faça polling ou assine.
- **Level 3:** Todo servidor vai rejeitar uma requisição que não carrega versão nenhuma? Expected: não; um SDK nunca lê o cabeçalho e outro aceita sua ausência, então o cliente precisa enviá-lo em toda chamada.
- **Level 4:** Você precisa servir clientes antigos e novos por um trimestre. O que você muda no servidor? Expected: ative a camada 0.3 do SDK, adicione uma segunda interface com `protocolVersion` `0.3` ao card e roteie por cabeçalho, nome de método ou URL conforme esse SDK faz.

## Wrong answers

- "HTTP 200 significa que a chamada funcionou." Erros JSON-RPC chegam dentro de uma resposta 200; leia o membro `error` antes de `result`.
- "Envie a versão como parâmetro de query em vez disso." Ambos os bindings JSON exigem o cabeçalho, e o SDK de referência lê apenas o cabeçalho.
- "O nome do método não diferencia maiúsculas de minúsculas." Os nomes são nomes rpc exatos em PascalCase, e o formato antigo com barra é desconhecido para um servidor 1.0.

## Taught in

A [seção de cabeçalhos de versão](../../../manuals/a2a-101/sections/5-4-version-and-extension-headers.md) mostra o `-32009` registrado e o comportamento de cada SDK, e a [seção de migração](../../../manuals/a2a-101/sections/7-4-from-0-3-to-1-0.md) mapeia cada campo renomeado.
