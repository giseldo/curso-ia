---
id: one-token-budget-per-step
title: Um orçamento único de tokens em vez de duas fases
card: inference-serving
kind: concept
level: 2
roles: [inference-engineer]
rounds: [ml-depth, system-design]
tags: [continuous-batching, chunked-prefill, token-budget, scheduler]
minutes: 8
lessons: [phases/17-infrastructure-and-production/04-vllm-serving-internals]
manuals: [vllm-101#s-why-one-token-budget-replaces-a-prefill-phase, vllm-101#s-keep-long-prompts-from-stalling-short-ones]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

A maioria das explicações sobre continuous batching descreve uma fase de prefill e uma fase de decode que se revezam na GPU. Descreva o que o escalonador do vLLM faz em um passo em vez disso. De onde vem o chunked prefill nesse desenho e onde você lê o valor que o controla?

## Short answer

O escalonador faz a mesma pergunta para toda requisição: quantos tokens ela ainda precisa calcular? Cada passo tem um orçamento de tokens, definido por `--max-num-batched-tokens`, e as requisições em execução pegam seu próximo token primeiro. Prompts em espera preenchem o resto do orçamento, então um prompt longo é dividido em vários passos, e o chunked prefill não precisa de nenhum mecanismo extra.

## Full answer

### Uma pergunta para toda requisição

Uma nova requisição precisa de todos os seus tokens de prompt. Uma requisição em execução precisa de um token, ou mais sob speculative decoding. Nenhuma fase de prefill e nenhuma fase de decode existem no código, apenas uma contagem de tokens ainda a calcular.

### A ordem dentro de um passo

1. Cada requisição em execução recebe os tokens de que precisa, até o limite do orçamento.
2. Requisições em espera são admitidas enquanto restar orçamento e espaço. `--max-num-seqs` limita as requisições em execução.

Um prompt que não cabe no restante do orçamento recebe uma parte agora e o resto em passos posteriores. Isso é chunked prefill, e ele vem ligado por padrão porque o desenho baseado em orçamento não precisa de mais nada para suportá-lo.

### O padrão depende da memória que o vLLM lê

| Memória de GPU que o vLLM lê | Orçamento, `vllm serve` | Orçamento, classe `LLM` | `--max-num-seqs`, ambos |
|---|---|---|---|
| 160 GiB ou mais | 16,384 | 16,384 | 1,024 |
| 70 GiB ou mais, exceto A100 | 8,192 | 16,384 | 1,024 |
| menos, ou desconhecido | 2,048 | 8,192 | 256 |

A máquina de memória unificada no manual tem 121.69 GiB compartilhados entre CPU e GPU, e seu log ainda mostra 2,048, o valor para uma GPU pequena ou desconhecida. Leia o valor que seu servidor usa antes de alterá-lo. Na versão 0.31.0 o log não imprime o orçamento com seu próprio nome; encontre `compile_ranges_endpoints` na linha de configuração do motor, e o maior número nessa lista é o orçamento.

### Por que o decode vai primeiro

Requisições em execução vêm primeiro para que um usuário que já vê um fluxo continue vendo. Um novo prompt espera pelo que sobrar. Um orçamento menor dá um fluxo mais suave; um maior reduz o tempo até o primeiro token em prompts longos. O padrão pequeno de 2,048 é uma escolha a favor do fluxo.

### Por que um único orçamento

Um único orçamento para todo tipo de trabalho mantém o escalonador simples. Prefix caching apenas reduz a contagem de tokens a calcular. O speculative decoding apenas aumenta a contagem para uma requisição em execução. O mesmo loop atende a todos eles. O custo é que um único número decide o equilíbrio entre o primeiro token e o fluxo, e nenhum valor único serve para toda carga de trabalho.

O escalonador didático da lição usa um bloco fixo de 512 tokens. O motor real não tem um tamanho de bloco separado na 0.31.0: o bloco é o que sobra do orçamento naquele passo.

## Follow-ups

- **Level 2:** O prefix caching está ligado, e uma requisição com um prompt de 2,048 tokens encontra 1,024 tokens no cache. O que o escalonador conta para ela? Expected: 1,024 tokens ainda a calcular; o cache apenas reduz a contagem, e o mesmo loop atende à requisição.
- **Level 3:** Um servidor com 121.69 GiB de memória unificada registra um orçamento de 2,048. Por que não 8,192? Expected: o padrão vem da memória que o vLLM lê, e a máquina unificada é lida como pequena ou desconhecida, então recebe o valor pequeno; leia compile_ranges_endpoints antes de alterá-lo.
- **Level 4:** O modo especulativo está ativo com três tokens de palpite. Como a regra do orçamento muda? Expected: não muda; uma requisição em execução agora precisa de mais de um token por passo, então sua contagem sobe, e o orçamento é gasto na mesma ordem.

## Wrong answers

- "Chunked prefill é uma flag que você liga." Ele decorre do orçamento: um prompt que não cabe no restante do orçamento recebe uma parte agora e o resto depois, então está ligado por padrão e não tem mecanismo separado.
- "Novos prompts vão primeiro para que o primeiro token chegue rápido." Requisições em execução pegam seus tokens primeiro para que um usuário que vê um fluxo continue vendo; um novo prompt espera pelo orçamento que sobra.
- "O orçamento é 2,048 em toda GPU." Ele depende da memória que o vLLM lê: 2,048 abaixo de 70 GiB, 8,192 em 70 GiB ou mais, e 16,384 em 160 GiB ou mais, e a classe offline LLM usa valores maiores.

## Taught in

[Por que um orçamento único de tokens substitui uma fase de prefill](../../../manuals/vllm-101/sections/8-2-why-one-token-budget-replaces-a-prefill-phase.md) e [a seção de prompts longos](../../../manuals/vllm-101/sections/3-3-keep-long-prompts-from-stalling-short-ones.md) trazem a regra e os padrões, e [a lição de internos do motor de serving](../../../phases/17-infrastructure-and-production/04-vllm-serving-internals/docs/en.md) tem o escalonador didático.
