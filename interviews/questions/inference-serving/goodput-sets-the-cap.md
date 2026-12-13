---
id: goodput-sets-the-cap
title: Escolha um limite quando o throughput continua subindo
card: inference-serving
kind: tradeoff
level: 3
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, ml-depth]
tags: [goodput, concurrency, tpot, latency-target, benchmark]
minutes: 12
lessons: [phases/17-infrastructure-and-production/08-inference-metrics-goodput]
manuals: [sglang-101#s-sglang-benchmark-serving]
practice: []
cheatsheet: [inference-load-testing]
related: [inference-serving/kv-pool-users-fit]
updated: 2026-11-03
---

Você serve um modelo de chat em uma GPU. Uma varredura de carga mostra throughput de saída que ainda sobe com um limite de 64 requisições concorrentes, então o time quer definir o limite em 64. O produto precisa do primeiro token em menos de um segundo e de um fluxo constante de texto depois disso. Qual limite você escolhe e como defende a escolha?

## Short answer

Escolha o limite pelo goodput, não pelo throughput. O goodput conta apenas as requisições que atendem a todas as metas de latência, então cai para zero muito antes de o throughput parar de subir. Na varredura do manual do SGLang, o goodput de BF16 foi máximo no limite de 4 e foi 0 a partir do limite de 8. Use a curva de throughput apenas para explicar a escolha.

## Full answer

### Por que o throughput esconde o joelho

Um pool de KV grande deixa o servidor admitir mais requisições. No GB10 do manual, o pool comportava 234,600 tokens, então o throughput de BF16 ainda subia no limite de 64. Mais requisições admitidas dividem cada passo de decode, então cada requisição recebe menos tokens por segundo. Throughput mede o servidor. Latência mede o usuário.

### Defina a meta primeiro

O manual conta uma requisição como boa quando seu primeiro token chega em menos de 1 s e seu tempo médio por token é menor que 100 ms. Anote a meta antes da varredura. Um número de goodput sem sua meta não significa nada.

### Leia a varredura

| Limite | BF16 goodput | BF16 TPOT mediano | FP8 goodput | FP8 TPOT mediano |
|---|---|---|---|---|
| 4 | 0.44 req/s | 71.01 ms | 0.80 req/s | 38.60 ms |
| 8 | 0 | 102.21 ms | 1.07 req/s | 54.96 ms |
| 16 | 0 | 154.24 ms | 1.10 req/s | 81.90 ms |
| 32 | 0 | 201.91 ms | 0 | 104.12 ms |

No limite de 8, a requisição mediana em BF16 já leva mais de 100 ms por token. O throughput nesse limite é 74.11 tok/s e ainda subindo. FP8 mantém a meta até o limite de 16. Portanto a resposta depende da compilação: cerca de 4 para BF16 e cerca de 16 para FP8 nessa máquina.

### Defenda a escolha

- Rode três seeds por ponto e mostre a faixa, para que um revisor veja que as diferenças são reais.
- Zere o prefix cache antes de cada execução. Um cache aquecido faz o primeiro token parecer rápido.
- Um limite é um loop fechado. Usuários reais chegam no próprio ritmo, então rode também uma varredura open-loop com taxa de requisições e confira o goodput ali.

## Follow-ups

- **Level 2:** Qual é a diferença entre throughput e goodput? Expected: throughput conta todos os tokens ou requisições por segundo; goodput conta apenas as requisições que atenderam a todas as metas de latência.
- **Level 3:** Por que um limite em loop fechado nunca mostra uma fila crescendo? Expected: cada cliente espera sua resposta antes de enviar a próxima requisição, então o servidor nunca recebe mais trabalho do que conclui.
- **Level 3:** FP8 mantém a meta no limite de 16 e BF16 não. O que você verifica antes de trocar a versão servida? Expected: qualidade da saída na sua própria avaliação e o tamanho do pool de KV, porque FP8 libera memória para um pool maior.
- **Level 4:** A GPU esquenta em carga alta. Como isso muda sua varredura? Expected: registre o clock da GPU e o estado térmico em toda execução e deixe a GPU esfriar até uma temperatura fixa antes de cada execução.

## Wrong answers

- "Defina o limite onde o throughput atinge o pico." A curva de throughput não teve pico dentro da varredura, e toda requisição BF16 perdeu a meta a partir do limite de 8.
- "Use apenas o TTFT mediano." Uma mediana pode esconder uma metade lenta das requisições, e o tempo por token pode falhar enquanto o primeiro token está rápido.
- "Reporte o goodput de uma única execução." Uma única execução pode estar errada por motivos que você nunca vê, então use três seeds e reporte a faixa.

## Taught in

A [seção de benchmark do SGLang 101](../../../manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md#goodput-finds-the-knee-that-throughput-hides) mede o goodput contra o limite, e a [lição de métricas de inferência](../../../phases/17-infrastructure-and-production/08-inference-metrics-goodput/) define cada métrica.
