---
id: kl-penalty-purpose
title: O que a penalidade KL no RLHF protege
card: post-training
kind: concept
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [ml-depth]
tags: [rlhf, kl-penalty, reward-hacking, ppo, alignment-tax]
minutes: 10
lessons: [phases/09-reinforcement-learning/09-reward-modeling-rlhf, phases/10-llms-from-scratch/07-rlhf, phases/18-ethics-safety-alignment/01-instruction-following-alignment-signal]
manuals: []
practice: [ppo-clip-loss]
cheatsheet: [rlhf-dpo, alignment-training]
related: [post-training/reward-model-pairwise]
updated: 2026-11-03
---

No estágio de PPO do RLHF, o objetivo subtrai um termo KL entre a política e uma cópia congelada do modelo SFT. Uma pessoa recém-contratada pergunta por que o pipeline mantém uma segunda cópia do modelo na memória por causa desse único termo. Explique a falha que ele previne e como você ajusta seu coeficiente.

## Short answer

O modelo de recompensa foi treinado em respostas que se parecem com a saída do SFT. Sem o termo, o PPO move a política para regiões que o modelo de recompensa nunca viu e encontra strings que pontuam alto mas de que as pessoas não gostam. O termo cobra da política por se afastar da distribuição SFT, então ele é um regularizador, não uma restrição rígida. Ajuste beta pela KL medida: baixo demais e a recompensa sobe junto com a KL, alto demais e a política mal se move do SFT.

## Full answer

### O objetivo

```text
maximize  E[ R(x, y) ]  -  beta * KL( policy(. | x) || reference(. | x) )
```

A referência é o checkpoint SFT, congelado. O modelo de recompensa pontua respostas inteiras; a KL é somada sobre os tokens de cada resposta e subtraída da recompensa.

### Sem o termo KL

O modelo de recompensa é um ajuste finito às preferências humanas e tem pontos cegos. Frases repetidas que sinalizam utilidade, texto formal prolixo sem conteúdo, marcadores em toda parte: cada um pontuou alto em pipelines reais. Sem âncora a política colapsa para poucos modos de alta recompensa. O pipeline didático de três estágios na lição do InstructGPT mostra isso em até 50 passos de atualização quando beta é 0.

### Lendo a KL

Acompanhe a KL média por resposta em cada atualização. A lição sobre reward modeling aponta 5 a 10 nats, somados sobre tokens, como o ponto em que a política se afastou muito do SFT: ou beta está baixo demais, ou o reward hacking começou.

### Ajustando beta

Valores de referência: 0.01 a 0.05 na lição sobre reward modeling, 0.02 no pipeline que a lição de RLHF descreve. O truque comum é um beta adaptativo com uma KL alvo. Quando a KL observada passa do alvo, beta dobra; quando cai abaixo da metade do alvo, beta cai pela metade. A biblioteca que a lição mostra usa um alvo de 6.0 com o controlador adaptativo ligado.

### A segunda âncora

A KL protege estilo e distribuição. Ela não protege habilidade em benchmarks que a recompensa nunca pede. Essa queda é a taxa de alinhamento, e a correção mistura gradientes de pré-treino no objetivo de RL.

## Follow-ups

- **Level 2:** Por que o termo é um regularizador e não uma região de confiança? Expected: ele adiciona um custo que cresce com a distância; nada impede a política de pagá-lo, então uma recompensa grande ainda pode comprar um movimento grande.
- **Level 2:** Quais duas coisas precisam ser verdadeiras sobre o modelo de referência no código? Expected: seus pesos nunca recebem gradientes e ele nunca compartilha parâmetros com a política; um módulo compartilhado remove silenciosamente a âncora.
- **Level 3:** A recompensa sobe, a KL sobe e as avaliações humanas ficam paradas. Qual botão primeiro? Expected: aumente beta ou pare mais cedo; depois amplie os dados de treino do modelo de recompensa para que a região explorada seja coberta.
- **Level 3:** Após o RLHF o modelo pontua menos em benchmarks de compreensão de leitura. Isso é trabalho da KL? Expected: não; isso é a taxa de alinhamento, tratada por um termo de log-verossimilhança de pré-treino no objetivo, como faz a variante PPO-ptx.

## Wrong answers

- "Descarte o modelo de referência para economizar memória e faça o clip da razão do PPO mais apertado." O clip limita uma atualização; ele não limita o drift ao longo de muitas atualizações, que é o que a KL faz.
- "Defina beta alto por segurança." Um beta alto prende a política ao SFT, e a execução não compra nada pela sua computação.
- "KL é um filtro de segurança para texto prejudicial." Ela mede distância da distribuição SFT e não sabe nada sobre conteúdo; uma referência segura é o que a torna útil.

## Taught in

A [lição de modelagem de recompensa](../../../phases/09-reinforcement-learning/09-reward-modeling-rlhf/) explica a KL como o botão anti-reward-hacking, a [lição de RLHF](../../../phases/10-llms-from-scratch/07-rlhf/) constrói o objetivo penalizado, e a [lição de sinal de alinhamento](../../../phases/18-ethics-safety-alignment/01-instruction-following-alignment-signal/) cobre a taxa de alinhamento.
