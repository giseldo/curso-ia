---
id: cold-start-anatomy
title: Divida uma inicialização de oito minutos em partes
card: cost-capacity
kind: estimate
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [system-design, ml-depth]
tags: [cold-start, weight-loading, compile-cache, startup-probe]
minutes: 12
lessons: [phases/17-infrastructure-and-production/10-cold-start-mitigation]
manuals: [vllm-101#s-size-memory-on-a-dgx-spark, vllm-101#s-keep-cuda-graphs-and-compile-on, vllm-101#s-run-vllm-in-production, sglang-101#s-operating-sglang]
practice: []
cheatsheet: [serving-engines-compared, gpu-kubernetes]
related: [cost-capacity/warm-pool-or-cold-start, cost-capacity/autoscale-on-the-right-signal]
updated: 2026-11-03
---

Um pod servindo um modelo MoE em uma máquina de memória unificada levou cerca de oito minutos do início até ficar pronto. Divida esse tempo em suas partes, diga quais partes um reinício pode pular e estime como fica um reinício aquecido na mesma máquina.

## Short answer

A maior parte do tempo foi o carregamento dos pesos. O log do manual mostra cerca de 330 segundos para copiar 57 GiB de pesos para a memória nessa máquina, um tensor por vez a partir de uma página apoiada em arquivo. A inicialização do motor levou 127.54 segundos e inclui as duas capturas de grafos CUDA de 39 e 38 segundos e uma fatia de compilação de 18.67 segundos. Um reinício reaproveita o cache de compilação e nada mais, então um reinício aquecido nessa máquina é apenas um pouco menor que o frio, a menos que os pesos estejam preparados em memória do host ou exista um snapshot de processo, que um relato de campo levou de um cold start de 695 segundos para 9.6 segundos.

## Full answer

### As partes, a partir do log de inicialização

| Fase | Medido | Onde aparece no log |
|---|---|---|
| carregamento de pesos | 56.93 GiB em cerca de 330 segundos | linha de model loading |
| init do motor, perfil, KV cache, warmup, com ambas as capturas | 127.54 segundos, dos quais compilação 18.67 | linha de init engine |
| primeira captura de grafo, dentro do init do motor | 39 segundos, 1.17 GiB | primeira linha de graph capturing |
| segunda captura de grafo, dentro do init do motor | 38 segundos, 0.31 GiB | segunda linha de graph capturing |

As duas capturas terminam antes da linha de init, então fazem parte dos 127.54 segundos. Não as some por fora.

O servidor reportou pronto cerca de oito minutos depois de ler seus argumentos. Só o carregamento representa mais de dois terços disso.

### Por que o carregamento é lento nesta máquina

Cada tensor é copiado do arquivo de pesos mapeado em memória para a alocação da GPU. Nesta plataforma, uma issue aberta mediu cerca de 1.7 ms por tensor copiado da visão de arquivo, contra cerca de 0.2 ms para uma cópia que começa na memória do host. A release que o manual fixa economizou cerca de 25 segundos com uma busca indexada dos nomes de experts, e o custo de cópia por tensor permanece. O conselho do manual: mantenha os pesos em NVMe local, não em montagem de rede, e inicie o servidor uma vez e mantenha-o rodando.

### O que um reinício pula

O cache de compilação fica sob o diretório de cache do motor. Mantenha-o em um volume persistente e uma inicialização posterior o lê, reduzindo a fatia de compilação. O SGLang aponta todos os seus caches de kernel para um único diretório pelo mesmo motivo, e o manual o monta em um volume que sobrevive ao pod. As capturas de grafos e o carregamento de pesos se repetem em todo início. Portanto, a estimativa honesta para um reinício aquecido nesta máquina é o cold start menos a fatia de compilação, o que ainda dá vários minutos.

### Chegando abaixo de um minuto

A lição sobre cold starts associa cada etapa a uma camada: uma imagem pré-carregada elimina o pull da imagem, streaming de modelo reduz o carregamento de pesos pela metade aproximadamente, e um snapshot de memória de GPU restaura o estado carregado cerca de dez vezes mais rápido que um recarregamento. O manual do SGLang cita um relato de campo com o mesmo formato em outro motor e oito GPUs: um cold start de 695 segundos com 531 deles carregando pesos, 88 segundos mantendo caches de kernel e 9.6 segundos com checkpoint de processo e pesos preparados em memória do host. Abaixo de um minuto exige snapshot ou pesos preparados em memória, não um disco mais rápido.

### O que esse número define

O exemplo de Kubernetes no manual do vLLM dá à startup probe checagens em intervalos de 10 segundos ao longo de uma janela de 15 minutos e orienta definir a janela a partir do seu próprio cold start medido. Um autoscaler precisa de uma janela de estabilização pelo menos tão longa quanto isso, e o caminho interativo precisa de uma réplica aquecida, porque nenhum scale-out ajuda dentro de uma janela de oito minutos.

## Follow-ups

- **Level 3:** Qual fase domina nesta máquina e por quê? Expected: o carregamento de pesos em cerca de 330 segundos, porque cada tensor é copiado de uma página apoiada em arquivo, o que é lento nesta plataforma.
- **Level 3:** O que um cache de compilação persistente economiza em um reinício? Expected: a fatia de compilação do init do motor, 18.67 segundos aqui. O carregamento de pesos e as capturas de grafos permanecem.
- **Level 4:** Como levar o reinício para menos de um minuto? Expected: um checkpoint de processo ou snapshot de memória de GPU com os pesos preparados em memória do host, que no relato de campo caiu para 9.6 segundos. Só um disco mais rápido não chega lá.
- **Level 4:** O que uma inicialização de oito minutos implica para as probes e para o autoscaler? Expected: uma janela de startup probe maior que oito minutos, uma janela de estabilização pelo menos tão longa quanto e uma réplica aquecida para o caminho interativo.

## Wrong answers

- "A compilação é a parte lenta, use modo eager." A fatia de compilação foi 18.67 segundos de uma inicialização de oito minutos, e o modo eager custa velocidade de decode em toda requisição depois.
- "Uma GPU mais rápida carrega mais rápido." O carregamento estava limitado pelo caminho de cópia a partir da visão de arquivo, não pela GPU.
- "Reiniciar com frequência para pegar mudanças de configuração." Cada reinício paga o carregamento completo. O conselho do manual é iniciar uma vez e manter o servidor rodando.

## Taught in

A [seção de memória unificada do vLLM 101](../../../manuals/vllm-101/sections/2-3-size-memory-on-a-dgx-spark.md) explica o carregamento lento de pesos, a [seção de compilação](../../../manuals/vllm-101/sections/4-3-keep-cuda-graphs-and-compile-on.md) lê os tempos de captura e compilação, a [seção de produção](../../../manuals/vllm-101/sections/7-2-run-vllm-in-production.md) preserva o cache de compilação, a [seção de operação do SGLang 101](../../../manuals/sglang-101/sections/7-1-operating-sglang.md) relata as inicializações aquecidas e com checkpoint, e a [lição de mitigação de cold start](../../../phases/17-infrastructure-and-production/10-cold-start-mitigation/) mapeia cada fase para uma mitigação.
