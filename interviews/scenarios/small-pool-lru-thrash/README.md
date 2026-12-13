---
id: small-pool-lru-thrash
title: Thrash de LRU em um pool pequeno, depois um crash
card: scenarios
kind: incident
level: 3
roles: [inference-engineer, agentic-ai-engineer]
rounds: [debugging, ml-depth]
tags: [eviction, radix-cache, kv-pool, lru, cuda-graphs, multi-turn]
minutes: 25
lessons: [phases/17-infrastructure-and-production/06-sglang-radixattention]
manuals: [sglang-101#s-eviction-policies-and-hicache, sglang-101#s-operating-sglang, sglang-101#s-mem-fraction-static-and-startup-sizing, sglang-101#s-forwardmode-and-cuda-graphs]
practice: []
cheatsheet: []
related: [scenarios/request-id-at-prompt-start]
updated: 2026-12-05
system:
  version: SGLang 0.5.22
  model: Qwen/Qwen3-0.6B
  hardware: a segunda L4 compartilhada de um nó com duas GPUs, sem trava de clock
source:
  - manuals/sglang-101/capture/gpu/out-l4/eviction-multiturn.txt
  - manuals/sglang-101/capture/gpu/out-l4/small-pool-crash.txt
  - manuals/sglang-101/sections/3-5-eviction-policies-and-hicache.md
  - manuals/sglang-101/sections/7-1-operating-sglang.md
---

## Situation

Um assistente de código mantém uma sessão para cada usuário e reenvia todo o histórico a cada turno. O time serve um modelo pequeno com SGLang em uma GPU que outro time também usa, então define `--max-total-tokens 8192` para deixar espaço ao vizinho. Em um teste de carga com 24 sessões de 6 turnos a 8 usuários simultâneos, os primeiros turnos são rápidos. A partir do quarto turno o primeiro token leva até 716 ms, e o endpoint de métricas mostra a taxa de acerto de cache caindo para zero.

Então dois tipos de falha aparecem. Em algumas execuções o servidor para com `CUDA error: an illegal memory access was encountered`. Em outras execuções o log para sem erro enquanto a GPU fica em 100 por cento e todo cliente espera. O time suspeita da política de despejo e pergunta se deve trocar de `lru` para `lfu`.

## Evidence

- [a engine, o modelo e o trace multi-turno](evidence/trace-and-pool.txt)
- [a taxa de acerto no trace inteiro e por turno, por tamanho de pool e política](evidence/hit-rate-by-turn.txt)
- [a mediana de tempo até o primeiro token nos turnos 5 e 6](evidence/ttft-at-late-turns.txt)
- [o comando do servidor, o trace e a contagem de aborts e travamentos por variante](evidence/aborts-and-hangs.txt)
- [o abort, o travamento e o que escondeu a falha](evidence/where-it-stopped.txt)

## Questions

1. O que o despejo remove, o que ele nunca remove, e como `lru` escolhe a vítima?
2. Leia as taxas de acerto por turno da primeira linha. Descreva o padrão em palavras e nomeie o mecanismo por trás dele.
3. No mesmo tamanho de pool, `lfu` e `slru` mantiveram os turnos finais vivos. O que isso diz sobre o working set, e o que mais resolve?
4. Ambas as falhas param em uma única chamada do scheduler. Quais duas mudanças fizeram a falha desaparecer, e o que cada uma custa?
5. Ordene as correções: pool maior, política diferente, grafos desligados, launch blocking. Qual você coloca em produção, qual você testa e qual nunca vai para produção?

## Walkthrough

O despejo remove tokens em cache que nenhuma requisição em execução segura, a partir das folhas da árvore radix. Ele nunca remove o KV de uma requisição em execução. Com a política padrão a folha com o acesso mais antigo sai primeiro. Essa regra assume que a próxima requisição se parece com as recentes.

O trace na primeira listagem quebra essa premissa. Vinte e quatro sessões se revezam a uma concorrência de 8, e todo turno reenvia um histórico que cresce. A segunda listagem mostra o que o pool fez com isso. Com 8,192 tokens e `lru`, a taxa de acerto por turno foi 0.11, 0.31 e 0.58 nos três primeiros turnos, depois 0.39, 0.016 e 0.013. No turno 5 o ciclo de 24 históricos crescentes era maior que o pool. A política despejava o prefixo de cada sessão logo antes de essa sessão voltar, então quase todo turno tardio pagou um prefill completo. No trace inteiro a taxa de acerto foi 0.19 em ambas as execuções limpas.

O mesmo pool com `lfu` atingiu 0.375 no trace e manteve 0.34 e 0.25 nos turnos 5 e 6. Com `slru` foi 0.367, com 0.31 e 0.26. Assim, as políticas de frequência ajudaram exatamente onde o pool era pequeno demais para as sessões que retornam. As linhas abaixo mostram a correção real. Em 16,384 tokens, `lru` atingiu 0.685 e a taxa de acerto subiu para 0.83 no turno 6. O pool padrão deu 0.687. Toda política que rodamos nos pools maiores pousou perto de 0.69. A terceira listagem transforma isso em tempo. Nos turnos 5 e 6 a mediana de primeiro token foi 699 e 449 ms em uma execução `lru` e 716 e 355 ms na outra, 143 a 214 ms com `lfu` ou `slru`, e 56 a 160 ms com os pools maiores. A placa não tinha trava de clock, então compare esses números apenas entre si.

A quarta listagem é a contagem de falhas. Com os padrões, CUDA graphs e o overlap scheduler ligados, 6 execuções deram 1 abort, 3 travamentos e 2 execuções limpas. Com `CUDA_LAUNCH_BLOCKING=1`, 3 de 3 foram limpas. Com `--disable-cuda-graph`, 4 de 4 foram limpas. Quando o cache hierárquico estava ligado, 1 de 3 ainda abortou. A quinta listagem mostra que o abort e todo travamento pararam no mesmo lugar, a chamada synchronize que espera pela cópia de um resultado de decode, sob o event loop de overlap. A falha não apareceu com lançamentos serializados nem com grafos desligados, então nenhum traceback nomeia o kernel. Nada foi reportado upstream.

## Resolution

Dois problemas estavam empilhados um sobre o outro. O pool era menor que o working set das sessões que retornam, então `lru` entrou em thrashing a partir do turno 4. Sob esse despejo pesado, o caminho padrão com CUDA graphs e overlap scheduler atingiu a falha de memória ou travou em 4 de 6 execuções.

Cresça o pool primeiro. Em 16,384 tokens o mesmo trace atingiu taxa de acerto de 0.685 com a política padrão, e os turnos tardios mantiveram de 56 a 160 ms até o primeiro token. Se um teto como `--max-total-tokens` define o pool, aumente o teto. Se a memória o define, em uma placa compartilhada isso significa um `--mem-fraction-static` maior ou um KV cache em FP8, não uma nova política. Depois leia `max_total_num_tokens` no log de inicialização para confirmar o novo tamanho. Depois meça a política novamente. Nesse trace uma política diferente só compensou no tamanho de pool que era pequeno demais.

Para o crash, desligue CUDA graphs com `--cuda-graph-backend-decode disabled --cuda-graph-backend-prefill disabled` enquanto o pool for pequeno. A evidência rodou `--disable-cuda-graph` no SGLang 0.5.22, que aceita ambas as grafias, e o SGLang 1.0 recusa a flag antiga na inicialização. Em nossa L4 com um modelo 8B, grafos economizaram cerca de 1 por cento de cada passo de decode, então meça o custo no seu modelo. Um pool maior parou o thrashing, mas não contamos crashes nos pools maiores, então trate-o como não testado para a falha. Mantenha `CUDA_LAUNCH_BLOCKING=1` apenas para depuração.

## Wrong turns

- "Troque para lfu e coloque em produção." Uma política de frequência mantém o prompt popular de ontem na memória e faz o prompt de hoje pagar por isso. Ela ajudou aqui apenas porque o pool era pequeno demais, e o pool maior igualou todas as políticas.
- "Defina CUDA_LAUNCH_BLOCKING=1 em produção." Isso escondeu a falha em 5 de 5 execuções, e faz todo lançamento de kernel esperar pelo anterior. Use para depurar, nunca para servir.
- "Ligue o cache hierárquico para parar o crash." Com o tier de host ligado, 1 de 3 execuções ainda abortou. O tier de host guarda prefixos despejados, ele não muda o caminho que falhou.
- "Aumente o teto de requisições em execução para as sessões não esperarem." Mais requisições em execução seguram mais do pool, então o despejo fica mais pesado, e a taxa de acerto cai ainda mais.

## Generalize

Quando uma taxa de acerto cai em turnos posteriores enquanto os iniciais vão bem, o working set ultrapassou o cache. Dimensione o cache antes de ajustar sua política, porque uma política apenas escolhe qual parte de um conjunto pequeno demais perder. E quando uma falha aparece apenas sob um formato de carga, mude o caminho de execução uma chave por vez, e mantenha a chave que serializa o trabalho para o depurador, não para os usuários.

## Taught in

O manual do SGLang mede o trace e as políticas na [página de despejo e HiCache](../../../manuals/sglang-101/sections/3-5-eviction-policies-and-hicache.md), registra o crash na [página de operação](../../../manuals/sglang-101/sections/7-1-operating-sglang.md), dimensiona o pool na [página de fração de memória](../../../manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md) e pesa os grafos na [página de CUDA graphs](../../../manuals/sglang-101/sections/4-1-forwardmode-and-cuda-graphs.md), e a [lição de RadixAttention](../../../phases/17-infrastructure-and-production/06-sglang-radixattention/docs/en.md) constrói a árvore que as políticas percorrem.
