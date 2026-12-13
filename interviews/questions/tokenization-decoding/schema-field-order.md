---
id: schema-field-order
title: Toda saída valida e as respostas estão erradas
card: tokenization-decoding
kind: design
level: 3
roles: [applied-ai-engineer, agentic-ai-engineer, forward-deployed-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [design-review, system-design]
tags: [structured-output, json-schema, field-order, constrained-decoding, schema-design]
minutes: 10
lessons: [phases/05-nlp-foundations-to-advanced/20-structured-outputs-constrained-decoding]
manuals: []
practice: []
cheatsheet: [structured-outputs]
related: [tokenization-decoding/constrained-decoding-how]
updated: 2026-11-03
---

Você revisa o schema de um serviço de extração. Ele é `{"answer": ..., "reasoning": ..., "date": <uma regex estrita ano-mes-dia>}`, imposto por decodificação restrita. A conformidade é perfeita, mas a acurácia é ruim e algumas datas são inventadas. O que há de errado no design e como você o altera?

## Short answer

Duas falhas que nenhum validador consegue pegar. O campo de resposta vem antes do campo de raciocínio, então o modelo se compromete com uma resposta antes de ter raciocinado, e o padrão estrito de data não deixa nenhuma forma legal de dizer desconhecido, então o modelo cumpre o formato inventando uma data. Coloque o raciocínio primeiro e a resposta por último, e permita um nulo ou um sentinela para uma data ausente; ordem de campos é lógica, não formatação, e restrições gramaticais inflexíveis forçam um valor errado confiante.

## Full answer

### Falha um: comprometimento prematuro

A geração é da esquerda para a direita. Com `answer` primeiro, o modelo precisa emitir o rótulo antes de ter escrito uma única palavra de análise; o raciocínio que vem depois é uma justificativa de uma escolha já feita. Inverta a ordem e o modelo escreve sua análise no contexto sobre o qual a resposta é então condicionada. O JSON é igualmente válido das duas formas. Apenas a segunda forma está correta.

```json
{"reasoning": "... therefore ...", "answer": "yes"}
```

### Falha dois: uma gramática sem saída

A regex de data admite apenas datas bem formadas. Quando a fonte não tem data, o modelo não pode emitir "unknown", e uma máscara que proíbe todo token honesto deixa apenas os desonestos. Permita `null` ou uma string sentinela no schema e instrua o modelo a usá-la.

### As outras armadilhas para verificar na mesma revisão

- **Schemas recursivos atrás de uma biblioteca de máquina de estados.** A máquina achata a recursão até uma profundidade fixa; estruturas aninhadas precisam de um motor de gramática livre de contexto.
- **Enums enormes.** Um enum de 10,000 opções compila devagar ou dá timeout; reduza os candidatos com um retriever primeiro, depois restrinja a eles.
- **Modo JSON simples sem schema.** Ele garante sintaxe, não os seus campos.

### O plano de validação que teria pego isso

Taxa de conformidade é um número de quatro. Adicione validade semântica, medida com um juiz ou um conjunto rotulado, a taxa de cobertura de campos e a latência em p50 e p99. Um sistema com conformidade perfeita e validade semântica ruim é exatamente este caso.

### A regra para a equipe

Recuse qualquer schema que coloque `answer` ou `decision` antes dos seus campos de raciocínio. Recuse modo JSON puro sem schema. Sinalize qualquer schema recursivo que esteja atrás de uma biblioteca apenas de máquina de estados.

## Follow-ups

- **Level 3:** Como você mede validade semântica quando a conformidade já é perfeita? Expected: uma amostra rotulada pontuada por um juiz ou por regras sobre o conteúdo, acompanhada separadamente da conformidade de schema.
- **Level 3:** A saída precisa de uma árvore, como comentários aninhados. O que muda? Expected: uma biblioteca de máquina de estados achata a recursão; mude para um motor de gramática livre de contexto.
- **Level 4:** O produto faz streaming da resposta para o usuário e quer a resposta primeiro por latência. Como você resolve o conflito? Expected: explicite a troca; as opções são duas chamadas, raciocínio em um campo oculto antes de uma resposta visível, ou aceitar a latência; nunca resposta primeiro com a mesma expectativa de acurácia.
- **Level 4:** Como as datas inventadas teriam aparecido no monitoramento? Expected: uma taxa de cobertura de campo perto de 100 por cento em um corpus onde a data frequentemente falta já é o alarme; compare a taxa com a taxa base do campo na fonte.

## Wrong answers

- "Aperte a regex para que apenas datas plausíveis passem." A gramática já é o problema; uma mais apertada força mais invenção.
- "Adicione uma linha no prompt pedindo para o modelo ser honesto." A máscara proíbe os tokens honestos; nenhuma instrução faz o modelo emitir um token com logit menos infinito.
- "A validação passa, então o sistema funciona." A validação verifica o formato; ela não vê que a resposta foi comprometida antes do raciocínio ou que uma data foi inventada.

## Taught in

A [lição de saídas estruturadas e decodificação restrita](../../../phases/05-nlp-foundations-to-advanced/20-structured-outputs-constrained-decoding/) nomeia a armadilha da ordem dos campos, a gramática rígida demais e o plano de validação.
