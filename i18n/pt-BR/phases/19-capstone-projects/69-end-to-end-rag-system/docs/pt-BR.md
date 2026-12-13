# Sistema RAG de ponta a ponta

> Seis lições de componentes. Um pipeline. Um loop de avaliação. Uma demo que termina sozinha. Este é o sistema que você entrega.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Phase 11 lições 06 (RAG), 10 (avaliação); fundamentos da Phase 19 Track B (lições 20-29); Phase 19 lições 64, 65, 66, 67, 68
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Compor o chunker, o recuperador híbrido, o reescritor de consultas, o reranker cross-encoder e o gerador de respostas em um único pipeline de ponta a ponta.
- Implementar um gerador de respostas que cita suas afirmações por âncora de chunk, com fallback de recusa em caso de baixa confiança.
- Executar a avaliação da lição 68 sobre o pipeline montado e provar que a construção em estágios vence em todas as métricas os mesmos componentes isolados.
- Construir uma demo de CLI que termina sozinha, ingere um corpus de fixture, executa um conjunto fixo de consultas e sai com código zero junto com um relatório-resumo.

## O problema

Seis componentes isolados não provam nada. O chunker pode vencer em recall@5 contra o corpus e perder no recall@5 do sistema porque o recuperador não consegue ranquear o que o chunker emite. O reranker pode elevar o MRR em um pool sintético de candidatos e falhar com candidatos reais do bi-encoder porque o recall do bi-encoder no orçamento de rerank é baixo demais. O reescritor de consultas pode promover o documento de referência em uma consulta e quebrar na seguinte porque o LLM simulado retorna um hipotético degenerado.

O teste de integração é o pipeline inteiro executado de ponta a ponta contra os mesmos qrels de fixture, com a mesma métrica, com um único arquivo orquestrador que conecta tudo. É isso que esta lição constrói. Se as métricas do pipeline integrado superam as métricas da demo isolada de cada estágio, você provou o sistema.

## O conceito

```mermaid
flowchart LR
  Corpus[Source Documents] --> Chunk[Chunker]
  Chunk --> Index[Hybrid Index]
  Query[User Query] --> Rewrite[Query Rewriter]
  Rewrite --> Retrieve[Hybrid Retriever]
  Index --> Retrieve
  Retrieve --> Rerank[Cross-Encoder Reranker]
  Rerank --> Gen[Answer Generator]
  Query --> Gen
  Gen --> Answer[Cited Answer]
  Answer --> Eval[Eval]
  Eval --> Report[Self-Terminating Demo Report]
```

### Escolhas de conexão

O pipeline é um grafo pequeno. Cada estágio é uma função com uma assinatura clara.

| Estágio | Entrada | Saída |
|-------|-------|--------|
| Chunker | Texto do documento | Lista de registros Chunk |
| Retriever | String da consulta | Top-N registros Chunk |
| Rewriter (opcional) | String da consulta | Lista de reescritas + hipotético |
| Reranker | Consulta, candidatos | Top-K registros Chunk com pontuações do cross-encoder |
| Generator | Consulta, top-K registros Chunk | String de resposta com citações |

A composição é direta quando cada assinatura é estável. A classe `Pipeline` da lição guarda os cinco estágios e um método `query` que os executa em ordem. Todo estágio é substituível: passe um chunker, recuperador, reescritor, reranker ou gerador diferente e o pipeline continua rodando.

### Gerador de respostas com citações

O gerador é o último estágio e o mais fácil de quebrar. A lição traz um gerador simulado determinístico que:

1. Recebe os chunks top-K rerankeados.
2. Seleciona até dois chunks cujo texto tenha a maior sobreposição de tokens de conteúdo com a consulta.
3. Emite uma resposta que é a concatenação de uma frase de cada chunk selecionado, com cada frase seguida de uma âncora `[doc_id:chunk_index]`.
4. Se nenhum chunk tiver sobreposição acima de um limiar de recusa, emite "I do not know" sem citação.

Em produção, você troca o simulado por uma chamada real a um LLM com o template de prompt:

```
You are answering a question using only the snippets below.
Cite every claim with the anchor in parentheses.
If the snippets do not answer the question, say "I do not know".

Question: {query}

Snippets:
{enumerated chunks with anchors}

Answer:
```

O caminho de recusa por baixa confiança é a razão de toda a pontuação rank-1 do cross-encoder ser registrada. Se ela ficar abaixo do limiar do corpus, o gerador recusa. É a válvula de segurança contra respostas alucinadas.

### A demo que termina sozinha

A demo executa tudo de ponta a ponta. Imprime o detalhamento por estágio de uma consulta, executa a avaliação sobre os quatro qrels de fixture, imprime uma tabela de métricas e sai com status zero se todas as métricas da lição 68 atingirem os limiares definidos na demo. Se qualquer métrica ficar abaixo do limiar, a demo sai com status diferente de zero e uma mensagem que nomeia a métrica que falhou.

Esse é o formato de um smoke test de CI. O pipeline roda offline, rápido, determinístico. Os limiares são deliberadamente apertados na fixture para que uma regressão em qualquer das seis lições faça a demo falhar.

```figure
rag-pipeline-flow
```

## Construa na prática

`code/main.py` implementa:

