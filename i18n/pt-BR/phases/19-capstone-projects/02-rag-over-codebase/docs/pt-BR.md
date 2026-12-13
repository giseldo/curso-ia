# Capstone 02 — RAG sobre Base de Código (Busca Semântica Multi-Repositório)

> Toda organização de engenharia séria em 2026 opera uma busca interna de código que entende significado, não apenas strings. Sourcegraph Amp, respostas sobre codebase do Cursor, grafo corporativo da Augment, repomap do Aider, MCP interno do Pinterest — mesmo formato. Ingerir vários repositórios, fazer parsing com tree-sitter, gerar embeddings de chunks em nível de função e classe, busca híbrida, re-ranking e responder com citações. Este capstone pede que você construa um sistema que suporte 2 milhões de linhas de código em 10 repositórios e sobreviva à reindexação incremental a cada git push.

**Tipo:** Capstone
**Linguagens:** Python (ingestão), TypeScript (API + UI, estrutura de recuperação)
**Pré-requisitos:** Fase 5 (fundamentos de NLP), Fase 7 (transformers), Fase 11 (engenharia de LLMs), Fase 13 (ferramentas), Fase 17 (infraestrutura)
**Fases exercitadas:** P5 · P7 · P11 · P13 · P17
**Tempo:** 30 horas

## O problema

Em 2026, todo agente de programação de fronteira vem com uma camada de recuperação de base de código porque janelas de contexto sozinhas não resolvem perguntas entre múltiplos repositórios. O contexto de 1M de tokens do Claude ajuda; mas não elimina a necessidade de recuperação ranqueada. Busca por cosseno ingênua sobre chunks brutos polui resultados com código gerado, duplicação em monorepos e símbolos de cauda longa raramente importados. A resposta em produção é uma busca híbrida (densa + BM25) sobre chunks conscientes de AST com um re-ranker, apoiada por um grafo de referências de símbolos.

Você aprende isso indexando uma frota real — não um único repositório de tutorial — e medindo MRR@10, fidelidade de citação e atualização incremental. Os modos de falha são de infraestrutura: um monorepo de 100 mil arquivos, um push que toca metade dos arquivos, uma consulta que precisa cruzar quatro repositórios para responder corretamente.

## O conceito

Um pipeline de ingestão consciente de AST faz o parsing de cada arquivo com tree-sitter, extrai nós de função e classe e divide nos limites dos nós em vez de janelas fixas de tokens. Cada chunk recebe três representações: um embedding denso (Voyage-code-3 ou nomic-embed-code), termos esparsos BM25 e um resumo curto em linguagem natural. O resumo adiciona uma terceira modalidade recuperável — usuários perguntam "como X é autorizado" e o resumo menciona "authz", mesmo que o código tenha apenas `check_permission`.

A recuperação é híbrida. Uma consulta dispara buscas densa e BM25, mescla o top-k e entrega a união para um re-ranker cross-encoder (Cohere rerank-3 ou bge-reranker-v2-gemma-2b). A lista re-ranqueada vai para um sintetizador de contexto longo (Claude Sonnet 4.7 com prompt caching, ou Llama 3.3 70B auto-hospedado) com instruções para citar cada afirmação por arquivo e intervalo de linhas. Respostas sem citações são rejeitadas por um pós-filtro.

A atualização incremental é o problema de infraestrutura. O git push dispara um diff: quais arquivos mudaram, quais símbolos mudaram. Apenas os chunks afetados têm seus embeddings regerados. Arestas de símbolos afetadas entre arquivos (imports, chamadas de método) são recomputadas. O índice permanece consistente sem reprocessar 2M de linhas a cada commit.

## Arquitetura

```
git push --> webhook --> ingest worker (LlamaIndex Workflow)
                           |
                           v
             tree-sitter parse + AST chunk
                           |
            +--------------+----------------+
            v              v                v
          dense        BM25 index       summary (LLM)
        (Voyage / bge)  (Tantivy)        (Haiku 4.5)
            |              |                |
            +------> Qdrant / pgvector <----+
                            |
                            v
                      symbol graph (Neo4j / kuzu)
                            |
  query --> LangGraph agent (retrieve -> rerank -> synth)
                            |
                            v
                 Claude Sonnet 4.7 1M context
                            |
                            v
                 answer + file:line citations
```

