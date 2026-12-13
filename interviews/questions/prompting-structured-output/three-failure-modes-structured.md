---
id: three-failure-modes-structured
title: As três formas de falha em uma chamada de saída estruturada
card: prompting-structured-output
kind: concept
level: 2
roles: [applied-ai-engineer, agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, ml-depth]
tags: [structured-outputs, refusal, retry, strict-mode]
minutes: 7
lessons: [phases/13-tools-and-protocols/04-structured-output, phases/11-llm-engineering/03-structured-outputs]
manuals: []
practice: []
cheatsheet: [structured-outputs]
related: [prompting-structured-output/json-mode-is-not-a-schema, prompting-structured-output/design-extraction-with-refusals]
updated: 2026-11-03
---

Um serviço de extração transforma e-mails de pedidos de compra em registros tipados. Nomeie as formas pelas quais uma chamada de saída estruturada pode falhar, diga quais delas desaparecem sob aplicação estrita de schema e descreva como o código deve tratar o que permanece.

## Short answer

Três formas: um erro de parse, em que a saída não é JSON; uma violação de schema, em que faz parse mas quebra um tipo, um campo obrigatório, um enum ou um intervalo; e uma recusa, em que o modelo decide que a entrada não se encaixa no schema. A aplicação estrita remove as duas primeiras por construção para uma resposta que termina. A recusa permanece, e deve ser um resultado tipado que o código registra e retorna, nunca uma retentativa. Uma resposta cortada no limite de tokens ainda pode falhar no parse, então verifique o motivo de parada antes de ler a saída.

## Full answer

### Três abordagens, três perfis de falha

1. **Pedir JSON no prompt.** Funciona de 85 a 95 por cento das vezes em um modelo de fronteira. Falha de seis formas: uma chave faltando, uma vírgula sobrando, tipos errados, campos inventados, truncamento no limite de tokens e prosa vazada como "aqui está seu JSON".
2. **Validar após a geração.** Gere livremente, faça o parse, valide contra o schema e, na falha, injete o erro e tente novamente. Confiável, mas você paga por toda retentativa.
3. **Decodificação restrita.** O provedor mascara tokens inválidos na decodificação, então uma saída concluída faz parse e valida por construção. A falha do lado do modelo colapsa para um único modo, recusa; uma resposta cortada no limite de tokens e um erro de requisição ainda precisam de seu próprio caminho de erro.

### O laço de retentativa, quando você está fora do modo estrito

```text
generate -> parse -> validate -> if fail, inject the error and retry, at most 3 times
```

Uma retentativa normalmente basta. Três pegam instabilidades de modelos fracos. Além de três significa que o schema ou o prompt está errado para algumas entradas, e a correção está lá, não em uma quarta tentativa. O validador deve retornar uma lista tipada de erros com um caminho e uma mensagem para cada falha, que é o formato que o prompt de retentativa precisa.

### O ramo de recusa

O modelo recusa porque a entrada não se encaixa, por exemplo o e-mail era um poema e não um pedido, ou por um motivo de segurança. A recusa carrega o motivo. Registre-a, retorne-a tipada e não tente novamente. A lição também usa recusas como sinal de segurança a jusante.

### Uma configuração de schema que importa

`additionalProperties: false` proíbe campos que o schema não nomeou, que é como o modo estrito fecha a porta para campos inventados. O modo estrito exige isso em toda parte.

## Follow-ups

- **Level 2:** Quantas retentativas, e o que precisar de mais indica? Expected: no máximo três; uma normalmente basta, e além de três o schema ou o prompt está errado para algumas entradas.
- **Level 2:** Por que o ramo de recusa não deve retentar? Expected: o modelo recusou por um motivo, frequentemente adequação ou segurança; uma retentativa desperdiça custo e pode forçar uma extração errada.
- **Level 3:** O que a mensagem de retentativa precisa receber do validador? Expected: uma lista tipada de erros com um caminho e uma mensagem por falha, para que o modelo saiba qual campo corrigir.
- **Level 3:** Qual configuração de schema bloqueia campos inventados? Expected: propriedades adicionais definidas como false, que o modo estrito exige em toda parte.

## Wrong answers

- "Uma recusa é uma chamada que falhou, retente." É um resultado de primeira classe com um motivo anexado; registre-a e retorne-a tipada.
- "Modo estrito remove toda falha." Ele remove erros de parse e violações de schema para uma resposta concluída; recusas, respostas truncadas e valores errados com o tipo certo permanecem.
- "Retente até validar." Passado três retentativas o custo cresce e o schema é o problema real.

## Taught in

A lição [saída estruturada](../../../phases/13-tools-and-protocols/04-structured-output/) nomeia os três modos de falha, o padrão de retentativa e o ramo de recusa, e a lição [saídas estruturadas](../../../phases/11-llm-engineering/03-structured-outputs/) cobre validação com feedback de erro.
