---
id: plan-you-would-reject
title: O que verificar antes de aprovar um plano de execução
card: behavioral
kind: debug
level: 2
roles: [agentic-ai-engineer, applied-ai-engineer, inference-engineer, ai-evaluation-reliability-engineer]
rounds: [behavioral, design-review]
tags: [planning, evidence, dependencies, review]
minutes: 10
lessons: [phases/14-agent-engineering/44-plan-from-evidence]
manuals: []
practice: []
cheatsheet: [agent-planning]
related: [behavioral/leave-work-resumable, behavioral/split-that-only-looks-parallel]
updated: 2026-11-03
---

Um colega, ou um agente de código, entrega este plano para uma mudança em uma API pública: atualizar o endpoint, adicionar testes, atualizar a documentação. Eles querem aprovação para começar. O que você pede antes de dizer sim, e o que faria você rejeitar o plano de cara?

## Short answer

Essa lista repete o pedido no futuro. Eu peço cinco coisas em cada item: um identificador estável, a menor mudança, os fatos do repositório que a justificam, os itens dos quais ela depende e a verificação exata que a encerra. Rejeito um plano com identificador duplicado, um item sem evidência ou sem prova, uma dependência em item desconhecido, um ciclo, ou um passo irreversível agendado antes que a incerteza da qual depende seja resolvida.

## Full answer

### Por que o plano de três linhas falha

Nada nele diz o que foi encontrado no repositório, por que aqueles arquivos são os certos, qual contrato muda primeiro ou o que pode rodar ao mesmo tempo. Alguém pode concluir todas as linhas e ainda gerar retrabalho.

### Os cinco compromissos

| Compromisso | Propósito |
|---|---|
| Identificador | Referência estável para dependências e passagem de bastão |
| Mudança | A menor mudança de comportamento ou contrato |
| Evidência | Fatos do repositório que justificam a mudança |
| Dependências | Trabalho que precisa estar verdadeiro antes |
| Prova | A verificação exata que encerra o item |

### Ordene por dependência, não por prosa

Quando várias superfícies dependem de um comportamento, o contrato vem primeiro. Testes, implementação e documentação então compartilham uma única definição em vez de inventar quatro. Um grafo de dependências também mostra concorrência segura: implementação e documentação podem avançar juntas após o contrato ser fixado, e o gate de integração espera por ambas.

### Evidência precisa poder mudar o plano

Um helper existente remove uma abstração planejada. Um teste de compatibilidade força uma etapa de migração. Uma restrição de deploy move uma mudança de esquema para outra tarefa. Se uma evidência não pode mudar o plano, ela é enfeite, não evidência.

### A lista de rejeição

As cinco primeiras verificações são mecânicas: identificadores duplicados, itens sem evidência, itens sem prova, dependências desconhecidas, ciclos. A última verificação exige julgamento: a primeira ação irreversível, como uma migração ou um lançamento público, acontece antes que a incerteza relevante seja resolvida? Eu aponto essa explicitamente na revisão.

## Follow-ups

- **Level 2:** Um item lista dois comandos de prova. O que você faz? Expected: divida em dois itens, porque um item precisa de uma prova clara de conclusão.
- **Level 2:** Dois itens dependem um do outro. O que isso costuma esconder? Expected: uma discordância não resolvida de produto ou design; o ciclo é o sintoma, a decisão ausente é a causa.
- **Level 3:** O plano fica em uma thread de chat como caixas marcadas. Por que isso é um problema? Expected: uma sessão pode acabar a qualquer momento, e outra pessoa não consegue ver qual prova rodou nem qual item está desbloqueado; o plano pertence ao lado do trabalho.
- **Level 3:** Um item de migração precisa de aprovação humana. Como expressar isso no grafo? Expected: como um item explícito com a aprovação como sua prova, pelo qual todo item dependente espera.

## Wrong answers

- "Confie no autor e revise o resultado no fim." Retrabalho descoberto na revisão custa mais que um plano rejeitado antes da edição.
- "Um plano mais longo é um plano melhor." Comprimento não acrescenta nada; evidência e prova em cada item, sim.
- "As dependências são óbvias pela ordem da lista." Ordem em prosa esconde quais passos podem rodar juntos e quais precisam esperar.

## Taught in

A [lição de plano baseado em evidências](../../../phases/14-agent-engineering/44-plan-from-evidence/) traz os cinco compromissos e as regras de validação.
