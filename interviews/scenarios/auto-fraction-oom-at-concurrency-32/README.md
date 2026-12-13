---
id: auto-fraction-oom-at-concurrency-32
title: Um pool em 5 por cento, e o servidor morreu mesmo assim
card: scenarios
kind: incident
level: 1
roles: [applied-ai-engineer, inference-engineer, ai-developer-relations-engineer]
rounds: [screen, debugging]
tags: [mem-fraction-static, oom, kv-pool, unified-memory, mlx, startup]
minutes: 15
lessons: []
manuals: [sglang-101#s-mem-fraction-static-and-startup-sizing]
practice: []
cheatsheet: []
related: [scenarios/startup-oom-shared-gpu]
updated: 2026-11-03
system:
  version: SGLang 0.5.22 com o backend MLX
  model: mlx-community/Qwen3-0.6B-4bit
  hardware: um laptop com memória unificada, compartilhada com os outros programas de uma sessão desktop
source:
  - manuals/sglang-101/capture/out/oom-exploratory.log
  - manuals/sglang-101/capture/out/server-default.log
  - manuals/sglang-101/capture/out/bench-random-c32.txt
  - manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md
---

## Situation

Um developer advocate prepara uma demo de workshop em um laptop. O servidor executa um modelo pequeno quantizado no backend MLX, iniciado apenas com o caminho do modelo e nada sobre memória. Requisições isoladas funcionam, e algumas pessoas ao mesmo tempo também. Para mostrar do que o laptop é capaz, o advocate executa o cliente de benchmark com 32 requisições simultâneas.

O servidor inteiro morre. O log termina com um erro do Metal, `Insufficient Memory`, e a árvore de processos desaparece. As linhas de decode logo antes da falha mostram 32 requisições em andamento, com uso de tokens em 0.05. O advocate conclui que o laptop não consegue atender 32 usuários e planeja fazer a demo com quatro.

## Evidence

- [a linha do pool da primeira inicialização](evidence/run-1-startup.txt)
- [as linhas do pool da segunda inicialização, minutos depois](evidence/run-2-startup.txt)
- [o benchmark com concorrência de 32 e a falha](evidence/the-crash.txt)
- [por que as duas inicializações dimensionaram o pool de forma diferente](evidence/why-the-two-starts-differ.txt)
- [como o manual interpreta a falha](evidence/how-to-read-the-crash.txt)
- [a linha do pool do servidor do kit, com fração explícita](evidence/the-kit-start.txt)
- [o mesmo benchmark contra o servidor do kit](evidence/the-benchmark-that-finished.txt)

## Questions

1. O pool estava quase vazio quando o servidor morreu. Onde estava a memória, se não estava no pool?
2. Duas inicializações do mesmo comando geraram dois tamanhos de pool. O que mudou entre elas?
3. Qual regra produziu a fração, e o que essa regra assume sobre a máquina?
4. Qual flag corrige isso, qual valor o kit de captura usou e como ficou o pool depois?
5. O que comprova a correção: uma linha de startup ou um resultado de benchmark?

## Walkthrough

1. **Leia as linhas de decode antes do erro.** Trinta e duas requisições mantinham 16,095 tokens, o que representa 5 por cento de um pool de 312,581 tokens. O pool havia reservado 33 GB e usava menos de 2 GB disso. O prefill seguinte precisou de memória de ativação fora do pool, mas o sistema operacional não tinha mais nada para entregar. Um buffer de comando com falha derrubou o scheduler, o processo pai recebeu um SIGQUIT e matou a árvore de processos. O servidor não ficou sem KV cache. Ele ficou sem todo o resto.
2. **Compare as duas linhas de inicialização.** A primeira inicialização viu 27.81 GB de memória de sistema disponível e deu ao pool um orçamento de 24.25 GB, para 227,022 tokens. A segunda inicialização, minutos depois, viu 38.29 GB e deu 33.39 GB, para 312,581 tokens. Nada mudou no SGLang. Outros programas no laptop usaram menos memória na segunda inicialização, então o snapshot de memória livre ficou maior e o pool cresceu junto.
3. **Leia a regra.** Ambos os orçamentos são 87.2 por cento da memória livre, porque a fração automática resolveu para 0.872. Nesse backend, a regra toma o menor de dois números: uma fração do working set do Metal e uma fração da memória do sistema disponível naquele instante, e o segundo é o snapshot que variou. A regra assume que a máquina pertence ao SGLang durante toda a vida do servidor. Um laptop com navegador e editor abertos não é essa máquina.
4. **Leia a correção na inicialização do kit.** O kit de captura passa `--mem-fraction-static 0.4`. Sua linha de inicialização mostra um snapshot de 48.49 GB e um orçamento de 19.39 GB, que é 0.4 do snapshot, para um pool de 181,574 tokens. Esse pool ainda comporta muito mais do que 32 requisições de 640 tokens precisam, então o pool menor não custou nada nessa carga de trabalho.
5. **Comprove com a mesma carga.** Contra o servidor do kit, o benchmark com concorrência de 32 concluiu todas as 128 requisições em 64.83 segundos. A linha de inicialização mostra a divisão. O resultado do benchmark mostra que o servidor sobreviveu à carga que o derrubava antes.

## Resolution

O laptop nunca foi o limite. A fração automática tomou 87 por cento da memória livre para um pool que a carga usava em 5 por cento, e deixou as ativações do prefill seguinte sem nada. Com `--mem-fraction-static 0.4`, o pool encolheu para 181,574 tokens e o mesmo benchmark concluiu 128 de 128 requisições com concorrência de 32.

A demo agora inicia com a fração definida, e o advocate lê duas linhas após cada alteração: `kv_budget` na linha do pool e `max_total_num_tokens` na linha de configurações. Nesse backend, a métrica de memória de cache marca 0.0, porque o pool MLX é alocado fora da contabilidade que a métrica lê, então a linha do pool no log é o número em que confiar.

## Wrong turns

- "O laptop não consegue atender 32 usuários." O pool comportava 312,581 tokens e 32 requisições usavam 5 por cento dele. A memória acabou fora do pool, onde a fração deixou pouco demais.
- "Aumente a fração para o pool ficar maior." O pool foi a causa. Ele tomou 87 por cento da memória livre e deixou as ativações sem memória. Reduza-a.
- "Reinicie o servidor, a segunda inicialização tinha mais memória." O snapshot muda com os outros programas na máquina, e a próxima inicialização pode encontrar menos. Defina a fração para que o pool não dependa do snapshot.
- "Defina a fração como 0.95 por segurança." Uma fração de 0.95 deixa 5 por cento para ativações, e a issue #39675 no manual relata exatamente essa falha no primeiro prefill.

## Generalize

Um pool quase vazio quando o processo morre indica que a memória foi para algum lugar que o pool não contabiliza. Em uma máquina que executa qualquer outra coisa, uma fração calculada a partir de um snapshot de memória livre é uma aposta no comportamento do restante da máquina durante toda a vida do servidor. Defina a fatia você mesmo, leia as duas linhas de inicialização que mostram o resultado e comprove uma correção de memória com a carga que a quebrou, não com uma inicialização que deu certo.

## Taught in

A página de memória do SGLang 101 registra a falha e a correção em [a falha que registramos](../../../manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md#the-crash-we-recorded) e [nossa posição: defina a fração você mesmo em qualquer máquina compartilhada](../../../manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md#our-position-set-the-fraction-yourself-on-any-shared-machine).
