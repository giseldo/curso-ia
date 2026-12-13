---
id: retry-is-not-idempotency
title: A cobrança que rodou duas vezes após um timeout
card: protocols
kind: design
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, debugging]
tags: [mcp, idempotency, retry, cancellation, timeout, backpressure]
minutes: 12
lessons: [phases/13-tools-and-protocols/29-mcp-reliability-cancellation-and-flow-control]
manuals: []
practice: []
cheatsheet: [mcp-gateways-operations]
related: [protocols/cancel-signal-per-transport, protocols/draft-lost-across-replicas]
updated: 2026-11-03
---

Sobre Streamable HTTP, um cliente chama `charge_account`. Um proxy reverso faz buffer do stream de resposta, o cliente atinge seu timeout e desconecta, e o servidor confirma a cobrança um instante depois. O cliente envia a chamada novamente com um id JSON-RPC novo, e o cliente é cobrado duas vezes. O time propõe deduplicar pelo id JSON-RPC. Projete a correção.

## Short answer

Um id JSON-RPC correlaciona uma mensagem e nunca identifica uma operação de negócio, então dois ids são duas cobranças para o servidor. Adicione uma chave de idempotência da aplicação nos argumentos, e faça o servidor armazenar a chave, uma impressão digital dos argumentos e o resultado confirmado em uma única transação atômica e durável. A mesma chave com os mesmos argumentos retorna o resultado armazenado, e a mesma chave com argumentos diferentes é rejeitada.

## Full answer

### A chave, não o id

```json
{
  "name": "charge_account",
  "arguments": {"account": "acct-7", "cents": 1200, "idempotencyKey": "checkout-7"}
}
```

A lição mostra o caso dos dois ids: uma cobrança com id `41` perde sua resposta, a nova tentativa carrega o id `42`, e o servidor enxerga duas mensagens diferentes. Sem uma chave de aplicação ele não tem como saber que são um único checkout.

### A fronteira do razão precisa ser atômica e durável

Esta sequência é insegura:

```text
check key
run mutation
store result
```

Dois workers podem ambos observar uma chave ausente e ambos rodar a mutação. Um crash depois do efeito e antes da gravação cria a mesma ambiguidade na nova tentativa. A lição usa um razão SQLite em arquivo com `BEGIN IMMEDIATE`, para que a checagem da chave, o efeito de negócio, o contador de execução e o resultado armazenado façam commit como uma unidade, e duas conexões disputando uma chave produzam uma execução. Retorne cópias defensivas dos resultados armazenados para que uma mutação do chamador não corrompa um replay posterior.

Uma tabela local não torna atômico um pagamento real. Produção precisa de uma transação durável compartilhada, um outbox transacional ou um provedor upstream que imponha a mesma chave. Um lock de processo não protege nem réplicas nem reinícios.

### Classifique toda mutação antes de tentar de novo

| Classe | Exemplo | Regra |
|---|---|---|
| segura | uma leitura determinística | tente de novo com um novo id depois que a fronteira de falha for entendida |
| condicional | uma mutação com chave durável | tente de novo com a mesma chave e argumentos idênticos |
| insegura | uma mutação sem deduplicação | não tente de novo automaticamente; concilie primeiro |

`idempotentHint` e `readOnlyHint` são dicas não confiáveis. O contrato da aplicação e a implementação do servidor decidem.

### Corrija o timeout também

Use dois relógios: um timeout de ociosidade que o progresso pode zerar, e um timeout máximo desde o início da requisição que nada zera. No exemplo da lição, progresso em `400`, `800` e `1200` ms mantém vivo um relógio de ociosidade de `500` ms, e o máximo de `2000` ms ainda cancela a requisição. Para o proxy com buffer, envie `Content-Type: text/event-stream`, `Cache-Control: no-cache` e `X-Accel-Buffering: no`, e emita comentários keepalive SSE em streams silenciosos. Um keepalive não é progresso e não deve zerar o relógio de ociosidade.

### A corrida que a correção precisa respeitar

Cancelamento e conclusão disputam corrida. Se o cancelamento vence, o servidor suprime a resposta. Se a conclusão vence, o cliente ignora o cancelamento tardio e o servidor ignora a notificação tardia. Sobre HTTP o sinal de cancelamento é fechar o stream de resposta da requisição, então a desconexão no cenário foi um cancelamento que o servidor observou tarde demais para parar o commit. A chave torna isso inofensivo.

## Follow-ups

- **Level 3:** A mesma chave chega com um valor diferente de `cents`. O que acontece? Expected: o servidor compara a impressão digital dos argumentos e rejeita a chamada, porque uma chave não deve servir de apelido para duas intenções de negócio.
- **Level 3:** Dois workers veem a chave ausente no mesmo instante. O que impede duas cobranças? Expected: a reivindicação da chave, o efeito e o resultado fazem commit em uma transação durável atômica; uma sequência checar-depois-gravar não consegue.
- **Level 4:** A cobrança é executada por um provedor externo de pagamentos. O razão local a torna atômica? Expected: não; ou o provedor aceita a mesma chave de idempotência, ou um outbox transacional faz a ponte do commit local para o efeito remoto.
- **Level 4:** O cliente reconecta um stream `subscriptions/listen` caído. Ele reenvia a cobrança perdida? Expected: não; ele abre uma nova requisição listen, busca de novo o estado autoritativo, deduplica por identificadores estáveis e nunca reproduz uma mutação insegura só porque uma resposta se perdeu.

## Wrong answers

- "Deduplique pelo id JSON-RPC." Ids correlacionam mensagens, e uma nova tentativa carrega um id novo por design.
- "Defina `idempotentHint` e deixe clientes tentarem de novo livremente." Anotações são dicas não confiáveis. O contrato da aplicação e o razão decidem a segurança da nova tentativa.
- "Cheque a chave, rode a cobrança e depois guarde o resultado." Dois workers podem ambos perder a chave, e um crash entre o efeito e a gravação deixa a nova tentativa ambígua.

## Taught in

A [lição de confiabilidade](../../../phases/13-tools-and-protocols/29-mcp-reliability-cancellation-and-flow-control/) constrói o razão atômico, os dois relógios e a matriz de novas tentativas.
