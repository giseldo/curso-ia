---
id: bpe-train-loop
title: Treine uma lista de merges BPE a partir de palavras
card: coding
kind: take-home
level: 2
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [coding, take-home]
tags: [bpe, tokenization, merge-table]
minutes: 30
lessons: [phases/19-capstone-projects/30-bpe-tokenizer-from-scratch, phases/10-llms-from-scratch/01-tokenizers]
manuals: []
practice: [bpe-merge-step]
cheatsheet: [tokenization]
related: [coding/bpe-merge-no-overlap, coding/tokenizer-roundtrip-specials]
updated: 2026-11-03
---

Você recebe um corpus como um dicionário de palavras, cada uma uma tupla de ids de bytes, para o número de vezes que a palavra ocorre. Escreva o loop de treino que produz uma lista ordenada de merges e declare as três regras que tornam o loop determinístico. Depois diga o que o loop não pode fazer com os dados do chamador.

## Short answer

Cada passo conta todo par adjacente dentro de cada palavra, ponderado pela frequência da palavra, escolhe o par com maior contagem, reescreve toda ocorrência desse par em um novo id e registra o merge. As três regras são: pares nunca cruzam fronteira de palavra, empates vão para o menor par em ordem de tupla e o loop para quando nenhum par se repete. O dicionário de entrada e suas tuplas nunca são alterados; o loop constrói um novo corpus a cada passo.

## Full answer

### O loop

```python
def train(units, num_merges, first_id=256):
    merges = []
    units = dict(units)
    for i in range(num_merges):
        pairs = count_pairs(units)
        best = best_pair(pairs)
        if best is None or pairs[best] < 2:
            break
        new_id = first_id + i
        units = {apply_merge(word, best, new_id): freq for word, freq in units.items()}
        merges.append((best, new_id))
    return merges, units
```

Os primeiros ids são reservados para os bytes brutos, então o primeiro merge recebe o próximo id livre e cada merge seguinte recebe o próximo. A lista de merges na ordem de treino é o tokenizador. Codificar texto novo aplica os mesmos merges na mesma ordem, então uma mudança de ordem na inferência decodifica um fluxo diferente de ids.

### Contagens ponderadas

Um par dentro de uma palavra que ocorre cinco vezes soma cinco à contagem, não um. Contar cada ocorrência uma vez faz palavras longas raras vencerem palavras curtas comuns, e a ordem de merges muda. Pares não cruzam do fim de uma palavra para o início da seguinte; a divisão em palavras é o que mantém merges dentro das palavras e permite que generalizem.

### Empates e regra de parada

Dois pares com a mesma contagem precisam resolver do mesmo jeito em toda execução, então o menor par em ordem de tupla vence. Sem uma regra fixa, a ordem do dicionário decide e duas execuções de treino no mesmo corpus produzem tokenizadores diferentes. O loop para cedo quando a melhor contagem fica abaixo de dois, porque um par que ocorre uma vez não comprime nada e só gasta vagas de vocabulário.

### Não altere a entrada

O dicionário e as tuplas do chamador ficam como estavam. Limpar e preencher o dicionário in place, ou reescrever tuplas por meio de uma lista, altera dados que o chamador ainda pode usar. Cada passo constrói um novo dicionário a partir das palavras mescladas.

## Follow-ups

- **Level 2:** Por que a contagem de símbolos cai conforme o treino avança, e o que isso faz com o custo de um passo? Expected: cada merge encurta palavras, então a contagem de pares no corpus encolhe e passos posteriores ficam mais baratos.
- **Level 2:** O que a regra de desempate protege? Expected: reprodutibilidade; o mesmo corpus precisa gerar a mesma lista de merges em toda máquina.
- **Level 3:** Duas palavras se fundem na mesma tupla após um passo. O que o novo dicionário precisa fazer? Expected: somar suas frequências em vez de manter apenas a última.
- **Level 3:** Como o tamanho do vocabulário se relaciona com o número de merges? Expected: o bloco base de bytes mais um id por merge, mais quaisquer ids especiais reservados.

## Wrong answers

- "Conte cada par uma vez por palavra." A ponderação por frequência é o que faz pares comuns vencerem cedo.
- "Pegue o primeiro par com a contagem máxima." A ordem de dicionário não é estável entre entradas, então o tokenizador deixa de ser reproduzível.
- "Continue mesclando até gastar o orçamento." Um par que aparece uma vez não ganha nada e desperdiça vocabulário.

## Taught in

A [lição de BPE do zero](../../../phases/19-capstone-projects/30-bpe-tokenizer-from-scratch/) traz o loop de treino e o contrato da tabela de merges, a [lição de tokenizadores](../../../phases/10-llms-from-scratch/01-tokenizers/) percorre uma sequência de merges à mão, e a [prática de BPE](../../../practice/bpe-merge-step/) verifica a regra de desempate e a regra de parada.
