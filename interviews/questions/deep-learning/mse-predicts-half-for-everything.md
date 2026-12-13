---
id: mse-predicts-half-for-everything
title: Um classificador que prevê 0.5 e tem loss baixa
card: deep-learning
kind: concept
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, ai-data-engineer]
rounds: [ml-depth, screen]
tags: [loss-functions, cross-entropy, mse, classification]
minutes: 8
lessons: [phases/03-deep-learning-core/05-loss-functions]
manuals: []
practice: [softmax-cross-entropy]
cheatsheet: [deep-learning-training]
related: [deep-learning/softmax-cross-entropy-gradient, deep-learning/loss-stuck-at-log-classes]
updated: 2026-11-03
---

Um classificador binário treinado com erro quadrático médio em um conjunto de dados balanceado estabiliza em uma saída perto de 0.5 para toda entrada. A loss está baixa e estável, e o otimizador não relata problema. Explique por que o otimizador está satisfeito e para qual loss você muda.

## Short answer

Com duas classes divididas igualmente, uma saída constante de 0.5 dá um erro quadrático de 0.25 em toda linha, que a lição chama de o menor MSE que um modelo pode alcançar sem aprender nada, e as regiões planas da sigmoide dão ao MSE quase nenhum gradiente perto de uma resposta errada confiante. A cross-entropy cobra menos o log da probabilidade prevista da classe verdadeira: 0.693 para 0.5, 0.01 para 0.99 e 4.6 para 0.01, empurrando cada previsão em direção ao seu rótulo. Mude para cross-entropy binária.

## Full answer

### Por que o MSE fica satisfeito

O MSE faz a média da diferença ao quadrado entre a previsão e o rótulo. Seu gradiente em relação a uma previsão é linear na diferença. A previsão passa por uma sigmoide, cuja derivada é p(1 - p) e fica perto de zero quando p está perto de 0 ou 1. Uma resposta errada confiante, p perto de 0 para uma linha positiva, fica exatamente onde a sigmoide é plana, portanto a atualização é minúscula. Um modelo pode baixar um pouco a loss movendo tudo para o meio e então parar, porque o gradiente pouco tem a dizer.

### Por que a cross-entropy não fica

A cross-entropy binária é menos y log p menos (1 - y) log (1 - p). Sua derivada em relação a p é menos y sobre p mais (1 - y) sobre (1 - p). Para uma linha positiva com p perto de 0 isso dá cerca de menos 1 sobre p, que cresce sem limite conforme p cai. O log desfaz a sigmoide: a derivada da loss em relação ao logit é a previsão menos o alvo, linear no erro e nunca plana. A escala da lição: uma resposta certa em 0.99 custa 0.01, uma resposta errada em 0.01 custa 4.6, uma razão de cerca de 460.

### A versão multiclasse

A cross-entropy categórica em um alvo one-hot se reduz a menos o log da probabilidade da classe verdadeira. Um palpite aleatório entre 10 classes coloca probabilidade 0.1 ali e custa 2.3; uma probabilidade de 0.9 custa 0.105. Uma loss travada perto de 2.3 em um problema de 10 classes é a gêmea multiclasse do sintoma de 0.5.

### Quando a troca não ajuda

A troca ajuda apenas quando as entradas carregam sinal sobre o rótulo. Em dados balanceados sem features preditivas, ambas as losses são mínimas em um 0.5 constante, então a cross-entropy também se acomoda ali. Verifique se um modelo simples supera a constante antes de culpar a loss.

### Onde o MSE pertence

Regressão em alvos de valor real, onde um gradiente linear no erro é o que você quer. Para alvos com outliers pesados, MAE ou uma loss de Huber são as alternativas da lição.

## Follow-ups

- **Level 2:** Escreva a derivada da perda logística em relação a p. Expected: menos y sobre p mais (1 - y) sobre (1 - p), que cresce sem limite quando p está perto de 0 para uma linha positiva.
- **Level 2:** Por que uma previsão de 0.5 custa 0.693 sob cross-entropy? Expected: é menos o log natural de 0.5.
- **Level 3:** Após a sigmoide, derive a cross-entropy pelo logit. O que você obtém? Expected: a previsão menos o alvo; o log cancela a derivada da sigmoide.
- **Level 3:** Quando o MSE é a loss certa? Expected: regressão em alvos de valor real; para outliers pesados, MAE ou uma loss de Huber.

## Wrong answers

- "Reduza a taxa de aprendizado para o MSE convergir direito." A saída 0.5 é onde o MSE está satisfeito; um passo menor chega lá mais devagar.
- "MSE e cross-entropy têm o mesmo minimizador, então não importa." Eles concordam apenas em um ajuste perfeito. Longe dele, o gradiente do MSE achata onde o da cross-entropy cresce.
- "Use acurácia como loss no lugar." A acurácia não tem gradiente útil; o otimizador precisa de uma loss suave.

## Taught in

A [lição de funções de loss](../../../phases/03-deep-learning-core/05-loss-functions/) abre com essa falha e deriva ambos os gradientes.
