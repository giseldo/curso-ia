---
id: constitutional-ai-not-cheaper
title: Substituir o rotulador humano por um modelo com princípios
card: post-training
kind: concept
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [ml-depth, ml-breadth]
tags: [constitutional-ai, rlaif, preference-signal, red-teaming]
minutes: 10
lessons: [phases/18-ethics-safety-alignment/05-constitutional-ai-rlaif, phases/09-reinforcement-learning/09-reward-modeling-rlhf]
manuals: []
practice: []
cheatsheet: [alignment-training]
related: [post-training/reward-model-pairwise]
updated: 2026-11-03
---

Seu orçamento para avaliadores humanos acabou. Um colega propõe substituir os rotuladores humanos por um modelo que lê uma lista curta de princípios e ranqueia os pares, e rodar o mesmo pipeline de RLHF nesses rótulos. Isso é apenas um RLHF mais barato? O que muda?

## Short answer

É a receita constitucional, e ela muda os modos de falha em vez de removê-los. A fase um faz o modelo criticar e revisar suas próprias respostas contra princípios amostrados e treina nas revisões; a fase dois treina um modelo de recompensa em pares ranqueados por um modelo de feedback e executa o estágio usual de RL. A psicologia do avaliador deixa de ser o viés, e a leitura do conjunto de princípios passa a ser o viés, aplicado uniformemente em todo o dataset. A bajulação ao avaliador cai, e o problema do proxy permanece.

## Full answer

### As duas fases

1. Autocrítica e revisão. Parta de um modelo SFT útil mas ainda não inofensivo. Para um prompt de red-team, o modelo escreve uma resposta, uma segunda passada lê um princípio amostrado e critica a resposta, e uma terceira passada a revisa. A revisão é o alvo de SFT. O trabalho original usou 16 princípios e manteve o conjunto pequeno para que as críticas permanecessem focadas.
2. RL a partir de feedback de IA. Gere pares, deixe um modelo de feedback ranqueá-los contra princípios amostrados, treine um modelo de recompensa nesses rankings e rode PPO contra ele. Tudo após o rótulo é o pipeline padrão.

### Por que não é apenas mais barato

- O viés muda de lugar. Um avaliador humano é inconsistente e se agrada com concordância; um modelo de feedback aplica uma leitura de um princípio a todo par, rígida ou frouxa, porém uniforme.
- O sinal é legível. Você pode ler o princípio, a crítica e a revisão de qualquer exemplo; rótulos humanos são opacos.
- Goodhart permanece. O proxy agora é a leitura de um modelo sobre o conjunto de princípios, ainda uma medida imperfeita, então a super-otimização contra ele continua possível.
- O rotulador é da mesma classe de modelo que você treina, então um viés nele pode ser amplificado em vez de diluído na média.

### O que o trabalho original afirmou

O modelo treinado foi mais inofensivo e quase tão útil quanto um modelo RLHF com dados comparáveis. Esse resultado se manteve entre laboratórios.

### Uma barreira ao lado do treino

Uma defesa paralela treina classificadores leves que leem os mesmos princípios e filtram as saídas. A primeira versão custou 23.7 por cento de computação extra; a versão posterior cerca de 1 por cento. O treino molda o comportamento e classificadores impõem invariantes; nenhum dos dois basta sozinho.

## Follow-ups

- **Level 2:** Por que a receita amostra um princípio por crítica em vez de dar ao modelo a lista inteira? Expected: uma crítica focada é mais específica e mais útil como alvo de treino; a lista como um todo é coberta ao longo de muitas amostras.
- **Level 2:** Quais partes do pipeline mudam e quais ficam? Expected: a fonte de rótulos e os alvos de SFT mudam; o modelo de recompensa, o estágio de RL e a penalidade KL permanecem.
- **Level 3:** Nomeie uma falha parecida com bajulação que ainda ocorre com um rotulador de IA e uma verificação para ela. Expected: o modelo de feedback pode preferir respostas que citam os princípios sem segui-los; avalie um conjunto reservado com pessoas e compare os dois rankings.
- **Level 4:** Como você defende uma ordem de prioridade entre princípios? Expected: conflitos entre princípios precisam de uma regra de resolução; uma ordem em camadas os resolve de cima para baixo, de dano catastrófico a regras de plataforma, ética geral e utilidade.

## Wrong answers

- "Os rótulos são gratuitos agora, então colete dez vezes mais pares." Mais pares com o mesmo viés uniforme tornam o viés mais forte, não mais fraco; o ganho de volume não conserta o proxy.
- "Um rotulador de IA remove o viés humano do alinhamento." Ele substitui o viés do avaliador pelo viés de interpretação de princípios; os princípios e a leitura do rotulador sobre eles são agora o proxy.
- "Isso é apenas um truque de segurança; não toca na utilidade." O trabalho original reporta quase a mesma utilidade que RLHF com dados comparáveis, e o mesmo loop de crítica pode mirar qualquer princípio que você escrever.

## Taught in

A [lição de Constitutional AI](../../../phases/18-ethics-safety-alignment/05-constitutional-ai-rlaif/) percorre ambas as fases e a mudança nos modos de falha, e a [lição de modelagem de recompensa](../../../phases/09-reinforcement-learning/09-reward-modeling-rlhf/) posiciona RLAIF entre as fontes de sinal de preferência.
