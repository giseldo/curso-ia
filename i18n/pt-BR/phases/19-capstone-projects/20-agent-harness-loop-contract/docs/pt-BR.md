# Contrato do Loop do Harness de Agente

> O harness é o agente. O modelo é um coprocessador. Esta lição congela o contrato do loop no qual você pode conectar qualquer modelo.

**Tipo:** Build
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13 lições 01-07, Fase 14 lição 01
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Especificar um loop de harness de agente como uma máquina de estados determinística com transições explícitas.
- Implementar dez tópicos de hooks de ciclo de vida nos quais os operadores conectam políticas, telemetria e guardrails.
- Definir dois pontos de parada (pull points) onde o loop devolve o controle ao chamador e retoma com uma nova entrada.
- Aplicar orçamentos por sessão (turnos, chamadas de ferramentas, tempo de relógio) sem vazar estado parcial ao exceder.
- Emitir um fluxo tipado de onze tipos de eventos para que UIs e rastreadores downstream possam assinar sem inspecionar o loop diretamente.

```figure
cf-loop-contract
```

## O enquadramento

Um agente de codificação que roda de forma autônoma por quarenta turnos não é um loop de chat. É uma máquina de estados cujos nós o operador pode interceptar e cujas arestas o operador pode auditar. Uma vez que você escreve o contrato, trocar modelos, ferramentas ou políticas deixa de ser uma refatoração. Torna-se uma chamada de registro.

Esta lição constrói esse contrato. Nomeamos seis estados, dez tópicos de hooks, dois pontos de parada (pull points), onze tipos de eventos e um envelope de orçamento. Todo o resto no harness (registro de ferramentas, transporte JSON-RPC, dispatcher, planejador) se conecta a esse formato.

## Os estados

O loop tem seis estados. Cinco são ativos. Um é terminal.

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> PLANNING: run(goal)
    PLANNING --> EXECUTING: plan committed
    EXECUTING --> AWAITING_TOOL: tool_call needed
    AWAITING_TOOL --> REFLECTING: result
    EXECUTING --> REFLECTING: no_tool step done
    REFLECTING --> EXECUTING: next step
    REFLECTING --> PLANNING: replan
    REFLECTING --> DONE: goal_met
    PLANNING --> DONE: no_plan
    DONE --> [*]
