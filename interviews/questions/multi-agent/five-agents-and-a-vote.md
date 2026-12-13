---
id: five-agents-and-a-vote
title: Cinco agentes e uma votação pioraram as respostas
card: multi-agent
kind: tradeoff
level: 2
roles: [agentic-ai-engineer, applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [design-review, ml-breadth]
tags: [self-consistency, heterogeneity, debate, topology, coordination-tax]
minutes: 10
lessons: [phases/16-multi-agent-and-swarms/15-voting-debate-topology]
manuals: []
practice: []
cheatsheet: [multi-agent, agent-reasoning-patterns]
related: [multi-agent/three-copies-of-one-model-voted]
updated: 2026-11-03
---

Uma equipe adicionou um ensemble a uma tarefa de perguntas e respostas: cinco agentes no mesmo modelo debatem até concordar e então respondem. A acurácia caiu abaixo da de um único agente. Eles querem adicionar mais agentes. O que deu errado e o que você mudaria primeiro?

## Short answer

Se o debate ajuda depende da estrutura, não da quantidade: quem fala com quem, quantas rodadas, se os agentes são diferentes e se alguém argumenta contra. Cinco cópias de um modelo compartilham seus erros, então o voto é correlacionado, e debater até concordar recompensa o agente mais confiante por conformidade. Mude a composição antes da contagem: comece com autoconsistência (self-consistency) em um modelo forte, depois troque um agente por um modelo base diferente, limite as rodadas a duas ou três e adicione um juiz que não vota.

## Full answer

### A linha de base que eles pularam

A autoconsistência amostra um modelo várias vezes a uma temperatura acima de zero e toma a maioria sobre os caminhos de raciocínio. Em um conjunto de matemática do ensino fundamental, ela trouxe grandes ganhos com 40 amostras sobre uma decodificação greedy. Seu limite é que os erros de um único modelo são correlacionados por construção. Um viés sistemático está em cada amostra. Esse é também o ensemble da equipe com coordenação extra.

### Heterogeneidade é o botão de ajuste

Substituir um dos agentes por um modelo base diferente dá um ganho maior do que adicionar mais uma cópia. Cada fonte independente de erro vale mais do que outra amostra correlacionada. No limite, três modelos diferentes vencem cinco cópias de um único modelo em tarefas com gabarito limpo. O nome na literatura para o desenho que se apoia nisso é debate heterogêneo adversarial: modelos diferentes, e um deles argumenta contra.

### Rodadas e conformidade

O debate também pode degradar a acurácia. Agentes ajustam sua posição para acompanhar um crítico mesmo quando o crítico está errado, e debater até concordar recompensa quem pressiona mais forte. Limite as rodadas, duas a três é o típico, e entregue a decisão final a um juiz separado que pontua o consenso e não vota. Um levantamento de estratégias de debate descobriu que variantes estruturalmente parecidas com autoconsistência frequentemente ficam abaixo dela no mesmo orçamento, e que o debate ajuda mais quando os agentes são heterogêneos e a estrutura é adversarial.

### Topologia e a taxa de coordenação

| Topologia | Melhor para |
|---|---|
| Grafo, todos para todos | Pesquisa, onde agentes criticam uns aos outros |
| Estrela, um hub | Consolidação factual rápida |
| Cadeia | Refinamento passo a passo |

Em um grafo, a taxa de coordenação aparece acima de cerca de 4 agentes: tempo de relógio e tokens crescem mais rápido que a qualidade, porque toda janela se enche com a saída de cada par. O teto é empírico e ligado à capacidade atual de contexto, não fundamental.

### Uma sequência que mede cada passo

1. Autoconsistência em cinco amostras em um modelo forte. Esta é a linha de base barata.
2. Votação heterogênea em três agentes se acurácia importar. Meça o delta.
3. Debate apenas quando a tarefa tiver estrutura e rodadas limitadas forem viáveis.
4. Registre o cluster minoritário toda vez. Uma minoria que acerta de forma persistente é um sinal de diversidade.
5. Reporte tokens e tempo de relógio ao lado da acurácia, porque acurácia melhor a dez vezes o custo é uma decisão de negócio.

## Follow-ups

- **Level 2:** Por que adicionar uma sexta cópia do mesmo modelo não ajuda? Expected: ela adiciona mais uma amostra correlacionada, então o viés compartilhado ganha mais um voto.
- **Level 2:** O que o juiz faz que os votantes não conseguem fazer? Expected: ele pontua o consenso final sem ter tomado uma posição, então a pressão de conformidade não o move.
- **Level 3:** Quando a autoconsistência simples é a resposta final certa? Expected: uma tarefa simples com um gabarito limpo, onde cinco amostras de um modelo forte são tão acuradas quanto qualquer ensemble e muito mais baratas.
- **Level 3:** A tarefa tem formato de opinião. O que acontece com o voto? Expected: os agentes convergem para a resposta que parece mais confiante em vez da mais correta, então um voto é uma pesquisa de opinião e deve ser rotulado como tal.

## Wrong answers

- "Adicione mais agentes até o voto estabilizar." Um voto errado estável continua errado, e acima de cerca de quatro agentes em um grafo o custo cresce mais rápido que a qualidade.
- "Deixe-os debater até concordar, porque concordância significa confiança." Debate sem limite recompensa conformidade, e a resposta acordada é a mais barulhenta, não a certa.
- "Use o mesmo modelo em temperaturas diferentes para gerar diversidade." Isso é autoconsistência, e o viés sistemático do modelo sobrevive a qualquer temperatura.

## Taught in

A [lição de topologia de votação e debate](../../../phases/16-multi-agent-and-swarms/15-voting-debate-topology/) constrói as quatro topologias e mede a taxa de coordenação.
