---
id: router-decides-hit-rate
title: Uma segunda réplica que desfaz o prefix cache
card: cost-capacity
kind: design
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [system-design, ml-depth]
tags: [routing, prefix-cache, replicas, session-affinity]
minutes: 15
lessons: [phases/17-infrastructure-and-production/19-ai-gateways]
manuals: [sglang-101#s-sgl-model-gateway, vllm-101#s-run-vllm-on-kubernetes]
practice: []
cheatsheet: [sglang-serving, llm-routing-gateways, gpu-kubernetes]
related: [cost-capacity/hit-rate-gauge-lies, inference-serving/prefix-cache-order]
updated: 2026-12-05
---

Você adiciona uma segunda réplica de serving para dobrar a capacidade. O throughput sobe, mas o tempo de primeiro token de sessões longas de chat piora e a taxa de acerto do cache nos dois servidores cai. Explique a causa e projete o roteamento para que a segunda réplica pare de desfazer o cache.

## Short answer

Cada réplica tem seu próprio KV cache, e um roteador que espalha requisições ao acaso ou em rodízio envia o quinto turno de um chat para a réplica que nunca viu os turnos um a quatro. Essa réplica faz prefill de todo o histórico novamente. Roteie cada conversa de volta para a réplica que guarda seu prefixo com uma política ciente de cache, como `--policy cache_aware` no `sgl-router` do SGLang 1.0, cujos motores precisam publicar eventos de KV. Em seguida, leia a taxa de acerto nos próprios servidores, porque a visão do roteador pode atrasar ou perder um evento.

## Full answer

### O mecanismo

Um Service comum do Kubernetes espalha requisições ao acaso. O controlador de paralelismo de dados dentro do servidor do SGLang usa round robin por padrão, o que ignora prefixos. De qualquer forma, os turnos de uma conversa caem em réplicas diferentes, e cada réplica computa o histórico que a outra já guarda. Um relato de campo no manual do SGLang mediu o dano: com roteamento turno a turno, 23 por cento dos tokens de entrada foram recomputados. Um único cabeçalho de requisição que fixou cada conversa em uma GPU subiu a taxa de acerto de cache de 64.7 para 92.1 por cento e reduziu pela metade a mediana de tempo até o primeiro token.

### Como um roteador ciente de cache escolhe um servidor

O SGLang 1.0 roteia entre servidores com o `sgl-router` 0.1.0, um roteador em Rust que substituiu o `sgl-model-gateway` das releases 0.5. Ele exige `--model-id`, e sua política padrão é `round_robin`, então um roteador iniciado sem `--policy cache_aware` ignora prefixos. O lançamento documentado acrescenta `--chat-routing reorg --policy cache_aware`.

`cache_aware` tokeniza a requisição e prefere o servidor que guarda o prefixo em cache mais longo, acima de uma correspondência mínima definida por uma flag do roteador. Ele constrói sua árvore de prefixos a partir dos eventos de KV que cada servidor publica, incluindo despejos. Um servidor só os publica quando inicia com `--kv-events-config`. Sem essa flag, o roteador não tem árvore para consultar.

A checagem de carga fica ao redor da correspondência. Um servidor no teto de admissão é pulado. Sem servidor preferido, o roteador escolhe o menos carregado entre dois servidores amostrados. Com `--affinity-mode balanced`, ele também deixa o servidor preferido quando esse servidor carrega muito mais carga que uma alternativa. Uma política apenas por prefixo sem checagem de carga empilharia toda conversa longa em um único servidor quente.

### A árvore segue os servidores, com atraso

O gateway da 0.5 registrava para onde havia enviado texto e nunca perguntava a um servidor o que ele ainda guardava. O roteador 1.0 lê o que cada servidor armazenou e despejou. Duas lacunas permanecem. Uma rajada que compartilha um prefixo frio pode se espalhar antes que o primeiro evento chegue. O ZMQ também descarta eventos na marca d'água alta do publicador, e uma remoção perdida deixa o roteador creditando a um servidor blocos que ele não guarda mais. Adicione um `replay_endpoint` ao `--kv-events-config` para que o roteador possa buscar novamente eventos descartados. Confira a taxa de acerto nos próprios servidores, pelos contadores deles ao longo de uma janela, e não apenas pelas decisões de roteamento.

### Escolha a política pelo tráfego

Use roteamento sensível ao cache para tráfego de chat e agentes, onde turnos compartilham prefixos longos. Uma política de power-of-two ou round-robin para tráfego batch com prompts únicos, porque um prompt sem prefixo em cache acima da correspondência mínima não ganha afinidade de qualquer maneira. Não coloque tráfego multi-turno atrás de paralelismo de dados dentro do servidor com seu padrão round-robin.

### A mesma ideia nas camadas do vLLM

O manual do vLLM lista roteadores que leem as métricas do motor para escolher uma réplica, e um que também lê os eventos de KV cache que o motor publica com `--kv-events-config`, para que uma requisição vá para a réplica que guarda seu prefixo. O roteador da stack de produção mantém uma sessão em uma réplica. No vocabulário da lição de gateways, isso é roteamento de provedores um nível abaixo: o AI gateway roteia entre provedores, e o roteador de motor roteia entre réplicas.

### Fixe o roteador junto com o motor

O manual do SGLang registra um incidente em que o mesmo build do motor entregou 132,140 tokens por segundo com uma versão do roteador e 69,767 com a seguinte. Faça benchmark do roteador e do motor como um único sistema e fixe ambas as versões.

## Follow-ups

- **Level 3:** Por que o roteador checa o balanceamento de carga antes da correspondência de prefixo? Expected: uma política apenas por prefixo mandaria toda conversa longa para um servidor quente. Tetos de admissão pulam um servidor cheio, e afinidade balanceada sai de um servidor preferido que carrega muito mais carga.
- **Level 3:** Qual tráfego deve evitar o roteamento por cache? Expected: tráfego batch com prompts únicos. Nenhum prompt atinge a correspondência mínima, então uma política baseada em carga faz o mesmo trabalho com menos estado.
- **Level 4:** A taxa de acerto de um servidor continua baixa embora o roteador envie as conversas dele para lá. Por quê? Expected: a árvore do roteador vem de eventos de KV, e o ZMQ descarta eventos na marca d'água alta. Uma remoção perdida credita ao servidor blocos despejados, então requisições chegam e fazem prefill. Adicione um replay endpoint e leia os contadores do próprio servidor.
- **Level 4:** Você atualiza o roteador sem tocar no motor. O que você mede? Expected: throughput e taxa de acerto do roteador e do motor como um único sistema, porque uma mudança só do roteador cortou o throughput pela metade em um incidente relatado.

## Wrong answers

- "Adicione uma réplica e a taxa de acerto de cada servidor fica igual." Cada réplica tem seu próprio cache, e roteamento aleatório divide toda conversa entre as duas.
- "Faça hash do id do usuário para um servidor e pronto." Isso mantém o usuário em um servidor e ignora carga. Um roteador ciente de cache com tetos de admissão tira carga de um servidor quente, para que um usuário pesado não sature uma réplica sem alívio.
- "Ative o paralelismo de dados dentro do servidor em vez de um roteador." O método padrão dele é round robin, que ignora prefixos, que é justamente o problema que você está resolvendo.

## Taught in

A [seção do model gateway do SGLang 101](../../../manuals/sglang-101/sections/6-4-sgl-model-gateway.md) explica o roteamento ciente de cache com `sgl-router` e o relato de campo, a [seção de Kubernetes do vLLM 101](../../../manuals/vllm-101/sections/6-4-run-vllm-on-kubernetes.md) nomeia os roteadores que leem métricas do motor e eventos de cache, e a [lição de AI gateways](../../../phases/17-infrastructure-and-production/19-ai-gateways/) posiciona o roteamento entre os recursos de gateway.
