---
id: grpo-groups-teach-nothing
title: Recompensa GRPO estagnada e os grupos que não ensinam nada
card: post-training
kind: debug
level: 2
roles: [inference-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [debugging, ml-depth]
tags: [grpo, dynamic-sampling, zero-variance, reward, miles]
minutes: 12
lessons: []
manuals: [miles-101#s-train-with-the-dapo-filter, miles-101#s-read-your-first-ten-steps, miles-101#s-train-math-on-gsm8k, miles-101#s-write-a-custom-reward, miles-101#s-read-the-run]
practice: [grpo-advantages]
cheatsheet: [miles-rl]
related: [post-training/rl-custom-reward-take-home, post-training/logprob-gap-at-step-zero]
updated: 2026-11-03
---

Uma execução de GRPO treina um modelo pequeno em matemática escolar com recompensa binária. A recompensa por passo oscila muito, e a tendência ao longo de muitos passos parece plana. A equipe quer aumentar a taxa de aprendizado. O que você lê primeiro e do que suspeita?

## Short answer

Leia as estatísticas de grupo antes de mexer na taxa de aprendizado. O GRPO pontua cada resposta contra a média do seu grupo, então um grupo onde toda resposta está certa ou toda resposta está errada tem vantagem zero para todo membro e não ensina nada. Nas execuções do manual, 10 dos 32 grupos no primeiro passo tiveram uma única recompensa para todas as 8 respostas, e cerca de metade dos grupos teve isso ao longo de 12 passos. Se a maioria dos grupos estiver assim, o sinal é fraco, e a correção é o mix de prompts ou o filtro de amostragem dinâmica, não um passo maior.

## Full answer

### Leia cinco números, não a recompensa

A recompensa de um passo variou em até 0.14 entre passos nos dez primeiros passos das execuções do manual, e em até 0.21 ao longo de uma execução longa, então leia uma média de cinco ou mais passos. Ao lado dela leia o comprimento da resposta, a parcela de respostas cortadas no limite de comprimento, a lacuna de log-probabilidade entre o treinador e o motor, e a KL entre eles. Uma recompensa plana com uma lacuna plana e um comprimento normal aponta para o sinal, não para os kernels.

### Conte os grupos que não carregam vantagem

A linha `perf` do rollout conta grupos com desvio padrão zero: `rollout/zero_std/count_1` para tudo certo e `rollout/zero_std/count_0` para tudo errado. No primeiro passo da linha de base do manual, 7 grupos estavam todos certos e 3 estavam todos errados, 10 de 32. Ao longo de 12 passos com uma seed, 191 de 384 grupos tiveram uma única recompensa para cada resposta, e 142 desses estavam todos certos: prompts fáceis que o modelo já resolvia.

### O filtro e seu custo

O filtro de amostragem dinâmica descarta esses grupos e pede ao motor mais prompts até o passo conter grupos suficientes com dispersão. Com batches de 48 prompts para 32 grupos mantidos, os passos do manual descartaram de 16 a 48 grupos cada, mediana 36, e a maioria dos grupos descartados estava toda certa. O rollout levou 1.5 vezes mais quando um batch extra bastou e 2.8 vezes mais quando um segundo batch foi necessário. A soma dos doze tempos de passo subiu de 60 minutos para 113.

### Leia a recompensa com o filtro ligado

`rollout/raw_reward` não inclui mais os grupos descartados, então compare `rollout/raw_reward_unfiltered` em vez disso. Mesmo esse número pendeu para cima na execução do manual, 0.686 contra 0.657, porque as respostas mais lentas e longas foram interrompidas antes de contarem, e uma resposta cortada normalmente pontua 0. Trate um ganho dentro da dispersão das suas seeds de linha de base como ruído.

### O que uma taxa de aprendizado maior faria

Um passo maior sobre um sinal fraco eleva a norma do gradiente e a variância da atualização sem adicionar informação. A regra do manual para uma norma de gradiente que cresce passo após passo é o oposto: reduza a taxa.

## Follow-ups

- **Level 2:** Por que um grupo com uma única recompensa dá vantagem zero? Expected: o GRPO subtrai a média do grupo e divide pelo desvio padrão do grupo; recompensas iguais dão numerador zero para toda resposta.
- **Level 2:** O que mais faz uma recompensa de matemática pontuar 0 além de uma resposta errada? Expected: uma resposta cortada no limite de comprimento antes da linha final; leia a parcela cortada ao lado da recompensa.
- **Level 3:** A execução com filtro mostra recompensa média maior que a linha de base. Como você decide se aprendeu mais? Expected: compare a recompensa não filtrada, considere o viés de respostas longas interrompidas e rode uma segunda seed contra a dispersão das seeds de linha de base.
- **Level 3:** Sua recompensa retorna frações, e um grupo com recompensas idênticas ainda mostra pequenas vantagens não nulas. Por quê? Expected: o arredondamento em float32 da média do grupo deixa um resto que a divisão por um desvio padrão quase zero explode; arredonde recompensas para valores que um float32 representa exatamente.

## Wrong answers

- "Aumente a taxa de aprendizado; a recompensa está plana porque os passos são pequenos." O sinal é fraco porque muitos grupos não carregam vantagem; um passo maior amplifica ruído e eleva a norma do gradiente.
- "Amostre mais respostas por prompt para conseguir dispersão." Nas execuções do manual, 4, 8 e 16 respostas por prompt deram ganhos de recompensa dentro da faixa de uma seed, e mais respostas deixaram cada rollout mais longo.
- "Leia a recompensa do último passo." Um passo varia em até um quinto da escala; leia a média sobre cinco ou mais passos.

## Taught in

A [seção 3.2 de Miles 101](../../../manuals/miles-101/sections/3-2-train-with-the-dapo-filter.md) mede os grupos descartados e o custo do filtro, a [seção 1.3](../../../manuals/miles-101/sections/1-3-read-your-first-ten-steps.md) conta os grupos que não ensinam nada, e a [seção 3.1](../../../manuals/miles-101/sections/3-1-train-math-on-gsm8k.md) compara tamanhos de grupo.
