---
id: load-knee-and-admission-cap
title: O joelho da carga e o teto que piorou tudo
card: scenarios
kind: incident
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [debugging, system-design]
tags: [p99-itl, admission, max-num-seqs, knee, chat, goodput]
minutes: 25
lessons: [phases/17-infrastructure-and-production/08-inference-metrics-goodput]
manuals: [vllm-101#s-tune-chat-for-many-users, vllm-101#s-why-one-token-budget-replaces-a-prefill-phase, sglang-101#s-admission-and-retraction, sglang-101#s-reading-other-peoples-benchmarks]
practice: []
cheatsheet: [inference-load-testing, serving-engines-compared]
related: [scenarios/prefix-cache-inflated-benchmark, inference-serving/goodput-sets-the-cap]
updated: 2026-11-03
system:
  version: vLLM 0.31.0 contra SGLang 0.5.22
  model: Qwen/Qwen3-8B
  hardware: uma L4 com 24 GB de memória; o primeiro sweep rodou no clock máximo, e as reexecuções travaram o clock do SM em 900 MHz
source:
  - manuals/vllm-101/sections/3-1-tune-chat-for-many-users.md
  - manuals/sglang-101/sections/5-3-reading-other-peoples-benchmarks.md
  - manuals/sglang-101/capture/gpu/out-l4/server-h2h-sglang.log
  - manuals/sglang-101/capture/gpu/out-l4/server-h2h-vllm.log
  - manuals/vllm-101/capture/gpu/out-l4/admission-cap-64-users.txt
  - manuals/vllm-101/capture/gpu/out-l4/load-flushed-vs-unflushed.txt
---

## Situation

Um serviço de chat faz streaming de respostas de `Qwen/Qwen3-8B` em uma L4 com vLLM. Sua meta é primeiro token em até um segundo e 100 ms ou menos entre tokens. Nos horários de pico, o serviço tem 64 usuários ao mesmo tempo, e o stream engasga: usuários veem um token, depois uma pausa de mais de um segundo, depois uma rajada. O throughput no painel ainda parece bom, 241.39 tokens por segundo.

Um engenheiro lê que `--max-num-seqs` limita as requisições que rodam ao mesmo tempo, e o reduz do padrão de 256 para 16 para deixar cada stream mais suave. Na manhã seguinte, as pausas continuam lá, e a espera mediana pelo primeiro token agora está em cerca de um minuto. Um segundo engenheiro propõe trocar o motor, porque um motor concorrente manteve as pausas perto de 150 ms na mesma placa em uma tabela publicada.

## Evidence

- [o sweep de chat com a fatia de requisições que atingiu a meta](evidence/chat-target-by-users.txt)
- [a fatia que atingiu a meta e o P99 ITL, com e sem limpeza de cache antes de cada execução](evidence/flushed-against-unflushed.txt)
- [um teto de 16 sequências contra o padrão em 32 usuários](evidence/cap-of-16-at-32-users.txt)
- [dois motores com o mesmo pool, de 1 a 64 usuários](evidence/two-engines-at-a-full-pool.txt)
- [o pool do SGLang e uma linha de decode em um teto de 64](evidence/sglang-stats-at-64.txt)
- [o pool do vLLM e uma linha de stats em um teto de 64](evidence/vllm-stats-at-64.txt)
- [todo teto de admissão que testamos em 64 usuários](evidence/caps-at-64-users.txt)

## Questions

1. Quais dois números quem usa o chat sente, e por que throughput é o número errado para observar aqui?
2. Leia a primeira listagem. Em qual contagem de usuários o serviço deixa de atingir a meta, e o que sobe primeiro, o primeiro token ou as pausas entre tokens?
3. O que um teto de sequências em andamento muda dentro de um passo do scheduler, e o que ele deixa inalterado?
4. Ambos os motores escrevem os mesmos tokens por segundo em 64 usuários. Explique pelas duas linhas de log por que um entrega o primeiro token mais cedo e o outro mantém o stream suave.
5. A última listagem testa seis tetos. Resuma o resultado em uma frase, depois diga o que realmente corrige as pausas nessa placa.
6. Suponha que você precise manter o vLLM. Qual flag, qual contagem de réplicas e qual métrica você define, e como comprova a correção?

## Walkthrough

Um usuário de chat sente o tempo até o primeiro token e o intervalo entre tokens, a latência entre tokens. Throughput é a conta, não a experiência. Uma pausa longa em um stream parece pior do que um stream ligeiramente mais lento, então o número a observar é o P99 ITL, o pior intervalo em 100.

A primeira listagem é o sweep da sessão em clock máximo. Em 8 usuários, 75 por cento das requisições atingiram a meta e o P99 ITL foi 67 ms. Em 16 usuários a fatia foi 64 por cento com 85 ms. Em 32 usuários a saída ainda subiu para 275.1 tokens por segundo, mas o P99 ITL cresceu para 613 ms e nenhuma requisição atingiu a meta. Em 64 usuários o primeiro token levou 11.18 s e o P99 ITL foi 1,233 ms. Portanto as pausas quebram antes que a saída pare de crescer. Esse sweep não limpou o prefix cache entre contagens de usuários, então as linhas baixas leram o primeiro token rápido demais. A segunda listagem traz a reexecução que limpou o cache antes de cada rodada com o clock travado em 900 MHz. Em 8 usuários, 50 por cento atingiram a meta contra 75 a 81 por cento sem a limpeza. Em 16 usuários foi 25 por cento contra 64 a 66 por cento, e o P99 ITL foi 522 a 523 ms com a limpeza contra 82 a 84 ms sem. Logo o stream quebra entre 8 e 16 usuários nessa placa.

A terceira listagem mostra o que o teto fez. Com `--max-num-seqs 16` em 32 usuários, o ITL mediano caiu de 80.5 para 69.8 ms e o P99 ITL de 613 para 595 ms. O primeiro token passou de 1.8 s para 12.3 s, e a saída caiu de 275.1 para 171.8 tokens por segundo, uma perda de 38 por cento. A execução com teto teve clock mais alto, então o clock não explica a perda. Um teto não cria espaço para mais usuários. Ele apenas define quem fica na fila, movendo a espera do stream para a admissão.

A quarta listagem compara dois motores no mesmo pool de 24,096 tokens. Até 32 usuários eles empatam em saída. Em 64 usuários o SGLang deu 256.62 tokens por segundo e o vLLM 241.39. As medianas para o primeiro token foram 18,356 ms contra 10,953 ms, e o P99 ITL foi 114 ms contra 1,363 ms. As duas linhas de log dizem por quê. O SGLang rodou 37 requisições e manteve 27 na fila com o pool 92 por cento cheio. O vLLM rodou 40 requisições e manteve 11 esperando, preencheu 99.5 por cento do pool e fez prefill de novos prompts a 460.3 tokens por segundo enquanto os outros decodificavam. Cada novo prefill compartilha o passo com os streams em andamento, então os streams pausam. O vLLM escolheu o primeiro token, o SGLang escolheu o stream.

A última listagem tenta comprar o stream suave de volta com tetos. O clock não se manteve em 900 MHz em toda execução, então leia a coluna de clock antes do teto. Três linhas rodaram em 900 MHz. O padrão do SGLang deu P99 ITL de 143 a 153 ms com primeiro token em 19.4 s. O padrão do vLLM deu 1,359 ms com 11.8 s. `--max-num-active-seqs 48` deu 1,329 a 1,373 ms nos mesmos 11.8 s, então esse teto não mudou nada. `--max-num-seqs 32` rodou em 900 e 795 MHz, deu 1,163 a 1,399 ms e empurrou o primeiro token para 17.2 a 20.6 s. `--max-num-active-seqs 16` rodou em 795 e 683 MHz, então não é um resultado pareado, mas deu 1,133 a 1,139 ms com primeiro token em 44.8 a 48.8 s e a saída caindo para 129 a 136. Nenhum teto trouxe o P99 ITL abaixo de 1.1 s, e os tetos que mudaram algo moveram a espera para o primeiro token.

## Resolution

Duas coisas estavam erradas. O serviço operou além do seu joelho, e o teto tratou um problema de capacidade como um problema de escalonamento. O joelho nessa placa, medido com limpeza de cache, fica entre 8 e 16 usuários. Em 64 usuários o pool comporta cerca de 37 a 40 requisições de 640 tokens, então o restante espera, e cada novo prefill que entra em um passo pausa os streams em andamento.

A correção é menos usuários por réplica. Nessa placa, 8 usuários por réplica atingiram a meta para metade das requisições e 16 usuários para um quarto, então a contagem de réplicas vem da meta, não do pico de throughput. Remova a configuração `--max-num-seqs 16`, porque em 32 usuários ela cortou a saída em 38 por cento e empurrou o primeiro token de 1.8 s para 12.3 s na mediana enquanto o P99 ITL ficou perto de 600 ms. Mantenha a admissão padrão e adicione réplicas até que o P99 ITL e o primeiro token atinjam a meta no horário mais movimentado.

A troca de motor é uma opção real, não uma correção. No mesmo pool em 64 usuários o SGLang manteve o P99 ITL em 114 ms e fez usuários esperarem 18,356 ms pelo primeiro token. O vLLM fez o inverso. Escolha o motor por qual dos dois números seus usuários perdoam, e meça o par na sua própria placa.

## Wrong turns

- "Reduza o lote para cada passo ficar mais rápido." Um teto em sequências não adiciona espaço. Ele escolhe quem espera, e o primeiro token então espera na fila. Em 32 usuários o teto custou 38 por cento da saída.
- "O throughput está bom, logo o servidor está bom." Em 32 usuários a saída ainda subiu enquanto nenhuma requisição atingia a meta. Throughput mede a conta, P99 ITL mede o usuário.
- "Encurte o comprimento máximo do modelo para caberem mais usuários." O pool continua do mesmo tamanho, então cabe o mesmo número de requisições de 640 tokens. Apenas um pool maior ou menos usuários mudam isso.
- "O outro motor é mais rápido." Ambos os motores escreveram quase os mesmos tokens por segundo em toda contagem de usuários. Eles diferiram em qual espera escolheram com o pool cheio, não em velocidade.
- "Defina um teto em 48 para o pool nunca encher." O teto em 48 sequências ativas deixou o P99 ITL em 1,329 a 1,373 ms, igual ao padrão. As pausas vêm dos prefills que compartilham cada passo, não apenas do número de sequências em andamento.

## Generalize

Quando um serviço opera além do seu joelho, todo ajuste de admissão troca uma latência por outra e nenhum deles adiciona capacidade. Meça os dois números voltados ao usuário junto com o throughput, encontre a última contagem de usuários que atende a ambos e dimensione réplicas a partir dessa contagem. Quando dois sistemas empatam em throughput, a diferença entre eles é a escolha que fazem na saturação, então leia a cauda do primeiro token e a cauda do stream lado a lado antes de trocar.

## Taught in

O manual do vLLM mede o sweep e os tetos na [página de ajuste de chat](../../../manuals/vllm-101/sections/3-1-tune-chat-for-many-users.md) e explica o passo compartilhado na [página de orçamento de tokens](../../../manuals/vllm-101/sections/8-2-why-one-token-budget-replaces-a-prefill-phase.md), o manual do SGLang cobre a fila na [página de admissão](../../../manuals/sglang-101/sections/2-3-admission-and-retraction.md) e os dois motores lado a lado na [página de leitura de benchmarks](../../../manuals/sglang-101/sections/5-3-reading-other-peoples-benchmarks.md), e a [lição de métricas de inferência](../../../phases/17-infrastructure-and-production/08-inference-metrics-goodput/docs/en.md) define os números.
