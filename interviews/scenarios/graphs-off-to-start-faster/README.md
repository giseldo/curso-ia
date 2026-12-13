---
id: graphs-off-to-start-faster
title: Grafos CUDA desligados para iniciar mais rápido
card: scenarios
kind: incident
level: 2
roles: [inference-engineer]
rounds: [debugging, ml-breadth, design-review]
tags: [cuda-graphs, cold-start, startup, decode, tpot, autoscaling]
minutes: 20
lessons: []
manuals: [sglang-101#s-forwardmode-and-cuda-graphs, sglang-101#s-operating-sglang]
practice: []
cheatsheet: [sglang-serving]
related: [scenarios/cold-start-on-gb10, scenarios/thermal-throttle-voided-ab-test]
updated: 2026-11-03
system:
  version: SGLang 0.5.22
  model: Qwen/Qwen3-30B-A3B-Instruct-2507
  hardware: um GB10 com 128 GB de memória unificada
source:
  - manuals/sglang-101/capture/gpu/out-gb10/server-no-cuda-graph.command.txt
  - manuals/sglang-101/capture/gpu/out-gb10/server-default.command.txt
  - manuals/sglang-101/capture/gpu/out-gb10/server-default.log
  - manuals/sglang-101/capture/gpu/out-gb10/server-no-cuda-graph.log
  - manuals/sglang-101/capture/gpu/out-gb10/bench-random-c1.txt
  - manuals/sglang-101/capture/gpu/out-gb10/no-cuda-graph-bench-random-c1.txt
  - manuals/sglang-101/capture/gpu/out-gb10/bench-random-c8.txt
  - manuals/sglang-101/capture/gpu/out-gb10/no-cuda-graph-bench-random-c8.txt
  - manuals/sglang-101/sections/4-1-forwardmode-and-cuda-graphs.md
  - manuals/sglang-101/sections/7-1-operating-sglang.md
---

## Situation

Uma equipe executa `Qwen/Qwen3-30B-A3B-Instruct-2507` em nós GB10 atrás de um autoscaler. Novos pods levam mais de seis minutos para ficar prontos, então o autoscaler sobe pods extras durante cada rampa e a conta cresce. Um engenheiro lê o log de inicialização, vê que ele captura grafos CUDA duas vezes e propõe desabilitar ambos os backends de grafo: "captura é custo puro de startup, e a captura de prefill sozinha leva meio minuto". Um revisor bloqueia a mudança: "grafos são o que deixam o decode rápido, você vai dobrar o tempo por token".

Ambos leram o mesmo log e nenhum dos dois mediu. O pod foi reiniciado com cada configuração, e a saída do kit para ambos os servidores está no disco compartilhado.

## Evidence

- [o comando do servidor com ambos os backends de grafo desabilitados](evidence/the-change.txt)
- [o fim da inicialização no servidor padrão, com a linha de timings](evidence/startup-with-graphs.txt)
- [as fases de inicialização do servidor sem grafos](evidence/startup-without-graphs.txt)
- [TPOT mediano e saída com e sem grafos, três seeds, 1 a 64 usuários](evidence/decode-on-the-gb10.txt)
- [uma execução do kit com um usuário com grafos ligados](evidence/one-user-with-graphs.txt)
- [a mesma execução do kit com um usuário com grafos desligados](evidence/one-user-without-graphs.txt)
- [a posição do manual sobre grafos, memória e inicialização](evidence/the-position.txt)

## Questions

1. Pela linha de timings da inicialização, para onde vão os seis minutos, e quanto disso é captura de grafo?
2. O que um grafo CUDA remove de um passo de decode, e em qual modelo e GPU essa remoção vale mais?
3. Leia as duas execuções do kit com um usuário. O que os grafos mudaram no intervalo típico entre tokens, e o que mudaram no pior caso?
4. A tabela de três seeds mostra um resultado no GB10 que difere do resultado na L4 no manual. Por que duas placas discordariam sobre o mesmo recurso?
5. Desabilitar os grafos resolve o autoscaler? O que resolve?
6. Quando o revisor estaria certo? Nomeie o formato do modelo e a carga.

## Walkthrough

1. **Leia a linha de timings do servidor padrão.** Ela traz `load_weight=323.61`, `kv_cache_allocation=2.09`, `scheduler_e2e=369.03`, `cuda_graph={prefill=35.06, decode=4.61, ...}` e `tokenizer_e2e=373.52`. O carregamento dos pesos consome 323.61 s de uma inicialização de 373.52 s. A captura de prefill levou 35.06 s e a captura de decode 4.61 s. As capturas também custam memória: a seção informa 2.14 GB para prefill e 1.73 GB para decode.
2. **Leia a inicialização sem grafos.** O servidor registrou que o grafo de prefill foi desabilitado porque a config resolveu o backend para `disabled`, alocou um pool de 258017 tokens contra 227243 com grafos, e terminou com `scheduler_e2e=341.39` e `tokenizer_e2e=346.34`, com todo campo de grafo em 0.00. Seu carregamento de pesos foi de 322.24 s. Logo a mudança economizou o tempo de captura e comprou um pool maior, e o start ainda levou 346.34 s, porque 322.24 s de carregamento de pesos estão dentro dele.
3. **Saiba o que um grafo economiza.** Um passo de decode é formado por centenas de pequenos lançamentos de kernel, um token por requisição cada. Um grafo os grava uma vez e os reproduz com uma chamada de CPU. A economia é tempo de lançamento, um custo fixo por passo que importa quando o passo em si é curto: um modelo denso pequeno em uma GPU rápida com batch 1 é o caso para o qual o mecanismo foi construído.
4. **Leia a tabela de três seeds.** Nesse modelo mixture-of-experts no GB10, o TPOT mediano foi 32.52 ms com grafos contra 33.09 sem eles com um usuário, 102.21 contra 104.77 com 8 usuários e 254.06 contra 253.77 com 64. A saída foi 29.14 contra 28.72, 74.11 contra 73.46 e 235.38 contra 235.79. A leitura do manual: um passo desse modelo leva cerca de 32 ms no batch 1, a largura de banda de memória define esse tempo, e o tempo de lançamento que um grafo remove é pequeno perto dele.
5. **Leia as execuções isoladas do kit.** Com um usuário e grafos ligados: TPOT mediano de 30.84 ms, ITL mediano de 30.79 e ITL P99 de 32.21. Sem grafos: 31.29, 31.40 e 41.72. As medianas concordam com a tabela de três seeds. O ITL P99 se moveu mais, de 32.21 para 41.72 ms, mas essas são execuções isoladas sem registro de clock, então a cauda é uma pista para medir, não um resultado. Com 8 usuários, o kit leu 97.30 contra 100.03 ms. Não use a coluna de primeiro token dessas execuções para a comparação, porque o kit nunca limpou o cache entre execuções.
6. **Leia a posição.** Mantenha os grafos ligados e dimensione-os para o seu tráfego. Não os desligue para corrigir memória; reduza `--cuda-graph-max-bs-decode` ou `--mem-fraction-static` no lugar. No GB10 os grafos mudaram o decode em 3 por cento ou menos, e na L4 com um modelo denso de 8B eles economizaram cerca de 1 por cento de cada passo. A flag antiga `--disable-cuda-graph` ainda funciona na v0.5.22 e está depreciada em favor das duas flags por fase no comando.

## Resolution

Nenhum dos dois engenheiros estava certo sobre a magnitude. Desabilitar os grafos economizou a captura, 35.06 s para prefill e 4.61 s para decode, e a inicialização ainda levou 346.34 s em vez de 373.52, porque 322.24 s de carregamento de pesos dominam o início. Do lado do decode, o medo do revisor não se concretizou nesse modelo e placa: o tempo mediano por token mudou 3 por cento ou menos de 1 a 64 usuários, e a saída ficou dentro da variação entre seeds.

Portanto a mudança não resolve a rampa, e o carregamento dos pesos é o problema a atacar. Mantenha os pesos em um disco local, mantenha o servidor rodando entre rampas, monte os caches de kernel e o cache de modelo em volumes que sobrevivam ao pod, e defina o probe de readiness e a política de scale-up a partir dos 373.52 s medidos, como descreve a página de operação. Mantenha os grafos ligados, porque um servidor sem grafos de decode paga tempo de lançamento em cada token para cada usuário, e esse custo aparece em modelos densos menores onde o passo é curto. Se a equipe quiser a memória de volta, a alavanca é `--cuda-graph-max-bs-decode`, não a captura em si. Antes de qualquer mudança desse tipo, meça o par com registro de clock e três seeds, como fez a tabela, e leia tanto a cauda quanto a mediana.

## Wrong turns

- "Captura é custo puro de startup, então remova." São 35.06 mais 4.61 s de uma inicialização que gasta 323.61 s carregando pesos. Removê-la moveu o início de 373.52 para 346.34 s e deixou o problema da rampa intacto.
- "Sem grafos o tempo por token dobra." Nesse modelo mixture-of-experts no GB10, o TPOT mediano foi de 32.52 para 33.09 ms com um usuário e de 254.06 para 253.77 com 64. O passo é limitado pela largura de banda de memória, não por lançamentos.
- "O resultado do GB10 decide para todo modelo." Na L4 com um modelo denso de 8B os grafos economizaram cerca de 1 por cento de cada passo, e em um modelo pequeno em uma GPU rápida a fatia de lançamento é ainda maior. A economia é uma propriedade da duração do passo.
- "Desligue os grafos para recuperar o pool de KV." O pool cresceu de 227243 para 258017 tokens, mas o manual orienta reduzir o tamanho do lote de grafo ou a fração de memória no lugar, para que o decode mantenha seus grafos.
- "Leia a coluna de primeiro token do kit para decidir sobre a cauda." O kit nunca limpou o cache entre execuções, então o primeiro token não é comparável. A diferença de ITL P99 com um usuário, 32.21 contra 41.72 ms, precisa primeiro de uma execução com seeds e registro de clock.

## Generalize

Leia para onde vai o tempo antes de remover uma fase. Uma inicialização, como um passo de decode, é uma soma de partes de tamanhos muito diferentes, e a parte fácil de remover raramente é a parte que domina. Meça o custo e o ganho de um recurso no seu próprio modelo e GPU, na sua carga, com seeds e registro de clock, porque uma economia real em uma duração de passo é ruído em outra.

## Taught in

O manual do SGLang mede o par no GB10 e na L4 na [página de grafos CUDA](../../../manuals/sglang-101/sections/4-1-forwardmode-and-cuda-graphs.md#what-we-measured-on-a-gb10) e divide um cold start em suas fases na [página de operação](../../../manuals/sglang-101/sections/7-1-operating-sglang.md#cold-start-is-weights-plus-compilers).
