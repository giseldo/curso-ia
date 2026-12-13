# Lição Capstone 28: Observabilidade com Spans OTel GenAI e Métricas Prometheus

> Um harness de agente sem observabilidade é uma caixa preta que custa dinheiro. Esta lição implementa manualmente um construtor de spans que emite registros compatíveis com as convenções semânticas OpenTelemetry GenAI, grava-os em um arquivo JSON-Lines (um span por linha) e expõe contadores e histogramas no formato de texto do Prometheus. Tudo em Python stdlib e rodando offline.

**Tipo:** Build
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 19 · 25 (verification gates), Fase 19 · 26 (sandbox), Fase 19 · 27 (eval harness), Fase 13 · 20 (OpenTelemetry GenAI), Fase 14 · 23 (convenções OTel GenAI)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Construir uma classe de dados de span moldada às convenções semânticas OpenTelemetry GenAI.
- Implementar um exportador JSONL que grava um span autocontido por linha.
- Construir contadores e histogramas com rótulos e exposição em formato de texto do Prometheus.
- Envolver qualquer chamável em um gerenciador de contexto de span que registra duração, status e exceções.
- Verificar se os spans emitidos fazem roundtrip através de `json.loads` e correspondem ao formato da especificação.

## O problema

Um agente de codificação em produção produz três classes de artefato a cada turno: uma chamada de modelo, uma execução de ferramenta e uma decisão de verification gate. Nenhuma delas é útil sem telemetria estruturada.

O primeiro modo de falha é o trace ausente. Algo deu errado na terça-feira, mas o único registro é um log de chat de 500 linhas. Não há registro de qual ferramenta rodou, quanto tempo levou, quantos tokens entraram no prompt ou se o gate recusou alguma coisa. O autor do agente precisa adivinhar.

O segundo modo de falha é o trace ilegível. O harness gravou spans, mas usou seus próprios nomes de campo ad-hoc. Nada no Grafana, Honeycomb, Jaeger ou na CLI local consegue lê-los. Qualquer ferramental existente na stack da equipe é desperdiçado porque os spans não seguem o padrão.

O terceiro modo de falha é a métrica não agregada. Você consegue ver uma chamada de ferramenta lenta no trace, mas não consegue responder "qual é a latência p95 das chamadas read_file na última hora?" porque não há métricas, apenas traces.

As convenções semânticas OpenTelemetry GenAI existem exatamente para isso. Elas definem um pequeno conjunto de atributos padrão que emissores de spans entre frameworks de LLM compartilham. Se seu harness grava esses atributos, todo backend compatível com OTel consegue lê-los.

## O conceito

```mermaid
flowchart TD
  Call[tool call / model call / gate decision] --> Span["SpanBuilder.span()<br/>context manager"]
  Span --> GenAI[GenAISpan<br/>trace_id / span_id / name<br/>attributes:<br/>gen_ai.system<br/>gen_ai.request.*<br/>gen_ai.usage.*<br/>start, end, status]
  GenAI --> Writer[JSONLWriter]
  GenAI --> Metrics[MetricsRegistry]
  Writer --> Traces[traces.jsonl]
  Metrics --> Prom[/metrics text/]
```

Cada operação no harness produz um span. Um span tem um trace id (toda a invocação do agente), um span id (esta operação específica), um nome (por exemplo `gen_ai.chat`, `gen_ai.tool.execution`), atributos que seguem as convenções GenAI, um tempo de início e fim e um status.

As convenções GenAI padronizam estas chaves de atributo: `gen_ai.system` (qual provedor, ex. `anthropic`, `openai`), `gen_ai.request.model` (o id do modelo), `gen_ai.request.max_tokens`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, `gen_ai.response.model`, `gen_ai.response.id`, `gen_ai.operation.name`, além das chaves específicas de ferramentas `gen_ai.tool.name` e `gen_ai.tool.call.id`.

O exportador grava JSONL. Um objeto JSON por linha. Este é o formato mais simples possível que ferramentas downstream podem fazer stream, grep e importar. Um exportador OTel real falaria OTLP gRPC; o exportador JSONL da lição é o equivalente offline e termina com código zero em qualquer estação de trabalho.