- `Chunk` - o registro carregado por todos os estágios (estende o formato da lição 64 com um chunk_index e o doc_id de origem).
- `Chunker` - seleciona uma estratégia da lição 64 (padrão: divisão recursiva).
- `HybridIndex` - agrupa BM25 + denso + RRF da lição 65.
- `Rewriter` (opcional) - escolhe entre HyDE, multi-query e decomposição da lição 67 pelo tamanho da consulta e pela presença de conjunções.
- `Reranker` - o cross-encoder treinado da lição 66, com um conjunto de treinamento de fixture menor para convergir em segundos.
- `Generator` - o gerador simulado determinístico com citações e recusa por baixa confiança.
- `Pipeline` - compõe os cinco estágios com um método `query(question)` que retorna `Result(answer, top_k, latency_ms_per_stage)`.
- `run_demo()` - ingere o corpus, executa três consultas de fixture, executa a avaliação, imprime os resultados e define o código de saída pelo limiar.

Execute:

```bash
python3 code/main.py
```

A saída é um rastro impresso de uma consulta, a tabela completa de avaliação e um status final de aprovado/reprovado. Retorna código de saída 0 na fixture.

## Modos de falha que a demo vai esconder

**Deriva das fronteiras do chunker.** Se você trocar a estratégia do chunker entre a passada de rotulagem dos qrels de avaliação e a demo, os ids dos documentos de referência deixam de coincidir. Fixe a estratégia do chunker no arquivo de qrels. A demo inclui um cabeçalho que nomeia o chunker.

**O conjunto de treinamento do reranker vaza para a avaliação.** As 14 triplas de treinamento da lição 66 incluem consultas parecidas com as consultas de avaliação. Em produção, reserve estritamente as consultas de avaliação. As consultas de avaliação da demo são deliberadamente disjuntas do conjunto de treinamento do rerank.

**O gerador simulado esconde o risco de alucinação.** O simulado não consegue alucinar porque só emite texto dos chunks recuperados. A lição registra isso e aponta o caminho de produção para trocá-lo por um modelo real.

**Sem streaming.** O pipeline retorna a resposta completa ao final de cada estágio. Um sistema de produção faria streaming da saída do gerador. Streaming está fora do escopo; as métricas de qualidade da resposta funcionam sobre a string final de qualquer forma.

**A latência é offline.** As chamadas do LLM simulado têm tempo constante. As chamadas reais ao LLM dominam. Planeje um orçamento de latência no escopo da requisição; a medição de tempo por estágio da lição mede apenas trabalho de CPU.

## Use na prática

Padrões de produção:

- Entregue o arquivo do pipeline sob um único orquestrador com interfaces de estágio explícitas. Evite espalhar a conexão pelo repositório.
- Execute a avaliação antes de todo merge que toque um estágio. Se a avaliação cair, o merge não entra.
- Persista o rastro de métricas por execução de CI para poder atribuir regressões à troca de um estágio.
- Adicione um conjunto smoke de 20 consultas (subconjunto do conjunto de regressão) que roda em menos de 30 segundos; o conjunto completo de regressão roda toda noite.

## Entregue

O arquivo de pipeline desta lição é o formato que o restante das lições da Track F da Phase 19 assume. Lições subsequentes adicionariam automação de ingestão, reindexação incremental, telemetria e uma camada de serving por cima. As metades de recuperação, rerank, reescrita e avaliação estão completas aqui.

## Exercícios

1. Adicione um seletor de estratégia por consulta dentro do reescritor: heurísticas da lição 67 (tamanho, conjunções, razão de jargão) escolhem HyDE, multi-query ou decomposição.
2. Adicione uma chamada real a um LLM para o gerador atrás de uma flag de ambiente. Use o simulado como padrão. Meça a diferença de latência.
3. Estenda a demo para aceitar uma flag `--corpus path` que carrega um corpus real. Execute de novo a avaliação e a verificação de limiares.
4. Adicione uma flag `--strategy` ao chunker. Meça a contribuição de cada estratégia para o recall de ponta a ponta.
5. Adicione uma interface de gerador com streaming e alimente a avaliação com ela. Confirme que a fidelidade é calculada sobre a string final e não sobre o prefixo transmitido.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Pipeline | "Pipeline de RAG" | Os estágios compostos, da ingestão à resposta citada |
| Âncora de citação | "Link de fonte" | A referência (doc_id, chunk_index) anexada a cada afirmação |
| Recusa por baixa confiança | "Não sei" | O gerador não retorna resposta quando a pontuação top-1 do reranker fica abaixo do limiar |
| Smoke set | "Avaliação de CI" | O subconjunto mínimo de qrels que roda em toda verificação de PR |
| Interface de estágio | "Assinatura de função" | O tipo estável de entrada e saída de cada estágio do pipeline |

## Leitura complementar

- [Anthropic, Building search and retrieval](https://www.anthropic.com/news/contextual-retrieval)
- [Pinterest, MCP internal search](https://medium.com/pinterest-engineering) - arquitetura de produção de referência
- [Ragas: Automated Evaluation of RAG Pipelines](https://docs.ragas.io)
- Phase 11 lição 06 - fundamentos de RAG
- Phase 19 lições 64-68 - os componentes compostos aqui
