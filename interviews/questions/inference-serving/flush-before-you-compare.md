---
id: flush-before-you-compare
title: O joelho da curva que o prefix cache escondeu
card: inference-serving
kind: debug
level: 2
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, screen]
tags: [benchmark, prefix-cache, flush, knee, ttft]
minutes: 8
lessons: []
manuals: [vllm-101#s-benchmark-your-server-in-15-minutes, sglang-101#s-sglang-benchmark-serving]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Sua primeira varredura de concorrência em uma L4 mostra mediana de primeiro token de 0.3 s até 16 usuários e 1.8 s em 32, então você define o limite de produção em 20 usuários por réplica. Uma segunda varredura com reset antes de cada execução coloca o primeiro token em 1.6 s já em 16 usuários. Em qual varredura você confia e por que as duas discordam?

## Short answer

Confie na varredura com reset. A primeira varredura manteve um único servidor para todas as contagens de usuários e enviou os mesmos primeiros prompts em cada contagem com uma seed fixa, então abaixo de 32 usuários muitas requisições encontraram seu prompt no prefix cache e pularam o prefill. Com o reset o primeiro token mediano subiu a cada passo, cerca de 0.65 s em 4 usuários, 1.0 s em 8 e 1.6 s em 16, e o ITL P99 saltou de cerca de 70 ms em 8 usuários para 522 ms em 16, então o joelho nessa placa fica entre 8 e 16 usuários, não entre 16 e 32.

## Full answer

### Como o cache inflou a primeira varredura

O dataset aleatório com uma seed fixa envia os mesmos prompts em toda execução. A primeira varredura rodou todas as contagens de usuários contra um único servidor, então cada execução encontrou os prompts das execuções anteriores no cache. Esta foi a tabela que ela produziu, Qwen/Qwen3-8B no vLLM 0.31.0, três seeds por ponto:

| Usuários | Output tok/s | TTFT mediano | TPOT mediano | ITL P99 |
|---|---|---|---|---|
| 1 | 13.5 | 191 ms | 60.4 ms | 105 ms |
| 8 | 112.8 | 253 ms | 65.8 ms | 67 ms |
| 16 | 201.3 | 288 ms | 69.5 ms | 85 ms |
| 32 | 275.1 | 1,800 ms | 101.8 ms | 613 ms |
| 64 | 242.3 | 11,181 ms | 129.2 ms | 1,233 ms |

O salto entre 16 e 32 usuários pareceu o joelho. Era o pico de throughput. Um prompt em cache pula seu prefill, então seu primeiro token vem rápido, e a maioria das requisições abaixo de 32 usuários teve essa vantagem.

### A comparação com limpeza

A mesma varredura a 900 MHz, com o cache zerado antes de cada execução, contra uma execução sem limpeza da mesma sessão:

| Usuários | vLLM, com limpeza contra sem limpeza | SGLang, com limpeza contra sem limpeza |
|---|---|---|
| 4 | 650 / 145 ms | 532 to 645 / 141 ms |
| 8 | 951 to 978 / 264 to 274 ms | 1,174 to 1,273 / 173 to 178 ms |
| 16 | 1,550 to 1,587 / 294 to 295 ms | 1,804 to 1,944 / 218 ms |
| 32 | 1,982 to 2,084 / 2,012 to 3,091 ms | 3,216 to 3,228 / 2,710 to 2,917 ms |

A partir de 32 usuários a fila dominou e o reset mudou pouco. Abaixo disso, o cache produziu a maioria dos primeiros tokens rápidos.

### O tamanho do efeito em uma carga

Os mesmos 64 prompts em 16 usuários, quatro vezes seguidas, TTFT mediano em ms: o vLLM registrou 925 a frio, 148 em uma repetição sem limpeza, 1,163 em uma repetição após limpeza e 184 em outra repetição sem limpeza. O SGLang registrou 394, 82.5, 289 e 77. A repetição sem limpeza registrou primeiro token cerca de 6 vezes menor no vLLM e 4.8 vezes menor no SGLang. O tempo por token mudou em menos de 15 por cento, porque um acerto remove trabalho de prefill e deixa o trabalho de decode igual.

No GB10 o efeito inverteu uma varredura. Uma única execução do kit registrou 677.61 ms como tempo mediano até o primeiro token com limite de 8 e 390.38 ms com limite de 32: mais carga, menor tempo até o primeiro token. As linhas de prefill mostraram o motivo. Com limite de 8, 16 dos 64 prompts estavam no cache antes de a execução começar; em 32, 64 de 128; em 64, 128 de 256. Três seeds com servidores novos colocaram o primeiro token de volta em ordem, 209.98 ms em 8 e 416.37 em 32.

### O protocolo

1. Comece cada execução com o cache vazio. Reinicie o servidor, ou chame a rota de reset: `POST /reset_prefix_cache` no vLLM, que existe apenas com `VLLM_SERVER_DEV_MODE=1` e nunca deve ser exposta, ou `--flush-cache` no cliente SGLang, que chama `/flush_cache` após o aquecimento. O SGLang só limpa quando nenhuma requisição está rodando ou esperando; caso contrário a rota responde HTTP 400 e o log avisa.
2. Use uma nova seed para cada execução, para que o dataset aleatório envie novos prompts.
3. Registre os tokens em cache. Leia os contadores de prefix cache antes e depois da execução, ou ative a contagem por resposta, `--enable-prompt-tokens-details` no vLLM e `--enable-cache-report` no SGLang.
4. Anote a configuração de cache e os tokens em cache ao lado do resultado.

A ferramenta de varredura do vLLM zera os caches do servidor entre suas execuções para você.

## Follow-ups

- **Level 2:** Por que o tempo por token quase não mudou entre as execuções com limpeza e sem limpeza? Expected: um acerto de cache remove trabalho de prefill e deixa o trabalho de decode igual, então TTFT cai e TPOT muda em menos de 15 por cento.
- **Level 3:** No GB10 uma única execução registrou TTFT menor com limite de 32 do que com limite de 8. Como isso é possível? Expected: as execuções compartilharam um servidor e uma seed, então a execução em 32 encontrou 64 de seus 128 prompts no cache das execuções anteriores e metade de suas requisições pulou o prefill; três seeds em servidores novos colocaram o primeiro token de volta em ordem.
- **Level 3:** A rota de flush no SGLang respondeu HTTP 400. O que aconteceu? Expected: o servidor só limpa quando nenhuma requisição está rodando ou esperando; uma requisição ainda estava pendente, então a limpeza não rodou e o log avisa, e a execução precisa aguardar ou reiniciar o servidor.
- **Level 4:** Como você tornaria o efeito de cache aquecido parte de um benchmark de propósito? Expected: meça-o como um eixo próprio; registre os tokens em cache por execução a partir dos contadores ou do campo por resposta, e reporte uma linha de cache aquecido ao lado de uma linha fria, cada uma com sua taxa de acerto, em vez de deixar uma mistura desconhecida dos dois definir o joelho.

## Wrong answers

- "O salto de 0.3 para 1.8 s entre 16 e 32 usuários é o joelho." Essa varredura rodou sem reset, então a maioria das requisições abaixo de 32 usuários pulou o prefill; com reset o ITL P99 saltou de cerca de 70 para 522 ms entre 8 e 16 usuários, e esse é o joelho.
- "Desligue o prefix cache para benchmarks." A produção roda com ele ligado; zere-o entre execuções, use uma nova seed por execução e registre os tokens em cache em vez disso.
- "O tempo por token também está inflado, então jogue a varredura inteira fora." Um acerto remove apenas trabalho de prefill; o tempo por token mudou em menos de 15 por cento entre execuções com e sem limpeza, então a coluna TPOT permanece válida e a coluna TTFT não.
- "O dataset aleatório gera novos prompts a cada execução." Com a mesma seed o cliente envia os mesmos prompts; o dataset só é aleatório entre seeds, então use uma nova seed por execução.

## Taught in

[Faça benchmark do seu servidor em 15 minutos](../../../manuals/vllm-101/sections/5-1-benchmark-your-server-in-15-minutes.md) e [a seção de benchmark do SGLang](../../../manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md) mostram as execuções com e sem limpeza e o protocolo de reset.
