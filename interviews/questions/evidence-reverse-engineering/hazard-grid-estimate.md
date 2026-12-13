---
id: hazard-grid-estimate
title: Quantas células provam que duas funções são iguais
card: evidence-reverse-engineering
kind: estimate
level: 3
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, agentic-ai-engineer]
rounds: [ml-depth, coding]
tags: [reverse-engineering, differential-testing, input-grid, overflow, undefined-behavior]
minutes: 10
lessons: [phases/13-tools-and-protocols/36-rebuild-and-prove-equal]
manuals: [reverse-engineering-101#s-a-proof-harness-outside-rea]
practice: []
cheatsheet: [reverse-engineering]
related: [evidence-reverse-engineering/byte-match-is-not-source, evidence-reverse-engineering/listing-before-pseudocode]
updated: 2026-11-03
---

Projete a grade de entrada que executa um original e um rebuild de `percent_change(int before, int after)` e `grade(int score)` lado a lado, de modo que cada risco que a listagem mostra tenha pelo menos uma célula. Estime de quantas células você precisa e em quais classes, e em quantas células um rebuild que manteve o `long` do descompilador falhará.

## Short answer

Leia os riscos a partir da listagem: uma guarda de zero de `TEST EDI, EDI`, truncamento em direção a zero para operandos negativos, ordem de multiplicar antes de dividir para arredondamento, um wrap de 32 bits de `IMUL EAX`, uma armadilha de divisão quando o produto envolvido é `INT_MIN` e o divisor é -1, e para `grade` ambos os lados de cada borda de faixa mais pontuações além do switch. Dez valores de `before` cruzados com sete valores de `after` dão 70 células, 22 pontuações somam o restante, 92 no total: 32 overflow, 17 negativo, 14 fronteira, 12 comum, 7 guarda de zero, 5 truncamento negativo, 2 além do switch, 2 arredondamento, 1 armadilha. O rebuild com `long` falha nas células de overflow com `|before| > 1`, 26 delas, e um rebuild por limiares de `grade` falha nas duas células além do switch, então o par plausível falha em 28 de 92 enquanto todos os dez casos ingênuos passam.

## Full answer

### Uma classe por risco

O teste diferencial precisa de dois sistemas comparáveis alimentados com casos gerados mecanicamente, e a parte difícil é avaliar o resultado. Aqui o original é o oráculo, portanto a única questão é onde os dois podem discordar, e cada classe responde a uma dessas questões. As células de guarda de zero tomam o retorno antecipado. As células negativas verificam que `-9 / 10` é 0 e `-10 / 10` é -1. As células de arredondamento verificam que `(105 - 100) * 100 / 100` é 5 e não 0. As células de overflow fazem `(after - before) * 100` exceder 32 bits. A única célula armadilha faz o produto envolvido igualar `INT_MIN` com `before` igual a -1: a diferença é 536870912, que envolve para -2147483648, e o divisor é -1.

### Por que overflow está no escopo

Overflow com sinal é indefinido em C, e um gerador de programas que evita comportamento indefinido faz isso porque uma discordância de oráculo ali é ruído. Este oráculo é um objeto compilado com um comportamento fixo, então as células de overflow estão no escopo; a lição é saber quais células se apoiam no padrão e quais nos bytes compilados. A listagem resolve isso: a multiplicação mantém os 32 bits inferiores, e o rebuild também precisa manter.

### O host faz parte do resultado

Em x86-64 a célula armadilha levanta a exceção de erro de divisão, porque o quociente não cabe em 32 bits, e o driver transforma `SIGFPE` no valor `trap`. Em AArch64 `sdiv` não tem armadilha e retorna -2147483648. A execução gravada em um host arm64 mostra esse valor com `match: true`, e uma execução da mesma grade em x86-64 registra a string `trap`. O relatório nomeia a arquitetura ao lado de cada linha, e uma prova sem o nome do host está incompleta.

### Modelo e execução ficam separados

Um modelo em Python da listagem, com um wrap de 32 bits e uma divisão estilo C, prevê cada célula; a execução a observa. Zero discordâncias significa que o modelo e o binário concordam em cada célula. O modelo é evidência derivada e a execução é evidência observada, e o relatório os mantém em campos separados em vez de arredondar um para dentro do outro.

## Follow-ups

- **Level 3:** Por que incluir células cujo comportamento é indefinido em C? Expected: o oráculo é um objeto compilado com um comportamento, e a listagem mostra a largura, portanto o rebuild é cobrado pelos bytes e não pelo padrão.
- **Level 3:** Das 32 células de overflow, em quantas o rebuild com `long` passa, e por quê? Expected: seis, aquelas com `before` de 1 ou -1, porque o quociente de 64 bits trunca de volta para o valor envolvido por acaso.
- **Level 4:** A grade passa em um host arm64. O que permanece sem prova para x86-64? Expected: a célula armadilha, cujo resultado original difere por arquitetura; execute novamente em x86-64 ou marque-a com o host.
- **Level 4:** Estenda a grade para `total(const int *values, int count)`. Quais classes aparecem? Expected: contagem 0, uma contagem negativa, um elemento e somas que envolvem em 32 bits, cada uma com a instrução da listagem que a motiva.

## Wrong answers

- "Dez testes escritos à mão cobrem isso." Eles passaram em ambos os rebuilds errados; nenhum cruzou a largura ou o limite do switch.
- "Faça fuzzing em vez de uma grade." Entradas aleatórias encontram divergência, mas não nomeiam o risco; uma classe por instrução diz o que uma falha significa e o que uma aprovação cobre.
- "Pule a célula de divisão por menos um; ninguém faz isso." Ela é a única célula cujo resultado depende da arquitetura, e o relatório deve nomear o host.

## Taught in

A [lição de rebuild](../../../phases/13-tools-and-protocols/36-rebuild-and-prove-equal/) constrói a grade e o driver, e a [seção do harness de prova](../../../manuals/reverse-engineering-101/sections/7-2-a-proof-harness-outside-rea.md) registra as 92 células, as 28 incompatibilidades e a linha da armadilha em um host arm64.
