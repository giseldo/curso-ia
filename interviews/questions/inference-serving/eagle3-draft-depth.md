---
id: eagle3-draft-depth
title: Escolha a profundidade do rascunho EAGLE3 por concorrência
card: inference-serving
kind: tradeoff
level: 3
roles: [inference-engineer]
rounds: [design-review, ml-depth]
tags: [speculative-decoding, eagle3, draft-depth, concurrency, clock]
minutes: 10
lessons: []
manuals: [vllm-101#s-speed-up-decode-with-eagle3]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Você ativa um rascunho EAGLE3 para Qwen/Qwen3-8B em uma L4 e precisa definir `num_speculative_tokens`. A configuração do rascunho sugere um valor, mas você quer defini-lo por conta própria. Como você escolhe e como o valor certo muda com o número de usuários?

## Short answer

Defina a profundidade por conta própria e faça a varredura na sua concorrência real, porque a profundidade que compensa cai conforme mais usuários dividem cada passo. Na nossa L4 com clock travado com 32 usuários, profundidade 3 deu 333.6 tokens de saída por segundo contra 208.8 sem especulação, e profundidade 5 recuou para 289.5, então os palpites extras custaram mais do que retornaram. Com um usuário as profundidades 3 e 5 empataram, então comece em 3 e mude apenas com medição.

## Full answer

### Por que a profundidade importa

Um rascunho mais profundo pode entregar mais tokens por passo do alvo, mas cada palpite também custa trabalho na checagem. Com um usuário a GPU tem cômputo sobrando em cada passo, então palpites extras são quase de graça. Com muitos usuários cada passo já está cheio, e palpites errados tomam cômputo de tokens reais.

### A varredura

Profundidades 1, 3 e 5 contra sem especulação, com o clock travado em 900 MHz, 512 tokens de entrada e 128 de saída, duas seeds cada:

| Usuários | Config | TPOT mediano | Output tok/s | Clock SM mediano |
|---|---|---|---|---|
| 32 | no speculation | 119.9 ms | 208.8 | 881 MHz |
| 32 | depth 1 | 100.4 ms | 271.1 | 900 MHz |
| 32 | depth 3 | 77.8 ms | 333.6 | 900 MHz |
| 32 | depth 5 | 83.7 ms | 289.5 | 885 MHz |
| 1 | depth 1 | 39.4 ms | 22.4 | 900 MHz |
| 1 | depth 3 | 27.8 ms | 31.3 | 900 MHz |
| 1 | depth 5 | 26.2 ms | 31.7 | 900 MHz |

Em 32 usuários a profundidade 3 deu 1.6 vezes a saída sem especulação, e sua faixa de seeds não sobrepôs nenhuma outra configuração. Com um usuário a profundidade 3 reduziu o tempo por token de 39.4 para 27.8 ms contra a profundidade 1, e a profundidade 5 foi igual dentro das seeds. A execução sem especulação com um usuário caiu para 210 MHz, abaixo da trava, então o manual não a compara.

### O fluxo fica mais irregular

O TPOT mediano caiu, mas os intervalos entre grupos de tokens cresceram. Em 32 usuários o ITL mediano subiu de 84 ms sem especulação para 133 ms na profundidade 3. Cada passo agora envia vários tokens de uma vez, então o fluxo chega em grupos maiores e menos frequentes.

### Os limites do resultado

O ganho vale para prompts aleatórios e saídas de 128 tokens. Outras equipes descobriram que prompts sintéticos superestimam o ganho em prompts reais e que a melhor profundidade muda com o batch size. Um estudo viu o comprimento de aceitação cair de cerca de 3.7 para cerca de 1.5 em respostas que chegavam perto de 20,000 tokens. O próprio teste do manual até 4,096 tokens não viu uma queda contínua; a aceitação ficou perto de 2.1 a 2.8 tokens por passo. Portanto teste em suas próprias respostas longas antes de confiar no ganho.

### Trave o clock antes de comparar

As primeiras execuções de EAGLE3 não tinham trava. Com um usuário a execução sem especulação rodou a 210 MHz e a execução EAGLE3 perto de 1,400 MHz. Uma diferença desse tamanho esconde o efeito da especulação, então essas execuções foram descartadas. Trave o clock SM com a ferramenta do driver antes de uma comparação e libere depois, e compare duas execuções apenas no mesmo clock.

### Escolha

- Comece em 3 para Qwen3-8B com esse rascunho. Ele deu a melhor saída em 32 usuários e empatou em um.
- Para um servidor ocupado, faça a varredura da profundidade no seu próprio modelo; profundidade 5 perdeu saída em 32 usuários aqui.
- Se a carga muda muito ao longo do dia, o vLLM pode definir a profundidade por batch size com `num_speculative_tokens_per_batch_size`. O manual não testou isso.
- Leia os dois contadores, `spec_decode_num_draft_tokens` e `spec_decode_num_accepted_tokens`, e divida; leia o ITL P99 e o TTFT P99, não apenas a mediana.

## Follow-ups

- **Level 3:** Por que a profundidade 5 perdeu para a profundidade 3 em 32 usuários mas empatou com um usuário? Expected: com um usuário o passo tem cômputo sobrando, então mais dois palpites são quase de graça; em 32 usuários o passo está cheio, e cada palpite rejeitado toma cômputo de tokens reais.
- **Level 3:** O tempo mediano por token caiu e os usuários ainda disseram que o fluxo parecia irregular. Por quê? Expected: cada passo agora envia vários tokens de uma vez, então os tokens chegam em grupos maiores e menos frequentes; o ITL mediano subiu de 84 para 133 ms na profundidade 3 com 32 usuários.
- **Level 4:** Sua carga oscila de 2 usuários à noite para 32 de dia. O que você configura? Expected: faça a varredura da profundidade nas duas cargas, porque a profundidade que compensa cai com o batch; o vLLM pode definir a profundidade por batch size, o que o manual não testou, então meça antes de confiar.

## Wrong answers

- "Mais profundo é melhor, porque mais palpites significam mais tokens por passo." Em 32 usuários a profundidade 5 deu 289.5 tokens por segundo contra 333.6 na profundidade 3; os palpites extras custaram mais cômputo do que retornaram.
- "Deixe a profundidade de fora e deixe a configuração do rascunho decidir." Então você não sabe o que roda; defina você mesmo para que o número no comando seja o número que você mediu.
- "Compare a especulação com a linha de base com um usuário e publique a razão." A linha de base de um usuário rodou a 210 MHz enquanto a execução EAGLE3 rodou perto de 1,400 MHz, então a razão mediu o clock; compare no mesmo clock e na concorrência que você atende.
- "O ganho no dataset aleatório se transfere para o chat." Prompts sintéticos superestimam o ganho e a aceitação pode cair em respostas longas; meça a aceitação no seu próprio tráfego com comprimentos de saída reais e sem ignore-eos.

## Taught in

[Acelere o decode com EAGLE3](../../../manuals/vllm-101/sections/4-1-speed-up-decode-with-eagle3.md) traz a varredura de profundidade, as tabelas de aceitação e a regra do clock.
