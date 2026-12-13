---
id: empty-list-is-not-absence
title: callers está vazio e coverage diz complete
card: evidence-reverse-engineering
kind: concept
level: 1
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [screen, debugging]
tags: [reverse-engineering, evidence, coverage, unknowns, call-graph]
minutes: 6
lessons: [phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns]
manuals: [reverse-engineering-101#s-residual-unknowns-and-coverage, reverse-engineering-101#s-an-agent-investigation]
practice: []
cheatsheet: [reverse-engineering]
related: [evidence-reverse-engineering/observed-derived-inferred]
updated: 2026-11-03
---

No registro, o dossiê da função `_grade` lista `callers: []` e `callees: []`, e seu `relationship_coverage.status` lê `complete`. O agente escreve "nada chama grade". O que o registro sustenta, e o que tornaria a frase do agente verdadeira?

## Short answer

`complete` significa que o motor retornou todas as referências de chamada resolvidas sem um limite de leitura conhecido; o diagnóstico ao lado diz que chamadas computadas ou indiretas não resolvidas permanecem desconhecidas. O único apontamento de entrada é uma referência `DATA` da tabela de inícios de função, não uma instrução de chamada, portanto o registro sustenta "nenhuma instrução de chamada resolvida tem esta função como alvo neste build". A regra de design é que cobertura ausente é unknown, não ausência, e a frase do agente precisa de uma execução ou de um argumento que cubra chamadas indiretas, logo a atitude honesta é registrar uma incógnita residual com a sonda que a fecharia.

## Full answer

### Três valores e um null

`relationship_coverage` declara quão completos estão os conjuntos de callers e callees: `complete`, `partial` com suas limitações e a direção limitada, ou `unknown` com um motivo, e `null` para uma operação que não relata relações de chamada. Ressalvas do provedor permanecem em `limitations` e não tornam a cobertura parcial. Uma parte de um dossiê declara sua cobertura em números: o fluxo de valores relata se foi truncado e quantas operações, entradas e arestas omitiu. Um zero ali é uma contagem pela qual a ferramenta se responsabiliza; um array vazio em outro lugar é uma contagem sem essa declaração.

### A mesma lição em outras duas listas vazias

Uma comparação de pacotes entre dois builds lista dez registros que estão em apenas um pacote e classifica cada um como `unknown` com o tipo `unresolved_branch`, porque um pacote não tem marcador que diga que está completo. Uma visão resumida de uma aplicação de seis arquivos relata `semantic_unknowns: 118` e marca sua cobertura como `unknown`. Cada uma prova que nada foi observado, nunca que nada existe.

### O registro para o que ainda está aberto

Uma incógnita residual é um registro durável com um id `unk_`, uma cadeia de revisões, um status e a evidência que a fecharia. O id é um hash do domínio, da pergunta com espaços colapsados e do digest de escopo do alvo, então dois analistas que fazem a mesma pergunta sobre o mesmo arquivo obtêm o mesmo id, e um segundo `record_unknown` responde `already-exists`. Cada alteração é uma nova revisão que nomeia o digest da anterior, cada mutação é em si um registro de evidência com autoridade `analyst-inference`, e apenas um registro observado da autoridade exigida pode marcar uma resolução como `verified`. A incógnita para este dossiê pergunta se algo chama `_grade` em tempo de execução, e sua sonda é uma execução ou uma leitura dos alvos computados.

## Follow-ups

- **Level 1:** O dossiê lista uma única referência de entrada. O que ela é? Expected: uma referência `DATA` da entrada de inícios de função, que o unwinder e o relator de crashes usam, não uma instrução de desvio.
- **Level 2:** Por que um zero nas contagens de fluxo de valores tem mais peso que um array callers vazio? Expected: a contagem é uma declaração explícita sobre truncamento pela qual a ferramenta se responsabiliza, enquanto o array não tem declaração de completude além das referências resolvidas.
- **Level 2:** Como você registra a pergunta aberta para que ela sobreviva à sessão? Expected: `record_unknown` com a pergunta, a autoridade e confiança exigidas e uma sonda recomendada; o id deriva da pergunta.
- **Level 3:** Dois analistas atualizam a mesma incógnita. O que impede o segundo de sobrescrever o primeiro? Expected: `update_unknown` recebe `expected_revision` e responde `revision-conflict` quando está obsoleto, então o segundo relê a cabeça e decide novamente.

## Wrong answers

- "`complete` significa toda chamada que pode acontecer." Significa que toda referência resolvida foi retornada; chamadas indiretas e computadas permanecem desconhecidas.
- "Uma lista vazia significa nenhuma." Significa nenhuma observada; a regra de design diz que cobertura ausente é unknown.
- "Feche a incógnita com uma frase no relatório." Uma resolução precisa de ids de evidência com a confiança e autoridade exigidas, nunca prosa.

## Taught in

A [seção de cobertura](../../../manuals/reverse-engineering-101/sections/5-2-residual-unknowns-and-coverage.md) define o campo e o registro de incógnita, a [seção de investigação do agente](../../../manuals/reverse-engineering-101/sections/8-2-an-agent-investigation.md) mostra a armadilha da referência `DATA`, e a [lição de evidência](../../../phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns/) constrói a cadeia de revisões.
