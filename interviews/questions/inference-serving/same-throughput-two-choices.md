---
id: same-throughput-two-choices
title: Mesmo throughput, duas escolhas em um pool cheio
card: inference-serving
kind: tradeoff
level: 4
roles: [inference-engineer]
rounds: [design-review, system-design]
tags: [engine-choice, p99-itl, ttft, full-pool, benchmark]
minutes: 12
lessons: []
manuals: [sglang-101#s-reading-other-peoples-benchmarks, vllm-101#s-tune-chat-for-many-users]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Em uma L4 com Qwen/Qwen3-8B e o mesmo pool de 24,096 tokens, uma varredura em loop fechado com 64 usuários dá ao vLLM 241 tokens de saída por segundo e ao SGLang 257, então os motores empatam em throughput. Ainda assim a equipe de chat diz que um deles é inutilizável nessa carga e o outro está ótimo. O que eles estão vendo e qual motor você escolhe para chat?

## Short answer

Eles estão vendo duas escolhas diferentes em um pool cheio. Em 64 usuários o vLLM rodou 40 requisições e manteve 11 esperando com seu pool 99.5 por cento cheio, então seu primeiro token chegou 1.7 vezes mais cedo, 10,953 contra 18,356 ms, mas cada novo prefill dividiu o passo com os decodes em execução e o intervalo P99 entre tokens foi 1,363 ms contra 114 no SGLang, que rodou 37 requisições e manteve 27 esperando. Para chat, leia o ITL P99 ao lado do primeiro token na sua carga real e formato de tráfego, porque os dois motores escolhem lados diferentes dessa troca por padrão, e uma flag no SGLang moveu o lado dele.

## Full answer

### Pools casados, clocks casados

O manual fez três escolhas para que apenas o motor diferisse. O servidor vLLM recebeu `--num-gpu-blocks-override 1506`, 1,506 blocos de 16 tokens, o que dá 24,096 tokens, enquanto o SGLang dimensionou 24,094 tokens por conta própria. Ambos rodaram em uma sessão em uma GPU, toda execução começou a 72 C ou abaixo, e uma execução com clock SM mediano abaixo de 1,000 MHz foi descartada e repetida, até três vezes. O servidor vLLM recebeu `--max-model-len 8192`, no qual toda requisição cabe, e seu problema de compilação do amostrador foi contornado; o benchmark é greedy, então o amostrador não muda a saída.

### O loop fechado

| Concorrência | Output tok/s, SGLang / vLLM | TTFT mediano, SGLang / vLLM | ITL P99, SGLang / vLLM | Clock SM mediano, SGLang / vLLM |
|---|---|---|---|---|
| 1 | 13.84 / 13.51 | 185 / 192 ms | 104 / 105 ms | 1,290 / 1,290 MHz |
| 8 | 112.46 / 112.79 | 170 / 253 ms | 71 / 68 ms | 1,485 / 1,470 MHz |
| 16 | 201.13 / 200.90 | 212 / 289 ms | 81 / 80 ms | 1,470 / 1,425 MHz |
| 32 | 271.28 / 273.93 | 2,871 / 1,813 ms | 102 / 619 ms | 1,320 / 1,275 MHz |
| 64 | 256.62 / 241.39 | 18,356 / 10,953 ms | 114 / 1,363 ms | 1,215 / 1,013 MHz |

Até 32 usuários os motores ficaram dentro de 3 por cento em throughput e dentro de 6 por cento no tempo por token. Abaixo do ponto onde o pool enche, o SGLang entregou o primeiro token mais cedo, 170 contra 253 ms em 8 usuários.

### O que as linhas de estatísticas mostram

Acima desse ponto os motores fizeram escolhas diferentes. O SGLang rodou 37 requisições e manteve 27 esperando, com o pool 92 por cento cheio. O vLLM rodou 40 requisições e manteve 11 esperando, preencheu 99.5 por cento do seu pool e fez prefill de novos prompts a 460 tokens por segundo enquanto fazia isso. Mais requisições começaram, então seu primeiro token veio mais cedo. Cada novo prefill então dividiu o passo com os decodes em execução, então os fluxos travaram. A ressalva do clock pertence à última linha: mesmo após três tentativas as execuções do vLLM em 64 usuários tiveram clock mediano de 1,013 MHz contra 1,215, então parte da diferença de throughput é da placa. A diferença de 12 vezes na cauda entre tokens é grande demais para uma diferença de 17 por cento de clock.

### Uma taxa fixa de chegada

Até 2 requisições por segundo os motores empataram em throughput, o SGLang entregou o primeiro token mais cedo, 284 contra 317 ms em 0.5 por segundo, e o vLLM teve o menor tempo por token, 68 contra 74 ms em 1 por segundo. Em 2 por segundo o vLLM atendeu uma mediana de 1.36 requisições por segundo dentro da meta de latência e o SGLang 0.88, com faixas de seeds sobrepostas. A partir de 4 por segundo ambos ficaram atrás das chegadas, e a mesma escolha de admissão apareceu: o vLLM deu 286.6 contra 257.5 tokens por segundo, 11 por cento a mais, e seu tempo P99 por token foi 187 contra 127 ms.

### Ondas e comprimentos mistos

Com comprimentos de prompt fixos em 16 usuários, as requisições chegam em ondas, e os motores empataram em throughput enquanto o vLLM entregou o primeiro token mais cedo, 1,499 contra 1,775 ms, e o SGLang manteve o fluxo suave, com ITL P99 de 81 contra 502 ms. Com comprimentos mistos o vLLM liderou por padrão: 169.6 contra 159.6 tokens por segundo e ITL P99 de 191 contra 363 ms. Então `--enable-mixed-chunk` no SGLang, que coloca os decodes em execução no batch de prefill, fechou essa diferença para 193 contra 191 ms, ao custo de um ITL P99 pior com comprimentos fixos, de 81 para 203 ms.

### Prompts compartilhados

Com um system prompt compartilhado ambos os caches acertaram, e ambos os motores mantiveram o primeiro token mediano abaixo de 500 ms em todo comprimento compartilhado. Com o cache desligado o SGLang levou 14,706 ms e o vLLM 13,353 em 4,096 tokens compartilhados. O cache é o resultado, não o motor.

### O GB10

No GB10 os dois motores deram a mesma saída em 32 e 64 usuários, e o ITL P99 do vLLM foi cerca de duas vezes maior, 478 contra 220 ms em 32 usuários.

### Como escolher

Nessa placa com prompts únicos a escolha foi principalmente uma decisão de latência, e o formato do tráfego escolheu o vencedor. Quando as requisições chegavam juntas, em um pool cheio ou em ondas, o SGLang protegia o fluxo e o vLLM o primeiro token. Com comprimentos mistos o vLLM liderou por padrão e uma flag removeu a liderança. Decida pelo suporte a modelos, tempo de inicialização e hardware que você tem, depois meça sua própria mistura de comprimentos e leia o ITL P99 ao lado do primeiro token. Compare motores com pools casados e clocks casados, ou não compare.

## Follow-ups

- **Level 3:** Por que o vLLM teve TTFT menor e fluxo pior no mesmo throughput? Expected: ele admitiu mais requisições, 40 contra 37, e preencheu 99.5 por cento do seu pool enquanto fazia prefill de novos prompts a 460 tokens por segundo; cada novo prefill dividiu o passo com os decodes em execução, então os fluxos travaram enquanto os primeiros tokens chegavam mais cedo.
- **Level 4:** Com tamanhos variados de entrada o vLLM liderou no fluxo, e então o SGLang empatou. O que mudou? Expected: a flag mixed-chunk colocou os decodes em execução no batch de prefill, então um novo prompt não parava mais o fluxo; o ITL P99 caiu de 363 para 193 ms com comprimentos mistos, e o custo foi um ITL P99 pior com comprimentos fixos, 81 para 203 ms, porque ondas inteiras passaram a dividir passos com os decodes.
- **Level 4:** Uma comparação publicada mostra um motor 29 por cento à frente. O que você pergunta antes de acreditar? Expected: as versões e a data, se a carga de trabalho bate com a sua incluindo a parcela de prefixo repetido, se os orçamentos de memória e flags de contexto foram casados, se a concorrência passou do limite do grafo de decode, se as flags foram mapeadas corretamente e quem pagou pelo teste.

## Wrong answers

- "Eles empatam em throughput, então escolha qualquer um." Em 64 usuários o intervalo P99 entre tokens foi 1,363 ms em um e 114 no outro na mesma saída; para chat esse é o número que os usuários sentem.
- "O motor com o primeiro token mais cedo é melhor para chat." Ele comprou o primeiro token com travadas no fluxo; o ITL P99 foi 12 vezes maior, e nenhum limite corrigiu isso; leia os dois números.
- "O motor mais rápido no benchmark é mais rápido." Compare apenas com pools e clocks casados; um teste publicado deixou um motor na fração automática de memória e o outro em 0.9 da memória da GPU, então os dois pools diferiram.
- "O resultado se transfere para nosso tráfego misto." O vencedor mudou com o formato do tráfego: em pool cheio e em ondas um motor protegia o fluxo, com comprimentos mistos o outro liderava por padrão, e uma flag removeu essa liderança; meça sua própria mistura de comprimentos.

## Taught in

[Lendo benchmarks de outras pessoas](../../../manuals/sglang-101/sections/5-3-reading-other-peoples-benchmarks.md) traz a comparação com pool casado, e [Ajuste o chat para muitos usuários](../../../manuals/vllm-101/sections/3-1-tune-chat-for-many-users.md) adiciona o ITL P99 do GB10.
