---
id: bi-encoder-vs-cross-encoder
title: O modelo retriever e o modelo reranker
card: rag
kind: concept
level: 1
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, ai-developer-relations-engineer]
rounds: [screen, ml-depth]
tags: [reranking, cross-encoder, bi-encoder, latency]
minutes: 6
lessons: [phases/19-capstone-projects/66-reranker-cross-encoder, phases/11-llm-engineering/07-advanced-rag]
manuals: []
practice: []
cheatsheet: [rag-production]
related: [rag/rerank-pool-size, rag/cross-encoder-passes-per-query]
updated: 2026-11-03
---

Um pipeline de recuperação usa um modelo para encontrar chunks candidatos e um segundo modelo para ordená-los. Explique o que cada modelo vê como entrada e por que o segundo modelo não roda sobre todo o corpus.

## Short answer

Um bi-encoder gera o embedding da query e de cada documento separadamente e compara os vetores, então cada vetor de documento é calculado uma única vez no momento da indexação. Um cross-encoder lê a query e um documento juntos como uma única sequência e gera um score de relevância, permitindo que ele veja como os dois textos interagem. Esse score custa um forward pass para cada par, por isso o cross-encoder roda apenas sobre uma lista curta de candidatos.

## Full answer

### Formato de entrada

O bi-encoder mapeia um texto para um vetor. O vetor da query e os vetores dos documentos vivem no mesmo espaço, e o ranqueamento é o cosseno entre eles. Os dois encodings nunca se veem, então o modelo precisa comprimir tudo o que é útil sobre um documento em um único vetor sem saber qual será a pergunta.

O cross-encoder recebe `[CLS] query_tokens [SEP] document_tokens [SEP]` como uma única sequência. A atenção roda ao longo da junção, então cada token do documento pode atender a cada token da query. A saída na primeira posição vai para uma cabeça linear que produz um único número.

### Custo

O bi-encoder faz o embedding uma vez e responde a queries para sempre. O cross-encoder roda uma vez por par. Em um corpus de 10 milhões de documentos, isso dá 10 milhões de forward passes para uma única query, o que nenhum orçamento de requisição comporta. A lição de RAG avançado estima a diferença entre 100 e 1000 vezes mais lento que um bi-encoder.

### Estágios

Recupere os top N com o modelo barato e depois faça o rerank de N para K com o modelo caro. N é pequeno, de 50 a 200. A qualidade final é a do cross-encoder, limitada pelo recall do primeiro estágio em N. Um N baixo limita a qualidade, não apenas a latência.

O ponto ideal de produção é um cross-encoder com cerca de 22M de parâmetros. Rerankers maiores ficam restritos a trabalho offline ou a um K muito pequeno.

## Follow-ups

- **Level 1:** Qual das duas saídas você consegue calcular antes de qualquer query chegar? Expected: os vetores de documentos do bi-encoder; o score de um cross-encoder depende da query.
- **Level 2:** O que limita a qualidade do pipeline em dois estágios? Expected: o recall do primeiro estágio em N, porque o reranker só consegue reordenar o que o retriever retornou.
- **Level 2:** A ordem dos dois textos no par importa? Expected: sim, o cross-encoder não é simétrico; passe a query primeiro, ou o recall despenca.
- **Level 3:** Uma equipe promete um p95 abaixo de 100 ms com um reranker de 22M parâmetros. O que você planeja primeiro? Expected: memória, porque os pesos ocupam 88 MB em float32, e batching, porque pontuar os N candidatos um por um multiplica a latência por N.

## Wrong answers

- "O cross-encoder é um modelo de embedding melhor." Ele não produz um embedding; ele produz um único score para uma query e um documento.
- "Rode o cross-encoder em todos os chunks para ter a melhor qualidade." Em um corpus de 10 milhões de documentos, isso dá 10 milhões de forward passes por query.
- "Um reranker maior sempre vence." A classe de 22M parâmetros é o ponto de produção; modelos maiores perdem mais latência do que ganham qualidade e ficam para reranking offline ou um K muito pequeno.

## Taught in

A lição [cross-encoder](../../../phases/19-capstone-projects/66-reranker-cross-encoder/) constrói o pipeline em dois estágios, e a lição [RAG avançado](../../../phases/11-llm-engineering/07-advanced-rag/) mostra a diferença de custo.
