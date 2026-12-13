---
id: json-mode-is-not-a-schema
title: O que o modo JSON garante e o que não garante
card: prompting-structured-output
kind: concept
level: 1
roles: [applied-ai-engineer, agentic-ai-engineer, ai-developer-relations-engineer]
rounds: [screen, ml-breadth]
tags: [json-mode, json-schema, strict-mode, constrained-decoding]
minutes: 6
lessons: [phases/11-llm-engineering/03-structured-outputs, phases/05-nlp-foundations-to-advanced/20-structured-outputs-constrained-decoding, phases/13-tools-and-protocols/04-structured-output]
manuals: []
practice: []
cheatsheet: [structured-outputs]
related: [prompting-structured-output/three-failure-modes-structured, prompting-structured-output/schema-valid-value-wrong]
updated: 2026-11-03
---

Um colega ativou o modo JSON do provedor e diz que a saída da extração agora está garantida. O que o modo JSON garante, o que ele não garante e o que você ativa no lugar?

## Short answer

O modo JSON garante que uma saída concluída faça parse, nada mais; uma resposta cortada no limite de tokens ainda pode falhar, então verifique o motivo de término primeiro. Ele não garante suas chaves, seus tipos, seus valores de enum nem a ausência de campos extras. Ative o modo de schema, em que o provedor recebe um JSON Schema e restringe a decodificação a ele, e mantenha uma verificação do seu lado para os valores que um schema não consegue julgar.

## Full answer

### Quatro níveis de controle

| Nível | Garantia | Falha típica |
|---|---|---|
| Um prompt que diz "responda em JSON" | nenhuma; cerca de 90 por cento válido | blocos de código, texto de preâmbulo, truncamento, estrutura errada |
| Modo JSON | sintaxe válida | chaves extras, tipos errados, campos ausentes |
| Modo schema | a saída obedece ao seu schema | um valor errado com o tipo certo, ou uma recusa |
| Decodificação restrita | todo token é válido para o schema | o mesmo que o modo schema; é assim que o modo schema é construído |

A lição de decodificação restrita é direta: modo JSON puro garante JSON válido, não JSON que é válido para o seu caso de uso, então sempre forneça um schema completo.

### O que o modo estrito de schema pede de você

A lição de saída estruturada detalha as exigências do modo estrito: toda propriedade aparece em `required`, `additionalProperties` é false em toda parte, e não há referência não resolvida. Um schema que quebra isso é rejeitado na requisição com um 400.

### O que fica com você

Sob aplicação estrita duas falhas desaparecem para uma resposta que termina, o erro de parse e a violação de schema. Uma resposta cortada no limite de tokens ainda pode falhar no parse, então verifique o motivo de término antes de ler. Restam duas. O modelo pode recusar quando a entrada não se encaixa no schema, o que seu código trata como um resultado tipado. E o modelo pode preencher um campo com um valor que tem o tipo certo e o conteúdo errado; nenhuma camada de formato enxerga isso.

## Follow-ups

- **Level 1:** Qual falha permanece com o strict schema ativado? Expected: uma recusa, quando o modelo decide que a entrada não se encaixa no schema; trate-a como um resultado tipado, e envie uma resposta cortada no limite de tokens para o caminho de erro.
- **Level 2:** O que o modo estrito exige do schema? Expected: toda propriedade obrigatória, propriedades adicionais proibidas, nenhuma referência não resolvida; caso contrário a requisição é rejeitada com um 400.
- **Level 2:** A saída bate com o schema e o preço está errado. Qual camada falhou? Expected: nenhuma das camadas de formato; o valor foi inventado, e apenas uma checagem semântica ou uma avaliação pega isso.
- **Level 3:** Um campo às vezes é desconhecido no texto fonte. Como você escreve o schema? Expected: permita null ou um sentinela; uma gramática que força um valor faz o modelo inventar um, como uma data.

## Wrong answers

- "Modo JSON significa que as chaves batem com meu modelo." Ele só garante sintaxe; chaves extras, tipos errados e campos ausentes ainda acontecem.
- "Adicionar 'responda em JSON válido' ao prompt é a mesma coisa." Uma abordagem só com prompt tem cerca de 90 por cento de confiabilidade e falha com cercas de código, preâmbulos e truncamento.
- "Com o modo schema posso dispensar validação." Um schema não consegue pegar um valor errado com o tipo certo; mantenha uma checagem semântica.

## Taught in

A lição [saídas estruturadas](../../../phases/11-llm-engineering/03-structured-outputs/) apresenta os quatro níveis, a lição [decodificação restrita](../../../phases/05-nlp-foundations-to-advanced/20-structured-outputs-constrained-decoding/) alerta contra modo JSON sem schema, e a lição [saída estruturada](../../../phases/13-tools-and-protocols/04-structured-output/) traz as regras do modo estrito.
