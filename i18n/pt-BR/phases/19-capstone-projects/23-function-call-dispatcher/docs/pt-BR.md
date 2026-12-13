# Dispatcher de Chamada de Função

> O dispatcher é onde o harness paga por cada promessa que o esquema fez. Timeouts, retentativas, deduplicação, mapeamento de erros. Tudo em uma única costura.

**Tipo:** Build
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13 lições 01-07, Fase 14 lição 01
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Envolver um handler de ferramenta em um timeout por chamada que retorna um erro tipado em vez de travar o loop.
- Aplicar retentativa com backoff exponencial, jitter e uma contagem máxima de tentativas.
- Deduplicar retentativas em uma chave de idempotência para que uma retentativa que concorre com um original lento não execute duas vezes.
- Mapear exceções de handler e falhas de transporte para um único envelope de erro que o loop do harness já entende.
- Limitar o despacho paralelo com um limite de concorrência para que um fan-out de quarenta chamadas de ferramentas não esgote o loop de eventos.

```figure
cf-dispatch-retry
```

## Onde o dispatcher se posiciona

Entre o loop do harness (lição vinte) e o registro de ferramentas (lição vinte e um). O transporte (lição vinte e dois) alimenta o loop. O loop entrega uma chamada de ferramenta ao dispatcher. O dispatcher chama o registro, executa o handler e retorna um resultado ou um envelope de erro no formato JSON-RPC.

```mermaid
flowchart TD
    loop[harness loop]
    disp[dispatcher]
    reg[tool registry]
    handler[handler]
    loop --> disp
    disp -->|get name| reg
    disp -->|validate args| reg
    disp -->|asyncio.wait_for handler args timeout| handler
    handler -->|success| disp
    handler -->|TimeoutError -> retry or fail| disp
    handler -->|Exception -> map to error code| disp
    disp -->|Ok result or DispatchError| loop
```

O dispatcher é a única camada que conhece temporizadores, retentativas e idempotência. O loop não conhece. O registro não conhece. O handler não conhece. Esse isolamento é o objetivo.

## Timeouts

Cada ferramenta tem um timeout padrão. O registro no catálogo carrega `timeout_ms`. O dispatcher o substitui por uma substituição por chamada quando o harness passa uma. Usamos `asyncio.wait_for`. No timeout, a tarefa do handler é cancelada e o dispatcher retorna `DispatchError(kind="timeout")`.

Um timeout não é um erro retentável por padrão para ferramentas não idempotentes. Um `db.write` que deu timeout pode ou não ter sido confirmado. Tentar novamente duplica a escrita. O dispatcher honra a flag `idempotent` do registro no catálogo. Ferramentas idempotentes tentam novamente. Ferramentas não idempotentes não tentam.

## Retentativas com backoff exponencial

A política de retentativa é de no máximo três tentativas. O backoff é exponencial com jitter.

```text
attempt 1  -> delay 0
attempt 2  -> delay 0.1s * (1 + random[0..0.5])
attempt 3  -> delay 0.4s * (1 + random[0..0.5])
```

Apenas erros `timeout` e `transient` são retentados. Um erro `schema`, um `not_found` ou um erro `internal` não é retentado. Erros de esquema são determinísticos. Tentar novamente não altera o resultado e queima o orçamento.

O loop de retentativas respeita o orçamento do harness. Se o orçamento do chamador tiver zero chamadas de ferramenta restantes, o dispatcher falha rápido na primeira tentativa e retorna `kind="budget_exceeded"`.

## Deduplicação por chave de idempotência

Uma retentativa que dispara enquanto o original ainda está em andamento é um bug real de produção. A primeira chamada trava em quatro vírgula nove segundos (logo abaixo do timeout). A retentativa dispara em cinco segundos. Agora duas requisições concorrem contra o mesmo backend. Se a ferramenta for `payments.charge`, você cobrou duas vezes.

O dispatcher aceita uma `idempotency_key` opcional. Se a mesma chave estiver em andamento quando uma chamada chegar, o dispatcher aguarda no future em andamento e retorna seu resultado. O cache mantém as chaves por sessenta segundos após a conclusão para absorver retentativas tardias.

