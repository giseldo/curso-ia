# Teste de Carga em APIs de LLM — Por que k6 e Locust Mentem

> Testadores de carga tradicionais não foram projetados para respostas em streaming, comprimentos de saída variáveis, métricas no nível de token ou saturação de GPU. Duas armadilhas pegam a maioria das equipes. A armadilha do GIL: a medição no nível de token do Locust executa a tokenização sob o GIL do Python, que compete com a geração de requisições sob alta concorrência; a fila de tokenização então infla a latência inter-token reportada — seu cliente é o gargalo, não o servidor. A armadilha da uniformidade de prompt: prompts idênticos em loop testam um único ponto na distribuição de tokens; o tráfego real tem comprimento variável e acertos de prefixo diversos. O LLMPerf corrige isso com `--mean-input-tokens` + `--stddev-input-tokens`. Mapeamento de ferramentas em 2026: especializadas em LLM (GenAI-Perf, LLMPerf, LLM-Locust, guidellm) para acurácia no nível de token; **k6 v2026.1.0** + **k6 Operator 1.0 GA (set 2025)** — ciente de streaming, distribuído nativo de Kubernetes via CRDs TestRun/PrivateLoadZone, melhor para portões de CI/CD; Vegeta para saturação a taxa constante em Go; Locust 2.43.3 apenas com extensão LLM-Locust para streaming. Padrões de carga: estado estacionário (*steady-state*), rampa (*ramp*), pico (*spike*, teste de autoescalonamento), imersão (*soak*, vazamentos de memória).

**Tipo:** Build
**Linguagens:** Python, TypeScript (stdlib, gerador didático de prompts realistas + coletor de latência)
**Pré-requisitos:** Phase 17 · 08 (Inference Metrics), Phase 17 · 03 (GPU Autoscaling)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Explicar os dois antipadrões (armadilha do GIL, armadilha da uniformidade de prompt) que fazem testadores genéricos mentirem para APIs de LLM.
- Escolher uma ferramenta para um propósito: LLMPerf (execução de benchmark), k6 + extensão de streaming (portão de CI), guidellm (sintético em larga escala), GenAI-Perf (referência NVIDIA).
- Projetar quatro padrões de carga (steady, ramp, spike, soak) e nomear o modo de falha que cada um captura.
- Construir uma distribuição realista de prompts usando média + desvio padrão de tokens de entrada em vez de comprimento fixo.

## O problema

Você testou seu endpoint de LLM com k6 a 500 usuários concorrentes. Segurou. Você colocou em produção. Em produção com 200 usuários reais o serviço caiu — o TTFT P99 explodiu, as GPUs travaram.

Duas coisas aconteceram. Primeiro, o k6 enviou 500 prompts idênticos — sua coalescência de requisições e cache de prefixo fizeram parecer que você estava lidando com 500 decodes concorrentes quando na verdade estava lidando com um. Segundo, o k6 não rastreia a latência inter-token em respostas em streaming do jeito que o olho humano percebe; ele vê uma conexão HTTP, não 500 tokens chegando em intervalos variáveis.

Teste de carga para LLMs é uma disciplina própria.

## O conceito

### A armadilha do GIL (Locust)

O Locust usa Python e executa a tokenização no lado do cliente sob o GIL. Sob alta concorrência, o tokenizador entra na fila atrás da geração de requisições. A latência inter-token reportada inclui a fila de tokenização no lado do cliente. Você acha que o servidor está lento; é o harness de teste.

Correção: a extensão LLM-Locust move a tokenização para processos separados, ou use um harness em linguagem compilada (k6, LLMPerf usando tokenizers.rs).

### A armadilha da uniformidade de prompt

Todos os testadores de carga conhecidos permitem configurar um prompt. Em um teste em loop de 10.000 iterações, exatamente o mesmo prompt é enviado toda vez. O servidor vê o mesmo prefixo toda vez — acertos de cache de prefixo chegam perto de 100%, o throughput parece ótimo.

Correção: amostre de uma distribuição de prompts. O LLMPerf usa `--mean-input-tokens 500 --stddev-input-tokens 150` — comprimentos diversos, conteúdo diverso.

### Quatro padrões de carga

1. **Steady-state (estado estacionário)** — RPS constante por 30-60 min. Captura: regressões de desempenho na linha de base.
2. **Ramp (rampa)** — aumenta linearmente o RPS de 0 até o alvo em 15 min. Captura: ponto de quebra de capacidade, anomalias de aquecimento.
3. **Spike (pico)** — súbito 3-10x RPS por 2 min e volta. Captura: latência de autoescalonamento, saturação de fila, impacto de cold-start.
4. **Soak (imersão)** — estado estacionário por 4-8 horas. Captura: vazamentos de memória, deriva do pool de conexões, transbordamento de observabilidade.

### Mapeamento de ferramentas em 2026

**LLMPerf** (Anyscale) — Python mas com tokenização apoiada em Rust. Prompts com média/desvio padrão. Ciente de streaming. Melhor padrão para execuções de desempenho.

