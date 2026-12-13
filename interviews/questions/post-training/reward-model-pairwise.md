---
id: reward-model-pairwise
title: Por que modelos de recompensa aprendem por pares
card: post-training
kind: concept
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, ai-data-engineer]
rounds: [ml-depth, screen]
tags: [reward-model, bradley-terry, preference-data, rlhf]
minutes: 10
lessons: [phases/10-llms-from-scratch/07-rlhf, phases/09-reinforcement-learning/09-reward-modeling-rlhf]
manuals: []
practice: []
cheatsheet: [rlhf-dpo]
related: [post-training/kl-penalty-purpose, post-training/reward-up-humans-flat]
updated: 2026-11-03
---

Você precisa construir um modelo que pontue utilidade. Um gerente de produto sugere pedir aos avaliadores que pontuem cada resposta de um a dez e fazer regressão nas pontuações. Por que a maioria dos pipelines coleta comparações pareadas em vez disso e com qual loss você treina?

## Short answer

Pessoas são ruins em pontuações absolutas e boas em julgamentos relativos, então pipelines mostram duas respostas para um mesmo prompt e perguntam qual é melhor. O modelo de recompensa é o modelo SFT com sua cabeça de vocabulário substituída por uma cabeça escalar. Ele treina com a loss de Bradley-Terry, o log negativo da sigmoide da diferença de recompensa entre a resposta preferida e a rejeitada. A diferença de recompensa vira uma razão de chances logarítmica de preferência, o que transforma muitos julgamentos relativos em uma única escala consistente.

## Full answer

### A loss

```text
loss = -log( sigmoid( r(x, y_preferred) - r(x, y_rejected) ) )
```

A sigmoide da diferença é a probabilidade de que a resposta preferida vença. O treino empurra a recompensa preferida para cima e a rejeitada para baixo. O modelo lê o estado oculto na última posição, porque a atenção causal já viu todo o prompt e a resposta ali, e o projeta para um único número.

### Qual acurácia esperar

Um modelo de recompensa aleatório acerta metade dos pares. O pipeline de referência na lição de RLHF treinou seu modelo de recompensa em 33,000 comparações de 40 avaliadores, cerca de 5 minutos cada, e atingiu cerca de 72 por cento de acurácia em pares reservados. Isso parece baixo, mas os avaliadores concordaram entre si cerca de 73 por cento das vezes. Essa concordância estima o ruído nos rótulos. Não é um limite rígido, mas uma pontuação muito acima dela é motivo para procurar um vazamento.

### Ruído nos rótulos

Cerca de 30 por cento dos rótulos humanos são ruidosos ou ambíguos. Filtre pares pela concordância dos avaliadores ou adicione uma temperatura à sigmoide. Pares onde ambas as respostas são ruins ainda ensinam ao modelo qual delas é menos ruim.

### Tamanho

Um modelo de recompensa pequeno demais não consegue pontuar fielmente as saídas da política. A tabela da lição lista um modelo de recompensa de 6B para uma política de 175B em um pipeline, e um modelo de recompensa de 52B treinado em 22,000 comparações em outro. Modelos de recompensa maiores entregaram sinais mais estáveis para o estágio de RL.

### Onde o modelo de recompensa vive depois

A mesma cabeça escalar alimenta a amostragem best-of-N na decodificação e o lado da recompensa em pipelines de raciocínio. Ela é a porta de entrada para toda a pilha de alinhamento.

## Follow-ups

- **Level 2:** Por que ler o estado oculto do último token e não uma média sobre as posições? Expected: com uma máscara causal a última posição atendeu à sequência inteira, então ela guarda o resumo mais completo; mean pooling é uma alternativa que vale testar.
- **Level 2:** O modelo ranqueia 90 por cento dos pares de teste corretamente. Boa notícia? Expected: suspeito; com concordância entre avaliadores perto de 73 por cento, essa pontuação sugere um vazamento ou um atalho como comprimento, então verifique em que o modelo se apoia.
- **Level 3:** Como você transforma comparações em uma recompensa para vários critérios ao mesmo tempo? Expected: um modelo de recompensa por critério, como utilidade e segurança, combinados com pesos; um único modelo aprende um borrão dos critérios.
- **Level 4:** Por que o modelo de recompensa precisa de proteção contra a política depois? Expected: ele viu apenas respostas dentro da distribuição; uma política sob otimização sai dessa distribuição e encontra respostas que pontuam alto pelos motivos errados, razão pela qual o estágio de RL carrega uma penalidade KL.

## Wrong answers

- "Faça regressão em uma pontuação de um a dez; é mais informação por rótulo." Pontuações absolutas variam entre avaliadores e sessões; um julgamento pareado é barato e consistente, e o ajuste de Bradley-Terry recupera uma escala a partir dele.
- "72 por cento de acurácia significa que o modelo de recompensa está quebrado." Os avaliadores concordaram apenas cerca de 73 por cento das vezes; o modelo está próximo da concordância de seus rótulos.
- "Use um modelo de recompensa pequeno para economizar computação." Um modelo de recompensa que não consegue representar as saídas da política dá um sinal ruidoso, e a política explora seus pontos cegos.

## Taught in

A [lição de RLHF](../../../phases/10-llms-from-scratch/07-rlhf/) constrói o modelo de recompensa e sua loss pareada, e a [lição de modelagem de recompensa](../../../phases/09-reinforcement-learning/09-reward-modeling-rlhf/) o posiciona no pipeline completo.