## Stack

- Parsing: tree-sitter com gramáticas de 17 linguagens (Python, TS, Rust, Go, Java, C++, etc.)
- Embeddings densos: Voyage-code-3 (hospedado) ou nomic-embed-code-v1.5 (auto-hospedado), fallback bge-code-v1
- Índice esparso: Tantivy (Rust) com BM25F, ponderado por campo entre nome do símbolo vs corpo
- Banco vetorial: Qdrant 1.12 com busca híbrida, ou pgvector + pgvectorscale para times abaixo de 50M de vetores
- Modelo de resumo de chunks: Claude Haiku 4.5 ou Gemini 2.5 Flash, com prompt caching
- Re-ranker: Cohere rerank-3 ou bge-reranker-v2-gemma-2b auto-hospedado
- Orquestração: LlamaIndex Workflows para ingestão, LangGraph para o agente de consulta
- Sintetizador: Claude Sonnet 4.7 (contexto de 1M) com prompt caching
- Grafo de símbolos: Neo4j (gerenciado) ou kuzu (embarcado) para arestas de import e chamada
- Observabilidade: spans Langfuse por etapa de recuperação + síntese

```figure
ce-hybrid-retrieval
```

## Construa na prática

1. **Rastreador de ingestão.** Itere pelo histórico git a cada hook de push. Colete os arquivos alterados. Para cada arquivo, faça parsing com tree-sitter, extraia nós de função e classe com seu trecho fonte completo. Emita registros de chunk `{repo, path, start_line, end_line, symbol, body}`.

2. **Sumarizador de chunks.** Agrupe chunks em chamadas ao Haiku 4.5 com prompt caching no preâmbulo de sistema. Prompt: "Resuma esta função em uma frase, nomeando seu contrato público e efeitos colaterais." Armazene o resumo junto ao chunk.

3. **Pool de embeddings.** Duas filas paralelas: densa (Voyage-code-3 lote de 128) e resumo (mesmo modelo, mas sobre a string de resumo). Grave vetores no Qdrant com payload `{repo, path, start_line, end_line, symbol, kind}`.

4. **Índice BM25.** Índice Tantivy ponderado por campo: nome do símbolo peso 4, corpo do símbolo peso 1, resumo peso 2. Permite consultas do tipo "encontre a função chamada X" junto com "encontre a função que faz X".

5. **Grafo de símbolos.** Para cada chunk, registre arestas: imports (este arquivo usa o símbolo Y do repo Z), calls (esta função chama o método M na classe C), herança. Armazene no kuzu. Usado em tempo de consulta para expandir a recuperação além das fronteiras de repositório.

6. **Agente de consulta.** LangGraph com três nós. `retrieve` dispara busca densa + BM25 em paralelo e deduplica por (repo, path, symbol). `rerank` executa o cross-encoder no top-50 e mantém o top-10. `synth` chama Claude Sonnet 4.7 com os chunks re-ranqueados no contexto, faz cache do prompt de sistema e exige citações file:line.

7. **Imposição de citações.** Analise a saída do modelo; qualquer afirmação sem âncora `(repo/path:start-end)` é sinalizada para nova pergunta ou descartada. Retorne apenas respostas citadas ao usuário.

8. **Reindexação incremental.** A cada webhook, compute o diff em nível de símbolo. Regere embeddings apenas dos chunks cujo texto mudou. Recompute arestas de símbolos para chunks cujos imports mudaram. Meta de medição: um push de 50 arquivos reindexado em menos de 60 segundos para uma frota de 2M de linhas de código.

9. **Avaliação.** Rotule 100 perguntas multi-repositório com respostas gabarito file:line. Meça MRR@10, nDCG@10, fidelidade de citação (fração de afirmações com âncoras verificáveis) e latência p50/p99.

## Use na prática

