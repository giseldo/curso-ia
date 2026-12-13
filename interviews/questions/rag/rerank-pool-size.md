---
id: rerank-pool-size
title: Escolha quantos candidatos o reranker pontua
card: rag
kind: tradeoff
level: 3
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, ml-depth]
tags: [reranking, cross-encoder, latency, recall]
minutes: 10
lessons: [phases/19-capstone-projects/66-reranker-cross-encoder]
manuals: []
practice: []
cheatsheet: [rag-production]
related: [rag/bi-encoder-vs-cross-encoder, rag/cross-encoder-passes-per-query]
updated: 2026-11-03
---

Você adiciona um cross-encoder atrás de um retriever híbrido. O prompt recebe K chunks. A equipe quer uma regra para N, o número de candidatos que o reranker pontua, e um engenheiro propõe um N pequeno para proteger a meta de latência. Como você escolhe N, e o que você recusa?

## Short answer

Escolha N olhando juntos a curva de recall da saída pós-rerank e o orçamento de latência. Faça uma varredura de N em um conjunto retido de queries; o ganho satura em um joelho por volta de 20 a 50 candidatos, e depois dele cada candidato extra custa um forward pass à toa. Mantenha N pelo menos três vezes K, porque o reranker só consegue promover um chunk que o retriever colocou no pool.

## Full answer

### O único ajuste

O pipeline de dois estágios tem um botão. O bi-encoder retorna N candidatos, o cross-encoder pontua cada par e mantém K. A lição mostra o formato da curva com valores ilustrativos: o recall at 1 sobe de N igual a 5 para N igual a 20, sobe menos até N igual a 50 e não muda em N igual a 100. Os valores não são medições do fixture; o joelho é real.

### O teto

O cross-encoder não consegue elevar o recall acima do recall do bi-encoder em N. Um N baixo limita a qualidade, não apenas a latência. Se N for igual a K, o reranker consegue reordenar os K candidatos mas não consegue trazer nenhum novo, então o recall at K não pode se mover e o ganho parece zero.

### O lado do custo

- Agrupe os N pares em um único forward pass em batch. Pontuados um por um, a latência multiplica por N.
- Planeje a memória. Um cross-encoder de 22M parâmetros ocupa 88 MB em float32 antes de qualquer batch.
- Faça cache da saída do reranker pelo hash da query e do id do documento. Um corpus estável faz rerank do mesmo jeito, então acertos compram um corte gratuito de latência.

### Fixe os três juntos

O bi-encoder, o cross-encoder e N formam uma escolha única. Uma mudança em qualquer um deles invalida a avaliação, então a varredura roda novamente após uma troca de modelo.

## Follow-ups

- **Level 3:** Por que a curva achata? Expected: depois do joelho os candidatos extras raramente são relevantes, então o reranker não tem mais nada para promover enquanto cada um ainda custa um forward pass.
- **Level 3:** Você corta N de 50 para 10 para economizar latência. O que mais se move? Expected: o teto de recall, porque o reranker não consegue ver um chunk fora do pool; rode a avaliação de novo em vez de assumir.
- **Level 4:** O embedder foi atualizado. O N escolhido ainda é válido? Expected: não; um novo bi-encoder muda o recall em N, então a varredura precisa rodar novamente antes do release.
- **Level 4:** Como você recupera a latência sem diminuir N? Expected: um forward pass em batch para os N pares, e um cache indexado pela query e pelo id do documento.

## Wrong answers

- "Defina N igual a K para ganhar tempo." Assim o reranker só consegue reordenar os K chunks e nunca traz um novo, então o recall at K não pode se mover.
- "Quanto maior N, melhor." Depois do joelho o ganho satura e cada candidato extra custa um forward pass.
- "Escolha N uma vez e mantenha." N é fixado junto com os dois modelos; uma mudança em qualquer um invalida a escolha.

## Taught in

A lição [cross-encoder](../../../phases/19-capstone-projects/66-reranker-cross-encoder/) traz a curva de latência contra qualidade, a regra de três vezes K e as notas de batching e memória.