**NVIDIA GenAI-Perf** — referência da NVIDIA. Usa cliente Triton; cobertura abrangente de métricas. Note que seu ITL exclui o TTFT; o do LLMPerf inclui. Duas ferramentas produzem TPOT diferente para o mesmo servidor.

**LLM-Locust** (TrueFoundry) — extensão do Locust que corrige a armadilha do GIL. DSL familiar do Locust + métricas de streaming.

**guidellm** — benchmarking sintético em larga escala.

**k6 v2026.1.0** + **k6 Operator 1.0 GA (set 2025)**:
- O próprio k6 (Go, compilado, sem GIL) adicionou métricas cientes de streaming.
- O k6 Operator usa CRDs TestRun / PrivateLoadZone para testes distribuídos nativos de Kubernetes.
- Melhor para portões de CI/CD e testes de SLA.

**Vegeta** — Go, mais simples que k6. Saturação HTTP a taxa constante. Não é ciente de LLM, mas bom para testes de gateway / limite de taxa.

**Locust 2.43.3 padrão** — tem a armadilha do GIL para LLM. Apenas com extensão LLM-Locust.

### Portão de SLA no CI

Execute k6 no PR com:

- 30-50 iterações cada no RPS de linha de base.
- Portão: P50/P95 TTFT, 5xx < 5%, TPOT abaixo do limiar.
- Quebre o build em caso de violação.

### Distribuição realista de prompts

Construa a partir de amostras reais de tráfego (se tiver) ou de distribuições publicadas (ex.: prompts do ShareGPT para chat, HumanEval para código). Passe a média + desvio padrão para o LLMPerf. Evite loop-com-um-prompt a todo custo.

### Números que você deve lembrar

- k6 Operator 1.0 GA: setembro de 2025.
- k6 v2026.1.0: métricas cientes de streaming.
- Execução típica do LLMPerf: 100-1000 requisições na concorrência X.
- Portão de CI típico: 30-50 iterações por PR.
- Quatro padrões: steady, ramp, spike, soak.

```figure
load-pattern-waves
```

## Use na prática

`code/main.py` simula um teste de carga com distribuição realista de prompts, mede o TPOT efetivo e demonstra a armadilha do prompt uniforme.

## Entregue

Esta lição produz `outputs/skill-load-test-plan.md`. Dados carga de trabalho e SLA, escolhe a ferramenta e projeta os quatro padrões de carga.

## Exercícios

1. Execute `code/main.py`. Compare a distribuição uniforme vs realista — onde está a lacuna?
2. Escreva o script k6 para um portão de CI: TTFT P95 < 800 ms a 100 concorrentes, duração de 5 minutos.
3. Seu teste de imersão (*soak*) mostra memória crescendo 50 MB/hora. Nomeie três causas e a instrumentação para escolher entre elas.
4. Teste de pico de 10 RPS para 100 RPS. Qual é o tempo de recuperação esperado se Karpenter + vLLM production-stack estiverem no lugar (Phase 17 · 03 + 18)?
5. GenAI-Perf reporta TPOT=6ms; LLMPerf reporta TPOT=11ms no mesmo servidor. Explique.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| LLMPerf | "o harness de LLM" | Ferramenta de benchmark da Anyscale, ciente de streaming |
| GenAI-Perf | "ferramenta da NVIDIA" | Harness de referência da NVIDIA |
| LLM-Locust | "Locust para LLMs" | Extensão do Locust corrigindo armadilha do GIL |
| guidellm | "benchmark sintético" | Ferramenta sintética em larga escala |
| k6 Operator | "k6 no K8s" | k6 distribuído baseado em CRD |
| GIL trap | "overhead de cliente Python" | Fila de tokenização infla latência reportada |
| Prompt-uniformity trap | "mentira de prompt único" | Loop com mesmo prompt acerta cache, infla throughput |
| Steady-state | "carga constante" | RPS plano por N minutos |
| Ramp | "subida linear" | 0 até o alvo ao longo da duração |
| Spike | "teste de rajada" | Multiplicador súbito e depois reversão |
| Soak | "teste longo" | Horas para detecção de vazamentos |

## Leitura complementar

- [TianPan — Load Testing LLM Applications](https://tianpan.co/blog/2026-03-19-load-testing-llm-applications)
- [PremAI — Load Testing LLMs 2026](https://blog.premai.io/load-testing-llms-tools-metrics-realistic-traffic-simulation-2026/)
- [NVIDIA NIM — Introduction to LLM Inference Benchmarking](https://docs.nvidia.com/nim/large-language-models/1.0.0/benchmarking.html)
- [TrueFoundry — LLM-Locust](https://www.truefoundry.com/blog/llm-locust-a-tool-for-benchmarking-llm-performance)
- [LLMPerf](https://github.com/ray-project/llmperf)
- [k6 Operator](https://github.com/grafana/k6-operator)
