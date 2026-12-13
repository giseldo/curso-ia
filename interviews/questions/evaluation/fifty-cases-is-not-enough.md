---
id: fifty-cases-is-not-enough
title: Uma vitória de quatro pontos em cinquenta casos
card: evaluation
kind: estimate
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, ai-data-engineer]
rounds: [screen, ml-depth]
tags: [sample-size, confidence-interval, wilson, regression]
minutes: 8
lessons: [phases/11-llm-engineering/10-evaluation]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/mean-hides-the-tail]
updated: 2026-11-03
---

Uma mudança de prompt pontua 90 por cento no seu conjunto ouro de 50 casos, e a baseline pontuou 86 no mesmo conjunto. O autor quer lançar como uma vitória de quatro pontos. Quanta certeza você pode ter, e qual tamanho de amostra seria necessário para tomar essa decisão?

## Short answer

Com 50 casos e 90 por cento de acurácia observada, o intervalo de 95 por cento vai de 78 a 97 por cento, uma amplitude de 19 pontos. Uma diferença de quatro pontos fica bem dentro dessa amplitude, então não dá para distinguir a vitória de ruído. Você precisa de cerca de 200 casos para detectar uma mudança de 5 por cento, e 500 ou mais quando dois sistemas estão próximos.

## Full answer

### A tabela

| Casos | Acurácia observada | Largura do intervalo de 95 por cento | Detecta regressão de 5 por cento |
|---|---|---|---|
| 50 | 90 por cento | 19 pontos | não |
| 100 | 90 por cento | 12 pontos | no limite |
| 200 | 90 por cento | 9 pontos | sim |
| 500 | 90 por cento | 5 pontos | com confiança |
| 1000 | 90 por cento | 3 pontos | com precisão |

A largura cai aproximadamente com a raiz quadrada do tamanho da amostra. Quatro vezes mais casos reduzem a largura pela metade.

### O intervalo

Para uma taxa de aprovação a lição usa o intervalo de Wilson, que continua correto em amostras pequenas e em proporções próximas de zero ou um. O intervalo normal falha nos dois extremos, e é justamente neles que lançamentos são decididos.

### O caso pareado

Ambas as versões rodaram nos mesmos 50 casos, então compare-as em pares. Um teste pareado ou um bootstrap pareado nas diferenças por caso é mais estreito do que dois intervalos separados. Ele ainda não salva uma diferença de quatro pontos em 50 casos, mas é o teste certo quando o conjunto é grande o suficiente.

### Como chegar a 200

A lição divide o conjunto em um núcleo ouro de 50 a 100 casos curados, 20 a 50 casos adversariais e 100 a 200 amostras de tráfego real. Versione o conjunto e compare duas execuções apenas na mesma versão.

## Follow-ups

- **Level 2:** Por que o intervalo encolhe devagar conforme você adiciona casos? Expected: a largura cai com a raiz quadrada do tamanho da amostra, então quatro vezes mais casos reduzem a largura pela metade.
- **Level 2:** As duas execuções usaram casos idênticos. Isso ajuda? Expected: sim; uma comparação pareada nas diferenças por caso é mais estreita do que dois intervalos independentes.
- **Level 3:** Qual intervalo a lição usa para uma taxa de acerto, e por quê? Expected: o intervalo de Wilson, porque ele se comporta bem em amostras pequenas e proporções extremas onde a aproximação normal falha.
- **Level 3:** Você tem orçamento para 200 chamadas ao juiz por execução. Como você as divide? Expected: um núcleo ouro, uma fatia adversarial e uma amostra de tráfego de produção, versionados e fixos entre as duas execuções comparadas.

## Wrong answers

- "Quatro pontos são quatro pontos." Em 50 casos o intervalo tem 19 pontos de largura; uma diferença de quatro pontos é ruído.
- "Rode os mesmos 50 casos três vezes." Repetir os casos mede a variância do modelo, não a da população; o intervalo sobre os casos continua largo.
- "Use sempre mil casos." Mil casos dão uma largura de 3 pontos, mas custam cinco vezes uma execução de 200 casos; use 200 para decisões de rotina e 500 ou mais para disputas apertadas.

## Taught in

A [lição de avaliação e testes](../../../phases/11-llm-engineering/10-evaluation/) apresenta a tabela de tamanho de amostra, o intervalo de Wilson e as três camadas de um conjunto de eval.
