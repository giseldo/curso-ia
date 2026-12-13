---
id: dropout-off-at-eval
title: Dropout que continua agindo durante a avaliação
card: coding
kind: code-reading
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, ai-data-engineer]
rounds: [coding, debugging]
tags: [dropout, evaluation, training-loop]
minutes: 8
lessons: [phases/19-capstone-projects/36-training-loop-eval, phases/19-capstone-projects/35-gpt-model-assembly]
manuals: []
practice: [inverted-dropout]
cheatsheet: [deep-learning-training]
related: [coding/loss-shift-flatten]
updated: 2026-11-03
---

Duas execuções de avaliação no mesmo checkpoint e nos mesmos batches fixos de validação reportam perdas diferentes. A camada de dropout é:

```python
def dropout_forward(x, p, rng, training):
    mask = rng.random(x.shape) >= p
    if training:
        return x * mask / (1 - p), mask
    return x * (1 - p), mask
```

Encontre todos os problemas no caminho de inferência e explique o que a função de avaliação espera.

## Short answer

O inverted dropout escala as unidades mantidas durante o treino para que a inferência seja a identidade, mas esse caminho de inferência multiplica a entrada por um menos p, o que pertence à forma não invertida e encolhe toda ativação. Ele também sorteia do gerador em modo de inferência, o que altera todo número aleatório posterior na execução, como a próxima máscara de treino e a próxima amostra de sondagem. A inferência precisa retornar a entrada inalterada e não pode tocar no gerador.

## Full answer

### Os dois bugs

1. Escalonamento na inferência. No inverted dropout a divisão por um menos p acontece no treino, então a ativação esperada já bate com o valor sem dropout. Escalar de novo na inferência corta o sinal pela metade a uma taxa de meio e prejudica todas as camadas seguintes.
2. Sorteio na inferência. A máscara é amostrada antes do desvio. A avaliação consome números aleatórios, então a amostra de geração após a sondagem, e qualquer passo de treino posterior, enxerga uma sequência diferente da de uma execução sem a sondagem.

### A correção

```python
def dropout_forward(x, p, rng, training):
    if not training:
        return x.copy(), np.ones(x.shape, dtype=bool)
    mask = rng.random(x.shape) >= p
    return x * mask / (1 - p), mask
```

Na inferência a camada retorna uma cópia da entrada e uma máscara verdadeira em toda parte, e não sorteia. Mantenha uma entrada quando o número aleatório for maior ou igual a p, para que a regra do complemento fique certa, e divida as entradas mantidas por um menos p. O backward multiplica o gradiente que chega pela mesma máscara e divide pelo mesmo fator.

### O que a avaliação espera

A função de avaliação do loop de treino roda um número fixo de batches de validação sem gradiente e sem dropout, e o número precisa ser reproduzível entre execuções dadas a mesma seed e o mesmo split. Qualquer aleatoriedade dentro do modelo durante essa passada quebra a comparação entre duas execuções, porque a diferença mede o fluxo aleatório em vez do modelo. O modelo da lição de montagem tem dropout de embedding de 0.1, então essa camada fica no caminho de toda avaliação.

## Follow-ups

- **Level 2:** Por que dividir por um menos p durante o treino? Expected: para que o valor esperado de cada ativação seja o mesmo com e sem a máscara, o que torna a inferência a identidade.
- **Level 2:** Por que o backward precisa usar a mesma máscara? Expected: o gradiente precisa fluir apenas pelas unidades mantidas, com a mesma escala; caso contrário, o gradiente não corresponde ao cálculo do forward.
- **Level 3:** A avaliação é reproduzível, mas ainda difere de uma execução que pulou a sondagem. O que mais sorteia? Expected: a geração amostrada no passo de sondagem consome sorteios do gerador compartilhado; dê à sondagem seu próprio gerador.

## Wrong answers

- "Reduza a escala na inferência como no artigo original de dropout." Essa forma pula o escalonamento no treino; misturar as duas formas encolhe as ativações.
- "Reinicie a seed do gerador antes de cada avaliação." Isso esconde os sorteios extras, mas ainda altera o fluxo de treino depois; o caminho de inferência não deve sortear nada.
- "Mantenha uma entrada quando o número aleatório for menor que p." Isso mantém uma fração p e descarta o resto, o complemento da máscara pretendida.

## Taught in

A [lição de loop de treino](../../../phases/19-capstone-projects/36-training-loop-eval/) exige que a avaliação pule gradientes e dropout, a [lição de montagem do GPT](../../../phases/19-capstone-projects/35-gpt-model-assembly/) posiciona o dropout de embedding, e a [prática de inverted dropout](../../../practice/inverted-dropout/) verifica a identidade na inferência.
