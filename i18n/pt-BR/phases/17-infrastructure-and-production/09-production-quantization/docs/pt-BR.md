# Quantização em produção — AWQ, GPTQ, K-quants do GGUF, FP8, MXFP4/NVFP4

> O formato de quantização não é uma escolha universal — é função do hardware, da engine de serving e da carga de trabalho. GGUF Q4_K_M ou Q5_K_M domina CPU e edge, entregue por llama.cpp e Ollama. O GPTQ vence dentro do vLLM quando você precisa de multi-LoRA sobre o mesmo modelo base. O AWQ com kernels Marlin-AWQ entrega ~741 tok/s em um modelo da classe 7B com o melhor Pass@1 em INT4 — o padrão de 2026 para produção em datacenter. O FP8 continua sendo o meio-termo em Hopper, Ada e Blackwell — quase sem perdas e amplamente suportado. NVFP4 e MXFP4 (microscaling do Blackwell) são agressivos e exigem validação por bloco. Duas armadilhas pegam os times: o dataset de calibração precisa corresponder ao domínio de deployment, e o KV cache é separado da quantização de pesos — a lição do AWQ "meu modelo agora tem 4 GB" esquece os 10-30 GB de KV cache em tamanhos de batch de produção.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, comparação de brinquedo de memória e vazão entre formatos)
**Pré-requisitos:** Fase 10 · 13 (Fundamentos de quantização), Fase 17 · 04 (Internos de engines de serving)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Nomear os seis formatos de quantização em produção e seus pontos ideais em 2026.
- Escolher um formato dados o hardware (CPU vs GPU, Hopper vs Blackwell), a engine (vLLM, TRT-LLM, llama.cpp) e a carga (chat rotineiro, raciocínio, multi-LoRA).
- Calcular a memória de pesos economizada e o KV cache deixado intocado para um formato escolhido.
- Nomear a armadilha do dataset de calibração que degrada modelos quantizados em tráfego de domínio.

## O problema

A quantização reduz memória e largura de banda de HBM, que é exatamente o que o decode precisa. Um modelo de 70B em FP16 tem 140 GB de pesos. Quantize os pesos para INT4 (AWQ ou GPTQ) e o modelo fica com 35 GB — cabe em uma H100 com espaço para o KV cache, o que importa porque, com 128 sequências concorrentes e contexto de 2k, só o KV cache ocupa 20-30 GB.

Mas a quantização não é de graça. Quantização agressiva degrada a qualidade, especialmente em tarefas pesadas de raciocínio. Formatos diferentes funcionam com engines diferentes. Hardwares diferentes suportam precisões diferentes nativamente. O zoológico de formatos de 2026 é real e você não pode copiar a escolha de outra pessoa — precisa escolher com base na sua stack.

## O conceito

### Os seis formatos

| Formato | Bits | Ponto ideal | Engines |
|--------|------|-----------|---------|
| GGUF Q4_K_M / Q5_K_M | 4-5 | CPU, edge, laptops | llama.cpp, Ollama |
| GPTQ | 4-8 | Multi-LoRA no vLLM | vLLM, TGI |
| AWQ | 4 | Produção em GPU de datacenter | vLLM (Marlin-AWQ), TGI |
| FP8 | 8 | Datacenter Hopper/Ada/Blackwell | vLLM, TRT-LLM, SGLang |
| MXFP4 | 4 | Multiusuário em Blackwell | TRT-LLM |
| NVFP4 | 4 | Multiusuário em Blackwell | TRT-LLM |

### GGUF — o padrão de CPU/edge

GGUF é um formato de arquivo, não um esquema de quantização em si — ele agrupa variantes de K-quant (Q2_K, Q3_K_M, Q4_K_M, Q5_K_M, Q6_K, Q8_0) em um único contêiner. Q4_K_M e Q5_K_M são os padrões de produção — qualidade próxima à do BF16 com 4-5 bits. Melhor escolha para serving em CPU ou edge, porque o llama.cpp é de longe a engine de inferência em CPU mais rápida.

