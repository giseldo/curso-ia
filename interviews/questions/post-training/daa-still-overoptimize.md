---
id: daa-still-overoptimize
title: Remover o reward model acaba com o reward hacking?
card: post-training
kind: concept
level: 4
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [ml-depth, design-review]
tags: [dpo, over-optimization, goodhart, implicit-reward, alignment]
minutes: 12
lessons: [phases/18-ethics-safety-alignment/03-direct-preference-optimization-family, phases/09-reinforcement-learning/09-reward-modeling-rlhf, phases/10-llms-from-scratch/08-dpo]
manuals: []
practice: []
cheatsheet: [alignment-training, rlhf-dpo]
related: [post-training/dpo-chosen-logprob-falls, post-training/reward-up-humans-flat]
updated: 2026-11-03
---

Um engenheiro staff argumenta que mover toda execução de alinhamento do PPO para métodos diretos de preferência acaba com o problema de reward hacking, porque deixa de existir reward model para explorar. Construa o contra-argumento com o mecanismo e diga o que sobrevive no seu pipeline de qualquer forma.

## Short answer

Métodos diretos removem o modelo de recompensa explícito, não o proxy. A quantidade que eles otimizam é a razão logarítmica entre política e referência, uma recompensa implícita que os dados de preferência fixam apenas onde os dados têm cobertura. Sob otimização, a política consulta essa razão fora da distribuição, e as curvas publicadas de recompensa ouro contra KL mostram o mesmo pico seguido de colapso dos pipelines com modelo de recompensa, com a regularização KL falhando em estabilizá-lo. O que sobrevive: uma avaliação cega reservada, parada antecipada, dados de preferência mais amplos e ensembles de sinais.

## Full answer

### O mecanismo

O DPO reescreve a recompensa como beta vezes a razão logarítmica entre política e referência. Essa função é ajustada a partir de pares, e é restringida apenas nos pares. Em qualquer outro lugar seu valor é o que quer que a parametrização implique. Conforme a política se move para aumentar a margem, ela amostra de regiões que nenhum par cobriu, onde a recompensa implícita é arbitrária. O estudo de leis de escala para super-otimização em alinhamento direto treinou políticas ao longo de orçamentos de KL e encontrou o mesmo formato da super-otimização de modelo de recompensa: a recompensa ouro sobe, atinge um pico e cai conforme a KL cresce.

### Onde Goodhart morde agora

Na pilha do PPO o proxy é um modelo de recompensa treinado. Na pilha direta o proxy é a razão contra a referência. As falhas parecem diferentes: a resposta escolhida degradada, onde a resposta escolhida perde probabilidade enquanto a margem cresce; exploração de comprimento, onde um vencedor mais longo infla a diferença; recompensas arbitrárias em pares que são raros sob a referência. São uma mesma doença em um órgão diferente.

### Por que a KL não salva

No PPO o termo KL é explícito e ajustável, e um controlador adaptativo o mantém perto de um alvo. No DPO a âncora é estrutural: a sigmoide satura conforme a razão cresce. O resultado do estudo é que essa regularização estrutural não impede o colapso. Beta muda a velocidade, não o formato.

### O que sobrevive em qualquer pipeline

- Uma avaliação cega, reservada, humana ou com juiz confiável, em um conjunto fixo de prompts, lida em todo checkpoint. É o único sinal que a política não consegue burlar.
- Parada antecipada nessa avaliação, não na margem de treino.
- Dados: cobertura das regiões para onde a política deriva, coletada das amostras da política atual.
- Ensembles: vários sinais de recompensa ou várias losses em uma bateria, porque uma brecha raramente engana todos eles.
- Logs da log-probabilidade absoluta da resposta escolhida e da KL até a referência, para que o drift fique visível antes da queda na avaliação.

### A versão honesta da afirmação

Métodos diretos de fato removem um modelo para treinar e hospedar, a instabilidade do PPO e a classe de brechas que vive nos pesos do modelo de recompensa. Eles são o padrão para a maioria das execuções de pós-treino de fronteira por esses motivos. Eles não removem a necessidade de proteger contra super-otimização, então a proteção se move para o design do pipeline.

## Follow-ups

- **Level 3:** O que o DPO remove da pilha do PPO, concretamente? Expected: um modelo de recompensa para treinar e hospedar, o loop do PPO com seu clip e cabeça de valor, e um coeficiente KL explícito; ele mantém a referência congelada.
- **Level 4:** Qual variante limita a lacuna, e o que isso compra contra essa falha? Expected: a loss de mapeamento de identidade, cujo alvo de margem é um sobre dois beta; ela impede que uma preferência fraca produza uma recompensa implícita ilimitada, o que remove um caminho para o colapso, mas não a consulta fora da distribuição.
- **Level 4:** Como você detecta super-otimização sem uma recompensa ouro? Expected: uma avaliação reservada com geração, a log-probabilidade absoluta escolhida, a KL até a referência e uma comparação entre checkpoints; uma margem que cresce enquanto a avaliação cai é a assinatura.
- **Level 4:** Iterar, com pares novos da política atual a cada rodada, ajuda? Expected: sim, isso move a cobertura de dados para onde a política vive, que é o que falta ao proxy de razão contra a referência; também reintroduz um loop online que precisa de sua própria regra de parada.

## Wrong answers

- "Sem modelo de recompensa significa nada para hackear." A recompensa implícita é uma função que os dados fixam apenas nos pares; a política pode empurrá-la em qualquer outro lugar.
- "A KL estrutural no DPO é regularização suficiente." As curvas publicadas mostram o mesmo pico e colapso em todos os orçamentos de KL; beta muda a velocidade, não o formato.
- "Use um beta menor para a política aprender mais rápido e você poder parar antes." Um beta menor deixa a política se afastar mais da referência por unidade de margem, que é a direção da falha.

## Taught in

A [lição da família DPO](../../../phases/18-ethics-safety-alignment/03-direct-preference-optimization-family/) enuncia o resultado universal de super-otimização e as correções que transferem, e a [lição de modelagem de recompensa](../../../phases/09-reinforcement-learning/09-reward-modeling-rlhf/) lista as proteções contra super-otimização que todo pipeline mantém.
