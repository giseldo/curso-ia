---
id: dropped-stream-resent-the-message
title: Um stream derrubado executou a suíte duas vezes
card: scenarios
kind: incident
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, system-design]
tags: [a2a, streaming, sse, subscribe, idempotency, reconnect]
minutes: 25
lessons: [phases/14-agent-engineering/26-failure-modes-agentic]
manuals: []
practice: []
cheatsheet: [a2a, agent-failure-modes]
related: [scenarios/cancel-a-finished-task]
updated: 2026-11-03
system:
  version: A2A 1.0.1 com o kit de captura do manual (os agentes test-runner, code-reviewer e deployer)
  model: nenhum modelo; os agentes são fixtures determinísticas
  hardware: uma máquina, localhost, sem rede
source:
  - manuals/a2a-101/capture/out/14-resubscribe.http
  - manuals/a2a-101/capture/out/14-resubscribe.events.json
  - manuals/a2a-101/capture/out/05-streaming.http
  - manuals/a2a-101/sections/4-5-streaming-and-subscribe-to-task.md
  - manuals/a2a-101/sections/3-1-message.md
---

## Situation

Um planejador acompanha uma suíte longa de testes por meio de um stream do agente `test-runner`. Um load balancer fica entre eles e fecha conexões que permanecem abertas por muito tempo. O handler de stream do planejador veio de um cliente REST e tem uma única regra para uma conexão que cai antes do frame final: enviar a requisição de novo. Ontem a suíte de `payments-api` rodou duas vezes a cada queda. A conta de CI dobrou, e um teste instável que passou na primeira execução falhou na segunda e bloqueou um release.

Um colega ajustou o handler para chamar `SubscribeToTask` após uma queda e tentar essa chamada novamente em caso de erro. Na vez seguinte, a tarefa já havia terminado quando o handler reconectou, a chamada retornou erro e o handler registrou "este servidor não suporta assinaturas" e desligou o streaming para o agente. Você tem a captura da mesma sequência: um stream que o cliente fecha após quatro frames, a chamada que o retoma e uma terceira chamada após o término.

## Evidence

- [o primeiro stream, quatro frames, depois o cliente fecha a conexão](evidence/first-stream.txt)
- [a requisição que retoma o stream](evidence/subscribe-request.txt)
- [o segundo stream, seis frames até o fim](evidence/resumed-stream.txt)
- [o artefato dentro do primeiro frame do segundo stream](evidence/snapshot-artifacts.txt)
- [um terceiro SubscribeToTask após a tarefa concluir, status e código](evidence/subscribe-after-completion.txt)
- [o detalhe dentro desse erro](evidence/subscribe-after-completion-reason.txt)
- [o que um messageId repetido faz em cada implementação](evidence/message-id-rule.txt)

## Questions

1. Depois que o primeiro stream fecha no frame quatro, o que aconteceu com a tarefa e o que acontece com os eventos que o agente emite em seguida?
2. O que difere entre as duas requisições, e por que uma delas cria trabalho enquanto a outra não?
3. O que o primeiro frame do segundo stream contém, e como um cliente o mescla com o que já possui?
4. A terceira chamada retorna um erro. O que ele significa, e qual é a próxima chamada?
5. Um messageId repetido protege o planejador aqui? Por que sim ou por que não?

## Walkthrough

