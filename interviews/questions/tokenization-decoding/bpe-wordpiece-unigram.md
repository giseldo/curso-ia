---
id: bpe-wordpiece-unigram
title: Três formas de construir um vocabulário de subpalavras
card: tokenization-decoding
kind: tradeoff
level: 2
roles: [applied-ai-engineer, ai-data-engineer]
rounds: [ml-breadth, screen]
tags: [bpe, wordpiece, unigram, sentencepiece, vocabulary]
minutes: 8
lessons: [phases/05-nlp-foundations-to-advanced/19-subword-tokenization, phases/10-llms-from-scratch/01-tokenizers]
manuals: []
practice: []
cheatsheet: [tokenization]
related: [tokenization-decoding/bpe-training-loop]
updated: 2026-11-03
---

Três algoritmos de subpalavras dominam: byte-pair encoding, WordPiece e Unigram. Contraste como cada um constrói seu vocabulário, diga qual deles pode gerar duas segmentações diferentes da mesma palavra de propósito e nomeie as bibliotecas que você escolheria.

## Short answer

O byte-pair encoding faz merge do par adjacente mais frequente, de baixo para cima. O WordPiece também faz merge de baixo para cima, mas pontua um par pela contagem do pedaço unido dividida pelo produto das contagens de suas partes, preferindo pares que coocorrem mais que o acaso, e marca pedaços de continuação com um prefixo de cerquilha dupla. O Unigram trabalha de cima para baixo: parte de um conjunto grande de candidatos, atribui uma probabilidade a cada pedaço e poda os pedaços cuja remoção prejudica menos a verossimilhança do corpus, razão pela qual também pode amostrar segmentações alternativas para regularização.

## Full answer

### Os critérios lado a lado

```text
BPE merge criterion:        count(A, B)
WordPiece merge criterion:  count(AB) / (count(A) * count(B))
Unigram:                    prune the piece whose removal least lowers the corpus log-likelihood
```

O primeiro pergunta qual par aparece mais. O segundo pergunta qual par aparece junto com mais frequência do que se esperaria de suas partes. O terceiro pergunta de quais pedaços o corpus pode prescindir melhor.

### Quem usa o quê

| Algorithm | Direction | Marker | Used by |
|---|---|---|---|
| Byte-pair encoding | merge up | leading space kept on word-initial pieces | most decoder families, with vocabularies of 50,257, 128,256 and more |
| WordPiece | merge up by likelihood ratio | `##` for continuation pieces | the classic encoder with 30,522 tokens |
| Unigram | prune down | `▁` for a space when trained without pre-tokenization | an encoder-decoder family with 32,000 tokens |

### Amostragem de segmentações

Um modelo Unigram é probabilístico na inferência. Ele pode retornar a segmentação mais provável ou amostrar outra, o que fornece regularização por subpalavras durante o treino: a mesma palavra chega em várias formas e o modelo aprende os pedaços de maneira mais robusta. Os algoritmos baseados em merge são determinísticos.

### Bibliotecas

Uma biblioteca treina vocabulários para o algoritmo de merge ou o de poda diretamente em texto bruto, codificando o espaço como um símbolo visível e sem precisar de pré-tokenização, razão pela qual é o padrão para trabalho multilíngue. Um segundo codificador, baseado em Rust, é rápido e corresponde aos vocabulários de uma família de API amplamente usada, mas apenas codifica. Uma terceira biblioteca treina e serve ambos os algoritmos em um só lugar.

### Escolha

Treinando um modelo monolíngue: byte-pair encoding. Treinando multilíngue: Unigram com cobertura de caracteres próxima de 0.9995. Servindo contra um vocabulário de API existente: a biblioteca apenas de codificação. Inferência em edge com um modelo pequeno: Unigram com um vocabulário menor.

## Follow-ups

- **Level 2:** O que significa regularizar via subpalavras? Expected: treinar com segmentações amostradas de um modelo Unigram para que a mesma palavra apareça em várias formas.
- **Level 2:** O que o símbolo de espaço visível traz de vantagem? Expected: o espaço vira um símbolo comum, então o tokenizer não precisa de pré-tokenização e funciona para escritas sem espaços.
- **Level 3:** Qual algoritmo e configuração para um vocabulário multilíngue? Expected: Unigram treinado em texto bruto com cobertura de caracteres próxima de 0.9995, para que escritas raras sejam mantidas em vez de mapeadas para desconhecido.
- **Level 3:** Por que uma biblioteca focada só em encoding não pode treinar seu tokenizer? Expected: ela entrega vocabulários pré-construídos e um codificador rápido; a etapa de treino vive nas outras duas bibliotecas.

## Wrong answers

- "WordPiece e byte-pair encoding geram o mesmo vocabulário no mesmo corpus." Os critérios diferem, então os merges diferem; a razão de verossimilhança favorece pares surpreendentes em vez de apenas frequentes.
- "Unigram é determinístico como os algoritmos de merge." Ele é probabilístico e pode amostrar segmentações de propósito.
- "A biblioteca que codifica o espaço como um símbolo é ela mesma um algoritmo." Ela é uma biblioteca que treina tanto o algoritmo de merge quanto o de poda em texto bruto.

## Taught in

A [lição de tokenização por subpalavras](../../../phases/05-nlp-foundations-to-advanced/19-subword-tokenization/) contrasta os três algoritmos e as bibliotecas, e a [lição de tokenizers](../../../phases/10-llms-from-scratch/01-tokenizers/) traz os critérios de merge e os tamanhos de vocabulário.
