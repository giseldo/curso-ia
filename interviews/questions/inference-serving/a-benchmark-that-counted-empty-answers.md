---
id: a-benchmark-that-counted-empty-answers
title: Benchmark dividido que contou respostas vazias
card: inference-serving
kind: code-reading
level: 4
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review]
tags: [disaggregation, benchmark, kv-transfer, retokenized-tokens, false-success]
minutes: 10
lessons: []
manuals: [sglang-101#s-prefill-decode-disaggregation]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Uma equipe dividiu Qwen/Qwen3-8B em um servidor de prefill e um servidor de decode em duas L4 sobre TCP, rodou o benchmark open-loop pelo roteador a 8 requisições por segundo e publicou o resultado como vitória: 751.85 tokens de saída por segundo, contra 728.61 para o servidor único em FP8 na mesma taxa. Aqui estão linhas do log de prefill, do log de decode e do resumo do benchmark. Leia e diga o que você vê.

```text
… Decode batch, #running-req: 2, #token: 1206, token usage: 0.41, pre-allocated usage: 0.00, #prealloc-req: 19, #transfer-req: 0, #retracted-req: 0
… TCP lane queue-full rejection count: 4096
… Session 151.242.195.41:15367 failed.
Prefill transfer failed lines: 2902
Successful requests:                     240
Total generated tokens (retokenized):    0
Mean TTFT (ms):                          0.00
```

## Short answer

A execução não produziu texto algum. Toda requisição contou como sucesso pelo roteador, mas zero tokens voltaram quando o cliente retokenizou a saída, e um tempo médio até o primeiro token de 0.00 ms não é uma medição real. O log de decode mostra por quê: a cópia de decode só conseguia rodar 2 requisições enquanto 19 esperavam por memória, o prefill continuou produzindo KV para elas, a fila de transferência TCP para o decode encheu e rejeitou 4096 vezes, a sessão falhou e 2902 transferências posteriores falharam com ela, então o número de 751.85 é a velocidade com que o roteador devolveu respostas vazias.

## Full answer

### Leia as linhas em ordem

1. `#running-req: 2` com `#prealloc-req: 19` em um uso de tokens de 0.41. O lado de decode roda duas requisições e mais 19 esperam por memória de decode. Esse pool é pequeno: o servidor de decode ficou na placa compartilhada com 2,925 tokens, contra 24,094 na placa de prefill.
2. `TCP lane queue-full rejection count: 4096`. O prefill continuou produzindo KV caches para requisições que o decode não conseguia receber, e a fila de transferência para o decode encheu.
3. `Session ... failed.` Três minutos após o início da varredura a sessão de transferência morreu e não voltou.
4. `Prefill transfer failed lines: 2902`. Toda requisição posterior falhou em sua transferência.
5. `Successful requests: 240` com `Total generated tokens (retokenized): 0` e `Mean TTFT (ms): 0.00`. Cada requisição com falha ainda retornou HTTP 200 pelo roteador, sem texto.

### Por que o resumo mentiu

O cliente conta sucesso pelo código de status. A linha de throughput conta os tokens que o cliente pediu, 128 por requisição ignorando o token de fim, não os tokens que recebeu. Apenas dois números denunciaram a execução: os tokens de saída retokenizados, que contam o que voltou, e um tempo de primeiro token de zero, que nenhuma requisição real pode ter. O manual não publicou o número de throughput, e seu kit agora recusa uma execução em que toda requisição tem TTFT de 0.

### A divisão invertida

A equipe então colocou o decode na placa com o pool completo de 24,094 tokens e o prefill na placa compartilhada com 2,925. De 1 a 8 usuários toda requisição voltou com texto. Em 16 usuários apenas 2,048 de 8,192 tokens gerados voltaram como texto. Em 32 usuários toda requisição voltou vazia, e o kit interrompeu a varredura. A direção original falhou mais cedo: em 2 usuários apenas 512 de 2,048 tokens gerados voltaram, e em 4 usuários nenhum voltou. A conclusão do manual é que não há resultado medido para a divisão sob carga nesse par de placas, e ele não reivindica um.

### A regra

Confira `Total generated tokens (retokenized)` contra `Total generated tokens` em todo benchmark desagregado antes de ler seu throughput, e olhe a distribuição de TTFT em busca de valores que não podem ser reais. Em produção, monitore os contadores de `bootstrap-failed` e `transfer-failed`, a latência e velocidade de transferência, e os medidores de pré-alocação e fila de transferência do decode.

## Follow-ups

- **Level 3:** Quais dois números em um resumo desses você precisa ler antes do throughput? Expected: os tokens de saída retokenizados contra os tokens gerados, e a distribuição de TTFT; uma diferença entre as duas contagens de tokens ou um primeiro token de zero significa que requisições voltaram sem texto.
- **Level 4:** Por que o pool de decode encheu enquanto o prefill continuou trabalhando? Expected: a cópia de decode ficou na placa compartilhada com um pool de 2,925 tokens, então rodou 2 requisições e 19 esperaram por memória; o prefill tinha 24,094 tokens e continuou produzindo KV para elas, então a fila de transferência para o decode encheu e a sessão morreu.
- **Level 4:** A divisão invertida atendeu texto até 8 usuários e perdeu em 16 e 32. O que isso diz sobre o par? Expected: o lado pequeno limita o par qualquer que seja seu papel; com prefill na placa pequena, 2,048 de 8,192 tokens gerados voltaram em 16 usuários e nenhum em 32, então não há resultado medido para esse par sob carga, e o relatório honesto diz isso.

## Wrong answers

- "240 de 240 requisições tiveram sucesso, então o sistema está saudável." O roteador retornou HTTP 200 sem texto para toda requisição com falha; zero tokens retokenizados e um primeiro token de 0.00 ms mostram que nada foi gerado.
- "751.85 vence 728.61, então a desagregação ganhou." O número conta tokens que o cliente pediu, não tokens que recebeu; o manual não o publicou, e seu kit agora recusa uma execução em que toda requisição tem TTFT de 0.
- "O backend TCP é o problema, então use RDMA." A fila encheu porque o decode não conseguia receber o KV: ele rodava 2 requisições com 19 esperando por memória em um pool de 2,925 tokens; um link mais rápido não adiciona memória ao lado de decode.
- "Retentativas teriam corrigido as transferências com falha." A sessão falhou aos três minutos e não voltou, então toda transferência posterior falhou; a correção é um pool de decode que comporte as requisições e uma checagem de que a saída existe.

## Taught in

A [seção de desagregação do SGLang](../../../manuals/sglang-101/sections/6-3-prefill-decode-disaggregation.md) traz a listagem de fila cheia, a divisão invertida e a regra de conferir tokens retokenizados.
