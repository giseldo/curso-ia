# Compilação de inferência especializada em hardware — FP8 e NVFP4 no Blackwell

> A compilação de inferência especializada em hardware troca portabilidade por vazão, e o TensorRT-LLM — exclusivo da NVIDIA e ajustado para o Blackwell — é o exemplo mais claro de essa troca compensar. Em GB200 NVL72 com orquestração Dynamo, o SemiAnalysis InferenceX mediu US$ 0,012 por milhão de tokens em um modelo de 120B no 1º–2º trimestre de 2026, contra US$ 0,09/M em H100 + vLLM — uma diferença econômica de 7x. A stack combina dois formatos de ponto flutuante com duas técnicas de serving: o FP8 continua crítico para o KV cache e para os kernels de atenção porque tem a faixa dinâmica de que eles precisam; o NVFP4 (microscaling de 4 bits) cuida de pesos e ativações; a predição de múltiplos tokens (MTP) e o prefill/decode desagregado adicionam mais 2-3x por cima. O suporte day-0 a modelos carrega pesos FP4 diretamente, sem conversão pós-treinamento. A pegadinha para times de engenharia em 2026: o TRT-LLM é open-source, mas específico da NVIDIA — especializado em CUDA e Blackwell — então adotá-lo troca portabilidade por vazão. Faça as contas para o seu mix de modelos e hardware antes de se comprometer.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, calculadora de brinquedo de memória e custo FP8/NVFP4)
**Pré-requisitos:** Fase 17 · 04 (Internos de engines de serving), Fase 10 · 13 (Quantização)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Explicar por que o FP8 continua crítico para o KV cache e a atenção mesmo quando os pesos estão em NVFP4.
- Calcular a pegada de HBM de um modelo de fronteira em BF16, FP8 e NVFP4 e entender de onde vem a economia.
- Nomear os recursos específicos do Blackwell que o TRT-LLM explora (FP4 day-0, MTP, serving desagregado, primitivas all-to-all).
- Decidir quando o lock-in da NVIDIA no TRT-LLM vale a diferença de custo de 7x frente ao vLLM no Hopper.

## O problema

A fronteira da economia de inferência em 2026 é "quantos tokens por dólar". A resposta depende de quatro escolhas empilhadas: geração de hardware (Hopper H100/H200 vs Blackwell B200/GB200), precisão (BF16 → FP8 → NVFP4), engine de serving (vLLM vs SGLang vs TRT-LLM) e orquestração (simples vs desagregada vs Dynamo).

No Hopper com vLLM, um MoE de 120B roda a ~US$ 0,09 por milhão de tokens. No Blackwell com TRT-LLM + Dynamo, o mesmo modelo roda a ~US$ 0,012 — 7x mais barato. Parte dessa diferença é hardware (o Blackwell tem 11-15x a vazão de LLM por GPU do Hopper). Parte é a stack: pesos FP4, rascunho MTP, prefill/decode desagregado e all-to-all do NVLink 5 para a comunicação de especialistas do MoE.

Você não consegue replicar isso fora da stack da NVIDIA. Esse é o trade-off — portabilidade por economia. Entender qual escolha da stack responde por qual fatia da diferença é o objetivo desta lição.

## O conceito

### Por que o FP8 ainda é o piso para o KV cache

Um erro comum em 2026: supor que o NVFP4 se aplica a tudo. Não se aplica. O KV cache precisa de FP8 (ponto flutuante de 8 bits) porque armazena chaves e valores de atenção que cobrem uma ampla faixa dinâmica. Quantizar o KV para FP4 causa perda catastrófica de acurácia — a cauda da distribuição some e os scores de atenção colapsam. Os bits de expoente do FP8 dão ao KV cache a faixa de que ele precisa.

