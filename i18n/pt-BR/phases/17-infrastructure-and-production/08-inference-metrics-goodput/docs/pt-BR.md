# Métricas de inferência — TTFT, TPOT, ITL, goodput, P99

> Cinco métricas decidem se um deployment de inferência está funcionando. O TTFT é prefill mais fila mais rede. O TPOT (frequentemente reportado como ITL, embora as ferramentas discordem se o ITL conta o primeiro token) é o custo de decode, limitado por memória, por token. A latência ponta a ponta é o TTFT mais o TPOT vezes o comprimento da saída. A vazão é tokens por segundo agregados na frota. Mas a que importa para o produto é o goodput — a fração de requisições que cumpriu todos os SLOs simultaneamente. Vazão alta com goodput baixo significa que você está processando tokens que nunca chegam aos usuários a tempo. Números de referência para Llama-3.1-8B-Instruct no TRT-LLM em 2026: TTFT médio 162 ms, TPOT médio 7,33 ms, E2E médio 1.093 ms. Sempre reporte P50, P90, P99 — nunca só a média. E cuidado com a armadilha de medição: o GenAI-Perf exclui o TTFT do cálculo do ITL, o LLMPerf inclui; duas ferramentas discordam do TPOT para a mesma execução.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, calculadora de percentis e relatório de goodput de brinquedo)
**Pré-requisitos:** Fase 17 · 04 (Internos de engines de serving)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Definir com precisão TTFT, TPOT, ITL, E2E, vazão e goodput, e nomear o componente que cada um mede.
- Explicar por que a média é a estatística errada para serving de LLMs e como ler P50/P90/P99.
- Construir um SLO com múltiplas restrições (por exemplo, TTFT<500 ms E TPOT<15 ms E E2E<2 s) e calcular o goodput em relação a ele.
- Nomear duas ferramentas de benchmark que discordam do TPOT para a mesma execução e explicar por quê.

## O problema

"Nossa vazão é de 15.000 tokens por segundo." E daí? Se 40% das requisições estouraram 2 segundos ponta a ponta, os usuários abandonaram a sessão. A vazão sozinha não diz se o produto funciona.

A inferência tem vários eixos de latência e cada um falha de um jeito. O prefill é limitado por computação e cresce com o comprimento do prompt. O decode é limitado por memória e cresce com o tamanho do batch. O atraso de fila é um problema operacional. A rede é um problema de distância física. Você precisa de métricas distintas para cada um, precisa de percentis e precisa de um único composto que diga "o usuário recebeu o que esperava" — isso é o goodput.

## O conceito

### TTFT — tempo até o primeiro token

`TTFT = queue_time + network_request + prefill_time`

O prefill domina quando os prompts são longos. No Llama-3.3-70B FP8 em H100, um prompt de 32k leva ~800 ms só de prefill. O tempo de fila é o comportamento do scheduler sob carga. A requisição de rede é o tempo de transmissão, incluindo TLS. O TTFT é a latência que o usuário vê antes de qualquer coisa começar a chegar em streaming.

### TPOT / ITL — latência entre tokens

Vários nomes para uma única grandeza. `TPOT` (time per output token), `ITL` (inter-token latency), `decode latency per token` — tudo igual. É o tempo entre tokens consecutivos transmitidos após o primeiro.

`TPOT = (decode_forward_time + scheduler_overhead) / tokens_produced`

Na mesma stack Llama-3.3-70B em H100 com chunked prefill, o TPOT médio é ~7 ms. Sem chunked prefill, durante um prefill longo de uma sequência vizinha, o TPOT pode saltar para 50 ms. Observe o P99, não a média.

### Latência E2E

`E2E = TTFT + TPOT * output_tokens + network_response`

Para saídas longas (>500 tokens), o E2E é dominado pelo TPOT. Para saídas curtas com prompts longos, o E2E é dominado pelo TTFT. Reporte o E2E condicionado ao comprimento da saída.

### Vazão

`throughput = total_output_tokens / elapsed_time`

Métrica agregada. Diz a eficiência da frota. Não diz a saúde de cada requisição individual.

### Goodput — a métrica com a qual você realmente se importa

`goodput = fraction of requests meeting (TTFT <= a) AND (TPOT <= b) AND (E2E <= c)`

O SLO é uma multirrestrição. Uma requisição só é "boa" se todas as restrições foram cumpridas. O goodput é a proporção. Alguns artigos e dashboards reportam o goodput como taxa: requisições por segundo que cumprem todos os SLOs. Multiplique a proporção pela taxa de requisições para converter. Vazão alta com 60% de goodput é fracasso. Vazão menor com 99% de goodput é a meta.

Em 2026, o goodput é a métrica usada nas submissões do MLPerf Inference v6.0 e no acompanhamento interno de SLA em provedores de plataformas de IA.

### Por que a média é a estatística errada

As distribuições de latência de LLMs têm assimetria à direita. Um batch de decode com um vizinho em prefill longo pode entregar 500 tokens com TPOT ~7 ms e 20 tokens com TPOT ~60 ms. O TPOT médio é 9 ms. O TPOT P99 é 65 ms. Os usuários atingem o P99 com regularidade — é por isso que eles vão embora.

Sempre reporte a tripla (P50, P90, P99). Para a experiência do usuário, o P99 é o que você otimiza.

### Números de referência — Llama-3.1-8B-Instruct no TRT-LLM, 2026

