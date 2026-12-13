# Recuperação de Informação e Busca

> O BM25 é preciso, porém frágil. A busca densa lança uma rede ampla, mas perde palavras-chave. Híbrida é o padrão de 2026. Todo o resto é ajuste fino.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 02 (BoW + TF-IDF), Fase 5 · 04 (GloVe, FastText, Subpalavras)
**Tempo:** ~75 minutos

## O problema

O usuário digita "what happens if someone lies to get money" e espera encontrar a lei que realmente cobre isso: "Section 420 IPC." Uma busca por palavras-chave erra completamente (sem vocabulário compartilhado). Uma busca semântica erra se os embeddings não foram treinados em texto jurídico. A busca real precisa lidar com ambos.

A Recuperação de Informação (IR) é o pipeline por baixo de todo sistema RAG, toda barra de busca, toda busca aproximada de um site de documentação. A arquitetura de 2026 que funciona em produção não é um método único. É uma cadeia de métodos complementares, cada um capturando as falhas do anterior.

Esta lição constrói cada peça e nomeia quais falhas cada uma captura.

## O conceito

![Recuperação híbrida: BM25 + denso + RRF + reranqueamento por cross-encoder](../assets/retrieval.svg)

Quatro camadas. Escolha as que você precisa.

1. **Recuperação esparsa (BM25).** Rápida, precisa em correspondências exatas, terrível em semântica. Roda sobre um índice invertido. Menos de 10ms por consulta em milhões de documentos. Acerta referências legais, códigos de produto, mensagens de erro e entidades nomeadas.
2. **Recuperação densa.** Codifica consulta e documentos em vetores. Busca por vizinhos mais próximos. Captura paráfrases e similaridade semântica. Perde correspondências exatas de palavras-chave que diferem por um caractere. 50-200ms por consulta com FAISS ou um banco vetorial.
3. **Fusão.** Junta as listas ranqueadas da busca esparsa e da densa. A Reciprocal Rank Fusion (RRF) é o padrão fácil porque ignora pontuações brutas (que vivem em escalas diferentes) e usa apenas posições no ranking. A fusão ponderada é uma opção quando você sabe que um sinal domina no seu domínio.
4. **Reranqueamento por cross-encoder.** Pegue os 30 melhores da fusão. Execute um cross-encoder (consulta + documento juntos, pontuando cada par). Mantenha os 5 melhores. Cross-encoders são mais lentos por par do que bi-encoders, mas muito mais precisos. Você amortiza executando-os apenas nos 30 melhores.

A recuperação em três vias (BM25 + densa + esparsa aprendida como SPLADE) supera a de duas vias nos benchmarks de 2026, mas precisa de infraestrutura para índices esparsos aprendidos. Para a maioria das equipes, duas vias mais reranqueamento por cross-encoder é o ponto ideal.

```figure
gx-hybrid-retrieval
```

## Construa na prática

### Passo 1: BM25 do zero

```python
import math
import re
from collections import Counter

TOKEN_RE = re.compile(r"[a-z0-9]+")


def tokenize(text):
    return TOKEN_RE.findall(text.lower())


class BM25:
    def __init__(self, corpus, k1=1.5, b=0.75):
        if not corpus:
            raise ValueError("corpus must not be empty")
        self.corpus = [tokenize(d) for d in corpus]
        self.k1 = k1
        self.b = b
        self.n_docs = len(self.corpus)
        self.avg_dl = sum(len(d) for d in self.corpus) / self.n_docs
        self.df = Counter()
        for doc in self.corpus:
            for term in set(doc):
                self.df[term] += 1

    def idf(self, term):
        n = self.df.get(term, 0)
        return math.log(1 + (self.n_docs - n + 0.5) / (n + 0.5))

    def score(self, query, doc_idx):
        q_tokens = tokenize(query)
        doc = self.corpus[doc_idx]
        dl = len(doc)
        freq = Counter(doc)
        score = 0.0
        for term in q_tokens:
            f = freq.get(term, 0)
            if f == 0:
                continue
            numerator = f * (self.k1 + 1)
            denominator = f + self.k1 * (1 - self.b + self.b * dl / self.avg_dl)
            score += self.idf(term) * numerator / denominator
        return score

    def rank(self, query, top_k=10):
        scored = [(self.score(query, i), i) for i in range(self.n_docs)]
        scored.sort(reverse=True)
        return scored[:top_k]
```

Dois parâmetros que vale a pena conhecer. `k1=1.5` controla a saturação da frequência do termo; maior significa mais peso na repetição de termos. `b=0.75` controla a normalização de comprimento; 0 ignora o comprimento do documento, 1 normaliza completamente. Os padrões são as recomendações de Robertson do artigo original e raramente precisam de ajuste.

### Passo 2: recuperação densa com um bi-encoder

```python
from sentence_transformers import SentenceTransformer
import numpy as np


def build_dense_index(corpus, model_id="sentence-transformers/all-MiniLM-L6-v2"):
    encoder = SentenceTransformer(model_id)
    embeddings = encoder.encode(corpus, normalize_embeddings=True)
    return encoder, embeddings


def dense_search(encoder, embeddings, query, top_k=10):
    q_emb = encoder.encode([query], normalize_embeddings=True)
    sims = (embeddings @ q_emb.T).flatten()
    order = np.argsort(-sims)[:top_k]
    return [(float(sims[i]), int(i)) for i in order]
```

