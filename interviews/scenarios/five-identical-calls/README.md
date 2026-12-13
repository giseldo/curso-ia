---
id: five-identical-calls
title: Cinco chamadas idênticas e uma execução que se encerrou
card: scenarios
kind: incident
level: 2
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review]
tags: [agents, tool-calls, permissions, background-agents, degenerate-loop]
minutes: 20
lessons: [phases/14-agent-engineering/26-failure-modes-agentic]
manuals: [docker-sandboxes-101#s-sub-agents-transfer-task-and-background-agents, docker-sandboxes-101#s-permissions-safety-and-hooks]
practice: []
cheatsheet: []
related: [scenarios/denied-by-policy-or-by-the-user]
updated: 2026-11-03
system:
  version: docker-agent v1.149.0 e sbx v0.47.0
  model: ai/qwen3:4b pelo model runner local, com temperatura 0
  hardware: um Mac, sem GPU
source:
  - manuals/docker-sandboxes-101/capture/fixtures/agents/team.yaml
  - manuals/docker-sandboxes-101/capture/out/19-transcript.txt
  - manuals/docker-sandboxes-101/capture/out/19-background.txt
  - manuals/docker-sandboxes-101/capture/out/19-background.ndjson
  - manuals/docker-sandboxes-101/sections/5-4-sub-agents-transfer-task-and-background-agents.md
  - manuals/docker-sandboxes-101/sections/5-5-permissions-safety-and-hooks.md
---

## Situation

Um agente coordenador roda em um job noturno com `--exec`, e ninguém observa um terminal. Seu arquivo de agente dá a ele um sub-agente, um escritor, e o toolset `background_agents`, para que possa iniciar o escritor em segundo plano, aguardar e repetir a frase do escritor. O job funcionou por semanas quando o coordenador usava `transfer_task`. Um colega alterou a mensagem de usuário para pedir um agente em segundo plano, e a execução seguinte parou com saída 1 e a linha `Agent terminated: detected 5 consecutive identical calls to run_background_agent`.

O colega lê a linha como um bug do runtime: o modelo estava trabalhando, e o runtime o matou. A correção proposta é aumentar o limite de chamadas repetidas e trocar o modelo. Você revisa a execução antes que qualquer uma das mudanças seja enviada.

## Evidence

- [o agente coordenador do arquivo team](evidence/the-team-file.txt)
- [o mesmo coordenador uma execução antes, com transfer_task](evidence/a-delegation-that-needed-no-approval.txt)
- [a mensagem do usuário, a primeira chamada de agente em segundo plano e o que voltou](evidence/the-first-call-and-its-answer.txt)
- [as cinco chamadas seguintes e suas cinco respostas](evidence/five-more-rounds.txt)
- [uma rodada no stream de eventos, da chamada de ferramenta até a mensagem seguinte](evidence/one-round-in-the-event-stream.txt)
- [a última linha da execução](evidence/the-termination.txt)
- [o que cada modo de segurança faz com uma chamada que nenhum padrão casou](evidence/the-safety-modes.txt)

## Questions

1. Antes de abrir o stream de eventos, liste o que o modelo poderia ter recebido após sua primeira chamada, e o que um agente bem-comportado faz com cada resposta.
2. O runtime pediu confirmação seis vezes, e ninguém respondeu. Por que os pedidos aconteceram, e o que transformou cada pedido em rejeição?
3. Compare os argumentos das seis chamadas. O que mudou após a primeira rodada, e o que isso informa sobre como o modelo leu a resposta?
4. Nomeie a trava que encerrou a execução, seu valor padrão e por que o mesmo arquivo de agente funcionou uma execução antes.
5. Escreva a alteração no arquivo do agente ou no comando que permite ao coordenador sem terminal iniciar um agente em segundo plano, e diga o que você deixaria como está.

## Walkthrough

1. **Leia o arquivo do agente.** O agente raiz tem `max_iterations: 6`, `sub_agents: [writer]`, `handoffs: [reviewer]` e um toolset do tipo `background_agents`. O arquivo não tem bloco `permissions`, e o comando não escolheu nenhum modo de segurança. Logo qualquer chamada que não seja aprovada por padrão precisa perguntar a alguém.
2. **Leia a primeira rodada.** O runtime disparou `tool_call_confirmation` para `run_background_agent`, com `safety_label` `unknown` nos metadados. Sob `--exec` não há terminal para responder, então o runtime transformou a pergunta em recusa. A resposta da ferramenta voltou ao modelo como texto puro: `The user rejected the tool call.`
3. **Leia as cinco rodadas seguintes.** O modelo enviou a mesma chamada de novo, cinco vezes, com o mesmo agente e a mesma tarefa. Ele removeu `expected_output` após a primeira rodada e não mudou mais nada. Uma rejeição é uma resposta final sobre aquela chamada. O modelo a tratou como um erro transitório e tentou novamente.
4. **Leia uma rodada no stream de eventos.** A invocação da ferramenta carrega `safety_label: unknown`. Os dois eventos de hook são `tool_input_transform` e `tool_response_transform`, as transformações embutidas, e ambas reportam `allowed: true`. Nenhum hook `pre_tool_use` e nenhum padrão allow decidiram nada. O resultado tem `isError: true`, depois `message_added`, e o turno seguinte do modelo começa do mesmo estado.
5. **Leia a última linha.** O runtime parou a execução após cinco invocações repetidas em sequência. O manual nomeia o limite, `max_consecutive_tool_calls`, e um valor de 0 significa o padrão de 5. O runtime pegou um loop que o modelo não pegou. Uma execução antes, o mesmo coordenador chamou `transfer_task`, que é a única ferramenta sempre aprovada sem prompt, então aquela execução não disparou confirmação.
6. **Leia a tabela de modos de segurança.** Uma execução que não escolheu modo mantém o padrão antigo: ferramentas somente leitura rodam, e todas as outras perguntam. A ferramenta de agente em segundo plano não é somente leitura e seu rótulo é `unknown`. Sob `restricted` um rótulo desconhecido é negado, e sob `strict` ou `balanced` ele pergunta de novo. Apenas um padrão `allow` ou `autonomous` deixa a chamada passar. O manual acrescenta que, dentro de uma tarefa em execução, uma chamada que perguntaria é negada automaticamente, então um coordenador headless precisa de uma regra allow para `run_background_agent` e para as ferramentas que seus sub-agentes chamam.

## Resolution

A causa é uma execução headless com uma ferramenta cujo rótulo é `unknown` e nenhum padrão allow. Toda chamada perguntou, toda pergunta virou rejeição, e o modelo repetiu a chamada. O limite de repetição funcionou como projetado: transformou um loop infinito em um código de saída.

A correção é uma permissão, não um limite maior. Adicione um padrão `allow` para `run_background_agent` ao arquivo do agente, e padrões allow para as ferramentas que o escritor vai chamar, então reexecute com `--exec`. O manual não rodou a configuração reparada, então a verificação é sua: a primeira chamada `run_background_agent` deve retornar um id de tarefa no stream em vez de uma rejeição, e a execução deve terminar com a frase do escritor e saída 0. Mantenha o limite no padrão. Mantenha o modo de segurança fora de `autonomous`.

A prova de que a permissão era a causa já está no stream: toda rodada mostra uma confirmação sem ninguém para respondê-la, um resultado com `isError: true` e nenhuma regra ou hook na decisão. A execução com `transfer_task` no mesmo arquivo mostra o outro lado: uma ferramenta que não precisa de aprovação rodou uma vez e retornou.

## Wrong turns

- "Aumente o limite de chamadas consecutivas para a execução poder terminar." Toda chamada bateu na mesma rejeição. Mais rodadas geram mais rejeições, e o limite é a única coisa que encerrou a execução.
- "Execute o job com `--yolo`." Isso é `--safety autonomous`: toda ferramenta é permitida, incluindo toda ferramenta dos sub-agentes. Um padrão allow para uma ferramenta é a mudança menor.
- "A culpa é do modelo, troque-o." O modelo recebeu uma string de erro e nada mais. Outro modelo pode tentar de novo da mesma forma, e o runtime mantém a trava por esse motivo. Verifique a permissão antes do modelo.
- "Adicione um hook `pre_tool_use` que responda allow." De um hook preemptivo, um veredito allow é consultivo. O hook pode negar ou perguntar, e não pode conceder.

## Generalize

Um resultado de ferramenta que volta ao modelo como texto é uma entrada que o modelo pode ignorar. Quando uma execução não tem ninguém para responder a uma pergunta, dê ao agente padrões allow explícitos para as ferramentas que ele precisa chamar e nada além disso, e mantenha os limites do runtime que param um passo repetido. Leia uma linha de encerramento como uma trava que funcionou, depois encontre o motivo pelo qual o modelo precisou dela.

## Taught in

[A seção de sub-agentes](../../../manuals/docker-sandboxes-101/sections/5-4-sub-agents-transfer-task-and-background-agents.md) registra essa execução, [a seção de permissões](../../../manuals/docker-sandboxes-101/sections/5-5-permissions-safety-and-hooks.md#the-order-and-what-a-hook-can-change) traz a ordem de decisões, e [a lição de modos de falha](../../../phases/14-agent-engineering/26-failure-modes-agentic/) nomeia um passo repetido como uma falha de controle.
