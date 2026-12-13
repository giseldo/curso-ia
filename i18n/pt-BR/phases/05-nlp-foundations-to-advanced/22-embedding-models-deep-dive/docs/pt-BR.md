# Modelos de Embedding — O Mergulho Profundo de 2026

> O Word2Vec dava um vetor por palavra. Modelos de embedding modernos dão um vetor por passagem, cross-lingual, com visões densa, esparsa e multi-vetor, dimensionados para caber no seu índice. Escolha errado e seu RAG recupera a coisa errada.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 03 (Word2Vec), Fase 5 · 14 (Recuperação de Informação)
**Tempo:** ~60 minutos

## O problema

Seu sistema RAG recupera a passagem errada 40% das vezes. O culpado raramente é o banco de vetores ou o prompt. É o modelo de embedding.

Escolher um embedding em 2026 significa escolher entre cinco eixos:

1. **Denso vs esparso vs multi-vetor.** Um vetor por passagem, ou um por token, ou um bag of words esparso ponderado.
2. **Cobertura de idiomas.** Modelos monolíngues em inglês ainda vencem em tarefas apenas em inglês. Modelos multilíngues vencem quando os corpora são mistos.
3. **Comprimento de contexto.** 512 tokens vs 8.192 vs 32.768 — e a capacidade efetiva real costuma ser 60-70% do máximo anunciado.
4. **Orçamento de dimensão.** 3.072 floats em precisão total = 12 KB por vetor. Com 100M de vetores, o armazenamento custa $1.300/mês. O truncamento Matryoshka reduz isso em 4×.
5. **Aberto vs hospedado.** Pesos abertos significam que você controla a stack e os dados. Hospedado significa trocar controle por estar sempre atualizado.

Esta lição nomeia os tradeoffs para que você possa escolher com base em evidências, não no que foi popular no último trimestre.

## O conceito

![Embeddings densos, esparsos e multi-vetor](../assets/embedding-modes.svg)

**Embeddings densos.** Um vetor por passagem (geralmente 384-3.072 dimensões). A similaridade do cosseno ranqueia passagens por proximidade semântica. OpenAI `text-embedding-3-large`, modo denso do BGE-M3, Voyage-3. Escolha padrão.

**Embeddings esparsos.** Estilo SPLADE. Um transformer prevê um peso para cada token do vocabulário e zera a maioria deles. O resultado é um vetor esparso de tamanho |vocab|. Captura correspondência lexical (como BM25), mas com pesos de termos aprendidos. Forte em consultas com muitas palavras-chave.

**Multi-vetor (interação tardia / late interaction).** ColBERTv2, Jina-ColBERT. Um vetor por token. Pontuação com MaxSim: para cada token da consulta, encontre o token mais semelhante do documento e some as pontuações. Mais caro para armazenar e pontuar, mas vence em consultas longas e corpora específicos de domínio.

**BGE-M3: todos os três de uma vez.** Um único modelo gera representações densa, esparsa e multi-vetor simultaneamente. Cada uma pode ser consultada independentemente; as pontuações se fundem por soma ponderada. O padrão de 2026 quando você quer flexibilidade a partir de um único checkpoint.

**Matryoshka Representation Learning.** Treinado para que as primeiras N dimensões do vetor formem um embedding independente útil. Trunque um vetor de 1.536 dimensões para 256 dimensões e pague ~1% de acurácia por 6× de economia de armazenamento. Suportado por OpenAI text-3, Cohere v4, Voyage-4, Jina v5, Gemini Embedding 2, Nomic v1.5+.

### O ranking MTEB conta uma história parcial

Massive Text Embedding Benchmark — 56 tarefas em 8 tipos de tarefa no lançamento (2022), expandido para 100+ tarefas no MTEB v2. No início de 2026, o Gemini Embedding 2 lidera a recuperação (67,71 MTEB-R). O Cohere embed-v4 lidera o geral (65,2 MTEB). O BGE-M3 lidera multilíngue de pesos abertos (63,0). O ranking é necessário, mas não suficiente — sempre faça benchmark no seu domínio.

### O padrão em três camadas

| Caso de uso | Padrão |
|-------------|--------|
| Primeira passada rápida | Bi-encoder denso (BGE-M3, text-3-small) |
| Reforço de recall | Esparso (SPLADE, BGE-M3 esparso) + fusão RRF |
| Precisão no top-50 | Multi-vetor (ColBERTv2) ou reranker cross-encoder |

