---
id: a2a-rejected-task-loop
title: O loop de polling sem fim e o deploy que não devia sair
card: protocols
kind: debug
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, coding]
tags: [a2a, task-state, terminal-state, artifacts, polling]
minutes: 8
lessons: []
manuals: [a2a-101#s-cancel-task-and-terminal-states, a2a-101#s-task-and-task-state]
practice: []
cheatsheet: [a2a]
related: [protocols/a2a-card-before-the-call]
updated: 2026-11-03
---

Um planejador faz polling em um agente remoto com `GetTask` até a tarefa terminar. Ele para quando o estado é completed, failed ou canceled. Contra um agente de deploy, o loop nunca retorna. Contra um executor de testes, o planejador faz deploy de um build cuja suíte teve falha. Explique os dois bugs.

## Short answer

O loop conhece três estados terminais, e existem quatro. O agente de deploy rejeitou a tarefa, e uma tarefa em `TASK_STATE_REJECTED` nunca mais muda, então o loop gira para sempre. O executor de testes terminou o trabalho que lhe foi pedido, então sua tarefa fica em `TASK_STATE_COMPLETED` mesmo com um teste falhando, porque o veredito é um resultado e resultados trafegam em artefatos.

## Full answer

### Nove estados, dois conjuntos que o cliente precisa fixar no código

| Classe | Estados |
|---|---|
| ativo | `TASK_STATE_SUBMITTED`, `TASK_STATE_WORKING` |
| interrompido | `TASK_STATE_INPUT_REQUIRED`, `TASK_STATE_AUTH_REQUIRED` |
| terminal | `TASK_STATE_COMPLETED`, `TASK_STATE_FAILED`, `TASK_STATE_CANCELED`, `TASK_STATE_REJECTED` |

`TASK_STATE_UNSPECIFIED` é o valor zero do proto. Trate-o, e qualquer nome desconhecido, como erro. O proto marca quatro estados como terminais e dois como interrompidos, e não dá tabela de transição, então aceite qualquer transição saindo de um estado que não seja terminal. Um agente de deploy pode rejeitar direto de submitted.

### Bug um: o desfecho esquecido

Rejected significa que o agente decidiu não fazer a tarefa. Na execução registrada a mensagem de status dizia "Production deploys are outside this agent's policy. Use the release train." A mesma requisição recebe a mesma recusa, então o planejador deve parar e seguir a mensagem, não tentar de novo.

### Bug dois: um estado não é um veredito

Completed significa que a tarefa terminou com sucesso, e o trabalho era rodar a suíte. Na execução bloqueante registrada a mensagem de status dizia "1 failed, 11 passed", e o artefato `summary.json` carregava `"passed": 11` e `"failed": 1`. Um planejador lê a contagem `failed` nessa parte de dados antes de fazer deploy. Uma mensagem não deve carregar a saída de uma tarefa.

### O que uma tarefa finalizada ainda responde

| Chamada em tarefa terminal | Resposta |
|---|---|
| `GetTask` | a tarefa final, enquanto o servidor a mantiver |
| `SendMessage` com seu `taskId` | `UnsupportedOperationError`, `-32004` |
| `SubscribeToTask` | `UnsupportedOperationError`, `-32004` |
| `CancelTask` | `TaskNotCancelableError`, `-32002` |

Para continuar, inicie uma nova tarefa no mesmo `contextId` e cite a tarefa finalizada em `referenceTaskIds`.

## Follow-ups

- **Level 2:** Quais outros estados o loop precisa tratar, e como? Expected: os dois estados interrompidos; responda `TASK_STATE_INPUT_REQUIRED` com uma mensagem na mesma tarefa, e roteie `TASK_STATE_AUTH_REQUIRED` para um aprovador fora do A2A enquanto você assina ou faz polling.
- **Level 3:** Você chama `CancelTask` e recebe `-32002`. Qual é o próximo passo? Expected: chame `GetTask`; canceled significa que um cancelamento anterior funcionou, outro estado terminal significa que a tarefa terminou antes, e um estado em execução significa que o servidor não consegue pará-la.
- **Level 3:** O processo do agente caiu no meio da tarefa e seu envio bloqueante retornou erro. A tarefa falhou? Expected: trate o desfecho como desconhecido; o SDK de referência armazena a tarefa como failed, mas o cliente só viu um erro, então leia a tarefa de volta.
- **Level 4:** Como continuar uma revisão concluída com um diff alterado? Expected: uma nova tarefa com o mesmo `contextId`, sem `taskId`, e a tarefa antiga em `referenceTaskIds`; uma tarefa terminal não aceita mais mensagens.

## Wrong answers

- "Compare o estado com a string minúscula `completed`." A versão atual envia nomes de enum como `TASK_STATE_COMPLETED`, e um nome desconhecido precisa ser erro, não espera.
- "Uma tarefa completed significa que os testes passaram." Completed significa que o agente concluiu o trabalho que lhe foi pedido. O veredito está no artefato.
- "Envie outra mensagem para a tarefa rejeitada e peça de novo." Uma tarefa terminal recusa mensagens. Inicie uma nova tarefa no mesmo contexto.

## Taught in

A [seção de estados terminais](../../../manuals/a2a-101/sections/4-4-cancel-task-and-terminal-states.md) mostra os quatro desfechos das execuções registradas, e a [seção de estado da tarefa](../../../manuals/a2a-101/sections/3-4-task-and-task-state.md) classifica todos os nove valores.
