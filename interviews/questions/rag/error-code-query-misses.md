---
id: error-code-query-misses
title: Busca vetorial erra o artigo com o código de erro exato
card: rag
kind: debug
level: 2
roles: [applied-ai-engineer, forward-deployed-ai-engineer, ai-data-engineer]
rounds: [debugging, ml-depth]
tags: [hybrid-search, bm25, rrf, lexical]
minutes: 8
lessons: [phases/11-llm-engineering/07-advanced-rag, phases/19-capstone-projects/65-hybrid-retrieval-bm25-dense]
manuals: []
practice: [bm25, reciprocal-rank-fusion]
cheatsheet: [rag-production]
related: [rag/rrf-beats-score-sum, rag/read-the-rrf-function]
updated: 2026-11-03
---

Agentes de suporte buscam na base de conhecimento com o código de erro exato de um chamado, como E-4021. A busca vetorial retorna artigos sobre tratamento de erros em geral e perde o único artigo que contém esse código. O que está acontecendo e o que você adiciona?

## Short answer

O modelo de embedding trata um código raro como ruído, então o vetor da query cai perto de artigos sobre erros em geral e não perto da única correspondência exata. Adicione um índice lexical com BM25 ao lado do índice vetorial, rode ambos para toda query e mescle as duas listas ranqueadas com reciprocal rank fusion. O token exato vence no BM25, e a lista fundida coloca esse artigo em primeiro.

## Full answer

### Dois retrievers, duas forças

A busca semântica entende significado. "Como cancelo minha assinatura" casa com "passos para encerrar seu plano" sem nenhuma palavra compartilhada. Ela perde correspondências exatas, porque um código como E-4021 não carrega significado para o modelo gerar embedding.

A busca lexical faz o oposto. O BM25 pontua um documento somando, sobre os termos da query, um fator de frequência inversa de documentos vezes um fator de frequência de termo saturante com correção de tamanho. Um termo que aparece em poucos documentos pesa mais, então um código raro é exatamente onde o BM25 brilha. Ele falha quando a query e o documento não compartilham palavras.

### Busca híbrida

Rode ambos os retrievers em paralelo e faça a fusão por rank: cada documento recebe a soma de um sobre k mais o seu rank em cada lista, com k igual a 60. A demo do capstone mostra os três casos. A query de símbolo literal fica no rank 1 do BM25 e rank 4 do denso, e na fusão vai para o rank 1. A query parafraseada fica no rank 6 do BM25 e rank 1 do denso, e na fusão vai para o rank 1. A fusão vence nas duas classes de query, então a correção para o código de erro não prejudica as queries parafraseadas.

### Dois detalhes que importam

- **Peso por campo.** Se os códigos vivem em um campo de título ou símbolo, repita esses tokens na indexação para que uma correspondência no título conte mais que no corpo. A matemática continua a mesma.
- **Códigos fora do vocabulário.** Um código presente no chamado e ausente de todos os artigos recebe zero do BM25, porque sua frequência em documentos é zero, enquanto o lado denso ainda retorna vizinhos aparentemente plausíveis. Remova duplicatas por documento para que o lado lexical vazio não adicione contribuições de rank espúrias. A fusão por rank ainda pontua os documentos que só o lado denso retorna, então eles ficam na lista fundida e podem ranquear em primeiro. Verifique se algum artigo recuperado contém o código e, quando nenhum contiver, diga que nenhum artigo recuperado contém o código em vez de responder com base nos vizinhos.

## Follow-ups

- **Level 2:** Por que o BM25 dá tanto peso a um código raro? Expected: o fator de frequência inversa de documentos; um termo em poucos documentos pontua alto e um termo na maioria dos documentos pontua baixo.
- **Level 2:** O código está no chamado, mas não está em nenhum artigo. O que cada retriever retorna? Expected: o BM25 não contribui nada para esse termo, e o retriever denso ainda retorna vizinhos que parecem plausíveis e estão errados, e a fusão os mantém; verifique se algum artigo recuperado contém o código e, quando nenhum contiver, diga que nenhum artigo recuperado o contém.
- **Level 3:** O que acontece com perguntas parafraseadas após adicionar o índice lexical? Expected: elas continuam vencendo, porque a fusão é baseada em rank; na demo a query parafraseada ficou no rank 6 do BM25 e rank 1 do denso e fundiu para o rank 1.
- **Level 3:** Os códigos ficam em um título curto enquanto o corpo é prosa longa. O que você ajusta? Expected: peso por campo, que repete os tokens do título na indexação para que uma correspondência no título conte mais.

## Wrong answers

- "Troque para um modelo de embedding melhor." Um código raro não tem significado para aprender; a correção é um sinal lexical ao lado do semântico.
- "Abaixe o limiar de similaridade para voltarem mais artigos." Mais vizinhos sobre o tópico errado não incluem a única correspondência exata.
- "Substitua a busca vetorial por BM25." Aí as queries que não compartilham palavras com o artigo falham; rode ambos e faça a fusão.

## Taught in

A lição [RAG avançado](../../../phases/11-llm-engineering/07-advanced-rag/) contrasta os dois retrievers, e a lição [recuperação híbrida](../../../phases/19-capstone-projects/65-hybrid-retrieval-bm25-dense/) mostra as três classes de query, peso por campo e o caso fora do vocabulário.
