# Capstone 07 — Pipeline de fine-tuning de ponta a ponta (dados, SFT, DPO e serving)

> Um modelo de classe 8B treinado com seus próprios dados, alinhado com DPO nas suas próprias preferências, quantizado, com decodificação especulativa e servido a um $/1M tokens mensurável. A stack aberta de 2026 é Axolotl v0.8, TRL 0.15, Unsloth para iteração, GPTQ/AWQ/GGUF para quantização e vLLM 0.7 com EAGLE-3 para serving. O capstone é rodar o pipeline inteiro de forma reprodutível (YAML na entrada, endpoint servido na saída) e publicar um model card sob o Model Openness Framework de 2026.

**Tipo:** Capstone
**Linguagens:** Python (pipeline), TypeScript, YAML (configs), Bash (scripts)
**Pré-requisitos:** Fase 2 (ML), Fase 3 (DL), Fase 7 (transformers), Fase 10 (LLMs do zero), Fase 11 (engenharia de LLMs), Fase 17 (infraestrutura), Fase 18 (segurança)
**Fases exercitadas:** P2 · P3 · P7 · P10 · P11 · P17 · P18
**Tempo:** 35 horas

## O problema

Toda equipe de IA séria em 2026 mantém um pipeline de fine-tuning à mão. Não porque entreguem um modelo base de fronteira, mas porque a adaptação downstream — SFT de domínio, DPO contra preferências rotuladas, drafts destilados para decodificação especulativa, serving com EAGLE-3 — é onde estão os ganhos mensuráveis. O Axolotl v0.8 cuida das configs de SFT multi-GPU. O TRL 0.15 cuida de DPO e GRPO. O Unsloth dá iteração rápida em uma única GPU. O vLLM 0.7 com EAGLE-3 aumenta a vazão de decodificação em 2-3x sem perda de qualidade. As ferramentas funcionam; o ofício está nos YAMLs, na higiene dos dados e na disciplina de avaliação.

Você vai levar um modelo base de 8B a 14B (Llama 3.1 8B, Qwen3 14B ou Gemma 3 12B) por SFT e depois DPO em dados específicos da tarefa, quantizá-lo para serving e medir os ganhos com lm-evaluation-harness, RewardBench-2, MT-Bench-v2 e MMLU-Pro. Você vai produzir um model card sob o Model Openness Framework de 2026. O ponto é a reprodutibilidade: um comando reexecuta o pipeline inteiro de ponta a ponta.

## O conceito

O pipeline tem cinco estágios. **Dados**: deduplicação (MinHash / Datatrove), filtro de qualidade (classificador no estilo Nemotron-CC), remoção de PII, verificação de higiene dos splits contra contaminação por benchmarks públicos. **SFT**: YAML do Axolotl, ZeRO-3 em 8xH100, schedule cosseno, sequências empacotadas, 2-3 épocas. **DPO ou GRPO**: config do TRL, 1 época, pares de preferência rotulados por humanos ou julgados por modelo, ajuste de beta. **Quantização**: GPTQ + AWQ + GGUF para flexibilidade de deploy. **Serving**: vLLM 0.7 com heads especulativas EAGLE-3 (ou SGLang com SpecForge), deployment em K8s, HPA em queue-wait.

As ablações são o entregável: apenas SFT vs. SFT+DPO vs. SFT+GRPO em três benchmarks específicos da tarefa. Métricas de serving: tokens/s com batch 1 / 8 / 32, taxa de aceitação do EAGLE-3, $/1M tokens. Avaliação de segurança: taxa de aprovação do Llama Guard 4. Model card: avaliações de viés, seeds de reprodutibilidade, licenciamento dos dados.

## Arquitetura

