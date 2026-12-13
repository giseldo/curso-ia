---
id: token-budget-at-low-load
title: Um orçamento maior de tokens em carga baixa
card: inference-serving
kind: tradeoff
level: 3
roles: [inference-engineer]
rounds: [design-review, ml-depth]
tags: [token-budget, chunked-prefill, p99-itl, ttft]
minutes: 10
lessons: []
manuals: [vllm-101#s-keep-long-prompts-from-stalling-short-ones]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Um colega propõe `--max-num-batched-tokens 16384` para que prompts longos recebam seu primeiro token mais cedo. O servidor roda um modelo com camadas mixture-of-experts em uma placa. As requisições chegam a cerca de meia requisição por segundo, com prompts entre 1,024 e 4,096 tokens. O que você espera que mude e o que mediria antes de aceitar a mudança?

## Short answer

Um orçamento maior permite que um prompt longo termine seu prefill em menos passos, mas cada um desses passos leva mais tempo, e todo fluxo em execução espera por ele. Em carga baixa espero menor tempo até o primeiro token e um ITL P99 pior, e mediria ambos com várias seeds na taxa real de requisições. No nosso GB10 a 0.5 requisições por segundo, 16,384 elevou o ITL P99 de 574 para 798 ms, enquanto o ganho de primeiro token não superou a dispersão das seeds.

## Full answer

### O que o manual mediu

Orçamentos de 2,048 e 16,384 tokens no GB10 com Qwen3-30B-A3B, requisições a uma taxa fixa, três seeds por ponto, cada requisição pedindo de 64 a 256 tokens:

| Requisições por segundo | Orçamento | TTFT mediano | TPOT mediano | ITL P99 |
|---|---|---|---|---|
| 0.5 | 2,048 | 1,145 ms | 149.3 ms | 574 ms |
| 0.5 | 16,384 | 906 ms | 139.4 ms | 798 ms |
| 1 | 2,048 | 454 ms | 156.5 ms | 405 ms |
| 1 | 16,384 | 477 ms | 156.9 ms | 395 ms |
| 2 | 2,048 | 560 ms | 205.5 ms | 587 ms |
| 2 | 16,384 | 595 ms | 205.1 ms | 586 ms |

A 0.5 requisições por segundo o orçamento maior elevou o ITL P99 em 39 por cento, e as faixas de seeds não se sobrepuseram. O primeiro token veio mais cedo, mas as faixas de seeds do primeiro token se sobrepuseram. Portanto o custo é claro e o ganho não está confirmado. A 1 e 2 requisições por segundo os dois orçamentos deram os mesmos números dentro das faixas de seeds. Todas as execuções mantiveram clock mediano de 2,398 a 2,411 MHz, então o clock não explica nenhuma linha.

### Por que o efeito desaparece com a taxa

Em uma taxa mais alta mais requisições dividem cada passo. Um prompt longo então preenche uma fatia menor do orçamento, e como ele é fatiado importa menos. O resultado é restrito: dois orçamentos, três taxas baixas, um modelo, uma máquina. O artigo P-PAS descobriu que nenhum orçamento fixo único era o melhor em toda carga: um orçamento grande venceu sob baixa pressão de prefill, um pequeno quando vários prefills competiam com fluxos em execução.

### Um resultado em aberto

O primeiro token mediano a 0.5 requisições por segundo foi mais lento do que a 1 requisição por segundo para ambos os orçamentos. Todas as três seeds em 0.5 ficaram acima de 900 ms com o orçamento de 2,048, e todas as três em 1 ficaram abaixo de 600 ms. Uma seed lenta não explica isso. O manual não encontrou a causa e registra o fato.

### Como decidir

1. Leia o orçamento que seu servidor usa. A execução sem flag bateu com 2,048 nessa máquina.
2. Se o ITL P99 estiver alto demais e chegarem prompts longos, reduza o orçamento.
3. Se o primeiro token de prompts longos estiver lento demais e o ITL P99 tiver folga, aumente-o.
4. Meça na sua taxa real de requisições, e novamente quando sua carga mudar.

`--long-prefill-token-threshold` limita os tokens que um prompt longo recebe em um passo quando outras requisições esperam. Ele vem desligado por padrão e o manual não o testou.

## Follow-ups

- **Level 3:** Nas duas taxas mais altas os orçamentos empataram. Por que a diferença some conforme a taxa sobe? Expected: mais requisições dividem cada passo, então um prompt longo preenche uma fatia menor do orçamento e seu fatiamento importa menos.
- **Level 3:** Ambos os orçamentos deram um primeiro token mais tardio na menor taxa do que na taxa seguinte. Como você reporta isso? Expected: todas as três seeds concordaram, então não é uma seed lenta; a causa não foi encontrada, então permanece um resultado em aberto e nenhuma regra é construída sobre ele.
- **Level 4:** Existe um orçamento que vence em toda carga? Expected: não; um orçamento grande vence quando a pressão de prefill é baixa e um pequeno quando vários prefills competem com fluxos, então o valor precisa se mover com a carga.

## Wrong answers

- "Um orçamento maior é de graça porque a GPU tem cômputo sobrando em carga baixa." Cada passo com um bloco maior leva mais tempo e todo fluxo em execução espera por ele; o ITL P99 subiu 39 por cento a 0.5 requisições por segundo.
- "Defina o orçamento uma vez pelo tamanho da GPU e deixe." O melhor valor se moveu com a taxa de requisições nessas execuções, então meça na sua taxa real e novamente quando a carga mudar.
- "A queda de 1,145 para 906 ms prova o ganho de primeiro token." As faixas de seeds do primeiro token se sobrepuseram, então o custo está confirmado e o ganho não.

## Taught in

[Evite que prompts longos travem os curtos](../../../manuals/vllm-101/sections/3-3-keep-long-prompts-from-stalling-short-ones.md) traz as seis linhas medidas e a ordem de ajuste.
