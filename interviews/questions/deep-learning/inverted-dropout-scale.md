---
id: inverted-dropout-scale
title: Por que a máscara do dropout guarda 1 sobre (1 menos p)
card: deep-learning
kind: code-reading
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [coding, ml-depth]
tags: [dropout, regularization, backward-pass, eval-mode]
minutes: 8
lessons: [phases/03-deep-learning-core/07-regularization, phases/03-deep-learning-core/10-mini-framework]
manuals: []
practice: [inverted-dropout]
cheatsheet: [deep-learning-training]
related: [deep-learning/train-mode-and-eval-mode, deep-learning/layernorm-not-batchnorm]
updated: 2026-11-03
---

Este módulo de dropout vem de um mini framework.

```python
class Dropout(Module):
    def __init__(self, p=0.5):
        super().__init__()
        self.p = p
        self.mask = None

    def forward(self, x):
        if not self.training:
            return x
        self.mask = [0.0 if random.random() < self.p else 1.0 / (1 - self.p) for _ in x]
        return [v * m for v, m in zip(x, self.mask)]

    def backward(self, grad):
        if self.mask is None:
            return grad
        return [g * m for g, m in zip(grad, self.mask)]
```

Por que as entradas mantidas da máscara guardam 1 sobre (1 menos p) em vez de 1, e por que o backward reutiliza a mesma máscara? O que mudaria se o forward mantivesse 1 e o escalonamento ficasse apenas na etapa de avaliação?

## Short answer

Cada unidade é zerada com probabilidade p, portanto o valor esperado de uma unidade cai para (1 - p) vezes seu original. Dividir as unidades mantidas por (1 - p) restaura essa expectativa durante o treino, de modo que a avaliação executa a rede simples sem nenhuma alteração. O backward multiplica pela mesma máscara porque o passo forward foi uma escala por unidade, e a derivada de uma escala é a própria escala. Mover o fator para o momento da avaliação também funciona, mas então todo caminho de inferência precisa conhecer a taxa de dropout.

## Full answer

### O argumento da expectativa

Uma entrada da máscara é 0 com probabilidade p e 1 sobre (1 - p) caso contrário. Seu valor esperado é (1 - p) vezes 1 sobre (1 - p), que vale 1. Logo a saída esperada de cada unidade no treino é igual à sua saída com dropout desligado. A rede vê a mesma escala em ambos os modos, e o caminho de avaliação não tem código de dropout algum. A lição chama isso de inverted dropout. A forma original mantinha a máscara em 1 e multiplicava por (1 - p) em tempo de teste, o que obriga o código de inferência a conhecer p.

### O passo backward

Dropout é uma escala elemento a elemento pela máscara. O gradiente da entrada é o gradiente da saída vezes a mesma máscara: unidades descartadas recebem 0, unidades mantidas recebem o gradiente escalado por 1 sobre (1 - p). A máscara deve ser a do passo forward correspondente, porque o passo backward diferencia a função que rodou no forward. Uma máscara nova passaria gradiente para unidades que estavam desligadas e escalaria unidades que estavam ligadas. A guarda contra máscara ausente cobre apenas uma chamada backward antes de qualquer forward de treino. O ramo de avaliação retorna antes de alterar a máscara, então uma chamada backward após um forward de avaliação reutiliza a máscara do último forward de treino.

### O que o dropout compra

Zerar unidades aleatórias impede que neurônios dependam da presença de outros neurônios específicos, o que a lição chama de coadaptação. Cada máscara seleciona uma sub-rede, portanto o treino amostra de cerca de 2 elevado a N sub-redes de N unidades, e a avaliação tira a média delas em uma passagem executando a rede completa na expectativa escalada. Taxas padrão: 0.1 para transformers, 0.5 para MLPs, 0.2 a 0.3 para CNNs. Um p maior é regularização mais forte e mais risco de underfitting.

## Follow-ups

- **Level 2:** Qual gradiente uma unidade descartada recebe? Expected: zero, porque sua entrada na máscara é 0.
- **Level 2:** Por que o backward precisa usar a máscara do mesmo passo forward? Expected: o passo backward diferencia a função que rodou no forward; uma nova máscara escalaria unidades ativas de forma errada e passaria gradiente para unidades inativas.
- **Level 3:** Qual é a leitura de ensemble do dropout? Expected: cada máscara define uma sub-rede, então o treino amostra de cerca de 2 elevado a N sub-redes, e a avaliação tira a média delas executando a rede completa na expectativa escalada.
- **Level 3:** Qual taxa a lição dá para um transformer, e por que ela é menor que para um MLP? Expected: 0.1 contra 0.5; uma taxa maior é regularização mais forte com mais risco de underfitting, e o padrão do transformer é o mais leve.

## Wrong answers

- "A escala faz as saídas somarem um." Ela restaura o valor esperado de cada unidade, não uma soma.
- "O backward deve sortear uma máscara nova para exploração." O passo backward diferencia a função que rodou no forward; uma máscara diferente dá o gradiente de uma função diferente.
- "No modo de avaliação multiplique por (1 - p) também." Com inverted dropout o escalonamento já aconteceu no treino; escalar novamente na avaliação encolhe toda ativação.

## Taught in

A [lição de regularização](../../../phases/03-deep-learning-core/07-regularization/) deriva o inverted dropout, e a [lição de mini framework](../../../phases/03-deep-learning-core/10-mini-framework/) o transforma neste módulo.
