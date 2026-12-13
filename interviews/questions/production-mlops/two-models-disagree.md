---
id: two-models-disagree
title: Quando o agente de triagem deve dizer que não sabe
card: production-mlops
kind: concept
level: 2
roles: [ai-evaluation-reliability-engineer, inference-engineer]
rounds: [ml-breadth, system-design]
tags: [ai-sre, incident-triage, adversarial-evaluation, human-approval]
minutes: 8
lessons: [phases/17-infrastructure-and-production/23-sre-for-ai]
manuals: []
practice: []
cheatsheet: [sre-for-ai]
related: [production-mlops/narrow-auto-remediation, production-mlops/prediction-without-action]
updated: 2026-11-03
---

Um agente de triagem de incidentes propõe uma causa raiz para cada alerta. A equipe de plantão parou de confiar nele depois de várias respostas erradas e confiantes. Qual padrão da lição de SRE aumenta a confiança na saída dele e o que a equipe faz quando o padrão indica que o agente está inseguro?

## Short answer

Rode dois modelos de forma independente sobre o mesmo incidente. Quando concordam na causa raiz, a confiança é alta. Quando discordam, o sistema escala para uma pessoa com as duas hipóteses e suas evidências visíveis, em vez de escolher uma. O padrão filtra causas raiz inventadas a baixo custo, e a própria discordância avisa o plantonista de que o incidente é incerto.

## Full answer

### Avaliação adversarial

A lição batiza o padrão com o nome de um produto que o implementa: dois modelos analisam o mesmo incidente por conta própria. Concordância é confiança. Discordância é escalonamento com ambas as hipóteses exibidas. É simples e é um filtro eficaz contra uma resposta errada confiante, porque duas análises independentes raramente inventam a mesma causa.

### Onde ele fica na arquitetura

Um supervisor divide o incidente em subconsultas. Agentes especializados com acesso a ferramentas buscam logs, executam consultas de métricas e recuperam runbooks. O supervisor monta uma hipótese com evidências e a mostra para uma pessoa, que aprova ou redireciona. Só então uma ação roda, e apenas de um conjunto restrito aprovado. A checagem de dois modelos fica na etapa da hipótese, antes de a pessoa vê-la.

### O que a pessoa faz diante de uma discordância

Lê ambas as hipóteses e as evidências que cada uma cita. Escolhe uma, redireciona os agentes ou inicia a investigação manual com duas pistas em vez de nenhuma. A divisão de trabalho da lição se mantém: o agente propõe hipóteses e consultas, e a pessoa toma a decisão de julgamento.

### O que os agentes lembram

Runbooks e postmortems vivem em um banco vetorial, e ambos os modelos consultam esse banco em todo incidente. A memória operacional sobrevive à rotatividade da equipe, e o primeiro incidente de um engenheiro novo tem todo o histórico por trás.

### O limite da concordância

Dois modelos que compartilham dados de treinamento podem concordar e errar juntos. Concordância eleva a confiança, não é prova. Exija que toda hipótese cite as linhas de log e as consultas de métricas por trás dela, para que o plantonista possa checar as evidências e não a eloquência.

## Follow-ups

- **Level 2:** Por que um veredito dividido é útil para quem está no plantão? Expected: ele marca o incidente como incerto e entrega ao plantonista duas causas candidatas com suas evidências.
- **Level 3:** Os dois modelos concordam e ambos estão errados. Como você pega isso? Expected: exija que cada hipótese cite evidências que o plantonista possa verificar e mantenha a aprovação humana antes de qualquer ação.
- **Level 3:** Quanto o padrão custa? Expected: duas execuções de modelo por incidente mais a latência da mais lenta, o que é pequeno perto dos primeiros vinte minutos de investigação manual que a lição diz serem automatizáveis.

## Wrong answers

- "Perguntar duas vezes ao mesmo modelo com temperatura zero." Uma repetição do mesmo modelo compartilha os mesmos pontos cegos. O padrão exige análises independentes.
- "Deixar uma hipótese concordada disparar a correção sozinha." Concordância eleva a confiança. A pessoa ainda aprova a ação, e apenas ações restritas são automatizadas.
- "Discordância prova que o agente é inútil." Significa que o incidente é incerto, que é exatamente quando uma pessoa deve olhar.

## Taught in

A [lição de SRE para IA](../../../phases/17-infrastructure-and-production/23-sre-for-ai/) descreve o padrão de avaliação adversarial e a arquitetura de supervisor com aprovação humana.
