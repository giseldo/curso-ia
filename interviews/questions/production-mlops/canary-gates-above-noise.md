---
id: canary-gates-above-noise
title: Defina gates de canary que não parem por ruído
card: production-mlops
kind: design
level: 3
roles: [ai-evaluation-reliability-engineer, inference-engineer, applied-ai-engineer]
rounds: [system-design, design-review]
tags: [canary, release-gates, non-determinism, latency-percentiles]
minutes: 12
lessons: [phases/17-infrastructure-and-production/20-shadow-canary-progressive]
manuals: []
practice: []
cheatsheet: [progressive-delivery]
related: [production-mlops/shadow-mode-is-a-smoke-test, production-mlops/canary-samples-at-one-percent, production-mlops/rollback-without-redeploy]
updated: 2026-11-03
---

Você executa um canary para um novo modelo. A equipe quer uma regra que interrompa o rollout quando o canary e o baseline diferirem em qualquer métrica. Projete os gates para que capturem uma regressão real e deixem um rollout saudável passar.

## Short answer

Escreva cada gate como um multiplicador acima do baseline, nunca como igualdade. Use gates em cinco métricas: percentis de latência, custo por requisição, taxa de erro e recusa, distribuição do tamanho de saída e taxa de feedback dos usuários. Coloque cada limiar acima da variância entre execuções, que a lição mediu em até 15 por cento em entradas idênticas, e mantenha cada etapa tempo suficiente para coletar as amostras de que o gate precisa.

## Full answer

### Por que a igualdade falha

Entradas idênticas produzem saídas diferentes. Reduções de ponto flutuante na GPU rodam em ordem distinta para cada formato de batch, o tamanho do batch muda entre execuções e a amostragem com temperatura acima de zero adiciona aleatoriedade própria. A lição relata até 15 por cento de variação de acurácia entre execuções no mesmo conjunto de eval. "Estável", portanto, significa dentro da variância esperada, não idêntico ao baseline.

### Os cinco gates

| Métrica | Violação |
|---|---|
| Latência P50, P95, P99 | P99 do canary acima de 1.5x o baseline |
| Custo por requisição | mais de 20 por cento acima do baseline |
| Taxa de erro e recusa | 2x o baseline |
| Tamanho da saída, média e P99 | mudança na distribuição |
| Feedback do usuário, thumbs-down e tickets | 1.5x o baseline |

### Meça o piso de ruído antes

Antes do canary, rode dois braços do mesmo modelo baseline e registre a dispersão de cada métrica entre eles. Essa dispersão é o piso. Um gate abaixo dela interrompe todo rollout, inclusive um bom. O exercício da lição pede os multiplicadores quando o ruído de eval é mais ou menos 7 por cento, e a resposta é um gate acima dessa faixa.

### Mantenha cada etapa por tempo suficiente

A progressão segue 1, 10, 25, 50, 75 e 100 por cento. Os gates verificam a cada 5 a 15 minutos. A 1 por cento de uma carga de 1,000 por minuto, o canary vê 10 requisições por minuto, o que dá 50 a 150 pontos de dados por janela. Isso basta para ler latência e erros, mas uma ou duas amostras decidem o P99, então o gate de P99 precisa esperar mais de uma janela. É pouco demais para feedback de usuários. Cada etapa deve pausar até o gate ter suas amostras.

### Mantenha a saída barata

Uma interrupção só ajuda quando o rollback é rápido. Mantenha a fatia de tráfego em uma flag de política e o modelo em um registro com digest fixado, para que uma violação reverta em segundos.

## Follow-ups

- **Level 3:** Como você descobre o tamanho do ruído antes de o canary começar? Expected: rode dois braços canary do mesmo baseline e registre a dispersão de cada métrica entre eles.
- **Level 3:** O feedback dos usuários na primeira etapa é escasso demais para servir de gate. O que fazer? Expected: faça o gate das etapas iniciais por latência, custo, erros e tamanho, e aplique o gate de feedback a partir da etapa que tiver amostras suficientes.
- **Level 4:** Um gate dispara em uma etapa e a métrica volta ao normal na verificação seguinte. Continuar ou parar? Expected: parar e investigar. Um gate que oscila está dentro do ruído ou vê uma regressão intermitente, e ambos exigem decisão antes que mais usuários vejam o modelo.

## Wrong answers

- "Parar em qualquer diferença em relação ao baseline." Duas execuções do mesmo modelo diferem, então essa regra para todo rollout.
- "Fazer gate na latência média." A média esconde a cauda. Faça o gate nos percentis.
- "Não permitir aumento de custo." Um modelo melhor pode custar mais. A lição define a violação em 20 por cento, e o produto decide se o ganho paga o custo.

## Taught in

A [lição de entrega progressiva](../../../phases/17-infrastructure-and-production/20-shadow-canary-progressive/) lista os cinco gates, o teto de não determinismo e a cadência das etapas.
