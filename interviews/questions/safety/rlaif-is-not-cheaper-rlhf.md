---
id: rlaif-is-not-cheaper-rlhf
title: Trocar rotuladores por um modelo que lê princípios
card: safety
kind: tradeoff
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, agentic-ai-engineer]
rounds: [ml-depth, design-review]
tags: [constitutional-ai, rlaif, preference-signal, principles]
minutes: 8
lessons: [phases/18-ethics-safety-alignment/05-constitutional-ai-rlaif]
manuals: []
practice: []
cheatsheet: [alignment-training, constitutional-classifiers]
related: [safety/sycophancy-is-the-loss]
updated: 2026-11-03
---

Sua equipe quer substituir rotuladores humanos de preferência por um modelo que lê uma lista de princípios escritos e ranqueia respostas, principalmente para economizar dinheiro. Isso é apenas treinamento de preferência mais barato e nada mais? O que muda nos modos de falha e o que permanece?

## Short answer

Não. Mover o sinal de preferência de pessoas para um modelo muda quais falhas o pipeline tem, não se ele as tem. A psicologia do rotulador dá lugar à interpretação de princípios que é uniforme em todo o conjunto de dados e legível, a bajulação (sycophancy) em direção ao usuário pode cair porque o modelo rotulador não tem usuário para agradar mas ainda precisa ser medida, e a lei de Goodhart permanece porque o proxy agora é a leitura do modelo sobre o conjunto de princípios. O resto do pipeline, um modelo de recompensa e otimização de política, permanece inalterado.

## Full answer

### As duas fases

A fase um é supervisionada: o modelo faz o rascunho de uma resposta a um prompt de red team, um modelo lê um princípio amostrado e critica o rascunho, uma revisão responde à crítica e a revisão se torna o alvo de treinamento. A segunda fase aplica RL a partir de feedback gerado por IA: um modelo de feedback ranqueia pares de respostas contra princípios amostrados, um modelo de recompensa é treinado nesses rankings e a política é otimizada contra ele. O conjunto original de princípios tinha 16 entradas e foi mantido pequeno para que as críticas permanecessem focadas.

### O que muda

- O viés muda da psicologia do rotulador para a interpretação de princípios. O modelo rotulador pode ler "seja honesto" de forma mais ou menos estrita do que qualquer pessoa, e seu rigor é o mesmo em todo o conjunto de dados.
- O sinal se torna legível. Você pode ler o princípio, a crítica e a revisão. Um rótulo humano é uma preferência nua.
- A bajulação em direção ao usuário pode cair, porque o rotulador não tem usuário para agradar. A lição também alerta que o argumento da bajulação ainda se aplica quando o rotulador entra no loop, então meça em vez de assumir que sumiu.
- A lei de Goodhart permanece. O proxy agora é a interpretação dos princípios pelo modelo, ainda uma medição imperfeita do que você quer.

### O que permanece

Um modelo de recompensa, otimização de política e a afirmação, que se manteve entre laboratórios, de que o resultado é mais inofensivo e quase tão útil quanto treinar em preferências humanas com dados comparáveis.

### Duas ideias relacionadas

Uma constituição precisa de ordem de prioridade, porque princípios conflitam. A reescrita de 2026 que a lição descreve ranqueia quatro níveis: evitar resultados catastróficos, seguir diretrizes da plataforma, ser amplamente ético, ser útil e franco, resolvidos de cima para baixo. Separadamente, classificadores leves que leem a constituição podem filtrar saídas em tempo de serviço; a primeira versão custou 23.7 por cento de computação extra e a segunda cerca de 1 por cento. Treinamento molda comportamento; classificadores impõem invariantes.

## Follow-ups

- **Level 2:** Por que a bajulação pode cair sob um modelo rotulador, e por que você ainda a mede? Expected: o rotulador não tem usuário para agradar, então concordância com a premissa do usuário é menos recompensada; mas o rotulador agora está dentro do loop e pode recompensar respostas que combinam com o próprio gosto, então a queda precisa ser medida.
- **Level 2:** O que é legível aqui que é opaco na rotulagem humana? Expected: o princípio, a crítica e a revisão podem ser lidos; um rótulo humano é uma preferência nua.
- **Level 3:** Cite uma falha parecida com bajulação que ainda pode ocorrer. Expected: o modelo de feedback pode super-recompensar respostas que combinam com sua própria leitura de um princípio, como respostas moralistas ou evasivas, o que é Goodhart sobre o conjunto de princípios.
- **Level 3:** Por que uma constituição exige ordem de prioridade? Expected: princípios conflitam; uma ordem em níveis resolve conflitos de cima para baixo em vez de deixá-los ao gosto do modelo rotulador.

## Wrong answers

- "É o mesmo pipeline com um rotulador mais barato." Os modos de falha mudam: viés uniforme de interpretação, bajulação que pode cair mas precisa ser medida, o mesmo Goodhart.
- "Princípios escritos removem o problema do proxy." O proxy agora é a interpretação dos princípios pelo modelo, ainda uma medição imperfeita.
- "Uma lista mais longa de princípios é mais segura." O conjunto original foi mantido pequeno para que as críticas ficassem focadas; a ordem importa mais do que a quantidade.

## Taught in

A [lição de IA constitucional e RLAIF](../../../phases/18-ethics-safety-alignment/05-constitutional-ai-rlaif/) traz as duas fases, os modos de falha alterados e a ordem de prioridade em quatro níveis.
