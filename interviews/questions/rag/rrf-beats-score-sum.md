---
id: rrf-beats-score-sum
title: Por que busca híbrida funde ranks e não scores
card: rag
kind: concept
level: 2
roles: [applied-ai-engineer, ai-data-engineer, ai-developer-relations-engineer]
rounds: [screen, ml-depth]
tags: [rrf, hybrid-search, rank-fusion, bm25]
minutes: 8
lessons: [phases/19-capstone-projects/65-hybrid-retrieval-bm25-dense, phases/11-llm-engineering/07-advanced-rag]
manuals: []
practice: [reciprocal-rank-fusion]
cheatsheet: [rag-production]
related: [rag/read-the-rrf-function, rag/error-code-query-misses]
updated: 2026-11-03
---

Você tem uma lista ranqueada do BM25 e uma lista ranqueada vetorial para a mesma query. Um engenheiro propõe mesclá-las como alpha vezes o score do BM25 mais um menos alpha vezes o cosseno. O que há de errado nisso, e o que você faz no lugar?

## Short answer

Scores do BM25 não têm limite superior e mudam com o corpus, enquanto um cosseno fica entre -1 e 1, então uma soma ponderada precisa de um novo alpha toda vez que você reindexa. A fusão recíproca por rank (RRF) mescla por rank no lugar: cada documento recebe a soma, sobre as listas, de um sobre k mais seu rank, com k igual a 60. Ranks são comparáveis entre os dois retrievers, então nada precisa ser calibrado.

## Full answer

### A fórmula e um caso resolvido

Um documento no rank 1 na lista vetorial e rank 5 na lista do BM25 recebe 1/(60+1) + 1/(60+5) = 0.0164 + 0.0154 = 0.0318. Um documento no rank 3 e rank 2 recebe 1/(60+3) + 1/(60+2) = 0.0159 + 0.0161 = 0.0320. O segundo documento vence por um fio: um documento que é bom em ambas as listas supera um que é o primeiro em uma lista e fundo na outra.

### O que k faz

Com k igual a 60, o rank 1 contribui com 1/61 e o rank 10 contribui com 1/70. A contribuição decai devagar, então candidatos mais profundos ainda votam. Um k menor deixa os resultados do topo dominarem. Um k maior achata a curva.

### Por que ranks e não scores

Uma combinação linear de scores precisa de um alpha ajustado por corpus, e quebra a cada reindexação porque a dispersão dos scores do BM25 se move. Ranks não têm escala. A lição do capstone observa que a baseline baseada em rank superou a combinação ponderada de pontuações em toda trilha pública do TREC desde 2010, e que os motores de busca em produção que documentam busca híbrida chegaram à mesma conclusão.

### Um ajuste que mantém o método honesto

Se você tem evidência de que um retriever supera o outro nos seus dados, multiplique a contribuição de rank dele por um peso. O formato do decaimento por rank permanece e o método continua livre de escala.

## Follow-ups

- **Level 2:** O que a constante k controla? Expected: o quão rápido a contribuição decai com o rank; em 60, o rank 1 dá 1/61 e o rank 10 dá 1/70, então candidatos mais fundos ainda contam.
- **Level 2:** Quando você diminuiria k? Expected: quando o resultado do topo de cada lista deve dominar a ordem fundida.
- **Level 3:** Você sabe que o BM25 é melhor no seu corpus. Como expressa isso? Expected: um peso por lista que multiplica a contribuição de rank da lista do BM25; o formato de decaimento e a propriedade livre de escala sobrevivem.
- **Level 3:** Por que o método por rank sobrevive a uma reindexação quando a soma ponderada não sobrevive? Expected: ranks mantêm seu significado quando o corpus muda, enquanto scores do BM25 e sua dispersão se movem, então o alpha ajustado não serve mais.

## Wrong answers

- "Normalize ambos os scores para um intervalo de zero a um e some." As duas distribuições ainda diferem por query e por corpus, então o equilíbrio ajustado sofre drift após uma reindexação.
- "Pegue o documento com o maior score em qualquer uma das listas." Um score ilimitado do BM25 então domina toda query; ranks são a unidade comparável.
- "Fusão é só um desempate entre as duas listas." Na demo ela decide o resultado do topo em todas as classes de query; um documento bom nas duas listas supera um que está no topo de apenas uma.

## Taught in

A lição [recuperação híbrida](../../../phases/19-capstone-projects/65-hybrid-retrieval-bm25-dense/) traz a fórmula publicada, o papel de k e o argumento contra interpolação de scores, e a lição [RAG avançado](../../../phases/11-llm-engineering/07-advanced-rag/) resolve o exemplo dos dois documentos.
