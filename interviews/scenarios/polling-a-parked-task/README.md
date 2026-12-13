---
id: polling-a-parked-task
title: Uma hora fazendo polling de uma tarefa aguardando
card: scenarios
kind: incident
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, design-review]
tags: [a2a, task-states, input-required, polling, context-id]
minutes: 20
lessons: [phases/14-agent-engineering/26-failure-modes-agentic]
manuals: []
practice: []
cheatsheet: [a2a, agent-failure-modes]
related: [scenarios/cancel-a-finished-task]
updated: 2026-11-03
system:
  version: A2A 1.0.1 with the manual's capture kit (the test-runner, code-reviewer and deployer agents)
  model: no model; the agents are deterministic fixtures
  hardware: uma máquina, localhost, sem rede
source:
  - manuals/a2a-101/capture/out/06-input-required.http
  - manuals/a2a-101/capture/out/04-polling.http
  - manuals/a2a-101/capture/out/19-planner.log
  - manuals/a2a-101/sections/4-2-input-required-and-auth-required.md
  - manuals/a2a-101/sections/3-4-task-and-task-state.md
  - manuals/a2a-101/sections/3-1-message.md
  - manuals/a2a-101/sections/r-3-task-states.md
---

## Situation

Um planejador envia um diff de `payments-api` para o agente `code-reviewer` e aguarda os achados. Seu loop de espera é o mesmo usado para todo agente remoto: enviar a mensagem e chamar `GetTask` a cada poucos segundos até que o estado seja completed, failed ou canceled. Na noite passada, uma revisão nunca voltou. O planejador fez polling na mesma tarefa por uma hora, então sua própria execução sofreu timeout, e o release ficou esperando um revisor humano pela manhã.

A pessoa de plantão puxa a primeira resposta que o revisor enviou. Não era uma falha, e o agente nunca ficou em silêncio. O planejador sabia o branch de onde o diff foi extraído, porque ele mesmo tinha feito o checkout do código. Você tem as duas trocas da revisão do kit de captura, uma troca de polling em outro agente para comparação e o log do próprio planejador do kit, que tratou a mesma pergunta em sua execução.

## Evidence

- [a resposta à solicitação de revisão](evidence/first-reply.txt)
- [um GetTask em uma tarefa ainda em execução, de outra captura](evidence/a-working-task-for-comparison.txt)
- [a mensagem que responde à pergunta](evidence/the-answer.txt)
- [a resposta à resposta](evidence/completed-reply.txt)
- [como o planejador do kit tratou a mesma pergunta](evidence/planner-log.txt)
- [os nove estados, sua classe e o próximo passo do cliente](evidence/state-table.txt)
- [por que a resposta carrega os dois ids](evidence/send-both-ids.txt)

## Questions

1. Qual estado a primeira resposta trouxe, e quem escreveu a mensagem dentro dela?
2. Como uma tarefa que aguarda entrada difere de uma que está trabalhando, quando você olha dois polls?
3. Para onde vai a resposta do planejador, e quais campos ela precisa carregar?
4. Em quais estados um loop de espera precisa parar, e qual é o próximo passo para cada um deles?
5. O planejador tinha o nome do branch em seu próprio contexto. Por que o loop nunca o usou?

## Walkthrough

