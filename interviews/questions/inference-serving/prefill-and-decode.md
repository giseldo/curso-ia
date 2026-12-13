---
id: prefill-and-decode
title: As duas fases de uma requisição
card: inference-serving
kind: concept
level: 1
roles: [inference-engineer, applied-ai-engineer]
rounds: [screen, ml-breadth]
tags: [prefill, decode, ttft, tpot, itl]
minutes: 6
lessons: [phases/17-infrastructure-and-production/04-vllm-serving-internals]
manuals: [vllm-101#s-understand-what-happens-to-your-request]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Um usuário envia uma requisição de chat para um motor de serving e a resposta volta em streaming, devagar no início e depois palavra por palavra. Descreva o que a GPU faz desde o momento em que a requisição chega até o último token. Nomeie as fases e cite os números que você colocaria em um dashboard para cada uma delas.

## Short answer

Uma requisição tem duas fases. O prefill lê o prompt inteiro em um passo e grava suas keys e values no KV cache, então a GPU fica ocupada com matemática. O decode então escreve um token por requisição por passo, e cada passo lê todos os pesos para fazer isso, então a GPU espera pela memória. Quatro números as medem: TTFT para a espera antes do primeiro token, TPOT e ITL para o fluxo, e tokens de saída por segundo para o servidor inteiro.

## Full answer

### Prefill

O prefill processa muitos tokens de prompt em um passo. As keys e values de cada token do prompt vão para o KV cache. O passo faz muita matemática para cada byte que lê, então é limitado por cômputo. Um prompt longo atrasa o primeiro token.

### Decode

O decode gera um novo token para cada requisição em execução a cada passo. O passo lê todos os pesos do modelo uma vez para fazer isso, qualquer que seja o batch size. O passo move muitos bytes para pouca matemática, então é limitado por memória. É por isso que um batch maior é quase de graça por passo em um modelo denso: os pesos são lidos uma vez para todas as requisições no passo.

### Os quatro números

| Número | O que mede | Quem sente |
|---|---|---|
| TTFT | a espera da requisição até o primeiro token, em sua maioria tempo de fila e prefill | quem espera a resposta começar |
| TPOT | o tempo médio entre tokens após o primeiro | quem lê uma resposta longa |
| ITL | cada intervalo entre dois tokens; seu P99 mostra as piores travadas | quem vê o fluxo parar e retomar |
| Throughput | tokens de saída por segundo para todos os usuários juntos | quem paga pela GPU |

Reporte os quatro juntos. Um número de throughput sozinho esconde a latência que os usuários sentem.

### O que a carga faz com eles

O manual mediu Qwen/Qwen3-30B-A3B com vLLM 0.31.0 de um usuário até 64 usuários ao mesmo tempo:

| Usuários ao mesmo tempo | TTFT mediano | TPOT mediano | Tokens de saída por segundo |
|---|---|---|---|
| 1 | 257 ms | 32.3 ms | 29.5 |
| 64 | 965 ms | 243.8 ms | 239.3 |

Com 64 usuários o servidor escreveu cerca de oito vezes mais tokens por segundo. Cada usuário esperou quase quatro vezes mais pelo primeiro token, e cada token levou cerca de 7.5 vezes mais tempo. Um servidor ocupado é mais barato por token e mais lento para cada usuário. Toda escolha de ajuste move um desses quatro números e custa outro.

### Um escalonador, não dois estágios

O motor não roda as duas fases como estágios separados. No vLLM, cada passo do escalonador tem um orçamento de tokens. Requisições em execução pegam seu próximo token de decode primeiro. O resto do orçamento vai para tokens de prompt, em blocos. Um prefill é apenas uma requisição com muitos tokens ainda a calcular.

## Follow-ups

- **Level 1:** Qual dos quatro números mais afeta quem acompanha uma saída extensa? Expected: TPOT, o intervalo médio entre tokens, junto com o ITL P99 para as piores travadas.
- **Level 2:** Por que o decode é limitado por memória e o prefill por matemática? Expected: um passo de decode lê cada peso para gerar um token por requisição, então os bytes movidos dominam; um passo de prefill processa centenas de tokens de prompt por passo, então a matemática por byte é alta.
- **Level 3:** Na execução do manual, 64 usuários obtiveram cerca de oito vezes a saída de um usuário. Por que o custo por token e a espera por usuário se movem em direções opostas? Expected: cada passo de decode lê os pesos uma vez para todas as requisições em execução, então mais requisições compartilham uma leitura; cada requisição então espera por um passo mais longo.
- **Level 4:** A lição descreve uma fase de prefill e uma fase de decode. O que o escalonador do vLLM tem em vez disso? Expected: uma cota compartilhada de tokens por passo; requisições em execução pegam seu próximo token primeiro e blocos de prompt preenchem o resto, então um prefill é uma requisição com muitos tokens ainda a calcular.

## Wrong answers

- "Throughput é o número para otimizar, e o resto vem atrás." Throughput é pelo que o dono da GPU paga; os usuários sentem o TTFT e os intervalos entre tokens, e em 64 usuários o servidor do manual escreveu oito vezes mais tokens enquanto cada usuário esperou cerca de 7.5 vezes mais por token.
- "Prefill e decode rodam como dois estágios separados dentro do motor." O escalonador do vLLM usa uma cota compartilhada de tokens por passo; requisições em execução recebem um token de decode primeiro e blocos de prompt preenchem o resto, então as duas fases se misturam em um passo.
- "TPOT e ITL são o mesmo número." TPOT é o tempo médio por token de saída para uma requisição; ITL é cada intervalo entre dois tokens, e seu P99 mostra as travadas que a média esconde.

## Taught in

O fluxo da requisição está na [seção do vLLM 101 sobre o que acontece com sua requisição](../../../manuals/vllm-101/sections/1-3-understand-what-happens-to-your-request.md) e na [lição de internos do motor de serving](../../../phases/17-infrastructure-and-production/04-vllm-serving-internals/docs/en.md).
