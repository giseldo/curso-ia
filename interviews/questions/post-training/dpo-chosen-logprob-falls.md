---
id: dpo-chosen-logprob-falls
title: Margem sobe, respostas escolhidas caem em um treino DPO
card: post-training
kind: debug
level: 3
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [dpo, degraded-chosen, over-optimization, length-bias]
minutes: 12
lessons: [phases/18-ethics-safety-alignment/03-direct-preference-optimization-family, phases/19-capstone-projects/40-dpo-from-scratch, phases/10-llms-from-scratch/08-dpo]
manuals: []
practice: [dpo-loss]
cheatsheet: [alignment-training, rlhf-dpo]
related: [post-training/dpo-implicit-reward]
updated: 2026-11-03
---

Durante uma execução de DPO a loss cai e a margem de recompensa que o treinador registra cresce a cada época. Ainda assim, as amostras do modelo ficam mais curtas e menos fluentes, e a política agora atribui às respostas escolhidas do treino uma probabilidade menor do que tinham sob a referência. Explique o mecanismo e o que você muda.

## Short answer

A loss do DPO se importa apenas com a diferença de duas razões logarítmicas. Ela pode reduzir a probabilidade da resposta escolhida desde que a resposta rejeitada caia mais rápido, e a margem ainda cresce. Esse é o modo de falha em que a resposta escolhida degrada: a política move massa de probabilidade para longe de ambas as respostas de treino, frequentemente para saídas curtas e degeneradas. Registre a log-probabilidade absoluta escolhida, adicione uma penalidade para movimentos para baixo do termo escolhido como faz a variante preservadora de comportamento ou mude para uma loss com margem limitada, e mantenha uma avaliação de geração ao lado da margem.

## Full answer

### Por que a margem pode mentir

O gradiente do DPO eleva a razão logarítmica escolhida e rebaixa a rejeitada, mas apenas a diferença delas entra na loss. Se as respostas rejeitadas forem fáceis de suprimir, a forma mais barata de aumentar a margem é suprimi-las com força enquanto as escolhidas também caem. A diferença de recompensa implícita também é ilimitada: uma preferência fraca pode produzir uma diferença arbitrariamente grande. Nada na loss pede à política que continue gerando as respostas escolhidas.

### O que você registra

- A log-probabilidade absoluta escolhida sob a política, por época, ao lado da margem. A função de margem do capstone reporta a diferença; adicione o termo escolhido isoladamente.
- Comprimentos das amostras e uma pequena avaliação de geração. Uma margem que cresce enquanto as amostras degradam é a assinatura.
- A KL até a referência. O afastamento de ambas as respostas aparece como uma distância crescente.

### As correções

1. Uma penalidade para movimentos para baixo da log-probabilidade escolhida. A variante preservadora de comportamento da família adiciona essa única correção e reporta um ganho sobre o DPO simples em tarefas de raciocínio.
2. Uma margem limitada. A variante de mapeamento de identidade substitui o log da sigmoide por um erro quadrático em um alvo de um sobre dois beta, para que a diferença e a força da preferência permaneçam proporcionais.
3. Um beta conservador e parada antecipada, escolhidos contra uma avaliação de geração, não contra a margem de treino.
4. Pares melhores. Pares onde ambas as respostas são raras sob a referência produzem recompensas implícitas arbitrárias; filtre-os.

### Por que isso ainda é super-otimização

Métodos de alinhamento direto removem o modelo de recompensa explícito, não o proxy. A quantidade que otimizam é uma razão contra a referência, e essa razão pode ser empurrada para lugares que os dados de preferência nunca cobriram. A mesma curva de pico e colapso que redes de recompensa apresentam aparece aqui entre orçamentos de KL.

## Follow-ups

- **Level 3:** Por que o comprimento importa nessa falha? Expected: uma resposta rejeitada longa tem uma log-probabilidade total mais negativa por construção, então suprimi-la é barato e a diferença cresce pelo motivo errado; a normalização por comprimento remove esse incentivo.
- **Level 3:** Como uma loss sem referência e normalizada por comprimento muda o cenário? Expected: ela pontua a log-probabilidade média por token com uma margem, o que remove o viés de comprimento e a referência, mas também remove a âncora, então o drift precisa de sua própria proteção.
- **Level 4:** Qual variante você escolhe quando as forças de preferência variam amplamente entre pares? Expected: a limitada; ela mantém a diferença proporcional à preferência, então pares fortes não saturam a loss e pares fracos não explodem.
- **Level 4:** Um beta menor ajuda aqui? Expected: não; um beta menor deixa a política se afastar mais da referência pela mesma margem, o que piora a degradação.

## Wrong answers

- "A margem cresce, então o treino funciona; as amostras são um problema de decodificação." A margem pode crescer enquanto ambas as respostas perdem probabilidade; a avaliação de geração é o objetivo, não a margem.
- "Aumente o beta até as amostras se recuperarem." Um beta maior desacelera o drift mas não muda a direção do gradiente no termo escolhido; a penalidade nesse termo muda.
- "Treine mais épocas; a probabilidade escolhida vai voltar." A loss não tem nenhum termo que recompense uma probabilidade escolhida maior por si só, então mais épocas empurram ainda mais na mesma direção.

## Taught in

A [lição da família DPO](../../../phases/18-ethics-safety-alignment/03-direct-preference-optimization-family/) nomeia essa falha da resposta escolhida e as variantes que a corrigem, e o [capstone de DPO](../../../phases/19-capstone-projects/40-dpo-from-scratch/) deriva o gradiente que empurra a escolhida para cima e a rejeitada para baixo.
