---
id: a2a-webhook-at-least-once
title: Um webhook que pode disparar duas vezes ou nenhuma
card: protocols
kind: tradeoff
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [a2a, push-notifications, webhook, idempotency, ssrf]
minutes: 10
lessons: []
manuals: [a2a-101#s-push-notification-configs, a2a-101#s-security-requirements]
practice: []
cheatsheet: [a2a-and-agent-messaging]
related: [protocols/a2a-stream-drop-resubscribe, protocols/retry-is-not-idempotency]
updated: 2026-11-03
---

Uma execução de testes dura mais do que qualquer conexão que seu planejador consiga manter aberta, então você quer um webhook. Compare um webhook com polling e com streaming para esse caso. Em seguida, liste os deveres do receptor, dado que o agente promete apenas tentar cada entrega pelo menos uma vez e que os endpoints de cadastro devolvem as credenciais salvas do webhook a qualquer um que possa chamá-las.

## Short answer

Registre a configuração inline em `SendMessage` com `returnImmediately: true`, para que nenhum evento escape antes de a configuração existir, e feche a conexão. A entrega é pelo menos uma vez, então uma notificação pode chegar duas vezes ou, após uma queda, nenhuma: o receptor responde 2xx, confere o id da tarefa, processa de forma idempotente e lê a tarefa com `GetTask` antes de agir. Coloque o segredo que seu receptor verifica em `authentication`, porque `token` não tem cabeçalho padrão, e restrinja quem pode chamar as quatro operações de configuração, porque uma leitura devolve as credenciais em texto claro.

## Full answer

### Três jeitos de esperar

| Mecanismo | Mantém conexão | Fica sabendo de mudança | Custo quando o cliente reinicia |
|---|---|---|---|
| polling com `GetTask` | não | no próximo poll | nenhum, a tarefa está armazenada |
| `SendStreamingMessage` ou `SubscribeToTask` | sim | na hora | quadros perdidos; assine de novo para um snapshot |
| webhook | não | na hora, quando a entrega funciona | entregas perdidas; leia a tarefa |

Um webhook combina com trabalho que dura mais que o chamador. Ele transfere o problema da conexão para o receptor e adiciona uma segunda fronteira de confiança.

### O que chega

Cada notificação é um HTTP POST cujo corpo é um `StreamResponse` no formato HTTP+JSON, sem envelope JSON-RPC. Na execução registrada o primeiro corpo era um `statusUpdate` com `TASK_STATE_WORKING`, sob `Content-Type: application/a2a+json`, `Authorization: Bearer <secret>` e `X-A2A-Notification-Token`. Os SDKs divergem no content type, no cabeçalho do token e nos timeouts de 5 s ou 30 s, e nenhum deles faz retry. Portanto aceite ambos os content types, leia qualquer um dos cabeçalhos de token e trate todo membro de `StreamResponse`, porque o SDK de referência também envia o primeiro `Task`.

### Os deveres do receptor

1. Responda com um status 2xx para confirmar o recebimento.
2. Confira se o id da tarefa corresponde a uma tarefa esperada.
3. Processe de forma idempotente. Uma atualização de status é segura para aplicar duas vezes, chaveada por id da tarefa e timestamp. Um `artifactUpdate` com `append: true` não é, e não existe id de entrega.
4. Trate cada notificação como um sinal e leia a tarefa com `GetTask` antes de agir.
5. Confira o valor de `Authorization` contra a credencial que você colocou em `authentication`.

### Os deveres do agente, e onde eles falham

O agente precisa colocar as credenciais configuradas nos cabeçalhos da requisição e deve validar a URL contra server-side request forgery, rejeitando faixas privadas como `10.0.0.0/8` e `192.168.0.0/16`, loopback e endereços link-local. O validador do SDK de referência faz isso apenas quando o host o ativa. Uma configuração precisa permanecer até a tarefa terminar ou um cliente apagá-la, e uma exclusão precisa ser idempotente.

### A troca

O registro inline custa um campo e fecha a lacuna entre o primeiro evento e a configuração. O segredo em `authentication` custa um valor por execução e compra uma checagem que o receptor consegue fazer. A leitura de volta das credenciais em texto claro é o preço das quatro operações de configuração, então restrinja-as ao dono da tarefa.

## Follow-ups

- **Level 3:** Um `artifactUpdate` com `append: true` chega duas vezes. Por que você não pode aplicá-lo duas vezes? Expected: ele duplica partes, e não há id de entrega para deduplicar, então leia a tarefa em vez disso.
- **Level 3:** O receptor ficou fora do ar por um minuto. O que ele perdeu? Expected: possivelmente tudo, porque nenhum SDK faz retry; leia a tarefa quando o receptor voltar.
- **Level 4:** Por que o agente precisa rejeitar uma URL de webhook dentro de uma faixa privada? Expected: o agente chama essa URL para todo evento posterior da tarefa, então um chamador externo poderia direcionar as requisições do agente para um serviço interno.
- **Level 4:** Quem pode chamar `ListTaskPushNotificationConfigs`, e por quê? Expected: apenas o dono da tarefa, porque a resposta devolve `credentials` e `token` inalterados.

## Wrong answers

- "Registre o webhook depois que a tarefa começar com a operação de criação." Eventos antes de a configuração existir são perdidos. O registro inline não deixa lacuna.
- "Autentique pelo cabeçalho do token." A especificação não dá transporte ao `token`, e os SDKs usam dois nomes de cabeçalho. Coloque o segredo em `authentication` e cheque `Authorization`.
- "Aplique cada notificação conforme ela chega." Duplicatas e entregas perdidas acontecem. A tarefa armazenada é a fonte da verdade.

## Taught in

A [seção de configurações de push notification](../../../manuals/a2a-101/sections/4-6-push-notification-configs.md) registra as oito entregas e a tabela de SDKs, e a [seção de requisitos de segurança](../../../manuals/a2a-101/sections/6-3-security-requirements.md) lista as regras de webhook.
