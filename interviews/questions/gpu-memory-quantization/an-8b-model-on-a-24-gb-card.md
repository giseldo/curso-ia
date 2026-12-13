---
id: an-8b-model-on-a-24-gb-card
title: Por que um modelo 8B falha ao iniciar em uma placa de 24 GB
card: gpu-memory-quantization
kind: estimate
level: 2
roles: [inference-engineer, applied-ai-engineer]
rounds: [screen, debugging]
tags: [max-model-len, kv-pool, startup, l4, fp8]
minutes: 8
lessons: []
manuals: [vllm-101#s-serve-long-contexts-and-hybrid-models, vllm-101#s-count-the-memory-before-you-pick-a-gpu, sglang-101#s-quantization]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Seu colega inicia Qwen/Qwen3-8B em BF16 em uma L4 sem flags, e a inicialização falha com um erro sobre o KV cache e --max-model-len. O mesmo comando funciona em uma placa maior. Explique a falha com números e diga o que você configura.

## Short answer

A configuração do modelo define um contexto de 40,960 tokens, e o vLLM assume esse valor como comprimento máximo quando você não define nenhum. A 144 KiB por token, uma requisição nesse comprimento precisa de 5.6 GiB de KV cache, e em uma placa de 24 GB os 16.4 GB de pesos podem deixar menos do que isso livre, fazendo a verificação inicial falhar antes mesmo de imprimir a linha do pool. Defina `--max-model-len` para o maior prompt mais resposta que seus usuários enviam; o pool mantém o mesmo tamanho, e o limite apenas impede que uma única requisição ocupe tudo.

## Full answer

### A aritmética

Os pesos do Qwen3-8B em BF16 ocupam 16.4 GB. O SGLang mediu o carregamento na mesma placa em 15.28 GB e ficou com 6.59 GB livres, a partir dos quais dimensionou um pool de 24,094 tokens, 1.65 GB para as chaves e 1.65 GB para os valores, a uma fração de memória de 0.85. Um pool desse tamanho comporta cerca de 3.31 GiB. Uma requisição no comprimento padrão de 40,960 tokens precisa de 40,960 vezes 144 KiB, o que dá 5.6 GiB, mais do que todo o pool. O vLLM verifica se pelo menos uma requisição no comprimento máximo cabe, então a inicialização é interrompida.

### Defina o comprimento de propósito

Defina `--max-model-len` para o maior prompt mais resposta que seus usuários enviam. O tamanho do pool permanece o mesmo. Um limite menor apenas impede que uma requisição reivindique todo o pool e permite que a verificação de inicialização passe. A linha do pool então imprime a concorrência máxima nesse comprimento: na L4 ela exibiu `GPU KV cache size: 24,096 tokens, Maximum concurrency for 8,192 tokens per request: 2.94x`. Requisições reais ocupam menos que o limite, então cabem mais delas: cerca de 37 usuários com 512 tokens de prompt e 128 tokens de saída cada.

### Verifique o comprimento após uma atualização

Alguns modelos estendem seu contexto com um método de escalonamento. Na versão 0.30.0, o vLLM mudou como lê esse método, e para alguns modelos o comprimento que o vLLM derivava da configuração ficou menor; as notas de lançamento citam um modelo que caiu de 131,072 para 32,768 tokens. Após uma atualização, leia o comprimento derivado no log de inicialização e defina o comprimento manualmente se ele mudou.

### Outras formas de abrir espaço

O checkpoint FP8 do mesmo modelo carregou 8.81 GB de pesos na L4 e deixou 13.06 GB livres. Com um cache FP8 também, o pool foi de 142,369 tokens contra 24,094. Uma fração de memória definida muito baixa tem o efeito oposto: em 0.74, o pool BF16 foi de 6,559 tokens, e quatro prompts compartilhados de 2,048 tokens não cabiam mais juntos.

### Verifique a configuração

A linha do pool só é impressa quando a inicialização tem sucesso. Se a inicialização parar com o erro sobre o cache e o comprimento máximo, reduza `--max-model-len` até que a linha do pool seja impressa, leia sua concorrência e compare-a com os usuários que você planeja atender em comprimento total.

## Follow-ups

- **Level 2:** Reduzir o comprimento máximo do modelo permite atender mais usuários? Expected: não; o pool mantém o mesmo tamanho, e o limite apenas impede que uma requisição ocupe tudo e permite que a verificação inicial passe; mais usuários exigem um pool maior, vindo de cache FP8, pesos FP8 ou uma placa maior.
- **Level 3:** O mesmo modelo iniciou no mês passado e falha após uma atualização com as mesmas flags. O que você verifica? Expected: o comprimento de contexto derivado no log de inicialização; uma versão mudou como o método de escalonamento é lido e encurtou o comprimento de um modelo de 131,072 para 32,768, e uma mudança no sentido inverso pode fazer a verificação falhar, portanto defina o comprimento manualmente.
- **Level 4:** Estime o pool quando o checkpoint FP8 substitui o BF16 na mesma placa e o cache também é FP8. Expected: os pesos caem para 8.81 GB e deixam 13.06 GB livres, e cada token ocupa metade dos bytes, de modo que o pool subiu de 24,094 para 142,369 tokens na execução do manual.

## Wrong answers

- "A placa é pequena demais para um modelo 8B." Os pesos cabem com cerca de 6.59 GB de sobra; a verificação falha porque uma requisição no comprimento padrão de 40,960 tokens precisa de 5.6 GiB de cache, então defina o comprimento para o que seus usuários enviam.
- "Aumente a fração de memória para fazê-lo iniciar." A diferença entre 5.6 GiB e o espaço restante é maior do que um ajuste na fração consegue fechar nessa placa; o comprimento é a alavanca, e uma fração alta demais não deixa espaço para as ativações.
- "Reduza o comprimento máximo para caber mais usuários." Isso faz a inicialização passar, mas não cabe mais usuários; o tamanho do pool não muda com o limite.
- "O pool KV é dimensionado a partir dos pesos." Ele é dimensionado a partir do que sobra após os pesos e o perfil de inicialização, então leia a linha de memória KV disponível, não a contagem de parâmetros.

## Taught in

[Serve long contexts and hybrid models](../../../manuals/vllm-101/sections/2-6-serve-long-contexts-and-hybrid-models.md) explica a verificação de comprimento, [Count the memory before you pick a GPU](../../../manuals/vllm-101/sections/2-1-count-the-memory-before-you-pick-a-gpu.md) dimensiona o pool, e [a seção de quantização do SGLang](../../../manuals/sglang-101/sections/4-3-quantization.md) mostra as linhas de inicialização da mesma placa.
