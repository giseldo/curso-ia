# Inferência na borda — Apple Neural Engine, Qualcomm Hexagon, WebGPU/WebLLM, Jetson

> A restrição central da borda é a largura de banda de memória, não a computação. A DRAM móvel fica em 50-90 GB/s; a HBM3 de datacenter passa de 2-3 TB/s — uma diferença de 30-50x. O decode é limitado por memória, então a diferença é decisiva. Em 2026 o cenário se divide em quatro. O Neural Engine do Apple M4/A18 chega a 38 TOPS com memória unificada (sem cópia CPU↔NPU). O Hexagon do Qualcomm Snapdragon X Elite / 8 Gen 4 chega a 45 TOPS. WebGPU + WebLLM roda o Llama 3.1 8B (Q4) a ~41 tok/s em um M3 Max (cerca de 70-80% do nativo); 17,6 mil estrelas no GitHub, API compatível com OpenAI, ~70-75% de cobertura mobile. O NVIDIA Jetson Orin Nano Super (8GB) comporta Llama 3.2 3B / Phi-3; o AGX Orin roda o gpt-oss-20b via vLLM a ~40 tok/s; o Jetson T4000 (JetPack 7.1) tem 2x o AGX Orin. O TensorRT Edge-LLM suporta EAGLE-3, NVFP4 e chunked prefill — mostrado na CES 2026 por Bosch, ThunderSoft e MediaTek.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, simulador de brinquedo de decode limitado por largura de banda)
**Pré-requisitos:** Fase 17 · 04 (Internos de engines de serving), Fase 17 · 09 (Quantização em produção)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Explicar por que a inferência de LLMs em dispositivos móveis é limitada pela largura de banda de memória e a computação é secundária.
- Enumerar os quatro alvos de borda (Apple ANE, Qualcomm Hexagon, WebGPU/WebLLM, NVIDIA Jetson) e associar cada um a um caso de uso.
- Nomear a lacuna de cobertura do WebGPU em 2026 (Firefox Android se atualizando) e a chegada ao Safari iOS 26.
- Escolher um formato de quantização por alvo (Core ML INT4 + FP16 para o ANE, QNN INT8/INT4 para o Hexagon, WebGPU Q4 para o navegador, NVFP4 para o Jetson Thor).

## O problema

Um cliente quer um chatbot no dispositivo: voz em primeiro lugar, privado por padrão, funcionando offline. Em um MacBook Pro M3 Max, o Llama 3.1 8B Q4 roda a ~55 tok/s — ótimo. Em um iPhone 16 Pro, o mesmo modelo roda a 3 tok/s — não ótimo. Em um Android intermediário com Snapdragon 8 Gen 3, 7 tok/s. No navegador via WebGPU no Chrome Android v121+, 4-8 tok/s conforme o dispositivo.

A variação de vazão não é um problema de portabilidade. É a diferença de largura de banda vezes o formato de quantização vezes se o NPU é acessível do espaço do usuário. A inferência na borda em 2026 são quatro problemas diferentes com quatro soluções diferentes.

## O conceito

### A largura de banda é o teto real

O decode lê o conjunto completo de pesos a cada token. Um modelo de 7B em Q4 tem 3,5 GB. Ler 3,5 GB a 50 GB/s leva 70 ms — um teto teórico de ~14 tok/s. A 90 GB/s (DRAM móvel de ponta) o teto sobe para ~25 tok/s. Nenhuma quantidade de computação ajuda abaixo desse número.

A HBM3 de datacenter a 3 TB/s lê os mesmos 3,5 GB em 1,2 ms — o teto é de 830 tok/s. Mesmo modelo, mesmos pesos. Subsistema de memória diferente.

### Apple Neural Engine (M4 / A18)

- Até 38 TOPS. Memória unificada (CPU e ANE compartilham o mesmo pool) — sem custo de cópia.
- Acesso via Core ML + modelos compilados `.mlmodel`, ou via Metal Performance Shaders (MPS) pelo PyTorch.
- O backend Metal do llama.cpp usa o MPS, não o ANE diretamente; o ANE nativo exige conversão para Core ML.
- Melhor caminho prático para apps iOS em 2026: Core ML com pesos INT4 + ativações FP16.

### Qualcomm Hexagon (Snapdragon X Elite / 8 Gen 4)

- Até 45 TOPS. Integrado à CPU e à GPU no SoC, mas em domínio de memória separado.
- O SDK QNN (Qualcomm Neural Network) e o AI Hub oferecem conversão de PyTorch/ONNX.
- Chat templates, Llama 3.2 e Phi-3 são todos entregues como artefatos de primeira classe no AI Hub.

### NPUs da Intel / AMD (Lunar Lake, Ryzen AI 300)

- 40-50 TOPS. O software está atrás de Apple/Qualcomm; o OpenVINO está melhorando, mas é de nicho.
- Melhor para apps copilot no Windows ARM; nativo em desktops AMD/Intel para local-first.

### WebGPU + WebLLM

- Roda modelos no navegador via compute shaders do WebGPU; sem instalação.
- Llama 3.1 8B Q4 a ~41 tok/s em M3 Max — cerca de 70-80% do nativo com o mesmo backend.
- 17,6 mil estrelas no GitHub para o WebLLM; API JS compatível com OpenAI; Apache 2.0.
- Cobertura em 2026: Chrome Android v121+, Safari iOS 26 GA, Firefox Android ainda se atualizando. Cobertura mobile geral de ~70-75%.

### Família NVIDIA Jetson

