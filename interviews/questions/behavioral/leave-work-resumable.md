---
id: leave-work-resumable
title: Deixe o trabalho pronto para outro retomar
card: behavioral
kind: concept
level: 1
roles: [agentic-ai-engineer, applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [behavioral, screen]
tags: [handoff, planning, resumable-work]
minutes: 6
lessons: [phases/14-agent-engineering/44-plan-from-evidence]
manuals: []
practice: []
cheatsheet: [agent-planning]
related: [behavioral/plan-you-would-reject]
updated: 2026-11-03
---

Sua sessão termina sem aviso no meio de uma mudança de vários passos, e um colega a retoma na manhã seguinte. O que ele precisa conseguir encontrar, e onde?

## Short answer

Ele precisa ver quais itens estão concluídos, qual prova rodou para cada um, quais arquivos mudaram, quais dependências foram desbloqueadas e qual é o próximo item seguro. Esse estado vive ao lado do trabalho, no repositório, como itens pequenos com prova explícita, não como caixas marcadas dentro de um chat.

## Full answer

### Projete para interrupção

Sessões terminam de forma inesperada. Um plano retomável tem itens de trabalho pequenos o suficiente para que outra pessoa, ou outro agente, determine o estado de cada um apenas pelos artefatos. As cinco coisas que precisam ser lidas:

- qual item está completo;
- qual prova rodou e o que retornou;
- quais artefatos mudaram;
- quais dependências estão agora desbloqueadas;
- qual é o próximo item seguro.

### Por que o chat é o lugar errado

Uma caixa marcada em uma conversa diz que alguém acreditou que um item estava pronto. Ela não diz qual comando provou ou quais arquivos tocou. A pessoa seguinte ou confia na caixa ou refaz o trabalho. Um plano guardado ao lado do código, com um identificador por item e o comando de prova anotado, permite verificar em vez de confiar.

### O hábito

Eu paro nas fronteiras dos itens quando posso. Quando não posso, o plano ainda mostra a última prova que passou, então o ponto de retomada é o primeiro item cuja prova não rodou.

## Follow-ups

- **Level 1:** Onde você guarda o plano? Expected: no repositório ao lado do trabalho, como fonte da verdade, com qualquer visualização como Markdown gerada a partir dele.
- **Level 2:** Um item está marcado como pronto, mas não tem prova registrada. O que o colega faz? Expected: trata como não pronto e roda a prova dele; uma caixa sem prova é uma crença.
- **Level 2:** Por que o tamanho do item importa para a retomada? Expected: um item pequeno ou terminou ou não terminou; um item grande feito pela metade força a próxima pessoa a reconstruir onde parou.

## Wrong answers

- "Escreva uma mensagem de resumo no fim da sessão." A sessão pode acabar antes do resumo; o estado precisa existir conforme o trabalho avança.
- "O log do git já basta." Commits mostram o que mudou, não qual prova rodou nem qual item vem em seguida.
- "Só quem começou consegue terminar." Essa é a falha que o plano deve prevenir.

## Taught in

A [lição de plano baseado em evidências](../../../phases/14-agent-engineering/44-plan-from-evidence/) cobre o design de um plano para interrupção e seu armazenamento ao lado do trabalho.
