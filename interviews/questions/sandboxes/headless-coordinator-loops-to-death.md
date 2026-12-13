---
id: headless-coordinator-loops-to-death
title: Cinco chamadas idênticas, cinco recusas, exit 1
card: sandboxes
kind: debug
level: 4
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, coding]
tags: [agent-runtime, headless, sub-agents, permissions, regression]
minutes: 12
lessons: []
manuals: [docker-sandboxes-101#s-sub-agents-transfer-task-and-background-agents, docker-sandboxes-101#s-permissions-safety-and-hooks, docker-sandboxes-101#s-session-db-sessions-diff-and-eval]
practice: []
cheatsheet: [agent-harness, agent-failure-modes]
related: [sandboxes/permissions-are-not-a-boundary]
updated: 2026-11-03
---

Um agente coordenador roda em CI com `--exec --json`. O stream de eventos mostra a mesma chamada `run_background_agent` cinco vezes, cada uma respondida com `The user rejected the tool call.`, depois `Error: Agent terminated: detected 5 consecutive identical calls to run_background_agent`. O mesmo arquivo de agente funcionou em um notebook naquela manhã. Explique a cadeia, corrija para execuções não assistidas e adicione a checagem que teria pego a mudança antes do CI.

## Short answer

Headless significa que não há ninguém para responder a uma `tool_call_confirmation`, então o runtime transformou o pedido em recusa; `run_background_agent` pediu confirmação porque seu rótulo é `unknown`, o arquivo não definiu modo de segurança e nenhum padrão `allow` o nomeou, e o modelo repetiu a chamada até `max_consecutive_tool_calls`, cujo padrão é 5, encerrar a execução com saída 1. Corrija com `--safety restricted` mais regras `allow` para `run_background_agent` e para as ferramentas que o próprio subagente em segundo plano chama, porque dentro de uma tarefa em execução uma chamada que pediria confirmação é negada automaticamente; `transfer_task` não precisa de nada, já que é a única ferramenta sempre aprovada sem pedido. Proteja com duas sessões gravadas e `docker-agent sessions diff --fail-on-divergence -- -1 -2`, que compara execuções de ferramentas, ignora prosa e para na primeira divergência.

## Full answer

### Três formas de envolver outro agente

| Mecanismo | Adicionado por | O que acontece |
|---|---|---|
| `transfer_task` | `sub_agents` | o filho roda em uma sub-sessão limpa com uma mensagem de sistema contendo a tarefa, retorna sua resposta como resposta de ferramenta e nunca vê o histórico do usuário |
| `handoff` | `handoffs` | o agente nomeado se torna o agente ativo pelo resto da conversa e vê todo o histórico |
| `run_background_agent` | o conjunto de ferramentas `background_agents` | inicia uma tarefa e retorna um id na hora; `list`, `view` e `stop` a acompanham |

`transfer_task` é sempre aprovado sem pedido de confirmação. Uma delegação para um agente já na cadeia falha, e o aninhamento é limitado a 10. Uma entrada `sub_agents` que é referência de registry resolve sua tag novamente a cada execução a menos que seja fixada em um digest, o que é uma segunda forma pela qual uma execução no notebook e no CI diferem.

### Por que o notebook passou

O notebook tinha um terminal. A mesma confirmação apareceu e uma pessoa aprovou, ou a sessão havia recebido um modo. Uma sessão que nunca escolhe um modo mantém o padrão antigo: ferramentas somente leitura rodam e todas as outras perguntam. No CI a pergunta não tem quem responda, a recusa volta para o modelo como resultado de ferramenta, o modelo não muda seu plano e o detector de loop encerra a execução. `session.db` armazena `safety_policy` por sessão, então você pode ler depois qual modo cada execução com falha tinha.

### A correção, em ordem

1. `--safety restricted`, para que chamadas `safe` não casadas rodem e chamadas `destructive` e `unknown` falhem fechadas em vez de pedir confirmação.
2. Padrões `allow` para `run_background_agent` e para as ferramentas que o subagente em segundo plano usa, porque dentro de uma tarefa em execução uma chamada que normalmente perguntaria é negada automaticamente.
3. Mantenha `deny` para qualquer coisa destrutiva; nenhum modo e nenhum allow de hook sobrescrevem um deny.
4. Fixe referências externas de subagentes em um digest.
5. Rode o agente em um sandbox para isolamento, porque permissões são aplicadas pelo cliente.

### A checagem de regressão

Grave uma execução com `--record=PATH` e `--models-gateway`, reproduza com `--fake` e compare duas sessões com `sessions diff`. O próprio exemplo da ajuda falha porque o parser lê `-1` como flag; coloque `--` antes das referências. Um par gravado de replays idênticos reporta comportamento idêntico em todos os turnos, e uma execução que chamou uma ferramenta diferente primeiro diverge no turno 0 e sai com 1 usando `--fail-on-divergence`. Peça uma chamada de ferramenta por mensagem ao gravar, porque um turno com duas chamadas paralelas anexa resultados na ordem de conclusão e o replay responde com `requested interaction not found`.

## Follow-ups

- **Level 3:** Por que `transfer_task` não precisa de um `allow` enquanto `run_background_agent` precisa? Expected: delegação é sempre aprovada por design, e um início em segundo plano é uma chamada de ferramenta normal que o modo e os padrões decidem.
- **Level 3:** `sessions diff -1 -2` falha com flag abreviada desconhecida. Por quê, e o que você digita? Expected: o parser lê `-1` como flag; `sessions diff -- -1 -2`.
- **Level 4:** O subagente escritor é puxado de um registry por tag em vez de lido de um arquivo. O que pode mudar entre o notebook e o CI? Expected: a tag resolve novamente a cada execução, então fixe um digest.
- **Level 4:** Por que comparar invocações de ferramenta e não o texto do assistente? Expected: um modelo ao vivo redige cada resposta de forma diferente, enquanto a sequência de execuções de ferramentas é o comportamento que você colocou em produção.

## Wrong answers

- "Use `--yolo` no CI para nada pedir confirmação." Isso é `autonomous`; chamadas destrutivas rodam também. `restricted` falha fechado nelas.
- "Aumente `max_consecutive_tool_calls`." Isso esconde o loop; a recusa é a falha, e o detector fez o seu trabalho.
- "Faça diff das transcrições." A prosa varia entre execuções; `sessions diff` compara a sequência de chamadas de ferramentas e para na primeira divergência.

## Taught in

A [seção de subagentes](../../../manuals/docker-sandboxes-101/sections/5-4-sub-agents-transfer-task-and-background-agents.md) registra a chamada em segundo plano recusada e o detector de loop, a [seção de permissões](../../../manuals/docker-sandboxes-101/sections/5-5-permissions-safety-and-hooks.md) dá a tabela de modos e a ordem, e a [seção de sessões](../../../manuals/docker-sandboxes-101/sections/5-6-session-db-sessions-diff-and-eval.md) mostra `sessions diff` e as regras de replay.
