---
id: size-the-pool-from-peak
title: Um pool de KV maior que não trouxe ganho, até que trouxe
card: cost-capacity
kind: tradeoff
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [ml-depth, system-design]
tags: [kv-pool, capacity, mem-fraction, open-loop]
minutes: 12
lessons: []
manuals: [sglang-101#s-mem-fraction-static-and-startup-sizing]
practice: []
cheatsheet: [sglang-serving, inference-load-testing]
related: [inference-serving/goodput-sets-the-cap, inference-serving/kv-pool-users-fit, scenarios/prefix-cache-inflated-benchmark]
updated: 2026-11-03
---

Um colega aumentou a fração de memória de um servidor auto-hospedado e ampliou o pool de KV em 63 por cento. O benchmark em malha fechada com 64 usuários simultâneos não se mexeu. Ele quer reverter a mudança, porque a memória extra não comprou nada. O que você diz a ele e qual medição resolve a discussão?

## Short answer

O benchmark nunca encheu o pool, então a memória extra não teve o que fazer. Com 64 usuários, as requisições em execução ocupavam cerca de 11 por cento do pool, e o throughput ficou dentro de 2 por cento. Sob uma sobrecarga em malha aberta, o mesmo pool fez diferença: na fração menor o pool ficou 96 por cento cheio com requisições esperando do lado de fora, e o pool maior concluiu cerca de um terço a mais de requisições por segundo. Dimensione o pool pelo uso de tokens na carga de pico, incluindo rajadas, e leia isso nas linhas de decode do agendador, não em um teste em malha fechada.

## Full answer

### O que a malha fechada mostrou

O manual rodou a mesma varredura de carga com fração de 0.7 e de 0.82 em uma máquina, três seeds por ponto. O pool em BF16 cresceu de 234,600 para 383,065 tokens. Em toda concorrência, as duas medianas ficaram dentro de 2 por cento uma da outra. A linha de decode com maior uso de tokens em toda a varredura do pool maior mostra por quê: 64 requisições em execução ocupavam 40,751 tokens, 11 por cento do pool. No pool menor, o maior uso na varredura foi 18 por cento. Um pool que nunca enche não tem nada a entregar.

### O que a malha aberta mostrou

A varredura em malha aberta ofereceu 16 requisições por segundo, mais do que a máquina atende. Em 0.7, a linha de decode marcou 374 requisições em execução com uso de tokens de 0.96, com 101 requisições esperando na fila. Em 0.82, todas as 480 requisições da execução couberam de uma vez com uso de 0.75, sem nenhuma esperando. A execução concluiu 5.19 requisições por segundo contra 3.88, o que dá 34 por cento a mais, e 664 contra 497 tokens de saída por segundo. As duas execuções ocorreram com um dia de diferença, então parte da folga pode ser da máquina. As linhas de log provam o mecanismo, e o tamanho do ganho pertence àquela execução.

### Por que a malha fechada não enxergou

Em malha fechada, cada cliente espera a resposta antes de enviar a próxima requisição. O servidor nunca segura mais trabalho do que termina, então o pool nunca enche. Usuários reais chegam no próprio relógio deles. Apenas uma taxa de chegada acima da taxa de serviço mostra quanto o pool vale.

### O custo da memória que ninguém usa

Em uma máquina compartilhada, memória no pool é memória que outro programa não pode usar. A máquina do manual rodava um guarda de memória que pausava o agendador quando a alocação do pool crescia dezenas de gigabytes em segundos. Em uma GPU dedicada, confie primeiro no valor automático e aumente a fração em passos de 0.02 apenas quando o log do agendador mostrar pool cheio e retrações.

### A medição que resolve

Leia o uso de tokens nas linhas de decode na carga de pico, o tamanho da fila e a contagem de retrações. Leia `max_total_num_tokens` na inicialização. Se o uso nunca chega perto de um e nada espera, o pool não é o limite, e a memória extra pertence a outra coisa.

## Follow-ups

- **Level 3:** Por que o teste em malha fechada nunca lotou o pool? Expected: cada cliente espera a resposta antes de enviar a próxima requisição, então o servidor nunca segura mais trabalho do que conclui.
- **Level 3:** Quais linhas de log dizem que o pool é o limite? Expected: uso de tokens perto de um nas linhas de decode, fila acima de zero e retrações.
- **Level 4:** Em um host compartilhado, quanto custa um pool superdimensionado? Expected: memória que outros programas não conseguem usar. A máquina do manual tinha um guarda que pausava o agendador quando a alocação do pool crescia dezenas de gigabytes em segundos.
- **Level 4:** As duas rodadas de sobrecarga aconteceram em dias diferentes. Em quanto do ganho você confia? Expected: no mecanismo, pelas linhas que mostram um pool cheio com requisições esperando e o outro com folga. O tamanho do ganho precisa de repetição no mesmo dia.

## Wrong answers

- "O pool não fez diferença, reverta." Ele não fez diferença sob uma carga que nunca o encheu. A sobrecarga o encheu e concluiu um terço a mais de requisições por segundo.
- "Dê ao pool o máximo de memória possível." Em uma máquina compartilhada essa memória é tirada de outros programas, e além do ponto em que o pool enche ela não compra nada.
- "Throughput em 64 usuários é o número de capacidade." A capacidade aparece sob uma taxa de chegada acima da taxa de serviço, o que uma malha fechada não produz.

## Taught in

A [seção de fração de memória do SGLang 101](../../../manuals/sglang-101/sections/3-2-mem-fraction-static-and-startup-sizing.md) mede o mesmo pool em uma varredura em malha fechada e em uma sobrecarga que chega mais rápido do que o servidor atende.
