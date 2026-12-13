---
id: warm-pool-or-cold-start
title: Réplica aquecida a noite toda ou cold start às oito
card: cost-capacity
kind: tradeoff
level: 2
roles: [inference-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, ml-breadth]
tags: [cold-start, warm-pool, serverless, scale-to-zero]
minutes: 10
lessons: [phases/17-infrastructure-and-production/10-cold-start-mitigation]
manuals: [vllm-101#s-run-vllm-in-production]
practice: []
cheatsheet: [llm-cost-caching, serving-engines-compared]
related: [cost-capacity/batch-lane-triage]
updated: 2026-11-03
---

Seu endpoint serverless escala para zero durante a noite. A primeira requisição da manhã espera minutos enquanto um modelo 70B carrega, e o produto quer o primeiro token em dois segundos. Um engenheiro quer uma réplica que nunca dorme. Outro chama isso de GPU queimando dinheiro a noite inteira. Resolva o impasse.

## Short answer

Os dois têm razão, e a decisão é aritmética por caminho. Uma réplica aquecida custa uma hora de GPU a cada hora, alguém chamando ou não, e elimina um cold start de vários minutos para um modelo grande. Um caminho interativo com meta apertada de primeiro token em um modelo grande precisa da réplica aquecida, enquanto um modelo pequeno com cold start de segundos, ou um caminho em segundo plano que tolera minutos, escala para zero. Em seguida, encurte o próprio cold start, para que menos caminhos precisem de réplica aquecida.

## Full answer

### Do que é feito um cold start

A anatomia da lição para um modelo 70B em um nó novo: provisionamento do nó 45 a 60 segundos, pull da imagem 120 a 300 segundos, pesos para a memória da GPU 45 a 120 segundos, init do motor 10 a 30 segundos. A soma dá 220 a 510 segundos, o que dá 3 a 8 minutos antes do primeiro token. O manual do vLLM mediu uma parte disso na própria máquina: 330 segundos para carregar 57 GiB de pesos.

### A aritmética do warm pool

A lição chama a aritmética de brutal em modelos pequenos e favorável em modelos grandes. Você paga 0.85 a 1.50 dólares por hora para evitar uma inicialização de 30 segundos em um modelo pequeno, e cerca de 4 dólares por hora para evitar uma inicialização de 5 minutos em um grande. Cinco produtos com uma réplica aquecida cada somam 3,600 horas de GPU por mês, chamados ou não. O limiar da lição: um warm pool se torna obrigatório quando a meta de primeiro token no P99 fica abaixo de 60 segundos em um modelo de 70B ou mais.

### Separe os caminhos por camada

| Caminho | Política |
|---|---|
| chat ao vivo, agente de voz | uma ou duas réplicas aquecidas |
| classificação noturna, batch | escalar para zero, um cold start de minutos não atrapalha |
| tenant premium | capacidade aquecida dedicada |

### Encurte o cold start

Cinco camadas, cada uma removendo uma fase: uma imagem de nó pré-carregada remove o pull da imagem, streaming de modelo reduz pela metade o carregamento de pesos, um snapshot de memória de GPU restaura o estado carregado em uma fração do tempo, warm pools escondem o restante e carregamento em camadas mantém pesos na memória do host. A tabela da lição leva um cold start de 328 segundos para cerca de 15 segundos com as camadas empilhadas, uma redução de 22 vezes. O manual do vLLM acrescenta a metade operacional: mantenha os pesos em disco local, mantenha o cache de compilação em volume persistente e meça uma inicialização fria e uma aquecida para toda imagem nova.

## Follow-ups

- **Level 2:** Quais caminhos recebem uma réplica aquecida primeiro? Expected: os interativos com meta apertada de primeiro token em um modelo grande, como chat ao vivo ou agente de voz.
- **Level 2:** Qual cold start é mais barato de esconder, o de um modelo pequeno ou o de um grande? Expected: em proporção, o do grande. Para um modelo pequeno você paga uma hora cheia de GPU para evitar segundos, e para um grande a mesma hora evita minutos.
- **Level 3:** Cite duas mitigações que removem fases inteiras do cold start. Expected: uma imagem de nó pré-carregada remove o pull da imagem, e um snapshot de memória de GPU remove a maior parte da leitura dos pesos e da inicialização.
- **Level 3:** Qual é a taxa de requisições de equilíbrio para uma réplica aquecida? Expected: a taxa acima da qual o custo dos cold starts, em requisições que perdem a meta, supera o preço por hora da GPU ociosa. O simulador da lição calcula isso.

## Wrong answers

- "Mantenha uma réplica aquecida em tudo, é a resposta simples." É uma hora de GPU a cada hora por produto. Cinco produtos ociosos a noite toda custam milhares de horas de GPU por mês.
- "Escale para zero em tudo e deixe o primeiro usuário esperar." Uma espera de minutos pelo primeiro token em um caminho interativo é uma queda, não uma espera.
- "Uma GPU maior carrega mais rápido." O carregamento é limitado pelo armazenamento e pelo caminho de cópia. A correção está em onde os pesos vivem e em existir ou não um snapshot.

## Taught in

A [lição de mitigação de cold start](../../../phases/17-infrastructure-and-production/10-cold-start-mitigation/) traz o custo de uma réplica aquecida e as cinco camadas de mitigação, e a [seção de produção do vLLM 101](../../../manuals/vllm-101/sections/7-2-run-vllm-in-production.md) mede o carregamento de pesos e mantém o cache de compilação.