Métricas vivem ao lado dos traces. Um contador incrementa em cada chamada de ferramenta: `tools_called_total{tool="read_file"}`. Um histograma registra a latência observada: `tool_latency_ms{tool="read_file"}`. Ambos serializam no formato de exposição de texto do Prometheus, que é o padrão de fato para métricas baseadas em pull.

```figure
trace-spans
```

## Arquitetura

```mermaid
flowchart LR
  Harness[AgentHarness<br/>lessons 25-27] --> Span[SpanBuilder<br/>context mgr / attrs / status]
  Span --> Exporter[JSONLExporter<br/>traces.jsonl]
  Span --> Metrics[MetricsRegistry<br/>counters / histograms]
  Metrics --> Prom[Prometheus text<br/>exposition]
```

O construtor de spans é uma pequena classe com um método `span(name, attrs)` que retorna um gerenciador de contexto. O gerenciador de contexto registra o tempo de início ao entrar, registra o tempo de fim ao sair, anexa uma exceção se uma foi lançada e envia o span finalizado para o exportador.

O registro de métricas são dois dicionários. Contadores são `{(name, frozen_labels): int}`. Histogramas mantêm amostras brutas em uma lista e serializam para buckets de histograma do Prometheus no momento da exposição.

## O que você vai construir

`main.py` entrega:

1. Dataclass `GenAISpan`: trace_id, span_id, parent_span_id, name, attributes, start_unix_nano, end_unix_nano, status, status_message, events.
2. Classe `SpanBuilder` com gerenciador de contexto `span(name, attrs, parent=None)`.
3. Classe `JSONLExporter` com `export(span)` que anexa uma linha.
4. Classes `Counter` e `Histogram` além de `MetricsRegistry`.
5. `prometheus_exposition(registry)` que produz saída em formato de texto.
6. Decorador `wrap_tool_call(name)` que emite um span e atualiza métricas.
7. Demo: sintetiza uma invocação completa de agente (span gen_ai.chat em torno de spans de ferramenta), grava traces.jsonl, imprime a exposição do Prometheus e termina com código zero.

O trace id é um valor de 16 bytes (32 caracteres hexadecimais) e o span id é um valor de 8 bytes (16 caracteres hexadecimais), ambos recortados de `uuid4` hex aleatório. Isso corresponde aos tamanhos do W3C Trace Context que o OTel usa. O exportador nunca lança exceção; erros de I/O são expostos, mas o harness continua rodando.

O histograma tem um conjunto fixo de buckets para latência em milissegundos: 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, +Inf. É uma versão reduzida dos limites padrão do SDK OTel, que também incluem 0, 75, 750 e 7500. Amostras são armazenadas como uma lista; a exposição computa contagens por bucket sob demanda.

## Por que feito à mão em vez de opentelemetry-sdk

O SDK Python do OTel é uma dependência real. É também vários milhares de linhas de código, uma thread de exportação em segundo plano para o exportador OTLP e um custo de runtime que supera o orçamento de uma lição. A versão feita à mão ensina o formato do fio. Em produção você conecta os mesmos atributos no SDK real e ganha o exportador OTLP, batching e detecção de recursos de graça.

As convenções GenAI ainda estão marcadas como Development na especificação, e já renomearam atributos antes: `gen_ai.usage.prompt_tokens` tornou-se `gen_ai.usage.input_tokens`. Fixe a versão das convenções semânticas que você emite e verifique-a ao atualizar o SDK.

## Como isso se compõe com o resto da Trilha A

A Lição 25 produziu a cadeia de gates. A Lição 26 produziu o sandbox. A Lição 27 produziu o eval harness. A Lição 28 torna todos os três observáveis. A Lição 29 envolve cada passo da demo ponta a ponta em spans e imprime o texto do Prometheus ao final.

## Executando

```bash
cd phases/19-capstone-projects/28-observability-otel-traces
python3 code/main.py
npx tsx code/main.ts
python3 -m pytest code/tests/ -v
```

A demo emite um `traces.jsonl` no diretório de trabalho da lição (limpo ao final), depois imprime uma amostra de três spans e então imprime a exposição do Prometheus para os contadores e histogramas. Os testes verificam se os spans serializam em round-trip, se os atributos canônicos GenAI estão presentes, se os contadores incrementam corretamente e se a exposição do histograma contém as contagens de bucket esperadas.
