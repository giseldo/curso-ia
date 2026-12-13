---
id: prefix-cache-inflated-benchmark
title: Mais carga gerou um primeiro token mais rápido
card: scenarios
kind: incident
level: 3
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [benchmark, prefix-cache, ttft, experiment-hygiene]
minutes: 25
lessons: [phases/17-infrastructure-and-production/22-load-testing-llm-apis]
manuals: [sglang-101#s-sglang-benchmark-serving, vllm-101#s-benchmark-your-server-in-15-minutes]
practice: []
cheatsheet: [inference-load-testing, sglang-serving]
related: [inference-serving/prefix-cache-order, inference-serving/goodput-sets-the-cap]
updated: 2026-11-03
system:
  version: SGLang 0.5.22
  model: Qwen/Qwen3-30B-A3B-Instruct-2507
  hardware: uma GB10 (DGX Spark)
source:
  - manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md
  - manuals/sglang-101/capture/gpu/out-gb10/server-default.command.txt
  - manuals/sglang-101/capture/gpu/out-gb10/bench-random-c8.txt
  - manuals/sglang-101/capture/gpu/out-gb10/bench-random-c32.txt
  - manuals/sglang-101/capture/gpu/out-gb10/server-default.log
  - manuals/sglang-101/capture/gpu/out-l4/prefix-cache-flush.txt
---

## Situation

Um kit de benchmark inicia um servidor SGLang com `Qwen/Qwen3-30B-A3B-Instruct-2507` e executa uma varredura de carga contra ele. Cada execução envia prompts aleatórios de 512 tokens e pede 128 tokens de volta. O kit executa cada teto de concorrência uma vez, um após o outro, no mesmo servidor.

O relatório diz que um teto de 8 deu uma mediana de primeiro token de 677.61 ms, e um teto de 32 deu 390.38 ms. Quatro vezes mais carga gerou um primeiro token mais rápido. Um colega quer publicar o resultado como "o scheduler fica mais eficiente sob carga". Você revisa a execução antes de ela sair.

## Evidence

- [O comando do servidor](evidence/server-command.txt)
- [O bloco de primeiro token no teto de 8](evidence/ttft-cap-8.txt)
- [O bloco de primeiro token no teto de 32](evidence/ttft-cap-32.txt)
- [Os argumentos do cliente](evidence/client-arguments.txt)
- [Duas linhas de prefill da execução no teto de 32](evidence/prefill-lines.txt)
- [Os mesmos tetos com três seeds](evidence/three-seed-rerun.txt)
- [Uma carga quatro vezes seguidas](evidence/flush-test.txt)

## Questions

1. Quais explicações explicam uma mediana de primeiro token que cai quando a carga sobe? Nomeie pelo menos duas antes de ler os logs.
2. A média e o P99 no teto de 32 são muito maiores que a mediana. O que esse formato diz a você?
3. O que nos argumentos do cliente faz duas execuções enviarem os mesmos prompts?
4. O que as linhas de prefill provam, e o que elas não provam?
5. Como você executa a varredura novamente para que o resultado seja confiável?

## Walkthrough

1. **Desconfie de uma única amostra.** Nenhum modelo de fila reduz o tempo até o primeiro token sob mais carga. Cada teto rodou uma vez, então o primeiro suspeito é o método, não o scheduler. Anote as causas candidatas: um cache quente, um clock de GPU diferente, um pool diferente ou ruído em uma execução.
2. **Leia a distribuição inteira.** No teto de 32 a mediana foi 390.38 ms, mas a média foi 1166.51 ms e o P99 foi 2910.22 ms. Uma mediana muito abaixo da média diz que as requisições se dividiram em um grupo rápido e um grupo lento. Algo tornou parte das requisições barata.
3. **Leia as flags do cliente.** A execução usou o dataset aleatório com `seed=7` e `flush_cache=False`. A mesma seed envia os mesmos primeiros prompts em toda execução. Nada limpou o cache entre execuções no mesmo servidor.
4. **Leia o log do servidor.** Dois lotes de prefill admitiram 14 e 15 requisições que precisavam de um token novo cada, com 6879 e 7634 tokens em cache. Esses prompts já estavam no cache da execução anterior. Um prompt em cache pula seu prefill, então seu primeiro token chega rápido.
5. **Conte, depois teste.** O manual contou as linhas de prefill de cada execução. No teto de 32, 64 dos 128 prompts estavam no cache antes de a execução começar. No teto de 8, 16 dos 64 estavam. Metade das requisições teve a vantagem em 32, e um quarto em 8. Então mude a variável que a leitura culpa: rode cada teto com três seeds, e o resultado de 677.61 ms não volta.

## Resolution

O prefix cache produziu o resultado. O kit reutilizou uma seed e um servidor e nunca deu flush no cache, então cada execução encontrou os prompts da execução anterior. A varredura com seeds 1, 2 e 3 deu mediana de 209.98 ms no teto de 8 e 416.37 ms no teto de 32. Com execuções limpas, o primeiro token fica mais lento conforme o teto cresce, como a fila prevê.

A correção é um protocolo, não uma flag do servidor:

1. Comece cada execução com o cache vazio. Passe `--flush-cache` para o cliente de benchmark, chame `POST /flush_cache` ou reinicie o servidor.
2. Verifique se o flush rodou. O servidor só faz flush quando nenhuma requisição está rodando ou esperando.
3. Use uma nova seed para cada execução, para que o cliente envie prompts novos.
4. Registre `sglang:cached_tokens_total` antes e depois de cada execução, e escreva os tokens em cache ao lado do resultado.

Um teste separado em uma L4 mediu o tamanho do efeito. Uma repetição sem flush registrou um TTFT mediano cerca de 4.8 vezes menor que a execução limpa. Depois de um flush, voltou para perto da execução limpa.

## Wrong turns

- "O scheduler faz batching melhor em um teto alto." Uma fila só pode adicionar tempo de espera. A mediana caiu porque o cache removeu trabalho de prefill.
- "Desligue o prefix cache para o benchmark." A produção roda com o cache ligado. Resete entre execuções e registre os hits, para que o teste meça o servidor real.
- "Rode mais requisições em cada teto com a mesma seed." Mais requisições com a mesma seed repetem os mesmos prompts e mantêm o cache quente.
- "Culpe o clock da GPU." Uma mudança de clock pode mover um resultado, mas as linhas de prefill mostram tokens em cache, algo que uma mudança de clock não consegue criar.

## Generalize

Um benchmark que repete suas entradas mede seu próprio cache. Antes de confiar em um resultado que vai contra a direção esperada, leia a distribuição completa, verifique qual estado é carregado entre execuções e mude a única variável que sua explicação culpa. Rode três seeds por ponto e reporte o intervalo. O tempo por token é menos exposto a esse erro do que o primeiro token, porque um cache hit remove trabalho de prefill e deixa o trabalho de decode igual.

## Taught in

A [seção de benchmark de SGLang 101](../../../manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md#reset-the-prefix-cache-between-runs) encontra esse resultado e sua causa, e a [lição de testes de carga](../../../phases/17-infrastructure-and-production/22-load-testing-llm-apis/) explica por que prompts idênticos em loop testam apenas um ponto.
