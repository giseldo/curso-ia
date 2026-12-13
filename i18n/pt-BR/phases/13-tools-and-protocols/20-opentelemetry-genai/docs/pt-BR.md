# OpenTelemetry GenAI — Rastreando Chamadas de Ferramenta de Ponta a Ponta

> Um agente chama cinco ferramentas, três servidores MCP e dois subagentes. Você precisa de um único rastreamento (trace) através de tudo isso. As convenções semânticas OpenTelemetry GenAI (atributos estáveis na v1.37 e superior) são o padrão de 2026, suportadas nativamente por Datadog, Langfuse, Arize Phoenix, OpenLLMetry e AgentOps. Esta lição nomeia os atributos obrigatórios, percorre a hierarquia de spans (agente → LLM → ferramenta) e entrega um emissor de spans em stdlib que você pode conectar a qualquer exportador OTel.

**Tipo:** Construção
**Linguagens:** Python (stdlib, emissor de spans OTel), TypeScript
**Pré-requisitos:** Fase 13 · 07 (servidor MCP), Fase 13 · 08 (cliente MCP)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Nomear os atributos OTel GenAI obrigatórios para um span de LLM e um span de execução de ferramenta.
- Construir uma hierarquia de trace que cubra o loop do agente, chamada ao LLM, chamada de ferramenta e despacho de cliente MCP.
- Decidir qual conteúdo capturar (opt-in) versus ocultar/redigir (padrão).
- Emitir spans para um coletor local (Jaeger, Langfuse) sem reescrever o código das ferramentas.

## O problema

Uma depuração de fevereiro de 2026: o usuário relata "meu agente às vezes leva 30 segundos para responder; outras vezes 3 segundos". Sem traces. Os logs mostram a chamada ao LLM, mas não o despacho da ferramenta, nem a ida e volta ao servidor MCP, nem o subagente. Você chuta. Eventualmente descobre: um servidor MCP ocasionalmente trava em cold-start.

Sem rastreamento de ponta a ponta, você não consegue encontrar isso. O OTel GenAI resolve isso.

As convenções se estabilizaram em 2025-2026 sob o grupo de convenções semânticas do OpenTelemetry. Elas definem nomes de atributos estáveis para que Datadog, Langfuse, Phoenix, OpenLLMetry e AgentOps analisem todos os mesmos spans. Instrumente uma vez; envie para qualquer backend.

## O conceito

### Hierarquia de spans

```
agent.invoke_agent  (top, INTERNAL span)
 ├── llm.chat       (CLIENT span)
 ├── tool.execute   (INTERNAL)
 │    └── mcp.call  (CLIENT span)
 ├── llm.chat       (CLIENT span)
 └── subagent.invoke (INTERNAL)
```

Tudo se aninha sob um único trace id. Span ids vinculam as relações pai-filho.

### Atributos obrigatórios

De acordo com a semconv de 2025-2026:

- `gen_ai.operation.name` — `"chat"`, `"text_completion"`, `"embeddings"`, `"execute_tool"`, `"invoke_agent"`.
- `gen_ai.provider.name` — `"openai"`, `"anthropic"`, `"google"`, `"azure_openai"`.
- `gen_ai.request.model` — string do modelo solicitado (ex.: `"gpt-4o-2024-08-06"`).
- `gen_ai.response.model` — o modelo efetivamente servido.
- `gen_ai.usage.input_tokens` / `gen_ai.usage.output_tokens`.
- `gen_ai.response.id` — id da resposta do provedor para correlação.

Para spans de ferramenta:

- `gen_ai.tool.name` — identificador da ferramenta.
- `gen_ai.tool.call.id` — o id específico da chamada.
- `gen_ai.tool.description` — descrição da ferramenta (opcional).

Para spans de agente:

- `gen_ai.agent.name` / `gen_ai.agent.id` / `gen_ai.agent.description`.

### Tipos de span (Span kinds)

- `SpanKind.CLIENT` para chamadas que cruzam uma fronteira de processo (provedor de LLM, servidor MCP).
- `SpanKind.INTERNAL` para as etapas do próprio loop do agente e execução de ferramentas.

### Captura de conteúdo opt-in

Por padrão, os spans carregam métricas e temporização — não prompts ou completions. Payloads grandes e PII vêm desativados por padrão. Defina `OTEL_SEMCONV_STABILITY_OPT_IN=gen_ai_latest_experimental` e variáveis de ambiente específicas de captura de conteúdo para incluir conteúdo. Revise cuidadosamente antes de habilitar em produção.

### Eventos em spans

Eventos em nível de token podem ser adicionados como eventos de span:

- `gen_ai.content.prompt` — mensagens de entrada.
- `gen_ai.content.completion` — mensagens de saída.
- `gen_ai.content.tool_call` — chamada de ferramenta conforme registrada.

Eventos são ordenados no tempo dentro de um span para replay detalhado.

### Exportadores

Spans OTel exportam para:

