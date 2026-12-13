---
id: design-extraction-with-refusals
title: Projete extração de e-mails de pedidos de compra
card: prompting-structured-output
kind: design
level: 3
roles: [applied-ai-engineer, forward-deployed-ai-engineer, agentic-ai-engineer]
rounds: [system-design, design-review]
tags: [structured-outputs, json-schema, strict-mode, refusal, extraction]
minutes: 20
lessons: [phases/13-tools-and-protocols/04-structured-output, phases/11-llm-engineering/03-structured-outputs, phases/05-nlp-foundations-to-advanced/20-structured-outputs-constrained-decoding]
manuals: []
practice: []
cheatsheet: [structured-outputs]
related: [prompting-structured-output/three-failure-modes-structured, prompting-structured-output/schema-valid-value-wrong]
updated: 2026-11-03
---

Projete o serviço de extração para e-mails de pedidos de compra. A entrada é texto livre; a saída é um registro tipado com cliente, itens de linha e total. Cubra o schema, o modo de aplicação, o tratamento de retentativas e recusas, e como você comprova que funciona antes de tocar o sistema contábil.

## Short answer

Escreva um JSON Schema 2020-12 com as restrições que importam: campos obrigatórios, enums para conjuntos fechados, mínimo de zero no total, propriedades adicionais proibidas e qualquer campo de raciocínio antes de qualquer campo de decisão. Rode no modo estrito de schema do provedor para que uma resposta concluída não tenha erro de parse nem violação de schema, verifique o motivo de parada (stop reason) para que uma resposta cortada no limite de tokens vá para o caminho de erro, e trate uma recusa como um resultado tipado que vai para uma fila de revisão. Comprove com um conjunto rotulado de e-mails reais pontuado por campo, uma checagem de recusa em entradas que não devem extrair e uma execução paralela ao processo humano antes que qualquer registro seja gravado.

## Full answer

### O schema

- `type`, `properties` e `required` para o formato; toda propriedade listada como obrigatória, com null permitido onde a fonte pode não ter o valor.
- `enum` para conjuntos fechados como moeda ou status; `minimum` no total; `pattern`, `minLength` e `maxLength` em identificadores; `items` para os itens de linha.
- `additionalProperties: false` em toda parte, o que bloqueia campos inventados e o modo estrito exige.
- Ordem dos campos como lógica: qualquer campo `reasoning` antes de `total` ou `status`, porque o modelo se compromete com o primeiro campo que escreve.

Em Python, um modelo Pydantic gera esse schema; o serviço mantém o schema como contrato e o modelo como seu vínculo.

### O modo de aplicação

| Situação | Escolha |
|---|---|
| Um modelo de fronteira hospedado, um schema plano | o modo estrito de schema do provedor |
| Vários provedores, retentativas aceitáveis | uma biblioteca de retentativa sobre o modelo Pydantic, que é portável e não toca logits |
| Um modelo local, validade obrigatória | um motor de gramática, de estados finitos para schema plano e livre de contexto para um recursivo |

O modo estrito é o padrão aqui: uma saída concluída faz parse e valida por construção. Duas falhas permanecem: a recusa e uma resposta cortada no limite de tokens, que ainda pode falhar no parse. Verifique o motivo de parada antes de ler a saída e envie uma resposta incompleta para o caminho de erro.

### Retentativa e recusa

Fora do modo estrito: gere, faça parse, valide, injete os erros tipados e tente novamente, no máximo três vezes. Mais de três significa que o schema ou o prompt está errado para algumas entradas. Em todo modo: uma recusa é um resultado de primeira classe com um motivo anexado. Registre-a, retorne-a tipada, envie para a fila de revisão e nunca tente novamente, porque forçar um registro em uma entrada que não se encaixa produz um registro inventado.

### Comprovação antes que a contabilidade veja um registro

1. **Um conjunto rotulado** de e-mails reais com registros gabarito; a lição de saídas estruturadas usa 50 documentos. Reporte correspondência exata, acurácia por campo e conformidade de tipo.
2. **Uma checagem de recusa.** Construa entradas que não devem extrair, como uma letra de música, uma demonstração matemática ou um e-mail em branco, e conte recusas contra saídas inventadas.
3. **Uma confiança por campo** a partir de extração repetida ou probabilidades de tokens, com registros de baixa confiança roteados para um humano.
4. **Uma versão de schema** em cada registro, e um diff de schema que separa mudanças que quebram compatibilidade das que não quebram antes de qualquer deploy.
5. **Uma execução lado a lado** contra o processo humano no conjunto rotulado, com o serviço sem gravar nada até os números por campo passarem a barra definida com o financeiro.

## Follow-ups

- **Level 3:** Por que proibir propriedades adicionais? Expected: bloqueia campos inventados, e o modo estrito exige isso em toda parte.
- **Level 3:** Você espera trocar de provedor no ano que vem. Qual modo escolhe? Expected: uma biblioteca de retentativa sobre o modelo Pydantic pela portabilidade, ou manter o schema idêntico entre provedores para que cada modo estrito receba o mesmo contrato.
- **Level 4:** Como você versiona o schema depois que já existem registros? Expected: um campo de versão em cada registro e um diff de schema que separa mudanças que quebram compatibilidade das que não quebram. O modo estrito torna todo campo obrigatório, então um campo adicionado também quebra compatibilidade, porque os registros gravados antes dele não o contêm; campos removidos e tipos alterados quebram, e restrições relaxadas não.
- **Level 4:** Qual falha este design não consegue remover, e para onde ela vai? Expected: um valor errado com o tipo certo; ela vai para a avaliação por campo e as flags de confiança, e os registros de baixa confiança vão para revisão.

## Wrong answers

- "Peça JSON no prompt e faça o parse, o modelo é bom." Isso funciona de 85 a 95 por cento das vezes e falha de seis maneiras diferentes; a contabilidade precisa do contrato.
- "Retente recusas até o modelo entregar um registro." Uma recusa diz que a entrada não se encaixa; forçar um registro inventa um.
- "Validação após a geração é tão boa quanto o modo estrito." Ela é confiável mas paga por toda retentativa, e uma saída truncada custa um turno a cada vez.

## Taught in

A lição [saída estruturada](../../../phases/13-tools-and-protocols/04-structured-output/) traz os construtos de schema, as regras do modo estrito, o padrão de retentativa e o tratamento de recusas, a lição [saídas estruturadas](../../../phases/11-llm-engineering/03-structured-outputs/) define a avaliação rotulada e o diff de schema, e a lição [decodificação restrita](../../../phases/05-nlp-foundations-to-advanced/20-structured-outputs-constrained-decoding/) traz a tabela de modos e a regra de ordem dos campos.