```
raw data (HF datasets + internal)
    |
    v
Datatrove dedup + Nemotron-CC quality filter + PII scrub
    |
    v
split hygiene (MMLU-Pro contamination check)
    |
    v
Axolotl SFT config (YAML)  ---> 8xH100, ZeRO-3
    |
    v
TRL DPO / GRPO config       ---> 4xH100, 1 epoch
    |
    v
GPTQ + AWQ + GGUF quantize
    |
    v
vLLM 0.7 + EAGLE-3 speculative decoding
    |
    v
K8s deployment, HPA on queue-wait
    |
    v
lm-eval-harness + RewardBench-2 + MT-Bench-v2 + MMLU-Pro
    |
    v
model card (2026 MOF) + safety eval (Llama Guard 4)
```

## Stack

- Dados: Datatrove para deduplicação, classificador Nemotron-CC para qualidade, Presidio para PII
- Base: Llama 3.1 8B, Qwen3 14B ou Gemma 3 12B
- SFT: Axolotl v0.8 com ZeRO-3, Flash Attention 3, sequências empacotadas
- Ajuste de preferências: TRL 0.15 para DPO ou GRPO; Unsloth para iteração em uma única GPU
- Quantização: GPTQ (Marlin), AWQ, GGUF via llama.cpp
- Serving: vLLM 0.7 com decodificação especulativa EAGLE-3 (ou SGLang 0.4 + SpecForge)
- Avaliação: lm-evaluation-harness, RewardBench-2, MT-Bench-v2, MMLU-Pro
- Avaliação de segurança: Llama Guard 4, ShieldGemma-2
- Infraestrutura: Kubernetes + NVIDIA device plugin, HPA na métrica queue-wait
- Observabilidade: W&B para treinamento, Langfuse para inferência

```figure
ce-finetune-stages
```

## Construa na prática

1. **Pipeline de dados.** Rode a deduplicação do Datatrove no corpus bruto. Aplique um classificador de qualidade no estilo Nemotron-CC. O Presidio remove PII. Escreva os splits de treino/validação com seed explícita.

2. **Verificação de contaminação.** Para cada split de validação, calcule MinHash contra os conjuntos de teste do MMLU-Pro, MT-Bench-v2 e RewardBench-2. Rejeite qualquer sobreposição.

3. **SFT com Axolotl.** YAML com ZeRO-3, FA3, empacotamento de sequências. 2-3 épocas em 8xH100. Registre no W&B.

4. **DPO / GRPO com TRL.** Pegue o checkpoint do SFT, rode uma época de DPO em pares de preferência (ou GRPO com recompensa verificável em matemática/código). Faça um sweep de beta.

5. **Quantização.** Produza três quants: GPTQ-INT4-Marlin, AWQ-INT4, GGUF-Q4_K_M para llama.cpp. Registre tamanho e vazão nominal.

6. **Serving com decodificação especulativa.** Config do vLLM 0.7 com heads de draft EAGLE-3 treinadas via Red Hat Speculators. Meça taxa de aceitação e latência de cauda com batch 1 / 8 / 32. Reporte $/1M tokens vs. Anthropic / OpenAI na mesma avaliação.

7. **Matriz de avaliação.** Rode lm-eval-harness, RewardBench-2, MT-Bench-v2, MMLU-Pro no base, só SFT, SFT+DPO e SFT+GRPO. Produza uma tabela.

8. **Avaliação de segurança.** Taxa de aprovação do Llama Guard 4 no conjunto de desenvolvimento. Filtro de saída ShieldGemma-2.

9. **Model card.** Template MOF 2026: dados, treinamento, avaliação, segurança, licença, seção de reprodutibilidade com YAMLs e SHAs de commit.

## Use na prática

```
$ ./pipeline.sh config/llama3.3-8b-domainX.yaml
[data]    300k deduped, 12k filtered, 280k accepted (seed=7)
[SFT]     3 epochs, 8xH100, 6h12m, val loss 1.42 -> 1.03
[DPO]     1 epoch, beta=0.08, 4xH100, 1h40m
[quant]   GPTQ-INT4 4.6 GB, AWQ-INT4 4.8 GB, GGUF-Q4_K_M 5.1 GB
[serve]   vLLM 0.7, EAGLE-3 acceptance 0.74, p99 126ms @ bs=8
[eval]    MMLU-Pro +3.2, MT-Bench-v2 +0.41, RewardBench-2 +0.08
[card]    model-card.md generated under 2026 MOF
```

