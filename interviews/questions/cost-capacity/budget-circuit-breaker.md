---
id: budget-circuit-breaker
title: Controles que impedem um bug de gastar o orçamento do mês
card: cost-capacity
kind: design
level: 2
roles: [applied-ai-engineer, forward-deployed-ai-engineer, ai-data-engineer]
rounds: [system-design, design-review]
tags: [budget, circuit-breaker, rate-limiting, finops]
minutes: 10
lessons: [phases/11-llm-engineering/11-caching-cost, phases/17-infrastructure-and-production/27-finops-llms]
manuals: []
practice: []
cheatsheet: [llm-cost-caching]
related: [cost-capacity/cost-per-outcome]
updated: 2026-11-03
---

No mês passado, um bug em um loop de retry gastou todo o orçamento mensal de modelos em dois dias, e ninguém viu até chegar a fatura. Projete os controles que impedem o próximo, com os limiares e o que cada limiar faz.

## Short answer

Coloque um rastreador de custo em toda chamada e uma escada de limiares por cima dele. Em 70 por cento do orçamento alerte, em 85 por cento faça throttle para que toda requisição vá para o modelo mais barato e em 95 por cento pare para que apenas respostas em cache sejam servidas e novas chamadas sejam recusadas. Na frente da escada, adicione um rate limit e um teto diário de gasto por tenant, além de um kill switch que pausa um tenant cujo gasto salte muito acima do próprio histórico.

## Full answer

### O rastreador

Toda chamada registra timestamp, modelo, tokens de entrada e saída, latência, custo calculado, usuário, status de cache e categoria da requisição. O total acumulado contra o orçamento mensal é a entrada de cada controle abaixo. Uma checagem que roda à noite é lenta demais, porque um loop de retry gasta o orçamento de um dia em minutos.

### A escada de orçamento

| Fatia gasta | Ação |
|---|---|
| 70 por cento | enviar um alerta |
| 85 por cento | throttle: rotear toda requisição para o modelo mais barato |
| 95 por cento | parar: servir apenas respostas em cache, recusar novas requisições |

Cada degrau compra tempo para o próximo. O alerta dá às pessoas uma chance de agir, o throttle mantém o serviço no ar com qualidade menor enquanto o gasto desacelera e a parada protege o orçamento quando ninguém agiu.

### A escada por tenant

A lição de FinOps traz três controles por tenant para um produto multi-tenant:

1. Um rate limit em 2 a 3 vezes o pico esperado, com status de rate limit e cabeçalho de retry. O tenant sente atrito e não recebe fatura surpresa.
2. Um teto diário de gasto em 1.5 a 3 vezes o limite contratado. Cruzá-lo aperta o rate limit e alerta customer success.
3. Um kill switch quando o z-score do gasto contra o baseline do próprio tenant passa de 4. Ele pausa o tenant e aciona o plantão.

O z-score importa porque tenants diferem em ordens de grandeza. Um valor fixo é ruído para um tenant grande e um mês de orçamento para um pequeno.

### Teste a escada

O exercício da lição de caching simula 1,000 requisições contra um orçamento de 1.00 dólar e verifica se cada limiar dispara. O exercício de projeção prevê o mês pela média móvel de 7 dias e alerta quando a previsão passa do orçamento em mais de 20 por cento. Ambos pertencem à suíte de testes, porque um circuit breaker que nunca foi disparado de propósito é só esperança.

### Onde ele roda

No gateway, por onde toda chamada passa. Um controle que vive em uma aplicação deixa passar a aplicação que tem o bug.

## Follow-ups

- **Level 2:** Por que três limiares e não uma parada rígida única? Expected: o alerta dá tempo às pessoas, o throttle compra mais tempo com qualidade menor e a parada protege o orçamento. Uma parada rígida única surpreende usuários sem aviso.
- **Level 3:** O que muda para os usuários durante a etapa de throttle? Expected: a qualidade, porque toda requisição vai para o modelo mais barato. O serviço continua no ar enquanto o gasto desacelera.
- **Level 3:** Por que o kill switch é relativo ao histórico do tenant? Expected: tenants diferem em ordens de grandeza. Um z-score pega um salto em um tenant pequeno e ignora um dia normal em um grande.
- **Level 4:** O bug de retry gastou o orçamento em dois dias. Qual controle dispara primeiro? Expected: o teto diário de gasto ou o kill switch por z-score dispara no primeiro dia. A escada mensal só teria avisado em 70 por cento.

## Wrong answers

- "Definir um limite rígido no provedor e parar por aí." O limite do provedor para todos os tenants ao mesmo tempo sem aviso. A escada degrada primeiro e isola o tenant.
- "Um alerta no canal da equipe já basta." O incidente é um bug de madrugada. O throttle e a parada agem sem depender de uma pessoa.
- "Checar o orçamento toda noite." Um loop de retry gasta o orçamento de um dia em minutos. O rastreador precisa rodar em toda chamada.

## Taught in

A [lição de caching e custo](../../../phases/11-llm-engineering/11-caching-cost/) define os três limiares de orçamento, e a [lição de FinOps](../../../phases/17-infrastructure-and-production/27-finops-llms/) acrescenta a escada de aplicação por tenant.
