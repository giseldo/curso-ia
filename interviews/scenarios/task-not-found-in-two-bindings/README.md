---
id: task-not-found-in-two-bindings
title: Um erro, dois códigos de status
card: scenarios
kind: incident
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, system-design]
tags: [a2a, errors, json-rpc, retries, idempotency]
minutes: 20
lessons: [phases/14-agent-engineering/26-failure-modes-agentic]
manuals: []
practice: []
cheatsheet: [a2a, agent-failure-modes]
related: []
updated: 2026-11-03
system:
  version: A2A 1.0.1 with the manual's capture kit (the test-runner, code-reviewer and deployer agents)
  model: no model; the agents are deterministic fixtures
  hardware: uma máquina, localhost, sem rede
source:
  - manuals/a2a-101/capture/out/11-errors.http
  - manuals/a2a-101/capture/out/16-rest-binding.http
  - manuals/a2a-101/sections/5-5-errors.md
  - manuals/a2a-101/sections/5-1-json-rpc.md
  - manuals/a2a-101/sections/5-2-http-json.md
  - manuals/a2a-101/sections/r-4-errors.md
---

## Situation

Um planejador delega execuções de testes para um agente remoto `test-runner`. Sua camada de transporte foi escrita para um serviço REST comum. Uma resposta 2xx é sucesso. Um 404 significa que o registro ainda não está visível, então o cliente espera e pergunta de novo. Um 5xx recebe retry com backoff. O planejador primeiro conversou com o agente pela interface JSON-RPC. Na noite passada ele consultou um id de tarefa que o agente já havia purgado, registrou a consulta como sucesso e depois caiu em um resultado vazio.

Um colega moveu o planejador para a interface HTTP+JSON do agente nesta manhã, "para recebermos códigos de status reais". A mesma consulta agora volta como 404, e o planejador perguntou de novo a cada dois segundos por uma hora. Você é chamado para fazer o cliente parar na hora certa em ambos os bindings, sem um caso especial para cada erro.

## Evidence

- [um GetTask para um id desconhecido via JSON-RPC, status e código](evidence/jsonrpc-lookup.txt)
- [o detalhe dentro de data do mesmo erro JSON-RPC](evidence/jsonrpc-reason.txt)
- [a mesma consulta via HTTP+JSON, status e início do corpo](evidence/rest-lookup.txt)
- [o detalhe dentro do erro HTTP+JSON](evidence/rest-reason.txt)
- [cada erro A2A com seu código em cada binding](evidence/error-table.txt)
- [quais erros um cliente pode tentar novamente](evidence/retry-rules.txt)

## Questions

1. Na resposta JSON-RPC, onde está o fato de que a consulta falhou, e o que o status HTTP diz a você?
2. Qual campo é idêntico nas duas respostas, e quais campos diferem?
3. Quantos dos nove erros A2A compartilham um único status HTTP, e o que isso faz com uma política que decide apenas pelo status?
4. Quais erros um cliente pode tentar novamente, e o que ele deve fazer com uma tarefa não encontrada?
5. O planejador também tenta novamente um SendMessage após timeout. O que ele precisa manter igual, e por quê?

## Walkthrough

