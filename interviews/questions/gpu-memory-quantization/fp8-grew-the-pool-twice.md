---
id: fp8-grew-the-pool-twice
title: Por que FP8 aumentou o pool 4.77 vezes e não 2
card: gpu-memory-quantization
kind: estimate
level: 3
roles: [inference-engineer]
rounds: [ml-depth, system-design]
tags: [fp8, kv-pool, gb10, weights, capacity]
minutes: 8
lessons: []
manuals: [sglang-101#s-quantization]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Em uma GB10, um servidor BF16 de Qwen/Qwen3-30B-A3B-Instruct-2507 carrega 57.75 GB de pesos e dimensiona um pool KV de 227,243 tokens. Você muda para o checkpoint FP8 e adiciona `--kv-cache-dtype fp8_e4m3` na mesma fração de memória. Estime o novo pool e explique por que ele não é simplesmente o dobro do antigo.

## Short answer

Dois efeitos se multiplicam. Os pesos FP8 caíram para 29.75 GB e liberaram 28.00 GB, que a fração entregou ao pool, fazendo o pool crescer de 20.80 GB para 49.58 GB nas unidades do log; e cada token ocupou metade dos bytes, 49,152 em vez de 98,304 para 48 camadas com 4 cabeças KV de tamanho 128. O pool passou de 227,243 para 1,083,008 tokens, 4.77 vezes mais, e o tempo de carregamento caiu de 323.61 s para 152.29 s.

## Full answer

### Os dois logs de inicialização

O servidor BF16 carregou os pesos em 323.61 s com uso de memória de 57.75 GB e alocou um cache de 227,243 tokens, 20.80 GB nas unidades do log. O servidor FP8 registrou `Detected fp8 checkpoint`, depois `Using FP8 KV cache but no scaling factors provided. Defaulting to scaling factors of 1.0`, carregou em 152.29 s com 29.75 GB e alocou 1,083,008 tokens, 24.79 GB para as chaves e 24.79 GB para os valores. Ambos usaram `--mem-fraction-static 0.7`, e nenhum recebeu a flag `--quantization`, porque o SGLang lê o método diretamente do checkpoint.

### A aritmética

A fração fixa a fatia para os pesos e o pool juntos. Pesos menores deixam mais dessa fatia para o pool: os pesos liberaram 28.00 GB e o pool cresceu 28.78 GB. Ao mesmo tempo, cada token precisa da metade dos bytes com um cache FP8. Os dois fatores se multiplicam, que é como 227,243 tokens se tornaram 1,083,008. A GB10 tem 121.7 GiB de memória, então o pool BF16 nunca faltou na varredura em malha fechada; na L4, onde os pesos ocupavam a maior parte da placa, o mesmo par aumentou o pool de 24,094 para 142,369 tokens, 5.91 vezes.

### A velocidade também mudou

| Concurrency | BF16 output tok/s | FP8 output tok/s | BF16 median TPOT | FP8 median TPOT |
|---|---|---|---|---|
| 1 | 29.14 | 51.50 | 32.52 ms | 18.41 ms |
| 8 | 74.11 | 137.00 | 102.21 ms | 54.96 ms |
| 32 | 150.66 | 283.19 | 201.91 ms | 104.12 ms |
| 64 | 235.38 | 440.86 | 254.06 ms | 131.78 ms |

O FP8 entregou de 1.73 a 1.88 vezes o throughput em toda concorrência. A decodificação nessa máquina lê os pesos de uma memória com largura de banda modesta, então metade dos bytes de peso gerou quase o dobro da velocidade. Esse é um resultado diferente de um relato de campo usando apenas cache FP8, que foi alguns pontos percentuais mais lento por token e venceu em capacidade.

### As escalas

A segunda linha de log é o aviso. Nenhum arquivo de escala foi fornecido, então toda escala KV é 1.0. O índice de pesos desse checkpoint FP8 lista escalas de pesos e nenhuma escala KV, então escalas de pesos não implicam escalas de cache. Ambos os servidores escreveram os mesmos 12 tokens para um prompt greedy, o que não é uma verificação de acurácia. A verificação GSM8K em 500 questões, executada na L4 com o modelo 8B, gerou intervalos sobrepostos para toda configuração FP8, e esse é o formato de verificação a executar no seu próprio modelo.

## Follow-ups

- **Level 3:** Por que o pool cresceu 4.77 vezes e não 2 vezes? Expected: reduzir os bytes por token pela metade dobra os tokens na mesma memória, e os pesos menores também deram ao pool 28.78 GB a mais de memória; os dois fatores se multiplicam.
- **Level 3:** Por que a razão foi 5.91 na L4 e 4.77 na GB10 para a mesma mudança? Expected: na placa de 24 GB os pesos ocupavam a maior parte da memória, então reduzi-los pela metade mais do que dobrou os bytes do pool; na GB10 os pesos eram uma parcela menor, então a memória liberada importou menos.
- **Level 4:** Ambos os servidores retornaram uma resposta idêntica de 12 tokens para a primeira requisição em temperatura 0. Isso basta como checagem de qualidade? Expected: não, um prompt não prova nada; execute um benchmark como o conjunto GSM8K de 500 questões e compare os intervalos, e leia o aviso de escala, porque esse checkpoint tem escalas de peso e nenhuma escala KV, então o cache rodou com escala 1.0.

## Wrong answers

- "FP8 reduz os bytes pela metade, então o pool dobra." Os pesos também encolheram de 57.75 para 29.75 GB e essa memória foi para o pool, fazendo o pool crescer 4.77 vezes na GB10 e 5.91 vezes na L4.
- "O checkpoint FP8 tem escalas, então o KV cache está calibrado." Seu índice de pesos lista escalas de pesos e nenhuma escala KV; o servidor registrou que usou escala 1.0 para o cache.
- "Passe --quantization fp8 para que o servidor saiba." O SGLang detectou o checkpoint por conta própria, e uma flag que não corresponde ao checkpoint gera erro na inicialização; não passe nenhuma flag para um checkpoint publicado.
- "O ganho de velocidade vem do pool maior." O pool BF16 na GB10 nunca ficou sem espaço; a velocidade veio da metade dos bytes de peso por passo de decodificação em uma memória com largura de banda modesta, de 1.73 a 1.88 vezes em toda concorrência.

## Taught in

[A seção de quantização do SGLang](../../../manuals/sglang-101/sections/4-3-quantization.md) traz ambos os logs de inicialização e a varredura.
