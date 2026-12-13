---
id: paged-blocks-and-the-hash-chain
title: Por que o KV cache é um pool de blocos de 16 tokens
card: inference-serving
kind: concept
level: 2
roles: [inference-engineer]
rounds: [ml-depth, system-design]
tags: [kv-cache, paged-attention, block-table, prefix-cache, preemption]
minutes: 8
lessons: [phases/17-infrastructure-and-production/04-vllm-serving-internals]
manuals: [vllm-101#s-how-the-block-pool-manages-kv-memory, vllm-101#s-why-one-token-budget-replaces-a-prefill-phase]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
---

Explique como o vLLM mantém o KV cache na memória da GPU. Por que ele não dá a cada requisição seu próprio buffer, como ele reconhece um prompt que já viu antes e o que acontece quando a memória acaba?

## Short answer

O KV cache funciona como um reservatório único de blocos com 16 tokens cada, e uma requisição pega blocos um de cada vez conforme cresce, mapeados por uma pequena tabela de blocos. Um buffer por requisição desperdiça memória duas vezes: no comprimento que a requisição nunca alcança e nas lacunas entre requisições de tamanhos diferentes. Cada bloco cheio recebe um hash encadeado com o hash do bloco anterior, então um único hash nomeia um prefixo inteiro, e uma nova requisição percorre sua cadeia e para no primeiro miss. Quando nenhum bloco está livre, o escalonador preempta a requisição mais nova e a recalcula mais tarde.

## Full answer

### Blocos, não buffers

Na inicialização o vLLM divide o cache em blocos de 16 tokens e mantém todos eles em um único pool. Os blocos de uma requisição não precisam estar próximos uns dos outros. Uma tabela de blocos mapeia as posições de tokens da requisição para números de blocos. O artigo original chamou isso de PagedAttention, inspirado na forma como um sistema operacional pagina a memória.

A lição dá o tamanho do desperdício que isso remove. Um alocador clássico que reserva o comprimento inteiro para cada requisição perde de 60 a 80 por cento da memória com fragmentação. Com blocos o desperdício fica abaixo de 4 por cento. Para um modelo 70B em 8192 tokens, uma sequência reservada tem cerca de 1.25 GB em BF16, e uma requisição que usa 1500 tokens desperdiça cerca de 82 por cento disso.

### A cadeia de hashes

Quando um bloco enche, o vLLM calcula o hash de seus tokens junto com o hash do bloco anterior. O encadeamento significa que um hash nomeia um prefixo inteiro, não apenas 16 tokens. O hash também cobre as outras entradas que mudam as keys e values: o adaptador LoRA, as imagens no prompt e um salt opcional para cada requisição. Uma nova requisição calcula a mesma cadeia sobre seu prompt e busca cada hash em um mapa. Todo bloco antes do primeiro miss é um acerto e não precisa de cômputo. Apenas blocos cheios são cacheados, então a cauda de um prompt abaixo de 16 tokens é sempre calculada.

Desde a versão 0.11 o hash é SHA-256 por padrão. Existe um hash mais rápido, e a documentação alerta que uma colisão poderia retornar os blocos errados ou vazar dados entre locatários.

### Despejo

Um bloco que nenhuma requisição usa vai para uma lista livre e mantém seu hash. Uma requisição posterior com o mesmo prefixo ainda pode usá-lo. Quando o vLLM precisa de um novo bloco, ele pega a cabeça da lista livre, o bloco sem uso há mais tempo. Só então o conteúdo antigo desaparece. Portanto o cache é o pool: não existe memória de cache separada, e um servidor ocupado guarda menos prefixos antigos do que um ocioso.

### Quando a memória acaba

Uma requisição em execução precisa de um novo bloco a cada 16 tokens. Se nenhum estiver livre, o escalonador preempta uma requisição. Sob a política padrão de ordem de chegada, ele escolhe a requisição em execução mais nova, libera todos os seus blocos e a coloca de volta no início da fila de espera. Quando a requisição roda de novo, o vLLM recalcula seus tokens desde o início. Versões mais antigas também podiam copiar blocos para a memória de CPU e de volta; o motor atual apenas recalcula, porque a documentação julga isso mais barato. O custo aparece como um tempo maior para a requisição preemptada e no contador `vllm:num_preemptions`.

### Modelos híbridos

Um modelo com camadas de janela deslizante (sliding-window) ou state-space não mantém uma entrada por token em toda camada. Cada tipo de camada recebe seu próprio grupo com seu próprio tamanho de página e sua própria regra para acerto. Os grupos compartilham um único pool.

## Follow-ups

- **Level 2:** Toda requisição começa com os mesmos 25 tokens. Quantos deles vêm do cache? Expected: 16, um bloco cheio; os últimos 9 tokens são calculados em toda requisição porque apenas blocos cheios são cacheados.
- **Level 3:** Dois locatários enviam o mesmo system prompt. O que um pode descobrir sobre o outro e qual campo impede isso? Expected: eles compartilham blocos, então a temporização de um locatário pode revelar o que o outro enviou; um cache_salt por locatário entra no hash, para que os dois nunca compartilhem um bloco.
- **Level 4:** Sob a política padrão, qual requisição o vLLM preempta se faltarem blocos livres e o que isso custa? Expected: a requisição em execução mais nova; todos os seus blocos são liberados, ela vai para o início da fila de espera e seus tokens são recalculados desde o início, o que o contador de preempções registra.

## Wrong answers

- "O vLLM faz swap de requisições preemptadas para a memória de CPU." Versões antigas podiam; o motor atual apenas recalcula, porque a documentação julga o recálculo mais barato, e o custo aparece no tempo daquela requisição e no contador de preempções.
- "O prefix cache tem seu próprio orçamento de memória." O cache é o pool; um bloco liberado mantém seu hash na lista livre até que um novo bloco seja necessário, então um servidor ocupado guarda menos prefixos antigos que um ocioso.
- "O hash de um bloco cobre apenas seus próprios 16 tokens." Ele é encadeado com o hash do bloco anterior, então um hash nomeia um prefixo inteiro, e também cobre o adaptador, as imagens e o salt.

## Taught in

[Como o pool de blocos gerencia a memória de KV](../../../manuals/vllm-101/sections/8-3-how-the-block-pool-manages-kv-memory.md) explica o pool, [a seção do orçamento de tokens](../../../manuals/vllm-101/sections/8-2-why-one-token-budget-replaces-a-prefill-phase.md) cobre a preempção, e [a lição de internos do motor de serving](../../../phases/17-infrastructure-and-production/04-vllm-serving-internals/docs/en.md) traz os números de fragmentação.
