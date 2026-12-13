---
id: speculation-on-real-prompts
title: Especulação venceu no benchmark e perdeu em produção
card: inference-serving
kind: debug
level: 3
roles: [inference-engineer]
rounds: [debugging, ml-depth]
tags: [speculative-decoding, eagle3, kv-pool, max-running-requests, datasets]
minutes: 10
lessons: []
manuals: [sglang-101#s-speculative-decoding]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Um colega fez benchmark do EAGLE-3 no Qwen/Qwen3-8B em uma L4 com o dataset aleatório e viu a latência por token reduzir à metade com 8 usuários. Em produção, com 32 usuários de chat concorrentes, o throughput de saída não subiu e o primeiro token chegou mais tarde. A taxa de aceitação no log parece saudável. O que aconteceu?

## Short answer

Duas coisas, e o comprimento de aceitação esconde ambas. Em uma placa de 24 GB os pesos do rascunho ocuparam espaço do pool: o pool de KV caiu de 24,094 para 9,951 tokens, cerca de 15 requisições de 640 tokens, então com 32 usuários a maioria das requisições esperou por uma vaga e o primeiro token mediano foi de 2,931 para 7,950 ms. O dataset também importa: em 32 usuários o EAGLE-3 deu 1.6 vezes a saída em GSM8K e prompts de código e nenhuma saída extra no conjunto aleatório ou no ShareGPT, porque o rascunho só compensa quando a GPU tem tempo ocioso para gastar com palpites.

## Full answer

### A varredura na L4

O servidor padrão contra o servidor EAGLE-3 com o rascunho `Tengyunw/qwen3_8b_eagle3`, três seeds por ponto, 512 tokens de entrada e 128 de saída:

| Concorrência | TPOT mediano padrão | TPOT mediano EAGLE-3 | Output tok/s padrão | Output tok/s EAGLE-3 |
|---|---|---|---|---|
| 1 | 60.16 ms | 26.53 ms | 13.62 | 31.97 |
| 8 | 66.01 ms | 35.68 ms | 112.48 | 181.50 |
| 32 | 96.04 ms | 44.17 ms | 271.17 | 271.43 |
| 64 | 106.98 ms | 53.84 ms | 255.40 | 235.49 |

O comprimento de aceitação foi de 2.73 a 2.74 tokens por passo em toda concorrência. Cada token saiu de 1.6 a 2.3 vezes mais rápido em toda carga. A partir da concorrência 32 o servidor não entregou mais tokens por segundo que o padrão.

### O pool explica a primeira metade

O log de inicialização do servidor EAGLE-3 mostra o preço de um rascunho em uma placa pequena. O alvo sozinho tinha um pool de 24,094 tokens. Com o rascunho carregado, o pool comportava 9,951 tokens, cerca de 15 requisições de 640 tokens, e o rascunho tomou quase 60 por cento do pool. Com 15 requisições no pool, o resto esperou por uma vaga. Na concorrência 32 o primeiro token mediano foi 7,950 ms com EAGLE-3 e 2,931 ms sem ele.

A mesma linha de log mostra `max_running_requests=48`. Os tratadores especulativos definem esse limite quando você não define, com um aviso que rola para cima antes da primeira requisição. No GB10, onde o pool tinha espaço, o limite foi o gargalo em vez disso: com 64 usuários o throughput ainda foi maior com especulação, 276.32 contra 235.38 tokens por segundo, mas o primeiro token mediano foi 7,772 ms contra 557 ms, porque 16 requisições esperaram atrás das 48.

### O dataset explica a segunda metade

O dataset aleatório nessa versão pega o primeiro turno de conversas do ShareGPT e corta ou repete até 512 tokens, com o token de fim ignorado. O manual então rodou a mesma varredura na L4 em quatro datasets com o clock travado em 900 MHz e uma limpeza antes de cada execução:

| Dataset | TPOT mediano em 8 usuários, padrão / EAGLE-3 / NGRAM | Output tok/s em 32 usuários, padrão / EAGLE-3 / NGRAM |
|---|---|---|
| random | 67.6 to 68.2 / 33.8 to 39.4 / 68.2 to 71.4 ms | 250 to 254 / 239 to 242 / 236 to 250 |
| ShareGPT | 66.4 to 68.6 / 39.5 to 43.1 / 69.5 to 72.4 ms | 281 to 288 / 277 to 283 / 245 to 256 |
| GSM8K | 65.5 / 33.3 to 34.3 / 54.6 to 55.0 ms | 397 / 648 to 660 / 433 to 435 |
| code | 65.9 to 66.4 / 36.8 / 58.2 to 58.8 ms | 365 to 366 / 566 to 581 / 377 to 386 |

EAGLE-3 cortou o tempo por token aproximadamente pela metade com 8 usuários em todo dataset, com comprimento de aceitação de 2.35 a 2.78. Em 32 usuários deu 1.6 vezes a saída em GSM8K e código. No conjunto aleatório e ShareGPT não deu mais saída, e seu primeiro token chegou 2 a 3 vezes mais tarde, porque o rascunho ocupou espaço do pool de que a fila precisava. NGRAM ajudou apenas em GSM8K e código, em cerca de 1.1 a 1.2 vezes com 8 usuários, e nos outros dois conjuntos foi mais lento, com ITL P99 de 244 a 779 ms.

### A placa e o modelo decidem

O mesmo recurso no GB10 com o mixture-of-experts Qwen3-30B-A3B manteve seu ganho em toda carga, tempo por token 1.56 a 1.89 vezes menor, e ainda deu 1.17 vezes o throughput em 64 usuários. A leitura do manual: um modelo denso lê todos os seus pesos por passo, então um batch maior já usa o cômputo sobrando, enquanto o modelo de especialistas lê apenas os especialistas que os tokens do passo escolheram e o passo de verificação pontua quatro posições com pesos que já leu. Isso é um modelo e uma GPU.

Outras equipes encontraram os mesmos limites. Um estudo de benchmark descobriu que prompts sintéticos superestimavam o throughput especulativo em 23 por cento em média, que o melhor comprimento de rascunho caía para 1 conforme o batch crescia e que IDs de tokens aleatórios deixavam de 20 a 30 por cento dos especialistas ociosos em algumas camadas. Um estudo de 2025 sobre benchmarks de serving viu o TPOT mediano 1.3 vezes menor e o TPOT P99 1.16 vezes maior com especulação, e um primeiro token mais tardio porque o rascunho roda seu próprio prefill.

### O que fazer

1. Leia a linha `KV Cache is allocated` do servidor especulativo e compare com o servidor comum.
2. Defina `--max-running-requests` você mesmo, a partir da concorrência em que sua varredura mostra que a especulação ainda vence.
3. Faça benchmark com seus próprios prompts e comprimentos de saída reais, com `--disable-ignore-eos`, e leia `accept len` neles.
4. Compare o ITL P99 e o TTFT P99, não apenas a mediana.
5. Ligue a especulação para tráfego interativo com poucos usuários por réplica; deixe desligada para jobs em batch e para alta concorrência em uma placa onde o pool é o limite.

## Follow-ups

- **Level 3:** O log mostrou 2.73 tokens aceitos por passo qualquer que fosse a carga. Por que isso não previu o throughput? Expected: a aceitação mede quão bem o rascunho chuta, não se a GPU tem tempo ocioso para os palpites ou se o pool tem espaço; o rascunho tomou espaço do pool, a fila cresceu, então cada token ficou mais rápido e o servidor não.
- **Level 3:** Quais linhas de inicialização o colega deveria ter lido? Expected: a linha de KV cache alocado, 9,951 tokens contra 24,094 sem o rascunho, e o limite de requisições em execução de 48 que a especulação define quando você não define.
- **Level 4:** No GB10 com Qwen3-30B-A3B o ganho se manteve em 64 usuários. Por que uma arquitetura MoE se comportaria diferente? Expected: um modelo denso lê todos os seus pesos por passo e um batch maior já usa o cômputo sobrando; o modelo de especialistas lê apenas os especialistas que os tokens do passo escolheram, e o passo de verificação pontua quatro posições com pesos que já leu, então o ganho se manteve em 1.56 vezes ou mais; o manual chama isso de leitura de um modelo e uma GPU.

## Wrong answers

- "O comprimento de aceitação está ótimo, então a especulação está funcionando." Ele mede os palpites do rascunho, não o servidor; na L4 cada token saiu de 1.6 a 2.3 vezes mais rápido em toda carga e o servidor não entregou mais tokens por segundo a partir de 32 usuários.
- "Prompts aleatórios são texto real, então o benchmark é realista." O conjunto aleatório corta ou repete o primeiro turno de conversas do ShareGPT para 512 tokens com o token de fim ignorado; em prompts do GSM8K e código a especulação deu 1.6 vezes a saída em 32 usuários, e no ShareGPT não deu nada.
- "Aumente --max-running-requests para deixar mais usuários entrarem." Na L4 o pool comportava cerca de 15 requisições, então um limite maior não muda nada; o pool era o limite, e o rascunho tomou quase 60 por cento dele.
- "Use NGRAM em vez disso, ele não precisa de pesos de rascunho." Ele ajudou apenas em GSM8K e código, em cerca de 1.1 a 1.2 vezes com 8 usuários, e nos outros dois conjuntos foi mais lento com ITL P99 de 244 a 779 ms.

## Taught in

[A seção de decodificação especulativa do SGLang](../../../manuals/sglang-101/sections/4-4-speculative-decoding.md) traz as varreduras em L4 e GB10 e o teste nos quatro datasets.
