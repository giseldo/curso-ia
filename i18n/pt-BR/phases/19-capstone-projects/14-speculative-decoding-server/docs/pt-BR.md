# Capstone 14 — Servidor de Inferência com Decodificação Especulativa

> A decodificação especulativa — em que um rascunho barato propõe tokens e o modelo-alvo os verifica em uma única passagem — agora é uma otimização pronta para produção, não um truque de pesquisa. O EAGLE-3 no vLLM 0.7 entrega de 2,5x a 3x de vazão em tráfego real. O P-EAGLE (AWS 2026) levou a especulação paralela ainda mais longe. O SpecForge do SGLang treinou cabeças de rascunho em escala. O hub Speculators da Red Hat publicou rascunhos alinhados para modelos abertos comuns. O TensorRT-LLM tornou a decodificação especulativa cidadã de primeira classe na NVIDIA. A stack de serving em produção de 2026 é vLLM ou SGLang com rascunhos da família EAGLE, quantização FP8 ou INT4 e HPA baseado em tempo de espera na fila. Este capstone consiste em servir dois modelos abertos com vazão 2,5x+ acima da linha de base e entregar um relatório completo de latência de cauda.

**Tipo:** Capstone
**Linguagens:** Python (serving), TypeScript, C++ / CUDA (inspeção de kernels), YAML (configurações)
**Pré-requisitos:** Fase 3 (deep learning), Fase 7 (transformers), Fase 10 (LLMs do zero), Fase 17 (infraestrutura)
**Fases exercitadas:** P3 · P7 · P10 · P17
**Tempo:** 30 horas

## O problema

A decodificação especulativa virou commodity em 2026. Cabeças de rascunho EAGLE-3 treinam sobre os estados ocultos do modelo-alvo e preveem N tokens à frente; o modelo-alvo verifica tudo em uma única passagem. Taxas de aceitação de 60% a 80% se traduzem em 2x a 3x de vazão ponta a ponta. O vLLM 0.7 integra isso nativamente. SGLang + SpecForge fornece o pipeline de treinamento. O Speculators da Red Hat publica rascunhos alinhados para Llama 3.3 70B, Qwen3-Coder-30B MoE e GPT-OSS-120B.

O ofício está nas operações de serving, não no modelo. A taxa de aceitação varia conforme a distribuição de tráfego (ShareGPT vs código vs dados de domínio). A latência de cauda sob rejeição é pior do que sem especulação — você precisa reportar o p99 em múltiplos tamanhos de lote (batch sizes), não apenas tokens/s em regime permanente. O custo por 1 milhão de tokens em comparação com a API da Anthropic / OpenAI é a alavanca de credibilidade.

## O conceito

A decodificação especulativa tem duas camadas. Um modelo **draft** (cabeça EAGLE-3, ngram ou um modelo menor alinhado ao alvo) propõe k tokens candidatos por passo. O modelo **target** verifica todos os k em uma única passagem; qualquer prefixo aceito substitui o caminho guloso (greedy). A taxa de aceitação depende do alinhamento entre draft e target e da distribuição de entrada.

O EAGLE-3 supera rascunhos ngram na maioria dos tráfegos. O P-EAGLE executa especulação paralela para árvores de rascunho mais profundas. O trade-off: a latência p99 na rejeição é maior porque a passagem de verificação é maior. A configuração de serving precisa reportar latência agrupada por tamanho de lote para evidenciar isso.

A implantação é em Kubernetes. O vLLM 0.7 executa uma réplica por GPU ou shard com tensor-parallel. O HPA faz autoescalonamento por tempo de espera na fila em vez de CPU. Quantizações FP8 (Marlin) e INT4 (AWQ) mantêm a memória de GPU dentro do envelope de uma H100 / H200. O relatório ponta a ponta traz vazão, taxa de aceitação, p50/p99 em lote 1/8/32 e $/1M tokens.

## Arquitetura

```text
request ingress
    |
    v
vLLM server (0.7) or SGLang (0.4)
    |
    +-- draft: EAGLE-3 heads | P-EAGLE parallel | ngram fallback
    +-- target: Llama 3.3 70B | Qwen3-Coder-30B | GPT-OSS-120B
    |     quantized FP8-Marlin or INT4-AWQ
    |
    v
verify pass: batch k draft tokens through target
    |
    v (accept prefix; resample for rejected suffix)
    v
token stream back to client
    |
    v
Prometheus metrics: throughput, acceptance rate, queue wait, latency p50/p99
    |
    v
HPA on queue-wait metric
```

## Stack

- Serving: vLLM 0.7 ou SGLang 0.4
- Métodos especulativos: cabeças de rascunho EAGLE-3, especulação paralela P-EAGLE, fallback ngram
- Treinamento de rascunho: SpecForge (SGLang) ou Red Hat Speculators
- Modelos-alvo: Llama 3.3 70B, Qwen3-Coder-30B MoE, GPT-OSS-120B
- Quantização: FP8 (Marlin), INT4 AWQ
- Implantação: Kubernetes + plugin de dispositivo NVIDIA; HPA na métrica de queue-wait
- Avaliação: ShareGPT, MT-Bench-v2, GSM8K, HumanEval para medir aceitação por domínio
- Referência: decodificação especulativa do TensorRT-LLM como linha de base do fornecedor

```figure
cf-spec-decode
```

## Construa na prática

1. **Preparação do modelo-alvo.** Escolha o Llama 3.3 70B. Quantize para FP8 via Marlin. Implante no vLLM 0.7 em 1xH100 (ou 2x tensor-parallel).

