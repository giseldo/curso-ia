---
id: a-hook-aborts-the-tool-call
title: "Leia o harness: um hook aborta a chamada de ferramenta"
card: agents
kind: code-reading
level: 3
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [coding, debugging]
tags: [harness, hooks, state-machine, event-stream, pull-point]
minutes: 12
lessons: [phases/19-capstone-projects/20-agent-harness-loop-contract]
manuals: []
practice: []
cheatsheet: [agent-harness, agent-state-graphs]
related: [agents/budget-exhausted-looks-like-an-answer]
updated: 2026-11-03
---

Leia este trecho do loop do harness. Um subscriber em `before_tool_call` lança `HookAbort` no segundo passo de um plano de três passos, porque o nome da ferramenta está em uma lista de bloqueio. Rastreie o que o loop faz em seguida: quais eventos ele emite, quais hooks disparam, em qual estado ele entra e o que o chamador recebe.

```python
step = self._plan[self._cursor]
self.hooks.fire("before_step", {"step": step})
self._emit("step.start", {"step_id": step.id, "desc": step.description})
if step.requires_tool:
    try:
        self.hooks.fire("before_tool_call", {"step": step})
    except HookAbort as exc:
        step.error = f"hook_abort:{exc}"
        self._emit("tool.error", {"step": step.id, "error": step.error})
        self.hooks.fire("on_error", {"step": step, "error": step.error})
        self._transition(State.REFLECTING)
        return self._step()
    self.budget.tool_calls += 1
    self._emit("tool.call", {"step": step.id, "tool": step.tool_name, "args": step.tool_args})
    self._transition(State.AWAITING_TOOL)
    self._emit("step.end", {"step_id": step.id, "outcome": "awaiting_tool"})
    self.hooks.fire("after_step", {"step": step, "outcome": "awaiting_tool"})
    return PullRequest(reason="tool_call", state=self.state, payload={...})
```

## Short answer

O aborto é tratado dentro do loop, não lançado para o chamador. O loop registra o erro no passo, emite `tool.error`, dispara `on_error`, muda para o estado de reflexão e chama a si mesmo novamente. A reflexão avança o cursor e conta um turno, então o passo negado é pulado, não reexecutado, e o loop segue para o terceiro passo. O chamador nunca vê o aborto como exceção: ele recebe o próximo pull request da chamada de ferramenta do terceiro passo ou a conclusão, ou uma pausa por orçamento excedido se algum limite acabar antes, e pode ler o passo negado no stream de eventos.

## Full answer

### Passo a passo

1. `before_step` dispara e `step.start` é emitido para o passo dois.
2. `before_tool_call` dispara. O subscriber lança `HookAbort`.
3. O loop grava `hook_abort:<reason>` em `step.error`.
4. Ele emite `tool.error` com o id do passo e o texto do erro.
5. Ele dispara `on_error` com o passo e o erro.
6. Ele faz a transição para `REFLECTING`. A tabela de transições permite ir de executando para refletindo.
7. Ele chama `_step()` novamente. No ramo de reflexão o cursor avança para o passo três e a contagem de turnos sobe em um.
8. O passo três exige uma ferramenta, então o loop dispara seus hooks, contabiliza uma chamada de ferramenta, emite `tool.call`, faz a transição para `AWAITING_TOOL`, emite `step.end`, dispara `after_step` e retorna um pull request com motivo `tool_call`.

### O que não aconteceu

- Nenhum evento `tool.call` para o passo dois, e nenhum incremento no contador de chamadas de ferramenta, porque o aborto ocorreu antes de ambos.
- Nenhum evento `step.end` e nenhum hook `after_step` para o passo dois. O caminho de aborto deixa o passo sem um evento de fechamento. Essa é uma lacuna que vale apontar: um subscriber que pareia `step.start` com `step.end` vê um passo em aberto.
- Nenhuma nova tentativa. O contrato pula o passo e reflete. Uma política de retry viveria no planejador, que pode devolver um novo plano a partir da reflexão.

### Por que esse formato

Hooks são imperativos e podem mutar, abortar ou pular. Eventos são observacionais e apenas registram. O aborto é uma decisão de hook, e o registro dela é um evento, então um tracer inscrito no stream enxerga a negação sem inspecionar o loop. A máquina de estados é determinística, de modo que reproduzir o mesmo log de eventos reentra no mesmo estado sem chamar um modelo.

### Como o chamador fica sabendo da negação

O pull request que ele recebe é o do passo três. Para enxergar a negação, ele lê o stream de eventos buscando `tool.error` com o prefixo `hook_abort`, ou registra um subscriber em `on_error`. Um harness de produção também colocaria o passo negado nas tentativas que falharam do handoff.

## Follow-ups

- **Level 3:** O aborto acontece no último passo do plano. O que o chamador recebe? Expected: um resultado de sessão com motivo `goal_met`, porque a reflexão move o cursor para além do fim, mesmo que o último passo nunca tenha rodado, então o chamador precisa ler os eventos para ver o passo negado.
- **Level 3:** Por que o loop contabiliza o turno na reflexão e não na execução? Expected: um turno é um passo concluído, e a reflexão é onde o loop decide se avança, replaneja ou termina.
- **Level 4:** Qual invariante `_transition` protege, e o que quebraria sem ele? Expected: apenas os pares de estado listados são válidos, então um bug que passasse direto de aguardando ferramenta para executando lançaria erro em vez de corromper o replay.
- **Level 4:** Como você faria o caminho de aborto emitir um `step.end` correspondente? Expected: emitindo `step.end` com resultado `aborted` antes da transição, para que todo início tenha um fim e o tracer consiga pareá-los.

## Wrong answers

- "HookAbort se propaga para o chamador como exceção." O loop captura o erro, registra e continua, então o chamador vê o próximo pull request ou o resultado.
- "O passo negado é tentado novamente com outra ferramenta." O contrato pula para a reflexão e avança o cursor, e uma nova tentativa exige que o planejador retorne um novo plano.
- "O contador de chamadas de ferramenta sobe porque uma chamada foi tentada." O contador só incrementa depois que o hook passa, então uma chamada negada não gasta orçamento.

## Taught in

O [contrato de loop do harness de agente](../../../phases/19-capstone-projects/20-agent-harness-loop-contract/) define os estados, os tópicos de hook, o stream de eventos e esse caminho de aborto.
