---
id: cross-encoder-passes-per-query
title: Conte o trabalho de um reranker no índice inteiro
card: rag
kind: estimate
level: 2
roles: [applied-ai-engineer, ai-data-engineer, forward-deployed-ai-engineer]
rounds: [screen, system-design]
tags: [reranking, cross-encoder, estimate, latency]
minutes: 8
lessons: [phases/19-capstone-projects/66-reranker-cross-encoder, phases/11-llm-engineering/07-advanced-rag]
manuals: []
practice: []
cheatsheet: [rag-production]
related: [rag/bi-encoder-vs-cross-encoder, rag/rerank-pool-size]
updated: 2026-11-03
---

Uma proposta substitui o retriever vetorial por um cross-encoder que pontua cada chunk em uma base de 10 milhões de chunks, para que nada nunca seja perdido. Estime o trabalho para uma pergunta e diga o que você propõe no lugar.

## Short answer

Um forward pass por chunk significa 10 milhões de forward passes para uma pergunta, o que nenhum orçamento de requisição comporta. Mantenha um bi-encoder para o primeiro estágio, porque seus vetores de documentos são calculados uma vez na indexação, e rode o cross-encoder em um pool de 50 a 200 candidatos. A lição de RAG avançado coloca o custo por par em 100 a 1000 vezes uma comparação de bi-encoder.

## Full answer

### A contagem

| Estágio | Trabalho na indexação | Trabalho por query |
|---|---|---|
| Bi-encoder | um embedding por chunk, armazenado | um embedding da query, depois uma comparação vetorial por chunk |
| Cross-encoder | nada pode ser armazenado, o score depende da query | um forward pass por par, logo um por chunk no pool |

Com o cross-encoder sobre todo o índice, o pool é o índice. Um índice de 10 milhões de chunks significa 10 milhões de passes para uma pergunta.

### O formato em estágios

Recupere um conjunto maior de candidatos com o estágio barato, por exemplo os top 50 da busca híbrida, e faça o rerank com o cross-encoder até os top 5 finais. O modelo caro roda 50 vezes em vez de 10 milhões, e seu ganho cai onde importa, na ordenação final.

### Mais dois números para planejar

- Um cross-encoder de produção com cerca de 22M de parâmetros ocupa 88 MB em float32. Carregue-o uma vez e mantenha-o residente.
- Rode os N candidatos como um único batch. Pontuados um de cada vez, a latência multiplica por N.

## Follow-ups

- **Level 2:** Qual parte do custo do bi-encoder é paga uma única vez? Expected: os embeddings dos documentos, na indexação; uma query paga por um embedding e pelas comparações.
- **Level 2:** Por que o modelo caro se paga nos top 50? Expected: 50 passes cabem no orçamento de uma requisição e o ganho se concentra na ordem final dos candidatos.
- **Level 3:** O índice dobra de tamanho. Qual estágio cresce em custo por query? Expected: o primeiro estágio, porque ele compara contra cada chunk; o reranker continua em N passes enquanto N for fixo.
- **Level 3:** Nessa escala, o primeiro estágio em si não é uma varredura por força bruta. O que ele usa e o que isso custa? Expected: um índice de vizinhos mais próximos aproximados (ANN), que troca um pouco de recall por velocidade; a lição de RAG avançado observa que em 2 milhões de chunks o erro pode empurrar um chunk relevante para fora do top k.

## Wrong answers

- "Pontue tudo, GPUs são rápidas." 10 milhões de passes por pergunta não é uma latência que o usuário espera, e o modelo da lição consome 88 MB antes de qualquer batch.
- "Pré-calcule o score do cross-encoder para cada chunk." O score depende da query, então não há nada para pré-calcular.
- "Use um cross-encoder menor no corpus inteiro." Rerankers menores perdem qualidade mais rápido do que economizam latência, e a contagem de passes continua a mesma.

## Taught in

A lição [cross-encoder](../../../phases/19-capstone-projects/66-reranker-cross-encoder/) conta os passes e dimensiona o modelo, e a lição [RAG avançado](../../../phases/11-llm-engineering/07-advanced-rag/) traz a diferença de custo e o funil de top 50 para top 5.
