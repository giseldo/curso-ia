---
id: goodput-not-a-slogan
title: Por que 255 tokens por segundo é um slogan
card: inference-serving
kind: concept
level: 1
roles: [inference-engineer, applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [screen, ml-breadth]
tags: [goodput, throughput, p99, ttft, tpot]
minutes: 6
lessons: [phases/17-infrastructure-and-production/08-inference-metrics-goodput]
manuals: [sglang-101#s-sglang-benchmark-serving, vllm-101#s-benchmark-your-server-in-15-minutes]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Um colega publica no canal do time que o servidor faz 255 tokens por segundo. Isso é um resultado? O que você pediria e qual único número diz onde parar de adicionar usuários?

## Short answer

É um slogan, não um resultado, porque um número de throughput sem a latência que veio junto não descreve nada do que o usuário sente. Peça a concorrência, a mediana e o P99 do primeiro token e do tempo por token nessa concorrência, o cliente e a temperatura, e o clock. Goodput é o número que define o limite: as requisições por segundo, ou a parcela de requisições, que atenderam a todas as metas de latência ao mesmo tempo, e no GB10 do manual o goodput do servidor BF16 foi máximo no limite de 4 enquanto seu throughput continuou subindo até o limite de 64.

## Full answer

### O mesmo servidor, duas cargas

Os 255 vieram da captura do próprio manual. O mesmo servidor entregou esse throughput com um tempo mediano até o primeiro token de 0.8 s em uma carga e 3.9 s em outra:

| Limite | Output tok/s | TTFT mediano | TTFT P99 | TPOT mediano |
|---|---|---|---|---|
| 1 | 175.15 | 162.98 ms | 270.18 ms | 4.38 ms |
| 8 | 255.63 | 785.79 ms | 2180.87 ms | 22.52 ms |
| 32 | 252.74 | 3917.54 ms | 8262.86 ms | 93.61 ms |

De um limite de 8 para 32 o throughput caiu cerca de 1 por cento, o primeiro token mediano ficou 5 vezes mais lento e o tempo mediano por token ficou 4.2 vezes mais lento. O servidor não tinha cômputo ocioso sobrando para dar; novos usuários apenas esperaram por uma fatia dos mesmos passos.

### Goodput

Goodput é a parcela de requisições, ou a taxa de requisições por segundo, que atendeu a todos os limites de latência ao mesmo tempo: o primeiro token abaixo de um teto, o tempo por token abaixo de um teto e o tempo ponta a ponta abaixo de um teto. Uma requisição que perde qualquer um deles não é boa. A regra da lição: throughput alto com 60 por cento de goodput é falha, e throughput menor com 99 por cento de goodput é a meta.

A meta do manual era primeiro token abaixo de 1 s e tempo médio por token abaixo de 100 ms. No GB10 com Qwen3-30B-A3B:

| Limite | BF16 goodput | BF16 TPOT mediano | FP8 goodput | FP8 TPOT mediano |
|---|---|---|---|---|
| 4 | 0.44 req/s | 71.01 ms | 0.80 req/s | 38.60 ms |
| 8 | 0, até 0.04 em uma seed | 102.21 ms | 1.07 req/s | 54.96 ms |
| 16 | 0 | 154.24 ms | 1.10 req/s | 81.90 ms |
| 32 | 0 | 201.91 ms | 0 | 104.12 ms |

O goodput de BF16 foi máximo no limite de 4. No limite de 8 a requisição mediana levou mais de 100 ms por token, então pelo menos metade das requisições perdeu a meta, e o goodput foi 0, até 0.04 em uma seed, enquanto o throughput naquele limite foi 74.11 tokens por segundo e ainda subindo. FP8 manteve a meta até o limite de 16. Escolha o limite pelo goodput na sua própria meta e use a curva de throughput apenas para explicá-lo.

### Por que a média é a estatística errada

A lição mostra o formato: um batch de decode com um vizinho de prefill longo pode entregar a maioria dos tokens perto de 7 ms por token e alguns perto de 60 ms, então a média lê 9 ms enquanto o P99 lê 65 ms, e usuários atingem o P99 regularmente. Reporte a mediana, o P90 e o P99 juntos. As ferramentas também discordam na definição: para uma requisição com primeiro token de 500 ms e 100 tokens de saída em 700 ms de decode, uma ferramenta que exclui o primeiro token reporta 7.07 ms por token e uma que o inclui reporta 12.00 ms. Declare a ferramenta e a definição junto com cada número.

### Onde está o joelho e quem o impõe

Um loop fechado nunca fica para trás, porque cada cliente espera sua resposta antes de enviar a próxima requisição. Uma taxa fixa de chegada não espera. Sob taxa fixa o servidor BF16 no GB10 já teve tempo mediano por token de 177.5 ms a 0.5 requisições por segundo e atendeu à meta para apenas 0.07 requisições por segundo, enquanto FP8 atendeu à meta para toda requisição até 1 por segundo e caiu para 0.17 em 2. Imponha o joelho fora do motor, no cliente ou no gateway, porque o próprio limite de admissão do motor vem da memória e ficou em 4096 requisições rodando naquele servidor, muito acima do joelho.

### O piso por trás de um número

A lição mostra de onde vem o tempo por token em uma L4: um passo de decode lê 16.41 GB de pesos, o que leva pelo menos 54.7 ms a 300 GB/s, e o passo medido levou 60.16 ms. Uma meta de 100 ms por token deixa pouca margem nessa placa para um modelo 8B em BF16, razão pela qual o pool e a precisão importam antes do escalonador.

## Follow-ups

- **Level 1:** Quais números acompanham um valor de throughput? Expected: a concorrência ou taxa de requisições, e a mediana e o P99 do primeiro token e do tempo por token naquele ponto, com o cliente, a temperatura e o clock como contexto.
- **Level 2:** O goodput zerou no limite de 8 enquanto a vazão ainda crescia. Como ambos podem ser verdade? Expected: o servidor escreveu mais tokens por segundo, mas a requisição mediana levou mais de 100 ms por token, então pelo menos metade das requisições perdeu a meta e quase nenhuma atendeu a todos os limites; throughput conta tokens e goodput conta requisições que chegaram no prazo.
- **Level 3:** Por que usar a média distorce a leitura do tempo por token? Expected: a distribuição tem cauda longa à direita; um batch com um vizinho de prefill longo pode entregar a maioria dos tokens perto de 7 ms e alguns perto de 60, então a média lê 9 ms enquanto o P99 lê 65, e usuários atingem o P99 regularmente.
- **Level 4:** Duas ferramentas reportam tempo por token diferente para a mesma execução. Por quê e o que você faz? Expected: uma exclui o primeiro token do cálculo entre tokens e a outra o inclui, 7.07 contra 12.00 ms no exemplo da lição; declare a ferramenta e a definição junto com cada número e mantenha uma única ferramenta para todas as execuções comparadas.

## Wrong answers

- "255 tokens por segundo é a capacidade do servidor." O mesmo servidor entregou esse throughput com tempo mediano até o primeiro token de 0.8 s em uma carga e 3.9 s em outra; o número sem sua latência não é um resultado.
- "Adicione usuários até o throughput parar de subir e então pare." No GB10 o throughput de BF16 continuou subindo até o limite de 64 enquanto o goodput foi 0 ou perto disso a partir do limite de 8; a meta de latência, não a curva de throughput, define o limite.
- "Reporte o tempo médio por token." A distribuição é assimétrica à direita, então uma média de 9 ms pode esconder um P99 de 65; reporte a mediana, o P90 e o P99.
- "O próprio limite de admissão do motor protege os usuários." O limite do motor vem da memória, que se esgota muito depois de a latência ficar inaceitável; imponha o joelho no cliente ou no gateway.

## Taught in

[A seção de benchmark do SGLang](../../../manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md) e [Faça benchmark do seu servidor em 15 minutos](../../../manuals/vllm-101/sections/5-1-benchmark-your-server-in-15-minutes.md) medem o joelho, e [a lição de métricas de inferência](../../../phases/17-infrastructure-and-production/08-inference-metrics-goodput/docs/en.md) define goodput.
