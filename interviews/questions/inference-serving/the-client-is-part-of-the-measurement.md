---
id: the-client-is-part-of-the-measurement
title: Dois clientes, dois números, um servidor
card: inference-serving
kind: concept
level: 2
roles: [inference-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [screen, ml-breadth]
tags: [benchmark, client-bias, temperature, prompt-lengths, load-testing]
minutes: 8
lessons: [phases/17-infrastructure-and-production/22-load-testing-llm-apis]
manuals: [vllm-101#s-benchmark-your-server-in-15-minutes, sglang-101#s-sglang-benchmark-serving]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Dois engenheiros fazem benchmark do mesmo servidor no mesmo dia e reportam números que diferem por alguns por cento. Ambos usaram clientes de benchmark padrão. Antes de olhar para o servidor, o que nos clientes poderia explicar a diferença e quais regras você definiria para o time?

## Short answer

O cliente faz parte da medição. Em um servidor vLLM o cliente SGLang leu um primeiro token mediano 3 a 10 por cento maior e um throughput de saída 2 a 8 por cento menor que o cliente vLLM, os dois clientes enviaram prompts aleatórios diferentes, e temperatura 0.7 elevou o tempo por token em 10 a 13 por cento com um usuário contra temperatura 0. As regras: um cliente, uma temperatura, uma distribuição de comprimentos de prompt com a razão de faixa declarada, uma limpeza e uma nova seed por execução, o clock registrado e tudo isso anotado ao lado de cada número.

## Full answer

### Três clientes em um servidor

O manual rodou o cliente SGLang, `vllm bench serve` e sua versão em Rust contra um servidor vLLM com Qwen/Qwen3-0.6B, com reset de cache antes de cada execução e os clientes alternados em duas rodadas. Tokens de saída por segundo em 64 usuários:

| Temperatura | Cliente SGLang | vllm bench | vllm bench, Rust |
|---|---|---|---|
| 0 | 359, 348 | 379, 377 | 371, 365 |
| 0.7 | 331, 343 | 360, 363 | 356, 353 |

Os dois clientes vLLM concordaram dentro do ruído em 1, 16 e 64 usuários. O cliente SGLang leu um servidor mais lento: um primeiro token mediano 3 a 10 por cento maior, e em 16 e 64 usuários um throughput de saída 2 a 8 por cento menor. Os dois clientes enviam tokens de prompt diferentes de seus datasets aleatórios, então parte de uma pequena diferença pode vir dos prompts. Temperatura 0.7 elevou o tempo mediano por token sobre temperatura 0 em 10 a 13 por cento com um usuário e 3 a 6 por cento em 16 e 64 usuários.

### Quatro padrões que mudam o resultado

O cliente SGLang faz escolhas antes de medir qualquer coisa:

| Configuração | Padrão | O que faz com o resultado |
|---|---|---|
| `--random-range-ratio` | 0.0 | cada comprimento é sorteado de 1 até o comprimento pedido, então o prompt médio tem cerca de metade dele |
| `ignore_eos` | on | toda requisição gera exatamente o comprimento de saída pedido |
| `--request-rate` | inf | todas as requisições são enviadas no tempo 0, e apenas o limite de concorrência as segura |
| `--warmup-requests` | 1 | uma requisição roda antes de o relógio começar |

A primeira linha é a armadilha. Com a razão padrão, um comprimento de entrada de 512 dá um prompt médio perto de 256 tokens, e o relatório diz 512. Passe 1.0 ou escreva a distribuição de comprimentos ao lado do resultado. Com 1.0, 32 prompts de 512 tokens dão um total de entrada de 16384 no relatório.

### Comprimentos fixos formam ondas

Com a razão em 1.0 toda requisição tem o mesmo comprimento, então requisições que começam juntas terminam juntas e suas substitutas chegam juntas. Em 16 usuários na L4, comprimentos fixos deram tempo mediano até o primeiro token de 1,835 ms e ITL P99 de 81 ms; comprimentos mistos deram 287 ms e 299 ms. As duas configurações medem dois servidores diferentes. Comprimentos fixos medem rajadas, com primeiro token lento e tokens suaves. Comprimentos mistos medem tráfego contínuo, com primeiro token rápido e travadas no fluxo. Mantenha 1.0 para comparar duas compilações e rode sua mistura real de comprimentos antes de definir uma meta de latência.

### A própria fila do cliente

O cliente SGLang envia toda requisição de um único processo Python. Um estudo de 2026 descobriu que um cliente assim adiciona sua própria fila em taxas altas de requisições e então reporta um primeiro token e um tempo por token maiores do que o servidor entregou. Antes de confiar em um número em taxa alta, compare um processo cliente com dois processos que enviam metade da taxa cada. A lição cita a mesma armadilha para um testador de carga genérico: tokenização sob o lock do interpretador no cliente infla a latência entre tokens reportada, e um prompt enviado em loop acerta o prefix cache em quase toda requisição e infla o throughput.

### Scripts escritos à mão

Um relato mediu 13 tokens por segundo para um modelo grande em oito GPUs contra 60 de uma API hospedada. O script contava palavras divididas por espaços e incluía o tempo do primeiro token na taxa. Uma palavra não é um token, e TTFT não é tempo de decode. Use o cliente de benchmark, que conta tokens e mantém TTFT e TPOT separados.

### As regras

1. Um cliente, uma versão, nomeado em todo resultado.
2. Uma temperatura, nomeada em todo resultado.
3. `--random-range-ratio 1.0`, ou a distribuição de comprimentos anotada.
4. Uma limpeza e uma nova seed antes de cada execução, e os tokens em cache registrados.
5. O clock da GPU registrado e as execuções quentes descartadas.
6. Throughput reportado apenas junto com a mediana e o P99 de TTFT e TPOT no mesmo limite.

## Follow-ups

- **Level 2:** Por que a razão de faixa padrão descreve metade do trabalho? Expected: cada comprimento é sorteado de 1 até o comprimento pedido, então o prompt médio tem cerca de metade dele; com 1.0 todo prompt tem o comprimento completo e o total de tokens de entrada no relatório confirma isso.
- **Level 3:** Tamanhos fixos geraram primeiro token tardio e fluxo estável, comprimentos mistos o oposto. Qual você usa? Expected: comprimentos fixos para comparar duas compilações, porque se repetem exatamente; sua mistura real de comprimentos antes de definir uma meta de latência, porque os dois formatos medem dois servidores diferentes.
- **Level 3:** O loop de temporização escrito à mão de um colega marca 13 tokens por segundo onde uma API hospedada marca 60. O que há de errado com o loop? Expected: ele contou palavras divididas por espaços e incluiu o tempo do primeiro token na taxa; uma palavra não é um token e TTFT não é tempo de decode, então use o cliente de benchmark.
- **Level 4:** Em 16 requisições por segundo o cliente exibe um TTFT suspeito. Como você verifica o próprio cliente? Expected: um cliente de processo único adiciona sua própria fila em taxas altas; rode dois processos clientes que enviem metade da taxa cada e compare, e registre o uso de CPU do cliente.

## Wrong answers

- "Ambos são clientes padrão, então os números são comparáveis." Em um servidor o cliente SGLang leu tempos de primeiro token 3 a 10 por cento maiores e throughput 2 a 8 por cento menor que o cliente vLLM; uma diferença de alguns por cento pode vir apenas do cliente.
- "Temperatura não muda a velocidade." Temperatura 0.7 elevou o tempo mediano por token de 10 a 13 por cento com um usuário e 3 a 6 por cento em 16 e 64 usuários sobre temperatura 0.
- "Defina o comprimento de entrada em 512 e os prompts têm 512 tokens." Com a razão de faixa padrão de 0.0 o prompt médio tem cerca de 256 tokens; passe 1.0 ou declare a distribuição.
- "Um testador de carga que lida com HTTP lida com tráfego de modelo." Uma ferramenta genérica envia um prompt em loop, o que acerta o prefix cache quase toda vez, e não lê os intervalos entre tokens de um fluxo; use um cliente que sorteie comprimentos de prompt e conte tokens.

## Taught in

[Faça benchmark do seu servidor em 15 minutos](../../../manuals/vllm-101/sections/5-1-benchmark-your-server-in-15-minutes.md) e [a seção de benchmark do SGLang](../../../manuals/sglang-101/sections/5-1-sglang-benchmark-serving.md) comparam os clientes, e [a lição de testes de carga](../../../phases/17-infrastructure-and-production/22-load-testing-llm-apis/docs/en.md) nomeia as duas armadilhas do cliente.
