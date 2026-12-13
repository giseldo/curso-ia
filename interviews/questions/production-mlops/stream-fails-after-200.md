---
id: stream-fails-after-200
title: Metade de uma resposta e depois silêncio
card: production-mlops
kind: debug
level: 2
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, inference-engineer]
rounds: [debugging, coding]
tags: [sse, streaming, error-handling, demo]
minutes: 8
lessons: [phases/17-infrastructure-and-production/29-model-demo-interfaces]
manuals: []
practice: []
cheatsheet: [production-llm-app]
related: [production-mlops/checks-in-order-of-cost]
updated: 2026-11-03
---

Sua demo faz streaming de tokens para a página via server-sent events. Usuários relatam que a página às vezes mostra metade de uma resposta e depois para, sem mensagem. O log do servidor mostra uma exceção do modelo exatamente nessas requisições. Por que o usuário não vê nada e como você corrige o protocolo?

## Short answer

O servidor envia a linha de status com código 200 antes do primeiro token. Quando o modelo falha depois disso, o status não pode mais mudar, então o cliente vê um stream que termina cedo e nada além disso. Envie um evento `error` dentro do stream e faça a página exibir esse evento como erro. Também interrompa o gerador quando o cliente desconectar, para que uma aba fechada pare o modelo.

## Full answer

### O problema de protocolo

Uma resposta em stream tem uma única linha de status, e ela sai primeiro. Todo token depois dela é um chunk do corpo. Uma exceção no gerador após o primeiro token não consegue transformar um 200 em um 500. A conexão fecha e a página não tem como distinguir uma resposta curta de uma falha.

### A correção na lição

O gerador do stream captura a exceção e emite mais um evento:

```text
event: error
data: {"code":"model_error","message":"...","hint":"...","request_id":"..."}
```

Em seguida ele retorna. A página lê cada frame e trata três nomes de evento: `token` anexa texto, `done` encerra a requisição e mostra os totais, e `error` exibe a mensagem e a dica. O erro carrega um request id, para que o relato de um usuário aponte para um registro de log sem armazenar nenhuma entrada.

### Dois detalhes que fazem funcionar

- A página faz buffer dos bytes recebidos e corta os frames na linha em branco, porque um chunk de rede pode terminar no meio de um evento. Um parser que trata cada chunk como um evento quebra em respostas longas.
- `json.dumps` escapa quebras de linha dentro de uma string, então cada evento tem uma linha de dados. Uma quebra de linha bruta dentro de `data` encerraria o evento antes da hora.

### Pare o modelo quando o usuário sair

Quando o usuário fecha a aba, a escrita seguinte falha com broken pipe. O handler captura isso e fecha o gerador, então o modelo para e a requisição não custa mais nada. A lição também define um timeout de socket na classe do handler, para que um cliente que pare de enviar não prenda uma thread do servidor.

### Registre a falha

O handler de requisição grava uma linha de log para toda requisição no bloco `finally`, com a rota, o status, o código de erro, a latência e o tamanho da entrada. Um stream que falhou com evento de erro aparece ali com seu código, então as falhas são contáveis.

## Follow-ups

- **Level 2:** Por que o servidor não consegue enviar um 500 quando o modelo falha na metade? Expected: a linha de status saiu antes do primeiro token, e uma resposta tem um único status.
- **Level 2:** Um usuário fecha a aba na metade. O que o servidor deve fazer? Expected: a escrita falha com broken pipe, o handler fecha o gerador e o modelo para.
- **Level 3:** Por que o cliente acumula os bytes em vez de processar cada pedaço como mensagem inteira? Expected: um chunk pode terminar no meio de um evento, então o leitor guarda o texto parcial até chegar a linha em branco.
- **Level 3:** O que vai no evento de erro além da mensagem? Expected: um código estável que os testes possam comparar, uma dica com uma ação e o request id que liga o relato a um registro de log.

## Wrong answers

- "Fazer buffer da resposta inteira e retornar JSON." Isso remove o streaming, e o usuário espera até o último token em toda requisição.
- "Enviar o texto do erro como mais um token." A página não consegue distinguir um erro de saída do modelo, e o evento done nunca chega.
- "Tentar a requisição de novo no servidor quando o modelo falhar." O usuário já tem metade de uma resposta. Um retry duplica a saída e dobra o custo.

## Taught in

A [lição de interfaces de demo de modelos](../../../phases/17-infrastructure-and-production/29-model-demo-interfaces/) escreve o stream de eventos na mão e envia o evento de erro após a linha de status.