A chave é responsabilidade do chamador. O harness a deriva do planejador: `f"{step_id}:{tool_name}:{hash(args)}"`. O dispatcher não inventa chaves, porque derivar uma chave apenas dos argumentos faz duas chamadas semanticamente diferentes parecerem iguais.

## Envelope de erro

Um despacho com falha retorna um único formato.

```text
DispatchError
  kind        : "timeout" | "transient" | "schema" | "not_found" | "internal" | "budget_exceeded"
  message     : str
  attempts    : int
  jsonrpc_code: int   (one of -32601, -32602, -32603)
```

O loop do harness mapeia `kind` para o próximo estado. `schema` e `not_found` vão para `on_error` e disparam um replanejamento. `timeout` e `transient` vão para `on_error` e podem ou não replanejar dependendo das tentativas. `budget_exceeded` dispara `on_budget_exceeded`.

## Limite de concorrência em fan-out

`gather(*calls)` executa todas as corrotinas simultaneamente. Com quarenta chamadas de ferramentas, são quarenta sockets abertos ou quarenta pipes de subprocesso. A maioria dos backends não gosta de quarenta conexões paralelas de um único cliente.

O dispatcher envolve `gather` em um semáforo. O limite padrão de concorrência é oito. Cada chamada adquire o semáforo antes de despachar e libera na conclusão. O chamador vê uma saída no formato de `gather`, mas o agendamento real é limitado.

## Fluxo para uma chamada

```mermaid
flowchart TD
    start([caller: dispatch name, args, opts])
    validate[registry.validate name, args]
    schema_err[DispatchError kind=schema]
    idem_check{idempotency cache?}
    in_flight[await existing future]
    cached[return cached result]
    attempt[asyncio.wait_for handler args, timeout]
    success[cache + return result]
    timeout_branch{TimeoutError + idempotent?}
    retry[retry with backoff]
    fail[DispatchError]
    transient_branch{TransientError?}
    other[map Exception to kind, no retry]
    exhausted[DispatchError]

    start --> validate
    validate -->|errors| schema_err
    validate -->|ok| idem_check
    idem_check -->|hit in flight| in_flight
    idem_check -->|hit recent| cached
    idem_check -->|miss| attempt
    attempt --> success
    attempt --> timeout_branch
    timeout_branch -->|yes| retry
    timeout_branch -->|no| fail
    attempt --> transient_branch
    transient_branch -->|yes, attempts left| retry
    transient_branch -->|exhausted| exhausted
    attempt --> other
    retry --> attempt
```

## Como ler o código

`code/main.py` define `Dispatcher`, `DispatchError` e `TransientError`. O dispatcher recebe um registro na construção. O método assíncrono `dispatch(name, args, ...)` é o único ponto de entrada. Timeouts por tentativa são aplicados em linha dentro de `_run_with_retries` usando `asyncio.wait_for`. `gather_bounded(calls)` executa muitos despachos com o limite de concorrência.

`code/tests/test_dispatcher.py` cobre disparo de timeout, retentativa em erro transiente, ausência de retentativa em erro de esquema, deduplicação por idempotência (duas chamadas concorrentes com a mesma chave colapsam para uma invocação do handler) e limitação de concorrência (o semáforo em ação).

Os testes usam `asyncio.sleep(0)` e handlers determinísticos baseados em `Counter`, então terminam em milissegundos e não dependem de tempo de relógio.

## Indo além

Duas extensões que dispatchers de produção adicionam. Primeiro, logging estruturado em cada transição (o que o fluxo de eventos do loop já lhe dá, mas o dispatcher também deve emitir eventos `dispatch.attempt` e `dispatch.retry`). Segundo, circuit breakers: após N falhas em uma janela, uma ferramenta ganha um período de resfriamento onde despachos retornam imediatamente com `kind="circuit_open"` em vez de tentar o handler. Ambos se encaixam em cima deste dispatcher sem alterar o contrato.

A lição vinte e quatro cola o dispatcher a um agente de planejamento e execução para que você veja todas as quatro peças em movimento.
