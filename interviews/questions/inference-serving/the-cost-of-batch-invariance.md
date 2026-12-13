---
id: the-cost-of-batch-invariance
title: O que o determinismo custa a um servidor em produção
card: inference-serving
kind: tradeoff
level: 3
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [design-review, ml-depth]
tags: [batch-invariance, determinism, throughput, prefix-cache, evaluation]
minutes: 10
lessons: []
manuals: [vllm-101#s-get-reproducible-outputs, sglang-101#s-deterministic-inference-and-logprobs]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Sua equipe de avaliação quer saídas bit a bit idênticas no servidor ao vivo e pede para você habilitar invariância a batch para todo o tráfego. O que isso muda, quanto custa e o que você diria?

## Short answer

O modo substitui os kernels que dividem suas somas pelo batch size por kernels que mantêm uma única ordem de redução, então uma requisição gera os mesmos logits sozinha e em um batch. Isso custa velocidade, mais ainda em baixa concorrência: na nossa L4 o modelo pequeno pagou 2.4 vezes o tempo por token com um usuário e 1.4 vezes em 32, e Qwen3-8B pagou 1.4 vezes em 8 usuários com 27 por cento menos saída. Eu ligaria para servidores de avaliação e rollout e deixaria desligado para tráfego de produção, depois de medir o custo na concorrência que servimos, porque no SGLang com o backend padrão ele também desliga o prefix caching.

## Full answer

### O que o modo altera

No vLLM, `VLLM_BATCH_INVARIANT=1` precisa de uma GPU de capacidade computacional 8.0 ou superior, o que inclui a L4 e o GB10, e desliga recursos de velocidade que mudam a ordem das somas, como all-reduce customizado com paralelismo de tensor. Na versão 0.31.0 está em beta.

No SGLang, `--enable-deterministic-inference` substitui a multiplicação de matrizes, a log-softmax, a média, a RMS norm e a multiplicação em batch por kernels invariantes a batch, força o backend de amostragem simples, define o all-reduce como uma árvore para que somas de paralelismo de tensor somem em ordem fixa, aceita apenas alguns backends de atenção, desliga o radix cache a menos que o backend o suporte e dá a toda requisição sem `sampling_seed` a seed 42. A regra do cache importa mais: com o backend padrão no GB10 o log disse que o radix cache não é compatível, então todo prefixo repetido pagou seu prefill completo de novo. Na L4 o modo escolheu um backend diferente que mantém o cache ligado.

### O que o manual mediu

vLLM na L4 com o clock travado em 900 MHz, Qwen3-0.6B, execuções na ordem padrão, batch-invariant, padrão novamente, duas seeds cada com reset de cache antes de cada execução:

| Usuários | TPOT mediano, padrão / batch-invariant | Output tok/s, padrão / batch-invariant |
|---|---|---|
| 1 | 6.9 / 16.9 ms (2.4x) | 140.6 / 58.7 (58% lower) |
| 8 | 9.9 / 18.2 ms (1.8x) | 755 / 420 (44% lower) |
| 32 | 18.8 / 25.9 ms (1.4x) | 1,565 / 1,154 (26% lower) |

Em Qwen3-8B com 8 usuários o tempo por token ficou 1.4 vezes maior e a saída 27 por cento menor; em 32 usuários 1.3 vezes e 23 por cento. O custo relativo caiu conforme mais usuários dividiam cada passo, e foi maior no modelo pequeno.

SGLang no GB10 com Qwen3-30B-A3B, uma execução por servidor na concorrência 8: a saída caiu de 78.92 para 64.83 tokens por segundo, 18 por cento, e o tempo mediano por token subiu de 97.30 para 117.43 ms. O radix cache estava desligado naquela execução, então uma carga com prefixos compartilhados paga mais do que esse número mostra.

### O que outras equipes mediram

Uma publicação sobre não determinismo rodou 1,000 requisições Qwen3-8B no vLLM em 26 s por padrão, 55 s com kernels invariantes a batch e 42 s com um kernel de atenção melhor. Um estudo de 2026 mediu kernels invariantes a batch em mais de duas vezes a latência e até 74 por cento menos throughput. Um estudo de verificação descobriu que os modos de ambos os motores geraram logits diferentes sob algumas mudanças de execução, como fatiamento de prompt e reuso de KV cache. O manual não mediu isso por conta própria.

### O que o modo não cobre

Na 0.31.0 um modelo vLLM que escolhe seu próprio backend de atenção pula a checagem, então sua saída ainda pode depender do batch; a próxima versão verifica cada camada de atenção, e uma correção para modelos de especialistas com paralelismo de dados, tensor e especialistas sob compilação não está nela. No SGLang um modelo híbrido state-space foi reportado como não invariante a batch, algumas arquiteturas mais novas ainda não são suportadas, um kernel de janela deslizante deu várias saídas greedy em modo de prefixo com a issue ainda aberta, e um algoritmo especulativo deu texto diferente após um reinício porque o autotuning de kernels escolheu táticas diferentes a cada início.

### O que eu diria

Use o modo onde bits idênticos são o produto: rollouts de reinforcement learning e avaliações que precisam reproduzir. Mantenha o tráfego de produção nos kernels padrão, onde prefix caching e kernels mais rápidos valem mais do que bits idênticos. Meça o custo na concorrência que você atende, não em um único ponto, e teste a configuração exata: modelo, backend de atenção, layout paralelo, tamanho de bloco e configuração de cache. Limpe o cache entre duas execuções que você compara e mantenha o dtype igual.

## Follow-ups

- **Level 3:** Por que o custo relativo encolheu em concorrência maior? Expected: os kernels invariantes abrem mão das divisões rápidas que uma GPU ociosa usaria, e essa perda é uma parcela maior de um passo pequeno; com mais linhas por passo a ordem fixa custa uma parcela menor, 1.4 vezes em 32 usuários contra 2.4 em um.
- **Level 3:** No SGLang os 18 por cento subestimam o custo para uma carga de chat. Por quê? Expected: com o backend de atenção padrão o modo determinístico desliga o radix cache, então todo prefixo repetido paga seu prefill completo de novo; escolha um backend que mantenha o cache onde a GPU suportar.
- **Level 4:** Dois servidores ambos rodam o modo e ainda dão texto greedy diferente para um prompt. Cite três causas. Expected: hardware ou versão do motor diferentes; um caminho de modelo que o modo não cobre, como uma camada de atenção que escolhe seu próprio backend ou uma camada híbrida state-space; e autotuning de kernels que escolheu táticas diferentes a cada início.

## Wrong answers

- "O modo não tem custo quando a GPU está ociosa." O custo é maior em baixa concorrência, 2.4 vezes o tempo por token com um usuário no modelo pequeno, porque os kernels invariantes abrem mão das divisões rápidas que uma GPU ociosa usaria.
- "Ligue para produção, porque correção vem primeiro." O tráfego de produção ganha mais com prefix caching e kernels rápidos do que com bits idênticos; a posição do manual é usar o modo para rollouts e avaliações e medir o custo na concorrência que você atende.
- "A flag cobre todo modelo." Na 0.31.0 um modelo que escolhe seu próprio backend de atenção pula a checagem, camadas híbridas state-space não são cobertas e uma correção para modelos de especialistas sob compilação fica para a próxima versão; teste a configuração exata.
- "A seed 42 torna requisições amostradas reproduzíveis." Ela faz toda requisição sem sampling_seed sortear os mesmos números aleatórios, o que é reproduzível e também idêntico entre usuários; defina um sampling_seed por requisição que precise reproduzir.

## Taught in

[Obtenha saídas reproduzíveis](../../../manuals/vllm-101/sections/3-8-get-reproducible-outputs.md) mede o custo na L4, e [a seção de inferência determinística do SGLang](../../../manuals/sglang-101/sections/4-6-deterministic-inference-and-logprobs.md) lista o que a flag altera.