1. **Leia o primeiro stream.** Quatro frames chegam: um `task` em `TASK_STATE_SUBMITTED`, um `statusUpdate` para `TASK_STATE_WORKING`, um `artifactUpdate` que abre `test-log.txt` com o primeiro arquivo de teste e um `artifactUpdate` que anexa o segundo arquivo. Então a nota do kit diz que o cliente fechou a conexão. Nenhum frame trouxe um estado terminal, logo a tarefa está viva. O ciclo de vida de uma tarefa não depende de nenhum stream isolado. O agente continua e anexa mais dois arquivos ao artefato armazenado, e esses eventos não têm conexão aberta para trafegar.
2. **Leia a segunda requisição.** O método é `SubscribeToTask`, e os parâmetros contêm apenas o id da tarefa. Não há mensagem nem `messageId`. Essa chamada abre uma visão sobre um trabalho que já existe e não cria nada. O handler antigo do planejador enviava um novo `SendStreamingMessage` em vez disso, e uma mensagem sem `taskId` inicia uma nova tarefa todas as vezes.
3. **Leia o segundo stream.** O frame 1 é um objeto `task` completo, ainda em `TASK_STATE_WORKING`. Seu artefato `test-log` já contém quatro partes, `test_suite_01` a `test_suite_04`, o que inclui os dois arquivos que o primeiro stream nunca carregou. Os frames 2 a 5 anexam `test_suite_05` a `test_suite_08`, e o último define `lastChunk`. O frame 6 é um `statusUpdate` para `TASK_STATE_COMPLETED` com `96 passed`. Nada é reexecutado, e o protocolo não tem cursor. O cliente substitui seu log parcial pelo artefato do snapshot e então anexa os frames seguintes.
4. **Leia a terceira chamada.** A resposta tem `Content-Type: application/json`, não um stream de eventos. É um `error` com código -32004 e motivo `UNSUPPORTED_OPERATION`, e os metadados nomeiam o estado `TASK_STATE_COMPLETED`. Esse é o caso de tarefa terminal desse código, não um recurso ausente. O cliente para de reconectar e lê a tarefa final com `GetTask`.
5. **Verifique a regra do id.** Uma tentativa de reenvio cuja resposta nunca chegou pode reutilizar o mesmo `messageId`. Nenhuma implementação rejeita um id repetido, e sem `taskId` cada cópia cria outra tarefa. Portanto o id protege o planejador apenas contra um envio que pode não ter chegado. Aqui a tarefa existe, o cliente tem seu id, e a chamada certa é um subscribe, não um send.

## Resolution

A regra de reconexão causou a execução dupla. Um `SendStreamingMessage` é um comando mais uma visão, e reenviar o comando repete o trabalho. A correção tem quatro partes. Uma conexão fechada encerra a leitura e nada mais. Se o último frame não era um estado terminal, o handler chama `SubscribeToTask` com o id da tarefa. Ele reconstrói sua cópia a partir do snapshot `task` no primeiro frame e anexa o que vem depois. Em -32004, ele para de reconectar e chama `GetTask`. A captura é a prova: um único id de tarefa percorre ambos os streams, o stream retomado entrega os quatro arquivos faltantes e o `96 passed` final, e o agente executou a suíte uma única vez.

## Wrong turns

- "Em uma queda, envie a requisição de novo." A requisição carrega uma mensagem, e uma mensagem sem id de tarefa inicia uma nova tarefa. A suíte roda de novo.
- "Reenvie com o mesmo messageId, e o servidor descartará a duplicata." A detecção de duplicatas é opcional, nenhuma implementação rejeita um id repetido e cada cópia sem id de tarefa cria uma nova tarefa.
- "A conexão fechou, então a tarefa terminou." Apenas um estado terminal em um frame encerra uma tarefa. O kit também fecha em uma solicitação de entrada, e servidores diferem sobre quando fecham. Chame `GetTask` após qualquer fechamento.
- "-32004 significa que este servidor não tem SubscribeToTask." Os metadados nomeiam o estado concluído. O resultado está a um `GetTask` de distância.
- "Anexe os novos frames ao log parcial antigo." Dois arquivos foram gravados enquanto não havia conexão aberta. O snapshot os contém, então substitua a cópia primeiro e anexe depois.

## Generalize

Mantenha o trabalho e a visão do trabalho separados. Um comando que cria trabalho deve sair uma vez, e uma reconexão deve abrir uma visão pelo id do trabalho, nunca repetir o comando. Retome a partir de um snapshot que pertence ao servidor e deixe que um estado terminal nos dados, e não o fim de uma conexão, diga quando o trabalho acabou.

## Taught in

A [página de streaming de A2A 101](../../../manuals/a2a-101/sections/4-5-streaming-and-subscribe-to-task.md) acompanha essa queda e o subscribe que a recupera, a [página de mensagem](../../../manuals/a2a-101/sections/3-1-message.md) explica o que cada implementação faz com um `messageId` repetido, e a [lição de modos de falha](../../../phases/14-agent-engineering/26-failure-modes-agentic/) lista o passo repetido entre as formas como um loop de agente dá errado.
