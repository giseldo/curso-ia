---
id: code-exec-sandbox-contract
title: Pontuar código gerado sem exec no processo de eval
card: evaluation
kind: design
level: 3
roles: [ai-evaluation-reliability-engineer, agentic-ai-engineer, applied-ai-engineer]
rounds: [system-design, design-review]
tags: [code-exec, sandbox, timeout, denylist, exit-codes]
minutes: 10
lessons: [phases/19-capstone-projects/72-code-exec-metric, phases/19-capstone-projects/49-lm-eval-harness]
manuals: []
practice: []
cheatsheet: [eval-driven-agents]
related: [evaluation/two-pass-at-k-formulas]
updated: 2026-11-03
---

Você precisa pontuar código gerado executando-o. Um colega propõe chamar a função eval do interpretador dentro do processo do harness com um bloco try em volta. Desenhe o contrato de execução no lugar disso, e diga como um timeout, uma falha e um bloqueio da denylist aparecem no resultado.

## Short answer

Execute cada candidato em um subprocesso novo do interpretador com timeout de relógio, limite de saída e denylist de imports, nunca no processo do harness. A pontuação é a fração de asserções que passam. Um timeout, um erro de sintaxe, uma falha de asserção e qualquer outra falha mapeiam cada um para um motivo de saída distinto, para que um revisor diferencie uma solução lenta de uma errada enquanto a nota da maioria deles é zero.

## Full answer

### Por que o subprocesso

Uma chamada em processo não sobrevive a um loop infinito gerado, e não sobrevive a uma chamada gerada que apaga o sistema de arquivos. Um interpretador novo por candidato recebe o código na entrada padrão, escreve um envelope JSON com os resultados por asserção na saída padrão e morre quando excede o limite. O harness continua rodando.

### O contrato

1. **Extrair** o primeiro bloco de código cercado da geração, com a mesma regra de pós-processamento que a especificação da tarefa usa.
2. **Montar** um script executor em volta do código com as strings de asserção da tarefa.
3. **Iniciar** um novo interpretador com orçamento padrão de 3 segundos de relógio, limitado entre 0.1 e trinta segundos pelo executor.
4. **Limitar** a saída: o executor lê a saída padrão em fluxo e mata o processo filho quando o total passa de 256 KB, registrado como erro com o detalhe de estouro de saída.
5. **Negar** imports perigosos reescrevendo-os para lançar erro de importação: chamada de shell do sistema operacional, subprocess, socket, shutil, bibliotecas de requisição e interface de função estrangeira. A lista é uma retaguarda. O timeout e o limite são os controles principais.

### O vocabulário de resultados

| Exit reason | Meaning |
|---|---|
| pass | todas as asserções passaram |
| assertion_fail | o código rodou e pelo menos uma asserção falhou |
| syntax_error | o código não importou |
| timeout | o tempo de relógio expirou |
| error | qualquer outra falha, incluindo acerto na denylist e estouro de saída |

A pontuação continua sendo uma fração: duas de três asserções dá 0.667. O motivo de saída é metadado, então a camada de leaderboard pode decidir se um timeout conta como zero ou como dado ausente.

### O que o harness menor faz

O harness menor na lição de leaderboard executa a predição em um namespace com builtins removidos, e seu teste garante que importar o módulo do sistema operacional falhe. Ele também limita o tamanho do lote para limites de taxa e trava os arquivos das tarefas via hash para que uma pontuação alterada possa ser rastreada até uma tarefa alterada.

### O que isso não é

Não é um sandbox para código não confiável vindo da web aberta, nem um ambiente para tarefas com estado envolvendo arquivos ou rede. Esses casos exigem um container ou uma microVM.

## Follow-ups

- **Level 3:** Por que a denylist não é o controle principal? Expected: código determinado consegue escapar de qualquer guarda em processo; o timeout de relógio e o limite de saída restringem o tempo de execução e o tamanho da saída independente do que o código faça. Eles não limitam memória nem escrita em disco, então produção adiciona sistema de arquivos somente leitura e isolamento de rede, ou um container.
- **Level 3:** Um candidato imprime dentro de um loop infinito. Qual controle dispara? Expected: o limite de saída em 256 KB, registrado como erro com o detalhe de estouro de saída; o timeout dispararia depois.
- **Level 4:** Como o leaderboard deve tratar timeouts, como zero ou ausente? Expected: uma escolha documentada; zero se código lento for errado para a tarefa, ausente se você medir apenas correção, e o motivo de saída permite relatar ambos.
- **Level 4:** Quando strings de asserção deixam de ser suficientes? Expected: quando a eval precisar espelhar o CI de produção; substitua-as por arquivos reais de teste unitário em um container e pare de chamar as strings de testes.

## Wrong answers

- "Um bloco try em volta da chamada é um sandbox." Ele captura exceções, não loops infinitos, nem deleção de arquivos, nem inundações de memória.
- "A denylist torna isso seguro." Ela é uma retaguarda conservadora; o capstone afirma que ela não é à prova de balas.
- "Pontue um timeout como uma falha." Mantenha-os distintos no motivo de saída; a pontuação pode ser zero para ambos, mas o motivo diz se você deve aumentar o orçamento.

## Taught in

O [capstone de métrica de execução de código](../../../phases/19-capstone-projects/72-code-exec-metric/) define o contrato de subprocesso, os motivos de saída e os limites, e o [capstone de harness de avaliação de modelos de linguagem](../../../phases/19-capstone-projects/49-lm-eval-harness/) executa predições em um namespace reduzido e fixa os arquivos de tarefa.
