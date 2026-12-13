---
id: schema-valid-value-wrong
title: Zero erros de validação e totais errados de faturas
card: prompting-structured-output
kind: debug
level: 3
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, forward-deployed-ai-engineer]
rounds: [debugging, design-review]
tags: [structured-outputs, hallucination, extraction-eval, enum]
minutes: 10
lessons: [phases/11-llm-engineering/03-structured-outputs, phases/05-nlp-foundations-to-advanced/20-structured-outputs-constrained-decoding, phases/13-tools-and-protocols/04-structured-output]
manuals: []
practice: []
cheatsheet: [structured-outputs]
related: [prompting-structured-output/json-mode-is-not-a-schema, prompting-structured-output/design-extraction-with-refusals]
updated: 2026-11-03
---

Um pipeline de extração com aplicação estrita de schema reportou zero erros de validação por um mês. Uma revisão financeira descobre que uma parcela dos totais de faturas extraídos não bate com os documentos fonte, e que um campo de status frequentemente contém um valor permitido pelo enum e errado para o documento. Os engenheiros dizem que o schema garante a correção. O que você diz a eles, e o que você constrói?

## Short answer

A aplicação de schema garante formato, não verdade. Um total com o tipo certo e o número errado passa em toda checagem de formato, e um membro de enum pode ser permitido e ainda assim ser o errado. Construa uma avaliação semântica: um conjunto rotulado de documentos com registros gabarito, correspondência exata e acurácia por campo, além de um sinal de confiança obtido por extração repetida ou probabilidades de tokens que envia campos de baixa confiança para revisão humana.

## Full answer

### As falhas que um schema não consegue ver

O material de referência aponta estas falhas mesmo com a aplicação ligada:

| Falha | Exemplo | Por que o schema deixa passar |
|---|---|---|
| Valor inventado | o texto diz uma quantia e o registro guarda outra | tipo certo, conteúdo errado |
| Confusão de enum | o modelo escolhe um membro permitido que não serve para o documento | o membro está no conjunto |
| Comprimento de array | itens de linha demais ou de menos | nem todo provedor impõe os limites de itens na decodificação |
| Omissão opcional | um campo deixado de fora quando era inconveniente | opcional significa permitido estar ausente |

A lição de decodificação restrita soma duas causas que pioram os valores: uma gramática estrita demais para dados ausentes, que empurra o modelo a inventar, e um campo de decisão posicionado antes do raciocínio.

### O que construir

1. **Um conjunto rotulado.** O exercício da lição usa 50 documentos com registros rotulados à mão. Rotule faturas reais, incluindo os casos difíceis.
2. **Métricas por campo.** Correspondência exata no registro, acurácia por campo e conformidade de tipo como linha de sanidade que deve ficar perto de 100 por cento.
3. **Uma confiança por campo.** Rode a extração três vezes e meça a concordância, ou leia as probabilidades dos tokens, e sinalize os campos que discordarem.
4. **Uma fila de revisão.** Registros de baixa confiança vão para um humano antes de chegarem à contabilidade.
5. **Reparos no schema.** Coloque um campo de raciocínio antes do status, dê descrições aos membros do enum que deixem seu significado explícito, e adicione um null ou um membro "outro" se a fonte tiver casos em que nenhum membro se encaixa.

### Por que tamanho não resolve

A lição de saída estruturada observa que a aplicação de gramática permite que um modelo pequeno vença um muito maior em tarefas estruturadas, porque o formato é desacoplado do tamanho do modelo. Os valores não são. Apenas uma avaliação rotulada diz com que frequência eles estão certos.

## Follow-ups

- **Level 3:** Qual falha um schema nunca consegue ver? Expected: um valor com o tipo certo e o conteúdo errado, como um total copiado da linha errada.
- **Level 3:** Como você obtém uma confiança por campo sem um novo modelo? Expected: rode a extração três vezes e meça a concordância, ou leia probabilidades de tokens, e sinalize campos que discordam para revisão.
- **Level 4:** O enum de status tem um membro que o modelo continua escolhendo errado. Quais são as correções candidatas? Expected: descreva os membros para que seu significado fique explícito, coloque um campo de raciocínio antes do status e verifique se a fonte tem casos em que nenhum membro cabe, o que pede um null ou um membro "outro".
- **Level 4:** Como fica o relatório final da avaliação? Expected: conformidade de schema perto de 100 por cento como linha de sanidade, depois correspondência exata e acurácia por campo no conjunto rotulado, com os campos mais difíceis nomeados.

## Wrong answers

- "Zero erros de validação significa zero erros de extração." Validação verifica formato; a revisão encontrou erros de valor que nenhuma checagem de formato vê.
- "Troque para um modelo maior que os valores ficarão certos." O tamanho muda a taxa de erro, não o ponto cego; sem uma avaliação rotulada você não tem como dizer o quanto.
- "Adicione um padrão mais rígido ao campo total." Uma gramática mais rígida não torna o número verdadeiro; uma gramática estrita demais até empurra o modelo a inventar um.

## Taught in

A lição [saídas estruturadas](../../../phases/11-llm-engineering/03-structured-outputs/) lista as falhas que sobrevivem a um schema e define a avaliação rotulada de extração, a lição [decodificação restrita](../../../phases/05-nlp-foundations-to-advanced/20-structured-outputs-constrained-decoding/) cobre as causas de gramática estrita e ordem de campos, e a lição [saída estruturada](../../../phases/13-tools-and-protocols/04-structured-output/) separa confiabilidade de formato do tamanho do modelo.
