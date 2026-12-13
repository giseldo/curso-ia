# Seleção de stack de observabilidade para LLMs

> O mercado de observabilidade de 2026 se divide em duas categorias. Plataformas de desenvolvimento (LangSmith, Langfuse, Comet Opik) empacotam monitoramento com evals, gerenciamento de prompts e replays de sessão. Ferramentas de gateway/instrumentação (Helicone, SigNoz, OpenLLMetry, Phoenix) focam em telemetria. O Langfuse tem núcleo com licença MIT e bom equilíbrio OSS (50 mil eventos/mês grátis na nuvem). O Phoenix é nativo de OpenTelemetry sob Elastic License 2.0 — excelente para visualização de drift/RAG, mas não um backend persistente de produção. O Arize AX usa integração zero-copy com Iceberg/Parquet e afirma ser 100x mais barato que a observabilidade monolítica. O LangSmith lidera para LangChain/LangGraph, US$ 39/usuário/mês, self-host só no Enterprise. O Helicone é baseado em proxy, com setup de 15-30 min e 100 mil req/mês grátis, mas com menos profundidade em traces de agentes. Padrão comum de produção: Gateway (Helicone/Portkey) + plataforma de eval (Phoenix/TruLens) unidos por OpenTelemetry.

**Tipo:** Aprender
**Linguagens:** Python (stdlib, simulador de brinquedo de amostragem de traces)
**Pré-requisitos:** Fase 17 · 08 (Métricas de inferência), Fase 14 (Engenharia de agentes)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Distinguir plataformas de desenvolvimento (pacote: evals + prompts + sessões) de ferramentas de gateway/telemetria (apenas traces + métricas).
- Mapear seis ferramentas principais (Langfuse, LangSmith, Phoenix, Arize AX, Helicone, Opik) para licenciamento, preço e casos de uso ideais.
- Explicar o padrão de "cola" com OpenTelemetry que permite combinar uma ferramenta de gateway com uma plataforma de eval separada.
- Nomear o diferencial de custo de 2026 (a abordagem zero-copy do Arize AX vs ingestão monolítica) e enunciar o multiplicador aproximado de 100x.

## O problema

Você entregou um recurso com LLM. Funciona. Você não tem visibilidade sobre falhas de prompt, loops de ferramentas, regressões de latência, picos de custo ou taxa de acerto do prompt cache. Você pesquisa "LLM observability" e encontra oito ferramentas que afirmam resolver o mesmo problema em três faixas de preço.

Elas não resolvem o mesmo problema. O LangSmith responde "por que esta execução do LangGraph falhou?". O Phoenix responde "meu pipeline de RAG está sofrendo drift?". O Helicone responde "qual app está queimando tokens?". O Langfuse responde "posso hospedar tudo isso eu mesmo?". Ferramentas diferentes, públicos diferentes.

A escolha envolve quatro eixos: stack (LangChain? SDK puro? multifornecedor?), tolerância de licença (só MIT? Elastic serve? comercial tudo bem?), orçamento (plano grátis? US$ 100/mês? US$ 1000/mês?) e self-host (obrigatório? desejável? nunca?).

## O conceito

### Duas categorias

**Plataformas de desenvolvimento** empacotam observabilidade com evals, gerenciamento de prompts, versionamento de datasets e replay de sessões. Você roda experimentos, vê qual prompt funcionou e faz regressão em dataset de um novo prompt contra os vencedores antigos. LangSmith, Langfuse, Comet Opik.

**Ferramentas de gateway/telemetria** instrumentam chamadas de inferência — prompt, resposta, tokens, latência, modelo, custo. Helicone, SigNoz, OpenLLMetry, Phoenix. Minimalistas. Podem ser combinadas com uma ferramenta de eval separada via OpenTelemetry.

### Langfuse — equilíbrio OSS

- Núcleo com licença Apache / MIT; self-host via Docker.
- Plano grátis na nuvem: 50 mil eventos/mês. Pago: US$ 29/mês para times.
- Evals, gerenciamento de prompts, traces, datasets. Cobertura razoável dos quatro recursos de plataforma de desenvolvimento.
- Ponto ideal: você quer recursos da classe LangSmith, mas precisa de self-host ou de licença OSS.

### Phoenix (Arize) — telemetria primeiro, nativo de OpenTelemetry

- Elastic License 2.0; self-host trivial.
- Excelente em RAG e visualização de drift. Gráficos de dispersão do espaço de embeddings como recurso de primeira classe.
- Não foi projetado como backend persistente de produção — principalmente observabilidade em tempo de desenvolvimento.
- Ponto ideal: desenvolvimento de pipeline de RAG, depuração de drift, combinado com um gateway separado em produção.

### Arize AX — a aposta em escala

- Comercial. Integração zero-copy com data lake via Iceberg/Parquet.
- Afirma ser ~100x mais barato que a observabilidade monolítica (classe Datadog) em escala. A conta: você guarda os traces em seu próprio Parquet no S3; o Arize lê diretamente.
- Ponto ideal: >10M traces/dia, data lake existente, querendo dashboards específicos de LLM sem o preço do Datadog.

### LangSmith — LangChain/LangGraph primeiro

- Comercial, US$ 39/usuário/mês. Self-host só no Enterprise.
- O melhor da categoria para stacks LangChain e LangGraph. Se você não usa nenhum dos dois, é menos atraente.
- Ponto ideal: time comprometido com LangChain, disposto a pagar.

### Helicone — mínimo viável baseado em proxy

