---
id: loss-shift-flatten
title: Uma perda de treino que chega a zero e não aprende nada
card: coding
kind: code-reading
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [coding, debugging]
tags: [cross-entropy, loss-alignment, training-loop]
minutes: 8
lessons: [phases/19-capstone-projects/36-training-loop-eval]
manuals: []
practice: [softmax-cross-entropy]
cheatsheet: [gpt-from-scratch-training]
related: [coding/softmax-shift-max, coding/bigram-beats-unigram]
updated: 2026-11-03
---

Um colega relata que seu modelo de linguagem atinge uma loss próxima de zero bem cedo no treino, e as amostras geradas são lixo. O código do batch é:

```python
def calc_loss_batch(model, tokens):
    logits = model(tokens)
    return cross_entropy(logits.reshape(-1, logits.shape[-1]), tokens.reshape(-1))
```

O que deu errado, e como fica a versão correta?

## Short answer

Os alvos são as próprias entradas, então o modelo aprende a prever o token que acabou de receber, o que é trivial e converge para perda zero sem aprender nada. O alvo na posição `t` precisa ser a entrada na posição `t + 1`. Fatie as entradas para descartar o último token e os alvos para descartar o primeiro, depois achate ambos para batch vezes tempo por vocabulário e batch vezes tempo.

## Full answer

### O alinhamento

Para tokens de entrada `t0, t1, t2, t3` os alvos são `t1, t2, t3, t4`. Toda posição prevê o próximo token, razão pela qual um exemplo de treino cobre o comprimento de contexto mais um id bruto. O gerador de batches produz os dois tensores já deslocados, ou a função de perda os desloca:

```python
def calc_loss_batch(model, inputs, targets):
    logits = model(inputs)
    V = logits.shape[-1]
    return cross_entropy(logits.reshape(-1, V), targets.reshape(-1))
```

com `inputs = window[:-1]` e `targets = window[1:]`.

### Por que achatar

A entropia cruzada recebe uma matriz de linhas por classes e um vetor de ids de classe. Achatar batch e tempo em um único eixo transforma os logits tridimensionais nessa matriz e os alvos bidimensionais nesse vetor, e a média sobre as linhas é a média sobre toda posição predita. Achatar não é o bug; o deslocamento ausente é.

### Por que o sintoma é uma perda perto de zero

Prever o token atual a partir do token atual precisa apenas de uma identidade através do embedding e da cabeça de saída, o que uma cabeça compartilhada entrega de graça. A perda colapsa, a perda de avaliação colapsa também e apenas a amostra qualitativa mostra que nada foi aprendido. É por isso que o loop de treino imprime uma continuação gerada a cada passo de sondagem e não apenas as duas perdas.

### O lado numérico

A tarefa de prática também verifica se a entropia cruzada é calculada a partir de um softmax deslocado, para que logits grandes não causem overflow, e se a perda é a média sobre os exemplos em vez da soma.

## Follow-ups

- **Level 2:** Qual sinal no loop de treino pega esse bug primeiro? Expected: a amostra gerada no passo de sondagem; ambas as perdas parecem excelentes.
- **Level 2:** A perda de validação também está perto de zero. Por que dados separados não pegam? Expected: o vazamento do alvo está na definição da perda, que é a mesma nos dois splits.
- **Level 3:** Como o dataset de janela deslizante evita isso na origem? Expected: ele retorna uma janela de comprimento de contexto mais um e a divide em entrada e alvo no próprio dataset, então o loop nunca vê pares sem deslocamento.
- **Level 3:** Seus dados de fine-tuning supervisionado mascaram os tokens de instrução. Onde entra a máscara em relação ao deslocamento? Expected: após o deslocamento, para que as posições ignoradas se alinhem com os alvos deslocados.

## Wrong answers

- "A taxa de aprendizado está alta demais." Uma taxa de aprendizado alta diverge ou oscila; um colapso para perda zero aponta para um vazamento no objetivo.
- "Achatar mistura os eixos de batch e tempo." O achatamento é obrigatório; as linhas são predições independentes e sua ordem não importa para a média.
- "O modelo sofreu overfitting no conjunto de treino." Overfitting mostra uma lacuna entre perda de treino e de validação; aqui ambas colapsam.

## Taught in

A [lição de loop de treino](../../../phases/19-capstone-projects/36-training-loop-eval/) explica o alinhamento da perda e a sondagem qualitativa, e a [prática de softmax e entropia cruzada](../../../practice/softmax-cross-entropy/) verifica a perda em batch.
