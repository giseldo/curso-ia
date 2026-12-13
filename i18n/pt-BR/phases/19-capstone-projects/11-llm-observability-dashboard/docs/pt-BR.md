# Capstone 11 — Dashboard de observabilidade e avaliação de LLMs

> O Langfuse virou open-core. O Arize Phoenix publicou os mapeamentos de semconv GenAI de 2026. Helicone e Braintrust reforçaram a atribuição de custo por usuário. O OpenLLMetry da Traceloop se tornou a instrumentação de SDK de fato. O formato de produção é ClickHouse para traces, Postgres para metadados, Next.js para a UI e um pequeno exército de jobs de avaliação (DeepEval, RAGAS, LLM-judge) rodando sobre traces amostrados. Construa um auto-hospedado, ingira de pelo menos quatro famílias de SDK e demonstre a detecção de uma regressão injetada em menos de cinco minutos.

**Tipo:** Capstone
**Linguagens:** TypeScript (UI), Python / TypeScript (ingestão + avaliações), SQL (ClickHouse)
**Pré-requisitos:** Fase 11 (engenharia de LLMs), Fase 13 (ferramentas), Fase 17 (infraestrutura), Fase 18 (segurança)
**Fases exercitadas:** P11 · P13 · P17 · P18
**Tempo:** 25 horas

## O problema

Toda equipe de IA que roda tráfego de produção em 2026 mantém um plano de observabilidade ao lado do modelo. Atribuição de custo. Detecção de alucinação. Monitoramento de drift. Sinal de jailbreak. Dashboards de SLO. Alertas de vazamento de PII. As referências open-source — Langfuse, Phoenix, OpenLLMetry — convergiram para as convenções semânticas GenAI do OpenTelemetry como esquema de ingestão. Agora você pode instrumentar OpenAI, Anthropic, Google, LangChain, LlamaIndex e vLLM com um SDK e enviar spans compatíveis.

Você vai construir um dashboard auto-hospedado que ingere de pelo menos quatro famílias de SDK, roda um pequeno conjunto de jobs de avaliação sobre traces amostrados, detecta drift e emite alertas. A régua de medição: dada uma regressão injetada deliberadamente (um prompt que passa a produzir PII), o dashboard a detecta e dispara um alerta em menos de cinco minutos.

## O conceito

A ingestão é OTLP HTTP. O SDK produz spans com semconv GenAI: `gen_ai.system`, `gen_ai.request.model`, `gen_ai.usage.input_tokens`, `gen_ai.response.id`, `llm.prompts`, `llm.completions`. Os spans chegam ao ClickHouse para análise colunar; os metadados (usuários, sessões, apps) vão para o Postgres.

As avaliações rodam como jobs em lote sobre traces amostrados. O DeepEval pontua faithfulness, toxicidade e relevância da resposta. O RAGAS pontua métricas de recuperação quando o trace carrega contexto de recuperação. LLM-judges customizados rodam verificações específicas do domínio (vazamento de PII, resposta fora da política). As execuções de avaliação gravam de volta no mesmo ClickHouse como spans de avaliação ligados ao trace pai.

A detecção de drift observa distribuições no espaço de embeddings ao longo do tempo (PSI ou divergência KL sobre embeddings de prompts) mais as tendências dos scores de avaliação. Os alertas alimentam o Prometheus Alertmanager e depois Slack / PagerDuty. A UI é Next.js 15 com Recharts.

## Arquitetura

```
production apps:
  OpenAI SDK  +  Anthropic SDK  +  Google GenAI SDK
  LangChain + LlamaIndex + vLLM
       |
       v
  OpenTelemetry SDK with GenAI semconv
       |
       v  OTLP HTTP
  collector (ingest, sample, fan-out)
       |
       +-------------+-----------+
       v             v           v
   ClickHouse    Postgres    S3 archive
   (spans)       (metadata)  (raw events)
       |
       +---> eval jobs (DeepEval, RAGAS, LLM-judge)
       |     sampled or all-trace
       |     write eval spans back
       |
       +---> drift detector (PSI / KL on prompt embeddings)
       |
       +---> Prometheus metrics -> Alertmanager -> Slack / PagerDuty
       |
       v
   Next.js 15 dashboard (Recharts)
```

## Stack

- Ingestão: SDKs OpenTelemetry + convenções semânticas GenAI; transporte OTLP HTTP
- Collector: OpenTelemetry Collector com processador de tail-sampling (para controle de custo)
- Armazenamento: ClickHouse para spans, Postgres para metadados, S3 para arquivo de eventos brutos
- Avaliações: DeepEval, RAGAS 0.2, pacote de avaliadores do Arize Phoenix, LLM-judge customizado
- Drift: PSI / KL sobre embeddings de prompts agregados (sentence-transformers), semanalmente
- Alertas: Prometheus Alertmanager -> Slack / PagerDuty
- UI: Next.js 15 App Router + Recharts + server actions
- SDKs suportados de fábrica: OpenAI, Anthropic, Google GenAI, LangChain, LlamaIndex, vLLM

```figure
ce-otel-drift
```

## Construa na prática

1. **Config do collector.** OpenTelemetry Collector com o receiver OTLP HTTP, um tail-sampler que mantém 100% dos traces com erro e 10% dos bem-sucedidos, e exporters para ClickHouse e S3.

2. **Schema do ClickHouse.** Tabela `spans` com colunas espelhando a semconv GenAI: `gen_ai_system`, `gen_ai_request_model`, `input_tokens`, `output_tokens`, `latency_ms`, `prompt_hash`, `trace_id`, `parent_span_id`, mais um saco JSON para payloads longos. Adicione índices secundários por user_id e app_id.

