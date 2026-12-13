---
id: hit-rate-gauge-lies
title: Duas taxas de acerto de cache em um único scrape
card: cost-capacity
kind: debug
level: 2
roles: [inference-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [debugging, ml-breadth]
tags: [metrics, prefix-cache, prometheus, gauges]
minutes: 8
lessons: [phases/17-infrastructure-and-production/14-prompt-semantic-caching]
manuals: [sglang-101#s-the-metrics-endpoint]
practice: []
cheatsheet: [sglang-serving, llm-cost-caching]
related: [cost-capacity/two-cache-layers, inference-serving/prefix-cache-order]
updated: 2026-11-03
---

Um painel do dashboard mostra a taxa de acerto de prefix cache de um servidor auto-hospedado em 94 por cento. Na mesma execução, os contadores do servidor dizem que ele computou 104,057 tokens de prompt e pegou 182,079 do cache. Ambas as leituras vêm de um único scrape do mesmo endpoint. Em qual você confia para uma decisão de custo e por que elas diferem?

## Short answer

Confie nos contadores. O gauge guarda a taxa de acerto do último intervalo de prefill que o agendador registrou, e quando ocioso ele mantém o valor do último batch, que foi um benchmark de prefixo compartilhado. Os contadores somam cada token de prefill desde que o servidor iniciou, e sua razão ao longo de toda a execução é 0.636, não 0.942. Para decidir sobre gastos, calcule a taxa a partir dos contadores ao longo de uma janela de tempo.

## Full answer

### Três tipos de série

Um gauge é um valor que o agendador sobrescreve a cada intervalo de log. Um scrape enxerga apenas o último valor. Um counter é um total que só cresce, e você o lê como taxa ao longo de uma janela. Um histogram é um conjunto de counters, um por bucket, e você lê percentis dele ao longo de uma janela.

### Comparando os dois índices de acerto

O gauge divide os tokens de hit de um intervalo de log pelos tokens de hit mais os tokens computados daquele intervalo. Quando nada roda, ele mantém seu último valor. Os contadores carregam as mesmas duas quantidades desde a inicialização, divididas por modo: input para tokens computados, e hits de device, host e storage para tokens em cache. Ao longo de toda a execução, 182,079 tokens em cache contra 286,136 tokens de prefill no total dão 0.636. O gauge em 0.942 descreve o benchmark de prefixo compartilhado que rodou por último. Ambos estão corretos e respondem a perguntas diferentes.

### A taxa em janela

O texto HELP do contador traz a fórmula, e em PromQL ela fica:

```promql
sum(rate(sglang:prefill_effective_tokens_total{mode=~".*_hit"}[5m]))
  / sum(rate(sglang:prefill_effective_tokens_total[5m]))
```

Uma ressalva vinda do código: os modos de hit somam contagens brutas de acerto, então após uma retração os mesmos tokens podem contar duas vezes. O modo input exclui a recontagem. A execução do manual não teve retrações, então seus números são exatos.

### Por que esta é uma questão de custo

A taxa de acerto decide se você reestrutura prompts, adiciona um roteador ciente de cache ou compra memória. Um gauge do último benchmark diz que os prompts estão ótimos. Os contadores dizem que mais de um terço dos tokens de prompt ao longo da execução foram computados. O material sobre economia de caching diz o mesmo para caches de provedores: meça sua própria taxa de acerto pelos campos de uso em toda resposta, e não tome um número publicado como seu.

### Em que alertar

Alerte em contadores e histogramas ao longo de uma janela. Alerte em um gauge apenas quando a condição durar vários minutos, como requisições em fila acima de zero ou uso de tokens perto de um. Leia o texto HELP e o código antes de montar um painel sobre uma métrica. O manual encontrou um gauge de utilização que permanece em zero na versão que fixou.

## Follow-ups

- **Level 2:** O que um gauge responde e o que um counter responde? Expected: um gauge responde o que aconteceu no último intervalo. Um counter responde quanto aconteceu desde o início, e uma taxa ao longo de uma janela transforma isso em tendência.
- **Level 3:** Por que a taxa baseada em contadores pode superestimar os acertos após retrações? Expected: os modos de hit somam contagens brutas de acerto, então uma requisição retraída que roda de novo conta seus tokens em cache duas vezes, enquanto o modo input exclui a recontagem.
- **Level 3:** Quais gauges podem acionar pager para você, e sob qual regra? Expected: requisições na fila acima de zero e uso de tokens perto de um, somente quando a condição se sustenta por vários minutos, nunca em um único scrape.
- **Level 4:** Um painel neste servidor mostra utilização em zero durante uma queda. Por quê? Expected: esse gauge permanece em zero na versão fixada por causa de uma regressão conhecida, então o painel mostra uma frota ociosa. Leia o texto HELP e o código antes de construir sobre uma métrica.

## Wrong answers

- "O gauge é o valor mais novo, então é o mais preciso." Ele é um retrato de um intervalo e mantém seu último valor quando ocioso.
- "Tire a média dos dois números." Eles respondem a perguntas diferentes, e os contadores já contêm a execução inteira.
- "A taxa real é menor, então desligue o cache." Uma taxa de 0.636 significa que um terço dos tokens de prompt foi computado. A correção está no layout do prompt ou no roteamento, não em desligar o cache.

## Taught in

A [seção do endpoint de métricas do SGLang 101](../../../manuals/sglang-101/sections/5-2-the-metrics-endpoint.md) mede as duas taxas de acerto em um servidor, e a [lição de economia de caching](../../../phases/17-infrastructure-and-production/14-prompt-semantic-caching/) orienta calcular a taxa a partir dos seus próprios campos de uso.