## Entregue

`outputs/skill-finetuning-pipeline.md` descreve o entregável. Um único comando leva os dados por SFT, DPO, quantização, serving e avaliação, e emite um model card + o endpoint servido.

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | Delta de avaliação vs. base | Ganho medido nas tarefas-alvo (MMLU-Pro, MT-Bench-v2, específicas da tarefa) |
| 20 | Reprodutibilidade do pipeline | Um comando reexecuta de ponta a ponta com seeds idênticas |
| 20 | Higiene dos dados | Taxa de deduplicação, cobertura de remoção de PII, verificação de contaminação verde |
| 20 | Eficiência de serving | tokens/s com bs=1/8/32, taxa de aceitação EAGLE-3, $/1M tokens |
| 15 | Model card + avaliação de segurança | Completude MOF 2026 + taxa de aprovação do Llama Guard 4 |
| **100** | | |

## Exercícios

1. Rode SFT-only vs. SFT+DPO vs. SFT+GRPO no mesmo benchmark específico da tarefa. Relate qual método de preferência vence e por quanto.

2. Troque o Llama 3.1 8B pelo Qwen3 14B. Meça o $/1M tokens com qualidade equivalente.

3. Meça a taxa de aceitação do EAGLE-3 em dados do domínio vs. ShareGPT genérico. Relate o delta e o que isso significa para orçamentos de latência.

4. Injete 1% de contaminação (vaze respostas do MMLU-Pro nos dados de treino) e reexecute a avaliação. Observe a acurácia no MMLU-Pro subir de forma irreal. Construa um gate de CI de verificação de contaminação que detecte isso.

5. Adicione SFT com LoRA como alternativa ao fine-tuning completo. Meça a diferença de qualidade com 10x menos memória.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Axolotl | "Treinador de SFT" | Treinador unificado, orientado a YAML, para SFT, DPO e destilação |
| TRL | "Ajustador de preferências" | Biblioteca da Hugging Face para DPO, GRPO e PPO em LLMs |
| GRPO | "Group-relative policy optimization" | Receita de RL do DeepSeek R1 com recompensas verificáveis |
| EAGLE-3 | "Draft de decodificação especulativa" | Heads de draft que preveem N tokens à frente; o vLLM verifica com o modelo alvo |
| MOF | "Model Openness Framework" | Padrão de 2026 para avaliar lançamentos de modelos em dados, código e licença |
| Verificação de contaminação | "Higiene de split" | Detecção, baseada em MinHash, de vazamento do conjunto de teste para o treinamento |
| Taxa de aceitação | "Métrica EAGLE / MTP" | Fração dos tokens rascunhados que o modelo alvo aceita |

## Leitura complementar

- [Axolotl documentation](https://axolotl-ai-cloud.github.io/axolotl/) — o treinador de referência para SFT / DPO
- [TRL documentation](https://huggingface.co/docs/trl) — implementações de referência de DPO e GRPO
- [Unsloth](https://github.com/unslothai/unsloth) — referência de iteração em uma única GPU
- [DeepSeek R1 paper (arXiv:2501.12948)](https://arxiv.org/abs/2501.12948) — metodologia do GRPO
- [vLLM + EAGLE-3 documentation](https://docs.vllm.ai) — stack de serving de referência
- [SGLang SpecForge](https://github.com/sgl-project/SpecForge) — treinador alternativo de decodificação especulativa
- [Model Openness Framework (arXiv:2403.13784)](https://arxiv.org/abs/2403.13784): o padrão de avaliação de lançamentos abertos
- [lm-evaluation-harness](https://github.com/EleutherAI/lm-evaluation-harness) — executor de avaliação canônico
