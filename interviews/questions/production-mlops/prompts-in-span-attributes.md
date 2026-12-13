---
id: prompts-in-span-attributes
title: O prompt completo deve viver no span?
card: production-mlops
kind: tradeoff
level: 2
roles: [ai-evaluation-reliability-engineer, inference-engineer, ai-data-engineer]
rounds: [system-design, design-review]
tags: [tracing, pii, content-capture, genai-conventions]
minutes: 8
lessons: [phases/14-agent-engineering/23-otel-genai-conventions, phases/13-tools-and-protocols/20-opentelemetry-genai]
manuals: []
practice: []
cheatsheet: [genai-observability]
related: [production-mlops/read-this-span, production-mlops/renamed-token-attribute]
updated: 2026-11-03
---

Seu backend de traces pode armazenar o prompt completo e a resposta em cada span de modelo. A equipe de suporte quer ativar isso porque depura tickets pelos traces. A equipe de segurança quer manter desligado. O que você decide e como ainda entrega ao suporte o que ele precisa?

## Short answer

Mantenha a captura de conteúdo desligada, que é o padrão recomendado pelas convenções. Armazene prompts e respostas no seu próprio armazenamento, com controle de acesso e período de retenção, e grave um id de referência no span. O suporte segue o id do trace até o conteúdo, e o backend de traces nunca guarda dados de clientes.

## Full answer

### Qual é o padrão

Por padrão, um span carrega tempos e métricas, não prompts ou respostas. A captura de conteúdo é opt-in por meio da variável de opt-in de estabilidade e de variáveis separadas de conteúdo. Quando ligada, o conteúdo vai para `gen_ai.input.messages`, `gen_ai.output.messages` e `gen_ai.system_instructions`, ou para os eventos de conteúdo no span.

### O que dá errado quando está ligada

Prompts carregam dados pessoais, segredos e documentos de clientes. Operadores leem traces, e o backend de traces define sua própria retenção. A lição de convenções lista "capturar prompts completos em spans" como a primeira forma pela qual o padrão falha. Um backend de traces também é um alvo atraente, porque concentra tudo em um só lugar.

### O padrão que funciona

Armazene o conteúdo fora do trace: no seu armazenamento de logs ou object storage, sob seu próprio controle de acesso, log de auditoria e retenção. Coloque um id de referência no span. A lição chama isso de padrão de referência externa, e ele também serve como defesa contra envenenamento de conteúdo, porque o texto envenenado nunca entra no armazenamento de telemetria.

### O que o suporte recebe

O mesmo caminho de depuração com um passo extra: trace, span, id de referência, armazenamento de conteúdo. Esse armazenamento pode mascarar padrões conhecidos na escrita e registrar toda leitura. A maioria dos tickets nem precisa do conteúdo, porque o span já mostra o modelo, os tokens, a latência, as invocações de ferramentas e o status.

### Do que você abre mão

De uma visualização em um clique do prompt dentro da interface de traces. Esse é o preço, e ele é pequeno perto de um backend de traces cheio de dados de clientes.

## Follow-ups

- **Level 2:** Quais spans podem carregar conteúdo bruto quando a captura está ligada? Expected: nenhum em produção. Mantenha uma regra única, apenas referências, para que ninguém tenha que decidir por span.
- **Level 3:** Um desenvolvedor liga a captura em staging por um dia. Qual é o risco? Expected: staging costuma reproduzir prompts de produção, e o backend os retém pelo seu período de retenção. Use prompts sintéticos ou limpe antes de exportar.
- **Level 3:** Como evitar que o repositório externo vire o mesmo vazamento? Expected: acesso por papel, log de auditoria de leituras, período de retenção e mascaramento de padrões conhecidos antes da gravação.

## Wrong answers

- "Ligue porque o backend de traces é interno." Operadores internos leem traces e a retenção do backend não é a sua política.
- "Guarde um hash do prompt no span." Um hash mostra repetição, mas não dá ao suporte nada para ler. Um id de referência para um armazenamento controlado faz ambos.
- "Mantenha o conteúdo no span e remova dados pessoais com regex." Padrões deixam passar casos, e o span continua sendo o armazenamento errado com a retenção errada.

## Taught in

A [lição de convenções](../../../phases/14-agent-engineering/23-otel-genai-conventions/) define a regra de opt-in e o padrão de armazenar conteúdo fora do span, e a [lição de OpenTelemetry GenAI](../../../phases/13-tools-and-protocols/20-opentelemetry-genai/) nomeia os eventos de conteúdo.
