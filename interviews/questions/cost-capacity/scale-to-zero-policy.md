---
id: scale-to-zero-policy
title: Réplicas aquecidas por camada, com a aritmética
card: cost-capacity
kind: design
level: 4
roles: [inference-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [warm-pool, scale-to-zero, cold-start, tiers]
minutes: 18
lessons: [phases/17-infrastructure-and-production/10-cold-start-mitigation, phases/17-infrastructure-and-production/02-inference-platform-economics]
manuals: []
practice: []
cheatsheet: [llm-cost-caching, serving-engines-compared]
related: [cost-capacity/warm-pool-or-cold-start, cost-capacity/cold-start-anatomy, cost-capacity/per-token-or-per-minute]
updated: 2026-11-03
---

Você opera três camadas em uma plataforma de GPU serverless: usuários pagos em um chat ao vivo, usuários de trial no mesmo chat e um pipeline batch noturno. Projete a política de warm pool por camada, mostre a aritmética por trás dela e diga o que você mediria após um mês para revisitá-la.

## Short answer

Dê ao chat pago uma ou duas réplicas aquecidas, porque sua meta de primeiro token não absorve um cold start de minutos em um modelo grande. Dê aos usuários de trial uma margem menor, ou deixe-os usar a capacidade ociosa do pool pago, e deixe o pipeline batch escalar para zero, porque ele tolera um cold start de vários minutos. A aritmética compara o preço por hora da GPU vezes as horas ociosas contra as requisições que perderiam a meta durante um cold start, e após um mês você compara a utilização medida, a contagem de cold starts e a contagem de metas perdidas por camada.

## Full answer

### A aritmética que a lição apresenta

Uma réplica aquecida custa uma hora de GPU a cada hora. Uma réplica por produto significa um mês inteiro de horas de GPU chamando alguém ou não, e o exemplo da lição de cinco produtos com uma réplica aquecida cada soma 3,600 horas de GPU por mês ociosas. A lição chama a troca de brutal em modelos pequenos, onde você paga 0.85 a 1.50 dólares por hora para evitar uma inicialização de 30 segundos, e favorável em modelos grandes, onde cerca de 4 dólares por hora evitam uma inicialização de 5 minutos. Seu limiar para um warm pool obrigatório: uma meta de primeiro token no P99 abaixo de 60 segundos em um modelo de 70B ou mais.

### A política por camada

| Camada | Política | Por quê |
|---|---|---|
| chat ao vivo pago | uma a duas réplicas aquecidas | o caminho interativo de alto valor da lição, onde um cold start é queda |
| chat de trial | zero aquecida, ou transbordo no pool pago em prioridade menor | a perda é uma conversão, que você pode medir, contra um mês de horas de GPU |
| batch noturno | escalar para zero | a lição aceita um cold start de 5 a 10 minutos em caminhos em segundo plano |

O exercício da lição pede exatamente essa divisão e pede a conta. A camada paga é decidida pelo SLA. A camada batch é decidida por sua tolerância. A camada de trial é a decisão real, e é um experimento: a perda de conversão por um cold start na primeira sessão contra o preço de uma GPU ociosa.

### Deixe a política mais barata encolhendo a inicialização

Cada camada de mitigação move um nível em direção a zero. Uma imagem de nó pré-carregada remove o pull da imagem, streaming de modelo reduz pela metade o carregamento de pesos, um snapshot de memória de GPU restaura o estado carregado em uma fração do tempo e carregamento em camadas mantém pesos na memória do host. A tabela da lição reduz um cold start de 328 segundos para cerca de 15 segundos. Com uma inicialização de 15 segundos, a camada de trial pode escalar para zero com perda pequena, e o pool pago pode manter uma réplica em vez de duas.

### Combine a cobrança com a camada

As réplicas aquecidas rodam em alta utilização, que é onde a cobrança por minuto supera a cobrança por token, acima de cerca de 30 por cento de utilização sustentada na lição de economia. Picos de trial e o batch noturno ficam abaixo dessa linha, então cobrança por token ou uma camada batch a cerca de metade da tarifa serverless combinam com eles.

### O que medir após um mês

- Utilização por camada, hora a hora.
- Cold starts por dia e sua duração.
- Requisições que perderam a meta de primeiro token e se caíram dentro de um cold start.
- Conversões de trial em sessões que pegaram um cold start contra sessões que não pegaram.
- A taxa de requisições de equilíbrio por camada vinda do simulador da lição, contra a taxa medida.

## Follow-ups

- **Level 3:** Por que não dar aos usuários de trial o mesmo warm pool dos usuários pagos? Expected: uma réplica aquecida custa um mês de horas de GPU chegue tráfego de trial ou não. A decisão é a perda de conversão de um cold start contra esse custo, e o mês de medição responde isso.
- **Level 4:** Como um cold start de 15 segundos muda a política? Expected: camadas que toleram segundos escalam para zero, então o warm pool encolhe para os caminhos com metas de um ou dois segundos.
- **Level 4:** Qual sinal indica que a contagem de réplicas aquecidas está baixa demais? Expected: a fatia de requisições que perde a meta de primeiro token durante scale-outs, junto com a contagem de cold starts por dia.

## Wrong answers

- "Réplicas aquecidas para todas as camadas, o custo é pequeno." Uma réplica por produto é um mês de horas de GPU cada. Cinco produtos ociosos somam milhares de horas.
- "Escalar trial para zero, esses usuários são gratuitos." Um cold start de minutos na primeira sessão de trial é uma conversão perdida. Meça antes de decidir.
- "Manter o pipeline batch aquecido para terminar mais cedo." Batch tolera minutos. Uma GPU aquecida para ele é tempo ocioso pago pelo resto do dia.

## Taught in

A [lição de mitigação de cold start](../../../phases/17-infrastructure-and-production/10-cold-start-mitigation/) traz a aritmética do warm pool e o exercício de política por camadas, e a [lição de economia de plataformas de inferência](../../../phases/17-infrastructure-and-production/02-inference-platform-economics/) traz o cruzamento de por minuto contra por token.
