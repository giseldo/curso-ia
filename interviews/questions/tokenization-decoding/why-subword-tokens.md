---
id: why-subword-tokens
title: Por que modelos leem subpalavras e partem de bytes
card: tokenization-decoding
kind: concept
level: 1
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [screen, ml-breadth]
tags: [tokenization, subword, byte-level-bpe, unknown-token, vocabulary]
minutes: 6
lessons: [phases/05-nlp-foundations-to-advanced/19-subword-tokenization, phases/10-llms-from-scratch/01-tokenizers]
manuals: []
practice: []
cheatsheet: [tokenization]
related: []
updated: 2026-11-03
---

Por que todo modelo de linguagem atual lê tokens de subpalavras em vez de palavras inteiras ou caracteres individuais, e por que a maioria deles constrói o vocabulário sobre bytes brutos?

## Short answer

Um vocabulário de palavras não comporta todas as palavras, então cada palavra nova vira um token desconhecido e o modelo perde o sinal. Caracteres nunca falham, mas deixam as sequências várias vezes mais longas e gastam atenção soletrando. Subpalavras mantêm palavras comuns inteiras e dividem palavras raras em pedaços significativos, e partir dos 256 valores de byte significa que qualquer entrada em qualquer escrita codifica com zero tokens desconhecidos.

## Full answer

### As três opções

| Level | Vocabulary | Failure |
|---|---|---|
| Word | huge, and still incomplete | unknown token for anything unseen; English alone has over a million word forms |
| Character | a few hundred | a 10-word sentence becomes about 50 tokens; the model relearns that t, h, e spell a word |
| Subword | 30K to 128K | none of the above; rare words split into pieces |

Uma palavra rara como "unhappiness" tem 11 tokens de caractere ou 3 pedaços de subpalavra: un, happi, ness. Os pedaços carregam significado que o modelo pode reutilizar.

### Por que bytes na base

Um vocabulário em nível de byte trata cada um dos 256 valores de byte como um token base e aprende merges por cima. Qualquer string em qualquer codificação é uma sequência de bytes, então nada jamais é desconhecido, e nenhum idioma precisa de tratamento especial. Um conhecido vocabulário de 50,257 tokens é exatamente 256 bytes mais 50,000 merges mais um token especial.

### Por que é arquitetura, não pré-processamento

O tokenizer fixa o que o modelo vê por toda a sua vida. Um vocabulário que divide uma palavra comum em quatro pedaços desperdiça contexto e computação em cada requisição, e a escolha não pode ser desfeita após o treino. O preço é por token e a latência é por token, então o tokenizer também está dentro do modelo de custos.

## Follow-ups

- **Level 1:** O que a fertilidade mede? Expected: o número médio de tokens por palavra; 1.0 é um token por palavra e maior significa que o modelo trabalha mais pelo mesmo texto.
- **Level 2:** Por que o token desconhecido desaparece com vocabulários em nível de byte? Expected: todo byte é ele próprio um token, então qualquer entrada se decompõe em tokens conhecidos antes que qualquer merge se aplique.
- **Level 2:** O que um vocabulário minúsculo custa na inferência? Expected: sequências mais longas, portanto mais forward passes por resposta e menos texto por janela de contexto.
- **Level 3:** Por que você não pode corrigir um tokenizer ruim após o treino? Expected: as linhas de embedding e todos os pesos foram treinados contra aqueles ids; novos ids não têm significado aprendido e o texto antigo mapearia de forma diferente.

## Wrong answers

- "Caracteres são a escolha mais segura porque nada é desconhecido." Bytes dão a mesma garantia, e caracteres deixam toda sequência várias vezes mais longa.
- "Uma lista maior de palavras resolve o problema de desconhecidos." Palavras novas, erros de digitação, código e outros idiomas continuam surgindo; nenhuma lista de palavras é completa.
- "Um token é uma palavra." Um token pode ser um byte, um pedaço de palavra, uma palavra ou uma frase curta, dependendo dos merges.

## Taught in

A [lição de tokenização por subpalavras](../../../phases/05-nlp-foundations-to-advanced/19-subword-tokenization/) compara os algoritmos e a [lição de tokenizers](../../../phases/10-llms-from-scratch/01-tokenizers/) trabalha as três opções com exemplos.
