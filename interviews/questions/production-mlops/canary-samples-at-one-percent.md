---
id: canary-samples-at-one-percent
title: Quantas amostras um canary de um por cento gera
card: production-mlops
kind: estimate
level: 2
roles: [ai-evaluation-reliability-engineer, inference-engineer, ai-data-engineer]
rounds: [screen, system-design]
tags: [canary, sample-size, release-gates, metrics-cadence]
minutes: 8
lessons: [phases/17-infrastructure-and-production/20-shadow-canary-progressive]
manuals: []
practice: []
cheatsheet: [progressive-delivery]
related: [production-mlops/canary-gates-above-noise]
updated: 2026-11-03
---

Seu serviço atende 1,000 requisições por minuto. O canary abre em um por cento e o gate roda a cada cinco minutos. Aproximadamente quantos pontos de dados uma verificação do gate enxerga, e em quais gates você pode confiar nessa etapa?

## Short answer

Um por cento de 1,000 por minuto são 10 requisições por minuto no canary, então uma janela de cinco minutos reúne cerca de 50 pontos e uma janela de quinze minutos cerca de 150. Isso basta para ler latência e taxas de erro, mas é muito pouco para ler feedback dos usuários. Faça o gate da primeira etapa em latência, custo, erros e tamanho da saída, e aplique o gate de feedback em uma etapa posterior.

## Full answer

### A aritmética

A cadência da lição é uma verificação de gate a cada 5 a 15 minutos, conforme o volume. A 1 por cento de uma carga de 1,000 por minuto, o canary recebe 10 requisições por minuto, o que gera de 50 a 150 pontos de dados por janela.

### O que cada gate precisa desses pontos

| Gate | Com cerca de 50 pontos |
|---|---|
| Latência P50 e P95 | legível, com faixa ampla |
| Latência P99 | uma ou duas amostras decidem, então segure mais de uma janela |
| Custo por requisição | cada requisição reporta seus tokens, então um desvio grande aparece |
| Taxa de erro e recusa | um baseline de poucos por cento dá um punhado de eventos, então fica ruidoso |
| Distribuição do tamanho de saída | grosseira, mas um desvio grande aparece |
| Feedback do usuário | só alguns usuários avaliam a resposta, então uma janela tem no máximo poucas avaliações |

### A próxima etapa muda o cenário

Em 10 por cento, o canary vê cerca de dez vezes mais pontos por janela. O gate de feedback passa a ser utilizável ali. É por isso que a progressão pausa em cada etapa: a pausa não é formalidade, é o tempo que o gate precisa para coletar suas amostras.

### Registre a regra de permanência

Para cada etapa, defina o número de janelas que precisam passar com todos os gates verdes antes de aumentar a fatia. Um gate que exige duas janelas para confirmar uma violação dobra a exposição de uma regressão real, então escreva esse trade-off ao lado da regra.

## Follow-ups

- **Level 2:** Em qual etapa o gate de feedback dos usuários se torna utilizável? Expected: em 10 por cento, onde o canary vê cerca de dez vezes mais pontos por janela.
- **Level 2:** Por que uma janela mais longa não resolve a primeira etapa? Expected: uma janela mais longa soma pontos devagar, e uma regressão roda durante a janela inteira antes que o gate possa disparar.
- **Level 3:** O tráfego cai para um décimo à noite. Como o plano muda? Expected: a mesma fatia dá cerca de uma requisição por minuto, então aumente o tempo de permanência, comece com uma fatia maior ou rode a rampa durante o dia.
- **Level 3:** Uma violação precisa se manter por duas janelas antes de o gate disparar. Qual é o custo disso? Expected: uma regressão real continua rodando pelas duas janelas até a parada, então a regra troca menos alarmes falsos por maior exposição.

## Wrong answers

- "Um por cento é seguro, então os gates funcionam em um por cento." A fatia é segura para os usuários, mas a maioria dos gates fica cega nesse tamanho de amostra.
- "Verificar a cada minuto para detectar mais rápido." Uma janela de um minuto nessa etapa tem cerca de dez pontos, o que não permite calcular um percentil.
- "Começar em 25 por cento para ter estatística melhor." Um quarto dos usuários vê o modelo novo antes de qualquer gate ter disparado uma única vez.

## Taught in

A [lição de entrega progressiva](../../../phases/17-infrastructure-and-production/20-shadow-canary-progressive/) traz a cadência das métricas e as contagens de amostras por janela.
