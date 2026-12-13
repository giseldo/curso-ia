---
id: reranker-magic-in-eval
title: O reranker é perfeito offline e piora em produção
card: rag
kind: debug
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [reranking, cross-encoder, eval-leak, rag-eval]
minutes: 8
lessons: [phases/19-capstone-projects/66-reranker-cross-encoder, phases/19-capstone-projects/69-end-to-end-rag-system]
manuals: []
practice: []
cheatsheet: [rag-production, llm-evaluation]
related: [rag/rerank-pool-size, rag/bi-encoder-vs-cross-encoder]
updated: 2026-11-03
---

Um novo reranker cross-encoder eleva o MRR no fixture offline para um valor quase perfeito. Em produção o mesmo reranker deixa o primeiro resultado pior do que o retriever sozinho. Liste as causas que você verifica, em ordem, e diga como cada uma se manifesta.

## Short answer

Verifique os dados de treino primeiro: se os pares de treino rotulados manualmente incluem as queries de eval, a avaliação é um teste de memória e o ganho é falso. Depois verifique a ordem do par em produção, porque um cross-encoder não é simétrico e uma query e um documento invertidos derrubam o recall. Depois verifique o pool de candidatos, porque os candidatos de produção vêm do bi-encoder real, e o recall dele em N limita o que o reranker consegue ver.

## Full answer

### Causa 1: o conjunto de eval vazou para o treino

A lição do reranker alerta que se os pares de treino rotulados manualmente incluírem as queries de eval, o rerank parece mágico. A lição ponta a ponta deixa o ponto concreto: suas 14 triplas de treino lembram as queries de eval, então a demo mantém as queries de eval disjuntas de propósito. Um vazamento aparece como um fixture quase perfeito e um resultado em produção que parece de outro modelo.

### Causa 2: o par está invertido

O score da query seguida do documento não é o score do documento seguido da query. Sempre passe a query primeiro. Uma inversão aparece como um colapso, não um drift, porque todo score é calculado na direção errada.

### Causa 3: o pool não é o pool de produção

Um fixture offline pode entregar ao reranker um pool fabricado que sempre contém o chunk gabarito. Em produção o pool vem do bi-encoder, e o reranker não consegue elevar o recall acima do recall do bi-encoder em N. A correção da lição é fixar o bi-encoder, o cross-encoder e N juntos; uma mudança em qualquer um invalida a avaliação.

### O que registrar para o próximo caso sair mais barato

Registre o score de rank-1 do cross-encoder por query. Um score máximo abaixo de um limiar do corpus marca uma query fora do domínio, e uma mudança na distribuição de scores após um release marca uma regressão antes dos usuários.

## Follow-ups

- **Level 2:** Como você torna o vazamento impossível? Expected: mantenha as queries de eval estritamente fora das triplas de treino, mesmo em um fixture, como a lição ponta a ponta faz.
- **Level 2:** Como um par invertido aparece nos números? Expected: um colapso em vez de um drift, porque todo score é calculado para a direção errada.
- **Level 3:** Por que um pool sintético de candidatos infla o resultado offline? Expected: ele pode conter o chunk gabarito todas as vezes, enquanto o recall do bi-encoder real em N limita o que o reranker vê em produção.
- **Level 3:** Qual número único você registra por query para pegar a próxima regressão? Expected: o score de rank-1 do cross-encoder; um score máximo abaixo de um limiar do corpus marca uma query fora do domínio.

## Wrong answers

- "O modelo de produção é outro build." Verifique os dados e as entradas antes dos pesos; um vazamento e um par invertido se reproduzem com os mesmos pesos.
- "O fixture é pequeno demais para significar algo." O tamanho não cria um vazamento; sobreposição entre queries de treino e de eval sim.
- "Abaixe N em produção para bater com o fixture." Um N menor abaixa o teto de recall e piora o pipeline.

## Taught in

A lição [cross-encoder](../../../phases/19-capstone-projects/66-reranker-cross-encoder/) nomeia o vazamento, a assimetria e o teto do pool, e a lição [RAG ponta a ponta](../../../phases/19-capstone-projects/69-end-to-end-rag-system/) mantém suas triplas de treino disjuntas das queries de eval.
