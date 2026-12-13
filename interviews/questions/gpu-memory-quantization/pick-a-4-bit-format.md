---
id: pick-a-4-bit-format
title: Escolha um formato 4-bit para um modelo 14B em 24 GB
card: gpu-memory-quantization
kind: tradeoff
level: 2
roles: [inference-engineer, applied-ai-engineer]
rounds: [screen, design-review]
tags: [quantization, awq, gptq, bitsandbytes, gguf]
minutes: 10
lessons: [phases/17-infrastructure-and-production/09-production-quantization, phases/10-llms-from-scratch/11-quantization]
manuals: [vllm-101#s-fit-a-bigger-model-with-fp8-weights]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Um modelo 14B precisa rodar em uma placa de 24 GB e não cabe em FP8 com um pool utilizável. Você pode escolher AWQ, GPTQ, um checkpoint no formato compressed-tensors, bitsandbytes no momento do carregamento ou um arquivo GGUF. Como você escolhe, e o que o manual mediu para cada um?

## Short answer

Escolha um checkpoint 4-bit publicado em vez de quantização no carregamento, e escolha o formato a partir do motor e da carga de trabalho. Para um servidor GPU, AWQ com kernels Marlin é o padrão, GPTQ quando você também serve adaptadores LoRA na base, e GGUF apenas para CPU ou edge serving, porque seus kernels não são construídos para GPUs. O manual iniciou um Qwen3-14B AWQ em uma L4 com 9.44 GiB de pesos e um pool de 36,272 tokens, carregou Qwen3-1.7B com bitsandbytes em 1.33 GiB contra 3.22 GiB em BF16, o que dá 41 por cento, e carregou um arquivo GGUF de 0.55 GiB por meio de um plugin que a documentação chama de experimental.

## Full answer

### Os formatos que o vLLM lê

| Format | What it stores | Notes at 0.31.0 |
|---|---|---|
| AWQ and GPTQ | 4-bit weights, 16-bit math | runs from the Turing GPUs on, with the fast Marlin kernels on Ampere, Ada and Hopper |
| compressed-tensors W4A16 or W8A8 | 4-bit or 8-bit weights, made with the LLM Compressor library | the vLLM project suggests this library to make your own checkpoint |
| bitsandbytes | 4-bit weights, made when the server loads the model | needs the separate `vllm-bnb-plugin` package, then `--quantization bitsandbytes` for a model that is not quantized |
| GGUF | the llama.cpp file format | needs the separate `vllm-gguf-plugin` package, and the documentation calls it experimental |

Para um checkpoint publicado você não define nenhuma flag; o vLLM lê o método na configuração do checkpoint.

### O que o manual iniciou

- **AWQ.** `vllm serve Qwen/Qwen3-14B-AWQ --max-model-len 8192` em uma L4 sem flag de quantização. O log mostrou `quantization=auto_awq` e o kernel Marlin. Os pesos ocuparam 9.44 GiB e o pool comportou 36,272 tokens. Velocidade e acurácia não foram medidas.
- **bitsandbytes.** Sem o plugin, o servidor parou com `Unknown quantization method: bitsandbytes`. Com ele, Qwen3-1.7B carregou em 1.33 GiB contra 3.22 GiB em BF16, o que é 41 por cento, e o pool cresceu de 92,960 para 108,512 tokens. Os 41 por cento incluem os embeddings e a camada de saída, que permanecem em 16-bit, então a parcela difere em um modelo maior.
- **GGUF.** Com o plugin, um arquivo 4-bit de Qwen3-0.6B carregou 0.55 GiB de pesos e uma requisição de chat retornou HTTP 200.

A segunda GPU do nó estava com throttling durante essas inicializações, então o manual não fornece velocidades, e não mediu acurácia para nenhum formato pequeno.

### O guia de escolha da lição

- Serving em CPU ou edge: GGUF, com a variante 4-bit média como padrão de produção. GGUF é um formato de arquivo que empacota várias variantes de quantização, mantém a primeira e a última camadas em precisão mais alta e roda melhor no llama.cpp, o motor de CPU mais rápido. No vLLM ele é lento, cerca de 93 tokens por segundo em um modelo 7B nos números da lição, porque o formato não é construído para kernels de GPU.
- Serving em GPU com chat rotineiro e sem adaptadores: AWQ. Ele protege os pesos mais salientes durante a quantização; com os kernels Marlin entregou cerca de 741 tokens por segundo em um modelo 7B, a melhor acurácia em código entre os formatos 4-bit e um speedup de 10.9 vezes sobre um kernel ingênuo.
- Serving em GPU com vários adaptadores LoRA em uma base: GPTQ com Marlin, cerca de 712 tokens por segundo em um modelo 7B e 2.6 vezes mais rápido que sem Marlin, porque suporta LoRA no vLLM e os formatos 4-bit de microescala não suportavam no início de 2026.
- Trabalho pesado em raciocínio: FP8, aceitando o custo de memória; a lição coloca a perda do AWQ em matemática em vários pontos percentuais.

### Duas armadilhas

O conjunto de calibração deve corresponder ao domínio: AWQ e GPTQ escolhem os pesos a proteger a partir de uma passada de calibração, e texto genérico da web os faz proteger os pesos errados para tráfego de código, médico ou jurídico. Calibre em centenas de amostras do domínio e teste no conjunto de avaliação. E o KV cache é separado dos pesos: um modelo 70B em 4-bit tem cerca de 35 GB de pesos, e com 128 requisições concorrentes com contexto de 2k seu cache fica perto de 20 GB adicionais.

### A ressalva de acurácia

Um modelo 4-bit pode perder mais acurácia do que um modelo FP8, e a perda depende do modelo e do método. O manual executou sua verificação GSM8K em FP8 e não nos formatos 4-bit. Teste os formatos candidatos nos seus próprios prompts e, quando for ambíguo, execute uma avaliação de 1,000 amostras em cada um.

## Follow-ups

- **Level 2:** Por que preferir pesos já quantizados em vez de usar bitsandbytes no momento do carregamento? Expected: quantização no carregamento adiciona tempo de carga e gera um checkpoint que ninguém avaliou; um checkpoint publicado tem método conhecido e frequentemente acurácia publicada, e o vLLM lê o método da sua configuração sem flag.
- **Level 3:** O carregamento bitsandbytes economizou 41 por cento em um modelo 1.7B. Um modelo 14B economizará a mesma parcela? Expected: não a mesma; os 41 por cento incluem os embeddings e a camada de saída, que permanecem em 16-bit, e eles representam uma parcela menor de um modelo maior, portanto a economia muda.
- **Level 3:** Você precisa rodar adaptadores LoRA sobre a base 4-bit. Qual formato? Expected: GPTQ com os kernels Marlin, porque suporta adaptadores LoRA no vLLM; os formatos 4-bit de microescala não suportavam LoRA no início de 2026.
- **Level 4:** Um modelo de domínio quantizado com AWQ em texto genérico da web perde vários pontos na sua própria avaliação. Por quê, e o que você faz? Expected: o AWQ escolhe os pesos a proteger a partir de um conjunto de calibração, e texto genérico o faz proteger os pesos errados para o domínio; calibre em centenas de amostras do domínio e teste no conjunto de avaliação antes de publicar.

## Wrong answers

- "GGUF é o formato mais popular, então use-o no servidor GPU." Ele é o padrão de CPU e edge; no vLLM precisa de um plugin experimental, e seus kernels não são feitos para GPUs, cerca de 93 tokens por segundo em um modelo 7B nos números da lição.
- "Quantize no carregamento com bitsandbytes, é uma única flag." Sem o plugin o servidor para com erro de método desconhecido, e o resultado é um checkpoint que ninguém avaliou; use um checkpoint AWQ ou GPTQ publicado e teste-o.
- "4-bit perde tão pouco quanto FP8." Um modelo 4-bit pode perder mais, e a perda depende do modelo e do método; o AWQ perde vários pontos em matemática na lição, então execute sua própria verificação.
- "A economia de memória é de 41 por cento para qualquer modelo." Os 41 por cento medidos são de um modelo pequeno com seus embeddings e camada de saída em 16-bit; a parcela difere em um modelo maior, e o KV cache é separado dos pesos.

## Taught in

[Fit a bigger model with FP8 weights](../../../manuals/vllm-101/sections/2-5-fit-a-bigger-model-with-fp8-weights.md) lista os formatos e as três inicializações, e [a lição de quantização em produção](../../../phases/17-infrastructure-and-production/09-production-quantization/docs/en.md) e [a lição de quantização](../../../phases/10-llms-from-scratch/11-quantization/docs/en.md) trazem o guia de escolha.
