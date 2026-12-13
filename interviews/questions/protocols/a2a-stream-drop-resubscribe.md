---
id: a2a-stream-drop-resubscribe
title: Recupere um stream A2A que caiu sem replay
card: protocols
kind: design
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, debugging]
tags: [a2a, streaming, subscribe, artifacts, reconnect]
minutes: 10
lessons: []
manuals: [a2a-101#s-streaming-and-subscribe-to-task, a2a-101#s-artifact-and-chunks]
practice: []
cheatsheet: [a2a, a2a-and-agent-messaging]
related: [protocols/a2a-rejected-task-loop, protocols/a2a-webhook-at-least-once]
updated: 2026-11-03
---

Seu cliente acompanha uma execução longa de testes por `SendStreamingMessage`. Depois de quatro quadros a conexão cai, enquanto o agente continua trabalhando e anexa mais linhas ao artefato de log. Projete a recuperação: como o cliente descobre o que perdeu, como reconstrói o log e como sabe quando parar de reconectar.

## Short answer

Nada sofre replay, porque um stream é uma visão ao vivo e a especificação não define cursor. O cliente chama `SubscribeToTask` com o id da tarefa, e o primeiro quadro precisa ser um snapshot de `Task` que já traz cada chunk gravado enquanto o cliente esteve fora. O cliente substitui seu artefato parcial pela cópia do snapshot e anexa os quadros seguintes. Quando uma assinatura posterior responder `UnsupportedOperationError`, a tarefa é terminal, então o cliente para de reconectar e lê a tarefa final com `GetTask`.

## Full answer

### O que é um stream

Cada evento carrega um `StreamResponse` com exatamente um de `task`, `message`, `statusUpdate` ou `artifactUpdate`. Toda implementação precisa entregar eventos na ordem em que os criou e para todo stream aberto da tarefa. O ciclo de vida de uma tarefa não depende do ciclo de vida de nenhum stream isolado.

Na execução registrada o cliente fechou após quatro quadros. O agente então anexou dois chunks que nenhuma conexão transportou. Esses eventos se foram, e a tarefa armazenada guarda ambos os chunks.

### O snapshot é a fonte da verdade

```text
SubscribeToTask {id}
  frame 1: task snapshot, state WORKING, artifact test-log with parts 01 to 04
  frames 2 to 5: artifactUpdate, chunks 05 to 08, append true
  frame 6: statusUpdate, TASK_STATE_COMPLETED, "96 passed"
```

Reconstrua por `artifactId`. Um chunk sem `append` substitui o artefato ou o cria, e um chunk com `append: true` adiciona suas partes ao artefato armazenado com aquele id. O snapshot guarda apenas o `status` atual, então um cliente reconectando pode perder atualizações de status. Resultados pertencem a artefatos por esse motivo.

### Quando o stream termina

A versão 1.0 removeu a flag `final`, então nenhum quadro anuncia o fim. Um stream precisa fechar quando a tarefa atinge um estado terminal. Em um estado interrompido as fontes divergem: o kit registrado fecha em `TASK_STATE_INPUT_REQUIRED` e permanece aberto durante `TASK_STATE_AUTH_REQUIRED`, e os seis SDKs se dividem do mesmo jeito. Portanto, um fechamento por si só significa que a leitura terminou. Chame `GetTask`, e se a tarefa não for terminal, aja sobre seu estado e assine de novo.

### Quando parar

Um `SubscribeToTask` em uma tarefa concluída falha com `UnsupportedOperationError`, `-32004`, como JSON simples sem stream. Esse é o sinal de parada. Leia a tarefa final com `GetTask` e trate os artefatos ali como o resultado.

### Mais duas regras das capturas

- Envie o primeiro chunk de todo artefato sem `append`, porque servidores divergem sobre `append: true` em um id desconhecido: um falha a tarefa, um descarta o chunk, dois iniciam um novo artefato.
- Sobre HTTP+JSON, envie `POST` para `/tasks/{id}:subscribe`, porque dois servidores de SDK não roteiam `GET`; um servidor deve aceitar ambos.

## Follow-ups

- **Level 3:** Por que substituir o artefato pelo snapshot em vez de mesclar? Expected: chunks perdidos nunca sofrem replay e o snapshot é a cópia armazenada, então uma mesclagem duplicaria partes.
- **Level 3:** O stream fecha logo após um quadro de status em `TASK_STATE_INPUT_REQUIRED`. A tarefa acabou? Expected: não; o fechamento encerrou a leitura, então chame `GetTask` e responda à pergunta na mesma tarefa.
- **Level 4:** A última mensagem de status disse "done", mas nenhum estado terminal chegou antes do fechamento. Em que você confia? Expected: no estado vindo de `GetTask`; uma tarefa só termina quando um estado terminal é registrado, nunca no fechamento ou em texto.
- **Level 4:** Como `lastChunk` se relaciona com o fim da tarefa? Expected: ele fecha apenas um artefato; o stream registrado trouxe mais dois quadros depois de um `lastChunk`, e uma tarefa cancelada pode armazenar um artefato que nunca recebeu um.

## Wrong answers

- "Reconecte com um último id de evento para que o servidor faça replay." A especificação não define cursor nem replay. `SubscribeToTask` começa com um snapshot em vez disso.
- "O fechamento significa que a tarefa terminou." Servidores fecham em estados diferentes. Confirme o estado com `GetTask` antes de parar.
- "Mantenha os chunks que você tinha e anexe os do snapshot." Isso duplica partes. O snapshot substitui sua cópia, e os quadros seguintes anexam.

## Taught in

A [seção de streaming](../../../manuals/a2a-101/sections/4-5-streaming-and-subscribe-to-task.md) registra o stream interrompido e o snapshot, e a [seção de artefato](../../../manuals/a2a-101/sections/3-3-artifact-and-chunks.md) traz as regras de reconstrução.
