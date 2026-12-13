---
id: ten-thousand-calls-on-threads
title: Dez mil chamadas concorrentes de modelo em threads
card: multi-agent
kind: estimate
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, system-design]
tags: [async, threads, concurrency, memory, io-bound]
minutes: 8
lessons: [phases/16-multi-agent-and-swarms/22-production-scaling-queues-checkpoints]
manuals: []
practice: []
cheatsheet: [production-agent-runtimes]
related: [multi-agent/a-worker-died-mid-run]
updated: 2026-11-03
---

Um runtime de swarm usa uma thread por chamada de modelo em voo. No pico, ele mantém cerca de 10,000 chamadas simultâneas. Estime a memória que as threads consomem antes de qualquer trabalho ser feito, diga o que essas threads estão fazendo na maior parte do tempo e diga o que você mudaria.

## Short answer

A stack de uma thread tem cerca de 1 MB, então 10,000 threads precisam de cerca de 10 GB de memória apenas para stacks, antes da chegada do primeiro token. Essas threads ficam ociosas cerca de 99 por cento do tempo, esperando pelo próximo token de um serviço de modelo. Mova as chamadas de modelo para fibras cooperativas por meio de I/O assíncrono, onde as mesmas 10,000 chamadas cabem em um único processo, e mantenha threads ou processos apenas para trabalho limitado por CPU, como embeddings.

## Full answer

### A estimativa

| Grandeza | Valor |
|---|---|
| Stack por thread | cerca de 1 MB |
| Chamadas concorrentes | 10,000 |
| Memória para stacks | cerca de 10 GB |

Esse é o custo de manter as chamadas abertas, não de fazer algo com elas. Uma chamada de modelo é limitada por I/O (I/O bound). A thread envia uma requisição e depois espera por tokens, ficando ociosa por cerca de 99 por cento do seu tempo de vida.

### O que as fibras mudam

Fibras cooperativas cedem controle em I/O em vez de segurar uma stack enquanto esperam. Na demonstração da lição, 500 chamadas simuladas concorrentes terminam em menos de um segundo na versão assíncrona, enquanto a versão com threads leva vários segundos e usa ordens de grandeza a mais de memória por unidade concorrente. Na escala de agentes, I/O assíncrono é a arquitetura, não uma otimização.

### A exceção

Pós-processamento limitado por CPU prefere threads ou processos: embeddings, truques de tokenizador, qualquer coisa que compute em vez de esperar. Separe a camada de I/O da camada de CPU e dê a cada uma o seu próprio modelo de concorrência.

### Como isso se encaixa no resto do runtime

A camada assíncrona lida com as chamadas em voo. Durabilidade é uma preocupação separada: um checkpoint por passo sob um id de execução para que um crash do processo perca apenas as chamadas em voo e nada mais, e qualquer worker retome a partir do último checkpoint. Pico de carga em dez vezes a média é motivo para ambos: fibras para manter as chamadas de forma barata, e filas com leases para distribuí-las entre workers.

## Follow-ups

- **Level 2:** Por que a contagem de threads importa mais do que a contagem de requisições? Expected: cada thread segura uma stack esteja ou não fazendo trabalho, então a memória escala com a concorrência, não com o throughput.
- **Level 2:** O que quebra se você rodar o passo de embedding no loop assíncrono? Expected: uma tarefa limitada por CPU bloqueia o loop, então toda chamada em espera trava atrás dela, razão pela qual trabalho de CPU vai para threads ou processos.
- **Level 3:** A memória passa a caber após a mudança. Qual é o próximo limite? Expected: os limites de taxa do serviço de modelo e a profundidade da fila, então o runtime precisa de back-pressure e de um lease por execução em vez de mais concorrência.
- **Level 3:** Como você prova a mudança antes de colocá-la em produção? Expected: rode a comparação da lição no seu próprio formato de chamada, meça tempo de relógio e pico de memória para ambas as versões na mesma concorrência e guarde os números ao lado da decisão.

## Wrong answers

- "Adicione memória até as threads caberem." Memória para stacks ociosas é desperdício, e o próximo pico exige ainda mais, enquanto fibras removem o custo.
- "Diminua as threads com um tamanho de stack reduzido." Uma stack menor ainda é uma stack por chamada ociosa, e o tempo ocioso continua em 99 por cento.
- "Use fibras para tudo, incluindo embeddings." Um passo limitado por CPU no loop cooperativo bloqueia todas as chamadas em espera, então a camada de CPU mantém threads ou processos.

## Taught in

A [lição de escala em produção](../../../phases/16-multi-agent-and-swarms/22-production-scaling-queues-checkpoints/) executa as versões assíncrona e com threads lado a lado.
