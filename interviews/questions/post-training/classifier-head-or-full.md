---
id: classifier-head-or-full
title: Treinar só a cabeça ou fazer fine-tuning completo
card: post-training
kind: tradeoff
level: 1
roles: [applied-ai-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [screen, ml-breadth]
tags: [fine-tuning, classifier, frozen-body, precision-recall]
minutes: 8
lessons: [phases/19-capstone-projects/38-classifier-finetuning]
manuals: []
practice: []
cheatsheet: [llm-pipeline-capstone]
related: [post-training/lora-parameter-count]
updated: 2026-11-03
---

Você tem um pequeno transformer pré-treinado e 800 mensagens de texto rotuladas, metade delas spam. Você precisa de um classificador binário até amanhã. Você treina apenas uma nova cabeça de classificação ou atualiza todos os pesos? Defenda a escolha.

## Short answer

Troque a cabeça de modelo de linguagem por uma camada linear de duas classes e comece com o corpo congelado. O treino apenas da cabeça é rápido, quase não custa memória e raramente sofre overfitting com tão poucos dados. Descongele o corpo apenas quando a execução congelada deixar acurácia na mesa e o domínio estiver distante do texto de pré-treino.

## Full answer

### Dois regimes, um loop

O corpo mapeia tokens para estados ocultos e permanece como está. A cabeça mapeia um estado oculto agrupado para dois logits e é nova. O treino apenas da cabeça define `requires_grad=False` no corpo, então o otimizador vê apenas a cabeça. O fine-tuning completo deixa o gradiente fluir por toda a pilha, e o corpo se move em direção ao objetivo de classificação.

### O que cada um entrega

No conjunto de teste da lição de capstone, o treino apenas da cabeça atingiu precisão perto de 0.9 e recall perto de 0.85 após vinte épocas. O fine-tuning completo levou cerca de três vezes mais e pousou dentro de alguns pontos para cima ou para baixo, dependendo da seed. Com 800 exemplos o corpo tem pouco a aprender com os rótulos e muito a esquecer.

### Pooling

Um classificador precisa de um vetor por sequência. Mean pooling ponderado pela máscara de atenção é a escolha mais simples e gera um sinal estável entre comprimentos. Um token CLS exige pré-treino desse token. Last-token pooling é o que classificadores estilo decoder usam.

### Leia os números, não uma única acurácia

Reporte precisão, recall, F1 e a matriz de confusão em uma divisão reservada com balanceamento conhecido. A lição divide 80/20 em 640 mensagens de treino e 160 de teste, estratificadas para que o conjunto de teste mantenha seu balanceamento.

### Quando a atualização completa começa a compensar

Com 80,000 exemplos e um corpo maior, o corpo tem sinal suficiente para se mover sem overfitting, e uma mudança de domínio pode justificar o custo. Um caminho intermediário descongela apenas o último bloco.

## Follow-ups

- **Level 1:** O que `requires_grad=False` no corpo faz com o otimizador? Expected: o otimizador recebe apenas os parâmetros da cabeça, então os pesos do corpo nunca mudam.
- **Level 2:** Por que mean pooling e não o último estado oculto? Expected: mean pooling com a máscara é estável entre comprimentos e não precisa de token especial; last-token pooling serve modelos decoder que viram esse padrão.
- **Level 2:** Por que manter a divisão de teste estratificada? Expected: um balanceamento conhecido de classes permite ler precisão e recall como números honestos.
- **Level 3:** A atualização completa pontua menos que a execução congelada nesses dados. O que aconteceu? Expected: o corpo sofreu overfitting no conjunto pequeno e perdeu estrutura pré-treinada; reduza o learning rate aplicado ao corpo, descongele menos blocos ou fique com a cabeça.

## Wrong answers

- "Treine um classificador novo do zero, o modelo é pequeno mesmo." O corpo pré-treinado já codifica identidade de palavras, posição e coocorrência; um modelo novo com 800 exemplos joga isso fora.
- "Atualizar todos os pesos é sempre mais acurado, então faça isso." Com 800 exemplos ele pousa a poucos pontos da execução congelada e custa cerca de três vezes o tempo de treino, com risco real de overfitting.
- "Reporte acurácia, as classes são balanceadas." Precisão e recall dizem qual erro você comete, e a matriz de confusão mostra as contagens por trás da pontuação.

## Taught in

O [capstone de fine-tuning de classificador](../../../phases/19-capstone-projects/38-classifier-finetuning/) constrói ambos os regimes em um único loop de treino e lê precisão, recall e F1 para cada um.