A maioria das stacks de produção usa todos os três.

```figure
gx-matryoshka
```

## Construa na prática

### Passo 1: baseline — embeddings densos com Sentence-BERT

```python
from sentence_transformers import SentenceTransformer
import numpy as np

encoder = SentenceTransformer("BAAI/bge-small-en-v1.5")
corpus = [
    "The first iPhone launched in 2007.",
    "Apple released the iPod in 2001.",
    "Android is an operating system from Google.",
]
emb = encoder.encode(corpus, normalize_embeddings=True)

query = "When was the iPhone released?"
q_emb = encoder.encode([query], normalize_embeddings=True)[0]
scores = emb @ q_emb
print(sorted(enumerate(scores), key=lambda x: -x[1]))
```

`normalize_embeddings=True` torna o produto escalar igual à similaridade do cosseno. Sempre defina isso.

### Passo 2: truncamento Matryoshka

```python
def truncate(vectors, dim):
    out = vectors[:, :dim]
    return out / np.linalg.norm(out, axis=1, keepdims=True)

emb_256 = truncate(emb, 256)
emb_128 = truncate(emb, 128)
```

Renormalize após o truncamento. Nomic v1.5, OpenAI text-3 e Voyage-4 são treinados para que isso seja sem perdas nos primeiros níveis. Modelos não-Matryoshka (Sentence-BERT original) degradam fortemente quando truncados.

### Passo 3: multifuncionalidade do BGE-M3

```python
from FlagEmbedding import BGEM3FlagModel

model = BGEM3FlagModel("BAAI/bge-m3", use_fp16=True)

output = model.encode(
    corpus,
    return_dense=True,
    return_sparse=True,
    return_colbert_vecs=True,
)
# output["dense_vecs"]:    (n_docs, 1024)
# output["lexical_weights"]: lista de dict {token_id: weight}
# output["colbert_vecs"]:  lista de arrays (n_tokens, 1024)
```

Três índices, uma chamada de inferência. Fusão de pontuações:

```python
dense_score = ... # cosseno sobre dense_vecs
sparse_score = model.compute_lexical_matching_score(q_lex, d_lex)
colbert_score = model.colbert_score(q_col, d_col)
final = 0.4 * dense_score + 0.2 * sparse_score + 0.4 * colbert_score
```

Ajuste os pesos no seu domínio.

### Passo 4: avaliação MTEB em uma tarefa customizada

```python
from mteb import MTEB

tasks = ["ArguAna", "SciFact", "NFCorpus"]
evaluation = MTEB(tasks=tasks)
results = evaluation.run(encoder, output_folder="./mteb-results")
```

Execute seus modelos candidatos em um subconjunto *representativo*. Não confie apenas na posição do ranking — seu domínio importa.

### Passo 5: cosseno artesanal do zero

Veja `code/main.py`. Embeddings médios com Hashing Trick (apenas stdlib). Não compete com embeddings de transformer, mas mostra o formato: tokenizar → vetor → normalizar → produto escalar.

## Armadilhas

- **Mesmo modelo para consulta e documento.** Alguns modelos (Voyage, Jina-ColBERT) usam codificação assimétrica — consulta e documento passam por caminhos diferentes. Sempre verifique o model card.
- **Prefixo ausente.** Modelos `bge-*` precisam de `"Represent this sentence for searching relevant passages: "` prefixado às consultas. Diferença de 3-5 pontos no recall se você esquecer.
- **Corte excessivo de Matryoshka.** 1.536 → 256 geralmente é seguro. 1.536 → 64 não é. Valide no seu conjunto de avaliação.
- **Truncamento de contexto.** A maioria dos modelos trunca silenciosamente entradas acima do comprimento máximo. Documentos longos precisam de chunking (veja lição 23).
- **Ignorar a cauda de latência.** Pontuações do MTEB escondem a latência p99. Um modelo de 600M pode superar um modelo de 335M por 2 pontos, mas custar 3× mais por consulta.

## Use na prática

A stack de 2026:

| Situação | Escolha |
|----------|---------|
| Apenas inglês, rápido, API | `text-embedding-3-large` ou `voyage-3-large` |
| Pesos abertos, inglês | `BAAI/bge-large-en-v1.5` |
| Pesos abertos, multilíngue | `BAAI/bge-m3` ou `Qwen3-Embedding-8B` |
| Contexto longo (32k+) | Voyage-3-large, Cohere embed-v4, Qwen3-Embedding-8B |
| Implantação apenas em CPU | Nomic Embed v2 (137M params, MoE) |
| Restrição de armazenamento | Truncamento Matryoshka + quantização int8 |
| Consultas com muitas palavras-chave | Adicionar SPLADE esparso, fundir via RRF com denso |

Padrão de 2026: comece com BGE-M3 ou text-3-large, avalie no seu domínio com MTEB, troque se um modelo específico do domínio vencer por mais de 3 pontos.

## Entregue

Salve como `outputs/skill-embedding-picker.md`:

```markdown
---
name: embedding-picker
description: Pick embedding model, dimension, and retrieval mode for a given corpus and deployment.
version: 1.0.0
phase: 5
lesson: 22
tags: [nlp, embeddings, retrieval]
---

Given a corpus (size, languages, domain, avg length), deployment target (cloud / edge / on-prem), latency budget, and storage budget, output:

1. Model. Named checkpoint or API. One-sentence reason.
2. Dimension. Full / Matryoshka-truncated / int8-quantized. Reason tied to storage budget.
3. Mode. Dense / sparse / multi-vector / hybrid. Reason.
4. Query prefix / template if required by the model card.
5. Evaluation plan. MTEB tasks relevant to domain + held-out domain eval with nDCG@10.

Refuse recommendations that truncate Matryoshka to <64 dims without domain validation. Refuse ColBERTv2 for corpora under 10k passages (overhead not justified). Flag long-document corpora (>8k tokens) routed to models with 512-token windows.
```

## Exercícios

1. **Fácil.** Codifique 100 frases com `bge-small-en-v1.5` na dimensão completa (384) e depois em Matryoshka 128. Meça a queda de MRR em 10 consultas.
2. **Médio.** Compare BGE-M3 denso, esparso e colbert em 500 passagens do seu domínio. Qual vence no recall@10? A fusão RRF supera o melhor modo isolado?
3. **Difícil.** Execute o MTEB em três modelos candidatos nas suas 2 principais tarefas do domínio. Relate a pontuação MTEB, latência p99 em um lote de 100 consultas e $/1M consultas. Escolha o Pareto-ótimo.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Embedding denso | O vetor | Um vetor de tamanho fixo por texto. Similaridade do cosseno para ranqueamento. |
| Embedding esparso | BM25 aprendido | Um peso por token do vocabulário; maioria zeros; treinado ponta a ponta. |
| Multi-vetor | Estilo ColBERT | Um vetor por token; pontuação MaxSim; índice maior, melhor recall. |
| Matryoshka | Truque da boneca russa | As primeiras N dimensões são um embedding menor válido por si só. |
| MTEB | O benchmark | Massive Text Embedding Benchmark — 56 tarefas no lançamento, 100+ no v2. |
| BEIR | O benchmark de recuperação | 18 tarefas de recuperação zero-shot; frequentemente citado por robustez entre domínios. |
| Codificação assimétrica | Caminho de consulta ≠ doc | O modelo usa projeções diferentes para consultas e documentos. |

## Leitura adicional

- [Reimers, Gurevych (2019). Sentence-BERT](https://arxiv.org/abs/1908.10084) — o artigo do bi-encoder.
- [Muennighoff et al. (2022). MTEB: Massive Text Embedding Benchmark](https://arxiv.org/abs/2210.07316) — o artigo do ranking.
- [Chen et al. (2024). BGE-M3: Multi-lingual, Multi-functionality, Multi-granularity](https://arxiv.org/abs/2402.03216) — o modelo unificado de três modos.
- [Kusupati et al. (2022). Matryoshka Representation Learning](https://arxiv.org/abs/2205.13147) — o objetivo de treinamento em escada de dimensões.
- [Santhanam et al. (2022). ColBERTv2: Effective and Efficient Retrieval via Lightweight Late Interaction](https://arxiv.org/abs/2112.01488) — interação tardia em produção.
- [MTEB leaderboard on Hugging Face](https://huggingface.co/spaces/mteb/leaderboard) — rankings ao vivo.
