---
id: streaming-and-fallback
title: Mantenha o chat respondendo quando o provedor falhar
card: system-design
kind: design
level: 2
roles: [applied-ai-engineer, inference-engineer, forward-deployed-ai-engineer, agentic-ai-engineer]
rounds: [system-design]
tags: [streaming, retries, fallback-chain, graceful-degradation]
minutes: 15
lessons: [phases/11-llm-engineering/13-production-app]
manuals: []
practice: []
cheatsheet: [production-llm-app]
related: [system-design/batched-inference-api-budget, system-design/llm-cost-projection]
updated: 2026-11-03
---

Projete o caminho de requisição de um serviço de chat que chama um modelo hospedado. Usuários vão embora quando nada aparece por alguns segundos, o provedor retorna rate limits e erros de servidor à noite e a vector store por trás da recuperação às vezes dá timeout. Cubra o que o usuário vê, como você faz retentativas e o que acontece quando cada parte falha.

## Short answer

Faça streaming de tokens via server-sent events para que o primeiro token apareça em poucas centenas de milissegundos mesmo quando a resposta completa leva segundos. Tente novamente falhas de provedor com backoff exponencial e jitter, limitado a três retentativas, depois percorra uma cadeia ordenada de modelos até uma resposta em cache e por fim uma mensagem curta de indisponibilidade. Sistemas secundários degradam em vez de derrubar a requisição: sem contexto de recuperação quando a vector store estiver fora, chamada direta ao modelo quando o cache estiver fora e uma mensagem clara quando um guardrail bloquear.

## Full answer

### Streaming

Uma resposta de algumas centenas de tokens de saída leva 3-8 segundos para terminar. Sem streaming o usuário olha para um spinner durante tudo isso. Com streaming o primeiro token chega em 200-500ms, o tempo total é o mesmo e a latência percebida cai. Server-sent events são o padrão: uma direção, sobre HTTP simples, consumido pelo EventSource do navegador ou qualquer cliente HTTP. Websockets são para necessidades bidirecionais como voz, e long polling é para clientes que não suportam nenhum dos dois.

### Três camadas de falha

| Camada | Exemplo | Recuperação |
|---|---|---|
| Provedor | Rate limit 429, erro de servidor 500, timeout | Backoff com jitter, depois a cadeia de fallback |
| Modelo | JSON malformado, nome de função inventado | Tente novamente uma vez com o erro no prompt |
| Aplicação | Vector store lenta, cache fora, exceção de guardrail | Degradação: pule o sistema secundário |

O backoff começa em um segundo, dobra a cada tentativa e adiciona jitter aleatório para que muitos clientes não tentem de novo em sincronia. Três retentativas é o limite; depois disso a requisição passa para o próximo modelo. Toda chamada externa tem timeout, com padrão em torno de 30s.

### A cadeia de fallback

Modelo primário, depois um modelo mais barato ou mais disponível, depois um menor, depois uma resposta em cache e depois a mensagem de indisponível. Cada passo troca qualidade por disponibilidade. O usuário sempre recebe algo, e o log registra qual passo respondeu para que o rastreador de custos e o dashboard de qualidade possam atribuir o resultado.

### Tabela de degradação

- 429: tente de novo com backoff; enfileire a requisição e avise ao usuário que está processando.
- 500: tente até três vezes, depois troque de modelo; transparente para o usuário.
- Timeout: uma retentativa com prompt mais curto ou modelo menor.
- Saída malformada: tente de novo com o erro anexado; senão devolva o texto bruto.
- Bloqueio de guardrail: sem retentativa; explique por que a requisição foi bloqueada.
- Vector store fora: sem retentativa na store; responda sem contexto de recuperação.
- Cache fora: sem retentativa no cache; chame o modelo diretamente.

### O contrato visível ao usuário

As metas do dashboard são mediana abaixo de 2s e p99 abaixo de 10s. Streaming coloca o tempo até o primeiro token dentro da meta de mediana mesmo quando a resposta completa não cabe. Uma resposta em streaming tem uma armadilha: a linha de status é enviada antes do primeiro token, então uma falha depois disso precisa ser enviada como evento de erro dentro do stream.

## Follow-ups

- **Level 2:** Por que adicionar jitter ao backoff? Expected: muitos clientes que falham juntos tentariam nos mesmos instantes e reproduziriam a sobrecarga.
- **Level 2:** Por que um bloqueio de guardrail não tem retentativa? Expected: a entrada é o problema; tentar a mesma entrada gera o mesmo bloqueio e gasta uma chamada.
- **Level 3:** O modelo de fallback tem preço diferente. Onde isso aparece? Expected: no rastreador de custos por requisição e por modelo, então o dashboard mostra o custo da queda, não só a taxa.
- **Level 3:** O stream já começou e o modelo falha. O que o servidor ainda pode fazer? Expected: enviar um evento de erro dentro do stream, porque o status HTTP já foi enviado.

## Wrong answers

- "Tente de novo até o provedor responder." Retentativas sem limite se acumulam durante uma queda; limite-as e siga pela cadeia.
- "Se a recuperação estiver fora, falhe a requisição para que a resposta fique fundamentada." Um sistema secundário não deve derrubar o fluxo principal; responda com contexto reduzido e registre em log.
- "Armazene a resposta inteira em buffer e envie de uma vez por simplicidade." O usuário não vê nada por segundos e vai embora; o tempo total é o mesmo dos dois jeitos.

## Taught in

A [lição de aplicação LLM em produção](../../../phases/11-llm-engineering/13-production-app/) traz os protocolos de streaming, as três camadas de falha, o agendamento de backoff e a cadeia de fallback.