O NVFP4 (2025-2026) se aplica a pesos e ativações. Microscaling: cada bloco de pesos tem seu próprio fator de escala, de modo que blocos pequenos cobrem faixas dinâmicas diferentes sem a perda de uma escala por tensor. Para ativações, o FP4 se sustenta porque as ativações têm faixa pequena dentro de uma camada.

A configuração típica no Blackwell:

- Pesos: NVFP4 (microscaling de 4 bits).
- Ativações: NVFP4.
- KV cache: FP8.
- Acumulador de atenção: FP32 (estabilidade do softmax).

### As primitivas específicas do Blackwell que o TRT-LLM usa

- **Pesos FP4 day-0**: os provedores de modelos entregam pesos FP4 diretamente; o TRT-LLM carrega sem conversão pós-treinamento. Sem etapa de AWQ / GPTQ para FP4.
- **Predição de múltiplos tokens (MTP)**: mesma ideia do EAGLE (Fase 17 · 05), mas integrada ao build do TRT-LLM.
- **Serving desagregado**: prefill e decode em pools de GPUs separados, com o KV cache transferido por NVLink ou InfiniBand. Mesma ideia do Dynamo (Fase 17 · 20).
- **Primitivas de comunicação all-to-all**: o NVLink 5 reduziu em 3x a latência de comunicação de especialistas do MoE em relação ao Hopper. Os kernels de MoE do TRT-LLM são ajustados para isso.
- **Microscaling NVFP4 + MXFP8**: tratamento de fatores de escala acelerado por hardware nos Tensor Cores do Blackwell.

### Os números que você deve memorizar

- HGX B200 a US$ 0,02/M tokens no GPT-OSS-120B via TRT-LLM.
- GB200 NVL72 a US$ 0,012/M tokens via Dynamo (orquestrando o TRT-LLM).
- H100 + vLLM ≈ US$ 0,09/M tokens em carga comparável.
- Ganho de 2,8x de vazão em três meses de atualizações do TRT-LLM (2026).
- 11-15x de vazão de LLM por GPU, Blackwell vs Hopper.
- MLPerf Inference v6.0 (abril de 2026): o Blackwell domina todas as tarefas submetidas.

### O que o FP4 realmente custa em qualidade

O NVFP4 é agressivo. Em cargas pesadas de raciocínio (chain-of-thought, matemática, geração de código com contexto longo), os pesos FP4 degradam visivelmente. A calibração por bloco mitiga, mas não elimina. Times que entregam modelos de raciocínio costumam usar pesos FP8 + ativações FP4 como compromisso, ou ficam no H200 com FP8 em tudo.

A regra: sempre valide a qualidade da tarefa no seu conjunto de avaliação antes de se comprometer com pesos NVFP4.

### Por que isso é uma decisão de lock-in da NVIDIA

O TRT-LLM é C++ + CUDA + kernels de código fechado. Os modelos precisam ser compilados para um SKU de GPU específico. Sem AMD, sem Intel, sem ARM. Se sua estratégia de infraestrutura é multi-fornecedor, o TRT-LLM está fora de cogitação para a camada servida por ele — você ainda pode servir com vLLM em hardware misto. Se você é só NVIDIA, a diferença de 7x paga o lock-in.

### Receita prática para 2026

Para uma conta anual de inferência de US$ 100M+, rodar em Hopper + vLLM deixa 7-10x na mesa. Migre as cargas dominantes em custo para Blackwell + TRT-LLM + Dynamo. Mantenha a camada de experimentação em H100 + vLLM pela velocidade de iteração de modelos. Valide a qualidade de cada modelo convertido para NVFP4 antes de ir para produção.

### O bônus da desagregação

O serving desagregado do TRT-LLM (pools separados de prefill e decode) é tratado em profundidade na Fase 17 · 20. No Blackwell, os multiplicadores se acumulam: pesos FP4 × aceleração do MTP × posicionamento desagregado × roteamento ciente de cache. O número de 7x assume essa stack completa.

```figure
pipeline-parallel
```

## Use na prática