Penalidade de vazão no vLLM: ~93 tok/s em 7B — o formato não é otimizado para kernels de GPU. Use GGUF quando o alvo de deployment for CPU/edge. Não em outros casos.

### GPTQ — multi-LoRA no vLLM

O GPTQ é um algoritmo de quantização pós-treinamento com uma passada de calibração. Os kernels Marlin o tornam rápido em GPU (aceleração de 2,6x vs GPTQ sem Marlin). ~712 tok/s em 7B.

A vantagem única: o GPTQ-Int4 suporta adaptadores LoRA no vLLM. Se você serve um modelo base mais 10-50 variantes ajustadas (cada uma como um LoRA), o GPTQ é o seu caminho. O NVFP4 ainda não suporta LoRA no início de 2026.

### AWQ — o padrão de GPU de datacenter

Activation-aware Weight Quantization. Protege os ~1% de pesos mais salientes durante a quantização. Kernels Marlin-AWQ: aceleração de 10,9x vs a versão ingênua. ~741 tok/s em 7B, melhor Pass@1 entre os formatos INT4.

Escolha AWQ para novo serving em GPU, a menos que precise de multi-LoRA (GPTQ) ou do FP4 agressivo do Blackwell (NVFP4).

### FP8 — o meio-termo confiável

Ponto flutuante de 8 bits. Quase sem perdas. Amplamente suportado. Os Tensor Cores do Hopper aceleram FP8 nativamente. O Blackwell herda. O FP8 é o padrão seguro de 2026 quando a qualidade é inegociável (raciocínio, medicina, geração de código). A economia de memória é metade da do INT4, mas o risco de qualidade é muito menor.

### MXFP4 / NVFP4 — o agressivo do Blackwell

FP4 com microscaling. Cada bloco de pesos tem seu próprio fator de escala. Agressivo, mas acelerado por hardware nos Tensor Cores do Blackwell. Reduz à metade os bytes por token em relação ao FP8 — o ganho econômico da Fase 17 · 07.

Ressalvas:
- Ainda sem suporte a LoRA (início de 2026).
- Queda de qualidade visível em cargas pesadas de raciocínio.
- Valide no seu conjunto de avaliação, modelo por modelo.

### A armadilha da calibração

AWQ e GPTQ exigem um dataset de calibração — tipicamente C4 ou WikiText. Para modelos de domínio (código, medicina, direito), calibrar em texto genérico da web faz o algoritmo tomar decisões erradas sobre quais pesos proteger. O Pass@1 no HumanEval pode cair vários pontos.

A solução: calibre com dados do domínio. Centenas de amostras do domínio costumam bastar. Teste no conjunto de avaliação antes de entregar.

### A armadilha do KV cache

O AWQ reduz os pesos para 4 bits. O KV cache é separado e permanece em FP16/FP8. Para um modelo de 70B com AWQ:

- Pesos: ~35 GB (INT4, a partir de 140 GB).
- KV cache com 128 concorrentes × contexto de 2k: ~20 GB.
- Ativações: ~5 GB.
- Total: ~60 GB — cabe em uma H100 de 80GB.

Ingenuamente, "quantizei meu modelo para 4 GB" esquece os outros 30-50 GB. Planeje a HBM de forma holística.

Separadamente, a quantização do KV cache (KV em FP8 ou INT8) é outra escolha, com seus próprios trade-offs — afeta diretamente a acurácia da atenção e não é um ganho gratuito.

### AWQ INT4 é arriscado para raciocínio

Chain-of-thought, matemática, geração de código com contexto longo — tudo isso sofre visivelmente com quantização agressiva. O AWQ INT4 perde ~3-5 pontos no MATH. Para cargas pesadas de raciocínio, entregue FP8 ou BF16; aceite o custo de memória.

### Guia de escolha 2026

- Serving em CPU/edge: GGUF Q4_K_M. Pronto.
- Serving em GPU, chat rotineiro, sem LoRA: AWQ.
- Serving em GPU, multi-LoRA: GPTQ com Marlin.
- Carga de raciocínio: FP8.
- Datacenter Blackwell, qualidade validada: NVFP4 + KV em FP8.
- Ambíguo: rode uma avaliação de 1.000 amostras em cada formato candidato.

