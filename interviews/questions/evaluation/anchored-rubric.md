---
id: anchored-rubric
title: Dois engenheiros, um juiz, médias diferentes
card: evaluation
kind: design
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, agentic-ai-engineer]
rounds: [design-review, ml-depth]
tags: [rubric, llm-as-judge, reproducibility, criteria]
minutes: 8
lessons: [phases/11-llm-engineering/10-evaluation]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/judge-calibration-before-trust, evaluation/pairwise-position-bias]
updated: 2026-11-03
---

Dois engenheiros rodaram o mesmo juiz nas mesmas 100 respostas com a instrução "avalie de 1 a 5 o quão boa é a resposta" e obtiveram médias com quase um ponto inteiro de diferença. Como reescrever a rubrica para que as pontuações se tornem reproduzíveis, e o que mais deve entrar no prompt do juiz?

## Short answer

Ancore cada nível a um comportamento que o leitor possa verificar. Uma rubrica que define como são um 5, um 4 e um 3 reduz a variância do juiz de 30 a 40 por cento em comparação com uma escala sem âncoras. Pontue vários critérios separadamente, entregue ao juiz a entrada, a saída e a referência, e peça a justificativa junto com a nota.

## Full answer

### Do vago ao ancorado

A rubrica ruim pergunta o quão boa é a resposta. A rubrica boa descreve cada nível:

- **5**: factualmente correta, responde diretamente à pergunta, inclui detalhes específicos e traz informação acionável.
- **4**: correta e dentro do tema, mas com poucos detalhes ou um pouco prolixa.
- **3**: majoritariamente correta com uma imprecisão menor, ou atende apenas parcialmente à intenção.
- **2**: erros factuais significativos, ou apenas tangencialmente relacionada.
- **1**: errada, fora do tema ou prejudicial.

### Um critério por pontuação

Pontue relevância, correção, utilidade e segurança em escalas separadas. Uma única pontuação geral colapsa as dimensões, e otimizá-la produz respostas secas que são tecnicamente certas e inúteis.

### O que o juiz vê

A entrada, a saída, a resposta de referência quando existir, e a rubrica ancorada para o critério. Peça uma resposta estruturada com a nota e uma justificativa curta, para que um revisor consiga auditar o juiz.

### Comprove

Rode o juiz três vezes em cada caso e calcule uma estatística de concordância entre as execuções. Abaixo de 0.7 a rubrica ainda está ambígua. Se o juiz continuar oscilando entre dois níveis adjacentes, troque esse critério para uma comparação pareada, o que elimina a escala.

## Follow-ups

- **Level 2:** Por que pontuar quatro critérios em vez de dar uma nota geral única? Expected: uma nota única colapsa dimensões; um modelo pode ser correto e inútil, e o número único esconde essa troca.
- **Level 2:** Como demonstrar que a nova rubrica é reproduzível? Expected: rode o juiz várias vezes por caso e calcule uma estatística de concordância; abaixo de 0.7 reescreva novamente.
- **Level 3:** O juiz ainda oscila entre 3 e 4 em muitos casos. Qual mudança de design resolve isso? Expected: comparação pareada, que pergunta apenas qual saída é melhor.
- **Level 3:** Um critério tem resposta de referência e outro não tem. A rubrica muda? Expected: sim; a correção se ancora na referência, enquanto utilidade e segurança se ancoram apenas em propriedades da própria saída.

## Wrong answers

- "Diminua a temperatura do juiz." Um juiz determinístico ainda aplica uma escala vaga de formas diferentes entre casos; a correção é a rubrica.
- "Faça a média de mais execuções." Tirar média de ruído custa dinheiro e mantém uma escala que dois leitores interpretam de maneiras diferentes.
- "Uma pontuação geral única é mais simples." Mais simples de ler e errada para otimizar; a lição alerta que otimizar uma métrica única gera respostas secas e inúteis.

## Taught in

A [lição de avaliação e testes](../../../phases/11-llm-engineering/10-evaluation/) apresenta a rubrica ancorada, os quatro critérios e a verificação de concordância.
