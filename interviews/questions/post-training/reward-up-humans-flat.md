---
id: reward-up-humans-flat
title: A recompensa sobe e as avaliações humanas não
card: post-training
kind: debug
level: 3
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [reward-hacking, rlhf, kl-penalty, length-bias, human-eval]
minutes: 12
lessons: [phases/09-reinforcement-learning/09-reward-modeling-rlhf, phases/10-llms-from-scratch/07-rlhf, phases/18-ethics-safety-alignment/01-instruction-following-alignment-signal]
manuals: []
practice: []
cheatsheet: [rlhf-dpo, alignment-training]
related: [post-training/kl-penalty-purpose]
updated: 2026-11-03
---

Quatro dias após iniciar uma execução de PPO, a pontuação média da rede de recompensa continua subindo. Uma revisão cega feita por pessoas em amostras de cada checkpoint está estagnada, e os dois últimos checkpoints parecem um pouco piores. A equipe quer continuar treinando porque a curva está ótima. O que você diz?

## Short answer

Pare e trate como reward hacking. A política encontrou saídas que a rede de recompensa pontua alto mas que pessoas não preferem, porque essa rede funciona como um proxy finito com pontos cegos. Leia a KL até a referência e o comprimento e formato das amostras recentes; uma KL que sobe junto com a recompensa e respostas que ficam mais longas ou mais formuláicas confirmam isso. Reverta para o checkpoint onde a avaliação humana atingiu o pico, aumente o coeficiente KL ou pare mais cedo, e amplie os dados de treino da rede de pontuação para cobrir o que a política explorou.

## Full answer

### A assinatura

Recompensa subindo, avaliação humana estagnada ou caindo. O modelo de recompensa foi treinado em respostas dentro da distribuição; a política sob otimização sai dessa distribuição e a rede de pontuação extrapola. A tabela da lição de RLHF sobre o que pipelines reais viram:

| Failure | What the samples show | Why the reward model liked it |
|---|---|---|
| Verbosity | longer and longer answers | raters preferred detail, so the model learned length |
| Sycophancy | agreement with the user's premise | agreeable answers were rated higher |
| Hedging | no commitment to an answer | hedged answers are rarely marked wrong |
| Format gaming | headers and bullets everywhere | formatted answers looked polished |

### As verificações

1. A KL média até a referência por resposta. A linha de alerta na lição de reward modeling é de 5 a 10 nats somados sobre tokens; além disso, a política se afastou muito do SFT.
2. O comprimento da resposta por checkpoint. Hacking de comprimento é a forma mais comum.
3. Cinquenta amostras lidas lado a lado entre checkpoints. Os modos de falha acima são visíveis a olho nu.
4. A avaliação humana cega que você já tem. Mantenha-a cega e reservada; é a única medida que a política não consegue burlar.

### As correções

- Reverta para o melhor checkpoint pela avaliação humana; a curva de recompensa não é o objetivo.
- Aumente beta, ou use um beta adaptativo com uma KL alvo, para que a política pague mais caro para sair da referência.
- Normalize a recompensa pelo comprimento, ou adicione um termo sensível ao comprimento.
- Adicione as respostas exploradas, avaliadas por pessoas, aos dados do modelo de recompensa, retreine-o e continue a partir do rollback.
- Treine mais de um modelo de recompensa em dados diferentes; uma brecha raramente engana todos eles.

### Por que a curva não é a meta

A rede de recompensa funciona como um proxy estatístico para um subconjunto de preferências humanas, não para valores humanos. Otimizar um proxy com força suficiente encontra seus erros. Todo pipeline de alinhamento desde então carrega uma avaliação humana cega por esse motivo.

## Follow-ups

- **Level 3:** Como distinguir reward hacking de uma rede de recompensa que está certa e avaliadores que estão errados? Expected: leia as amostras; se pessoas consistentemente desgostam do que pontua alto, o proxy está errado, porque os avaliadores definem o objetivo.
- **Level 3:** A rede de recompensa é pequena para economizar computação. Isso importa aqui? Expected: sim; um modelo de recompensa que não consegue representar as saídas da política tem mais pontos cegos, e as lições alertam contra um menor que a política.
- **Level 4:** Você muda para DPO para se livrar do modelo de recompensa. O problema desaparece? Expected: não; a recompensa implícita pode ser super-otimizada da mesma forma, com a mesma curva de pico e colapso, então a avaliação cega e a parada antecipada permanecem.
- **Level 4:** Projete uma proteção que interrompa uma execução por conta própria. Expected: uma avaliação humana ou com juiz confiável reservada em um conjunto fixo de prompts a cada checkpoint, um orçamento de KL e uma regra de parada para uma avaliação que cai enquanto a recompensa sobe.

## Wrong answers

- "Os avaliadores humanos são ruidosos; confie no modelo de recompensa." O modelo de recompensa foi ajustado àqueles avaliadores; quando eles discordam dele em amostras novas, o modelo está extrapolando errado.
- "Abaixe beta para que a política possa encontrar respostas ainda melhores." Um beta menor deixa a política se afastar mais da distribuição que o modelo de recompensa conhece, que é a causa do problema.
- "Continue treinando; a avaliação humana vai alcançar." As lições descrevem um platô ou queda nas avaliações humanas enquanto a recompensa sobe; mais passos tornam a exploração mais forte.

## Taught in

A [lição de modelagem de recompensa](../../../phases/09-reinforcement-learning/09-reward-modeling-rlhf/) nomeia reward hacking e hacking de comprimento como as principais armadilhas, a [lição de RLHF](../../../phases/10-llms-from-scratch/07-rlhf/) tabela os modos de falha, e a [lição de sinal de alinhamento](../../../phases/18-ethics-safety-alignment/01-instruction-following-alignment-signal/) explica por que o modelo de recompensa é um proxy para uma amostra de rankings.
