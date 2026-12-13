# Agendador de Iterações

> Um loop de pesquisa sem um agendador é uma fila com ilusões. O agendador é onde o loop decide o que parar de explorar, e essa decisão é todo o jogo.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 19 lições 50-53
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Modelar um fluxo de trabalho de pesquisa como uma fila de hipóteses alimentando slots de experimentos paralelos cujos resultados convergem de volta (fan-in).
- Executar múltiplos experimentos concorrentemente com asyncio para que o agendador mantenha todos os slots ocupados.
- Pontuar cada ramo (branch) de hipótese com UCB para que o agendador possa podar ramos de baixo rendimento sem abandonar a exploração.
- Distribuir (fan-out) resultados concluídos para um estágio de escrita de artigo e um estágio de re-enfileiramento para que um ramo de alto rendimento gere hipóteses de acompanhamento.
- Expor um trace por iteração com pontuações de ramos, ocupação de slots e decisões de poda.

```figure
ch-ucb-scheduler
```

## Por que um agendador, e não uma lista de tarefas

Uma lista de tarefas plana executa trabalhos na ordem de envio. Isso funciona bem quando cada trabalho é independente. A pesquisa não é independente: uma descoberta do experimento três altera a prioridade dos experimentos quatro e cinco. Um agendador que lê o fan-in de resultados e reordena a fila realiza mais trabalho útil por unidade de computação.

A escolha de design interessante é a regra de pontuação. Um pontuador ganancioso (greedy) sempre escolhe o líder atual e nunca explora. Um pontuador uniforme nunca aproveita o líder (exploit). UCB (upper confidence bound) é o caminho do meio: aproveitar o líder enquanto reserva capacidade para ramos que foram menos testados.

## O formato do sistema

```mermaid
flowchart LR
    Queue[Fila de hipóteses] --> Sched[Scheduler]
    Sched --> Slot1[Slot 1]
    Sched --> Slot2[Slot 2]
    Sched --> Slot3[Slot 3]
    Slot1 --> Bus[Barramento de resultados]
    Slot2 --> Bus
    Slot3 --> Bus
    Bus --> Score[Pontuador UCB]
    Score --> Queue
    Bus --> Paper[Fan-out de escrita de artigo]
```

A fila contém hipóteses. O agendador escolhe a hipótese com maior UCB quando um slot é liberado. Cada slot executa um experimento de forma assíncrona. Experimentos concluídos enviam seus resultados para o barramento. O barramento atualiza as estatísticas de UCB no ramo de origem e distribui (fan-out) para o estágio de escrita de artigo quando o rendimento de um ramo ultrapassa um limiar.

## O formato de Hypothesis

```mermaid
flowchart TB
    Hyp[Hypothesis] --> Id[id]
    Hyp --> Branch[branch id]
    Hyp --> Payload[dicionário payload]
    Hyp --> Stats[runs e soma de recompensas]
    Stats --> Runs[runs int]
    Stats --> Sum[reward sum float]
```

`branch` é a chave para as estatísticas de UCB. Múltiplas hipóteses podem compartilhar um ramo (o ramo é a direção de pesquisa; a hipótese é uma tentativa dentro dela). `runs` é a contagem de experimentos concluídos para aquele ramo, `reward_sum` é a recompensa acumulada. O UCB lê ambos.

## Pontuação UCB

A fórmula UCB usada nesta lição é a UCB1 clássica.

```math
\text{ucb}(\text{branch}) = \text{mean\_reward}(\text{branch}) + c \sqrt{ \frac{\ln(\text{total\_runs})}{\text{runs}(\text{branch})} }
```

`total_runs` é a contagem de todos os experimentos concluídos em todos os ramos. `c` é o peso de exploração; a lição usa `sqrt(2)` como padrão. Um ramo com zero execuções recebe `+inf` para que ramos não testados sejam sempre agendados primeiro. Um ramo com alta recompensa média mantém uma pontuação alta até que outros ramos o alcancem; um ramo que executa muitas vezes sem muita recompensa acaba eclipsado por alternativas menos executadas.

O portão de poda é separado do seletor. A poda remove um ramo de agendamentos futuros quando sua recompensa média cai abaixo de um piso absoluto (padrão `0.2`) após pelo menos `prune_after_runs` tentativas (padrão `3`). Isso mantém a fila limitada.