```
$ code-rag ask "how is S3 multipart abort wired into our retry budget?"
[retrieve]  12 chunks dense + 7 chunks bm25, 16 unique after dedup
[rerank]    top-5 kept (cohere rerank-3)
[synth]     claude-sonnet-4.7, cache hit rate 68%, 2.1s
answer:
  Multipart aborts are triggered by `AbortMultipartOnFail` in
  services/uploader/retry.go:122-148, which decrements the per-bucket
  retry budget defined in config/budgets.yaml:34-51 ...
  citations: [services/uploader/retry.go:122-148, config/budgets.yaml:34-51,
              libs/s3client/multipart.ts:44-61]
```

## Entregue

Skill entregável `outputs/skill-codebase-rag.md`. Dado um corpus de repositórios, ela sobe o pipeline de ingestão, o índice híbrido e o agente de consulta, retornando uma resposta citada para qualquer pergunta multi-repositório. Rubrica:

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | Qualidade da recuperação | MRR@10 e nDCG@10 em um conjunto de validação de 100 perguntas |
| 20 | Fidelidade de citação | Fração das afirmações da resposta com âncoras file:line verificáveis |
| 20 | Latência e escala | Latência p95 de consulta a 10k QPS no tamanho do corpus indexado |
| 20 | Correção da indexação incremental | Tempo do git push até ficar pesquisável em um commit de 50 arquivos |
| 15 | UX e formatação da resposta | Clicabilidade das citações, pré-visualização de trechos, facilidade de acompanhamento |
| **100** | | |

## Exercícios

1. Troque Voyage-code-3 por nomic-embed-code auto-hospedado. Meça o delta de MRR@10. Relate se a diferença desaparece com o re-ranking habilitado.

2. Injete 20% de código gerado (boilerplate produzido por LLM) no corpus e reavalie. Observe o envenenamento da recuperação. Adicione uma flag "generated" ao payload e reduza o peso desses resultados.

3. Faça o benchmark da busca híbrida do Qdrant vs pgvector + pgvectorscale no tamanho do seu corpus. Relate o p99 com batch size 1.

4. Adicione uma verificação de deriva (drift) baseada em amostragem: semanalmente, execute novamente a avaliação de 100 perguntas. Dispare alerta se o MRR@10 cair > 5%.

5. Estenda para resolução de símbolos entre linguagens: uma função Python que chama um serviço Go via gRPC. Use o grafo de símbolos para vinculá-los.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| AST-aware chunking | "Divisão em nível de função" | Cortar código nos limites de nós do tree-sitter em vez de janelas fixas de tokens |
| Hybrid search | "Denso + esparso" | Executar BM25 e busca vetorial em paralelo, mesclar top-k e re-ranquear |
| Cross-encoder rerank | "Ranqueamento de segundo estágio" | Modelo que pontua cada par (consulta, candidato) em conjunto, mais preciso que cosseno |
| Prompt caching | "Prompt de sistema em cache" | Recurso de 2026 do Claude / OpenAI que dá desconto de até 90% em tokens de prefixo repetidos |
| Symbol graph | "Grafo de código" | Arestas para imports, chamadas e herança entre arquivos e repositórios |
| Citation faithfulness | "Taxa de resposta fundamentada" | Fração de afirmações que um usuário consegue verificar clicando na âncora e lendo o trecho referenciado |
| Incremental re-index | "Tempo do push até a busca" | Tempo de relógio do git push até os símbolos alterados ficarem consultáveis |

## Leitura adicional

- [Sourcegraph Amp](https://ampcode.com) — inteligência de código multi-repositório em produção
- [Arquitetura RAG do Sourcegraph Cody](https://sourcegraph.com/blog/how-cody-understands-your-codebase) — o estudo aprofundado de referência para este capstone
- [Aider repo-map](https://aider.chat/docs/repomap.html) — visualização de repositório ranqueada via tree-sitter
- [Grafo corporativo do Augment Code](https://www.augmentcode.com) — RAG comercial com grafo de símbolos
- [Documentação de busca híbrida do Qdrant](https://qdrant.tech/documentation/concepts/hybrid-queries/) — implementação de referência
- [Embeddings de código da Voyage AI](https://docs.voyageai.com/docs/embeddings) — detalhes do Voyage-code-3
- [Cohere rerank-3](https://docs.cohere.com/reference/rerank) — referência de cross-encoder
- [Busca interna MCP do Pinterest](https://medium.com/pinterest-engineering) — referência de plataforma interna