- Setup de 15-30 minutos trocando seu `OPENAI_API_BASE` pelo proxy do Helicone.
- Licença MIT; 100 mil req/mês grátis, pago a partir de US$ 20/mês.
- Inclui failover, cache e limites de taxa — funciona também como gateway.
- Menos profundidade em traces de agentes / múltiplos passos.
- Ponto ideal: começo rápido, app de stack única, gateway + observabilidade em um só.

### Opik (Comet) — plataforma de dev OSS

- Apache 2.0, totalmente OSS.
- Conjunto de recursos semelhante ao do Langfuse, com herança da Comet.
- Ponto ideal: times de ML que já usam Comet e querem observabilidade de LLM no mesmo painel.

### SigNoz — APM completo com OpenTelemetry primeiro

- Apache 2.0. Cuida de APM geral mais LLM via OpenTelemetry.
- Ponto ideal: observabilidade unificada entre serviços e chamadas de LLM.

### A cola: OpenTelemetry + convenções semânticas GenAI

O OpenTelemetry publicou convenções semânticas GenAI no fim de 2025 (`gen_ai.system`, `gen_ai.request.model`, `gen_ai.usage.input_tokens`). Ferramentas que consomem OTel conseguem interoperar. O padrão de produção emergente:

1. Emita OTel com as convenções GenAI em toda chamada de LLM.
2. Roteie para um gateway (Helicone / Portkey) para o dia a dia.
3. Envie em duplicidade para a plataforma de eval (Phoenix / Langfuse) para regressões.
4. Arquive em um data lake (Iceberg) para análise de longo prazo via Arize AX ou DuckDB.

### A armadilha: instrumentar na camada errada

Instrumentar dentro do seu framework de agentes (por exemplo, adicionando traces do LangSmith) acopla você a esse framework. Instrumentar na camada HTTP/SDK da OpenAI (via OpenLLMetry ou seu gateway) é portável.

### Amostragem — você não consegue guardar tudo

Com >1M requisições/dia, reter traces completos custa mais que as chamadas ao LLM. Amostre por regras: 100% dos erros, 100% dos de alto custo, 5% dos sucessos. Mantenha agregados sempre; mantenha o bruto para a cauda longa.

### Números que você deve lembrar

- Langfuse grátis na nuvem: 50 mil eventos/mês.
- LangSmith: US$ 39/usuário/mês.
- Helicone grátis: 100 mil req/mês.
- Afirmação do Arize AX: ~100x mais barato que o monolítico em escala.
- Convenções GenAI do OpenTelemetry: lançadas em 2025, amplamente adotadas em 2026.

```figure
i4-otel-glue
```

## Use na prática

`code/main.py` simula um dia de 1M de traces com diferentes estratégias de retenção (100% de ingestão, amostragem, amostragem + erros). Reporta o custo de armazenamento e o que se perde em cada uma.

## Entregue

Esta lição produz `outputs/skill-observability-stack.md`. Dados a stack, a escala, o orçamento e a postura de licenciamento, escolhe a(s) ferramenta(s).

## Exercícios

1. Seu time usa LangChain e quer observabilidade OSS com self-host. Escolha Langfuse ou Opik e justifique.
2. Com 5M de traces/dia e uma cotação do Datadog de US$ 150 mil/mês, calcule o break-even do Arize AX.
3. Projete um conjunto de atributos OpenTelemetry GenAI que a diretriz da sua organização deveria tornar obrigatório em toda chamada de LLM.
4. Argumente se o Phoenix sozinho é suficiente para produção. Quando ele não basta?
5. O Helicone tem 20 ms de overhead de proxy. Com TTFT P99 de 300 ms, isso é aceitável? E se o SLA for de 100 ms?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| OpenLLMetry | "OTel para LLMs" | Instrumentação OpenTelemetry open-source para LLMs |
| Convenções GenAI | "atributos OTel" | Nomes de atributos OTel padronizados para chamadas de LLM |
| LangSmith | "observabilidade do LangChain" | Plataforma comercial integrada ao ecossistema LangChain |
| Langfuse | "LangSmith OSS" | OSS com licença MIT e conjunto de recursos semelhante |
| Phoenix | "ferramenta de dev da Arize" | Plataforma de dev/eval nativa de OpenTelemetry |
| Arize AX | "observabilidade em escala" | Observabilidade comercial zero-copy com Iceberg/Parquet |
| Helicone | "observabilidade por proxy" | Proxy HTTP que coleta telemetria de LLM + recursos de gateway |
| Opik | "LLM da Comet" | Plataforma de dev OSS Apache 2.0 da Comet |
| Replay de sessão | "reexecução de trace" | Reproduzir uma sessão completa de agente com chamadas de ferramentas |
| Eval | "teste offline" | Rodar um modelo/prompt candidato sobre um dataset rotulado |

## Leituras adicionais

- [SigNoz — Top LLM Observability Tools 2026](https://signoz.io/comparisons/llm-observability-tools/)
- [Langfuse — Arize AX Alternative analysis](https://langfuse.com/faq/all/best-phoenix-arize-alternatives)
- [PremAI — Setting Up Langfuse, LangSmith, Helicone, Phoenix](https://blog.premai.io/llm-observability-setting-up-langfuse-langsmith-helicone-phoenix/)
- [OpenTelemetry GenAI Semantic Conventions](https://opentelemetry.io/docs/specs/semconv/gen-ai/)
- [Arize Phoenix docs](https://docs.arize.com/phoenix)
- [Helicone docs](https://docs.helicone.ai/)