- Orin Nano Super (8GB): comporta Llama 3.2 3B e Phi-3 com bom tok/s.
- AGX Orin: roda o gpt-oss-20b via vLLM a ~40 tok/s.
- Thor / T4000 (JetPack 7.1): 2x o desempenho do AGX Orin, com suporte a EAGLE-3 e NVFP4.
- O TensorRT Edge-LLM (2026) suporta speculative decoding EAGLE-3, pesos NVFP4 e chunked prefill — as otimizações de datacenter portadas para a borda.

### Escolha de quantização por alvo

| Alvo | Formato | Observações |
|--------|--------|-------|
| Apple ANE | Pesos INT4 + ativações FP16 | Caminho de conversão do Core ML |
| Qualcomm Hexagon | QNN INT8 / INT4 | Conversores do AI Hub |
| WebGPU / WebLLM | Q4 MLC (q4f16_1) | Use `mlc_llm convert_weight` + `.wasm` compilado; GGUF não é suportado |
| Jetson Orin Nano | Q4 GGUF ou TRT-LLM INT4 | Limitado por memória |
| Jetson AGX / Thor | NVFP4 + KV em FP8 | Caminho do Edge-LLM |

### A armadilha do contexto longo na borda

O contexto de 128K do Llama 3.1 é um recurso de datacenter. Em um celular com 8 GB de RAM, modelo de 4 GB + 2 GB de KV cache para 32K tokens + overhead do SO = OOM. Deployments na borda mantêm o contexto em 4K-8K, a menos que se aceite quantização agressiva do KV (KV em Q4).

### A voz é a killer app

Agentes de voz são sensíveis à latência (primeiro token < 500 ms). A inferência local elimina totalmente a latência de rede. Combine com speech-to-text (variantes do Whisper Turbo rodam na borda) e a inferência na borda se torna o loop de voz com qualidade de produção.

### Números que você deve lembrar

- ANE do Apple M4 / A18: 38 TOPS.
- Qualcomm Hexagon SD X Elite: 45 TOPS.
- WebLLM M3 Max: ~41 tok/s no Llama 3.1 8B Q4.
- AGX Orin: ~40 tok/s no gpt-oss-20b via vLLM.
- Diferença de largura de banda datacenter-borda: 30-50x.
- Cobertura mobile do WebGPU: ~70-75% (Firefox Android atrasado).

```figure
edge-bandwidth-pipe
```

## Use na prática

`code/main.py` calcula os tetos teóricos de vazão de decode a partir da matemática limitada por largura de banda nos alvos de borda. Compara com benchmarks observados e destaca onde a largura de banda, e não a computação, é o gargalo.

## Entregue

Esta lição produz `outputs/skill-edge-target-picker.md`. Dados a plataforma (iOS/Android/navegador/Jetson), o modelo e o orçamento de latência/memória, escolhe um formato de quantização e um pipeline de conversão.

## Exercícios

1. Execute `code/main.py`. Para um modelo de 7B em Q4 em um Snapdragon 8 Gen 3 (~77 GB/s de largura de banda), calcule o teto de decode. Compare com os 6-8 tok/s observados — o runtime é eficiente?
2. O WebGPU no Android exige Chrome v121+. Projete um fallback para navegadores mais antigos — do lado do servidor, via a mesma API compatível com OpenAI.
3. Seu app iOS precisa de streaming com contexto de 4K. Qual combinação de modelo/formato permite ficar abaixo de 4 GB de memória ativa em um iPhone 16?
4. O Jetson AGX Orin roda o gpt-oss-20b a 40 tok/s. O Jetson Nano comporta apenas um 3B. Se seu produto mira ambos, como unificar a stack de inferência?
5. Argumente se "o WebLLM está pronto para produção em 2026". Cite a cobertura, o desempenho e a lacuna do Firefox Android.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|------------------------|
| ANE | "Apple neural engine" | NPU no dispositivo nas séries M e A; memória unificada |
| Hexagon | "NPU da Qualcomm" | NPU do Snapdragon; SDK QNN para acesso |
| WebGPU | "GPU do navegador" | API de GPU do navegador padronizada pelo W3C; Chrome/Safari em 2026 |
| WebLLM | "runtime de LLM no navegador" | Projeto MLC-LLM; Apache 2.0; JS compatível com OpenAI |
| Jetson | "borda da NVIDIA" | Família Orin Nano / AGX / Thor / T4000 |
| TRT Edge-LLM | "TensorRT de borda" | Port de borda do TensorRT-LLM de 2026; EAGLE-3 + NVFP4 |
| Memória unificada | "pool compartilhado" | CPU e NPU enxergam a mesma RAM; sem custo de cópia |
| Limitado por largura de banda | "limitado por memória" | Decode condicionado aos bytes/s de leitura dos pesos |
| Core ML | "conversão da Apple" | Framework da Apple para modelos nativos do ANE |
| QNN | "stack da Qualcomm" | SDK Qualcomm Neural Network |

## Leituras adicionais

- [On-Device LLMs State of the Union 2026](https://v-chandra.github.io/on-device-llms/) — panorama e benchmarks.
- [NVIDIA Jetson Edge AI](https://developer.nvidia.com/blog/getting-started-with-edge-ai-on-nvidia-jetson-llms-vlms-and-foundation-models-for-robotics/) — Orin / AGX / Thor.
- [NVIDIA TensorRT Edge-LLM](https://developer.nvidia.com/blog/accelerating-llm-and-vlm-inference-for-automotive-and-robotics-with-nvidia-tensorrt-edge-llm/) — anúncio do port de borda de 2026.
- [WebLLM (arXiv:2412.15803)](https://arxiv.org/html/2412.15803v2) — design e benchmarks.
- [Apple Core ML](https://developer.apple.com/documentation/coreml) — conversão nativa para o ANE.
- [Qualcomm AI Hub](https://aihub.qualcomm.com/) — modelos pré-convertidos para o Hexagon.