Normalize os embeddings com L2 para que o produto escalar seja igual ao cosseno. `all-MiniLM-L6-v2` tem 384 dimensões, é rápido e forte o suficiente para a maioria das buscas em inglês. Para trabalho multilíngue, use `paraphrase-multilingual-MiniLM-L12-v2`. Para acurácia máxima, `bge-large-en-v1.5` ou `e5-large-v2`.

### Passo 3: Reciprocal Rank Fusion

```python
def reciprocal_rank_fusion(rankings, k=60):
    scores = {}
    for ranking in rankings:
        for rank, (_, doc_idx) in enumerate(ranking):
            scores[doc_idx] = scores.get(doc_idx, 0.0) + 1.0 / (k + rank + 1)
    fused = sorted(scores.items(), key=lambda x: x[1], reverse=True)
    return [(score, doc_idx) for doc_idx, score in fused]
```

A constante `k=60` vem do artigo original do RRF. Um `k` maior achata a contribuição das diferenças de posição; um `k` menor faz as primeiras posições dominarem. 60 é o padrão publicado e raramente precisa de ajuste.

### Passo 4: busca híbrida + reranqueamento

```python
from sentence_transformers import CrossEncoder

reranker = CrossEncoder("cross-encoder/ms-marco-MiniLM-L-6-v2")


def hybrid_search(query, bm25, encoder, dense_embeddings, corpus, top_k=5, pool_size=30, reranker=reranker):
    sparse_ranking = bm25.rank(query, top_k=pool_size)
    dense_ranking = dense_search(encoder, dense_embeddings, query, top_k=pool_size)
    fused = reciprocal_rank_fusion([sparse_ranking, dense_ranking])[:pool_size]

    pairs = [(query, corpus[doc_idx]) for _, doc_idx in fused]
    scores = reranker.predict(pairs)
    reranked = sorted(zip(scores, [doc_idx for _, doc_idx in fused]), reverse=True)
    return reranked[:top_k]
```

Três estágios compostos. O BM25 encontra correspondências lexicais. A busca densa encontra correspondências semânticas. O RRF junta os dois rankings sem precisar de calibração de pontuação. O cross-encoder repontua os 30 melhores usando pares consulta-documento juntos, o que captura relevância em grão fino que o bi-encoder deixou passar. Mantenha os 5 melhores.

### Passo 5: avaliação

| Métrica | Significado |
|---------|-------------|
| Recall@k | Das consultas onde o documento correto existe, com que frequência ele está entre os k melhores? |
| MRR (Mean Reciprocal Rank) | Média de 1/posição do primeiro documento relevante. |
| nDCG@k | Leva em conta gradações de relevância, não apenas binário relevante/não relevante. |

Para RAG especificamente, **Recall@k** do recuperador é o número mais importante. Seu leitor não consegue responder se a passagem certa não estiver no conjunto recuperado.

Dica de depuração: para consultas que falham, compare a diferença entre os rankings esparso e denso. Se um encontra o documento certo e o outro não, você tem uma incompatibilidade de vocabulário (correção: adicione a metade que falta) ou uma ambiguidade semântica (correção: melhores embeddings ou um reranker).

## Use na prática

A stack de 2026:

| Escala | Stack |
|--------|-------|
| 1k-100k docs | BM25 em memória + embeddings `all-MiniLM-L6-v2` + RRF. Sem banco separado. |
| 100k-10M docs | FAISS ou pgvector para densa + Elasticsearch / OpenSearch para BM25. Rode em paralelo. |
| 10M+ docs | Qdrant / Weaviate / Vespa / Milvus com suporte híbrido. Rerank com cross-encoder nos 30 melhores. |
| Fronteira de melhor qualidade | Três vias (BM25 + densa + SPLADE) + reranqueamento por interação tardia ColBERT |

Qualquer que seja sua escolha, reserve orçamento para avaliação. Faça benchmark da revocação da recuperação antes de fazer benchmark da acurácia ponta a ponta do RAG. Um leitor não consegue consertar o que o recuperador perdeu.

### As lições duramente aprendidas do RAG em produção em 2026