- **Jaeger / Tempo.** OSS, on-prem.
- **Langfuse.** Específico para observabilidade de LLM; visualiza uso de tokens.
- **Arize Phoenix.** Avaliações + rastreamento combinados.
- **Datadog.** Comercial; analisa nativamente atributos `gen_ai.*`.
- **Honeycomb.** Orientado a colunas; amigável para consultas.

Todos falam OTLP, o formato de transmissão. Seu código não se importa.

### Propagação através do MCP

Quando um cliente MCP chama um servidor, injete o cabeçalho W3C traceparent na requisição. Streamable HTTP suporta cabeçalhos padrão. Stdio não carrega cabeçalhos HTTP nativamente; o roadmap de 2026 da especificação discute adicionar um campo `_meta.traceparent` em chamadas JSON-RPC.

Até que isso chegue: inclua o traceparent manualmente no `_meta` de cada requisição. O servidor registra o trace id.

### Métricas

Ao lado dos spans, a semconv GenAI define métricas:

- `gen_ai.client.token.usage` — histograma.
- `gen_ai.client.operation.duration` — histograma.
- `gen_ai.tool.execution.duration` — histograma.

Use-as para painéis que não precisam de detalhes por chamada.

### Camada AgentOps

AgentOps (fundada em 2024) é especializada em observabilidade GenAI. Ela encapsula frameworks populares (LangGraph, Pydantic AI, CrewAI) para emitir spans OTel automaticamente. Útil se sua stack usa um framework suportado; use instrumentação manual caso contrário.

```figure
t3-span-waterfall
```

## Use na prática

`code/main.py` emite spans no formato OTel para stdout (em formato semelhante a OTLP-JSON) para um agente que chama um LLM, despacha duas ferramentas e faz uma ida e volta MCP. Sem exportador real — a lição foca no formato do span e no conjunto de atributos. Cole a saída em um visualizador compatível com OTLP ou apenas leia-a.

O que observar:

- O trace id é compartilhado entre todos os spans.
- Links pai-filho são codificados via `parentSpanId`.
- Os atributos `gen_ai.*` obrigatórios são preenchidos.
- A captura de conteúdo vem desativada por padrão; um cenário a ativa via variável de ambiente.

## Entregue

Esta lição produz `outputs/skill-otel-genai-instrumentation.md`. Dada uma base de código de agente, a skill produz um plano de instrumentação: onde adicionar spans, quais atributos preencher e quais exportadores direcionar.

## Exercícios

1. Execute `code/main.py`. Conte os spans e identifique qual é CLIENT versus INTERNAL.

2. Ative a captura de conteúdo (variável de ambiente) e confirme que eventos `gen_ai.content.prompt` e `gen_ai.content.completion` aparecem. Observe as implicações para PII.

3. Adicione a métrica de execução de ferramenta `gen_ai.tool.execution.duration` e emita-a como uma amostra de histograma por chamada.

4. Propague um traceparent de um span de agente pai para o campo `_meta.traceparent` de uma requisição MCP. Verifique que o servidor MCP veria o mesmo trace id.

5. Leia a especificação semconv OTel GenAI. Identifique um atributo listado na semconv que o código desta lição NÃO emite. Adicione-o.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| OTel | "OpenTelemetry" | Padrão aberto para traces, métricas e logs |
| GenAI semconv | "Convenções semânticas GenAI" | Nomes de atributos estáveis para spans de LLM / ferramenta / agente |
| `gen_ai.*` | "O namespace de atributos" | Todos os atributos GenAI compartilham este prefixo |
| Span | "Operação cronometrada" | Uma unidade de trabalho com início, fim e atributos |
| Trace | "Ancestralidade entre spans" | Árvore de spans que compartilham um trace id |
| SpanKind | "CLIENT / SERVER / INTERNAL" | Dicas sobre a direção do span |
| OTLP | "OpenTelemetry Protocol" | Formato de transmissão para exportadores |
| Conteúdo opt-in | "Captura de prompt / completion" | Desativado por padrão; variável de ambiente para habilitar |
| traceparent | "Cabeçalho W3C" | Propaga contexto de trace entre serviços |
| Exportador | "Enviador específico de backend" | Componente que envia spans para Jaeger / Datadog / etc. |

## Leitura complementar

- [OpenTelemetry — GenAI semconv](https://opentelemetry.io/docs/specs/semconv/gen-ai/) — convenções canônicas para spans, métricas e eventos GenAI
- [OpenTelemetry — Spans GenAI](https://opentelemetry.io/docs/specs/semconv/gen-ai/gen-ai-spans/) — lista de atributos de spans de LLM e execução de ferramenta
- [OpenTelemetry — Spans de agente GenAI](https://opentelemetry.io/docs/specs/semconv/gen-ai/gen-ai-agent-spans/) — span `invoke_agent` em nível de agente
- [open-telemetry/semantic-conventions — Spans GenAI](https://github.com/open-telemetry/semantic-conventions/blob/main/docs/gen-ai/gen-ai-spans.md) — fonte da verdade hospedada no GitHub
- [Datadog — Convenção semântica OTel para LLM](https://www.datadoghq.com/blog/llm-otel-semantic-convention/) — passo a passo de integração em produção
