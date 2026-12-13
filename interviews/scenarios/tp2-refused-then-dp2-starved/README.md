---
id: tp2-refused-then-dp2-starved
title: Tensor parallel recusado, data parallel faminto
card: scenarios
kind: incident
level: 3
roles: [inference-engineer, forward-deployed-ai-engineer]
rounds: [debugging, system-design]
tags: [tensor-parallel, data-parallel, shared-gpu, kv-pool, load-balancing, round-robin]
minutes: 25
lessons: []
manuals: [sglang-101#s-tp-size-dp-size-and-attn-dp-size, sglang-101#s-mem-fraction-static-and-startup-sizing]
practice: []
cheatsheet: []
related: [scenarios/startup-oom-shared-gpu, scenarios/load-knee-and-admission-cap]
updated: 2026-11-03
system:
  version: SGLang 0.5.22
  model: Qwen/Qwen3-8B
  hardware: um nó com duas GPUs L4, a segunda compartilhada com pods de outro time
source:
  - manuals/sglang-101/capture/gpu/incidents/l4-tp-unbalanced-memory.txt
  - manuals/sglang-101/capture/gpu/out-l4/server-dp2.log
  - manuals/sglang-101/capture/gpu/out-l4/server-dp2-tokens.log
  - manuals/sglang-101/sections/6-1-tp-size-dp-size-and-attn-dp-size.md
  - manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md
---

## Situation

Um time serve `Qwen/Qwen3-8B` a partir de uma L4 e quer mais capacidade. O nó tem uma segunda L4, então o plano é usar ambas. A primeira tentativa é `--tp-size 2`. O servidor morre dois segundos após o NCCL subir, com um `RuntimeError` que diz que a capacidade de memória está desbalanceada e que algumas GPUs podem estar ocupadas por outros processos. Uma olhada rápida no nó mostra dois pods pequenos de outro time na segunda placa.

A segunda tentativa é `--dp-size 2`, duas cópias do modelo atrás de um controlador. Ela inicia, e o time executa sua varredura de carga. Em 64 usuários o par entrega menos saída por segundo do que a placa única entregava, e cada primeiro token leva muitos segundos. Uma pessoa do outro time sugere que o nó em si está meio quebrado e pede um chamado de hardware. Você é chamado para ler os logs primeiro.

## Evidence

- [o que a segunda GPU continha minutos antes da inicialização](evidence/the-other-tenant.txt)
- [a inicialização tensor parallel, dois segundos após o NCCL subir](evidence/tp2-refused.txt)
- [a inicialização data parallel: os pesos e o pool de cada rank](evidence/dp2-two-pools.txt)
- [quatro linhas de decode dos dois ranks sob uma carga de 64 requisições](evidence/dp2-under-load.txt)
- [o que a verificação tensor parallel faz, e por que está certa](evidence/the-check-and-the-rule.txt)
- [como o método padrão de balanceamento de carga encheu a cópia pequena](evidence/what-round-robin-did.txt)
- [o mesmo par com requisições roteadas por contagem de tokens](evidence/routed-by-tokens.txt)

## Questions

1. O que a verificação tensor parallel compara, e por que a inicialização data parallel passou onde ela falhou?
2. As duas cópias carregaram os mesmos pesos. Por que um pool é um oitavo do outro?
3. Sob carga, qual rank segurou a fila e qual ficou quase ocioso? Qual padrão enviou o trabalho para lá?
4. Duas cópias com pools iguais teriam dobrado a capacidade? O que você leria antes de afirmar isso?
5. Nomeie duas correções que mantêm ambas as placas e uma que não mantém, e diga qual delas o manual mediu.

## Walkthrough

1. **Leia a verificação no erro de tensor parallel.** Antes de carregar pesos, cada rank mede sua memória livre, e o grupo guarda o menor valor. Se esse valor estiver abaixo de 90 por cento da memória livre local, o servidor para. O erro imprime os três números: a memória livre antes de carregar, 18.28 GB, a memória local da placa, e 90 por cento dessa memória local, 19.53 GB, como a linha de corte. A segunda placa tinha 3,506 MiB em uso por dois pods de 1,746 MiB cada, e isso a colocou abaixo da linha. Nenhuma flag desliga essa verificação nesta versão. A verificação está certa em parar, porque cada rank de um grupo tensor parallel guarda a mesma fatia dos pesos e o mesmo pool, então a menor placa definiria o pool para ambos.
2. **Leia por que data parallel iniciou.** Cada cópia dimensiona seu próprio pool, então não há verificação de equilíbrio. Ambos os ranks carregaram 15.28 GB de pesos. O rank 0 então tinha 6.59 GB livres e o rank 1 tinha 3.17 GB, porque os pods seguravam o restante. Os pools saíram em 24,094 tokens contra 2,925. Quatro requisições de 640 tokens enchem o pequeno.
3. **Leia as quatro linhas de decode.** O rank 1 rodou 4 requisições com uso de tokens de 0.82 a 0.87, escreveu cerca de 25 tokens por segundo e tinha 59 requisições na fila. O rank 0 rodou de 1 a 3 requisições com uso de 0.02 a 0.07, escreveu menos de 10 tokens por segundo e não tinha fila. O método padrão do controlador, `auto`, resolve para `round_robin` fora de desagregação, e round robin não olha para pools nem filas. O benchmark mantém 64 requisições abertas, então 63 delas ficaram na cópia pequena, 4 rodando e 59 esperando, e o cliente não pôde enviar mais trabalho à cópia grande até a cópia pequena devolver um slot.
4. **Coloque um número na perda.** Em 64 usuários o par deu 41.7 tokens por segundo contra 250.9 em uma L4, e a mediana do P99 de tempo até o primeiro token em três seeds foi 391 segundos para o par e 33.4 para uma L4. O par também rodou a 765 e 675 MHz nas duas maiores cargas, abaixo do piso de clock, enquanto a placa única rodou a 1,320 e 1,080 MHz, então parte da perda é o clock. Até 4 usuários o par já era de 16 a 41 por cento mais lento, por um motivo que o manual não isolou.
5. **Leia a única correção que foi medida.** Com `--load-balance-method total_tokens`, cada requisição vai para a cópia que guarda menos tokens. O mesmo par desigual então deu 114.7 tokens por segundo em 64 usuários, contra 41.7 com round robin e 250.9 em uma placa, e a mediana de primeiro token caiu de 4,763 para 3,977 ms. O clock foi 1,020 MHz nessa execução contra 675 antes, então parte desse ganho pode ser a placa. O manual não mediu um par com pools iguais, e não mediu dois servidores atrás de um gateway com pesos. Sua expectativa é que paralelismo de dados só adiciona capacidade quando cada cópia tem aproximadamente o mesmo pool.

## Resolution

O nó não está quebrado. A segunda placa carrega outro inquilino, e ambos os layouts responderam a esse fato à sua maneira: a verificação de equilíbrio parou o primeiro layout antes de carregar, e o segundo layout deu a uma cópia um pool de 2,925 tokens e depois alimentou-a com uma requisição a cada duas. O time voltou para uma L4 no tráfego de produção, porque ela venceu o par em toda carga, e pediu para moverem os pods. Com duas placas inteiras, eles iniciarão `--dp-size 2` novamente e só o aceitarão depois que as duas linhas `#tokens` dos ranks `DP0` e `DP1` lerem aproximadamente o mesmo.

O par de linhas de decode é a evidência para essa leitura: o rank com o pool pequeno segurou 59 requisições em espera enquanto o rank com o pool grande usava de 2 a 7 por cento do seu pool. Rotear por contagem de tokens elevou o par de 41.7 para 114.7 tokens por segundo em 64 usuários e ainda perdeu para a placa única, então o pool, e não o roteador, é o limite a corrigir.

## Wrong turns

- "Tensor parallel foi recusado, então use data parallel, que inicia." Iniciar não é servir. Leia a linha `#tokens` de todo rank antes do teste de carga, porque cada cópia dimensiona seu próprio pool e ninguém os compara entre si.
- "Baixe a fração de memória para a verificação de tensor parallel passar." A verificação compara memória livre antes de os pesos carregarem, não a fração. A placa menor ainda definiria o pool para ambos os ranks.
- "Round robin é justo, então a perda deve ser do hardware." Round robin não lê pools nem filas. Em 64 requisições abertas, 63 ficaram na cópia com o pool pequeno.
- "Corrija o roteamento e as duas cópias vão dobrar o throughput." Roteado por tokens, o par deu 114.7 tokens por segundo contra 250.9 de uma placa. O pool pequeno ainda está lá, e parte do ganho foi um clock mais alto.

## Generalize

Um layout paralelo é uma promessa de que cada membro carrega uma parcela igual. Paralelismo de tensor verifica essa promessa antes de carregar e para quando uma placa está curta. Paralelismo de dados não faz verificação alguma e dá a cada cópia o que sobrou na placa dela, então uma placa compartilhada vira uma cópia pequena que um roteador cego enche primeiro. Antes de adicionar uma GPU, leia o que mais mora nela, e após a inicialização, leia a linha de pool de cada rank. Capacidade que você não verificou por rank é uma soma que não fecha.

## Taught in

A página de paralelismo de SGLang 101 registra ambas as inicializações e a correção de roteamento em [o que aconteceu em duas L4s](../../../manuals/sglang-101/sections/6-1-tp-size-dp-size-and-attn-dp-size.md#what-happened-on-two-l4s) e [paralelismo de dados no mesmo par perdeu](../../../manuals/sglang-101/sections/6-1-tp-size-dp-size-and-attn-dp-size.md#data-parallelism-on-the-same-pair-lost), e a página de memória explica por que um pool é dimensionado pela memória livre da própria placa em [como o SGLang decide a divisão](../../../manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md#how-sglang-decides-the-split).