- **80% das falhas de RAG remontam à ingestão e fragmentação (chunking), não ao modelo.** Equipes passam semanas trocando LLMs e ajustando prompts enquanto a recuperação retorna silenciosamente o contexto errado a cada terceira consulta. Corrija o chunking primeiro.
- **A estratégia de chunking importa mais que o tamanho do chunk.** Divisões de tamanho fixo quebram tabelas, código e cabeçalhos aninhados. A divisão ciente de frases é o padrão; chunking semântico ou baseado em LLM compensa para documentação técnica e manuais de produtos.
- **Padrão documento-pai (Parent-doc).** Recupere pequenos chunks "filhos" para precisão. Quando vários filhos da mesma seção-pai aparecem, substitua pelo bloco-pai para preservar o contexto. Isso eleva consistentemente a qualidade das respostas sem retreinamento.
- **`k_rerank=3` geralmente é ótimo.** Cada chunk extra além disso adiciona custo de tokens e latência de geração sem elevar a qualidade da resposta. Se `k=8` ainda for melhor que `k=3` para você, o reranker está com desempenho abaixo do esperado.
- **HyDE / expansão de consulta.** Gere uma resposta hipotética a partir da consulta, gere seu embedding e recupere. Preenche a lacuna de formulação entre perguntas curtas e documentos longos. Ganho gratuito de precisão sem treinamento.
- **Orçamento de contexto abaixo de 8K tokens.** Atingir esse limite consistentemente significa que o limiar do reranker está frouxo demais.
- **Versione tudo.** Prompts, regras de chunking, modelo de embedding, reranker. Qualquer desvio quebra silenciosamente a qualidade da resposta. Portões de CI em fidelidade, precisão de contexto e taxa de perguntas não respondidas bloqueiam regressões antes que os usuários as vejam.
- **Recuperação em três vias (BM25 + densa + esparsa aprendida como SPLADE) supera a de duas vias** nos benchmarks de 2026, especialmente para consultas que misturam nomes próprios com semântica. Entregue quando a infraestrutura suportar índices SPLADE.

Um design adequado de recuperação reduz alucinações em 70-90% de acordo com medições da indústria em 2026. A maior parte dos ganhos de desempenho em RAG vem de uma recuperação melhor, não de fine-tuning de modelo.

## Entregue

Salve como `outputs/skill-retrieval-picker.md`:

```markdown
---
name: retrieval-picker
description: Pick a retrieval stack for a given corpus and query pattern.
version: 1.0.0
phase: 5
lesson: 14
tags: [nlp, retrieval, rag, search]
---

Given requirements (corpus size, query pattern, latency budget, quality bar, infra constraints), output:

1. Stack. BM25 only, dense only, hybrid (BM25 + dense + RRF), hybrid + cross-encoder rerank, or three-way (BM25 + dense + learned-sparse).
2. Dense encoder. Name the specific model. Match to language(s), domain, and context length.
3. Reranker. Name the specific cross-encoder model if used. Flag that rerank adds 30-100ms latency on top-30.
4. Evaluation plan. Recall@10 is the primary retriever metric. MRR for multi-answer. Baseline first, incremental improvements measured against it.

Refuse to recommend dense-only for corpora with named entities, error codes, or product SKUs unless the user has evidence dense handles exact matches. Refuse to skip reranking for high-stakes retrieval (legal, medical) where the final top-5 decides the user's answer.
```

## Exercícios

1. **Fácil.** Implemente o `hybrid_search` acima em um corpus de 500 documentos. Teste 20 consultas. Compare recall@5 entre apenas BM25, apenas densa e híbrida.
2. **Médio.** Adicione o cálculo de MRR. Para cada consulta de teste com um documento correto conhecido, encontre a posição do documento correto nos rankings de BM25, densa e híbrida. Relate o MRR para cada um.
3. **Difícil.** Faça fine-tuning de um codificador denso no seu domínio usando `MultipleNegativesRankingLoss` (Sentence Transformers). Construa um conjunto de treinamento a partir de 500 pares consulta-documento. Compare a revocação antes e depois do fine-tuning.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| BM25 | Busca por palavra-chave | Okapi BM25. Pontua documentos por frequência do termo, IDF e comprimento. |
| Recuperação densa | Busca vetorial | Codifica consulta + doc em vetores, encontra vizinhos mais próximos. |
| Bi-encoder | Modelo de embedding | Codifica consulta e doc independentemente. Rápido na hora da consulta. |
| Cross-encoder | Modelo reranker | Codifica consulta + doc juntos. Lento, porém preciso. |
| RRF | Fusão de rankings | Combina dois rankings somando `1/(k + rank)`. |
| Recall@k | Métrica de recuperação | Fração das consultas em que um documento relevante está entre os k melhores. |

## Leitura complementar

- [Robertson and Zaragoza (2009). The Probabilistic Relevance Framework: BM25 and Beyond](https://www.staff.city.ac.uk/~sbrp622/papers/foundations_bm25_review.pdf) — o tratamento definitivo de BM25.
- [Karpukhin et al. (2020). Dense Passage Retrieval for Open-Domain QA](https://arxiv.org/abs/2004.04906) — DPR, o bi-encoder canônico.
- [Formal et al. (2021). SPLADE: Sparse Lexical and Expansion Model](https://arxiv.org/abs/2107.05720) — o recuperador esparso aprendido que fecha a lacuna com a busca densa.
- [Cormack, Clarke, Büttcher (2009). Reciprocal Rank Fusion outperforms Condorcet and individual Rank Learning Methods](https://plg.uwaterloo.ca/~gvcormac/cormacksigir09-rrf.pdf) — artigo do RRF.
- [Khattab and Zaharia (2020). ColBERT: Efficient and Effective Passage Search](https://arxiv.org/abs/2004.12832) — recuperação por interação tardia.
