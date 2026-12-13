# Reranker com cross-encoder

> Um bi-encoder gera embeddings de consulta e documento de forma independente. Um cross-encoder os concatena e lê os dois de uma vez. O cross-encoder é o leitor mais inteligente e o mais lento. Usado como segundo estágio sobre o top-k do bi-encoder, ele se paga.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Phase 11 lição 06 (RAG), Phase 11 lição 07 (RAG avançado); fundamentos da Phase 19 Track B (lições 20-29); Phase 19 lição 65 (busca híbrida que alimenta este estágio)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Distinguir um recuperador bi-encoder de um reranker cross-encoder pelo formato da entrada, pela contagem de parâmetros e pelo custo por consulta.
- Implementar do zero um cross-encoder pequeno como um bloco transformer que consome uma sequência empacotada (consulta, documento) e emite um único escalar de relevância.
- Montar um pipeline de dois estágios, recuperar e depois rerankear: recuperar o top-N com um recuperador barato, rerankear os N para o top-K com o cross-encoder e retornar K.
- Medir o trade-off entre latência e qualidade em um pequeno corpus de fixture e escolher o N certo para um dado orçamento de latência.

## O problema

Um bi-encoder mapeia consulta e documento para o mesmo espaço vetorial e ranqueia por cosseno. As duas codificações nunca se veem. O modelo precisa comprimir tudo o que é útil sobre um documento em um único vetor, sem conhecer a consulta. Isso é rápido (um embedding por documento na indexação e um por consulta no momento da consulta) e é a única forma de ranquear em escala de corpus.

O custo é a precisão. Dois documentos com o mesmo tema geral podem ter embeddings quase idênticos mesmo quando um deles responde à consulta e o outro não. O bi-encoder não consegue distingui-los.

Um cross-encoder resolve isso lendo a consulta e o documento juntos. O modelo recebe `[query] [SEP] [document]` como uma única sequência, aplica atenção completa sobre a junção e produz um escalar de relevância. Cada token do documento pode atender a cada token da consulta. O modelo decide a pontuação com o contexto completo.

O custo é o throughput. Enquanto o bi-encoder gera o embedding uma vez e consulta para sempre, o cross-encoder roda uma vez por par (consulta, documento). Para um corpus de 10 milhões de documentos, são 10 milhões de passagens forward por consulta. Inviável dentro de um orçamento de requisição.

A solução é fazer em estágios. Use o bi-encoder para recuperar o top-N. Use o cross-encoder para rerankear os N em um top-K. N é pequeno (50 a 200) e o ganho de qualidade do cross-encoder se concentra onde importa. A latência total fica dentro do orçamento de requisição. A qualidade total é a do cross-encoder, limitada pelo recall do bi-encoder em N.

## O conceito

```mermaid
flowchart LR
  Query[Query] --> Bi[Bi-Encoder Retriever]
  Corpus[Corpus] --> Bi
  Bi --> TopN[Top-N Candidates]
  TopN --> Cross[Cross-Encoder]
  Query --> Cross
  Cross --> TopK[Top-K Reranked]
```

### O formato de entrada do cross-encoder

O empacotamento padrão é `[CLS] query_tokens [SEP] document_tokens [SEP]`. A saída na posição CLS alimenta uma única cabeça linear que emite o escalar de relevância. Algumas implementações usam mean-pooling em vez de CLS; a diferença é pequena. O ponto é que o modelo produz um número por par.

Um cross-encoder de 22M de parâmetros (a classe de pesos publicada `ms-marco-MiniLM-L-6-v2`) é o ponto típico de produção. Modelos menores perdem qualidade mais rápido do que economizam latência. Modelos maiores (por exemplo, `bge-reranker-v2-m3`, com 568M de parâmetros) ficam reservados para reranking offline ou para reranking da primeira página, em que K é pequeno.

### Por que esta lição treina um modelo minúsculo

Um cross-encoder real é um transformer encoder com fine-tuning. Em produção, você carrega um checkpoint e o executa. Nesta lição, o objetivo é mostrar o formato do modelo e o formato da curva latência-qualidade, não treinar um ranker de última geração. Por isso construímos um `nn.Module` pequeno com um bloco transformer, atenção multi-head (4 heads por padrão) e uma cabeça de regressão. Ele é inicializado de forma determinística a partir de uma seed, de modo que a demo é reproduzível sem pesos em disco.

O modelo de brinquedo aprende o formato certo a partir do corpus de fixture: pares consulta-documento relevantes têm pontuações previstas mais altas que pares irrelevantes. O pipeline de ponta a ponta rerankeia a saída do bi-encoder e o top-k do rerank se correlaciona com os rótulos de referência.

### Latência vs qualidade

O pipeline de dois estágios tem um único parâmetro ajustável: N. Varie N de 5 a 100 em um conjunto de consultas reservado e você obtém a curva.

| N | Recall@1 do estágio 2 | Passagens forward do cross-encoder por consulta | Latência |
|---|--------------------|---------------------------------------|---------|
| 5 | 0.62 | 5 | baixa |
| 20 | 0.81 | 20 | média |
| 50 | 0.86 | 50 | alta |
| 100 | 0.86 | 100 | muito alta |

Os números acima ilustram o formato, não são medições desta fixture. O formato é real. Sempre há um joelho entre 20 e 50 candidatos, onde o ganho do rerank satura. Além do joelho, você paga por nada.

Escolha N a partir da curva de avaliação mais o orçamento de latência. O cross-encoder não consegue elevar o recall acima do recall do bi-encoder em N, então um N baixo limita a qualidade, não apenas a latência.

