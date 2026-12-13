---
id: cancel-a-finished-task
title: Um desligamento que tentou cancelar para sempre
card: scenarios
kind: incident
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, design-review]
tags: [a2a, task-states, cancel, terminal-states, retries]
minutes: 20
lessons: [phases/14-agent-engineering/26-failure-modes-agentic]
manuals: []
practice: []
cheatsheet: [a2a, agent-failure-modes]
related: [scenarios/task-not-found-in-two-bindings]
updated: 2026-11-03
system:
  version: A2A 1.0.1 com o kit de captura do manual (os agentes test-runner, code-reviewer e deployer)
  model: nenhum modelo; os agentes são fixtures determinísticas
  hardware: uma máquina, localhost, sem rede
source:
  - manuals/a2a-101/capture/out/10-cancel.http
  - manuals/a2a-101/sections/4-4-cancel-task-and-terminal-states.md
  - manuals/a2a-101/sections/5-5-errors.md
  - manuals/a2a-101/sections/r-3-task-states.md
---

## Situation

Um serviço supervisor controla uma frota de agentes remotos. Ao final de uma execução, ele lista cada tarefa iniciada e envia `CancelTask` para cada uma. Sua regra para toda chamada é simples: um erro significa "ainda não", então a chamada é reenviada até retornar uma tarefa. Na noite passada, o desligamento nunca terminou. Duas tarefas no agente `test-runner` responderam com erro em toda tentativa, durante a noite inteira.

O engenheiro de plantão lê o log do supervisor. Uma das duas tarefas havia sido parada por um operador mais cedo na execução, manualmente, pelo mesmo agente. Depois que a rotina de desligamento falhou ao cancelá-la, o engenheiro enviou a mensagem "Try again" para acordá-la e recebeu um segundo tipo de erro. O chamado diz que o agente está travado e pede o reinício dele. Você tem as quatro trocas que o kit de captura registrou para a mesma sequência de chamadas.

## Evidence

- [o envio que iniciou a suíte e o estado em que ela retornou](evidence/the-send.txt)
- [a resposta ao primeiro CancelTask](evidence/first-cancel.txt)
- [o segundo CancelTask no mesmo id, status e código](evidence/second-cancel.txt)
- [o detalhe dentro do erro do segundo cancelamento](evidence/second-cancel-reason.txt)
- [uma mensagem enviada à tarefa cancelada e o código recebido](evidence/message-after-cancel.txt)
- [o detalhe dentro do erro para a mensagem](evidence/message-after-cancel-reason.txt)
- [o que a especificação e as implementações dizem sobre um cancelamento repetido](evidence/after-a-cancel-that-errors.txt)

## Questions

1. O que o primeiro cancelamento retornou, e o que a tarefa ainda carregava?
2. O segundo cancelamento e a mensagem posterior receberam dois códigos diferentes. O que seus detalhes têm em comum?
3. Um cancelamento repetido é um erro ou um no-op? O que diz a especificação e o que fazem o kit e a implementação de referência?
4. Qual chamada informa ao supervisor se deve continuar tentando, e quais são seus três desfechos possíveis?
5. Como o supervisor continua o trabalho que a tarefa cancelada estava fazendo?

## Walkthrough

