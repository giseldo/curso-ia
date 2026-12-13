---
id: span-kind-client-or-internal
title: Quais spans de agente são CLIENT e quais são INTERNAL
card: production-mlops
kind: concept
level: 1
roles: [ai-evaluation-reliability-engineer, inference-engineer, ai-data-engineer]
rounds: [screen, ml-breadth]
tags: [opentelemetry, tracing, spans, genai-conventions]
minutes: 5
lessons: [phases/13-tools-and-protocols/20-opentelemetry-genai, phases/14-agent-engineering/23-otel-genai-conventions]
manuals: []
practice: []
cheatsheet: [genai-observability]
related: [production-mlops/read-this-span, production-mlops/trace-context-over-stdio]
updated: 2026-11-03
---

Você adiciona tracing a um agente. Em uma execução, ele chama uma API de modelo duas vezes, roda duas ferramentas dentro do próprio processo e envia uma requisição para um serviço remoto de ferramentas em outra máquina. Quais dessas operações recebem um span CLIENT, quais recebem um span INTERNAL e por que isso importa?

## Short answer

Uma chamada que sai do processo recebe um span CLIENT: as duas chamadas à API do modelo e a requisição ao servidor remoto de ferramentas. A etapa do loop do agente e uma ferramenta que roda no seu próprio processo recebem spans INTERNAL. O kind informa ao backend a direção de cada chamada, para que ele mostre quais operações saíram do processo e quais não saíram.

## Full answer

### A árvore dessa execução

```text
invoke_agent            INTERNAL
 ├── chat               CLIENT
 ├── execute_tool       INTERNAL
 │    └── remote call   CLIENT
 ├── execute_tool       INTERNAL
 └── chat               CLIENT
```

Todo span compartilha um único trace id. Cada filho carrega o id do seu pai. É isso que transforma a execução em uma árvore em vez de seis registros soltos.

### A regra

CLIENT marca uma chamada através de uma fronteira de processo: um provedor de modelo, um servidor de ferramentas, um serviço hospedado de agente. INTERNAL marca as próprias etapas do loop do agente e qualquer ferramenta que roda no mesmo processo. As convenções aplicam a mesma regra ao próprio span do agente: um agente que roda como serviço remoto é CLIENT do ponto de vista do chamador, e um framework de agente em processo é INTERNAL.

### Os atributos que acompanham cada kind

| Span | Atributos |
|---|---|
| chamada ao modelo | `gen_ai.operation.name`, `gen_ai.provider.name`, `gen_ai.request.model`, `gen_ai.response.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, `gen_ai.response.id` |
| chamada de ferramenta | `gen_ai.tool.name`, `gen_ai.tool.call.id` |
| execução do agente | `gen_ai.agent.name`, `gen_ai.agent.id` |

### Por que importa

Os backends desenham um waterfall a partir dos kinds e dos links com o pai. Um span CLIENT sem response id não pode ser associado ao log do provedor. Um span de ferramenta sem pai é um órfão, e você não consegue mais ver qual etapa do agente causou a chamada.

## Follow-ups

- **Level 1:** O que une os spans em uma única árvore? Expected: um trace id compartilhado e um parent span id em cada filho.
- **Level 2:** O agente invoca um serviço remoto de agente em vez de um local. Qual é o kind desse span? Expected: CLIENT, porque o agente roda em outro processo.
- **Level 2:** Qual atributo permite que um painel separe o custo por provedor? Expected: `gen_ai.provider.name`, e painéis multi-provedor quebram quando ele falta.
- **Level 3:** Um subagente roda dentro do mesmo processo. Ele inicia um novo trace? Expected: não. Ele é um span filho sob o span do agente pai, então a execução inteira fica em um único trace.

## Wrong answers

- "Toda chamada de ferramenta é um span CLIENT." Uma ferramenta que roda no seu processo é INTERNAL. Só a chamada que sai do processo é CLIENT.
- "O kind é apenas decoração." Backends leem o kind para mostrar direção, e as convenções o definem por categoria de span.
- "Iniciar um novo trace para cada chamada de ferramenta, por isolamento." Traces separados perdem o link com o pai, então não dá para ver qual etapa causou a chamada.

## Taught in

A [lição de OpenTelemetry GenAI](../../../phases/13-tools-and-protocols/20-opentelemetry-genai/) desenha a hierarquia de spans, e a [lição de convenções](../../../phases/14-agent-engineering/23-otel-genai-conventions/) nomeia as categorias de span e seus kinds.
