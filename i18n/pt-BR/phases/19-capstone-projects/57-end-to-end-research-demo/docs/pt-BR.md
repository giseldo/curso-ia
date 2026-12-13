# Demonstração de Pesquisa Ponta a Ponta

> Uma demonstração é o lugar onde cada contrato que você escreveu antes precisa se compor. Se qualquer um deles vazar, a demonstração é a lição que captura o vazamento.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 19 lições 50-53
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Conectar o loop de pesquisa automática ponta a ponta: semente de hipótese, executor de experimentos, agendador, loop crítico, escritor de artigos.
- Compor as primitivas das quatro lições anteriores da Trilha D por meio de importações Python simples, sem um framework.
- Executar o loop até um fim autoterminante e emitir um único relatório de demonstração que lista a saída de cada estágio.
- Manter a demonstração determinística para que a suíte de testes possa verificar o formato final.
- Expor um modo de falha claro quando o contrato de qualquer estágio quebrar, para que o próximo estágio não execute com uma entrada quebrada.

```figure
ch-research-pipeline
```

## O que se compõe aqui

```mermaid
flowchart LR
    Seed[Hipóteses semente] --> Sched[Agendador de iterações]
    Sched --> Exp[Executor de experimentos]
    Exp --> Bus[Barramento de resultados]
    Bus --> Sched
    Bus --> Trig[Gatilho de artigo]
    Trig --> Pick[Seletor do melhor resultado]
    Pick --> Critic[Loop crítico]
    Critic --> Writer[Escritor de artigos]
    Writer --> Report[Relatório da demo]
```

Seis estágios. A semente é uma lista de três hipóteses. O agendador executa seis experimentos entre elas com três slots paralelos. O barramento reporta um ou mais gatilhos de artigo. O seletor escolhe o único melhor resultado. O loop crítico itera em um rascunho construído a partir desse resultado. O escritor de artigos emite o LaTeX final, BibTeX e manifesto.

## Por que importar, e não copiar

Cada lição anterior entrega um `main.py` com dataclasses e funções públicas. A demonstração importa-os ajustando `sys.path` para o diretório pai de cada lição. Isso não é fiação de framework; é a mesma importação que os arquivos de teste nas lições anteriores já usam.

```mermaid
flowchart TB
    Demo[57: demo ponta a ponta] --> A[54: PaperWriter]
    Demo --> B[55: CriticLoop]
    Demo --> C[56: IterationScheduler]
    Demo --> Inline[Stub inline: semente e executor]
```

O stub inline substitui as lições cinquenta a cinquenta e três: um pequeno gerador de hipóteses semente e uma função de recompensa síncrona. O usuário pode trocar o stub inline pelas primitivas reais daquelas lições ajustando duas importações.

## Garantias de determinismo

A demonstração é determinística por construção. O executor de experimentos usa numpy com semente fixa (seeded). O revisor do loop crítico percorre dimensões fixas em ordem fixa. O gerador de prosa do escritor de artigos é o simulado da lição cinquenta e quatro. O seletor UCB do agendador desempata pela ordem de iteração, não por escolha aleatória.

Dada a mesma semente, a demonstração emite o mesmo relatório. O teste afirma essa propriedade executando a demonstração duas vezes e comparando o manifesto.

## O formato do relatório da demo

```mermaid
flowchart TB
    Rep[DemoReport] --> Sch[scheduler_report]
    Rep --> Pick[best_branch e best_reward]
    Rep --> Cri[critic_result]
    Rep --> Pap[paper_manifest]
    Rep --> Term[stop_reason]
```

Cada campo vem literalmente do estágio anterior (upstream). A demonstração não transforma nenhuma saída; ela as compõe. Esse é o teste que a demonstração representa.

## Tratamento de modos de falha

Cada estágio tem sucesso ou levanta um erro tipado.

```text
Scheduler ........ retorna SchedulerReport com stop_reason
                   em {queue_empty, max_experiments, deadline}
Best-result pick . levanta NoTriggerError se nenhum gatilho de artigo disparou
Critic loop ...... retorna LoopResult com status converged ou stopped
Paper writer ..... levanta PaperValidationError em quebra de contrato
```

Uma falha em qualquer estágio interrompe a demonstração em curto-circuito com uma exceção tipada. Os testes fixam esse contrato: `test_no_triggers_raises_typed_error` e `test_best_picker_raises_when_no_triggers` afirmam que o seletor levanta `NoTriggerError` / `BestResultError` quando nenhum ramo disparou um gatilho, e o escritor nunca é invocado.

## O seletor do melhor resultado

O agendador emite gatilhos de artigo por ramo. O seletor escolhe o ramo com a maior recompensa média entre todos os gatilhos. Empates são resolvidos alfabeticamente pelo id do ramo para que a demonstração seja determinística. O seletor é uma pequena função pura; o teste o fixa em um relatório de agendador fixo.

## Conectando o loop crítico

O loop crítico na lição cinquenta e cinco opera em um `MiniPaper`. A demonstração constrói um `MiniPaper` a partir do ramo escolhido preenchendo o resumo com o id do ramo, semeando duas seções (Introduction e Results) e definindo `originality_tag` a partir da recompensa média do ramo (`high` se `>= 0.8`, `medium` se `>= 0.6`, `low` caso contrário).

O revisor então itera o rascunho até a convergência. A saída vai para o escritor de artigos.

## Conectando o escritor de artigos

O escritor de artigos na lição cinquenta e quatro opera no formato completo `Paper` com figuras e bibliografia. A demonstração promove o `MiniPaper` convergido via `mini_to_full_paper`, que anexa uma figura para o ramo selecionado e uma pequena bibliografia sintética construída a partir da união das chaves de citação sugeridas pelo crítico. Cada citação que a demonstração adiciona também é adicionada à lista de bibliografia, para que a validação passe.

## Como ler o código

`code/main.py` define `BestResultError`, `NoTriggerError`, `DemoReport`, `pick_best_branch`, `build_mini_paper`, `mini_to_full_paper` e `run_demo`. As importações no topo ajustam `sys.path` uma vez e puxam `PaperWriter`, `CriticLoop` e `IterationScheduler` de suas lições.

`code/tests/test_e2e.py` cobre: execução ponta a ponta da demo e emissão de um relatório com todos os cinco campos preenchidos, determinismo entre duas execuções, `NoTriggerError` quando nenhum ramo cruza o limiar, `PaperValidationError` quando o contrato do escritor quebra, manifesto do artigo contendo a figura do ramo escolhido e motivo de parada do agendador sendo um dos valores esperados.

## Indo além

Três extensões que valem a pena conectar assim que a demo estiver verde. Primeiro, estado persistente: o resultado de cada estágio grava em um pequeno armazenamento JSON para que uma reinicialização possa retomar sem reexecutar os estágios baratos. Segundo, um painel: os eventos de trace do agendador e do loop crítico são renderizados como uma única linha do tempo. Terceiro, chamadas reais de modelo: troque o gerador de prosa simulado e o crítico determinístico por equivalentes orientados a modelo; a fiação não muda.

O trabalho da demonstração é provar que a composição é a arquitetura. Cinco lições, quatro importações, um relatório. Da próxima vez que você adicionar um estágio, a fiação cresce em exatamente uma linha.
