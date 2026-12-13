---
id: bpe-merge-no-overlap
title: Um merge que deixa duas ocorrências dividirem símbolo
card: coding
kind: code-reading
level: 2
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [coding, debugging]
tags: [bpe, tokenization, off-by-one]
minutes: 8
lessons: [phases/10-llms-from-scratch/01-tokenizers, phases/19-capstone-projects/30-bpe-tokenizer-from-scratch]
manuals: []
practice: [bpe-merge-step]
cheatsheet: [tokenization]
related: [coding/bpe-train-loop]
updated: 2026-11-03
---

Esta função reescreve uma palavra após a escolha de um merge BPE. Na palavra `(7, 7, 7)` com o par `(7, 7)` ela retorna `(300, 300, 7)`. Encontre o bug e dê a saída correta.

```python
def apply_merge(symbols, pair, new_id):
    out = []
    i = 0
    while i < len(symbols):
        if i + 1 < len(symbols) and symbols[i] == pair[0] and symbols[i + 1] == pair[1]:
            out.append(new_id)
            i += 1
        else:
            out.append(symbols[i])
            i += 1
    return tuple(out)
```

## Short answer

Após um casamento a varredura avança uma posição em vez de duas, então o segundo símbolo do casamento é lido de novo: ele inicia o próximo casamento ou é copiado para a saída. Casamentos não podem compartilhar um símbolo. O resultado correto é `(300, 7)`: os dois primeiros setes viram um novo id e o terceiro sete permanece.

## Full answer

### O que o bug faz

Com passo de um após um casamento, a varredura vê o par nas posições zero e um, emite o novo id e depois olha para as posições um e dois, que também casam. A palavra ganha um símbolo que nunca teve, então o corpus mesclado fica errado e toda etapa posterior conta pares em palavras corrompidas. A codificação na inferência reutiliza a mesma função, então todo texto com símbolo repetido decodifica para bytes diferentes dos que recebeu.

### A correção

```python
        if i + 1 < len(symbols) and symbols[i] == pair[0] and symbols[i + 1] == pair[1]:
            out.append(new_id)
            i += 2
```

Varra da esquerda para a direita e continue após o segundo símbolo do casamento. O loop de merge no capítulo de tokenizadores é exatamente este, e a tarefa de prática tem um mutante para o passo único que falha em `[a, a, a]`.

### Por que a regra da esquerda para a direita importa

Substituição sem sobreposição a partir da esquerda é uma convenção, e o loop de treino e o codificador precisam compartilhá-la. Se o treino mesclasse da esquerda e o codificador mesclasse da direita, a mesma palavra ganharia ids diferentes no treino e na inferência. A tabela de merges só funciona quando os dois lados a aplicam do mesmo jeito.

### Uma verificação relacionada

A função retorna uma nova tupla. Ela não pode escrever na sequência do chamador, porque o loop de treino ainda segura o corpus antigo enquanto constrói o novo.

## Follow-ups

- **Level 2:** O que o mesmo bug faz com as contagens de pares do próximo passo de treino? Expected: ele conta pares que não existem no corpus real, então merges posteriores são escolhidos com números errados.
- **Level 2:** Dê uma entrada em que o bug produz a resposta correta. Expected: apenas uma palavra sem casamento para o par, como `(7, 8, 7)` com `(7, 7)`; todo casamento deixa uma cópia extra do segundo símbolo.
- **Level 3:** Como um teste de ida e volta pega esse bug? Expected: codifique uma string com byte repetido, decodifique os ids e compare os bytes; o símbolo mesclado extra expande para mais bytes do que a entrada tinha.

## Wrong answers

- "Substitua o par com um método de string nos símbolos unidos." Ids são inteiros, não caracteres, e uni-los esconde as fronteiras entre ids.
- "Faça o casamento pela direita." Qualquer direção funciona sozinha, mas treino e inferência precisam usar a mesma; da esquerda para a direita é a convenção.
- "Retorne uma lista em vez de uma tupla para ficar mais rápido." As palavras são chaves de dicionário e precisam continuar hasháveis.

## Taught in

A [lição de tokenizadores](../../../phases/10-llms-from-scratch/01-tokenizers/) escreve o loop de merge com passo de duas posições, a [lição de BPE do zero](../../../phases/19-capstone-projects/30-bpe-tokenizer-from-scratch/) explica o contrato compartilhado de merge, e a [prática de BPE](../../../practice/bpe-merge-step/) testa o caso de sobreposição.
