---
id: retire-a-rule
title: Decida o que apagar de um arquivo de instruções inchado
card: behavioral
kind: tradeoff
level: 3
roles: [agentic-ai-engineer, applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [behavioral]
tags: [controls, retirement, instructions, agent-workbench]
minutes: 10
lessons: [phases/14-agent-engineering/46-turn-feedback-into-system, phases/14-agent-engineering/54-build-the-feedback-ratchet]
manuals: []
practice: []
cheatsheet: [agent-workbench-ops, delegation-feedback]
related: [behavioral/correction-to-control, behavioral/feedback-ratchet-owner]
updated: 2026-11-03
---

O arquivo de diretrizes de agente de um time cresceu por um ano. Regras se contradizem, o contexto ficou pesado e ninguém lembra por que metade delas existe. Pediram para você limpá-lo. Como você decide o que fica, o que sai e no que você ainda não mexe?

## Short answer

Todo controle precisa de uma condição de aposentadoria, e aposentar exige evidência como qualquer outra mudança. Eu reviso cada regra contra quatro perguntas: a arquitetura ou fluxo protegido mudou, um controle executável mais forte a substituiu, a falha ficou ausente por uma janela significativa e a regra bloqueia trabalho legítimo com mais frequência do que previne dano. Uma regra que não passa em nenhuma delas fica, e uma regra que não consigo rastrear até uma causa ganha um dono e uma data de revisão antes de ser apagada.

## Full answer

### Por que o arquivo cresceu

Cada regra foi uma correção promovida para prosa. Prosa é a camada durável mais fraca. Ao longo de um ano as regras codificaram um sistema que não existe mais, passaram a conflitar e agora consomem contexto em toda execução. O objetivo não é o arquivo de instruções mais longo. É o menor sistema que preserva o julgamento duramente conquistado.

### A revisão

| Pergunta | Se sim |
|---|---|
| A arquitetura ou o fluxo mudou? | A regra protege um sistema que acabou; aposente-a |
| Um tipo, teste ou permissão a substituiu? | Apague a prosa e mantenha o controle executável |
| A falha não recorreu ao longo da janela? | Aposente-a, e anote a janela como evidência |
| Ela bloqueia trabalho legítimo mais que previne dano? | Reescreva mais estreita ou aposente-a |

### Substitua antes de apagar

Para uma regra que ainda protege um risco real, o melhor passo costuma ser promoção em vez de aposentadoria: uma regra em prosa sobre formato de saída vira exemplo mais validador, uma regra em prosa sobre arquivos vira política de escopo. Só apago a frase depois de provar que o controle mais forte existe e dispara.

### No que eu ainda não mexo

Uma regra sem causa registrada e sem dono é uma lacuna no registro, não candidata à exclusão. Eu dou a ela um dono e uma data de revisão, e procuro a correção que a criou. Apagá-la só porque parece velha é o erro contra o qual a lição alerta.

### Proteja contra novo crescimento

Todo novo controle ganha dono, verificação, janela de revisão ou expiração e condição de aposentadoria quando é criado. Sem isso, o arquivo enche de novo em um ano.

## Follow-ups

- **Level 3:** Duas regras se contradizem. O que você faz primeiro? Expected: encontre a causa por trás de cada uma; uma contradição geralmente significa que uma delas protege um sistema ou decisão que mudou.
- **Level 3:** Uma regra não dispara há meses. Isso basta para apagá-la? Expected: apenas se a janela for significativa para aquela falha e o risco protegido continuar visível em outro lugar; baixa frequência com alta consequência pode manter uma regra viva.
- **Level 4:** Como mostrar que uma exclusão foi segura? Expected: o controle mais forte que a substituiu dispara no caso original de falha, e a recorrência segue ausente durante a janela de revisão.
- **Level 4:** O que impede o arquivo de crescer de novo? Expected: uma regra de criação exigindo que todo controle carregue dono, verificação e condição de aposentadoria, com revisão periódica.

## Wrong answers

- "Apague tudo com mais de um ano e veja o que quebra." Aposentadoria precisa de evidência; uma falha silenciosa pode levar meses para aparecer.
- "Mantenha tudo, contexto é barato." Regras defasadas conflitam, codificam um sistema morto e incham toda execução.
- "Reescreva o arquivo inteiro do zero." O arquivo guarda julgamento que custou caro; o trabalho é movê-lo para camadas mais fortes, não perdê-lo.

## Taught in

A [lição de feedback para sistema](../../../phases/14-agent-engineering/46-turn-feedback-into-system/) traz as verificações de aposentadoria e a [lição da catraca de feedback](../../../phases/14-agent-engineering/54-build-the-feedback-ratchet/) traz os campos de posse e expiração.
