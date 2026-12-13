---
id: shadow-mode-is-a-smoke-test
title: O que uma semana em shadow mode prova
card: production-mlops
kind: concept
level: 1
roles: [ai-evaluation-reliability-engineer, inference-engineer, applied-ai-engineer]
rounds: [screen, ml-breadth]
tags: [shadow-mode, canary, rollout, release-gates]
minutes: 5
lessons: [phases/17-infrastructure-and-production/20-shadow-canary-progressive]
manuals: []
practice: []
cheatsheet: [progressive-delivery]
related: [production-mlops/canary-gates-above-noise, production-mlops/rollback-without-redeploy]
updated: 2026-11-03
---

Um colega quer pular o canary. O novo modelo rodou em shadow por uma semana sem erros e com a conta estável, então ele o considera validado. O que essa semana prova e o que ela deixa em aberto?

## Short answer

O shadow mode copia as requisições de produção para o candidato e registra suas saídas, sem que nenhum usuário as veja. Ele mostra que o candidato não trava, não recusa com mais frequência, não custa mais e não escreve respostas mais longas. Ele não consegue mostrar que os usuários preferem as respostas, porque nenhum usuário leu uma sequer. O shadow é um smoke test, e o canary é o primeiro teste de qualidade.

## Full answer

### O que o shadow registra

Para cada requisição, a saída do candidato é registrada ao lado da saída de produção:

- o texto da saída, como diff contra a produção;
- as contagens de tokens, que dão o delta de custo;
- a latência;
- recusas e erros rígidos.

### O que ele captura

Explosões de custo, regressões de tamanho, mudança na taxa de recusa e erros rígidos. Essas são as falhas que tornam um lançamento caro ou constrangedor, e o shadow as encontra com impacto zero para o usuário.

### O que ele deixa passar

Uma mudança de qualidade que um usuário notaria. A saída do candidato nunca chega a uma pessoa, então não há thumbs-down, nem ticket, nem sinal de retenção. Um modelo que dá respostas mais curtas, mais baratas e erradas passa no shadow.

### O que vem depois

Um canary expõe uma fatia crescente de usuários ao candidato, com um gate em cada etapa. A lição faz gate em cinco métricas: percentis de latência, custo por requisição, taxa de erro e recusa, distribuição do tamanho de saída e taxa de feedback de usuário. A progressão vai de 1 por cento para 10, 25, 50, 75 e 100 por cento. O primeiro feedback de usuário aparece aqui, não no shadow.

## Follow-ups

- **Level 1:** Qual sinal o shadow entrega que uma eval offline não entrega? Expected: o comportamento do candidato no mix real de requisições, incluindo custo e tamanho de saída por requisição.
- **Level 2:** O shadow mostra que o custo por requisição está 40 por cento acima da produção. O que fazer? Expected: pare antes de qualquer canary. Um custo mais de 20 por cento acima do baseline é violação de gate, e um modelo que quebra a economia unitária é caso de rollback.
- **Level 2:** Por que o shadow não consegue medir feedback do usuário? Expected: nenhum usuário vê a saída do candidato, então não há nada para um usuário avaliar ou reportar.
- **Level 3:** O shadow dobra a carga no seu serviço de modelo. Como mantê-lo acessível? Expected: envie uma fatia fixa das requisições para o candidato em vez de todas e registre as mesmas métricas para essa fatia.

## Wrong answers

- "O shadow passou, então a qualidade está boa." O shadow não tem usuário, então mede apenas custo, tamanho, erros e recusas.
- "O shadow é um canary em zero por cento." Um canary devolve a saída do candidato para usuários reais e faz gate no feedback deles. O shadow nunca devolve uma saída a um usuário.
- "Uma semana em shadow substitui a eval offline." A eval julga corretude em um conjunto rotulado. O shadow registra comportamento em tráfego real. Eles respondem a perguntas diferentes.

## Taught in

A [lição de entrega progressiva](../../../phases/17-infrastructure-and-production/20-shadow-canary-progressive/) define o shadow mode, os cinco gates de canary e o caminho de rollback.
