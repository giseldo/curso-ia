---
id: permissions-are-not-a-boundary
title: pwd foi recusado em uma execução e rodou na seguinte
card: sandboxes
kind: concept
level: 2
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [screen, debugging]
tags: [agent-runtime, permissions, safety-mode, hooks, headless]
minutes: 8
lessons: []
manuals: [docker-sandboxes-101#s-permissions-safety-and-hooks, docker-sandboxes-101#s-docker-agent-run-new-and-doctor]
practice: []
cheatsheet: [agent-harness, agent-failure-modes]
related: [sandboxes/hypervisor-is-the-boundary]
updated: 2026-11-03
---

Um arquivo de agente tem `allow: shell:cmd=echo*` e `deny: shell:cmd=rm*`, e o agente roda sem supervisão em CI com `--exec`. Uma chamada `pwd` foi recusada em uma execução e rodou em outra. Explique a ordem de decisão, escolha o modo de segurança para rodar sem supervisão e diga o que permissões não oferecem a você.

## Short answer

Uma chamada é decidida em ordem: hooks `pre_tool_use` preemptivos, depois `deny`, depois `allow`, depois `ask`, depois o modo de segurança no rótulo da chamada, depois hooks padrão, depois o usuário. `pwd` não casou com nenhum padrão e carrega o rótulo `safe`, então `strict` perguntou e o terminal vazio transformou o pedido em recusa, enquanto `restricted` permitiu. Escolha `restricted` para execuções não assistidas, porque permite `safe` e nega `destructive` e `unknown`. Permissões são aplicadas pelo cliente; a documentação diz que elas impedem acidentes e não são uma fronteira de segurança para um agente em que você não confia, então isolamento exige um sandbox.

## Full answer

### A tabela de modos de segurança

| Modo | `safe` | `destructive` | `unknown` |
|---|---|---|---|
| `strict` | ask | ask | ask |
| `balanced` | allow | ask | ask |
| `restricted` | allow | deny | deny |
| `autonomous` | allow | allow | allow |

`--yolo` é `--safety autonomous`. Uma sessão que nunca escolhe um modo mantém o padrão mais antigo: ferramentas somente leitura rodam sem pedido e toda outra ferramenta pergunta. É por isso que uma chamada `wc -l` perguntou em uma execução gravada embora seu rótulo fosse `safe`: a ferramenta `shell` carrega `readOnlyHint: false`.

### O que as execuções gravadas mostraram

Três comandos passaram por `strict` e `restricted` sem terminal. `echo` rodou em ambos porque o padrão allow casou. `rm -rf` foi recusado em ambos com `Tool 'shell' is denied by permissions configuration.` Apenas o `pwd` sem correspondência mudou entre os modos. Padrões do arquivo do agente e das configurações do usuário se mesclam, e um deny de qualquer lado vence.

### O que um hook pode e não pode mudar

Um hook `command` lê um objeto JSON em stdin, responde com JSON em stdout, bloqueia com código de saída 2 e dá timeout após 60 segundos por padrão. Um hook marcado `preempt_yolo` roda primeiro e nenhum modo ou regra allow pode contornar seu deny ou ask. Seu allow é apenas conselho: o hook gravado imprimiu `permission_decision: allow` nas três chamadas, e `rm` continuou negado e `strict` continuou perguntando para `pwd`. Dois hooks de transformação embutidos rodam em toda chamada porque `redact_secrets` fica ligado por padrão. Quando uma mensagem pediu três comandos, o hook rodou três vezes ao mesmo tempo e duas execuções escreveram no log juntas, então escreva cada registro em uma única escrita.

### A falha headless

Com `--exec` e sem terminal, `tool_call_confirmation` não tem ninguém para responder. O resultado da ferramenta vira `The user rejected the tool call.`, e o modelo contorna ou se repete. Uma execução não assistida precisa portanto de `restricted` mais regras `allow` explícitas para as ferramentas que precisa chamar.

## Follow-ups

- **Level 2:** Por que um comando somente leitura pediu confirmação quando nenhum modo estava definido? Expected: o padrão antigo permite apenas ferramentas somente leitura, e `shell` declara `readOnlyHint: false`, então seu rótulo não ajuda.
- **Level 3:** Um hook preemptivo retorna allow para uma chamada `rm`. Ela roda? Expected: não; um allow de um hook preemptivo é conselho, e o padrão deny bloqueia a chamada.
- **Level 3:** Seu log de hook tem meias linhas intercaladas. O que aconteceu? Expected: várias instâncias de hook rodaram ao mesmo tempo para uma mensagem; anexe cada registro com uma única escrita.
- **Level 4:** O que `restricted` deixa descoberto? Expected: qualquer coisa que não passe pelo runtime, uma ferramenta cujo rótulo esteja errado e o próprio host; rode o agente em um sandbox para isolamento.

## Wrong answers

- "`restricted` é uma fronteira de segurança, então o host está seguro." A documentação chama isso de camada extra contra chamadas indesejadas, aplicada no lado do cliente.
- "Use `autonomous` no CI para nada bloquear." Isso permite chamadas `destructive` também; `restricted` falha fechado nelas.
- "Um hook pode conceder uma chamada que `deny` bloqueia." Um deny de qualquer lado vence, e o allow de um hook é apenas conselho.

## Taught in

A [seção de permissões](../../../manuals/docker-sandboxes-101/sections/5-5-permissions-safety-and-hooks.md) registra os dois modos e a entrada do hook, e a [seção de execução](../../../manuals/docker-sandboxes-101/sections/5-1-docker-agent-run-new-and-doctor.md) mostra a confirmação headless que virou recusa.
