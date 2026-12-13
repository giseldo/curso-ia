---
id: bm25-idf-plus-one
title: Leia as quatro linhas que pontuam um termo no BM25
card: rag
kind: code-reading
level: 3
roles: [applied-ai-engineer, ai-data-engineer]
rounds: [coding, ml-depth]
tags: [bm25, code-reading, idf, lexical]
minutes: 10
lessons: [phases/11-llm-engineering/07-advanced-rag, phases/19-capstone-projects/65-hybrid-retrieval-bm25-dense]
manuals: []
practice: [bm25]
cheatsheet: [rag-production]
related: [rag/error-code-query-misses, rag/rrf-beats-score-sum]
updated: 2026-11-03
---

Leia estas quatro linhas de um scorer BM25 da lição de recuperação avançada. Explique o `+ 1` dentro do logaritmo, diga o que `k1` e `b` controlam e descreva o que acontece com um termo que aparece em mais da metade dos documentos.

```python
idf = math.log((self.n_docs - df + 0.5) / (df + 0.5) + 1)
numerator = tf * (self.k1 + 1)
denominator = tf + self.k1 * (1 - self.b + self.b * doc_len / self.avg_dl)
score += idf * numerator / denominator
```

## Short answer

O `+ 1` dentro do log é a frequência inversa de documentos suavizada (smoothed IDF): sem ele, um termo presente na maioria dos documentos recebe peso negativo, e com ele o peso permanece positivo. `k1` define o quão rápido ocorrências repetidas param de adicionar score, e `b` define o quanto um documento longo é penalizado. Um termo que está na maioria dos documentos recebe um peso próximo de zero, que é o tratamento correto para uma stop word.

## Full answer

### A frequência inversa de documentos (IDF)

A razão dentro do log é o número de documentos sem o termo, mais meio, dividido pelo número de documentos com o termo, mais meio. Quando menos documentos contêm o termo do que não contêm, a razão é maior que um e o log é positivo. Quando o termo cruza a linha da metade do corpus, a razão cai abaixo de um e o log sozinho fica negativo. O `+ 1` mantém o valor positivo. A lição do projeto capstone observa que isso importa para stop words, que aparecem na maioria dos documentos, e em corpora pequenos onde um termo comum pode cruzar essa linha.

### Saturação de frequência do termo

O fator de frequência do termo é `tf * (k1 + 1)` sobre `tf + k1 * (...)`. Conforme `tf` cresce, o fator se aproxima de `k1 + 1`, então um documento que repete um termo 50 vezes não é 50 vezes mais relevante do que um que o tem uma vez. A lição de RAG avançado usa `k1` padrão igual a 1.2; a lição do capstone usa 1.5 e chama esse valor de recomendação publicada, com o conselho de não mexer nele sem um benchmark.

### Normalização por tamanho

`b` escala o termo de comprimento. Com `b` igual a zero, o tamanho do documento é ignorado. Com `b` igual a um, a penalidade de tamanho é total. Ambas as lições usam 0.75 por padrão: documentos mais longos são penalizados, mas não linearmente.

### Pesos de campo

O capstone implementa peso por campo como um multiplicador na contagem de termos no momento da indexação, por exemplo repetindo o nome do símbolo acima do corpo. O código de pontuação permanece o mesmo.

## Follow-ups

- **Level 3:** Qual é o peso de um termo que aparece em todos os documentos? Expected: df é igual à contagem de documentos, a razão dentro do log fica perto de zero, o log de cerca de um fica perto de zero, então o termo quase não soma nada.
- **Level 3:** Um documento repete um termo da query 50 vezes. Como o score dele se compara com uma ocorrência? Expected: não é 50 vezes maior; o fator de frequência do termo satura em direção a k1 mais 1.
- **Level 4:** Quando você ajustaria `b`? Expected: para cima quando documentos longos realmente dizem menos por palavra, e para baixo em direção a zero quando o tamanho do documento não tem relação com o tópico.
- **Level 4:** As duas lições usam padrões diferentes para `k1`. O que você faz? Expected: mantenha o padrão publicado a menos que um benchmark no seu próprio corpus diga o contrário, e ajuste k1 e b rodando novamente o harness de eval em vez de ir pela intuição.

## Wrong answers

- "O +1 evita um logaritmo de zero." A razão nunca é zero por causa do meio no numerador; o +1 evita que o peso fique negativo quando o termo passa da metade do corpus.
- "k1 é o número de resultados a manter." k1 é a constante de saturação de frequência do termo.
- "Um b maior favorece documentos longos." Um b maior penaliza mais o comprimento; b igual a zero ignora o comprimento.

## Taught in

A lição [RAG avançado](../../../phases/11-llm-engineering/07-advanced-rag/) traz este scorer, e a lição [recuperação híbrida](../../../phases/19-capstone-projects/65-hybrid-retrieval-bm25-dense/) explica o IDF suavizado, os valores padrão e os pesos por campo.