2. **Fonte do rascunho.** Baixe uma cabeça de rascunho EAGLE-3 alinhada do Red Hat Speculators (ou treine uma via SpecForge). Carregue na configuração de decodificação especulativa do vLLM.

3. **Números de linha de base.** Antes da especulação: tokens/s em lote 1/8/32, latência p50/p99 e utilização de GPU. Publique.

4. **Ative o EAGLE-3.** Altere a configuração; execute novamente o mesmo benchmark. Reporte o ganho de velocidade, a taxa de aceitação e o delta de latência de cauda p99.

5. **P-EAGLE.** Ative a especulação paralela; compare uma árvore de rascunho mais profunda com o EAGLE-3 serial. Reporte o ponto de inflexão em que o P-EAGLE ajuda versus atrapalha.

6. **Tráfego por domínio.** Execute ShareGPT vs HumanEval vs tráfego específico de domínio no mesmo servidor. Meça a taxa de aceitação por distribuição. Identifique quando os rascunhos sofrem drift.

7. **Segundo modelo-alvo.** Execute o mesmo pipeline no Qwen3-Coder-30B MoE. O rascunho é mais delicado (ruído de roteamento MoE). Reporte os resultados.

8. **HPA no K8s.** Implante no K8s com HPA monitorando `queue_wait_ms`. Demonstre o scale-out quando a carga triplicar.

9. **Comparação de custos.** Calcule $/1M tokens versus Anthropic Claude Sonnet 4.7 e OpenAI GPT-5.4 na mesma avaliação. Publique.

## Use na prática

```text
$ curl https://infer.example.com/v1/chat/completions -d '{"messages":[...]}'
[serve]     vLLM 0.7, Llama 3.3 70B FP8, EAGLE-3 active
[decode]    bs=8, accepted_tokens_per_step=3.2, acceptance_rate=0.76
[latency]   first-token 42ms, full-response 980ms (620 tokens)
[cost]      $0.34 per 1M output tokens at sustained throughput
```

## Entregue

`outputs/skill-inference-server.md` descreve o entregável. Uma stack de serving medida com decodificação especulativa, um relatório completo de benchmark e uma implantação em K8s.

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | Ganho de velocidade medido vs linha de base | Vazão 2,5x+ com qualidade equivalente em dois modelos |
| 20 | Taxa de aceitação em tráfego realista | Relatório de taxa de aceitação por distribuição |
| 20 | Disciplina de latência de cauda p99 | p99 em lote 1/8/32 com e sem especulação |
| 20 | Operações | Deploy em K8s, HPA em queue-wait, rollout suave |
| 15 | Documentação e metodologia | Explicação clara do que mudou e por quê |
| **100** | | |

## Exercícios

1. Meça a degradação da taxa de aceitação quando o rascunho está uma versão atrás do alvo (por exemplo, drift de Llama 3.3 -> 3.4). Crie um alerta de monitoramento.

2. Implemente fallback para ngram: se a aceitação do EAGLE-3 cair abaixo de um limiar, alterne para rascunhos ngram. Reporte o ganho de confiabilidade.

3. Execute um experimento controlado de MoE: o mesmo Qwen3-Coder-30B com ruído de roteamento injetado versus sem ruído. Meça a sensibilidade da aceitação do rascunho.

4. Estenda para H200 (141 GB). Reporte a folga ganha no tamanho do modelo por réplica e se é possível servir um Llama 3.3 70B sem quantização.

5. Faça o benchmark da decodificação especulativa do TensorRT-LLM no mesmo hardware H100. Reporte onde ele vence em relação ao vLLM.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Modelo draft | "Speculator" | Modelo pequeno que propõe N tokens para o alvo verificar |
| EAGLE-3 | "Arquitetura de rascunho 2026" | Cabeça de rascunho treinada nos estados ocultos do alvo; ~75% de aceitação |
| P-EAGLE | "Especulação paralela" | Árvore de ramos de rascunho verificados em uma passagem do alvo |
| Taxa de aceitação | "Hit rate" | Fração de tokens rascunhados aceitos sem reamostragem |
| Quantização | "FP8 / INT4" | Pesos de menor precisão para caber mais do modelo na memória da GPU |
| Espera na fila | "Métrica de HPA" | Tempo que uma requisição aguarda na fila pendente antes de iniciar a inferência |
| Hub Speculators | "Rascunhos alinhados" | Hub da Red Hat Neural Magic com rascunhos EAGLE para modelos abertos comuns |

## Leitura complementar

- [Documentação de EAGLE e P-EAGLE do vLLM](https://docs.vllm.ai) — a stack de serving de referência
- [P-EAGLE (AWS 2026)](https://aws.amazon.com/blogs/machine-learning/p-eagle-faster-llm-inference-with-parallel-speculative-decoding-in-vllm/) — artigo e integração de decodificação especulativa paralela
- [SGLang SpecForge](https://github.com/sgl-project/SpecForge) — pipeline de treinamento de cabeças de rascunho
- [Red Hat Speculators](https://github.com/neuralmagic/speculators) — hub de rascunhos alinhados
- [Decodificação especulativa do TensorRT-LLM](https://nvidia.github.io/TensorRT-LLM/) — alternativa de fornecedor
- [Arquitetura de serving da Fireworks.ai](https://fireworks.ai/blog) — referência comercial
- [Artigo do EAGLE-3 (arXiv:2503.01840)](https://arxiv.org/abs/2503.01840) — o artigo do método
- [Repositório do vLLM](https://github.com/vllm-project/vllm) — código e benchmarks
