---
id: filter-before-search
title: Filtragem prévia na busca vetorial
card: rag
kind: design
level: 2
roles: [applied-ai-engineer, forward-deployed-ai-engineer, ai-data-engineer]
rounds: [system-design, design-review]
tags: [metadata-filtering, access-control, hybrid-search, pre-filter]
minutes: 8
lessons: [phases/11-llm-engineering/07-advanced-rag, phases/19-capstone-projects/08-production-rag-chatbot]
manuals: []
practice: []
cheatsheet: [rag-production]
related: [rag/jurisdiction-leak-in-shared-index, rag/design-rag-over-company-docs]
updated: 2026-11-03
---

Uma pergunta questiona o que mudou na política de segurança no mês passado. Sua busca vetorial retorna um documento de segurança de dois anos atrás porque ele é semanticamente próximo. Projete a etapa de recuperação para que isso não possa acontecer, e diga o que mais esse mesmo mecanismo garante em uma implantação regulada.

## Short answer

Armazene metadados com cada chunk, como a fonte, a data de criação, a categoria, o autor e a versão, e filtre por eles antes de a busca por similaridade rodar. Para essa pergunta o filtro é a categoria segurança e os últimos 30 dias, para que o documento antigo nunca seja um candidato. Sob regulação o mesmo pré-filtro carrega rótulos de papel e tags de jurisdição, para que um usuário só recupere chunks que tem permissão para ver.

## Full answer

### Pré-filtro, não pós-filtro

Um filtro depois que o top k volta pode não deixar nada: se cada vaga no top k foi para documentos antigos, o documento certo nunca teve chance. Um filtro aplicado antes da busca encolhe o espaço sobre o qual a busca por similaridade roda, o que a lição de RAG avançado chama de crítico para performance em escala, e um documento excluído não pode ocupar uma vaga. Bancos vetoriais oferecem suporte a isso aplicando o filtro de atributos previamente à busca.

### O que armazenar

| Campo | Usado para |
|---|---|
| Documento fonte | citações e deduplicação por documento |
| Data de criação e versão | janelas de tempo e controle de documentos obsoletos |
| Categoria | escopo, como segurança ou faturamento |
| Autor | proveniência |
| Rótulo de papel | quem pode ver o chunk |
| Tag de jurisdição | a qual escopo regulatório o chunk pertence |

### O pipeline regulado

O capstone de produção ordena o lado de consulta assim: filtra por papel e jurisdição primeiro, depois recuperação densa e BM25 em paralelo, depois fusão por rank, depois os top 20 para o reranker, depois os top 5 para o gerador. Os rótulos são produzidos na ingestão, ao lado dos resumos dos chunks, para que nada a jusante precise adivinhá-los.

### Comprove

Controle de acesso que não é testado é uma esperança. O capstone roda um red team pré-lançamento com sondas de vazamento entre jurisdições, e seu exercício constrói uma segunda fatia do corpus sob outra jurisdição e roda uma sonda de 20 perguntas entre jurisdições, pontuada como aprovado ou reprovado.

## Follow-ups

- **Level 2:** Por que filtrar antes da busca e não depois? Expected: o espaço de busca encolhe, o que ajuda em escala, e um documento excluído nunca consegue ocupar uma vaga no top k.
- **Level 2:** Quais campos você armazena com cada chunk? Expected: fonte, data, categoria, autor e versão, além de rótulos de papel e jurisdição em um ambiente regulado.
- **Level 3:** Como você testa que o filtro de papel se sustenta? Expected: um conjunto de sondas de perguntas entre jurisdições, que o capstone roda como uma verificação de 20 perguntas pontuada como aprovado ou reprovado.
- **Level 3:** Onde fica o filtro em relação ao reranker e ao gerador? Expected: antes da recuperação; o capstone filtra, depois roda recuperação híbrida, depois o reranker recebe os top 20 e o gerador recebe os top 5.

## Wrong answers

- "Coloque a data no texto da query para que o embedding a reflita." Um embedding não impõe uma data; um documento antigo semanticamente próximo ainda pontua alto.
- "Filtre os resultados depois que o top k voltar." Se o top k for todo de documentos antigos, o filtro não deixa nada, e o certo nunca teve chance.
- "Diga ao modelo para não usar documentos de outra jurisdição." Controle de acesso pertence à recuperação, antes que o texto chegue ao prompt.

## Taught in

A lição [RAG avançado](../../../phases/11-llm-engineering/07-advanced-rag/) explica pré-filtragem de metadados, e o capstone [RAG em produção](../../../phases/19-capstone-projects/08-production-rag-chatbot/) aplica os filtros de acesso antes da recuperação e os testa no red team.