## Slots paralelos com asyncio

O agendador conduz experimentos com `asyncio.create_task`. Cada tarefa executa o executor de experimentos (um callable `async def`) que retorna um `Result`. O loop principal aguarda o conjunto de tarefas em andamento com `asyncio.wait(..., return_when=asyncio.FIRST_COMPLETED)` e dispara a atualização de pontuação a cada conclusão.

```mermaid
sequenceDiagram
    autonumber
    participant S as Scheduler
    participant Q as Fila de hipóteses
    participant R as Experiment runner
    participant T as Tarefas em andamento
    S->>Q: remover maior UCB
    S->>R: create_task(run(hypothesis))
    R-->>T: Result (tarefa conclui)
    S->>T: await wait(FIRST_COMPLETED)
    S->>S: atualizar estatísticas UCB
    S->>Q: re-enfileirar acompanhamentos
```

Três slots executam concorrentemente. O loop principal nunca bloqueia em um único experimento. O agendador continua iniciando novas tarefas assim que um slot é liberado, até que tanto a fila esteja vazia quanto não haja tarefas em andamento.

## Fan-out: gatilhos de artigo

Quando a recompensa média de um ramo ultrapassa `paper_threshold` (padrão `0.7`) e esse ramo ainda não produziu um artigo, o agendador envia um evento `paper.trigger` para uma lista de saída. Downstream, o escritor de artigos da lição cinquenta e quatro pegaria isso. Nesta lição, o gatilho é capturado como uma lista para que os testes possam verificá-lo.

## Fan-out: hipóteses de acompanhamento

Quando um resultado de alto rendimento chega, o agendador pode chamar o `expander` fornecido pelo usuário para produzir uma ou mais hipóteses de acompanhamento no mesmo ramo. O expander é uma função pura de `Result` para `list[Hypothesis]`. A lição entrega um expander determinístico que produz dois acompanhamentos para qualquer resultado cuja recompensa exceda o limiar do artigo.

## Orçamentos

Dois orçamentos protegem o agendador contra loops descontrolados.

```text
max_experiments    : contagem total de experimentos executados em todos os ramos
max_seconds        : limite de tempo de relógio (tempo asyncio)
```

Quando qualquer um deles é atingido, o agendador para de agendar novas tarefas, aguarda as que estão em andamento e retorna o trace final. O trace inclui um `stop_reason`.

## O Trace e o relatório final

Cada decisão de agendamento (escolha, despacho, resultado, poda, fan-out) emite um evento. O relatório final resume as estatísticas por ramo, o total de execuções, o tempo total de relógio e os gatilhos de artigo disparados. A próxima lição, a demonstração ponta a ponta, lê esse relatório para conduzir o escritor de artigos.

## Como ler o código

`code/main.py` define `Hypothesis`, `Result`, `BranchStats`, `IterationScheduler` e uma fábrica `make_deterministic_runner` que retorna um executor de experimentos asyncio com recompensas previsíveis. O executor dorme por um `delay_ms` fixo (padrão `5ms`) para que a concorrência seja observável.

`code/tests/test_scheduler.py` cobre: UCB escolhe ramos não testados primeiro, ocupação de slots paralelos, gatilhos de artigo quando o limiar é ultrapassado, poda de ramos após tentativas de baixo rendimento, hipóteses de acompanhamento em fan-out e saída por orçamento (tanto contagem de experimentos quanto tempo de relógio).

## Indo além

Três extensões que uma implementação real vai querer. Primeiro, estatísticas de UCB persistentes entre sessões: as estatísticas atuais vivem na memória; um agendador real faria checkpoint delas para que uma reinicialização preserve o orçamento de exploração já gasto. Segundo, pontuação multiobjetivo: em vez de uma recompensa escalar, cada resultado emite um vetor e o UCB se torna um seletor estilo Pareto. Terceiro, bandits contextuais: o seletor condiciona nas características da hipótese (comprimento, complexidade) para que hipóteses semelhantes compartilhem a exploração.

O agendador é o lugar onde a pesquisa se torna mais do que uma lista de tarefas. Uma vez que o UCB está conectado e os slots rodam em paralelo, todas as outras melhorias se compõem em cima disso.
