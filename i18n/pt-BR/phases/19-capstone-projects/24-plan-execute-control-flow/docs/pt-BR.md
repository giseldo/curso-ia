# Fluxo de Controle Plan-Execute

> Um plano que não sobrevive a uma falha é um script. Um script que consegue replanejar é um agente. Construa o replanejador primeiro.

**Tipo:** Build
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13 lições 01-07, Fase 14 lição 01
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Representar um plano como uma lista ordenada de passos tipados para que o executor possa raciocinar sobre progresso e resultado.
- Executar passos sequencialmente com um repasse controlado de falha de volta ao planejador.
- Replanejar a partir do cursor atual com o erro anterior no contexto para que o próximo plano seja informado.
- Emitir um diff de plano em cada revisão para que um rastreador ou UI downstream possa mostrar por que o plano mudou.
- Aplicar dois orçamentos: um teto rígido de passos e um teto rígido de replanejamentos.

```figure
cg-plan-replan
```

## Plan and execute, não chain-of-thought

Um agente chain-of-thought emite tokens e deixa o loop adivinhar onde a chamada de ferramenta termina. Um agente plan-and-execute emite um plano estruturado primeiro, depois executa cada passo deterministicamente. O plano é um dado que o harness pode introspectar. A execução é o harness rodando esse dado através de um dispatcher.

Duas peças. Um planejador que produz um plano. Um executor que roda o plano. O trabalho interessante é o que acontece quando o executor encontra uma falha. Três opções:

```text
1. Abort         (return failed, surface the error)
2. Skip          (mark step failed, continue with the rest)
3. Replan        (hand the error to the planner, get a new plan from the cursor)
```

Replanejar é o que transforma um script em um agente.

## O formato do Step

```text
Step
  id              : int           (monotonic within a plan revision)
  tool_name       : str
  args            : dict
  expected_outcome: str           (planner's stated success condition)
  result          : Any | None
  error           : str | None
```

`expected_outcome` é uma frase curta que o planejador emite junto com o passo. Ela não é aplicada pelo executor. Serve para duas coisas: o replanejador a lê ao revisar o plano; o fluxo de eventos a emite para que um rastreador possa mostrar "este passo deveria fazer X".

## O formato do planejador

```python
def planner(goal: str, history: list[Step], last_error: str | None) -> list[Step]:
    ...
```

Uma função pura. `goal` é o objetivo do usuário. `history` são os passos já executados (com resultados e erros preenchidos). `last_error` é None na primeira chamada e a mensagem de falha mais recente em cada chamada subsequente. O planejador retorna o próximo plano começando do cursor.

O planejador não sabe sobre o executor. Não sabe sobre retentativas. Não sabe sobre timeouts. Ele produz um plano. Só isso.

## O executor

O executor é uma pequena máquina de estados. Cada passo roda através do dispatcher. O resultado é uma de três coisas: sucesso, falha replanejável, falha fatal. Falhas replanejáveis retornam ao planejador. Falhas fatais (orçamento excedido, teto de replanejamento atingido) retornam um resultado de sessão `FAILED`.

```mermaid
stateDiagram-v2
    [*] --> EXEC
    EXEC --> NEXT: success
    NEXT --> EXEC: n+1 < len(plan)
    NEXT --> DONE: n+1 == len(plan)
    EXEC --> REPLAN: failure
    REPLAN --> EXEC: new plan, replans_used < max_replans
    REPLAN --> FAILED: replans_used >= max_replans
    FAILED --> [*]
    DONE --> [*]
```

## Diffs de plano na revisão

Quando o planejador retorna um novo plano após uma falha, o executor emite um evento `plan.diff` com três campos.

```text
removed: list of step ids that were in the old plan and are not in the new
added  : list of step ids in the new plan that were not in the old
revised: list of step ids whose tool_name or args changed
```

Um rastreador ou UI pode renderizar isso como um riscado nos passos removidos e um destaque nos adicionados. O ponto não é o formato do diff. O ponto é que a revisão é um evento visível, não uma reescrita silenciosa.

## Dois orçamentos, ambos rígidos

`max_steps` limita o total de execuções de passos em toda a sessão, incluindo replanejamentos. O padrão é doze. Tentativas com falha também contam. Um plano de cinco passos que falha no último passo gastou cinco execuções. Se cada replanejamento tentar novamente esse passo e adicionar três novos, e o último passo da primeira revisão falhar novamente, a contagem é nove, e a segunda revisão precisa de mais quatro: treze. O executor roda o décimo segundo, recusa o décimo terceiro e retorna FAILED com motivo `step_budget`.

`max_replans` limita o número de vezes que o planejador é chamado após o primeiro plano. O padrão é cinco. Esse é o limite mais importante. Um planejador que retorna o mesmo plano quebrado cinco vezes seguidas entraria em loop até o orçamento de passos pegá-lo. Limitar replanejamentos torna a falha mais rápida e o motivo mais claro.

## O planejador determinístico nesta lição

Não chamamos um modelo nesta lição. A lição entrega um planejador determinístico que escolhe um plano com base em `last_error`.

```text
last_error is None    -> emit a four-step plan
last_error matches X  -> emit a three-step plan that routes around X
last_error matches Y  -> emit a two-step plan that gives up gracefully
otherwise             -> return [] (signals nothing to replan)
```

Isso é suficiente para testar o comportamento do executor em cada caminho de transição: sucesso, replanejamento único, replanejamento duplo, esgotamento de replanejamento e esgotamento de orçamento de passos.

## Formato do resultado

```text
SessionResult
  status      : "completed" | "failed"
  reason      : str     ("goal_met" | "step_budget" | "replan_budget" | "no_plan")
  history     : list[Step]
  revisions   : list[PlanDiff]
  events      : list[Event]
```

O loop do harness da lição vinte pode ler isso diretamente. O dispatcher da lição vinte e três é o que executa cada passo. O registro da lição vinte e um valida os argumentos de cada passo. O transporte da lição vinte e dois exporia todo esse fluxo sobre JSON-RPC para um cliente de modelo.

## Como ler o código

`code/main.py` define `PlanExecuteAgent`, `Step`, `PlanDiff`, `SessionResult` e o planejador determinístico. O executor é um único método `run(goal)` que retorna um `SessionResult`. O diff de plano é computado comparando ids de passos e tuplas `(tool_name, args)`.

`code/tests/test_agent.py` cobre um sucesso linear, uma falha no meio do plano que replaneja uma vez, esgotamento de replanejamento que retorna `failed:replan_budget`, esgotamento de orçamento de passos e o formato do evento plan-diff.

## Indo além

Duas extensões que você vai querer assim que conectar isso a um modelo real. Primeiro, cache de plano parcial: quando um plano tem sucesso nos primeiros três de seis passos e depois falha, você não quer reexecutar os três primeiros. O executor já mantém o histórico; o planejador só precisa lê-lo. Segundo, ramificações paralelas: o executor atual é estritamente sequencial. Um planejador que emite uma ramificação independente (`gather_step` em vez de `next_step`) pode rodar duas chamadas de ferramenta concorrentemente através do dispatcher.

Ambas adicionam complexidade real. Ambas são mais fáceis de adicionar uma vez que o executor linear esteja fixado. É isso que esta lição faz.
