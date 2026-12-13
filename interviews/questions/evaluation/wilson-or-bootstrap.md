---
id: wilson-or-bootstrap
title: Barras de erro para taxa de aprovação e para média
card: evaluation
kind: concept
level: 3
roles: [ai-evaluation-reliability-engineer, ai-data-engineer, applied-ai-engineer]
rounds: [ml-depth, design-review]
tags: [confidence-interval, wilson, bootstrap, statistics]
minutes: 8
lessons: [phases/11-llm-engineering/10-evaluation]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/fifty-cases-is-not-enough]
updated: 2026-11-03
---

Seu relatório de eval mostra dois tipos de números: uma taxa de aprovação, que é a parcela de casos com nota 4 ou mais, e uma nota média de juiz em uma escala de 1 a 5. Um revisor pede barras de erro nos dois. Qual intervalo você usa para cada um e por que não o mesmo?

## Short answer

Use um intervalo de Wilson para a taxa de aprovação e um intervalo de bootstrap para a nota média. Uma taxa de aprovação é uma proporção, e o intervalo de Wilson permanece correto em amostras pequenas e perto de zero ou um, onde a aproximação normal quebra. Uma média de notas ordinais de juiz não tem forma fechada limpa, e o bootstrap reamostra as notas com reposição e funciona com qualquer distribuição.

## Full answer

### O intervalo de Wilson

```text
center = (p + z^2 / (2n)) / (1 + z^2 / n)
spread = z * sqrt( (p (1 - p) + z^2 / (4n)) / n ) / (1 + z^2 / n)
```

Com z igual a 1.96 para 95 por cento. O centro se move em direção a metade quando n é pequeno, e os limites são restringidos entre zero e um. Em 50 casos e 90 por cento de acurácia ele dá 78 a 97 por cento. O intervalo normal daria limites que podem sair do intervalo unitário e uma largura errada nos extremos.

### O intervalo de bootstrap

Reamostre as n notas com reposição, calcule a média, repita mil vezes, ordene as médias e leia os percentis em alfa sobre dois de cada ponta. Ele assume apenas que a amostra representa a população. Ele não consegue consertar uma amostra enviesada ou minúscula, e custa computação em vez de álgebra.

### Comparando duas execuções

Nenhum dos dois intervalos compara dois sistemas por si só. Para duas versões de prompt que rodaram nos mesmos casos, construa o intervalo na diferença pareada por caso, por bootstrap sobre os casos ou por um teste pareado. Dois intervalos separados que se sobrepõem não provam igualdade, e dois que não se sobrepõem não são necessários para provar uma diferença.

## Follow-ups

- **Level 3:** O que dá errado com um intervalo de mais ou menos um erro padrão em uma proporção? Expected: em n pequeno ou perto de zero ou um ele gera limites fora do intervalo unitário e a largura errada; Wilson corrige ambos.
- **Level 3:** O que o bootstrap assume? Expected: que a amostra representa a população; ele não precisa de formato de distribuição, mas não corrige amostra enviesada ou minúscula.
- **Level 4:** Duas versões de prompt rodaram nos mesmos 200 casos. Qual intervalo decide? Expected: um intervalo na diferença pareada por caso; dois intervalos sobrepostos não provam igualdade.

## Wrong answers

- "Mais ou menos o erro padrão está ótimo." O intervalo normal falha em amostras pequenas e proporções extremas, exatamente onde lançamentos são decididos.
- "Bootstrap funciona para a taxa de aprovação também, então use em tudo." Funciona, mas Wilson tem forma fechada, é barato e foi feito para proporções; mantenha o código auditável.
- "Intervalos sobrepostos significam nenhuma diferença." Dois intervalos separados podem se sobrepor enquanto a diferença pareada exclui zero; compare a diferença.

## Taught in

A [lição de avaliação e testes](../../../phases/11-llm-engineering/10-evaluation/) constrói o intervalo de Wilson e o de bootstrap e explica quando cada um se aplica.
