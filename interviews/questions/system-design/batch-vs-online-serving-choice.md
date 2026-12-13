---
id: batch-vs-online-serving-choice
title: Serving batch ou online para limite de duas horas
card: system-design
kind: tradeoff
level: 2
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [system-design]
tags: [batch-inference, online-inference, staleness, cost]
minutes: 12
lessons: [phases/02-ml-fundamentals/19-ml-system-design]
manuals: []
practice: []
cheatsheet: [ml-system-design]
related: [system-design/churn-model-system, system-design/fraud-check-100ms]
updated: 2026-11-03
---

Uma pontuação de ranqueamento de feed não pode ter mais de duas horas de idade para 5,000,000 de itens, e o pico de serving é de 120 requisições por segundo. Precifique o serving batch e o online com a fórmula de custo da lição, escolha um e diga o que faria a escolha virar.

## Short answer

Com um job batch de uma hora e um limite de defasagem de duas horas, o job precisa rodar a cada hora, o que o modelo de custo da lição precifica em 24.0 execuções por dia sobre 5,000,000 de itens por $48.50 ao dia. Duas réplicas online dimensionadas para 120 QPS de pico custam $24.00 ao dia e servem os dados mais recentes. O online vence aqui; a escolha vira quando o limite de defasagem relaxa o suficiente para cortar execuções, ou quando o tráfego de pico cresce a ponto de exigir muitas réplicas.

## Full answer

### Como cada plano é precificado

| Propriedade | Batch | Online |
|---|---|---|
| Atualidade | Tão antigo quanto a última execução mais o tempo de execução | Os dados da requisição |
| Latência de requisição | Uma leitura chave-valor, poucos milissegundos | Busca de features mais tempo do modelo, 35 ms no modelo |
| Fator de custo | Entidades vezes execuções por dia | Réplicas dimensionadas para QPS de pico, mínimo de duas |
| Novas entidades | Sem pontuação até a próxima execução | Pontuado na primeira requisição |
| Quando quebra | Pontuações antigas continuam legíveis | Requisições falham ou dão timeout |

O batch precisa terminar dentro do limite de defasagem, então o tempo entre execuções é o limite menos o tempo do job. Cada execução pontua toda entidade, quer alguém pergunte ou não. O online paga por réplicas ociosas entre picos, com piso de duas para disponibilidade.

### A aritmética para esta carga

O limite de defasagem de duas horas menos um job de uma hora deixa uma hora entre execuções, logo 24.0 execuções por dia. Toda execução pontua todos os 5,000,000 de itens. É por isso que o plano batch custa $48.50 ao dia enquanto o plano online fica no piso de duas réplicas de $24.00, já que 120 QPS de pico cabem na capacidade de duas réplicas.

### O que faz a escolha virar

- Um limite de defasagem maior corta execuções e custo batch na mesma proporção; o job noturno de churn na mesma lição custa menos de um dólar.
- Um limite de defasagem menor que um job batch torna o batch inviável a qualquer preço.
- Um pico muito maior exige mais réplicas e eleva o custo online linearmente com o tráfego de pico.
- Um orçamento de latência abaixo do tempo do modelo no caminho online descarta o online, e um híbrido serve itens conhecidos de um store e itens novos online.

### Sobre o que a decisão não é

Atualidade e custo decidem; a qualidade do modelo não muda entre os dois planos. Os modos de falha diferem: um job batch quebrado deixa pontuações antigas, porém legíveis, enquanto um serviço online quebrado falha requisições, então o design online precisa de um padrão como a última pontuação armazenada ou a heurística.

## Follow-ups

- **Level 2:** Por que o plano online está no mínimo aqui? Expected: duas réplicas é o piso de disponibilidade, e 120 QPS de pico cabem no que duas réplicas atendem, então o tráfego não dirige a contagem.
- **Level 2:** O job leva mais tempo que o limite de defasagem. O que o planejador retorna? Expected: inviável; nenhum agendamento satisfaz o limite, então os orçamentos ou o job precisam mudar.
- **Level 3:** Projete o híbrido. Expected: o batch pontua itens conhecidos no agendamento relaxado, o online pontua itens novos e requisições que precisam de dados recentes; precifique como a soma de um plano batch mais barato e uma camada online pequena.
- **Level 3:** Qual verificação do design document isso alimenta? Expected: a verificação de adequação de serving, que precifica o modo escolhido contra os orçamentos de defasagem, latência e custo e reprova um modo que perca qualquer um deles.

## Wrong answers

- "Batch é sempre mais barato." O custo batch escala com execuções por dia vezes entidades; um limite apertado de defasagem torna esse o plano caro.
- "Online é sempre mais recente, então é sempre melhor." Mais atualidade custa réplicas, e um processo noturno não consegue usar atualidade que não lê.
- "Escolha pela acurácia do modelo." A acurácia é a mesma nos dois planos; a escolha é sobre atualidade, latência e custo.

## Taught in

A [lição de design de sistemas de ML](../../../phases/02-ml-fundamentals/19-ml-system-design/) constrói o modelo de custo batch e online e o executa na carga de ranqueamento de feed.
