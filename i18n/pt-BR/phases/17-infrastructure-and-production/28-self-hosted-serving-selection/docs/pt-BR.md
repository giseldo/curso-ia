# Seleção de serving self-hosted — Escolhendo o motor para hardware e escala

> A seleção do motor é uma função de hardware, escala e ecossistema — não a leitura de um ranking. Quatro motores dominam a inferência self-hosted em 2026: llama.cpp, Ollama, vLLM, SGLang, com o TGI ficando para trás em modo de manutenção. **llama.cpp** é o mais rápido em CPU — maior suporte a modelos, controle total sobre quantização e threading. **Ollama** é a instalação de um comando para laptop de dev; faça benchmark dele contra llama.cpp e vLLM no seu próprio hardware antes de colocá-lo sob carga semelhante à produção. **TGI entrou em modo de manutenção em 11 de dezembro de 2025** — apenas correções de bugs, throughput bruto ~10% menor que o vLLM, mas historicamente com ótima observabilidade e integração ao ecossistema HF. Esse status de manutenção o torna uma aposta arriscada no longo prazo — SGLang ou vLLM são padrões mais seguros para novos projetos. **vLLM** é o padrão de produção de propósito geral — lança com frequência: a v0.15.1 (fevereiro de 2026) foi um patch release com correções para RTX Blackwell (SM120), e a v0.34.0 veio em seguida em novembro de 2026. **SGLang** é o especialista em multi-turn agêntico / prefixo pesado — mais de 400.000 GPUs em produção (xAI, LinkedIn, Cursor, Oracle, GCP, Azure, AWS). Restrições de hardware: CPU-first → llama.cpp. AMD / não-NVIDIA → vLLM é o caminho com melhor suporte (TRT-LLM é travado em NVIDIA). Padrão de pipeline de 2026: dev = Ollama, staging = llama.cpp, prod = vLLM ou SGLang. Os motores aceitam formatos de pesos diferentes — GGUF para a família llama.cpp, safetensors da HF para os motores de GPU — então uma conversão de formato pode ficar entre os estágios.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript (stdlib, navegador de árvore de decisão de motor)
**Pré-requisitos:** Todas as lições da Fase 17 que cobrem motores (04, 06, 07, 09, 18)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Escolher um motor dados hardware (CPU / AMD / NVIDIA Hopper / Blackwell), escala (1 usuário / 100 / 10.000) e carga de trabalho (chat geral / agente / contexto longo).
- Nomear o status de modo de manutenção do TGI em 2026 (11 de dezembro de 2025) e por que isso direciona novos projetos para vLLM ou SGLang.
- Descrever o pipeline dev/staging/prod, incluindo onde entra uma conversão de formato GGUF para safetensors entre os estágios.
- Explicar por que "CPU-first" aponta para llama.cpp e "AMD" exclui o TRT-LLM.

## O problema

Sua equipe inicia um novo projeto de LLM self-hosted. Um engenheiro diz Ollama, outro diz vLLM, um terceiro diz "o TGI já não funciona direto da caixa?" Todos os três estão certos para contextos diferentes. Nenhum está certo para todos.

Em 2026 a árvore de escolha importa: hardware primeiro, escala segundo, carga de trabalho terceiro. E um evento específico de 2025 — o TGI entrando em modo de manutenção em 11 de dezembro — muda o padrão para novos projetos.

## O conceito

### Os cinco motores

| Motor | Melhor para | Notas |
|-------|-------------|-------|
| **llama.cpp** | CPU / edge / dependências mínimas / maior suporte a modelos | Mais rápido em CPU, controle total |
| **Ollama** | Laptops de dev, usuário único, instalação em um comando | Feito para uma máquina; faça benchmark antes de carga tipo prod |
| **TGI** | Ecossistema HF, indústrias reguladas | **Modo de manutenção em 11 dez 2025** |
| **vLLM** | Produção de propósito geral, 100+ usuários | Padrão amplo de produção; v0.34.0 nov 2026 |
| **SGLang** | Multi-turn agêntico, cargas com prefixo pesado | 400.000+ GPUs em produção |

### Decisão por hardware primeiro

**CPU-first** → llama.cpp. Ollama também funciona, mas é mais lento. Nenhum outro motor é competitivo em CPU.

**GPU AMD** → vLLM é o caminho com melhor suporte (suporte a AMD ROCm). SGLang também funciona. TRT-LLM é travado em NVIDIA, então está fora.

**NVIDIA Hopper (H100 / H200)** → vLLM ou SGLang ou TRT-LLM. Todos os três são de primeira linha.

**NVIDIA Blackwell (B200 / GB200)** → TRT-LLM é o líder de throughput (Fase 17 · 07). vLLM e SGLang seguem de perto.

**Apple Silicon (série M)** → llama.cpp (Metal). Ollama encapsula isso. O quickstart do vLLM também lista um caminho para macOS via vLLM-Metal.

### Decisão por escala em segundo

**1 usuário / dev local** → Ollama. Um comando, primeiro token em segundos.

**10–100 usuários / equipe pequena** → vLLM em GPU única.

**100–10k usuários / produção** → vLLM production-stack (Fase 17 · 18) ou SGLang.

**10k+ usuários / corporativo** → vLLM production-stack + desagregado (Fase 17 · 17) + LMCache (Fase 17 · 18).

### Decisão por carga de trabalho em terceiro

