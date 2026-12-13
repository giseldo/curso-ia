---
id: dpo-implicit-reward
title: Para onde foi o reward model no DPO
card: post-training
kind: concept
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [ml-depth]
tags: [dpo, implicit-reward, preference-tuning, beta]
minutes: 12
lessons: [phases/10-llms-from-scratch/08-dpo, phases/19-capstone-projects/40-dpo-from-scratch, phases/18-ethics-safety-alignment/03-direct-preference-optimization-family]
manuals: []
practice: [dpo-loss]
cheatsheet: [rlhf-dpo, alignment-training]
related: [post-training/kl-penalty-purpose]
updated: 2026-11-03
---

O DPO é frequentemente descrito como RLHF sem modelo de recompensa. Explique para onde foi a recompensa. Comece pelo objetivo do RLHF com seu termo KL e termine na loss que você implementaria.

## Short answer

O objetivo penalizado tem um ótimo em forma fechada: a política ótima é igual à política de referência vezes a exponencial da recompensa sobre beta, normalizada por prompt. Inverta isso e a recompensa é igual a beta vezes a razão logarítmica entre política e referência, mais um termo que depende apenas do prompt. Coloque essa recompensa na probabilidade de preferência de Bradley-Terry e o termo dependente apenas do prompt se cancela, porque ambas as respostas compartilham o prompt. O que sobra é uma loss nas próprias log-probabilidades da política: menos o log da sigmoide de beta vezes a diferença das duas razões logarítmicas.

## Full answer

### A derivação em quatro linhas

```text
optimum:  pi*(y|x) = pi_ref(y|x) * exp( r(x,y) / beta ) / Z(x)
invert:   r(x,y) = beta * log( pi*(y|x) / pi_ref(y|x) ) + beta * log Z(x)
BT:       P(y_w > y_l | x) = sigmoid( r(x,y_w) - r(x,y_l) )
loss:     -log sigmoid( beta * [ log pi(y_w|x)/pi_ref(y_w|x) - log pi(y_l|x)/pi_ref(y_l|x) ] )
```

O termo log Z depende apenas do prompt, então é o mesmo para a resposta escolhida e a rejeitada e sai da diferença.

### O que você calcula por par

Quatro log-probabilidades de sequência: a política e a referência na resposta escolhida, e ambas na resposta rejeitada. Cada uma é a soma das log-probabilidades do próximo token apenas sobre os tokens da resposta, com as posições do prompt mascaradas. A referência roda sem gradiente.

### A recompensa implícita

`beta * (log pi(y|x) - log pi_ref(y|x))` é a recompensa que o DPO atribui a uma resposta. Registre a margem entre as recompensas implícitas escolhida e rejeitada; ela deve crescer durante o treino. O gradiente na log-probabilidade escolhida é `-beta * (1 - sigmoid(z))`, negativo para todo z, então o treino empurra a resposta escolhida para cima e a rejeitada para baixo.

### Para onde foi a KL

Nenhum termo KL aparece na loss. A restrição é estrutural: um movimento grande em relação à referência torna a razão logarítmica grande, a sigmoide satura e o gradiente desaparece. Beta define o quão longe a política pode ir. A lição de DPO dá de 0.1 a 0.5 como faixa e de 0.1 a 0.3 como o ponto ideal usual. Um beta pequeno permite movimentos grandes e arrisca respostas degeneradas; um valor perto de 1.0 prende a política à referência.

### O que isso economiza

Dois modelos na memória em vez de três ou quatro, e um loop supervisionado em vez de PPO. Para um modelo de 70B cada cópia ocupa 140GB em FP16, então o modelo de recompensa que você nunca carrega é uma economia grande.

## Follow-ups

- **Level 2:** Por que a política deve começar como uma cópia da referência? Expected: a derivação trata o ótimo como a referência mais um deslocamento aprendido, e uma cópia faz toda recompensa implícita começar em zero.
- **Level 2:** O que significa uma razão logarítmica positiva? Expected: a política agora dá a essa resposta uma probabilidade maior do que a referência dá.
- **Level 3:** Por que a derivação exige o mesmo prompt para as duas respostas? Expected: o termo de partição depende apenas do prompt; com prompts diferentes ele não se cancelaria, e as recompensas implícitas não seriam comparáveis.
- **Level 4:** Quais premissas da derivação falham na prática? Expected: que o ótimo é alcançável, que os pares estão dentro da distribuição da referência e que a referência é a âncora verdadeira; cada método posterior da família repara uma delas.

## Wrong answers

- "O DPO não tem modelo de referência, esse é o ponto." Ele remove o modelo de recompensa e o PPO; a referência congelada permanece na loss, e os métodos que a removem são uma variante posterior.
- "O DPO maximiza a probabilidade da resposta escolhida." Ele maximiza a margem de duas razões logarítmicas; a probabilidade absoluta escolhida pode cair desde que a rejeitada caia mais rápido.
- "Beta é uma taxa de aprendizado." Beta escala a recompensa implícita e define o quão longe a política pode ir da referência; o tamanho de passo do otimizador é uma configuração separada.

## Taught in

A [lição de DPO](../../../phases/10-llms-from-scratch/08-dpo/) deriva a loss e varia beta, o [capstone de DPO](../../../phases/19-capstone-projects/40-dpo-from-scratch/) verifica o sinal do gradiente e a invariância à referência, e a [lição da família DPO](../../../phases/18-ethics-safety-alignment/03-direct-preference-optimization-family/) nomeia as premissas.
