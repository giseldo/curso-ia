---
id: kv-bytes-per-token
title: Calcule os bytes de KV por token pela configuração
card: gpu-memory-quantization
kind: estimate
level: 2
roles: [inference-engineer, applied-ai-engineer]
rounds: [screen, ml-depth]
tags: [kv-cache, bytes-per-token, grouped-query-attention, mla, capacity]
minutes: 8
lessons: []
manuals: [vllm-101#s-count-the-memory-before-you-pick-a-gpu, sglang-101#s-kv-bytes-per-token-and-the-kv-pool, sglang-101#s-quantization]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Você recebe duas configurações de modelo. Modelo A: 36 camadas, 8 cabeças KV, tamanho de cabeça 128. Modelo B: 48 camadas, 4 cabeças KV, tamanho de cabeça 128 e quase quatro vezes mais parâmetros. Estime os bytes de KV cache por token de cada um em BF16, diga qual deles comporta mais usuários em um pool KV do mesmo tamanho e explique por que o total de parâmetros enganou você, se enganou.

## Short answer

A memória de KV por token equivale a 2 vezes camadas vezes cabeças KV vezes tamanho da cabeça vezes bytes por valor, onde o 2 conta a chave e o valor. O Modelo A, que é Qwen/Qwen3-8B, armazena 2 x 36 x 8 x 128 x 2 bytes, o que dá 144 KiB por token; o modelo B, que é Qwen/Qwen3-30B-A3B, armazena 2 x 48 x 4 x 128 x 2 bytes, o que dá 98,304 bytes ou 96 KiB. O modelo maior mantém menos bytes por token e comporta mais usuários no mesmo pool, porque as cabeças KV e as camadas decidem o custo e a contagem de parâmetros não. Em uma placa só, o modelo maior também precisa de espaço para pesos quase quatro vezes maiores, então seu pool é menor e ele pode comportar menos usuários no total.

## Full answer

### A fórmula, conferida contra um log

```text
KV bytes per token = 2 x layers x KV heads x head size x bytes per value
```

Leia os três primeiros números da configuração do modelo como `num_hidden_layers`, `num_key_value_heads` e `head_dim`. Em BF16 um valor ocupa 2 bytes; com um cache FP8 ele ocupa 1 byte. O SGLang imprime o resultado na inicialização. Para Qwen3-0.6B o log disse `bytes_per_slot=114688`, e a linha do pool trouxe cada termo: 28 camadas, 8 cabeças KV, dimensão de cabeça de 128 e bfloat16. O produto é 2 x 28 x 8 x 128 x 2, que dá 114,688 bytes ou 112 KiB. A fórmula e o log concordam até o último byte.

### A mesma aritmética em configurações públicas

| Model | Attention | Bytes per token in BF16 | Per GPU |
|---|---|---|---|
| Qwen3-0.6B | GQA, 28 layers, 8 KV heads | 112 KiB | 112 KiB on one GPU |
| Qwen3-8B | GQA, 36 layers, 8 KV heads | 144 KiB | 144 KiB on one GPU |
| Qwen3-30B-A3B | GQA, 48 layers, 4 KV heads | 96 KiB | 96 KiB on one GPU |
| Llama-3.1-8B | GQA, 32 layers, 8 KV heads | 128 KiB | 128 KiB on one GPU |
| Llama-3.1-70B | GQA, 80 layers, 8 KV heads | 320 KiB | 40 KiB with 8-way tensor parallelism |
| DeepSeek-V3 | MLA, 61 layers, latent 512 plus 64 | 68.6 KiB | 68.6 KiB on every GPU |

Dois resultados surpreendem a maioria das pessoas. Um modelo 0.6B custa quase o mesmo por token que um modelo 8B. Uma conversa de 100,000 tokens no Llama-3.1-8B mantém 12.2 GiB de KV, o que é próximo ao tamanho dos pesos.

### Por que parâmetros enganam

Com grouped-query attention várias cabeças de query compartilham uma cabeça de chave e valor, então modelos modernos têm muito menos cabeças KV do que cabeças de atenção, e a contagem de cabeças KV é uma escolha de projeto que não acompanha a contagem de parâmetros. O modelo mixture-of-experts tem quase quatro vezes os pesos do modelo denso de 8B e mantém dois terços dos seus bytes por token.

Multi-head latent attention armazena um único latente comprimido por token em vez de chaves e valores separados por cabeça. Ele é pequeno por token, mas cada rank de tensor parallelism armazena o latente completo, portanto adicionar GPUs com tensor parallelism não adiciona tokens.

### Transforme bytes em um pool

O motor entrega ao cache o que sobra após os pesos e o perfil de inicialização. Na GB10 com o modelo 30B, 31.32 GiB de memória KV a 96 KiB por token comportam cerca de 342,000 tokens. Na L4 com Qwen3-8B, um pool de 24,096 tokens a 144 KiB equivale a 3.31 GiB. Divida o pool pelo contexto que um usuário mantém, prompt mais saída, para obter quantos usuários cabem. Um cache FP8 reduz os bytes pela metade: para o modelo 30B cada token ocupou 49,152 bytes em vez de 98,304, e junto com pesos FP8 o pool da GB10 cresceu de 227,243 para 1,083,008 tokens.

### Onde ler isso

O vLLM imprime `Available KV cache memory` e `GPU KV cache size` com a concorrência máxima no comprimento total. O SGLang imprime `bytes_per_slot` ou a linha `KV Cache is allocated` com a contagem de tokens, e `max_total_num_tokens` é o resultado de todo o cálculo. Verifique se o número calculado e o log concordam antes de planejar.

## Follow-ups

- **Level 2:** Qwen3-0.6B tem 28 camadas e 8 cabeças KV com tamanho de cabeça 128. Quanto custa um token e o que o log disse? Expected: 2 x 28 x 8 x 128 x 2 bytes, 114,688 bytes ou 112 KiB; o log de inicialização imprimiu bytes_per_slot=114688, então a fórmula e o log concordam até o último byte.
- **Level 3:** Um modelo denso de 70B com 80 camadas e 8 cabeças KV é dividido entre 8 GPUs por tensor parallelism. O que cada GPU armazena por token? Expected: 320 KiB no total e 40 KiB em cada GPU, porque o tensor parallelism divide as cabeças KV entre os ranks.
- **Level 4:** Por que a mesma divisão não ajuda um modelo com latent attention? Expected: essa atenção armazena um latente comprimido por token, cerca de 68.6 KiB para o modelo de 61 camadas, que não pode ser dividido entre cabeças; cada rank armazena o latente completo, então oito GPUs mantêm oito cópias e não adicionam tokens.

## Wrong answers

- "Um modelo maior sempre precisa de mais KV cache por token." A contagem de camadas e as cabeças KV decidem o custo; o modelo de especialistas de 30B mantém 96 KiB por token contra 144 KiB do modelo denso de 8B.
- "Um modelo pequeno precisa de um cache pequeno." Qwen3-0.6B mantém 112 KiB por token, quase tanto quanto um modelo 8B, porque tem 28 camadas e 8 cabeças KV.
- "Tensor parallelism sempre adiciona capacidade de KV." Ele divide as cabeças KV de um modelo grouped-query, mas um modelo com latent attention armazena o latente completo em cada rank, então mais ranks não adicionam tokens.
- "Conte os pesos e subtraia da placa para obter o cache." O motor também mantém um perfil de inicialização e memória de grafo; leia a memória KV disponível e o tamanho do pool no log de inicialização, depois divida pelos bytes por token.

## Taught in

[Count the memory before you pick a GPU](../../../manuals/vllm-101/sections/2-1-count-the-memory-before-you-pick-a-gpu.md) e [The KV pool and bytes per token](../../../manuals/sglang-101/sections/3-1-kv-bytes-per-token-and-the-kv-pool.md) derivam a fórmula e a conferem contra os logs, e [a seção de quantização do SGLang](../../../manuals/sglang-101/sections/4-3-quantization.md) reduz isso pela metade com FP8.