1. **Leia a primeira resposta.** O estado é `TASK_STATE_INPUT_REQUIRED`. A mensagem de status tem o papel `ROLE_AGENT` e pergunta contra qual branch base o diff deve ser comparado. Um envio bloqueante retorna em um estado terminal ou interrompido, então a pergunta já estava nas mãos do planejador desde a primeira resposta, antes do primeiro poll.
2. **Compare com uma tarefa em trabalho.** Na captura de polling o estado é `TASK_STATE_WORKING`, a mensagem de status reporta progresso e o artefato cresce entre polls. Uma tarefa estacionada não faz nada disso. Seu estado é o agente dizendo "sua vez", e nenhuma quantidade de polls o altera.
3. **Leia a resposta.** É um `SendMessage` comum. A mensagem tem um `messageId` novo, o papel `ROLE_USER`, o texto `main`, e tanto o `contextId` quanto o `taskId` copiados da tarefa. O SDK de referência não infere o contexto a partir da tarefa e carimba um novo, então o cliente envia ambos os ids.
4. **Leia a segunda resposta.** O mesmo id de tarefa volta em `TASK_STATE_COMPLETED` com a mensagem de status `2 findings`. O histórico agora guarda a pergunta e a resposta, e o artefato `review.json` nomeia `main` como a base e lista os dois achados com suas linhas. A tarefa nunca saiu do seu id nem do seu contexto.
5. **Leia o log do planejador.** O planejador do kit vê o estado interrompido, lê a pergunta, responde a partir do próprio contexto com `main` e reporta a revisão uma chamada depois. O estado interrompido é um desvio no seu loop, não um motivo para esperar.
6. **Leia a tabela de estados.** Nove estados se dividem em três classes. Dois são interrompidos, e cada um tem um próximo passo diferente: responder na mesma tarefa para entrada, ou passar a solicitação a um aprovador e continuar observando para autorização. Quatro são terminais, e o quarto, rejected, é o que a maioria dos loops esquece.

## Resolution

O loop tinha o conjunto de parada errado. Ele esperava por três estados terminais e tratava todo o resto como "ainda rodando", de modo que uma tarefa interrompida parecia uma lenta. A correção adiciona os dois estados interrompidos ao conjunto de parada e dá um desvio para cada um. Para `TASK_STATE_INPUT_REQUIRED`, o planejador lê a mensagem de status e responde com uma nova mensagem que carrega o id da tarefa e o id de contexto da tarefa estacionada. Para `TASK_STATE_AUTH_REQUIRED`, ele entrega a solicitação a quem aprova e assina ou faz polling. Para `TASK_STATE_REJECTED`, ele para e segue a mensagem. A captura prova o caminho: o revisor terminou uma chamada após a resposta e retornou o artefato de revisão, e o log do planejador do kit mostra o mesmo tratamento de ponta a ponta.

## Wrong turns

- "Faça polling mais rápido, o revisor está lento." O estado diz que o agente espera pelo cliente. A taxa de polling não o move.
- "Abandone a tarefa e envie uma nova solicitação com o branch." Funciona, mas deixa uma tarefa estacionada no agente, reenvia o diff e perde o histórico. O caminho do protocolo é uma nova mensagem na mesma tarefa.
- "Responda apenas com taskId; o servidor sabe o contexto." O SDK de referência carimba um contexto novo em uma mensagem assim. Copie ambos os ids.
- "Trate um estado interrompido como falha e reporte." A tarefa manteve seu id, seu histórico e seus artefatos. Nada falhou, e a resposta a conclui.
- "Envie a resposta como ROLE_AGENT, porque o planejador é um agente." O papel é a direção da mensagem, não o tipo de participante. O lado cliente é `ROLE_USER`, e o kit recusa o outro papel com -32602.

## Generalize

Um loop de espera precisa conhecer todo estado em que o outro lado pode entrar, e precisa parar em cada estado que pede algo ao chamador, não apenas nos estados que encerram o trabalho. Quando um sistema remoto pausa com uma pergunta, a resposta muitas vezes já está no contexto do chamador, e o loop é a única coisa entre os dois.

## Taught in

A [página de estados interrompidos de A2A 101](../../../manuals/a2a-101/sections/4-2-input-required-and-auth-required.md) acompanha esta revisão da pergunta até a resposta, [a página de estado de tarefa](../../../manuals/a2a-101/sections/3-4-task-and-task-state.md) e [a tabela de estados](../../../manuals/a2a-101/sections/r-3-task-states.md) classificam os nove estados, [a página de mensagem](../../../manuals/a2a-101/sections/3-1-message.md) traz as regras de id, e a [lição de modos de falha](../../../phases/14-agent-engineering/26-failure-modes-agentic/) nomeia a perda de contexto como uma das cinco formas pelas quais um loop de agente quebra.
