---
id: design-tokenizer-for-new-model
title: Projete o tokenizer para um modelo multilíngue de código
card: tokenization-decoding
kind: design
level: 4
roles: [ai-data-engineer, applied-ai-engineer, inference-engineer]
rounds: [system-design, design-review]
tags: [tokenizer-design, vocabulary-size, character-coverage, multilingual, code]
minutes: 15
lessons: [phases/05-nlp-foundations-to-advanced/19-subword-tokenization, phases/10-llms-from-scratch/01-tokenizers, phases/10-llms-from-scratch/02-building-a-tokenizer]
manuals: []
practice: []
cheatsheet: [tokenization]
related: [tokenization-decoding/vocab-size-tradeoff, tokenization-decoding/multilingual-tax, tokenization-decoding/tokenizer-drift-ci]
updated: 2026-11-03
---

Você está iniciando um modelo 7B que precisa atender muitos idiomas e também ser forte em código. Projete o tokenizer dele: o algoritmo, a biblioteca, o tamanho do vocabulário, as configurações de cobertura e o plano de validação que aprovaria o início do treino.

## Short answer

Treine um conjunto de subpalavras com fallback em bytes sobre um corpus que reflita o mix alvo de idiomas e código, com um pré-tokenizer que preserve espaços iniciais e separe dígitos e pontuação para que código seja tokenizado de forma limpa. Para um modelo na faixa de 1 a 10B a heurística é de 50 a 100k tokens, e o requisito multilíngue empurra para o topo dessa faixa ou além dela; defina a cobertura de caracteres perto de 0.9995 para que escritas raras sejam mantidas em vez de mapeadas para desconhecido. Valide por tokens por palavra por idioma, taxa de desconhecidos, razão de compressão contra um codificador de referência e round trip exato em bytes, e congele o hash do arquivo do tokenizer no CI antes do primeiro passo de treino.

## Full answer

### Algoritmo e biblioteca

A tabela da lição aponta para o algoritmo baseado em poda treinado em texto bruto para trabalho multilíngue, porque ele não exige pré-tokenização específica de idioma e lida com escritas sem espaços, e para o algoritmo baseado em merge para corpora monolíngues. Para um requisito misto qualquer um funciona se o corpus estiver certo; o mix do corpus decide mais que o algoritmo. Use uma biblioteca que treine, não uma que apenas codifique contra o vocabulário de terceiros. Mantenha o fallback em bytes ligado em qualquer caso para que nenhuma entrada seja desconhecida.

### Tamanho do vocabulário

| Model scale | Heuristic |
|---|---|
| under 1B | about 32k |
| 1 to 10B | 50 to 100k |
| multilingual or frontier | 200k and above |

Um modelo 7B com muitas escritas fica no topo da linha do meio. Cada linha adicionada é um embedding a aprender, e a matriz de embeddings com 128,000 linhas por 4,096 dimensões tem cerca de 524M parâmetros, então o tamanho é uma decisão de orçamento e não uma constante. O retorno é fertilidade: um vocabulário carregado em inglês entrega a outros idiomas 2 a 3 tokens por palavra ou pior, e texto não latino pode custar de 5 a 10 vezes mais tokens; o vocabulário multilíngue maior é o que repara isso.

### Cobertura e código

- Cobertura de caracteres perto de 0.9995 para um corpus misto; recuse qualquer coisa abaixo de 0.995 quando houver escritas raras.
- Fallback em bytes para tudo o que a cobertura ainda perder.
- Um pré-tokenizer que mantenha o espaço inicial nas palavras, separe sequências de dígitos e pontuação e trate sequências de espaços em branco, para que indentação e operadores em código virem pedaços estáveis. Caracteres chineses têm 3 bytes cada e precisam de merges próprios, então o corpus precisa conter o suficiente deles.
- Reserve os tokens especiais e os marcadores de chat no início, com ids fixos que nenhum merge possa produzir.

### O corpus

Amostre o texto de treino para o tokenizer nas proporções em que você quer que o modelo seja bom. Um vocabulário de domínio também pode ser treinado no corpus de código e unido ao vocabulário base. Um tokenizer treinado em uma amostra pesada em inglês atenderá mal todas as outras escritas pelo resto da vida do modelo.

### O plano de validação

1. Tokens por palavra, por idioma e para código, em texto reservado; essa é a tabela de fertilidade que você publica.
2. Taxa de desconhecidos, que deve ser zero com fallback em bytes.
3. Razão de compressão contra um codificador de referência no mesmo texto reservado.
4. Round trip, codificar e depois decodificar, em todo o texto, incluindo emoji e strings literais de tokens especiais. Exato em bytes quando o tokenizer não tem normalizador; com um normalizador como NFKC, compare contra o texto normalizado.
5. Um hash congelado do arquivo do tokenizer e ids de token de referência no CI, para que nada sofra drift entre treino e serving.

Sinalize um vocabulário monolíngue abaixo de 16k como subespecificado e recuse publicar um vocabulário sem a verificação de hash.

## Follow-ups

- **Level 3:** Por que o mix do corpus importa mais que a escolha do algoritmo? Expected: os merges ou os pedaços podados seguem as frequências no texto de treino, então uma escrita rara na amostra recebe poucos pedaços qualquer que seja o algoritmo.
- **Level 4:** O que o tratamento de espaços em branco faz com o código? Expected: indentação é formada por sequências de espaços ou tabs; um pré-tokenizer que mantém sequências de espaços em branco como seus próprios chunks permite que elas virem tokens estáveis em vez de serem coladas na próxima palavra.
- **Level 4:** A equipe quer mudar o vocabulário após seis meses de treino. O que você diz a ela? Expected: os embeddings e todos os pesos foram treinados contra os ids atuais; uma mudança exige um novo treino, razão pela qual a decisão do tokenizer é validada antes do primeiro passo.
- **Level 4:** Como você reporta o tokenizer junto ao modelo? Expected: a tabela de fertilidade por idioma, o tamanho e a cobertura do vocabulário, a lista de tokens especiais e o hash do arquivo.

## Wrong answers

- "Escolha 32k porque modelos anteriores usavam isso." Esse tamanho servia modelos monolíngues abaixo de 1B; um modelo 7B multilíngue de código paga a taxa em todos os idiomas.
- "Defina a cobertura de caracteres como 1.0 por segurança." Cobertura total gasta vocabulário em caracteres vistos uma vez; perto de 0.9995 com fallback em bytes mantém escritas raras sem desperdiçar linhas.
- "Treine em inglês agora e adicione os outros idiomas depois." O vocabulário não pode mudar após o treino sem retreinar; os idiomas precisam estar no corpus do tokenizer desde o início.

## Taught in

A [lição de tokenização por subpalavras](../../../phases/05-nlp-foundations-to-advanced/19-subword-tokenization/) traz a tabela de escolha, a heurística de tamanho, a regra de cobertura e o plano de validação, a [lição de tokenizers](../../../phases/10-llms-from-scratch/01-tokenizers/) faz a aritmética de embeddings e fertilidade, e a [lição de construção de tokenizer](../../../phases/10-llms-from-scratch/02-building-a-tokenizer/) cobre pré-tokenização, contagens de bytes e tokens especiais.
