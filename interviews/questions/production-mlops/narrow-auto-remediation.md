---
id: narrow-auto-remediation
title: Quais correções um agente de operações pode rodar só
card: production-mlops
kind: tradeoff
level: 3
roles: [ai-evaluation-reliability-engineer, inference-engineer]
rounds: [system-design, design-review]
tags: [ai-sre, auto-remediation, runbooks, human-approval]
minutes: 12
lessons: [phases/17-infrastructure-and-production/23-sre-for-ai]
manuals: []
practice: []
cheatsheet: [sre-for-ai]
related: [production-mlops/two-models-disagree, production-mlops/prediction-without-action]
updated: 2026-11-03
---

Uma demonstração de fornecedor mostra um agente de operações que corrige incidentes sozinho. Seu diretor pergunta quais ações você deixaria esse agente executar no serviço de modelo sem uma pessoa no circuito. Trace o limite e defenda-o.

## Short answer

Permita um conjunto restrito aprovado com antecedência: reiniciar um pod, reverter um deploy nomeado, escalar um pool dentro de limites aprovados e alternar uma feature flag aprovada. Mantenha tudo o que muda a forma do sistema atrás de uma pessoa: topologia, limites de recursos, código novo, permissões de acesso e bancos de dados. O agente propõe, uma pessoa aprova as decisões de julgamento e o conjunto seguro só cresce conforme o agente constrói histórico.

## Full answer

### Os dois conjuntos

| Seguro, automatizado | Não seguro, apenas humano |
|---|---|
| reiniciar um pod | mudar a topologia do serviço |
| reverter um deploy específico | modificar limites de recursos |
| escalar um pool dentro de limites pré-aprovados | implantar código novo |
| ativar uma feature flag pré-aprovada | alterar permissões de acesso |
| | alterar um banco de dados |

### O que torna uma ação segura

Ela é reversível, seu blast radius é delimitado com antecedência e corresponde a uma etapa de um runbook escrito por uma pessoa. O incidente de exemplo da lição é um pico de KV cache que levou um motor de serving a estourar memória. Reiniciar o pod resolve, e reiniciar está na lista segura. Aumentar o limite de memória também poderia resolver, mas essa mudança altera como todo pod roda dali em diante, então fica com uma pessoa.

### Como uma ação conquista automação

1. Escreva o runbook em formato estruturado: sintoma, hipótese, verificar, agir.
2. Dê à ação um critério de sucesso e uma etapa de verificação que roda depois dela.
3. Registre toda proposta e toda decisão humana.
4. Promova a ação de proposta para automática após uma sequência de incidentes em que a proposta coincidiu com o que a pessoa escolheu.

### O gate de aprovação permanece

A arquitetura tem um supervisor sobre agentes de log, métricas e runbook, uma hipótese com evidências, uma aprovação humana e então uma ação do conjunto restrito. Mesmo quando dois modelos independentes concordam na causa, a aprovação permanece para qualquer coisa fora do conjunto seguro. A lição é direta sobre fornecedores que vendem um sistema que dispensa supervisão: estão prometendo além do que entrega.

## Follow-ups

- **Level 3:** Por que escalar dentro de limites é seguro enquanto mudar um limite de recurso não é? Expected: os limites foram aprovados antes e a ação reverte de forma limpa. Mudar um limite altera como todo pod roda e pode disparar o próximo incidente.
- **Level 3:** O que precisa ser verdade antes que o agente possa executar uma ação sem supervisão? Expected: um runbook estruturado, uma etapa de verificação com critério de sucesso, registro de auditoria e histórico de propostas que coincidiram com a decisão humana.
- **Level 4:** O agente reiniciou o pod mais ocupado durante um pico de carga porque um probe falhou. Isso estava dentro das regras? Expected: a ação era permitida e o gatilho estava errado. Reiniciar sob carga derruba as requisições em andamento, então a regra precisa de condição sobre carga e tipo de probe, não só sobre a ação.

## Wrong answers

- "Se o agente for preciso o bastante, deixe-o fazer tudo." Acurácia em incidentes passados não limita o estrago de uma ação ampla errada.
- "Nenhuma automação até o agente ser perfeito." Reiniciar e reverter já são seguros hoje e eliminam a primeira parte da maioria das investigações.
- "Uma etapa de aprovação torna o agente inútil de madrugada." O agente ainda faz a investigação. A pessoa aprova uma ação proposta em vez de começar do zero pelos painéis.

## Taught in

A [lição de SRE para IA](../../../phases/17-infrastructure-and-production/23-sre-for-ai/) traça o limite entre remediação restrita e ampla e mantém o gate de aprovação humana.
