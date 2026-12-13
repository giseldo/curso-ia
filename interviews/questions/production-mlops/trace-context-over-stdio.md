---
id: trace-context-over-stdio
title: Um único trace entre servidores HTTP e stdio
card: production-mlops
kind: design
level: 3
roles: [ai-evaluation-reliability-engineer, inference-engineer]
rounds: [system-design, debugging]
tags: [tracing, mcp, traceparent, propagation]
minutes: 12
lessons: [phases/13-tools-and-protocols/20-opentelemetry-genai]
manuals: []
practice: []
cheatsheet: [genai-observability]
related: [production-mlops/span-kind-client-or-internal, production-mlops/read-this-span]
updated: 2026-11-03
---

Seu agente usa três servidores de ferramentas pelo protocolo MCP. Dois deles falam streamable HTTP e um roda como subprocesso local via stdio. Projete como um único trace id chega aos três e diga o que cada servidor precisa fazer quando ele chega.

## Short answer

Para os servidores HTTP, injete o cabeçalho W3C `traceparent` em toda requisição, como faz qualquer cliente HTTP instrumentado. O transporte stdio não tem cabeçalhos, então coloque o mesmo valor no campo `_meta` de cada requisição JSON-RPC até que o protocolo adicione um campo padrão para isso. Cada servidor lê o valor, abre seu próprio span como filho desse contexto, grava o trace id nos seus logs e propaga o contexto se chamar mais alguma coisa.

## Full answer

### Por que isso vale o trabalho

A lição abre com um relato de produção: o agente às vezes responde em 3 segundos e às vezes em 30. Os logs mostram as chamadas ao modelo e nada mais. A causa era um processo de ferramentas que travava durante o cold start, e nada menos que um trace ponta a ponta conseguia mostrar isso.

### Os servidores HTTP

Streamable HTTP transporta cabeçalhos padrão. O cliente injeta `traceparent`, e o servidor inicia um span sob esse pai. Do lado do cliente a chamada é um span CLIENT sob o span `execute_tool`. Do lado do servidor o trabalho é filho do mesmo trace. A diferença entre os dois é o tempo de transporte.

### O servidor stdio

Stdio não transporta cabeçalhos HTTP. O roadmap do protocolo discute um campo `_meta.traceparent` em chamadas JSON-RPC. Enquanto não sai, inclua o valor de `traceparent` em `_meta` em toda requisição por conta própria e faça o servidor lê-lo dali. O servidor registra o trace id em log para que uma linha de log e um span possam ser ligados depois.

### O que todo servidor faz com o contexto

1. Faz o parse do contexto a partir do cabeçalho ou de `_meta`.
2. Inicia um span como filho desse contexto, não um trace novo.
3. Grava o trace id em toda linha de log da requisição.
4. Propaga o contexto para qualquer serviço que chamar em seguida.

### O que você enxerga depois

Um único waterfall: a etapa do agente, a chamada de ferramenta, o trabalho do servidor. Um travamento aparece como um span longo de servidor sob um span longo de cliente. Ao lado dos spans, emita o histograma de duração de execução por ferramenta, que responde às perguntas do painel sem precisar abrir um trace.

## Follow-ups

- **Level 3:** Um servidor ignora o campo `_meta`. O que você vê no trace? Expected: o trabalho do servidor aparece como um trace separado ou não aparece, e o span de cliente mostra a duração mas não onde o tempo foi gasto.
- **Level 3:** Qual span registra o travamento, o span do cliente ou o do servidor? Expected: ambos. O span do cliente mostra a espera do lado do agente, o span do servidor mostra o que o servidor fez, e a diferença entre eles é o transporte.
- **Level 4:** Outra equipe opera um servidor de ferramentas. O que você pede para ela garantir? Expected: aceitar o contexto de cabeçalhos ou de `_meta`, continuar o trace em vez de iniciar um novo, registrar o trace id em log e exportar spans para um backend que ambas as equipes possam ler.

## Wrong answers

- "Registrar um request id em log e cruzar os logs depois." Um request id não tem estrutura pai-filho nem temporização. Um trace tem ambos.
- "O servidor stdio é local, então não precisa de tracing." O travamento na lição estava no cold start de um servidor local. Local não significa rápido.
- "Colocar o trace id no prompt para o modelo carregá-lo." O modelo não é um transporte, e um valor que muda no prompt também quebra o prefix cache.

## Taught in

A [lição de OpenTelemetry GenAI](../../../phases/13-tools-and-protocols/20-opentelemetry-genai/) cobre a propagação pelos transportes MCP e a métrica de duração de ferramenta.