1. **Leia o envio.** O planejador pediu a suíte completa com `returnImmediately` definido, e a tarefa voltou em `TASK_STATE_SUBMITTED`. A tarefa existe e executa enquanto o cliente está ausente.
2. **Leia o primeiro cancelamento.** A resposta é a própria tarefa, agora em `TASK_STATE_CANCELED`, com a mensagem de status "Canceled at the client's request." O histórico guarda a requisição e a mensagem de progresso do agente, e os artefatos guardam os dois blocos de log que a suíte havia gravado. Um cancelamento é um pedido que o servidor pode recusar, e este teve sucesso.
3. **Leia o segundo cancelamento.** O status HTTP é 200, porque erros JSON-RPC trafegam em um 200. O corpo tem um `error` com código -32002 e a mensagem "Task cannot be canceled". O detalhe traz o motivo `TASK_NOT_CANCELABLE` e, em `metadata`, o estado `TASK_STATE_CANCELED`. O erro não diz "tente mais tarde". Ele diz que a tarefa já terminou, e como.
4. **Leia a mensagem.** A mensagem "Try again" carrega o id da tarefa e o id de contexto da tarefa cancelada. O código é -32004 e o motivo é `UNSUPPORTED_OPERATION`. Os metadados nomeiam o mesmo estado. Uma tarefa terminal recusa mensagem, cancelamento e assinatura. Apenas `GetTask` continua respondendo.
5. **Leia a regra.** Uma seção da especificação lista `TaskNotCancelableError` para uma tarefa finalizada, e outra chama o cancelamento de idempotente. Tanto este servidor quanto o SDK de referência retornam -32002, e um cancelamento em uma tarefa excluída pode retornar não encontrado. Um cliente não tem como saber qual servidor vai encontrar, então após um cancelamento que retorna erro ele chama `GetTask`. Cancelado significa que um cancelamento anterior funcionou. Outro estado terminal significa que a tarefa terminou primeiro. Em execução significa que o servidor não conseguiu pará-la.
6. **Verifique o conjunto de parada.** Quatro estados são terminais: concluído, falho, cancelado e rejeitado. Um loop que espera por "uma tarefa" como condição de sucesso nunca termina em uma tarefa que já está em um deles.

## Resolution

Nada estava travado. A regra de retry do supervisor tratou um estado permanente como erro transitório, e o "Try again" do engenheiro repetiu o mesmo erro com uma mensagem. A correção fica no cliente. Quando `CancelTask` retorna erro, o supervisor chama `GetTask` uma vez e lê o estado. Um estado terminal encerra a entrada. O código -32004 é lido junto com seus metadados, porque o mesmo código também cobre um card sem streaming e um card sem extended card. Para continuar o trabalho, o supervisor inicia uma nova tarefa no mesmo contexto e referencia a tarefa finalizada em `referenceTaskIds`. Ele nunca envia uma mensagem para uma tarefa terminal. Na captura, toda chamada após o cancelamento é uma requisição e uma resposta definitiva, que é o que o desligamento agora leva: uma passada pela lista.

## Wrong turns

- "Tente cancelar novamente até que retorne a tarefa." O segundo cancelamento responde -32002 todas as vezes, e seus metadados já nomeiam o estado final. A repetição só para quando o cliente a interrompe.
- "Envie uma mensagem para a tarefa reiniciá-la." Uma tarefa terminal nunca mais muda. A mensagem recebe -32004. Trabalho novo é uma nova tarefa, com o id antigo em `referenceTaskIds`.
- "Leia -32004 como 'este servidor não suporta cancelamento'." O código cobre três casos: sem streaming, sem extended card e tarefa terminal. A mensagem e os metadados, ou um `GetTask`, diferenciam os casos.
- "Pare o loop em concluído, falho e cancelado." Rejeitado também é terminal. Um loop que o esquece fica consultando uma tarefa recusada para sempre.
- "Reinicie o agente." O agente respondeu a todas as chamadas imediatamente com um erro correto. Um reinício descartaria o armazenamento de tarefas e transformaria a próxima consulta em não encontrado.

## Generalize

Um erro de uma mutação não é motivo para repetir a mutação. Leia o estado que o erro nomeia, ou busque-o, e decida a partir do estado. Separe os erros que o tempo vai mudar daqueles que nenhuma chamada posterior pode alterar, e deixe o conjunto terminal da sua máquina de estados encerrar todo loop, incluindo os estados que você não esperava.

## Taught in

A [página de cancelamento de A2A 101](../../../manuals/a2a-101/sections/4-4-cancel-task-and-terminal-states.md) percorre essas quatro trocas, a [tabela de estados](../../../manuals/a2a-101/sections/r-3-task-states.md) dá o próximo passo do cliente para cada estado, a [página de erros](../../../manuals/a2a-101/sections/5-5-errors.md) explica por que um código cobre três casos, e a [lição de modos de falha](../../../phases/14-agent-engineering/26-failure-modes-agentic/) descreve a cascata que começa quando um cliente não distingue "eu falhei" de "isso não pode ser feito".