```

`IDLE` é o único ponto de entrada legal. `DONE` é a única saída legal. `AWAITING_TOOL` é o único estado que gera um pull point por si só. O segundo pull point, `on_pause`, não é um estado: ele dispara a partir de qualquer estado ativo quando o orçamento se esgota ou um hook solicita revisão. Toda outra transição é interna.

A máquina de estados é determinística. Dado o mesmo log de eventos, o harness entra novamente no mesmo estado. Essa propriedade é o que permite reproduzir sessões para depuração sem chamar o modelo novamente.

## Os tópicos de hooks

Hooks são a costura do operador no loop. O harness dispara dez tópicos. Cada tópico aceita qualquer número de assinantes. Os assinantes disparam na ordem de registro. Um assinante pode mutar o payload, lançar uma exceção para abortar o turno ou retornar um sentinela para pular o próximo passo.

```text
before_plan         after_plan
before_tool_call    after_tool_call
before_step         after_step
on_error
on_pause
on_budget_exceeded
on_complete
```

O formato espelha o que Claude Code, Cursor e OpenCode convergiram até meados de 2025. Os nomes são funcionais, não de marca. Um hook que bloqueia `rm -rf` vive em `before_tool_call`. Um hook que envia um span do OpenTelemetry vive em `after_step`. Um hook que retoma uma sessão pausada vive em `on_pause`.

## Os pontos de parada (pull points)

O loop devolve o controle duas vezes. Primeiro em `AWAITING_TOOL` quando não consegue avançar sem um resultado de ferramenta. Segundo em `on_pause` quando o orçamento se esgota ou um hook solicita explicitamente revisão humana.

Um pull point não é uma exceção. É um retorno. O chamador inspeciona o estado do harness, busca o que o harness pediu e chama `resume(payload)`. O harness retoma de onde parou. Esse é o mesmo formato de um gerador Python. O transporte sobre o pull point é sua escolha. Em uma TUI é um pressionar de tecla. Sobre MCP é `tools/call`. Sobre uma fila é um poll de job.

## O fluxo de eventos

O loop anexa eventos a um fluxo tipado em pontos específicos do contrato. O fluxo é append-only e os assinantes podem reproduzir a partir de qualquer deslocamento. Os onze tipos de eventos implementados são:

- `session.start` — emitido uma vez quando `run(goal)` é chamado
- `plan.draft` — emitido quando o planejador retorna um rascunho de plano
- `plan.commit` — emitido depois que o rascunho é confirmado como o plano ativo
- `step.start` — emitido no início de cada passo em execução
- `step.end` — emitido no fim de cada passo em execução
- `tool.call` — emitido quando um passo que exige ferramenta devolve o controle ao chamador
- `tool.result` — emitido na retomada com um resultado de ferramenta
- `tool.error` — emitido na retomada com um erro ou quando um hook aborta a chamada
- `budget.warn` — emitido quando um limite de orçamento é atingido
- `session.pause` — emitido quando o loop pausa (orçamento ou hook)
- `session.complete` — emitido uma vez quando o loop atinge `DONE`

Os eventos não duplicam os payloads dos hooks. Hooks são imperativos (mutar, abortar). Eventos são observacionais (registrar, enviar). Trate-os como ortogonais.

## O envelope de orçamento

Uma sessão carrega três limites. Contagem de turnos, contagem de chamadas de ferramenta, segundos de relógio. Cada turno incrementa os turnos em um. Cada chamada de ferramenta incrementa as chamadas de ferramenta em um. O tempo de relógio é verificado em cada transição de estado. Quando qualquer limite é atingido, o loop dispara `on_budget_exceeded`, emite `budget.warn` e então transiciona para `IDLE` com um motivo de orçamento excedido no próximo pull point.

O orçamento não é um interruptor de morte. É uma devolução de controle. O chamador decide se estende o orçamento e retoma, ou se encerra a sessão.

## O que esta lição não faz

Ela não chama um modelo. Não registra ferramentas reais. Não implementa um transporte. Essas são as próximas quatro lições. Esta lição fixa o contrato para que as próximas quatro possam se conectar a ele sem reescrever.

O planejador determinístico em `main.py` é um substituto provisório. Ele retorna um plano fixo de três passos, dois dos quais exigem um resultado de ferramenta. O ponto é o loop, não o plano.

## Como ler o código

`HarnessLoop` é a classe principal. Ela mantém estado, dispara hooks, emite eventos. `Budget` rastreia limites. `Event` é o envelope tipado no fluxo. `HookRegistry` é a tabela de despacho. `_transition` é a única função que altera o estado, então as invariantes da máquina de estados vivem em um só lugar.

Leia `main.py` de cima a baixo. Depois leia `code/tests/test_loop.py`. Os testes fixam cada transição e cada ordem de disparo de hooks.

## Indo além

A parte mais difícil de construir um harness em produção não é a máquina de estados. É tornar o contrato aplicável. O contrato precisa sobreviver a um hot reload do planejador. Precisa sobreviver a uma ferramenta que retorna JSON malformado. Precisa sobreviver a um hook que lança exceção em `before_tool_call` a dois terços de uma sessão de quarenta turnos. Os testes desta lição exercitam esses modos de falha. Execute-os. Quebre-os. Adicione casos.

A próxima lição adiciona o registro de ferramentas. Depois disso, o transporte JSON-RPC. Depois disso, o dispatcher. Até a lição vinte e quatro, o loop neste arquivo estará executando um plano real contra ferramentas reais com orçamentos reais aplicados.
