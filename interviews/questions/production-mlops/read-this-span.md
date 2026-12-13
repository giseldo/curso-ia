---
id: read-this-span
title: Revise um span de uma nova branch de instrumentação
card: production-mlops
kind: code-reading
level: 3
roles: [ai-evaluation-reliability-engineer, inference-engineer, ai-data-engineer]
rounds: [coding, design-review]
tags: [opentelemetry, genai-conventions, pii, tracing]
minutes: 12
lessons: [phases/13-tools-and-protocols/20-opentelemetry-genai, phases/14-agent-engineering/23-otel-genai-conventions, phases/19-capstone-projects/28-observability-otel-traces]
manuals: []
practice: []
cheatsheet: [genai-observability]
related: [production-mlops/span-kind-client-or-internal, production-mlops/prompts-in-span-attributes]
updated: 2026-11-03
---

Um colega abre uma revisão que adiciona tracing ao agente. A branch emite este span em toda chamada ao modelo. Liste todos os problemas que você encontra antes de aprovar.

```json
{
  "traceId": "abcdefabcdefabcdefabcdefabcdefab",
  "spanId": "abcdefabcdefabcd",
  "parentSpanId": "",
  "name": "chat",
  "kind": "INTERNAL",
  "attributes": {
    "gen_ai.operation.name": "chat",
    "gen_ai.request.model": "our_smart_model",
    "gen_ai.usage.prompt_tokens": 500,
    "gen_ai.content.prompt": "You are a support agent. The customer's card number is ..."
  }
}
```

## Short answer

O span marca uma chamada ao modelo como INTERNAL, não tem pai e usa um nome de atributo antigo para os tokens de entrada. Ele omite o provedor, os tokens de saída, o modelo de resposta e o id de resposta, e grava o texto do prompt, com um número de cartão nele, dentro do trace. Corrija o kind e o link com o pai, use os nomes atuais dos atributos, adicione os atributos ausentes e tire o conteúdo de dentro do span.

## Full answer

### Os problemas, em ordem de dano

| Linha | Problema | Correção |
|---|---|---|
| `parentSpanId: ""` | span órfão; nenhum backend mostra qual etapa do agente fez a chamada | passe o contexto pai a partir do span `invoke_agent` |
| `kind: INTERNAL` | uma chamada ao modelo atravessa fronteira de processo | `CLIENT` |
| `gen_ai.content.prompt` | texto do prompt com dados de cliente em um banco que operadores leem | captura desligada por padrão; armazene o conteúdo fora e coloque um id de referência no span |
| `gen_ai.usage.prompt_tokens` | o atributo foi renomeado; backends leem `gen_ai.usage.input_tokens` | use o nome atual e adicione `gen_ai.usage.output_tokens` |
| sem `gen_ai.provider.name` | painéis de custo e erro não conseguem separar por provedor | defina em todo span de modelo |
| sem `gen_ai.response.model` | com roteamento, o modelo servido pode diferir do alias pedido | registre o que o provedor retornou |
| sem `gen_ai.response.id` | sem como ligar o span ao log do próprio provedor | registre o id de resposta |

### Por que a linha do conteúdo é a briga principal

As convenções dizem que instrumentações não devem capturar entradas e saídas por padrão. A captura é opt-in por variável de ambiente, e o padrão de produção guarda o conteúdo no seu próprio armazenamento de logs e grava um ponteiro no span. Um prompt com número de cartão em um backend de traces é um vazamento de dados com uma política de retenção que você não escolheu.

### Por que o atributo renomeado vai voltar

As convenções GenAI ainda estão marcadas como em desenvolvimento e já renomearam atributos antes. Fixe a versão das convenções que você emite, configure o opt-in de estabilidade e teste os nomes dos atributos dos spans emitidos, senão a próxima atualização do SDK reabre esta revisão.

## Follow-ups

- **Level 3:** Por que o pai vazio importa mais do que o kind errado? Expected: sem pai, o span fica órfão, o trace deixa de ser uma árvore e você não vê qual etapa fez a chamada.
- **Level 3:** A equipe precisa do texto do prompt para depurar falhas. O que você oferece? Expected: armazene prompts em um banco separado com controle de acesso e coloque um id de referência no span, que é o padrão recomendado pelas convenções para produção.
- **Level 4:** Como evitar que o nome antigo do atributo volte após uma atualização? Expected: fixe a versão das convenções, defina a variável de opt-in de estabilidade e adicione um teste que valide os nomes dos atributos nos spans emitidos.

## Wrong answers

- "Tem um trace id e um nome de modelo, então está bom." Um trace id sozinho não liga o span ao pai, e um nome de modelo sem provedor não pode ser atribuído.
- "Deixe o prompt no span, é útil." Prompts carregam dados pessoais e segredos para um banco que operadores leem. O padrão é desligado, e a produção armazena conteúdo fora do span.
- "Os dois nomes de token são sinônimos." Backends leem o nome atual. O antigo cai em um atributo desconhecido e o painel de tokens não mostra nada.

## Taught in

A [lição de OpenTelemetry GenAI](../../../phases/13-tools-and-protocols/20-opentelemetry-genai/) lista os atributos obrigatórios, a [lição de convenções](../../../phases/14-agent-engineering/23-otel-genai-conventions/) define a regra de captura de conteúdo e a [lição de traces do capstone](../../../phases/19-capstone-projects/28-observability-otel-traces/) destaca o atributo de token renomeado.
