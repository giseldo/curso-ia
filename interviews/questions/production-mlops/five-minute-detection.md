---
id: five-minute-detection
title: Detecte um prompt vazando em até cinco minutos
card: production-mlops
kind: design
level: 3
roles: [ai-evaluation-reliability-engineer, ai-data-engineer, inference-engineer]
rounds: [system-design, design-review]
tags: [observability, evals, alerting, pii, mttd]
minutes: 15
lessons: [phases/19-capstone-projects/11-llm-observability-dashboard, phases/11-llm-engineering/13-production-app]
manuals: []
practice: []
cheatsheet: [genai-observability]
related: [production-mlops/drift-score-on-prompts, production-mlops/keep-every-error-trace, production-mlops/dev-platform-or-telemetry-tool]
updated: 2026-11-03
---

Uma regressão vai para produção. Um dos seus prompts começa a vazar identificadores fictícios de clientes em cerca de uma resposta a cada cem. Projete o pipeline de observabilidade para que um alerta chegue a uma pessoa em até cinco minutos após a primeira resposta ruim e diga quanto cada etapa acrescenta a esse relógio.

## Short answer

Instrumente toda chamada ao modelo com spans na convenção GenAI e envie-os via OTLP para um coletor. Execute uma checagem barata por padrão em toda saída no coletor, rode um juiz sobre os traces amostrados em uma agenda curta, grave os scores de volta como spans de eval, exporte os agregados como métricas e alerte quando o score de vazamento cruzar um limiar. Os cinco minutos são a soma do intervalo de scrape, da janela de batch do juiz e do roteamento de alertas, então cada etapa precisa ser curta e o amostrador precisa reter tráfego suficiente para enxergar um evento de um em cem. A meta de cinco minutos cobre apenas os vazamentos que o padrão sinaliza ou que o amostrador retém.

## Full answer

### As etapas e sua fatia no relógio

| Etapa | O que acrescenta | Tempo que custa |
|---|---|---|
| instrumentação e exportação OTLP | o span com a saída | segundos |
| coletor com tail sampling | a decisão de manter o trace | segundos, mais a espera do buffer |
| checagem de padrão na saída | um sinal instantâneo para formatos de identificador | desprezível |
| juiz sobre traces amostrados | um score para vazamentos que o padrão perde | a janela de batch |
| spans de eval e exportação de métricas | o agregado que o alerta lê | o intervalo de scrape |
| regra de alerta e roteamento | o acionamento do pager | o intervalo de avaliação mais roteamento |

O job de eval do capstone lê os últimos quinze minutos de traces amostrados. Para uma meta de cinco minutos, o juiz precisa rodar a cada minuto nos traces mais recentes, senão a janela de batch sozinha consome o orçamento.

### Torne o evento raro visível

Com um vazamento em cem, um amostrador que retém um décimo dos sucessos enxerga um vazamento em mil respostas. Em alto volume isso funciona, mas em baixo volume fica cego. Rode uma checagem de padrão para formatos de identificador em toda saída no coletor, como faz o projeto de app em produção em seu guardrail de saída, e retenha todo trace que a checagem sinalizar. O juiz então pontua os vazamentos parafraseados apenas na fatia amostrada. Um vazamento parafraseado em um trace não amostrado não recebe score nem dispara alerta.

### A cadeia de alertas

Os scores de eval chegam como spans de eval ligados ao trace pai. Um exportador de métricas os agrega, uma regra de alerta dispara quando o score de vazamento em uma janela cruza o limiar e o gerenciador de alertas envia avisos para o chat e violações críticas para o pager.

### Comprove

A sonda de regressão do capstone injeta um bug que vaza IDs simulados em um por cento das respostas e mede o tempo do deploy até o alerta. A detecção é a parte da recuperação que pertence ao painel. A correção é o rollback, e isso pertence ao caminho de release.

## Follow-ups

- **Level 3:** Qual etapa costuma dominar os cinco minutos? Expected: a janela de batch do juiz. Um job que roda a cada quinze minutos não consegue cumprir uma meta de cinco minutos.
- **Level 3:** O amostrador descarta nove de cada dez sucessos. O que acontece com a detecção quando a taxa de vazamento é de um por cento? Expected: ele enxerga um vazamento em mil respostas, então em tráfego baixo a detecção demora mais. Retenha todo trace que uma checagem barata de padrão sinalizar.
- **Level 4:** Como você prova que o pipeline cumpre a meta? Expected: injete a regressão de propósito, como faz o capstone, e meça o tempo do deploy até o alerta.

## Wrong answers

- "Rodar o juiz em todo trace." Em volume, isso custa mais que as chamadas ao modelo. Amostre e filtre antes com uma checagem barata.
- "Um relatório diário de eval basta." Um dia inteiro de identificadores vazados é o incidente. A meta é em minutos.
- "A checagem de padrão pega tudo." Padrões deixam passar paráfrases. O juiz pega o que o padrão perde, e o padrão mantém o juiz acessível.

## Taught in

O [capstone de painel de observabilidade](../../../phases/19-capstone-projects/11-llm-observability-dashboard/) constrói a cadeia de ingestão, eval e alerta e mede o tempo de detecção com uma regressão injetada, e a [lição da aplicação de produção](../../../phases/11-llm-engineering/13-production-app/) traz o guardrail de saída baseado em padrões.
