---
id: rollback-without-redeploy
title: Faça o próximo rollback levar segundos
card: production-mlops
kind: design
level: 2
roles: [ai-evaluation-reliability-engineer, inference-engineer, applied-ai-engineer]
rounds: [system-design, design-review]
tags: [rollback, feature-flags, model-registry, canary]
minutes: 10
lessons: [phases/17-infrastructure-and-production/20-shadow-canary-progressive]
manuals: []
practice: []
cheatsheet: [progressive-delivery]
related: [production-mlops/canary-gates-above-noise, production-mlops/shadow-mode-is-a-smoke-test]
updated: 2026-11-03
---

No trimestre passado, um lançamento ruim de modelo levou três horas para ser desfeito porque o único caminho de volta era um novo deploy. Agora você é dono do caminho de release. Projete-o para que, da próxima vez, a volta leve segundos. Nomeie as peças e diga o que cada uma guarda.

## Short answer

Separe a política do modelo. Mantenha a divisão de tráfego em uma feature flag que uma alteração de config alterna e mantenha o modelo em um registro sob um digest fixado que nunca atualiza sozinho. Um rollback passa a ser duas ações: reverter a flag e apontar o pin para o digest anterior, o que também restaura a versão de prompt e template fixada com aquele modelo. Nada é reconstruído e nada sofre redeploy.

## Full answer

### Duas coisas mudam em um lançamento

1. **A política.** Qual fatia do tráfego vai para qual modelo. Ela vive em um sistema de feature flags, e uma alteração leva segundos.
2. **O modelo.** O artefato em si. Ele vive em um registro com um digest de conteúdo. Um digest fixado não se move quando um novo build aparece.

Um deploy acopla os dois: para mudar a política você precisa enviar um novo build. A regra da lição é direta: se a sua stack precisa de redeploy para fazer rollback, corrija isso antes de lançar qualquer coisa.

### O rollback

Reverta a flag, aponte o digest fixado para o anterior e restaure os limiares dos gates que o acompanhavam. A lição coloca toda a sequência em segundos, contra horas de um redeploy. Na história de abertura, o redeploy levou três horas e a troca de flag teria levado 30 segundos.

### A mesma flag controla o canary

A fatia do canary vive na mesma flag: 1, 10, 25, 50, 75 e depois 100 por cento. Uma violação de gate zera a fatia de volta. Isso torna a interrupção e o rollback o mesmo mecanismo, de modo que o caminho ensaiado em todo rollout é o mesmo usado em um incidente.

### O formato das ferramentas

Um controlador de entrega progressiva no cluster desloca pesos no service mesh ou no ingress. Uma plataforma de serving de modelos pode carregar a própria divisão do canary. Um serviço de feature flags guarda a política. Escolha um de cada e mantenha o modelo antigo implantado até o novo sustentar 100 por cento passando pelos gates.

### Ensaie

O exercício da lição pede um rollback abaixo de 60 segundos ponta a ponta. Cronometre em staging a cada release e trate um resultado mais lento como bloqueador de lançamento.

## Follow-ups

- **Level 2:** Por que fixar o modelo por digest e não por tag? Expected: uma tag pode apontar para um novo build. Um digest é imutável, então o alvo do rollback é exatamente o modelo que rodava antes.
- **Level 2:** O que mais precisa reverter junto com o modelo? Expected: os limiares dos gates e qualquer versão de prompt ou template que foi lançada com o modelo.
- **Level 3:** Como saber que o caminho funciona antes de precisar dele? Expected: ensaie em staging a cada release e cronometre ponta a ponta contra uma meta como os 60 segundos da lição.
- **Level 3:** O modelo novo precisa de uma nova imagem de engine. A flag ainda funciona? Expected: sim, quando as duas imagens rodam lado a lado e a flag escolhe entre elas. O deploy antigo permanece vivo até o novo se manter em 100 por cento.

## Wrong answers

- "Fazer rollback reimplantando a imagem anterior." Um redeploy leva horas, e o ponto da lição é separar o rollback do deploy.
- "Apagar o modelo antigo um dia após o lançamento." O modelo antigo precisa continuar disponível até o canary se manter em tráfego total passando por todos os gates.
- "Um rollback rápido torna os gates desnecessários." Os gates decidem quando fazer rollback. O caminho rápido apenas limita o dano depois que disparam.

## Taught in

A [lição de entrega progressiva](../../../phases/17-infrastructure-and-production/20-shadow-canary-progressive/) separa flags de política dos pins de modelo e transforma o rollback em uma mudança de configuração.