```figure
rerank-funnel
```

## Construa na prática

`code/main.py` implementa:

- `CrossEncoder` - um `torch.nn.Module` pequeno: embedding de tokens, um bloco transformer com atenção multi-head e feedforward, e uma cabeça com mean-pooling que produz um escalar.
- `tokenize_pair(query, document)` - empacota as duas strings em uma única sequência de ids com type ids que marcam a fronteira, determinístico e só com stdlib.
- `train_tiny(pairs)` - uma passada de treinamento supervisionado sobre uma lista de triplas (consulta, documento, relevância) rotuladas à mão, para que o modelo produza pontuações sensatas na fixture.
- `rerank(query, candidates, top_k)` - a interface de produção.
- `pipeline(query, retriever, top_n, top_k)` - o fluxo de dois estágios.
- Um `main()` de demo que carrega o corpus no padrão da lição 65, recupera o top-N, rerankeia para o top-K, imprime as duas listas lado a lado e informa a latência de cada estágio.

Execute:

```bash
python3 code/main.py
```

A saída mostra o top-N do bi-encoder, o top-K do cross-encoder e um resumo de tempos. O cross-encoder demora mais por chamada, mas não roda sobre o corpus inteiro. O total dos dois estágios fica dentro do orçamento de requisição e escolhe a resposta que o bi-encoder havia ranqueado em segundo ou terceiro lugar.

## Modos de falha que a demo vai esconder

**O cross-encoder não é simétrico.** `rerank(q, d)` e `rerank(d, q)` são pontuações diferentes. Sempre passe a consulta primeiro. Se você trocar sem querer, o recall desaba.

**N baixo demais para expor o bug.** Se você definir N = K, o cross-encoder pode reordenar os K candidatos, mas não consegue trazer um novo para o top K. O recall em K não se move, então o ganho parece zero. Escolha N de pelo menos três vezes K.

**Dados de treinamento vazam para a avaliação.** Se os pares de treinamento rotulados à mão incluírem as consultas de avaliação, o rerank parece mágico. Separe estritamente treino e avaliação, mesmo em uma fixture.

**Pesos de produção são densos.** Um cross-encoder de 22M de parâmetros ocupa 88MB em float32. Planeje a memória do servidor de modelo antes de prometer um p95 abaixo de 100ms.

**Batching importa.** Um cross-encoder real roda os N candidatos em um único batch. Esta lição faz isso em `_batch_encode`, que constrói os tensores em lote de ids e type ids com `torch.tensor(...)` e executa uma única passagem forward. Sem batching, a latência se multiplica por N.

## Use na prática

Padrões de produção:

- Fixe juntos o bi-encoder, o cross-encoder e o N. Mudar qualquer um invalida a avaliação.
- Faça cache da saída do reranker pelo hash de (consulta, document_id). A mesma consulta sobre um corpus estável gera a mesma ordem; acertos de cache dão um corte gratuito de latência.
- Registre a pontuação do cross-encoder para o rank 1. Uma consulta cuja pontuação top-1 fica abaixo de um limiar específico do corpus é um acerto fora do domínio; sinalize ao LLM como "não tenho confiança".

## Entregue

A lição 68 avalia este pipeline de dois estágios de ponta a ponta. A lição 69 conecta este reranker atrás do recuperador híbrido da lição 65 e à frente do gerador de respostas. O reranker é o segundo estágio do sistema de ponta a ponta.

## Exercícios

1. Varie N de 5 a 50 e plote o recall@1 da saída rerankeada. Encontre o joelho nesta fixture.
2. Treine o cross-encoder por dez épocas em vez de uma. Meça a margem de pontuação entre pares positivos e negativos a cada época.
3. Troque o mean-pooling por uma cabeça com token CLS. Compare a convergência nesta fixture.
4. Adicione uma segunda cabeça ao cross-encoder que preveja um rótulo binário "a resposta está no documento". Use as duas cabeças na inferência: uma para ranquear, outra para aplicar um limiar.
5. Substitua o bi-encoder simulado e determinístico pelo da lição 65 e encadeie os dois estágios. Meça a mudança no top-K em relação ao bi-encoder sozinho.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Bi-encoder | "Recuperador vetorial" | Codifica consulta e documento de forma independente; o cosseno os ranqueia |
| Cross-encoder | "Reranker" | Codifica (consulta, documento) em conjunto; emite um escalar de relevância |
| Pipeline de dois estágios | "Recuperar e rerankear" | Um recuperador barato retorna N, um reranker caro mantém K |
| N (orçamento de candidatos) | "Pool de rerank" | O número de candidatos que o cross-encoder pontua por consulta |
| Cabeça com mean-pooling | "Média da última camada oculta" | Faz a média das saídas da última camada do encoder em um único vetor |

## Leitura complementar

- Nogueira, Cho, "Passage Re-ranking with BERT", 2019 - o artigo canônico sobre ranker cross-encoder
- Reimers, Gurevych, "Sentence-BERT: Sentence Embeddings using Siamese BERT-Networks", 2019 - sobre bi-encoders vs cross-encoders
- [SentenceTransformers Cross-Encoders documentation](https://www.sbert.net/examples/applications/cross-encoder/README.html)
- [BGE Reranker v2 model card](https://huggingface.co/BAAI/bge-reranker-v2-m3)
- Phase 19 lição 65 - o recuperador híbrido que alimenta este estágio de rerank
- Phase 19 lição 68 - a avaliação que mede o ganho que este rerank entrega
