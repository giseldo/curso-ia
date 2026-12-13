---
id: read-the-rrf-function
title: Leia a função de fusão por rank (RRF)
card: rag
kind: code-reading
level: 2
roles: [applied-ai-engineer, ai-data-engineer]
rounds: [coding, screen]
tags: [rrf, code-reading, hybrid-search]
minutes: 8
lessons: [phases/11-llm-engineering/07-advanced-rag, phases/19-capstone-projects/65-hybrid-retrieval-bm25-dense]
manuals: []
practice: [reciprocal-rank-fusion]
cheatsheet: [rag-production]
related: [rag/rrf-beats-score-sum]
updated: 2026-11-03
---

Leia esta função de fusão da lição de RAG avançado. Explique o `+ 1` no denominador, diga o que a função ignora de propósito e descreva o que acontece com um documento que aparece em apenas uma das listas.

```python
def reciprocal_rank_fusion(ranked_lists, k=60):
    scores = {}
    for ranked_list in ranked_lists:
        for rank, (doc_id, _) in enumerate(ranked_list):
            if doc_id not in scores:
                scores[doc_id] = 0.0
            scores[doc_id] += 1.0 / (k + rank + 1)
    fused = sorted(scores.items(), key=lambda x: x[1], reverse=True)
    return fused
```

## Short answer

`enumerate` começa em zero, então o `+ 1` transforma o índice em um rank que começa em um, e o documento do topo recebe 1/61 como define a fórmula publicada. A função descarta o score que veio com cada documento, porque ranks são a unidade comparável entre retrievers. Um documento presente em uma lista recebe uma contribuição e nenhuma penalidade pela outra, então ele ainda pode ficar bem colocado se ranqueou alto onde apareceu.

## Full answer

### Passo a passo do laço

1. O laço externo visita cada lista ranqueada, por exemplo a lista vetorial e a lista do BM25.
2. O laço interno lê cada entrada como um par e descarta o segundo elemento, o próprio score do retriever.
3. A contribuição para um documento no índice baseado em zero `rank` é `1.0 / (k + rank + 1)`, que é um sobre k mais o rank baseado em um.
4. As contribuições somam por id de documento entre as listas.
5. O resultado é ordenado pela contribuição somada, do maior para o menor.

### O que quem chama faz

A busca híbrida na mesma lição pede a cada retriever três vezes o top k final, funde as duas listas e retorna os primeiros top k do resultado fundido. As listas de candidatos mais profundas deixam um documento que é bom nos dois retrievers chegar à lista final mesmo quando não é o primeiro em nenhum dos dois.

### A versão do capstone

O módulo de busca híbrida inclui uma lista `weights` com um multiplicador por lista ranqueada, aplicada a cada contribuição de rank, e lança um erro quando o número de pesos não bate com o número de listas. Ela também mantém um mapa de id de documento para documento para poder retornar documentos em vez de ids.

### A chave

A fusão roda sobre o id do documento. Dois chunks do mesmo documento são duas chaves. A lição do capstone recomenda deduplicação por documento, porque um termo fora do vocabulário para o BM25 dá zero e o retriever denso ainda retorna ruído; a fusão por documento absorve isso.

## Follow-ups

- **Level 2:** O que muda se você apagar o `+ 1`? Expected: o documento do topo recebe 1/60 em vez de 1/61, a curva desloca um pouco e a constante deixa de bater com a definição publicada.
- **Level 2:** Por que quem chama busca três vezes o k final em cada retriever? Expected: uma lista mais profunda permite que um documento bem ranqueado nos dois retrievers alcance o top k fundido mesmo quando não é o primeiro em nenhum.
- **Level 3:** Como a versão do capstone permite favorecer um retriever? Expected: uma lista de pesos com um multiplicador por lista ranqueada, aplicado à contribuição de rank, com um erro quando os tamanhos diferem.
- **Level 3:** Qual é a chave de fusão, e por que isso importa para chunks? Expected: o id do documento; chunks de um mesmo documento são chaves separadas a menos que você faça deduplicação por documento, o que a lição recomenda.

## Wrong answers

- "A função faz a média dos dois scores." Ela nunca lê os scores; ela soma uma função dos ranks.
- "Um documento ausente de uma lista é penalizado." Ele não recebe contribuição daquela lista, o que não é uma penalidade; ainda pode ranquear em primeiro se foi o primeiro na outra.
- "k é o número de resultados a manter." k é a constante de decaimento no denominador; quem chama fatia a lista fundida até o top k final.

## Taught in

A lição [RAG avançado](../../../phases/11-llm-engineering/07-advanced-rag/) traz esta função e quem a chama, e a lição [recuperação híbrida](../../../phases/19-capstone-projects/65-hybrid-retrieval-bm25-dense/) adiciona os pesos e a recomendação de deduplicação.
