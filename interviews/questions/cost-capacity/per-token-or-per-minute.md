---
id: per-token-or-per-minute
title: Cobrança por token ou por minuto para carga diurna
card: cost-capacity
kind: tradeoff
level: 2
roles: [applied-ai-engineer, forward-deployed-ai-engineer, inference-engineer]
rounds: [system-design, customer]
tags: [pricing, utilization, dedicated-capacity, inference-platforms]
minutes: 8
lessons: [phases/17-infrastructure-and-production/02-inference-platform-economics, phases/17-infrastructure-and-production/01-managed-llm-platforms]
manuals: []
practice: []
cheatsheet: [managed-llm-platforms]
related: [cost-capacity/warm-pool-or-cold-start, cost-capacity/batch-lane-triage]
updated: 2026-11-03
---

Duas plataformas de inferência fazem cotação para o mesmo modelo aberto. Uma cobra por milhão de tokens. A outra aluga uma GPU dedicada por minuto. Seu tráfego é estável ao longo do dia útil e quase zero à noite. Qual precificação vence e qual número decide isso?

## Short answer

A utilização sustentada decide. A cobrança por token cobra apenas pelo que você usa, então vence quando o tráfego é em rajadas ou baixo e uma GPU dedicada ficaria ociosa. A cobrança por minuto cobra pelo tempo de relógio, então vence assim que você mantém a GPU ocupada, e a regra prática da lição coloca o cruzamento perto de 30 por cento de utilização sustentada. Uma carga que roda apenas durante o dia fica perto dessa linha, então meça sua utilização ao longo de uma semana completa antes de assinar.

## Full answer

### Duas funções de custo para uma mesma saída

A precificação por token reflete a curva de utilização da própria plataforma entre todos os seus clientes, e você não paga por tempo ocioso. A precificação por minuto ou por segundo reflete exclusividade: a GPU é sua e a conta corre chegue ou não uma requisição. A saída, uma resposta de modelo, é a mesma.

### O cruzamento

A lição de economia formula a regra: acima de cerca de 30 por cento de utilização sustentada de uma GPU dedicada, por minuto começa a vencer por token. Abaixo disso, por token vence porque você não paga pela ociosidade. A lição sobre plataformas com gerenciamento completo mostra o mesmo formato para reserva de capacidade em um hyperscaler: o ponto de equilíbrio fica por volta de 40 a 60 por cento de utilização sustentada, a economia chega a até 70 por cento em alta utilização e a reserva é cobrada quando ociosa.

### Calcule para o seu próprio tráfego

1. Pegue a contagem de requisições por hora do dia durante uma semana e os tokens por requisição.
2. A fatura por token é o total de tokens vezes a tarifa.
3. A fatura por minuto é o total de horas alugadas vezes a tarifa. Isso significa todas as horas, a menos que você escale para zero à noite, o que traz um cold start toda manhã.
4. A utilização é o tempo ocupado dividido pelo tempo alugado. Compare com o ponto de cruzamento.

### O que o preço não mostra

- Capacidade dedicada evita fila atrás de outros tenants. A lição sobre plataformas com gerenciamento completo mede uma mediana de primeiro token menor em instâncias reservadas do que em on-demand compartilhado para a mesma classe de modelo.
- Um modelo com fine-tuning pode mudar o preço por token. Uma plataforma na lição serve um fine-tune na tarifa do modelo base, o que é um diferencial. Uma GPU dedicada serve pelo mesmo preço por hora de qualquer maneira.
- Trabalho não interativo tem uma terceira opção: uma camada batch a cerca de metade da tarifa serverless.

### Uma resposta mista

Alugue capacidade dedicada para o piso diurno e envie o excedente e o batch noturno para cobrança por token ou batch. A utilização da parte dedicada permanece alta, e os picos nunca pagam por uma GPU ociosa.

## Follow-ups

- **Level 2:** Por que a cobrança por token custa mais por token do que o tempo da sua própria GPU em alta utilização? Expected: a margem da plataforma e o tempo ocioso dela estão embutidos na tarifa por token. Em alta utilização você paga por ociosidade que não tem.
- **Level 2:** O que muda quando você escala a GPU dedicada para zero à noite? Expected: você para de pagar pela noite e compra um cold start toda manhã, então as primeiras requisições do dia pagam em latência.
- **Level 3:** Por que a opção dedicada é mais rápida na cauda? Expected: capacidade on-demand compartilhada compete com o tráfego de todos os outros clientes, e capacidade dedicada não. Essa é a diferença que a lição sobre plataformas com gerenciamento completo mede entre latência de primeiro token reservada e on-demand.
- **Level 3:** Como um modelo ajustado por fine-tuning altera a comparação? Expected: uma plataforma por token pode servir o fine-tune na tarifa base ou cobrar um adicional por ele. Uma GPU dedicada serve pelo mesmo preço por hora de qualquer jeito.

## Wrong answers

- "Por token é sempre mais barato porque você nunca paga por ociosidade." Acima do cruzamento de utilização, a tarifa por token carrega a ociosidade e a margem da plataforma, e sua própria GPU sai mais barata.
- "Dedicado é sempre mais barato em escala." Só quando você o mantém ocupado. Uma carga apenas diurna o deixa ocioso metade do tempo.
- "Compare os preços de tabela." Os dois preços têm unidades diferentes. Só o seu perfil de tráfego os transforma em fatura.

## Taught in

A [lição de economia de plataformas de inferência](../../../phases/17-infrastructure-and-production/02-inference-platform-economics/) traz o cruzamento de por token contra por minuto, e a [lição de plataformas gerenciadas](../../../phases/17-infrastructure-and-production/01-managed-llm-platforms/) traz o ponto de equilíbrio para capacidade reservada.
