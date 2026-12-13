---
id: pre-tokenization-regex
title: Para que serve a divisão antes dos merges
card: tokenization-decoding
kind: concept
level: 2
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [coding, ml-depth]
tags: [pre-tokenization, regex, bpe, whitespace, word-boundaries]
minutes: 8
lessons: [phases/10-llms-from-scratch/02-building-a-tokenizer, phases/19-capstone-projects/30-bpe-tokenizer-from-scratch, phases/05-nlp-foundations-to-advanced/19-subword-tokenization]
manuals: []
practice: []
cheatsheet: [tokenization]
related: [tokenization-decoding/bpe-training-loop]
updated: 2026-11-03
---

Antes de qualquer merge rodar, um tokenizer de produção corta o texto em pedaços com uma expressão regular. Mostre o que o padrão clássico faz com `Hello, world! Don't stop.` e explique por que o corte existe, dado que os merges poderiam rodar no fluxo bruto.

## Short answer

O padrão corta a frase em oito pedaços, `Hello`, `,`, ` world`, `!`, ` Don`, `'t`, ` stop` e `.`: cada palavra após a primeira mantém o espaço na frente dela, contrações se dividem no apóstrofo e a pontuação fica isolada. Os merges então rodam dentro de cada pedaço e nunca podem unir símbolos através de uma fronteira de pedaço. Sem o corte, o treino aprende merges que cruzam palavras, o vocabulário se enche de frases inteiras e os pedaços generalizam pior para texto novo.

## Full answer

### O padrão

```text
'(?:[sdmt]|ll|ve|re)| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+
```

Em ordem: terminações comuns de contração, uma palavra com espaço inicial opcional, uma sequência de dígitos com espaço inicial opcional, uma sequência de pontuação e espaços em branco. As classes `\p{L}` e `\p{N}` precisam do módulo `regex` de terceiros; a biblioteca padrão recua para classes ASCII, o que é errado para texto multilíngue.

### Por que o espaço inicial viaja com a palavra

` hello` e `hello` são tokens diferentes. Manter o espaço na palavra significa que um pedaço de início de palavra e um pedaço interno de palavra permanecem distintos, e o decoder consegue reconstruir o espaçamento apenas a partir dos tokens. O mesmo motivo força todo chamador a ser explícito sobre adicionar ou não um espaço de prefixo no início de um prompt.

### Por que cortar antes

O loop de merge é guloso por frequência. Em um fluxo bruto o par "e" seguido de espaço seguido de "t" é frequente, então o loop aprenderia feliz um pedaço que termina uma palavra e começa a próxima. Tais pedaços não transferem: o próximo texto tem pares de palavras diferentes. Cortar primeiro mantém todo merge dentro de uma palavra, que é onde vivem as regularidades que generalizam.

### O outro design

Um tokenizer que opera em texto bruto trata o espaço como um símbolo comum e deixa o algoritmo de merge ou poda encontrar as fronteiras. Ele não precisa de regras de idioma e lida com escritas sem espaços, e permite pedaços entre palavras, o que pode comprimir um pouco melhor e ler um pouco pior.

### A versão do capstone

Uma divisão simples em espaços em branco e pontuação. É suficiente para manter merges dentro de palavras em um conjunto pequeno de treino, e o resto do pipeline permanece o mesmo.

## Follow-ups

- **Level 2:** Por que um prompt que começa sem espaço tokeniza diferente de um que começa com espaço? Expected: o espaço faz parte do token de início de palavra, então a primeira palavra mapeia para um id diferente; defina o comportamento de espaço de prefixo explicitamente.
- **Level 3:** Por que o módulo `regex` importa para esse padrão? Expected: as classes Unicode de letras e números cobrem escritas além do ASCII, o que falta no motor da biblioteca padrão.
- **Level 3:** Qual é a troca ao pular o corte e rodar em texto bruto? Expected: sem regras de idioma e bom comportamento para escritas sem espaços, contra pedaços entre palavras que comprimem ligeiramente melhor e são menos interpretáveis.
- **Level 3:** Um arquivo de tokenizer não mudou, mas os ids diferem entre duas máquinas. O que nessa etapa pode causar isso? Expected: uma máquina recuou para o padrão ASCII porque o módulo `regex` estava faltando, então os pedaços diferem.

## Wrong answers

- "Pré-tokenização é apenas dividir em espaços." O padrão também trata contrações, dígitos, pontuação e sequências de espaços em branco, e mantém o espaço anexado à palavra.
- "O corte é cosmético; os merges encontrariam os mesmos pedaços." Sem o corte os merges cruzam fronteiras de palavras e o vocabulário se enche de frases.
- "Anexe a pontuação à palavra que ela segue." Então `world!` e `world` viram pedaços diferentes, e o vocabulário paga por cada variante de pontuação.

## Taught in

A [lição de construção de tokenizer](../../../phases/10-llms-from-scratch/02-building-a-tokenizer/) traz o padrão e sua saída, o [capstone de BPE](../../../phases/19-capstone-projects/30-bpe-tokenizer-from-scratch/) explica por que os merges ficam dentro de palavras, e a [lição de subpalavras](../../../phases/05-nlp-foundations-to-advanced/19-subword-tokenization/) lista a armadilha dos espaços em branco.
