---
id: the-kv-cache-trap
title: O modelo tem 35 GB agora, então cabe
card: gpu-memory-quantization
kind: concept
level: 1
roles: [inference-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, ml-breadth]
tags: [kv-cache, gpu-memory, quantization, capacity]
minutes: 5
lessons: [phases/17-infrastructure-and-production/09-production-quantization]
manuals: [vllm-101#s-count-the-memory-before-you-pick-a-gpu, sglang-101#s-kv-bytes-per-token-and-the-kv-pool]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Um colega diz: quantizamos o modelo 70B para 4-bit, então ele tem 35 GB agora e cabe em uma placa de 80 GB com folga. O que está faltando nessa frase?

## Short answer

O KV cache. A quantização dos pesos encolhe os pesos, e o cache para as requisições em execução é um orçamento separado que permanece em BF16 ou FP8 e cresce com cada token em andamento; a 128 requisições concorrentes com contexto de 2k a lição o estima perto de 20 GB para um modelo 70B, mais cerca de 5 GB de ativações, totalizando cerca de 60 GB na placa de 80 GB. Esses 20 GB são o número aproximado da lição, então confira contra a configuração: o Llama-3.1-70B mantém 320 KiB por token em BF16, e 128 requisições completas de 2k tokens precisam então de cerca de quatro vezes o número da lição, o que não cabe junto aos pesos em uma placa de 80 GB. Some os pesos, o cache no seu pico de concorrência e contexto, e as ativações, e leia o tamanho do pool no log de inicialização após iniciar.

## Full answer

### O orçamento tem três partes

A contagem da própria lição para um modelo 70B com pesos 4-bit:

| Part | Size |
|---|---|
| Weights, 4-bit from 140 GB in FP16 | about 35 GB |
| KV cache at 128 concurrent requests with a 2k context | about 20 GB |
| Activations | about 5 GB |
| Total | about 60 GB |

A frase "ele tem 35 GB agora" esquece o cache e as ativações. Orce a placa como um todo e conte o cache pela configuração do seu modelo: o Llama-3.1-70B mantém 320 KiB por token em BF16, então em contextos completos de 2k seu cache sozinho tem cerca de quatro vezes os 20 GB da tabela.

### Para onde o cache vai

Cada token em uma requisição em execução mantém suas chaves e valores na memória da GPU até a requisição terminar. Os bytes por token vêm de quatro números na configuração do modelo: camadas vezes cabeças KV vezes tamanho da cabeça vezes 2 para a chave e o valor, vezes os bytes por valor. O Qwen3-8B mantém 144 KiB por token em BF16 e o Qwen3-30B-A3B mantém 96 KiB, porque as cabeças KV decidem o número e a contagem de parâmetros não. O motor entrega ao cache o que sobra após os pesos e o perfil de inicialização, e os usuários que cabem são o pool dividido pelo contexto que um usuário mantém, prompt mais saída. Na GB10 os pesos do modelo 30B ocuparam 56.93 GiB, 31.32 GiB sobraram para o cache, e a 96 KiB por token isso dá cerca de 342,000 tokens.

### Quantização de KV é uma decisão própria

Um cache FP8 reduz pela metade os bytes por token, o que dobra os usuários no mesmo comprimento. É uma escolha separada do formato dos pesos, com suas próprias escalas e seu próprio efeito nos valores de atenção, então precisa de sua própria verificação de acurácia. Quantizar os pesos não encolhe o cache.

### Como comportar mais, em ordem de custo

1. Reduza o comprimento máximo do modelo para a maior requisição real. Isso não aumenta o pool, mas impede que uma requisição o ocupe por completo.
2. Use um KV cache FP8.
3. Use pesos FP8 ou 4-bit, que liberam memória para o cache.
4. Use uma GPU com mais memória ou divida o modelo.

### Leia o log

Leia duas linhas após cada inicialização: a linha de carregamento de pesos e a linha de memória de KV cache disponível. A linha do pool então informa os tokens e a concorrência máxima no comprimento total, o que assume que todo usuário preenche o máximo; usuários reais ocupam menos, então cabem mais.

## Follow-ups

- **Level 1:** Quais três coisas ocupam memória em uma GPU de serving? Expected: os pesos, o KV cache para os tokens em andamento e as ativações com a memória de trabalho da inicialização; o motor entrega ao cache o que sobra após os outros dois.
- **Level 2:** Com o que o KV cache cresce? Expected: com o número de requisições em execução e o contexto que cada uma mantém, prompt mais saída, portanto cresce com a concorrência e com o comprimento, não com os pesos.
- **Level 3:** Quantizar os pesos para 4-bit e quantizar o cache para FP8 são decisões diferentes. Por quê? Expected: os pesos são um custo fixo e sua quantização muda a matemática das matrizes; o cache é por token e sua quantização altera diretamente os valores de atenção, então precisa de sua própria verificação de acurácia e suas próprias escalas.
- **Level 4:** Onde nos logs do servidor você confirma que o orçamento se manteve? Expected: na linha de carregamento de pesos, na linha de memória de KV cache disponível e na linha de tamanho do pool com sua concorrência máxima; divida o pool por prompt mais saída por usuário em vez de dividir pelo comprimento máximo.

## Wrong answers

- "O modelo tem 35 GB, então o resto está livre para usuários." O KV cache e as ativações tomam sua fatia primeiro; a 128 requisições concorrentes com contexto de 2k a lição coloca o cache perto de 20 GB e o total perto de 60 GB.
- "Quantizar os pesos também encolhe o cache." O cache permanece em seu próprio dtype; ele só cai pela metade se você quantizar o cache, o que é uma escolha separada com seu próprio efeito na acurácia.
- "O cache é pequeno porque o modelo é pequeno." Os bytes por token dependem das camadas e das cabeças KV; um modelo de especialistas de 30B mantém 96 KiB por token e um modelo denso de 8B mantém 144 KiB.

## Taught in

[A lição de quantização em produção](../../../phases/17-infrastructure-and-production/09-production-quantization/docs/en.md) nomeia a armadilha, e [Count the memory before you pick a GPU](../../../manuals/vllm-101/sections/2-1-count-the-memory-before-you-pick-a-gpu.md) faz a contagem do cache.