```figure
gpu-memory-breakdown
```

## Use na prática

`code/main.py` calcula a pegada de memória (pesos + KV + ativações) e a vazão relativa nos seis formatos para uma faixa de tamanhos de modelo. Mostra onde o KV cache domina, onde a compressão de pesos compensa e onde o FP8 é a escolha segura.

A máquina [Inside an LLM Serving GPU](https://aiengineeringfromscratch.com/inside-an-llm-serving-gpu?dtype=fp8&users=64) mostra o FP8 em uma NVIDIA L4. Os pesos caem de 15,28 GB para 8,81 GB, o pool de KV cresce de 24.094 para 142.369 tokens, e a saída medida com 64 usuários vai de 250,85 para 735,91 tokens por segundo.

## Entregue

Esta lição produz `outputs/skill-quantization-picker.md`. Dados o hardware, o tamanho do modelo, o tipo de carga e a tolerância de qualidade, escolhe um formato e produz um plano de calibração/validação.

## Exercícios

1. Execute `code/main.py`. Para um modelo de 70B com 128 concorrentes e contexto de 2k, calcule a HBM total de cada formato. Qual formato permite caber em uma H100 de 80GB?
2. Você tem um modelo de código de 7B. Escolha um formato e justifique. Se você errou na tolerância de qualidade, qual é o caminho de recuperação?
3. Calcule o tamanho do dataset de calibração necessário para calibrar o AWQ de um modelo do domínio médico. Por que mais dados nem sempre é melhor?
4. Leia o artigo ou as notas de lançamento do kernel Marlin-AWQ. Explique em três frases por que o AWQ atinge 741 tok/s em 7B enquanto o GPTQ puro atinge ~712.
5. Quando faz sentido combinar pesos AWQ com KV cache em FP8 em vez de manter o KV em BF16?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| GGUF | "formato do llama.cpp" | Formato de arquivo que agrupa variantes de K-quant; padrão de CPU/edge |
| Q4_K_M | "Q4 K M" | K-quant de 4 bits médio; o padrão de produção do GGUF |
| GPTQ | "gê pê tê quê" | INT4 pós-treinamento com calibração; suporta LoRA no vLLM |
| AWQ | "a dáblio quê" | INT4 ciente de ativações; kernels Marlin; melhor Pass@1 em INT4 |
| Kernels Marlin | "kernels INT4 rápidos" | Kernels CUDA customizados para INT4 no Hopper; aceleração de 10x |
| FP8 | "float de oito bits" | Precisão padrão segura em Hopper/Ada/Blackwell |
| MXFP4 / NVFP4 | "microscaling de quatro" | FP de 4 bits do Blackwell com fatores de escala por bloco |
| Dataset de calibração | "dados de cal" | Texto de entrada usado para escolher os parâmetros de quantização; precisa corresponder ao domínio |
| Quantização do KV cache | "KV INT8" | Escolha separada dos pesos; afeta a acurácia da atenção |

## Leituras adicionais

- [VRLA Tech — LLM Quantization 2026](https://vrlatech.com/llm-quantization-explained-int4-int8-fp8-awq-and-gptq-in-2026/) — benchmarks comparativos.
- [Jarvis Labs — vLLM Quantization Complete Guide](https://jarvislabs.ai/blog/vllm-quantization-complete-guide-benchmarks) — números de vazão por formato.
- [PremAI — GGUF vs AWQ vs GPTQ vs bitsandbytes 2026](https://blog.premai.io/llm-quantization-guide-gguf-vs-awq-vs-gptq-vs-bitsandbytes-compared-2026/) — escolha formato a formato.
- [vLLM docs — Quantization](https://docs.vllm.ai/en/latest/features/quantization/index.html) — formatos e flags suportados.
- [AWQ paper (arXiv:2306.00978)](https://arxiv.org/abs/2306.00978) — formulação original do AWQ.
- [GPTQ paper (arXiv:2210.17323)](https://arxiv.org/abs/2210.17323) — formulação original do GPTQ.
