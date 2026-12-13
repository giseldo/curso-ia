---
id: rollout-plan-take-home
title: Simule um plano de shadow, canary e rollback
card: production-mlops
kind: take-home
level: 4
roles: [ai-evaluation-reliability-engineer, inference-engineer, applied-ai-engineer]
rounds: [take-home, system-design]
tags: [canary, simulation, release-gates, rollback]
minutes: 60
lessons: [phases/17-infrastructure-and-production/20-shadow-canary-progressive]
manuals: []
practice: []
cheatsheet: [progressive-delivery]
related: [production-mlops/canary-gates-above-noise, production-mlops/canary-samples-at-one-percent, production-mlops/rollback-without-redeploy]
updated: 2026-11-03
---

Take-home. Você recebe um modelo candidato, um modelo baseline e uma semana de logs de requisições de produção com latência, contagens de tokens e feedback de usuário de cada requisição. Entregue um plano de rollout e um simulador que o execute: uma fase shadow, uma rampa canary com gates e um rollback. Injete pelo menos duas regressões e mostre onde o plano para em cada uma. Os logs trazem feedback apenas para as respostas que os usuários viram, então explique como o simulador produz feedback para o candidato.

## Short answer

Construa um simulador que reproduza os logs nos dois modelos, calcule as cinco métricas de gate por etapa e avance a rampa apenas quando todos os gates se mantiverem pelo número exigido de janelas. Defina cada limiar acima da variância entre execuções do próprio baseline, medida reproduzindo o baseline contra ele mesmo. Injete uma regressão de custo e uma regressão de qualidade e mostre a etapa em que cada uma para e o rollback que se segue.

## Full answer

### O que uma entrega completa contém

1. **O piso de ruído.** Reproduza o baseline contra ele mesmo e reporte a dispersão de cada métrica. Esse é o piso abaixo de cada gate.
2. **Os gates.** Percentis de latência, custo por requisição, taxa de erro e recusa, distribuição de tamanho de saída e taxa de feedback de usuário. Escreva cada um como multiplicador acima do piso. Os padrões da lição são P99 acima de 1.5x, custo mais de 20 por cento acima do baseline, erros em 2x, mudança na distribuição de tamanho e feedback em 1.5x.
3. **A fase shadow.** O candidato vê toda requisição e não devolve nada ao usuário. Reporte o delta de custo, a distribuição de tamanho, as recusas e os erros rígidos contra o baseline.
4. **A rampa.** Etapas em 1, 10, 25, 50, 75 e 100 por cento. Calcule o tempo de permanência em cada etapa a partir das amostras por janela, para que um gate nunca decida com um punhado de pontos.
5. **O rollback.** Modele como a lição descreve: flag de volta a zero e pin no digest anterior. O simulador mostra a etapa e o tempo que leva.
6. **Duas regressões.** O exercício da lição injeta uma regressão de custo de 25 por cento, e uma boa entrega mostra a parada na primeira etapa. A segunda regressão vive apenas na métrica de feedback, e a entrega mostra que ela fica invisível na primeira etapa e só para onde a amostra é grande o suficiente.
7. **Uma decisão escrita.** O segundo exercício da lição: um candidato com ganho de 3 por cento em acurácia e custo 18 por cento acima do baseline. Escreva os dois caminhos de política, lançar e não lançar, e nomeie quem decide.

### O que o revisor procura

- O piso é medido, não assumido.
- Os gates são multiplicadores e os limiares ficam acima do piso.
- A permanência é calculada por amostras, não pelo relógio.
- A regressão que a primeira etapa não enxerga é mostrada, não escondida.
- O rollback é ensaiado dentro da simulação.

### O que manter para produção

O código de avaliação de gates e a medição do piso de ruído viram as checagens do controlador real de canary. O harness de replay vira o teste de pré-lançamento para todo futuro candidato.

## Follow-ups

- **Level 3:** A regressão de feedback foi pega tarde. O plano está errado? Expected: não. Ele mostra o limite do gate de feedback, e a correção é uma permanência maior na etapa em que o feedback passa a ter amostras, ou uma métrica proxy com mais volume.
- **Level 4:** O candidato tem o mesmo custo e o mesmo tom do baseline. O que muda no plano? Expected: pule a etapa A/B após o canary, que a lição torna opcional para uma versão aprimorada do mesmo comportamento.
- **Level 4:** O que do simulador sobrevive em produção? Expected: o código de avaliação de gates e a medição do piso de ruído, que viram as checagens do controlador de canary.

## Wrong answers

- "Usar os limiares da lição como estão." Os números da lição são padrões. O piso vem do seu próprio baseline.
- "Avançar a rampa em agenda fixa." Uma rampa que anda pelo relógio ignora se um gate teve amostras suficientes.
- "Modelar o rollback como redeploy." O simulador deve modelar o mecanismo que você vai usar, e redeploy é justamente o mecanismo que a lição manda remover.

## Taught in

A [lição de entrega progressiva](../../../phases/17-infrastructure-and-production/20-shadow-canary-progressive/) apresenta os gates, a rampa e os exercícios que este take-home estende.