**Chat geral / Q&A** → vLLM vence como padrão amplo.

**Multi-turn agêntico (ferramentas, planejamento, memória)** → RadixAttention do SGLang (Fase 17 · 06) domina.

**RAG com reuso intenso de prefixo** → SGLang.

**Geração de código** → vLLM vai bem; SGLang ligeiramente melhor em cache.

**Contexto longo (128K+)** → vLLM + chunked prefill; SGLang + KV em camadas.

### A armadilha da manutenção do TGI

O TGI da Hugging Face entrou em modo de manutenção em 11 de dezembro de 2025 — apenas correções de bugs daqui para frente. Historicamente: observabilidade de primeira linha, melhor integração ao ecossistema HF (model cards, ferramentas de segurança), ligeiramente atrás do vLLM em throughput bruto.

Para novos projetos em 2026: evite o TGI por padrão. Implantações existentes de TGI podem continuar, mas devem migrar eventualmente. SGLang e vLLM são os padrões mais seguros.

### O padrão de pipeline

Dev (Ollama) → staging (llama.cpp) → prod (vLLM). Os motores aceitam formatos de pesos diferentes — GGUF para a família llama.cpp, safetensors da HF para os motores de GPU — então uma conversão de formato pode ficar entre os estágios. Engenheiros iteram rápido em laptops; staging espelha a quantização de produção; prod é o alvo de serving.

### Ressalva sobre o Ollama

Ollama é ótimo para dev. Não é ótimo para produção compartilhada: serialização HTTP em Go adiciona overhead, gerenciamento de concorrência é mais simples que o do vLLM, suporte a OpenTelemetry fica atrás. Use o Ollama onde ele brilha — um usuário, um comando — e troque para o vLLM para uso compartilhado.

### Self-hosted vs gerenciado é uma decisão separada

Fase 17 · 01 (hyperscalers gerenciados), · 02 (plataformas de inferência) cobrem gerenciados. Esta lição assume que você já decidiu fazer self-hosting. Razões para self-host: residência de dados, fine-tune customizado, custo total de propriedade em escala, modelo de domínio indisponível em serviço hospedado.

### Números que você deve lembrar

- Modo de manutenção do TGI: 11 de dezembro de 2025.
- vLLM v0.15.1: fevereiro de 2026, correções para RTX Blackwell (SM120). v0.34.0: novembro de 2026.
- Pegada do SGLang em produção: 400.000+ GPUs.
- Throughput do Ollama contra llama.cpp ou vLLM: sem número de fonte primária; meça no seu hardware.

```figure
data-parallel
```

## Use na prática

`code/main.py` é um navegador de árvore de decisão: dados hardware + escala + carga de trabalho, escolhe um motor e explica o porquê.

## Entregue

Esta lição produz `outputs/skill-engine-picker.md`. Dadas as restrições, escolhe um motor e escreve o plano de migração.

## Exercícios

1. Execute `code/main.py` com seu hardware / escala / carga de trabalho. A saída coincide com sua intuição?
2. Sua infraestrutura tem 12 H100s e 8 MI300X AMD. Qual motor usar? Por que o TRT-LLM está fora de cogitação?
3. Uma equipe quer usar TGI em 2026 porque "é o que já conhecemos". Argumente a favor da migração.
4. Ollama em dev para vLLM em prod: o que muda em quantização, configuração e observabilidade?
5. Produto RAG com comprimento de prefixo P99 de 8K e alto reuso entre tenants. Escolha um motor e empilhe-o com Fase 17 · 11 + 18.

## Termos-chave

| Termo | O que dizem por aí | O que realmente significa |
|-------|--------------------|---------------------------|
| llama.cpp | "o de CPU" | Maior suporte a modelos, mais rápido em CPU |
| Ollama | "o do laptop" | Instalação em um comando, throughput nível dev |
| TGI | "serving da HF" | Modo de manutenção desde dez 2025 |
| vLLM | "o padrão" | Linha de base ampla de produção em 2026 |
| SGLang | "o agêntico" | Pesado em prefixo, RadixAttention |
| TRT-LLM | "travado em NVIDIA" | Líder de throughput em Blackwell, apenas NVIDIA |
| GGUF | "formato do llama.cpp" | Variantes K-quant empacotadas |
| Production-stack | "vLLM K8s" | Implantação de referência da Fase 17 · 18 |
| Padrão de pipeline | "dev→stage→prod" | Ollama → llama.cpp → vLLM; formatos de pesos diferem por motor |

## Leitura complementar

- [AI Made Tools — vLLM vs Ollama vs llama.cpp vs TGI 2026](https://www.aimadetools.com/blog/vllm-vs-ollama-vs-llamacpp-vs-tgi/)
- [Morph — llama.cpp vs Ollama 2026](https://www.morphllm.com/comparisons/llama-cpp-vs-ollama)
- [n1n.ai — Comprehensive LLM Inference Engine Comparison](https://explore.n1n.ai/blog/llm-inference-engine-comparison-vllm-tgi-tensorrt-sglang-2026-03-13)
- [PremAI — 10 Best vLLM Alternatives 2026](https://blog.premai.io/10-best-vllm-alternatives-for-llm-inference-in-production-2026/)
- [TGI maintenance announcement](https://github.com/huggingface/text-generation-inference) — notas de lançamento.
- [vLLM v0.15.1 release notes](https://github.com/vllm-project/vllm/releases)
