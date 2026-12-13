---
id: read-three-scheduler-lines
title: Leia três linhas de log do escalonador
card: inference-serving
kind: code-reading
level: 2
roles: [inference-engineer]
rounds: [debugging, screen]
tags: [scheduler-log, radix-cache, kv-pool, prefill-batch, metrics]
minutes: 8
lessons: []
manuals: [sglang-101#s-the-scheduler-loop-and-schedule-policy, sglang-101#s-radixcache, sglang-101#s-reading-other-peoples-benchmarks]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Aqui estão três linhas de dois motores de serving sob carga. Leia cada campo e diga o que o servidor estava fazendo, o que os usuários sentiram e sobre qual número você agiria.

```text
[2026-10-16 14:01:00] Prefill batch, #new-seq: 7, #new-token: 955, #cached-token: 15102, token usage: 0.05, #running-req: 1, #queue-req: 0, #pending-token: 0, cuda graph: False, input throughput (token/s): 1472.94
[2026-10-16 13:59:09] Decode batch, #running-req: 8, #token: 4075, token usage: 0.02, cuda graph: False, gen throughput (token/s): 98.37, #queue-req: 0
INFO 10-17 22:35:43 [loggers.py:320] Engine 000: Avg prompt throughput: 460.3 tokens/s, Avg generation throughput: 323.6 tokens/s, Running: 40 reqs, Waiting: 11 reqs, GPU KV cache usage: 99.5%, Prefix cache hit rate: 8.7%
```

## Short answer

A primeira linha é um batch de prefill no SGLang que admitiu 7 requisições e calculou 955 novos tokens de prompt enquanto 15,102 vieram do radix cache, com o pool 5 por cento cheio e nada esperando: uma carga de prefixo compartilhado com o cache funcionando. A segunda é um passo de decode para 8 requisições em execução a 98.37 tokens por segundo com fila vazia: um servidor saudável e com carga leve. A terceira é o vLLM em um pool cheio: 40 rodando, 11 esperando, o cache 99.5 por cento usado e taxa de acerto de 8.7 por cento, então novas requisições esperam por memória, e o número sobre o qual agir é o pool.

## Full answer

### A linha de prefill do SGLang, campo por campo

- `#new-seq` é quantas requisições esse batch de prefill admite: 7.
- `#new-token` é quantos tokens de prompt ele calcula: 955. `#cached-token` é quantos ele reutilizou da árvore radix: 15,102. Sete requisições compartilharam um longo system prompt que uma requisição anterior havia calculado, então apenas suas perguntas eram novas.
- `token usage` é a parcela do pool de KV ocupada por requisições em execução e prefixos em cache juntos: 0.05, então o pool está quase vazio.
- `#running-req` conta requisições que estão decodificando: 1. `#queue-req` conta requisições que esperam: 0. `#pending-token` conta tokens de requisições admitidas que ainda não passaram pelo prefill: 0.
- `cuda graph` diz se o passo reproduziu um grafo capturado. False é esperado em uma plataforma sem grafos, que é de onde veio essa linha.
- `input throughput` é a velocidade de prefill desse batch: 1,472.94 tokens por segundo.

O mesmo benchmark sem o radix cache preencheu três batches de prefill de até 4,096 tokens para oito requisições, todos com `#cached-token: 0`. O 4,096 é o tamanho do chunked prefill.

### A linha de decode

O SGLang imprime uma linha por batch de prefill e uma linha de decode a cada 40 passos de decode por padrão. Esta mostra 8 requisições decodificando juntas, 4,075 tokens mantidos, 2 por cento do pool usado, 98.37 tokens de saída por segundo e nenhuma fila. As linhas anteriores na mesma execução mostram como o batch se formou: uma requisição admitida enquanto 7 esperavam, depois as outras 7 admitidas juntas com 3,553 novos tokens a 1,914 tokens por segundo, depois todas as 8 decodificando como um único batch. Agrupar o prefill em batch é de onde vem o throughput, e o log mostra isso acontecer.

### Os números do vLLM

`Running` e `Waiting` são as requisições em execução e na fila: 40 e 11. `GPU KV cache usage` é a parcela do pool em uso: 99.5 por cento. `Prefix cache hit rate` é a parcela de tokens de prompt que vieram do cache: 8.7 por cento. Os throughputs de prompt e geração dizem o que o motor fez no intervalo: ele fez prefill de novos prompts a 460.3 tokens por segundo enquanto 40 requisições decodificavam, então cada novo prefill dividiu o passo com os fluxos em execução. Naquela execução, com 64 usuários em uma L4, o primeiro token mediano foi 10,953 ms e o intervalo P99 entre tokens 1,363 ms. A taxa de acerto baixa não é uma falha: o benchmark enviou prompts únicos, então havia pouco a compartilhar.

### Sobre o que agir

- Linha 1: nada. Confirme que os acertos persistem conforme o conjunto de trabalho cresce, porque prefixos em cache vivem no mesmo pool que as requisições em execução.
- Linha 2: nada. O servidor tem espaço; uma varredura diria quanto.
- Linha 3: o pool. Aumente-o com um cache FP8 ou pesos FP8, ou rode menos usuários por réplica. Um limite na contagem em execução apenas escolheria quem espera.

Leia também a linha do pool na inicialização. Na mesma placa ela dizia `GPU KV cache size: 24,096 tokens, Maximum concurrency for 8,192 tokens per request: 2.94x`, e o 2.94 assume que cada requisição preenche o comprimento máximo.

### O que as linhas não mostram

Nenhuma delas mostra o clock da GPU, o cliente que enviou a carga ou se o cache foi limpo antes da execução. Isso pertence ao resultado ao lado das linhas.

## Follow-ups

- **Level 2:** Na primeira linha, por que a contagem em cache é muito maior que a contagem nova? Expected: as 7 requisições compartilharam um longo system prompt que uma requisição anterior já havia calculado, então a árvore o serviu e apenas as perguntas eram novas; a execução sem cache do mesmo benchmark mostrou batches de 4,096 tokens novos e zero em cache.
- **Level 3:** A taxa de acerto na terceira linha marca 8.7 por cento. O cache está quebrado? Expected: não; o benchmark aleatório envia prompts únicos, então há pouco para compartilhar; a taxa de acerto é uma propriedade dos prompts, e o número que importa nessa linha é o pool em 99.5 por cento com 11 esperando.
- **Level 3:** O que o campo token usage inclui e quando ele deve preocupar? Expected: a parcela do pool ocupada por requisições em execução e por prefixos em cache juntos; perto de 1.0 o pool está cheio, novas requisições enfileiram e prefixos em cache são despejados.
- **Level 4:** Um limite em requisições rodando ajudaria o servidor na terceira linha? Expected: não; o pool está cheio, então um limite só decide qual requisição fica aguardando e move a espera para o primeiro token; aumente o pool com um cache FP8 ou pesos FP8, ou rode menos usuários por réplica.

## Wrong answers

- "Uma taxa de acerto de 8.7 por cento significa que o prefix cache está mal configurado." Prompts únicos têm pouco a compartilhar; a taxa de acerto reflete os prompts, e o mesmo motor marcou muito mais alto em uma execução com prefixo compartilhado.
- "Token usage em 0.05 significa que o servidor está quase ocioso." Significa que o pool está quase vazio; a GPU ainda pode estar ocupada, como mostram os 1,472.94 tokens de prompt por segundo; leia as contagens em execução e na fila para carga.
- "cuda graph: False significa que algo está errado." Diz que o passo não reproduziu um grafo capturado, o que é esperado em uma plataforma sem grafos e durante um batch de prefill; em CUDA, leia-o nas linhas de decode.
- "Waiting: 11 é uma fila pequena, então ignore." Com o pool em 99.5 por cento toda requisição esperando aguarda uma requisição em execução terminar, e em 64 usuários naquela placa o primeiro token mediano foi 10,953 ms; o pool é o limite.

## Taught in

[O loop do escalonador e --schedule-policy](../../../manuals/sglang-101/sections/2-2-the-scheduler-loop-and-schedule-policy.md) e [RadixCache](../../../manuals/sglang-101/sections/3-3-radixcache.md) explicam as linhas do SGLang, e [Lendo benchmarks de outras pessoas](../../../manuals/sglang-101/sections/5-3-reading-other-peoples-benchmarks.md) mostra a linha de estatísticas do vLLM em um pool cheio.
