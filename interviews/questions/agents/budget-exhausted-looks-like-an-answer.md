---
id: budget-exhausted-looks-like-an-answer
title: "Leia o loop: o que o chamador recebe no limite"
card: agents
kind: code-reading
level: 2
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [coding, debugging]
tags: [agent-loop, turn-budget, code-reading, return-type]
minutes: 8
lessons: [phases/14-agent-engineering/01-the-agent-loop, phases/19-capstone-projects/20-agent-harness-loop-contract]
manuals: []
practice: []
cheatsheet: [agent-harness]
related: [agents/the-agent-loops-forever]
updated: 2026-11-03
---

Leia este método `run` do loop de agente didático. Um chamador exibe a string retornada ao usuário como resposta final. O que está errado com o contrato e como você o alteraria?

```python
def run(self, user_message: str) -> str:
    self.history.append(Turn(kind="user", content=user_message))
    for step in range(self.max_turns):
        reply = self.llm.respond(self.history)
        if reply["kind"] == "finish":
            self.history.append(Turn(kind="final", content=reply["content"]))
            return reply["content"]
        thought = reply.get("thought", "")
        self.history.append(Turn(kind="thought", content=thought))
        call = ToolCall(name=reply["action"], args=reply.get("args", {}))
        observation = self.tools.dispatch(call)
        self.history.append(Turn(kind="action", content=call.name, tool_call=call, observation=observation))
    self.history.append(Turn(kind="final", content="budget exhausted"))
    return "budget exhausted"
```

## Short answer

O método retorna uma string simples nos dois casos, então o chamador não consegue distinguir uma resposta real de uma execução que atingiu o teto. O texto `budget exhausted` chega ao usuário como se o modelo tivesse falado isso. A correção é retornar um resultado tipado com um motivo, ou ceder o controle como faz o contrato do harness, para que o chamador decida se estende o orçamento ou para.

## Full answer

### O que o código faz

O loop executa no máximo `max_turns` iterações. Cada iteração pede ao modelo uma resposta. Uma resposta `finish` encerra a execução e retorna seu conteúdo. Qualquer outra resposta é uma ação: o loop registra o pensamento, despacha a ferramenta e anexa a observação. Quando o loop fica sem iterações, ele anexa um turno final com o texto `budget exhausted` e retorna esse texto.

### Os três problemas

1. **Um único tipo de retorno para dois desfechos.** Uma execução concluída e uma execução interrompida pelo limite ambas retornam `str`. O chamador não tem nenhum campo para testar. Qualquer código que mostra o resultado ao usuário exibe a mensagem de limite como resposta.
2. **O limite é um beco sem saída.** O estado parcial está em `self.history`, mas nada informa ao chamador que a execução pode continuar. O contrato do harness trata o orçamento como uma pausa: ele emite `budget.warn`, dispara `on_budget_exceeded` e retorna um pull request com um motivo. O chamador inspeciona o estado e chama `resume`.
3. **Uma resposta sem ação e sem finish quebra tudo.** O código lê `reply["action"]` para toda resposta que não seja finish. Um modelo que responde em texto corrido sem chamada de ferramenta lança um `KeyError`. A lição lista um turno sem chamadas de ferramenta como uma condição normal de parada.

### A mudança

Retorne um objeto de resultado pequeno com o texto final, um motivo como `finished`, `budget` ou `no_tool_call`, e a contagem de turnos. Mantenha o histórico no objeto para que o chamador possa retomar ou fazer handoff. Trate uma resposta sem ação como parada, não como erro. Mantenha o orçamento como um teto nesta chamada e deixe o chamador decidir o que fazer depois dele.

## Follow-ups

- **Level 2:** Onde fica o formatador de observação neste código? Expected: dentro de `tools.dispatch`, que retorna uma string de erro para ferramenta desconhecida, argumentos inválidos ou exceção, para que o modelo sempre receba uma string de volta.
- **Level 2:** Uma ferramenta lança uma exceção. O que o modelo enxerga no turno seguinte? Expected: uma observação que começa com `error:` e carrega o tipo e o texto da exceção, permitindo que ele corrija a chamada.
- **Level 3:** Como o harness sabe para qual estado voltar após uma pausa por orçamento? Expected: ele registra o estado anterior antes de pausar, zera os contadores ao retomar e reentra em execução ou reflexão a partir desse registro.
- **Level 3:** Qual propriedade do harness torna um trace salvo reproduzível sem um modelo? Expected: a máquina de estados é determinística, então o mesmo log de eventos reentra no mesmo estado.

## Wrong answers

- "Retorne uma string vazia ao atingir o limite e o chamador trata." Uma string vazia ainda é uma string, e o chamador continua sem código de motivo para testar.
- "Lance uma exceção ao atingir o limite." O histórico parcial é útil, e uma exceção força o chamador a recomeçar do zero em vez de retomar.
- "Defina o máximo de turnos alto o suficiente para nunca atingir o limite." O limite existe para a execução que não converge, e um limite alto só torna essa execução mais longa.

## Taught in

A [lição do loop de agente](../../../phases/14-agent-engineering/01-the-agent-loop/) entrega esse loop, e o [contrato de loop do harness de agente](../../../phases/19-capstone-projects/20-agent-harness-loop-contract/) substitui a string por um ponto de pausa que o chamador retoma.
