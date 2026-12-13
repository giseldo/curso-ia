# Convenções Semânticas OpenTelemetry GenAI

> O GenAI SIG do OpenTelemetry (lançado em abril de 2024) define o esquema padrão para telemetria de agentes. Nomes de spans, atributos e regras de captura de conteúdo convergem entre fornecedores para que os traces de agentes signifiquem a mesma coisa no Datadog, Grafana, Jaeger e Honeycomb.

**Tipo:** Aprendizado + Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 13 (LangGraph), Fase 14 · 24 (Plataformas de Observabilidade)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Nomear as categorias de spans GenAI: modelo/cliente, agente, ferramenta.
- Distinguir spans `invoke_agent` `CLIENT` vs `INTERNAL` e quando cada um se aplica.
- Listar os atributos GenAI de nível superior: nome do provedor, modelo da requisição, ID da fonte de dados.
- Explicar o contrato de captura de conteúdo: opt-in, `OTEL_SEMCONV_STABILITY_OPT_IN`, recomendação de referência externa.

## O problema

Cada fornecedor inventa seus próprios nomes de span. Equipes de operações acabam construindo dashboards específicos por framework. O GenAI SIG do OpenTelemetry resolve isso definindo um padrão único para todo o ecossistema.

## O conceito

### Categorias de span

1. **Spans de modelo / cliente.** Cobrem chamadas brutas de LLM. Emitidos por SDKs de provedores (Anthropic, OpenAI, Bedrock) e adaptadores de modelos de frameworks.
2. **Spans de agente.** `create_agent` (quando o agente é construído) e `invoke_agent` (quando ele executa).
3. **Spans de ferramenta.** Um por invocação de ferramenta; conectado ao span do agente por relação pai-filho.

### Nomenclatura de spans de agente

- Nome do span: `invoke_agent {gen_ai.agent.name}` se nomeado; fallback para `invoke_agent`.
- Tipo de span (Span kind):
  - **CLIENT** — para serviços de agentes remotos (OpenAI Assistants API, Bedrock Agents).
  - **INTERNAL** — para frameworks de agentes em processo (LangChain, CrewAI, ReAct local).

### Atributos-chave

- `gen_ai.provider.name` — `anthropic`, `openai`, `aws.bedrock`, `google.vertex`.
- `gen_ai.request.model` — o ID do modelo.
- `gen_ai.response.model` — o modelo resolvido (pode diferir da requisição devido a roteamento).
- `gen_ai.agent.name` — identificador do agente.
- `gen_ai.operation.name` — `chat`, `completion`, `invoke_agent`, `tool_call`.
- `gen_ai.data_source.id` — para RAG: qual corpus ou armazenamento foi consultado.

Existem convenções específicas por tecnologia para Anthropic, Azure AI Inference, AWS Bedrock e OpenAI.

### Captura de conteúdo

A regra padrão: instrumentações NÃO DEVEM (SHOULD NOT) capturar entradas/saídas por padrão. A captura é opt-in via:

- `gen_ai.system_instructions`
- `gen_ai.input.messages`
- `gen_ai.output.messages`

Padrão recomendado em produção: armazene o conteúdo externamente (S3, seu armazenamento de logs) e registre referências nos spans (IDs de ponteiro, não texto). Essa é a defesa contra envenenamento de conteúdo da Lição 27 conectada à observabilidade.

### Estabilidade

A maioria das convenções está em estado experimental em março de 2026. Ative a prévia estável com:

```
OTEL_SEMCONV_STABILITY_OPT_IN=gen_ai_latest_experimental
```

O Datadog v1.37+ mapeia atributos GenAI nativamente para seu esquema de LLM Observability. Outros backends (Grafana, Honeycomb, Jaeger) suportam os atributos brutos.

### Onde esse padrão dá errado

- **Capturar prompts completos nos spans.** PII, segredos e dados de clientes em traces que a equipe de operações consegue ler. Armazene externamente.
- **Sem `gen_ai.provider.name`.** Dashboards multi-provedor quebram quando a atribuição está ausente.
- **Spans sem links de pai.** Spans de ferramenta órfãos. Sempre propague o contexto.
- **Não definir o opt-in de estabilidade.** Seus atributos podem ser renomeados em uma atualização do backend.

```figure
ae-genai-span-tree
```

## Construa na prática

`code/main.py` implementa um emissor de spans em stdlib compatível com as convenções GenAI:

- `Span` com esquema de atributos GenAI.
- `Tracer` com `start_span`, contextos aninhados.
- Uma execução scriptada de agente que emite: `create_agent`, `invoke_agent` (`INTERNAL`), spans por ferramenta e spans `chat` para chamadas de LLM.
- Um modo de captura de conteúdo que armazena prompts externamente e registra IDs nos spans.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

Saída: uma árvore de spans com todos os atributos GenAI obrigatórios e um "armazenamento externo" mostrando as referências de conteúdo opt-in.

## Use na prática

- **Datadog LLM Observability** (v1.37+) mapeia atributos nativamente.
- **Langfuse / Phoenix / Opik** (Lição 24) — auto-instrumentam o ecossistema.
- **Jaeger / Honeycomb / Grafana Tempo** — traces OTel brutos; construa dashboards a partir dos atributos GenAI.
- **Auto-hospedado** — execute o OTel Collector com um processador GenAI.

## Entregue

`outputs/skill-otel-genai.md` conecta spans OTel GenAI a um agente existente com padrões de captura de conteúdo e armazenamento por referência externa.

## Exercícios

1. Instrumente seu loop ReAct da Lição 01 com `invoke_agent` (`INTERNAL`) + spans por ferramenta. Envie para uma instância do Jaeger.
2. Adicione captura de conteúdo no modo "apenas referências": prompts no SQLite, atributos do span carregam apenas IDs de linha.
3. Leia a especificação de `gen_ai.data_source.id`. Conecte-o à sua busca do Mem0 da Lição 09.
4. Defina `OTEL_SEMCONV_STABILITY_OPT_IN=gen_ai_latest_experimental` e verifique se seus atributos não são renomeados pelo coletor.
5. Construa um dashboard: "quais erros de ferramenta se correlacionam com quais modelos" usando apenas atributos GenAI.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| GenAI SIG | "Grupo GenAI do OpenTelemetry" | Grupo de trabalho OTel que define o esquema |
| invoke_agent | "Span de agente" | Nome do span que representa uma execução de agente |
| Span CLIENT | "Chamada remota" | Span para uma chamada a um serviço de agente remoto |
| Span INTERNAL | "Em processo" | Span para uma execução de agente em processo |
| gen_ai.provider.name | "Provedor" | anthropic / openai / aws.bedrock / google.vertex |
| gen_ai.data_source.id | "Fonte RAG" | Qual corpus/armazenamento uma recuperação consultou |
| Captura de conteúdo | "Log de prompts" | Captura opt-in de mensagens; armazene externamente em produção |
| Opt-in de estabilidade | "Modo prévia" | Variável de ambiente para fixar convenções experimentais |

## Leitura complementar

- [OpenTelemetry GenAI semantic conventions](https://opentelemetry.io/docs/specs/semconv/gen-ai/) — a especificação
- [OpenAI Agents SDK](https://openai.github.io/openai-agents-python/) — spans GenAI por padrão
- [AutoGen v0.4 (Microsoft Research)](https://www.microsoft.com/en-us/research/articles/autogen-v0-4-reimagining-the-foundation-of-agentic-ai-for-scale-extensibility-and-robustness/) — spans OTel integrados
- [Claude Agent SDK](https://platform.claude.com/docs/en/agent-sdk/overview) — propagação de contexto de trace W3C
