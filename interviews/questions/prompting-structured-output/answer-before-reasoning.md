---
id: answer-before-reasoning
title: JSON válido, acurácia pior e a ordem dos campos
card: prompting-structured-output
kind: debug
level: 2
roles: [applied-ai-engineer, agentic-ai-engineer]
rounds: [debugging, ml-depth]
tags: [constrained-decoding, schema-design, field-order, reasoning]
minutes: 8
lessons: [phases/05-nlp-foundations-to-advanced/20-structured-outputs-constrained-decoding, phases/11-llm-engineering/03-structured-outputs]
manuals: []
practice: []
cheatsheet: [structured-outputs]
related: [prompting-structured-output/json-mode-is-not-a-schema, prompting-structured-output/read-the-constrained-decoder]
updated: 2026-11-03
---

Um classificador usa decodificação restrita (constrained decoding) com um schema de dois campos, `answer` e `reasoning`, nessa ordem. A saída é sempre JSON válido e a acurácia é pior do que era na versão em texto livre. O que há de errado?

## Short answer

A ordem dos campos. O modelo se compromete com a resposta antes de escrever qualquer raciocínio, então os tokens de raciocínio nunca moldam a resposta, e você perde o ganho que o passo a passo traz. Coloque `reasoning` primeiro e `answer` por último; o schema continua válido, e nenhum validador jamais apontará a diferença, porque a ordem é lógica e não formatação.

## Full answer

### A armadilha

A lição de decodificação restrita chama isso de armadilha que custa caro. Com `answer` primeiro, o modelo escreve o token de decisão na primeira posição em que a gramática permite, e o raciocínio que vem depois é uma história sobre uma escolha já feita. Com `reasoning` primeiro, a cadeia vem antes da decisão, e o token de decisão é condicionado a ela. Ambos os documentos validam. Apenas um está certo.

A skill da lição recusa qualquer design que coloque um campo `answer` ou `decision` antes dos campos de raciocínio.

### Vizinhos do mesmo erro

| Escolha de schema | O que dá errado | Correção |
|---|---|---|
| Um padrão estrito para um valor que pode faltar, como uma data | o modelo inventa um valor para satisfazer a gramática | permita null ou um sentinela |
| Um campo deixado opcional que importa | o modelo o omite quando é inconveniente | torne-o obrigatório e permita null, para a ausência ficar explícita |
| Aninhamento de quatro níveis ou mais | cada nível é mais um lugar para perder a estrutura | achate o schema |
| Um enum com milhares de opções | a gramática compila devagar ou dá timeout | preveja uma lista curta de candidatos primeiro, depois restrinja a ela |

### Por que a resposta sem restrição se saiu melhor

Uma resposta em texto livre tende a explicar antes de concluir, então ela tinha a cadeia de raciocínio por acaso. O schema restrito a removeu. A correção a restaura de propósito.

## Follow-ups

- **Level 2:** Por que nenhum validador consegue pegar isso? Expected: ambas as ordens são válidas contra o schema; o dano está no que o modelo viu quando escreve o token da resposta.
- **Level 2:** O schema força um padrão de data e o modelo preenche datas que não estão no texto. Qual erro relacionado é esse? Expected: uma gramática estrita demais para dados ausentes; permita null ou um sentinela para que o modelo não invente um valor.
- **Level 3:** Um campo opcional é deixado de fora quando relevante. O que você muda? Expected: torne-o obrigatório e permita null, para que o modelo precise declarar que o valor está ausente.
- **Level 3:** O schema aninha quatro níveis e os erros sobem. O que você faz? Expected: achate, porque cada nível de aninhamento é mais um lugar para perder o controle da estrutura.

## Wrong answers

- "Decodificação restrita garante uma saída correta." Ela garante o formato; a lição mostra JSON válido com uma resposta errada.
- "Ordem não importa em JSON." Não importa para o parser; importa para o modelo, que escreve os campos em ordem.
- "Adicione uma checagem de que o raciocínio sustenta a resposta." Isso é uma avaliação, não uma correção; a correção é gerar o raciocínio primeiro.

## Taught in

A lição [decodificação restrita](../../../phases/05-nlp-foundations-to-advanced/20-structured-outputs-constrained-decoding/) nomeia a armadilha da ordem dos campos e da gramática estrita, e a lição [saídas estruturadas](../../../phases/11-llm-engineering/03-structured-outputs/) cobre profundidade de aninhamento e campos opcionais.