- TTFT médio: 162 ms
- TPOT médio: 7,33 ms
- E2E médio: 1.093 ms
- TPOT P99: varia de 10 a 25 ms conforme a configuração de chunked prefill.

São os pontos de referência publicados pela NVIDIA. Mudam com o tamanho do modelo (70B mostraria 3-5x), o hardware (H100 vs B200 ~3x) e a carga.

### A armadilha de medição

Duas das ferramentas de benchmark mais usadas em 2026 discordam do TPOT para a mesma execução:

- **NVIDIA GenAI-Perf**: exclui o TTFT do cálculo do ITL. O ITL começa no token 2.
- **LLMPerf**: inclui o TTFT. O ITL começa no token 1.

Para uma requisição com TTFT de 500 ms e 100 tokens de saída em 700 ms totais de decode, o GenAI-Perf reporta `ITL = 700/99 = 7,07 ms`, e o LLMPerf reporta `ITL = 1200/100 = 12,00 ms`. A escolha da ferramenta muda o número.

Sempre declare qual ferramenta. Sempre publique a definição.

### Construindo um SLO

Um SLO razoável voltado ao consumidor para um modelo de chat de 70B em 2026:

- TTFT P99 <= 800 ms.
- TPOT P99 <= 25 ms.
- E2E P99 <= 3 s para saídas de <300 tokens.
- Meta de goodput >= 99%.

SLOs corporativos apertam o TTFT (200-400 ms) e afrouxam o E2E. O ponto é escrevê-los, medir os três e acompanhar o goodput como um único composto.

### Como medir

- Rode tráfego real ou sintético realista (LLMPerf com `--mean-input-tokens 800 --stddev-input-tokens 300 --mean-output-tokens 150`).
- Mire em 2x a concorrência de pico na execução do benchmark.
- Rode 30-50 iterações e tire os percentis da amostra combinada.
- Publique com nome da ferramenta, versão da ferramenta, modelo, hardware, concorrência e distribuição de prompts.

```figure
throughput-latency
```

## Use na prática

`code/main.py` é uma calculadora de goodput de brinquedo. Gere uma distribuição sintética de latência, aplique um SLO e calcule o goodput. Também mostra a diferença de TPOT entre GenAI-Perf e LLMPerf no mesmo trace.

A máquina [Inside an LLM Serving GPU](https://aiengineeringfromscratch.com/inside-an-llm-serving-gpu?users=1) mostra de onde vem o tempo por token de saída em uma NVIDIA L4. Um passo de decode lê 16,41 GB de pesos, o que leva no mínimo 54,7 ms a 300 GB/s, e o passo medido levou 60,16 ms.

## Entregue

Esta lição produz `outputs/skill-slo-goodput-gate.md`. Dados uma carga de trabalho e um SLO, ele produz uma receita de benchmark pronta para CI/CD que barra deploys por goodput em vez de vazão.

## Exercícios

1. Execute `code/main.py`. Gere uma distribuição com 1% de picos na cauda. Como o goodput muda ao apertar o TPOT P99 de 30 ms para 15 ms?
2. Um fornecedor cita "15.000 tok/s no Llama 3.3 70B H100". Cite três perguntas a fazer antes de confiar nisso.
3. Por que o chunked prefill protege o TPOT P99, mas não o TPOT médio?
4. Construa um SLO de consumidor para um assistente de voz (o primeiro token é ouvido, não lido). Qual métrica é mais visível ao usuário?
5. Leia o README do LLMPerf e a documentação do GenAI-Perf. Identifique três outras métricas em que as ferramentas discordam.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| TTFT | "tempo até o primeiro token" | Fila + rede + prefill; dominado pelo prefill em prompts longos |
| TPOT | "tempo por token de saída" | Custo de decode limitado por memória por token após o primeiro |
| ITL | "latência entre tokens" | O mesmo que TPOT na maioria das ferramentas (não em todas — veja o GenAI-Perf) |
| E2E | "ponta a ponta" | TTFT + TPOT * output_len; rede de resposta por cima |
| Vazão | "tok/s" | Eficiência da frota; inútil sem percentis de latência |
| Goodput | "taxa de SLO cumprido" | Fração de requisições que cumprem simultaneamente todas as restrições do SLO |
| P99 | "a cauda" | Latência de pior caso de 1 em 100; a métrica da experiência do usuário |
| Multirrestrição de SLO | "a conjunção" | E lógico dos três limites de latência; a requisição falha se qualquer um for violado |
| GenAI-Perf vs LLMPerf | "a armadilha das ferramentas" | As ferramentas discordam se o ITL inclui o TTFT |

## Leituras adicionais

- [NVIDIA NIM — LLM Benchmarking Metrics](https://docs.nvidia.com/nim/benchmarking/llm/latest/metrics.html) — definição canônica de TTFT, ITL, TPOT.
- [Anyscale — LLM Serving Benchmarking Metrics](https://docs.anyscale.com/llm/serving/benchmarking/metrics) — definições alternativas e receita de medição.
- [BentoML — LLM Inference Metrics](https://bentoml.com/llm/inference-optimization/llm-inference-metrics) — medição aplicada em deployments reais.
- [LLMPerf](https://github.com/ray-project/llmperf) — benchmark open-source baseado em Ray.
- [GenAI-Perf](https://github.com/triton-inference-server/perf_analyzer/blob/main/genai-perf/README.md) — ferramenta de benchmark da NVIDIA.
- [MLPerf Inference](https://mlcommons.org/benchmarks/inference-datacenter/) — o benchmark baseado em goodput aceito pela indústria.
