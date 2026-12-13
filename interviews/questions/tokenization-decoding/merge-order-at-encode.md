---
id: merge-order-at-encode
title: Por que o codificador repete os merges na ordem
card: tokenization-decoding
kind: concept
level: 2
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [coding, ml-depth]
tags: [bpe, merge-rank, encoding, determinism, tokenizer]
minutes: 8
lessons: [phases/10-llms-from-scratch/01-tokenizers, phases/19-capstone-projects/30-bpe-tokenizer-from-scratch, phases/05-nlp-foundations-to-advanced/19-subword-tokenization]
manuals: []
practice: [bpe-merge-step]
cheatsheet: [tokenization]
related: [tokenization-decoding/bpe-training-loop]
updated: 2026-11-03
---

No momento da codificação, um tokenizer BPE dispõe de toda a lista de merges. Por que ele precisa repetir os merges na ordem em que foram aprendidos, e o que dá errado quando dois merges competem pela mesma posição?

## Short answer

A codificação precisa reproduzir o que o treino fez com o mesmo texto, e o treino viu os merges um de cada vez naquela ordem. Se o merge um criou "th" e o merge cinco criou "the" a partir de "th" mais "e", então "the" só pode se formar depois que "th" existir. Quando dois merges poderiam se aplicar em uma posição, vence o de rank menor, aprendido antes; mude essa regra e o mesmo texto produz ids diferentes, fazendo o modelo ver uma distribuição de ids na qual nunca foi treinado.

## Full answer

### O codificador ingênuo

```python
def encode_bpe(word, merges):
    symbols = list(word) + ["</w>"]
    for a, b in merges:
        i = 0
        while i < len(symbols) - 1:
            if symbols[i] == a and symbols[i + 1] == b:
                symbols = symbols[:i] + [a + b] + symbols[i + 2:]
            else:
                i += 1
    return symbols
```

Ele percorre toda a tabela para cada palavra, então o custo é o comprimento da palavra vezes o número de merges. Correto para uma tabela de merges treinada em caracteres, e lento.

### Codificação orientada por rank

A versão do capstone parte da divisão em bytes e repete: encontre o merge aplicável com menor rank em qualquer lugar da sequência atual, aplique-o e varra novamente, até que nenhum merge da tabela se aplique. Codificadores de produção mantêm a mesma semântica com uma busca de rank e uma fila de prioridade de pares candidatos, o que roda em tempo próximo de linear.

### Por que a regra é o contrato

O loop de treino e o codificador compartilham a tabela de merges, e esse compartilhamento é todo o contrato. O treino uniu primeiro o par mais frequente, então uma entrada que contém ambas as metades de um merge inicial sempre foi unida daquela forma nos dados de treino. Um codificador que prefere um merge posterior, ou o pedaço mais longo, produz uma segmentação que o modelo nunca viu. Nada quebra; os ids são simplesmente diferentes.

### O que tokens especiais fazem aqui

Strings reservadas como o marcador de fim de texto são casadas exatamente antes do loop de merge rodar e mapeadas para ids fixos. Elas nunca participam de um merge, então nenhuma ordem de tabela pode dividi-las ou uni-las.

## Follow-ups

- **Level 2:** Por que o loop ingênuo é lento? Expected: ele varre a tabela completa de merges para cada palavra, então o custo cresce com o tamanho da tabela vezes o comprimento da palavra.
- **Level 3:** Como implementações de produção rodam em complexidade quase linear? Expected: uma busca de rank para cada par adjacente e uma fila de prioridade que sempre traz à tona o merge aplicável de menor rank.
- **Level 3:** Dois tokenizers foram treinados em corpora diferentes até o mesmo tamanho de vocabulário. Eles geram os mesmos ids? Expected: não; corpora diferentes geram tabelas de merges diferentes e ranks diferentes.
- **Level 3:** Qual teste fixa a ordem? Expected: codifique uma palavra reservada e compare com os ids registrados; os testes do capstone também fixam o round trip e a reserva de tokens especiais.

## Wrong answers

- "Pegue de forma gulosa o token mais longo do vocabulário que casa." Esse é outro algoritmo e gera uma segmentação diferente da execução de treino.
- "A ordem não importa porque merges comutam." Um merge posterior depende dos símbolos que merges anteriores criaram, então eles não comutam.
- "Ordene os merges pelo comprimento do token." Comprimento não é rank; um pedaço longo pode ter sido aprendido cedo e um curto tarde.

## Taught in

A [lição de tokenizers](../../../phases/10-llms-from-scratch/01-tokenizers/) explica a tabela ordenada, o [capstone de BPE](../../../phases/19-capstone-projects/30-bpe-tokenizer-from-scratch/) implementa o codificador baseado em rank, e a [lição de subpalavras](../../../phases/05-nlp-foundations-to-advanced/19-subword-tokenization/) traz o loop ingênuo e seu custo.
