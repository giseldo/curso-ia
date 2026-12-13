---
id: resolved-breakpoint-zero-hits
title: Todo breakpoint resolveu e nenhum foi atingido
card: evidence-reverse-engineering
kind: debug
level: 3
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [debugging, coding]
tags: [reverse-engineering, dynamic-analysis, debugger, inlining, verdicts]
minutes: 10
lessons: [phases/13-tools-and-protocols/42-dynamic-analysis-of-your-own-program, phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns]
manuals: []
practice: []
cheatsheet: [reverse-engineering]
related: [evidence-reverse-engineering/observed-derived-inferred, evidence-reverse-engineering/empty-list-is-not-absence]
updated: 2026-11-03
---

Um agente relata "main chama `bump`, `classify` e `sum_balances`". Você compila o programa em `-O2`, define um breakpoint em cada nome e o executa sob o depurador. O programa imprime suas quatro linhas e sai com status 0, e `breakpoint list` mostra cada breakpoint como `resolved` com `hit count = 0`. Avalie a afirmação do agente e as outras sete afirmações estáticas no plano, e nomeie o erro de harness que teria produzido uma transcrição sem paradas em um build onde as chamadas realmente acontecem.

## Short answer

Cada breakpoint resolveu, portanto o símbolo existe e uma armadilha foi escrita em seu endereço; uma contagem de acertos zero após uma execução completa com status de saída 0 significa que nenhuma busca de instrução chegou até ele, logo para este build a afirmação de aresta de chamada é refutada, e apenas essa, porque o compilador fez inline de todas as três chamadas e dobrou a soma na constante 315. A afirmação de saída é confirmada pelas quatro linhas e pelo status de saída, e as afirmações de registrador de argumento, offset de campo, armazenamento e stride são not-observed, porque nenhuma parada pôde testá-las, com as contagens de acertos como motivo. O erro de harness é `--auto-continue`: um breakpoint assim não relata parada e o stop hook nunca roda, então uma primeira versão do harness não registrou nada mesmo no build não otimizado onde toda chamada acontece; breakpoints simples, um stop hook e um orçamento fixo de comandos `continue` corrigem isso.

## Full answer

### Três veredictos e nunca um quarto

Uma parada que testou uma afirmação e concordou é `confirmed`; uma parada que a testou e discordou é `refuted`; uma afirmação que nenhuma parada pôde testar é `not-observed`, com o motivo. O livro-razão aceita os dois primeiros como entradas observed com autoridade `controlled-replay` e mantém o terceiro como uma incógnita aberta. Um breakpoint resolvido nunca substitui uma execução.

### O que a refutação diz e o que não diz

A afirmação era de que `main` chama as três funções neste programa. Para este build e esta execução não chama, e o harness verificou que a execução terminou, pois uma contagem de acertos zero antes da saída significaria apenas que a execução ainda não havia chegado à chamada. A afirmação não disse que as funções são código morto, e a execução também não diz isso: `nm` ainda as lista porque são externas e outro objeto poderia chamá-las, e a informação de debug para o build otimizado tem quatro subprogramas e zero entradas de sub-rotina inline, portanto nem ela registra o inlining. A struct ainda tem `balance` no offset 4 neste build; nenhuma parada leu memória para mostrar isso, e `not-observed` preserva essa distinção.

### A execução não otimizada para contraste

O mesmo plano no build `-O0` produziu onze paradas: contagens de acertos 1, 3, 1 para os três nomes e 2, 1, 1, 1 para os quatro breakpoints de aresta colocados no alvo e no fall-through de dois desvios condicionais. O watchpoint em `a->balance` disparou uma vez com valor antigo 250 e valor novo 255, que é uma escrita de `by` igual a 5, e a primeira linha de memória lida na parada de entrada decodificou word por word contra os offsets DWARF. Todas as oito afirmações terminaram `confirmed` ali.

### Mais duas armadilhas de transcrição

Um breakpoint de endereço definido sem nomear o módulo permanece `unresolved` com `hit count = 0` por toda a execução, porque um número isolado antes de o processo existir não tem seção por trás; a forma que conecta um endereço de listagem a um endereço de carga nomeia o módulo. E o primeiro `continue` após o processo ter saído encerra todo o arquivo de comandos a menos que `interpreter.stop-command-source-on-error` seja false, então `breakpoint list` nunca roda e a transcrição não tem contagens de acertos para ler.

## Follow-ups

- **Level 3:** Por que a execução refuta as arestas de chamada sem tornar as funções código morto? Expected: a afirmação era sobre a `main` deste programa; as funções são exportadas e outro objeto poderia chamá-las.
- **Level 3:** Onde vai o watchpoint em `a->balance` na execução otimizada? Expected: a lugar nenhum; ele é definido na parada de `bump`, que nunca acontece, então a afirmação de armazenamento é not-observed; uma variável local em registrador também nunca dispararia.
- **Level 4:** A transcrição para antes de `breakpoint list`. O que aconteceu e o que muda? Expected: um `continue` após a saída encerrou o arquivo de comandos; configure o interpretador para não parar a leitura em caso de erro para que a tabela seja impressa.
- **Level 4:** Por que manter a transcrição e não apenas os veredictos? Expected: os veredictos são derivados dela, qualquer pessoa pode rederivá-los, e seu cabeçalho registra a linha de comando e a versão do depurador.

## Wrong answers

- "Contagem de acertos zero significa que as funções são código morto." Significa que nenhuma busca chegou a elas nesta execução deste build; elas são exportadas e outros chamadores são possíveis.
- "`nm` as lista, então são chamadas." A tabela de símbolos lista funções exportadas; a informação de debug mostra quatro subprogramas e nenhuma entrada inline.
- "Use auto-continue para manter a transcrição limpa." Um breakpoint auto-continue não relata parada e o hook nunca roda; a transcrição limpa é evidência vazia.

## Taught in

A [lição de análise dinâmica](../../../phases/13-tools-and-protocols/42-dynamic-analysis-of-your-own-program/) executa ambos os builds e avalia cada afirmação, e a [lição de evidência](../../../phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns/) armazena os veredictos como registros observed e o restante como incógnitas.
