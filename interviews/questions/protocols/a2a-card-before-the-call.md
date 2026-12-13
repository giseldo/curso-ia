---
id: a2a-card-before-the-call
title: O que um cliente A2A lê antes da primeira mensagem
card: protocols
kind: concept
level: 1
roles: [agentic-ai-engineer, forward-deployed-ai-engineer, ai-developer-relations-engineer]
rounds: [screen, system-design]
tags: [a2a, agent-card, discovery, capabilities]
minutes: 7
lessons: []
manuals: [a2a-101#s-agentcard-fields, a2a-101#s-discovery-and-supported-interfaces]
practice: []
cheatsheet: [a2a]
related: [protocols/a2a-rejected-task-loop]
updated: 2026-11-03
---

Seu agente planejador precisa delegar uma execução de teste para um agente remoto que ele conhece apenas por host e porta. Descreva o que ele busca primeiro, como decide qual endpoint chamar e o que verifica antes de pedir um stream a esse agente.

## Short answer

Ele busca o agent card com um GET simples em `/.well-known/agent-card.json`. Em `supportedInterfaces`, pega a primeira entrada cujo binding e versão ele fala, e chama a URL dessa entrada. Antes de `SendStreamingMessage`, lê `capabilities.streaming`, porque um servidor precisa recusar a chamada com `UnsupportedOperationError` quando a flag está ausente ou falsa.

## Full answer

### Um GET, um documento

A especificação cita três rotas para um card: a URI well-known, um registro ou catálogo, e configuração direta. Ela padroniza apenas a primeira. Um planejador com hosts na configuração busca cada card no caminho well-known.

O proto dá ao `AgentCard` 14 campos, e oito são obrigatórios (REQUIRED): `name`, `description`, `supportedInterfaces`, `version`, `capabilities`, `defaultInputModes`, `defaultOutputModes` e `skills`. Quatro deles são listas, e uma lista obrigatória precisa conter pelo menos um elemento. Rejeite um card que não tenha algum deles.

### O endpoint vem da lista de interfaces

Cada entrada de `supportedInterfaces` tem `url`, `protocolBinding` e `protocolVersion` obrigatórios. A lista é ordenada, e o cliente seleciona a primeira entrada que suporta. Suportada significa um binding e uma versão que o cliente implementa. O cliente também copia o `tenant` dessa entrada para cada requisição, e omite o campo quando a entrada não tem nenhum.

### Flags decidem quais operações existem

| Flag em `capabilities` | Operações que permite | Erro quando ausente ou `false` |
|---|---|---|
| `streaming` | `SendStreamingMessage`, `SubscribeToTask` | `UnsupportedOperationError`, `-32004` |
| `pushNotifications` | as quatro operações de configuração de push | `PushNotificationNotSupportedError`, `-32003` |
| `extendedAgentCard` | `GetExtendedAgentCard` | `UnsupportedOperationError`, `-32004` |

Uma flag ausente conta como `false`. Na execução de erro registrada, uma configuração de push enviada a um agente sem a flag recebeu `-32003` para um id de tarefa que nem existia. O card já tinha respondido.

### Faça cache como qualquer documento

Um card muda raramente. O servidor deve enviar `Cache-Control` com `max-age` e um `ETag`. O cliente os respeita e revalida com `If-None-Match`.

## Follow-ups

- **Level 1:** Qual campo informa qual trabalho o agente sabe fazer? Expected: `skills`, cada uma com `id`, `name`, `description` e pelo menos uma tag; escolha o agente pelas skills e modos de mídia.
- **Level 2:** O card lista uma entrada gRPC primeiro e uma JSON-RPC em segundo, e seu cliente só fala JSON-RPC. Qual URL você chama? Expected: a de JSON-RPC, porque a regra é a primeira entrada que você suporta.
- **Level 2:** Como os tipos de mídia chegam ao agente? Expected: `defaultInputModes` e `defaultOutputModes` do card, `inputModes` e `outputModes` da própria skill, e um `mediaType` em cada parte que o cliente envia.
- **Level 3:** Você tem um token bearer e o card define `extendedAgentCard`. O que muda? Expected: chame `GetExtendedAgentCard` com a credencial declarada e use o card mais completo no lugar do card público em cache para aquela sessão, ou até o `version` do card mudar.

## Wrong answers

- "Leia o campo `url` no topo do card." A versão atual moveu o endpoint para `supportedInterfaces`, e não existe `url` no topo.
- "Tente o stream e faça fallback quando falhar." A flag responde à pergunta com antecedência. A chamada que falha custa uma ida e volta à toa.
- "Coloque o id da skill na mensagem para o servidor rodar essa skill." Nenhum campo de `SendMessageRequest` ou `Message` nomeia uma skill. A lista descreve o agente.

## Taught in

A [seção de campos do AgentCard](../../../manuals/a2a-101/sections/2-1-agentcard-fields.md) lista os campos, e a [seção de descoberta](../../../manuals/a2a-101/sections/2-2-discovery-and-supported-interfaces.md) traz a regra de interface e a tabela de flags.