1. **Leia a resposta JSON-RPC.** A linha de status diz `200 OK`, e o corpo não tem `result`. No lugar dele há um membro `error` com código -32001 e mensagem `Task not found`. Nesse binding toda resposta é 200, então o status não carrega informação. O cliente precisa abrir o corpo e testar `error` antes de ler `result`.
2. **Leia o detalhe em `data`.** É uma lista com um objeto. Seu `reason` é `TASK_NOT_FOUND`, seu `domain` é `a2a-protocol.org` e seu `metadata` repete o id da tarefa. O reason é o nome do erro sem seu sufixo. Esse é o campo no qual um cliente pode basear sua decisão.
3. **Leia a resposta HTTP+JSON.** A linha de status diz `404 Not Found`. O corpo é um objeto Status com `code` 404, `status` `NOT_FOUND`, a mesma mensagem e `details` onde JSON-RPC tinha `data`. Dentro de details há o mesmo objeto de detalhe com o mesmo reason. O envelope mudou, e o erro não.
4. **Leia a tabela.** Sete dos nove erros A2A mapeiam para HTTP 400, e `InvalidParamsError` também mapeia para 400. Os três erros de parse e requisição do JSON-RPC não têm status HTTP algum. Uma regra guiada pelo status não consegue distinguir uma tarefa que não pode ser cancelada de uma requisição com campo inválido. Apenas `TaskNotFoundError` mapeia para 404, então uma política REST que espera em 404 espera no único erro que nunca se resolve.
5. **Aplique as regras de retry.** `-32603`, HTTP 500 ou 503, ou conexão derrubada: tente novamente com backoff e respeite `Retry-After`. HTTP 401: obtenha uma credencial nova. `-32600`, `-32602`, `-32005` e `-32009`: corrija a requisição. `-32001`: pare, porque o id está errado, foi purgado ou está oculto deste chamador. `-32002`, ou `-32004` em tarefa terminal: inicie uma nova tarefa. `-32003` ou `-32007`: leia o card novamente. Um servidor não deve revelar uma tarefa que o chamador não pode ver, então não encontrado também pode significar "não é sua".
6. **Verifique o outro retry.** Um SendMessage que sofreu timeout pode ter criado uma tarefa. A detecção de duplicatas por `messageId` é opcional, então um reenvio com id novo pode iniciar uma segunda tarefa. O planejador reenvia os mesmos bytes com o mesmo `messageId`, e o servidor ganha sua única chance de reconhecer a duplicata.

## Resolution

O cliente decodificou o transporte e nunca o protocolo. A correção é um único leitor de erro para ambos os bindings. Leia o status HTTP, depois o membro `error` ou o corpo Status, depois o `reason` do primeiro detalhe. Classifique por reason em tentar novamente, reautenticar, corrigir a requisição ou parar. Em `TASK_NOT_FOUND` o planejador para após uma resposta, em qualquer binding, o que a captura mostra: uma requisição e uma resposta para o id desconhecido via JSON-RPC, e uma requisição e uma resposta via HTTP+JSON. Um envio repetido mantém seu `messageId`. A hora de consultas repetidas não volta, porque a decisão não depende mais de um código de status que um binding nem sequer usa.

## Wrong turns

- "Mova todos os clientes para HTTP+JSON, aí os códigos de status são reais." Sete dos nove erros A2A chegam como 400 ali, ao lado de parâmetros inválidos. O status ainda não nomeia o erro.
- "Faça match no texto da mensagem." A mensagem é para uma pessoa. A implementação de referência responde aos mesmos casos com outras palavras e outros nomes de campo, então um match de texto quebra no próximo servidor.
- "Trate 404 como consistência eventual e continue fazendo polling." A especificação manda o servidor responder não encontrado para um id purgado e para uma tarefa que o chamador não pode ver. Nenhuma chamada posterior muda essa resposta.
- "Reenvie com um messageId novo por segurança." A detecção de duplicatas é opcional, e um id novo remove a única pista que o servidor tem. A suíte pode rodar duas vezes.

## Generalize

Um protocolo transportado sobre HTTP tem duas camadas de status. O status de transporte diz se os bytes chegaram. O erro próprio do protocolo diz o que aconteceu com a requisição, e em alguns bindings ele se esconde atrás de um 200. Decida pelo discriminador do protocolo, mantenha o conjunto de erros passíveis de retry pequeno e explícito, e dê a todo retry uma chave de idempotência que o servidor possa enxergar.

## Taught in

A [página de erros de A2A 101](../../../manuals/a2a-101/sections/5-5-errors.md) lê essas duas respostas e traz as regras de retry, [a tabela de erros](../../../manuals/a2a-101/sections/r-4-errors.md) mapeia cada erro nos três bindings, e a [lição de modos de falha](../../../phases/14-agent-engineering/26-failure-modes-agentic/) nomeia a cascata que segue um cliente incapaz de distinguir falha de sucesso.
