---
id: two-copies-served-less-than-one
title: Duas cópias data-parallel, menos saída que uma placa
card: inference-serving
kind: debug
level: 3
roles: [inference-engineer]
rounds: [debugging, system-design]
tags: [data-parallel, kv-pool, round-robin, load-balance, shared-gpu]
minutes: 10
lessons: []
manuals: [sglang-101#s-tp-size-dp-size-and-attn-dp-size]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Você adiciona uma segunda L4 a um servidor SGLang com `--dp-size 2` e espera cerca do dobro do throughput. A varredura mostra menos do que uma placa entregou: em 64 usuários o par atinge o pico de 64 tokens por segundo e cai para 42, e o primeiro token P99 é 391 segundos contra 33.4 em uma placa. Ambas as cópias carregaram os pesos sem erro. O que você verifica e o que deu errado?

## Short answer

Leia a linha `KV Cache is allocated` de cada rank DP antes de confiar na soma. Naquele par a segunda placa rodava dois pods de outra equipe, então sua cópia tinha 3.17 GB livres após os pesos contra 6.59 GB e um pool de 2,925 tokens contra 24,094, um oitavo do primeiro. O controlador round-robin não olha para pools, então enviou uma em cada duas requisições para a cópia pequena, onde 4 rodaram e 59 esperaram, enquanto a cópia grande segurava uma a três requisições e usava 2 a 7 por cento do seu pool.

## Full answer

### Os dois pools

As linhas de inicialização dos dois ranks contam a história antes da primeira requisição:

- `DP0` carregou os pesos em 3.61 s e ficou com 6.59 GB livres; seu pool era de 24,094 tokens.
- `DP1` carregou os mesmos 15.28 GB de pesos em 3.73 s e ficou com 3.17 GB livres, porque dois pods de 1,746 MiB cada ocupavam o resto; seu pool era de 2,925 tokens. Quatro requisições de 640 tokens o enchem.

As linhas de decode em 64 requisições rodando mostram o resultado. `DP1` rodou 4 requisições a um uso de tokens de 0.82 a 0.87 com 59 na fila. `DP0` rodou uma a três requisições a um uso de 0.02 a 0.07 com fila vazia.

### Por que o cliente não pôde ajudar

O benchmark mantém 64 requisições abertas por vez. Round robin alterna requisições entre as cópias sem olhar para pools ou filas. Em 64 usuários, 63 requisições ficaram na cópia pequena, 4 rodando e 59 esperando. O cliente não podia enviar mais trabalho para a cópia grande até que a cópia pequena devolvesse uma vaga.

### Quanto custou

Uma L4 alcançou 270 tokens por segundo. O par atingiu o pico em 64 e caiu para 42 conforme seu clock caiu: rodou a 765 e 675 MHz em 32 e 64 usuários, abaixo do piso de clock do manual, enquanto a placa única rodou a 1,320 e 1,080 MHz, então parte da perda é o clock. Em 64 usuários a mediana do primeiro token P99 de três seeds foi 33.4 segundos em uma placa e 391 segundos no par. Até 4 usuários o par já era 16 a 41 por cento mais lento por um motivo que o manual não isolou, e com um usuário levou 79.6 ms por token contra 60.2 em clock mais alto. Com uma taxa fixa de chegada o par concluiu no máximo 0.21 requisições por segundo dentro da meta de latência, contra 0.96 para uma placa.

### Roteie por tokens

`--load-balance-method total_tokens` envia cada requisição para a cópia que segura menos tokens. No mesmo par desigual deu 114.7 tokens por segundo em 64 usuários, contra 41.7 com round robin e 250.9 em uma L4. Em 8 usuários deu 92.1 contra 64.2 e 112.6. O primeiro token mediano em 64 usuários caiu de 4,763 para 3,977 ms. Essa execução teve clock mediano de 1,020 MHz contra 675 na execução round-robin, então parte do ganho é a placa. Um grande ganho sobre round robin, e ainda uma perda contra uma placa.

### Paralelismo de tensor teria recusado

`--tp-size 2` no mesmo par parou dois segundos depois que a biblioteca coletiva iniciou. Antes de carregar pesos, cada rank mede sua memória livre e o grupo mantém o menor valor. Se esse valor estiver abaixo de 90 por cento da memória livre local, o servidor para. A placa compartilhada tinha 18.28 GB livres contra os 19.53 GB que a checagem exigia. Cada rank de um grupo de tensor guarda a mesma fatia de pesos e o mesmo pool, então a menor placa define o tamanho para todos. `--dp-size 2` não tem essa checagem, porque cada cópia dimensiona seu próprio pool, então iniciou e perdeu.

### A regra

Adicione capacidade com cópias apenas quando toda cópia tiver aproximadamente o mesmo pool. Dê a um grupo GPUs inteiras em uma máquina compartilhada. Confira a linha `#tokens` de cada rank DP antes de contar com a soma. A outra correção, dois servidores separados atrás de um gateway com pesos, o manual não mediu.

## Follow-ups

- **Level 3:** Por que a cópia grande ficou quase ociosa enquanto 59 requisições esperavam? Expected: o benchmark é um loop fechado com 64 requisições abertas, round robin colocou metade delas na cópia pequena e o cliente não podia enviar novo trabalho para a cópia grande até que a cópia pequena devolvesse uma vaga.
- **Level 3:** Por que uma divisão de tensor recusou o mesmo par enquanto o par data-parallel iniciou? Expected: paralelismo de tensor verifica que todo rank tem pelo menos 90 por cento da memória livre local, porque todo rank guarda a mesma fatia e pool, e a placa compartilhada tinha 18.28 GB contra os 19.53 GB exigidos; paralelismo de dados dimensiona o pool de cada cópia por conta própria e não tem essa checagem.
- **Level 4:** Rotear por total de tokens elevou o par para 114.7 em 64 usuários. O problema está resolvido? Expected: não; uma placa sozinha deu 250.9, a execução roteada por tokens também teve clock maior que a round-robin então parte do ganho é a placa, e a correção são pools iguais, com GPUs inteiras para cada cópia ou servidores separados atrás de um gateway com pesos.

## Wrong answers

- "Ambas as cópias carregaram, então a segunda placa está bem." Os pesos precisam de 15.28 GB em cada placa; o pool é dimensionado pelo que sobra, e a placa compartilhada tinha 3.17 GB sobrando contra 6.59, um oitavo do pool.
- "O controlador balanceia a carga, então uma cópia lenta recebe menos requisições." O round robin padrão não olha para pools ou filas; ele alternou requisições, então 63 de 64 requisições abertas foram parar na cópia pequena.
- "O par é mais lento por causa do clock, então rode novamente quando a placa estiver fria." O par de fato rodou abaixo do piso de clock em 32 e 64 usuários, mas já era 16 a 41 por cento mais lento até 4 usuários, e o log mostra 59 requisições esperando em uma cópia; o pool explica o formato e o clock explica parte do tamanho.

## Taught in

[A seção de paralelismo do SGLang](../../../manuals/sglang-101/sections/6-1-tp-size-dp-size-and-attn-dp-size.md) traz a listagem dos dois pools, a varredura e a correção de roteamento.
