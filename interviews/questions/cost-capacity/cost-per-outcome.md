---
id: cost-per-outcome
title: A métrica para o financeiro em vez de preço por token
card: cost-capacity
kind: concept
level: 1
roles: [applied-ai-engineer, ai-data-engineer, forward-deployed-ai-engineer]
rounds: [screen, customer]
tags: [finops, unit-economics, attribution, cost-per-request]
minutes: 5
lessons: [phases/17-infrastructure-and-production/27-finops-llms]
manuals: []
practice: []
cheatsheet: [llm-cost-caching]
related: [cost-capacity/batch-lane-triage]
updated: 2026-11-03
---

O financeiro pede o custo por milhão de tokens como métrica principal para o serviço de modelo. Você discorda. Qual métrica você propõe no lugar e o que toda chamada precisa registrar para que você possa calculá-la?

## Short answer

Proponha um custo por desfecho de produto: por ticket resolvido, por artigo gerado, por tarefa de agente bem-sucedida ou por minuto de sessão. O preço por milhão de tokens é a unidade do fornecedor e não diz nada sobre se o gasto produziu algo. Para calcular a métrica de desfecho, carimbe toda chamada na criação com o id do usuário, o id da tarefa com sua rota e o id do tenant, divida os tokens em prompt, ferramenta, memória e resposta, e ligue o custo ao evento de desfecho.

## Full answer

### Por que precificar por token engana

Um modelo mais barato que precisa do dobro de tokens por tarefa custa mais por tarefa. Uma mudança de prompt que corta tokens e reduz a taxa de resolução aumenta o custo por ticket resolvido enquanto o painel de tokens fica verde. A regra da lição é amarrar o custo a um desfecho de produto, porque uma otimização sem essa âncora não tem direção.

### Três dimensões de atribuição

| Dimensão | Chave | O que responde |
|---|---|---|
| por usuário | `user_id` | quem custa quanto, para precificação por assento e abuso |
| por tarefa | `task_id` e `route` | qual superfície de produto custa quanto |
| por tenant | `tenant_id` | qual cliente é lucrativo |

Instrumente as três no ponto de chamada desde o primeiro dia. Uma linha de fatura do provedor não traz nenhuma delas, e marcação retroativa sempre deixa escapar casos.

### Quatro camadas de tokens

| Camada | Fatia típica |
|---|---|
| prompt, texto de sistema e entrada do usuário | 40 a 60 por cento |
| ferramenta, resultados devolvidos ao contexto | 20 a 40 por cento em cargas de agente |
| memória, turnos anteriores e documentos recuperados | 10 a 30 por cento |
| resposta, saída do modelo | 10 a 30 por cento |

Um único bucket esconde qual camada puxa o gasto, então você não consegue escolher a alavanca certa.

### O registro em toda chamada

O trace carrega o trace id, as três chaves de dimensão, as quatro contagens de camada, o custo e duas flags, uma para entrada em cache e outra para chamada em batch. O padrão de atribuição mais preciso cruza esses traces com a exportação de faturamento pelo trace id, o que a lição chama de telemetry joiner.

## Follow-ups

- **Level 1:** Por que o preço por token sozinho engana? Expected: ele não diz nada sobre tokens por desfecho. Um modelo mais barato que precisa do dobro de tokens por tarefa custa mais por tarefa.
- **Level 2:** Por que dividir os tokens em quatro camadas? Expected: um único bucket esconde se o gasto vem de prompt inchado, resultados de ferramentas, memória ou saída, então você não consegue escolher a correção certa.
- **Level 2:** Por que carimbar a chamada na criação em vez de marcar a fatura depois? Expected: o item de fatura do provedor não tem usuário, tarefa nem tenant, e a atribuição retroativa sempre perde casos.
- **Level 3:** Qual padrão de atribuição é o mais preciso e do que ele precisa? Expected: o telemetry joiner, que cruza trace ids com o faturamento. Ele precisa do trace id em toda chamada e de uma exportação de faturamento com a mesma chave.

## Wrong answers

- "Tokens são o que pagamos, então tokens são a métrica." Eles são a unidade do fornecedor. O negócio paga por desfechos, e um token mais barato pode significar uma tarefa mais cara.
- "Marcar a fatura de nuvem por equipe como qualquer outro recurso." Uma chamada ao modelo é uma transação, não um ativo. O item de linha não tem equipe nenhuma a menos que a chamada tenha carimbado uma.
- "Custo por tenant basta." Por tarefa mostra qual funcionalidade corrigir e por usuário mostra abuso. A lição instrumenta as três.

## Taught in

A [lição de FinOps para LLMs](../../../phases/17-infrastructure-and-production/27-finops-llms/) substitui o preço por token pelo custo por desfecho e define as dimensões e camadas de atribuição.
