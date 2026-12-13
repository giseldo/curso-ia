---
id: loss-stuck-at-log-classes
title: Uma loss travada em 2.3 em um problema de dez classes
card: deep-learning
kind: debug
level: 3
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, ai-data-engineer]
rounds: [debugging, ml-depth]
tags: [debugging, cross-entropy, data-pipeline, overfit-one-batch]
minutes: 12
lessons: [phases/03-deep-learning-core/13-debugging-neural-networks, phases/03-deep-learning-core/05-loss-functions]
manuals: []
practice: []
cheatsheet: [nn-debugging]
related: [deep-learning/overfit-one-batch-first, deep-learning/mse-predicts-half-for-everything]
updated: 2026-11-03
---

Um classificador de dez classes treina por muitas épocas, e a loss de cross-entropy fica parada em cerca de 2.3 o tempo todo, nos dados de treino e nos dados de validação. Nada trava. O que esse número diz a você, e em qual ordem você depura?

## Short answer

Menos o log natural de um décimo é cerca de 2.3, a loss de um modelo que dá a cada classe a mesma probabilidade, e a tabela da lição lê uma loss travada ali como uma previsão uniforme sem sinal utilizável. A média sozinha não diz por quê. Execute primeiro o teste de overfitting em um batch: uma falha aponta para a loss, o passo backward, a conexão do otimizador ou rótulos desalinhados, e uma aprovação leva você ao caminho de dados para verificar se os rótulos correspondem às entradas. Só então olhe para a taxa de aprendizado, os gradientes e a arquitetura.

## Full answer

### Lendo o número

A cross-entropy categórica em um alvo one-hot é menos o log da probabilidade da classe verdadeira. Um palpite aleatório entre 10 classes dá a cada classe probabilidade 0.1 e uma loss de menos log 0.1, cerca de 2.3. A tabela mestra da lição de depuração tem essa linha: uma loss travada em menos log de 1 sobre a contagem de classes significa que o modelo prevê uma distribuição uniforme, e a primeira coisa a verificar é o pipeline de dados e se os rótulos batem com as entradas. Um modelo sem sinal utilizável se acomoda em logits iguais, porque é isso que minimiza a loss esperada sobre um conjunto balanceado de rótulos.

### A ordem

1. **Faça overfit em um batch.** Pegue de 8 a 32 amostras e treine nelas por algumas centenas de passos. A loss precisa ir para perto de zero e a acurácia de treino para 100 por cento. Se não for, o modelo ou o loop está quebrado: uma loss errada, um passo backward quebrado, um otimizador não conectado aos parâmetros, ou entradas e rótulos fora de sincronia. O limiar da lição para aprovação é uma loss final abaixo de 0.1.
2. **Olhe para os dados.** Imprima 5 amostras aleatórias com seus rótulos. Verifique se o embaralhamento mantém cada entrada pareada com seu rótulo, se as entradas estão normalizadas para média 0 e desvio padrão 1, e se os rótulos têm o tipo inteiro que a loss espera.
3. **Taxa de aprendizado.** Tente três valores espaçados por 10 vezes, como 1e-2, 1e-3 e 1e-4. Uma taxa baixa demais parece plana, mas não ficaria parada exatamente no valor uniforme por muitas épocas.
4. **Gradientes.** Tudo zero aponta para ReLUs mortas ou um grafo desconectado.
5. **Arquitetura.** Só depois do acima: um modelo pequeno demais sofre underfitting, mas ainda supera um palpite uniforme nos seus próprios dados de treino.

### Como isso difere de um início lento

Uma loss que começa perto de 2.3 e cai devagar é uma questão de taxa de aprendizado ou capacidade. Uma loss que se mantém em 2.3 por muitas épocas no conjunto de treino significa que nenhum sinal chega ao modelo.

## Follow-ups

- **Level 3:** Por que uniforme em vez de alguma outra resposta errada? Expected: sem sinal utilizável, logits iguais minimizam a cross-entropy esperada sobre um conjunto balanceado de rótulos, e isso custa o log da contagem de classes.
- **Level 3:** O que o teste de overfit em um batch diz aqui? Expected: se o modelo e o loop conseguem aprender; uma configuração saudável leva um batch pequeno para perto de zero de loss em poucas centenas de passos, e uma falha significa loss quebrada, passo backward quebrado, conexão do otimizador quebrada ou rótulos desalinhados.
- **Level 4:** O teste de um batch passa e o treino completo ainda fica em 2.3. Para onde ir agora? Expected: para o caminho completo dos dados, como um embaralhamento que quebra o pareamento de entradas e rótulos, ou entradas não normalizadas, já que o modelo consegue aprender quando recebe um batch consistente.
- **Level 4:** O que distingue esse sintoma de uma loss que começa em 2.3 e cai devagar? Expected: uma queda lenta é questão de taxa de aprendizado ou capacidade; um 2.3 plano por muitas épocas significa que nenhum sinal chega ao modelo.

## Wrong answers

- "Treine por mais tempo, é um início lento." Um valor plano na loss uniforme por muitas épocas significa ausência de sinal, não sinal lento.
- "Aumente o modelo." Capacidade não é o problema quando o modelo não consegue superar um palpite uniforme nos seus próprios dados de treino.
- "Reduza a taxa de aprendizado." A taxa altera quão rápido a loss se move, e aqui ela não se move nada; verifique os dados primeiro.

## Taught in

A [lição de depuração](../../../phases/03-deep-learning-core/13-debugging-neural-networks/) traz a tabela mestra e o teste de overfit em um batch, e a [lição de funções de loss](../../../phases/03-deep-learning-core/05-loss-functions/) calcula a loss uniforme.