`code/main.py` calcula a pegada de HBM, a vazão de decode (regime limitado por memória) e o US$/M-tokens de um modelo em três stacks: H100 + BF16 + vLLM, H100 + FP8 + vLLM, B200 + NVFP4/FP8 + TRT-LLM. Execute para ver o efeito composto e a fatia da diferença que cada mudança contribui.

## Entregue

Esta lição produz `outputs/skill-trtllm-blackwell-advisor.md`. Dados uma carga de trabalho, o tamanho do modelo e o volume anual de tokens, ele decide se a stack Blackwell + TRT-LLM vale o lock-in da NVIDIA.

## Exercícios

1. Execute `code/main.py`. Em um MoE de 120B com 30% de parâmetros ativos, calcule a vazão de decode limitada pela largura de banda de memória em H100 BF16, H100 FP8 e B200 NVFP4/FP8. De onde vem o maior salto?
2. Um cliente gasta US$ 2M/ano em H100 + vLLM. Qual é o número de break-even de GPUs Blackwell que ele precisa comprar para amortizar a migração para o TRT-LLM em 12 meses, dada a diferença econômica de 7x?
3. Você vê a acurácia cair 3 pontos no MATH após a conversão dos pesos para NVFP4. Cite dois caminhos de recuperação: um priorizando qualidade (manter pesos FP8), outro priorizando custo (calibrar com dados do domínio).
4. Leia os resultados de inferência do MLPerf v6.0. Qual tarefa tem a menor diferença Blackwell-sobre-Hopper, e por quê?
5. Calcule a HBM necessária para um modelo de 405B com pesos NVFP4 + KV cache FP8 em contexto de 128k. Cabe em um único nó GB200 NVL72?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| FP8 | "float de oito bits" | Ponto flutuante de 8 bits; usado no KV cache e na atenção por causa da faixa dinâmica |
| NVFP4 | "micro de quatro bits" | Formato FP de 4 bits com microscaling da NVIDIA; pesos e ativações no Blackwell |
| MXFP8 | "MX oito" | Variante FP8 com microscaling; acelerada por hardware nos Tensor Cores do Blackwell |
| FP4 day-0 | "entregar pesos FP4" | Provedores de modelos lançam os pesos já em FP4; sem etapa de conversão pós-treinamento |
| MTP | "predição de múltiplos tokens" | Rascunho de speculative decoding integrado do TRT-LLM (Fase 17 · 05) |
| Serving desagregado | "separar prefill/decode" | Prefill e decode em pools de GPUs separados; KV transferido por NVLink/IB |
| All-to-all | "comunicação de especialistas do MoE" | Padrão de comunicação que roteia tokens para as GPUs dos especialistas; o NVLink 5 reduz 3x |
| InferenceX | "benchmark de inferência do SemiAnalysis" | O benchmark de custo por token aceito pela indústria em 2026 |

## Leituras adicionais

- [NVIDIA — Blackwell Ultra MLPerf Inference v6.0](https://developer.nvidia.com/blog/nvidia-blackwell-ultra-sets-new-inference-records-in-mlperf-debut/) — resultados do MLPerf de abril de 2026.
- [NVIDIA — MoE Inference on Blackwell](https://developer.nvidia.com/blog/delivering-massive-performance-leaps-for-mixture-of-experts-inference-on-nvidia-blackwell/) — all-to-all do NVLink 5 e kernels de MoE.
- [TensorRT-LLM Overview](https://nvidia.github.io/TensorRT-LLM/overview.html) — documentação oficial da engine.
- [NVIDIA — Introducing Dynamo](https://developer.nvidia.com/blog/introducing-nvidia-dynamo-a-low-latency-distributed-inference-framework-for-scaling-reasoning-ai-models/) — orquestração desagregada acima do TRT-LLM.
- [MLPerf Inference](https://mlcommons.org/benchmarks/inference-datacenter/) — a suíte de benchmarks que publica os números do Blackwell.
