---
id: kv-pool-users-fit
title: Quantos usuários cabem no pool de KV
card: inference-serving
kind: estimate
level: 2
roles: [inference-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, system-design]
tags: [kv-cache, gpu-memory, capacity, max-model-len]
minutes: 10
lessons: [phases/07-transformers-deep-dive/12-kv-cache-flash-attention]
manuals: [vllm-101#s-count-the-memory-before-you-pick-a-gpu]
practice: []
cheatsheet: [serving-engines-compared]
related: [inference-serving/goodput-sets-the-cap]
updated: 2026-11-03
---

Você serve `Qwen/Qwen3-8B` em uma GPU com comprimento máximo de modelo de 8,192 tokens. Na inicialização o servidor imprime uma concorrência máxima de 2.94, e um gerente pergunta se a GPU só consegue atender três usuários por vez. Seus usuários enviam cerca de 512 tokens de prompt e recebem cerca de 128 tokens de volta. Como você responde?

## Short answer

O número da inicialização assume que todo usuário preenche o comprimento máximo inteiro do modelo, e usuários reais ocupam muito menos. Conte os bytes de KV para um token, divida o pool de KV por esse número e depois divida o pool pelo contexto que um usuário realmente ocupa. Na L4 do manual do vLLM, o pool de 24,096 tokens comporta 37 usuários com 640 tokens cada.

## Full answer

### Bytes para um token

Todo token em uma requisição em execução mantém suas keys e values na memória da GPU até a requisição terminar:

```text
KV bytes per token = layers x KV heads x head size x 2 x bytes per value
```

O fator 2 conta a key e o value. `Qwen/Qwen3-8B` tem 36 camadas, 8 cabeças de KV e tamanho de cabeça 128. Em BF16 um valor ocupa 2 bytes, então um token ocupa 144 KiB. As cabeças de KV decidem esse número, não a contagem de parâmetros: `Qwen/Qwen3-30B-A3B-Instruct-2507` tem mais pesos mas ocupa 96 KiB para cada token.

### De bytes para usuários

O servidor entrega ao KV cache a memória que sobra após os pesos e o perfil de inicialização. A linha do pool no log dá o resultado em tokens:

```text
GPU KV cache size: 24,096 tokens, Maximum concurrency for 8,192 tokens per request: 2.94x
```

O 2.94 divide o pool pelos 8,192 tokens completos. Um usuário com 512 tokens de prompt e 128 tokens de saída ocupa 640 tokens ao final da resposta. O mesmo pool comporta 37 desses usuários. Durante a varredura de carga o log mostrou 40 requisições rodando com o cache 99.5 por cento cheio, porque usuários no início da resposta ocupam menos tokens.

### O que mudar se ainda for pequeno demais

1. Reduza o comprimento máximo do modelo para o maior contexto que os usuários enviam. Isso impede que uma única requisição longa tome uma fatia grande do pool. Não adiciona usuários aqui, porque o pool continua o mesmo.
2. Use um KV cache FP8. Ele corta pela metade os bytes por token.
3. Use pesos FP8 para liberar memória para o cache.
4. Use uma GPU com mais memória, ou divida o modelo entre GPUs.

## Follow-ups

- **Level 2:** O que acontece com uma requisição que precisa de mais blocos do que há livres? Expected: ela espera na fila. Uma requisição em execução que precisa de um bloco quando nenhum está livre é interrompida e recalculada depois.
- **Level 2:** Por que o modelo mixture-of-experts usa menos memória de KV por token que o modelo denso? Expected: ele tem menos cabeças de KV, e as cabeças de KV, não os pesos, definem os bytes por token.
- **Level 3:** Como você confere sua conta após uma inicialização? Expected: leia a linha de memória e a linha do pool no log de inicialização e compare com a conta feita a partir da configuração do modelo.
- **Level 3:** Qual é o custo do KV cache FP8? Expected: uma possível perda de qualidade, então meça na sua própria avaliação antes de publicar.

## Wrong answers

- "Divida a memória da GPU pelo tamanho do modelo." Os pesos são apenas uma parte. Os usuários que cabem dependem do pool de KV e do contexto por usuário.
- "A concorrência máxima no log é o limite de usuários." Ela assume que cada usuário preenche o comprimento máximo do modelo, o que usuários reais não fazem.
- "Mais parâmetros sempre significam mais memória de KV por token." Os bytes por token dependem das camadas, das cabeças de KV e do tamanho da cabeça.

## Taught in

A [seção de memória do vLLM 101](../../../manuals/vllm-101/sections/2-1-count-the-memory-before-you-pick-a-gpu.md) conta o pool a partir do log de inicialização, e a [lição de KV cache](../../../phases/07-transformers-deep-dive/12-kv-cache-flash-attention/) constrói o cache.
