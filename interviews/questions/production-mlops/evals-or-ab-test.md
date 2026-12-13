---
id: evals-or-ab-test
title: Por que um score maior na eval ainda exige experimento
card: production-mlops
kind: concept
level: 1
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [screen, ml-breadth]
tags: [evals, ab-testing, experiments, product-metrics]
minutes: 5
lessons: [phases/17-infrastructure-and-production/21-ab-testing-llm-features, phases/17-infrastructure-and-production/20-shadow-canary-progressive]
manuals: []
practice: []
cheatsheet: [progressive-delivery, llm-evaluation]
related: [production-mlops/peeking-at-an-ab-test, production-mlops/shadow-mode-is-a-smoke-test]
updated: 2026-11-03
---

Seu novo prompt pontua mais alto que o antigo no conjunto rotulado. Um product manager pergunta por que você ainda quer um teste online randomizado antes do lançamento completo. Dê a versão de dois minutos.

## Short answer

Uma eval diz se o modelo consegue executar a tarefa em uma distribuição fixa e rotulada. Um teste randomizado com usuários reais diz se os usuários percebem e se importam. Um prompt pode vencer no conjunto rotulado e não mover nenhuma métrica de produto, ou movê-la na direção errada. Você precisa dos dois: a eval bloqueia uma regressão antes que qualquer usuário a veja, e o experimento confirma o efeito no produto depois.

## Full answer

### Duas perguntas diferentes

Uma eval roda offline em um conjunto rotulado com um juiz, que pode ser uma rubrica, um modelo ou uma pessoa. Ela responde: a saída é correta, útil e segura nesta distribuição?

Um teste A/B roda online com usuários reais alocados ao acaso. Ele responde: a variante move a métrica no nível do usuário que importa, como retenção ou conclusão de tarefa?

### Por que um só não basta

Todo engenheiro sênior conhece uma feature que foi para produção porque parecia melhor, sem experimento. Muitas delas regrediram uma métrica de produto que ninguém acompanhou por meses. A eval não enxerga a preferência do usuário. O experimento não pega uma regressão antes da exposição. Cada um cobre o ponto cego do outro.

### O que testar online

A lição aponta três eixos testáveis:

1. Redação e estrutura do prompt. Métricas: sucesso da tarefa, retenção, custo por requisição.
2. Escolha de modelo. Métricas: acurácia na tarefa, custo por requisição e latência P99 juntos.
3. Parâmetros de geração como temperatura e top-p. Métrica: específica da tarefa.

### A ordem

Eval primeiro. Depois shadow e canary para provar que a variante é estável. Em seguida, um teste A/B com divisão de 50 por cento quando a variante for uma alternativa distinta. Quando for apenas uma versão aprimorada do mesmo comportamento, o canary pode ir a 100 por cento sem a etapa de A/B. Aprimorada significa que a eval mostrou o ganho. Os gates do canary não medem conclusão de tarefa, então pular o A/B confia na eval para isso.

## Follow-ups

- **Level 1:** Cite uma métrica que um experimento produz e uma eval não consegue. Expected: uma métrica no nível do usuário como retenção, conversão ou taxa de thumbs-down.
- **Level 2:** O canary passou e o experimento mostra uma pequena queda na conversão. Lançar? Expected: não por padrão. Defina o critério de escalonamento antes do início do teste e trate uma métrica primária negativa como parada.
- **Level 2:** Quando você pula o experimento após um canary? Expected: quando a nova versão é uma melhoria do mesmo comportamento, e não uma alternativa com curva de custo ou tom diferentes.
- **Level 3:** Por que o não determinismo do modelo muda o tamanho da amostra? Expected: entradas idênticas geram saídas diferentes, então a amostra efetiva é menor que a nominal. A lição multiplica a amostra necessária por cerca de 1.3 a 1.5.

## Wrong answers

- "O conjunto de eval é maior, então é mais confiável." O conjunto de eval é fixo e rotulado, e mede corretude, não o que os usuários preferem.
- "Rodar o experimento e pular a eval para ganhar uma semana." Sem a eval, uma regressão chega aos usuários antes que alguém consiga vê-la.
- "Se a eval e o experimento discordarem, o experimento está errado." Eles medem coisas diferentes. Uma resposta correta de que os usuários não gostam é um resultado real.

## Taught in

A [lição de testes A/B](../../../phases/17-infrastructure-and-production/21-ab-testing-llm-features/) separa evals de experimentos, e a [lição de entrega progressiva](../../../phases/17-infrastructure-and-production/20-shadow-canary-progressive/) posiciona o experimento após o canary.