3. **Teste de cobertura de SDKs.** Escreva um pequeno app cliente usando cada SDK (OpenAI, Anthropic, Google, LangChain, LlamaIndex, vLLM) com auto-instrumentação do OpenLLMetry. Verifique se cada um produz spans GenAI canônicos que chegam ao ClickHouse.

4. **Jobs de avaliação.** Um job agendado lê os traces amostrados dos últimos 15 minutos e executa faithfulness, toxicidade e relevância da resposta do DeepEval. As saídas são spans de avaliação ligados ao trace pai.

5. **LLM-judge customizado.** Um juiz de vazamento de PII: dada uma resposta, chama um LLM guarda para pontuar a probabilidade de vazamento de PII. Respostas com score alto vão para uma fila de triagem.

6. **Detecção de drift.** Um job semanal calcula o PSI entre os embeddings de prompts agregados desta semana e o baseline das 4 semanas anteriores. Se o PSI passar do limiar, alerta.

7. **Dashboard.** Next.js 15 com páginas: visão geral (spans/s, custo/usuário, latência p95), traces (busca + waterfall), avaliações (tendência de faithfulness, toxicidade), drift (PSI ao longo do tempo), alertas.

8. **Cadeia de alertas.** Um exporter Prometheus lê agregados de scores de avaliação e percentis de latência; o Alertmanager roteia para o Slack em avisos e para o PagerDuty em violações críticas.

9. **Sonda de regressão.** Injete um bug: o chatbot avaliado passa a vazar SSNs falsos em 1% das vezes. Meça o tempo de detecção (MTTD): do bug implantado ao alerta no Slack. A detecção é a parte do MTTR que o dashboard possui; a correção e o redeploy vêm depois.

## Use na prática

```
$ curl -X POST https://my-otel-collector/v1/traces -d @trace.json
[collector]  accepted 1 trace, 3 spans
[clickhouse] inserted 3 spans (app=chat, user=u_42)
[eval]       DeepEval faithfulness 0.82, toxicity 0.03
[drift]      weekly PSI 0.08 (below 0.2 threshold)
[ui]         live at https://obs.example.com
```

## Entregue

`outputs/skill-llm-observability.md` é o entregável. Dada uma aplicação LLM, o dashboard ingere seus traces, roda avaliações, alerta sobre drift e exibe o detalhamento de custo/usuário em Next.js.

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | Cobertura do schema de traces | Número de famílias de SDK produzindo spans GenAI canônicos (meta: 6+) |
| 20 | Correção das avaliações | Scores do DeepEval / RAGAS vs. conjunto rotulado à mão |
| 20 | UX do dashboard | MTTD na regressão injetada (meta: abaixo de 5 minutos) |
| 20 | Custo / escala | Ingestão sustentada de 1k spans/s sem backlog |
| 15 | Alertas + detecção de drift | Cadeia Prometheus/Alertmanager exercitada de ponta a ponta |
| **100** | | |

## Exercícios

1. Adicione instrumentação customizada para o framework Haystack. Verifique se spans canônicos chegam ao ClickHouse com atributos `gen_ai.*` fiéis.

2. Troque o DeepEval pelos avaliadores do Phoenix sobre os mesmos traces. Meça o desvio de scores entre os dois motores de avaliação.

3. Refine o detector de drift: calcule o PSI por app-id em vez de globalmente. Mostre trilhas de drift por app.

4. Adicione uma página de "impacto no usuário": custo por usuário e taxa de falha por usuário com sparklines.

5. Construa uma política de tail-sampling que mantenha 100% dos traces com toxicidade > 0.5 mais uma amostra estratificada de 10% do restante. Meça o viés de amostragem introduzido.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| GenAI semconv | "Atributos OTel de LLM" | Especificação OpenTelemetry de 2025 para atributos de spans de LLM (sistema, modelo, tokens) |
| Tail sampling | "Amostragem pós-trace" | O collector decide manter ou descartar um trace depois que ele termina (pode espiar erros) |
| PSI | "Population stability index" | Métrica de drift que compara duas distribuições; > 0.2 normalmente indica drift significativo |
| LLM-judge | "Avaliação como modelo" | Um LLM pontuando a saída de outro LLM com uma rubrica (faithfulness, toxicidade, PII) |
| Política de tail-sampling | "Regra de retenção" | Regra que decide quais traces persistir e quais descartar; com erro + taxa de amostragem |
| Span de avaliação | "Trace de avaliação ligado" | Span filho que carrega um score de avaliação ligado ao span original da chamada ao LLM |
| Custo por usuário | "Economia unitária" | Custo em dólares atribuído a um user_id em uma janela; métrica-chave de produto |

## Leitura complementar

- [Langfuse](https://github.com/langfuse/langfuse) — a plataforma de observabilidade open-core de referência
- [Arize Phoenix](https://github.com/Arize-ai/phoenix) — referência alternativa com forte suporte a drift
- [OpenLLMetry (Traceloop)](https://github.com/traceloop/openllmetry) — família de SDKs de auto-instrumentação
- [OpenTelemetry GenAI semantic conventions](https://opentelemetry.io/docs/specs/semconv/gen-ai/) — o esquema de ingestão
- [Helicone](https://www.helicone.ai) — observabilidade hospedada alternativa
- [Braintrust](https://www.braintrust.dev) — plataforma alternativa centrada em avaliação
- [ClickHouse documentation](https://clickhouse.com/docs) — armazenamento colunar de spans
- [DeepEval](https://github.com/confident-ai/deepeval) — biblioteca de avaliadores
