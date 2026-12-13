---
id: when-not-ml
title: Quando dizer não a um modelo de ML
card: system-design
kind: concept
level: 1
roles: [applied-ai-engineer, ai-data-engineer, forward-deployed-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, screen]
tags: [problem-framing, baselines, rules-vs-ml]
minutes: 8
lessons: [phases/02-ml-fundamentals/01-what-is-machine-learning, phases/02-ml-fundamentals/19-ml-system-design]
manuals: []
practice: []
cheatsheet: [ml-system-design]
related: [system-design/metric-layers-churn-auc, system-design/design-doc-blocking-review]
updated: 2026-11-03
---

Um product owner pede ao seu time "um modelo" para decidir quais chamados de suporte são escalados. Antes de projetar qualquer coisa, quais perguntas decidem se isso deveria ser um modelo aprendido, e o que faria você responder com uma regra no lugar?

## Short answer

Eu pergunto se uma regra curta já atinge o objetivo, se existem rótulos ou se podem ser coletados, se alguém vai agir sobre a predição, se os dados no momento da decisão contêm o sinal e se um erro é aceitável. Um modelo perde quando poucas condições permanecem corretas e se explicam sozinhas, quando não há rótulos ou quando o custo de construir e operar o sistema supera o valor das decisões melhores. Um modelo vence quando a regra ficou longa e frágil, porque um modelo aprendido é mais fácil de atualizar do que uma heurística complexa.

## Full answer

### Os casos contra um modelo

| Condição | Por que uma regra vence |
|---|---|
| A lógica cabe em poucas condições e segue correta | Mais barata de rodar, testar e explicar |
| Sem rótulos e sem meio prático de coletá-los | Nada com que aprender |
| Ninguém age sobre a predição | Uma pontuação melhor não muda nada |
| Os dados do momento da decisão não contêm o sinal | O modelo não consegue ver o que importa |
| Um erro é inaceitável e ninguém confere a saída | Um sistema probabilístico vai errar às vezes |
| O sistema custa mais do que valem as decisões melhores | Retorno negativo |
| O problema muda mais rápido que o retreino | O modelo está sempre defasado |

Uma tabela de consulta ou um limiar que cobre 99% dos casos é o sistema certo, e adicionar um modelo aumenta o custo de manutenção por pouco ganho.

### Os casos a favor de um modelo

O guia de regras citado na lição de design diz para não ter receio de lançar sem machine learning, e também para preferir um modelo a uma heurística complexa. O ponto de virada é quando a regra tem muitos ramos, quebra em casos novos e ninguém sabe dizer por que decide como decide. Um modelo aprendido é retreinado; uma regra longa é reescrita.

### Como eu conduziria o caso dos chamados

1. Perguntar qual é o critério de escalonamento, quem o aplica e quando as features existem.
2. Construir a regra que o time de suporte já usa, mesmo que viva em uma planilha, e medi-la.
3. Definir o ganho mínimo que um modelo precisa mostrar sobre essa regra antes de qualquer treino.
4. Só então coletar rótulos e treinar, e comparar contra a regra com a mesma métrica.

A regra também é o padrão seguro quando o serviço de modelo falha, então ela é construída primeiro de qualquer forma.

## Follow-ups

- **Level 1:** De onde vêm os rótulos para escalonar um chamado e qual é o atraso deles? Expected: de decisões ou resultados passados de escalonamento, que chegam após o fechamento do chamado; o atraso define quão frescos os dados de treino podem ser.
- **Level 2:** O time não tem histórico algum de escalonamento. O que você constrói primeiro? Expected: a regra, com registro da decisão e de suas entradas, para que os rótulos comecem a se acumular.
- **Level 2:** Um regulador exige que toda decisão de escalonamento seja explicável. O que muda? Expected: ou manter a regra, ou restringir o modelo a formas interpretáveis como uma árvore pequena ou um modelo linear.

## Wrong answers

- "Um modelo sempre vence uma regra com dados suficientes." A regra pode vencer quando as features carregam sinal fraco, e o ganho precisa ser medido, não assumido.
- "Colete dados depois; lance o modelo primeiro." Sem rótulos não há em que treinar nem contra o que avaliar.
- "O baseline heurístico é só uma checagem de sanidade." Ele é o competidor real e o padrão seguro para falhas.

## Taught in

A [introdução a machine learning](../../../phases/02-ml-fundamentals/01-what-is-machine-learning/) traz o fluxograma de decisão para quando não usar um modelo, e a [lição de design de sistemas de ML](../../../phases/02-ml-fundamentals/19-ml-system-design/) lista os casos em que uma regra vence e define o ganho mínimo.
