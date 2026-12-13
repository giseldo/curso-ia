---
id: pairwise-position-bias
title: O vencedor mudou quando você inverteu a ordem
card: evaluation
kind: debug
level: 2
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [debugging, ml-depth]
tags: [llm-as-judge, pairwise, position-bias, win-rate]
minutes: 8
lessons: [phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks, phases/11-llm-engineering/10-evaluation]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/judge-calibration-before-trust]
updated: 2026-11-03
---

Você compara duas versões de prompt mostrando a um modelo juiz ambas as saídas e perguntando qual é melhor. A versão B vence 70 por cento dos pares. Você então inverte as duas saídas e a versão A vence a maioria deles. O que deu errado e como rodar a comparação?

## Short answer

O juiz tem viés de posição: ele prefere a opção que lê primeiro. Sua primeira execução mediu a ordem, não o prompt. Pontue cada par nas duas ordens, conte vitória apenas quando a mesma versão vencer nas duas, e trate decisões divididas como empates. Depois relate a taxa de vitória com um intervalo de confiança.

## Full answer

### Por que usar comparação pareada

Um juiz pareado nunca precisa decidir se uma saída é um 3 ou um 4 em uma escala. Ele apenas escolhe um vencedor, evitando o problema de calibração de escala de um avaliador único. Isso faz dele a ferramenta certa para um teste frente a frente entre duas versões de prompt.

### O viés

Juízes preferem a primeira opção apresentada. A regra da lição é curta: sempre randomizar a ordem e rodar as duas. Uma única ordem entrega um número sobre o layout do prompt.

### O protocolo

1. Para cada entrada, pontue o par nas duas ordens.
2. Uma versão vence o par apenas quando vence nas duas ordens.
3. Um par que inverte com a ordem é um empate.
4. Relate a taxa de vitória e seu intervalo de confiança. Uma taxa de vitória perto da metade significa que o juiz não consegue distinguir as versões.

Verifique também o comprimento. Se a versão B for mais longa, o juiz pode recompensar verbosidade. Normalize pelo comprimento ou declare na rubrica que comprimento não conta, e veja se a preferência sobrevive.

## Follow-ups

- **Level 2:** Por que uma comparação pareada evita problemas de calibração de rubrica? Expected: o juiz apenas escolhe um vencedor e nunca posiciona uma saída em uma escala numérica.
- **Level 2:** A versão B também é mais longa. O que mais você controla? Expected: viés de verbosidade; normalize pelo comprimento ou exclua-o na rubrica, depois verifique se a preferência permanece.
- **Level 3:** Após rodar as duas ordens, 40 por cento dos pares invertem com a ordem. O que isso indica? Expected: o juiz não consegue distinguir as versões nesses pares; conte-os como empates e espere uma taxa de vitória próxima da metade.
- **Level 3:** Quantos pares tornam real uma taxa de vitória de 55 por cento? Expected: o suficiente para que o intervalo exclua a metade; use um intervalo de Wilson ou bootstrap, e espere precisar de centenas de pares.

## Wrong answers

- "O juiz é aleatório, então use outro juiz." Viés de posição é sistemático, não aleatório; outro juiz também tem, e o protocolo é a correção.
- "Coloque sempre a baseline primeiro." Isso fixa o viés em uma direção e o esconde; rode as duas ordens.
- "Comparação pareada é só para avaliadores humanos." Juízes fazem comparação pareada bem assim que a ordem é randomizada e ambas as ordens são pontuadas.

## Taught in

A [lição de frameworks de avaliação de LLMs](../../../phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks/) nomeia o viés de posição e a regra das duas ordens, e a [lição de avaliação e testes](../../../phases/11-llm-engineering/10-evaluation/) explica por que a comparação pareada evita calibração de escala.
