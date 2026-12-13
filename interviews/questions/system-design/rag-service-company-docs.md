---
id: rag-service-company-docs
title: Busca com citações em dez repositórios de código
card: system-design
kind: design
level: 3
roles: [applied-ai-engineer, forward-deployed-ai-engineer, ai-data-engineer, agentic-ai-engineer]
rounds: [system-design]
tags: [rag, hybrid-retrieval, reranking, citations, incremental-indexing]
minutes: 25
lessons: [phases/19-capstone-projects/02-rag-over-codebase, phases/11-llm-engineering/13-production-app]
manuals: []
practice: []
cheatsheet: [rag-production, rag]
related: [system-design/batched-inference-api-budget, system-design/eval-platform-ship-gate]
updated: 2026-11-03
---

Uma organização de engenharia quer fazer perguntas sobre 10 repositórios com cerca de 2M linhas de código e obter respostas que citem arquivo e linha. O índice precisa se manter atualizado a cada push. Projete a ingestão, a recuperação, a etapa de resposta, o caminho de atualização e a avaliação, com os orçamentos com os quais você se comprometeria.

## Short answer

Faça parse de cada arquivo em nós de função e classe e divida em chunks nessas fronteiras, dê a cada chunk um embedding denso, termos esparsos e um resumo de uma frase, e armazene um grafo de imports e chamadas entre chunks. Uma consulta roda busca densa e esparsa em paralelo, mescla e deduplica, reordena os top 50 com um cross-encoder para manter 10 e entrega esses para um modelo de contexto longo que precisa citar cada afirmação por arquivo e linha; afirmações sem citação são descartadas. Um push dispara um diff em nível de símbolo para que apenas chunks alterados sejam re-embeddados, com orçamento abaixo de 60 segundos para um push de 50 arquivos. A qualidade é medida em 100 perguntas rotuladas entre repositórios com MRR@10, nDCG@10, fidelidade de citação e latência p50 e p99.

## Full answer

### Ingestão

- Um webhook de push inicia um worker que coleta os arquivos alterados.
- Um parser com gramáticas para as linguagens da frota extrai nós de função e classe com seu trecho completo de código-fonte. Chunks seguem fronteiras de nós, não janelas fixas de tokens.
- Cada chunk ganha três representações: um embedding denso de código, termos esparsos em um índice ponderado por campo com nomes de símbolos com peso 4, corpos 1 e resumos 2, e um resumo de uma frase escrito por um modelo pequeno com o preâmbulo de sistema em cache.
- Um grafo de símbolos registra imports, chamadas e herança entre arquivos e repositórios, usado em tempo de consulta para expandir a recuperação além das fronteiras de um repositório.

O resumo é a terceira modalidade recuperável: um usuário pergunta como algo é autorizado, o código diz `check_permission` e o resumo diz autorização.

### Recuperação e resposta

1. Dispare busca densa e esparsa em paralelo, deduplicando por repositório, caminho e símbolo.
2. Reordene os top 50 com um cross-encoder e mantenha os top 10.
3. Chame o sintetizador com os chunks reordenados e um prompt de sistema em cache, exigindo uma âncora de arquivo e linha em cada afirmação.
4. Faça parse da saída e verifique cada âncora contra o trecho no commit indexado; uma afirmação sem âncora, ou com trecho ausente ou que não a sustenta, é refeita ou descartada. Apenas afirmações verificadas retornam.

Busca ingênua por cosseno sozinha é envenenada por boilerplate gerado, duplicação em monorepo e símbolos raramente importados, razão pela qual existem a busca híbrida, o reranker e o grafo.

### Atualidade

A cada webhook, calcule o diff em nível de símbolo. Re-embedde apenas os chunks cujo texto mudou, recalcule as arestas de import, chamada e herança dos símbolos alterados e apague os chunks, resumos e arestas de arquivos e símbolos removidos de todo store. O orçamento é um push de 50 arquivos buscável em menos de 60 segundos para toda a frota, sem reprocessar as 2M linhas.

### Avaliação e orçamentos

| Peso | Critério | Medida |
|---|---|---|
| 25 | Qualidade de recuperação | MRR@10 e nDCG@10 em 100 perguntas separadas |
| 20 | Fidelidade de citação | Parcela de afirmações com âncora verificável de arquivo e linha |
| 20 | Latência e escala | Latência de consulta p95 a 10k QPS no corpus indexado |
| 20 | Indexação incremental | Tempo do push até ficar buscável em commit de 50 arquivos |
| 15 | Formatação da resposta | Citações clicáveis, prévias de trecho, opção de continuação |

Uma reexecução semanal das 100 perguntas com alerta em queda de MRR@10 acima de 5% pega drift no índice ou nos modelos.

### O serviço em volta

O caminho de consulta fica dentro da stack de produção da lição de aplicação: um gateway com limites por usuário, guardrails na entrada e saída, streaming da resposta, logs estruturados por etapa de recuperação e síntese e rastreamento de custos que atribui separadamente o modelo de resumo, os embeddings, o reranker e o sintetizador.

## Follow-ups

- **Level 3:** Por que dividir em nós sintáticos em vez de janelas fixas de tokens? Expected: uma janela corta funções ao meio e mistura vizinhos; um nó é uma unidade coerente com nome de símbolo estável para citar e deduplicar.
- **Level 3:** O que o reranker acrescenta que os dois recuperadores não conseguem? Expected: ele pontua cada par consulta e candidato em conjunto, o que é mais preciso que cosseno em embeddings separados, a um custo que apenas os top 50 comportam.
- **Level 4:** Boilerplate gerado compõe um quinto do corpus. O que acontece e o que você muda? Expected: envenenamento de recuperação, em que código gerado quase duplicado lota os resultados; marque chunks gerados no payload e reduza o peso deles.
- **Level 4:** Uma pergunta precisa de código de quatro repositórios. Qual componente sustenta isso? Expected: o grafo de símbolos expande o conjunto candidato pelas arestas de import e chamada, então o reranker vê chunks de repositórios que a primeira busca perdeu.

## Wrong answers

- "Uma janela de contexto de um milhão de tokens substitui a recuperação." Contexto ajuda, mas não ranqueia; perguntas entre repositórios ainda precisam de recuperação e citações.
- "Embeddings densos sozinhos bastam para código." Nomes exatos de símbolos precisam do índice esparso, e o resumo captura intenção que o texto do código não declara.
- "Reindexe a frota a cada push para manter simples." Reprocessar 2M linhas por commit estoura o orçamento de atualidade; o diff mantém o índice consistente com uma fração do trabalho.

## Taught in

O [capstone de RAG sobre uma base de código](../../../phases/19-capstone-projects/02-rag-over-codebase/) traz a ingestão, a recuperação híbrida, a regra de citação, o orçamento de atualidade e a rubrica, e a [lição de aplicação LLM em produção](../../../phases/11-llm-engineering/13-production-app/) traz o serviço em volta do caminho de consulta.
