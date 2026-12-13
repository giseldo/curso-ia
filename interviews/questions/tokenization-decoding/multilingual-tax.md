---
id: multilingual-tax
title: O mesmo prompt custa mais tokens em coreano
card: tokenization-decoding
kind: concept
level: 1
roles: [applied-ai-engineer, ai-data-engineer, forward-deployed-ai-engineer]
rounds: [screen, customer]
tags: [tokenization, multilingual, fertility, context-window, bytes]
minutes: 6
lessons: [phases/10-llms-from-scratch/01-tokenizers, phases/05-nlp-foundations-to-advanced/19-subword-tokenization, phases/10-llms-from-scratch/02-building-a-tokenizer]
manuals: []
practice: []
cheatsheet: [tokenization]
related: [tokenization-decoding/vocab-size-tradeoff]
updated: 2026-11-03
---

Um cliente na Coreia relata que o mesmo prompt consome muito mais da janela de contexto do que a versão em inglês, e a fatura também vem mais alta. Por que isso acontece e como quem desenvolve o modelo resolve isso?

## Short answer

O vocabulário foi treinado em texto pesado em inglês, então seus merges cobrem o inglês e outras escritas recorrem a pedaços curtos ou bytes brutos. O coreano tem média de 2 a 3 tokens por palavra em um vocabulário mais antigo, e texto não latino pode custar de 5 a 10 vezes mais tokens que o inglês para o mesmo significado; um caractere chinês tem 3 bytes em UTF-8, então sem merges cada caractere vira vários tokens. A correção de quem constrói o modelo é um vocabulário maior treinado em dados multilíngues, razão pela qual uma família de modelos aumentou seu vocabulário de 32K para 128K.

## Full answer

### Para onde vão os tokens

Tokenizadores em nível de byte nunca falham, mas só comprimem aquilo para o que têm merges. Cada caractere chinês tem 3 bytes, caracteres japoneses têm de 3 a 4 bytes, um emoji tem 4 bytes e pode levar 5 tokens. Se o corpus de treino continha pouco de uma escrita, a tabela de merges tem poucos pedaços para ela, e o texto permanece perto de um token por byte.

### O que o cliente sente

- A janela de contexto é um orçamento de tokens, então o mesmo documento cabe com menos frequência.
- A cobrança é por token, então a mesma requisição custa mais.
- A latência é por token gerado, então respostas naquela escrita são mais lentas.

A expressão da lição é que um usuário de tal escrita tem, na prática, uma janela de contexto com metade do tamanho da de um usuário de inglês.

### O que quem constrói o modelo faz

1. Treina o vocabulário em um corpus que espelha o mix alvo de idiomas.
2. Aumenta o vocabulário para que mais merges atendam escritas não latinas; a mudança de 32K para 128K em uma família foi feita principalmente por isso.
3. Treina com uma biblioteca que opera em texto bruto sem pré-tokenização, para que escritas sem espaços segmentem bem.
4. Mede a fertilidade por idioma e a publica junto ao modelo.

### Como medir

Pegue as mesmas 10 frases alinhadas em significado em inglês, espanhol, chinês, coreano e árabe, de um único corpus paralelo, tokenize cada uma com o vocabulário candidato e compare a média de tokens por caractere. As razões são a taxa; com frases que não correspondem, reporte-as apenas como verificação pontual.

## Follow-ups

- **Level 1:** Defina fertilidade em uma frase. Expected: o número médio de tokens que o tokenizer produz por palavra, onde maior significa que o modelo trabalha mais para o mesmo texto.
- **Level 2:** Como você mede a taxa para um novo vocabulário? Expected: tokenize frases pareadas em vários idiomas e compare tokens por caractere ou por palavra.
- **Level 2:** Por que um vocabulário maior ajuda outras escritas além do inglês? Expected: mais merges podem ser gastos em seus padrões de bytes, então cada caractere ou palavra precisa de menos tokens.
- **Level 3:** O que essa taxa faz com o modelo de custos de um produto? Expected: preço por token e latência por token escalam com a contagem de tokens, então o mesmo recurso custa mais e roda mais devagar nos idiomas afetados, e o orçamento de contexto encolhe.

## Wrong answers

- "O coreano é mais difícil para o modelo entender." O modelo vê ids; o custo extra vem dos merges do tokenizer, não do idioma.
- "Use um tokenizer em nível de caractere para o coreano." Caracteres deixam toda sequência mais longa; a correção são merges que cubram a escrita.
- "O modelo tem uma janela de contexto menor para o coreano." A janela tem o mesmo número de tokens; o tokenizer gasta mais deles por palavra.

## Taught in

A [lição de tokenizers](../../../phases/10-llms-from-scratch/01-tokenizers/) nomeia a taxa multilíngue, a [lição de subpalavras](../../../phases/05-nlp-foundations-to-advanced/19-subword-tokenization/) lista as armadilhas, e a [lição de construção de tokenizer](../../../phases/10-llms-from-scratch/02-building-a-tokenizer/) traz as contagens de bytes por escrita.
