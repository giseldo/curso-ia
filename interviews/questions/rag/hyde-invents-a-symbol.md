---
id: hyde-invents-a-symbol
title: A passagem inventada piorou a busca de código
card: rag
kind: debug
level: 3
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [hyde, query-rewriting, bm25, hybrid-search]
minutes: 10
lessons: [phases/19-capstone-projects/67-query-rewriting-hyde, phases/19-capstone-projects/65-hybrid-retrieval-bm25-dense]
manuals: []
practice: []
cheatsheet: [rag-production]
related: [rag/pick-the-query-rewriter, rag/error-code-query-misses]
updated: 2026-11-03
---

Você ativou o reescritor de resposta hipotética (HyDE) para um assistente de busca de código. Perguntas sobre um subsistema pioraram: o documento gabarito, que antes ficava no rank 2, agora cai para fora do top 10 no lado lexical. As passagens hipotéticas parecem bem escritas. O que aconteceu e o que você muda?

## Short answer

O modelo escreveu um nome de função que não existe no índice. O símbolo real que carregava a correspondência lexical sumiu da query reescrita, o resto da passagem é prosa genérica que pontua em muitos documentos, e o lado denso retorna um vizinho plausível para o token inventado. Limite a passagem hipotética a duas ou três frases, reduza o peso do BM25 na fusão para queries reescritas e roteie queries que já contêm um símbolo literal para fora do reescritor.

## Full answer

### Por que o reescritor existe

As palavras do usuário e as palavras do corpus diferem. O reescritor pede ao modelo para escrever a passagem que responderia à pergunta, na voz da documentação, e gera o embedding dessa passagem em vez da query. A passagem é falsa como fato, porque o modelo não conhece seu corpus, e tudo bem para o lado denso: o retriever se importa com distribuição de tokens, não com verdade.

### Por que quebrou aqui

Busca de código é o pior caso para esse truque. O modelo inventa identificadores com confiança. No lado lexical, o nome inventado substitui o símbolo real, então o único termo raro que teria pontuado alto no documento certo está ausente, e a prosa genérica ao redor espalha o score por muitos documentos. No lado denso, um token que não está em nenhum documento ainda ganha um vetor de aparência plausível, então o retriever retorna vizinhos que parecem certos e estão errados. A fusão absorve isso apenas quando o lado lexical vota corretamente, e aqui ele não faz mais isso.

### As correções, em ordem

1. Limite a passagem hipotética a duas ou três frases. Passagens mais longas acumulam mais tokens de ruído; passagens curtas demais perdem o sinal lexical que o truque precisa.
2. Dê peso menor à lista do BM25 na fusão quando a query foi reescrita, como a lição recomenda.
3. Escolha a estratégia por query. A heurística da lição envia paráfrases cheias de jargão para a resposta hipotética; uma query que já carrega o símbolo exato é uma query literal, e o retriever lexical a resolve no rank 1 sem ajuda.
4. Comprove. Fatie a avaliação por classe de query e compare o recall com e sem o reescritor para cada fatia. Mantenha ligado apenas onde ele eleva o recall.

## Follow-ups

- **Level 3:** Por que uma passagem hipotética mais longa piora o resultado? Expected: ela acumula mais tokens que pontuam em muitos documentos; a lição limita a duas ou três frases.
- **Level 3:** Quais queries devem pular o reescritor? Expected: queries que já contêm um símbolo literal, porque o retriever lexical as ranqueia em primeiro sem ajuda.
- **Level 4:** Como você comprova a correção em vez de argumentar? Expected: fatie a avaliação por classe de query, compare o recall por fatia com e sem o reescritor e ative-o apenas nas fatias onde ele ajuda.
- **Level 4:** Por que o lado denso não salva a query? Expected: o token inventado ainda ganha um vetor plausível, então o retriever denso retorna vizinhos errados que parecem certos; a fusão só corrige isso quando o lado lexical vota corretamente.

## Wrong answers

- "Diga ao modelo para não inventar nomes." Ele não tem como saber quais nomes existem no seu corpus; a lição diz que a passagem é falsa como fato por design.
- "Desligue o reescritor em tudo." Ele vence em queries cujo fraseado não bate com o corpus; roteie por classe de query em vez disso.
- "Aumente o peso do BM25 para recuperar o sinal lexical." O sinal lexical é a parte que o token inventado quebrou; a lição diminui o peso do BM25 para a query reescrita.

## Taught in

A lição [reescrita de queries](../../../phases/19-capstone-projects/67-query-rewriting-hyde/) nomeia a falha do identificador inventado e suas duas correções, e a lição [recuperação híbrida](../../../phases/19-capstone-projects/65-hybrid-retrieval-bm25-dense/) explica o que cada retriever faz com um token fora do vocabulário.
