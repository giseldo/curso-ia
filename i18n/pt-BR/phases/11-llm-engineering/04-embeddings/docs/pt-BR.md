# Embeddings e Representações Vetoriais

> Texto é discreto. Matemática é contínua. Toda vez que você pede a um LLM para encontrar documentos "semelhantes", comparar significados ou buscar além de palavras-chave, você está dependendo de uma ponte entre esses dois mundos. Essa ponte é um embedding. Se você não entende embeddings, você não entende a IA moderna. Você apenas a usa.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 11, Lição 01 (Engenharia de Prompt)
**Tempo:** ~75 minutos
**Relacionado:** Fase 5 · 22 (Mergulho Profundo em Modelos de Embedding) cobre denso vs esparso vs multi-vetor, truncamento Matryoshka e seleção de modelo por eixo. Esta lição foca no pipeline de produção (bancos vetoriais, HNSW, matemática de similaridade). Leia a Fase 5 · 22 antes de escolher um modelo.

## Objetivos de aprendizagem

- Gerar embeddings de texto usando provedores de API e modelos de código aberto, e calcular a similaridade de cosseno entre eles
- Explicar por que embeddings resolvem o problema de incompatibilidade de vocabulário que a busca por palavras-chave não consegue tratar
- Construir um índice de busca semântica que recupera documentos por significado em vez de correspondência exata de palavras-chave
- Avaliar a qualidade de embeddings usando benchmarks de recuperação (precision@k, recall) e escolher o modelo de embedding certo para sua tarefa

## O problema

Você tem 10.000 tickets de suporte. Um cliente escreve "my payment didn't go through." Você precisa encontrar tickets passados semelhantes. A busca por palavras-chave encontra tickets contendo "payment" e "didn't go through." Ela perde "transaction failed", "charge was declined" e "billing error". Esses tickets descrevem exatamente o mesmo problema com palavras completamente diferentes.

Esse é o problema de incompatibilidade de vocabulário (vocabulary mismatch). A linguagem humana tem dezenas de formas de dizer a mesma coisa. A busca por palavras-chave trata cada palavra como um símbolo independente sem significado. Ela não sabe que "declined" e "didn't go through" se referem ao mesmo conceito.

Você precisa de uma representação de texto onde o significado, não a grafia, determina a similaridade. Você precisa de uma forma de colocar "my payment didn't go through" e "transaction was declined" próximos em algum espaço matemático, enquanto empurra "my payment arrived on time" para longe apesar de compartilhar a palavra "payment".

Essa representação é um embedding.

## O conceito

### O que é um Embedding?

Um embedding é um vetor denso de números de ponto flutuante que representa o significado de um texto. A palavra "denso" importa — cada dimensão carrega informação, ao contrário de representações esparsas (bag-of-words, TF-IDF) onde a maioria das dimensões é zero.

"The cat sat on the mat" se torna algo como `[0.023, -0.041, 0.087, ..., 0.012]` — uma lista de 768 a 3072 números dependendo do modelo. Esses números codificam significado. Você nunca os inspeciona diretamente. Você os compara.

### A Revolução do Word2Vec

Em 2013, Tomas Mikolov e colegas no Google publicaram o Word2Vec. A sacada central: treinar uma rede neural para prever uma palavra a partir de suas vizinhas (ou vizinhas a partir de uma palavra), e os pesos da camada oculta se tornam representações vetoriais significativas.

O resultado famoso:

```
king - man + woman = queen
```

A aritmética vetorial em embeddings de palavras captura relações semânticas. A direção de "man" para "woman" é aproximadamente a mesma que a direção de "king" para "queen". Esse foi o momento em que a área percebeu que a geometria podia codificar significado.

O Word2Vec produzia vetores de 300 dimensões. Cada palavra recebia um vetor independentemente do contexto. "Bank" em "river bank" e "bank account" tinha o mesmo embedding. Essa limitação impulsionou a década seguinte de pesquisa.

### De Palavras para Frases

Embeddings de palavras representam tokens individuais. Sistemas em produção precisam gerar embeddings de frases inteiras, parágrafos ou documentos. Quatro abordagens surgiram:

**Média (Averaging)**: calcular a média de todos os vetores de palavras na frase. Barato, com perda de informação, surpreendentemente decente para textos curtos. Perde totalmente a ordem das palavras — "dog bites man" e "man bites dog" recebem embeddings idênticos.

**Token CLS**: modelos transformer (BERT, 2018) geram um embedding especial de token [CLS] que representa toda a entrada. Melhor do que a média, mas o token [CLS] foi treinado para previsão da próxima frase, não para similaridade.

**Aprendizado contrastivo**: treinar o modelo explicitamente para aproximar pares semelhantes e afastar pares diferentes. O Sentence-BERT (Reimers & Gurevych, 2019) usou essa abordagem e se tornou a base para modelos modernos de embedding. Dados "How do I reset my password?" e "I need to change my password", o modelo aprende que eles devem ter vetores quase idênticos.

**Embeddings ajustados por instrução (Instruction-tuned)**: a abordagem mais recente. Modelos como E5 e GTE aceitam um prefixo de tarefa ("search_query:", "search_document:") que informa ao modelo que tipo de embedding produzir. Isso permite que um modelo atenda a múltiplas tarefas.

```mermaid
graph LR
    subgraph "2013: Word2Vec"
        W1["king"] --> V1["[0.2, -0.1, ...]"]
        W2["queen"] --> V2["[0.3, -0.2, ...]"]
    end

    subgraph "2019: Sentence-BERT"
        S1["How do I reset my password?"] --> E1["[0.04, 0.12, ...]"]
        S2["I need to change my password"] --> E2["[0.05, 0.11, ...]"]
    end

    subgraph "2024: Instruction-Tuned"
        I1["search_query: password reset"] --> T1["[0.08, 0.09, ...]"]
        I2["search_document: To reset your password, click..."] --> T2["[0.07, 0.10, ...]"]
    end
```

### Modelos Modernos de Embedding

O mercado se estabilizou em algumas opções de nível de produção (pontuações MTEB do início de 2026, MTEB v2):

| Modelo | Provedor | Dimensões | MTEB | Contexto | Custo / 1M tokens |
|--------|----------|-----------|------|----------|-------------------|
| Gemini Embedding 2 | Google | 3072 (Matryoshka) | 67.7 (retrieval) | 8192 | $0.15 |
| embed-v4 | Cohere | 1024 (Matryoshka) | 65.2 | 128K | $0.12 |
| voyage-4 | Voyage AI | 1024/2048 (Matryoshka) | 66.8 | 32K | $0.12 |
| text-embedding-3-large | OpenAI | 3072 (Matryoshka) | 64.6 | 8192 | $0.13 |
| text-embedding-3-small | OpenAI | 1536 (Matryoshka) | 62.3 | 8192 | $0.02 |
| BGE-M3 | BAAI | 1024 (dense+sparse+ColBERT) | 63.0 multilingual | 8192 | Pesos abertos |
| Qwen3-Embedding | Alibaba | 4096 (Matryoshka) | 66.9 | 32K | Pesos abertos |
| Nomic-embed-v2 | Nomic | 768 (Matryoshka) | 63.1 | 8192 | Pesos abertos |

O MTEB (Massive Text Embedding Benchmark) v2 cobre mais de 100 tarefas entre recuperação, classificação, agrupamento, reranking e resumo. Quanto maior, melhor. Até 2026, modelos de pesos abertos (Qwen3-Embedding, BGE-M3) igualam ou superam modelos hospedados fechados na maioria dos eixos. O Gemini Embedding 2 lidera em recuperação pura; Voyage/Cohere lideram domínios específicos (finanças, direito, código). Sempre faça benchmark nas suas próprias consultas antes de se comprometer.

### Métricas de Similaridade

Dados dois vetores de embedding, há três maneiras de medir o quão semelhantes eles são:

**Similaridade de cosseno**: o cosseno do ângulo entre dois vetores. Varia de -1 (oposto) a 1 (direção idêntica). Ignora a magnitude — uma frase de 10 palavras e um documento de 500 palavras podem pontuar 1,0 se apontarem na mesma direção. Esse é o padrão para 90% dos casos de uso.

```math
\mathop{\mathrm{cosine\_sim}}(a, b) = \frac{\mathop{\mathrm{dot}}(a, b)}{\lVert a \rVert \cdot \lVert b \rVert}
```

**Produto escalar (Dot product)**: o produto interno bruto de dois vetores. Idêntico à similaridade de cosseno quando os vetores estão normalizados (comprimento unitário). Mais rápido de calcular. Os embeddings da OpenAI são normalizados, então produto escalar e cosseno dão o mesmo ranqueamento.

```math
\mathop{\mathrm{dot}}(a, b) = \sum_i a_i b_i
```

**Distância Euclidiana (L2)**: distância em linha reta no espaço vetorial. Menor = mais semelhante. Sensível a diferenças de magnitude. Use quando a posição absoluta no espaço importa, não apenas a direção.

```math
\mathop{\mathrm{L2}}(a, b) = \sqrt{\sum_i (a_i - b_i)^2}
```

Quando usar qual:

| Métrica | Use quando | Evite quando |
|---------|------------|--------------|
| Similaridade de cosseno | Comparar textos de tamanhos diferentes; maioria das tarefas de recuperação | A magnitude carrega informação |
| Produto escalar | Embeddings já estão normalizados; velocidade máxima | Vetores têm magnitudes variadas |
| Distância Euclidiana | Agrupamento (clustering); problemas espaciais de vizinho mais próximo | Comparar documentos de tamanhos muito diferentes |

### Bancos Vetoriais e HNSW

Uma busca de similaridade por força bruta compara a consulta contra cada vetor armazenado. Com 1 milhão de vetores de 1536 dimensões, são 1,5 bilhão de operações de multiplicação e soma por consulta. Lento demais.

Bancos vetoriais resolvem isso com algoritmos de Vizinho Mais Próximo Aproximado (ANN). O algoritmo dominante é o HNSW (Hierarchical Navigable Small World):

1. Constrói um grafo multicamadas de vetores
2. Camadas superiores são esparsas — conexões de longo alcance entre clusters distantes
3. Camadas inferiores são densas — conexões refinadas entre vetores próximos
4. A busca começa na camada superior, descendo de forma gulosa para refinar
5. Retorna os top-k resultados aproximados em tempo $O(\log n)$ em vez de $O(n)$

O HNSW troca uma pequena perda de acurácia (tipicamente 95-99% de recall) por ganhos massivos de velocidade. Com 10 milhões de vetores, força bruta leva segundos. O HNSW leva milissegundos.

```mermaid
graph TD
    subgraph "Camadas HNSW"
        L2["Camada 2 (esparsa)"] -->|"saltos longos"| L1["Camada 1 (média)"]
        L1 -->|"saltos curtos"| L0["Camada 0 (densa, todos os vetores)"]
    end

    Q["Vetor de consulta"] -->|"entra pelo topo"| L2
    L0 -->|"vizinhos mais próximos"| R["Resultados Top-k"]
```

Opções em produção:

| Banco de dados | Tipo | Melhor para | Escala máxima |
|----------------|------|-------------|---------------|
| Pinecone | SaaS gerenciado | Produção zero-ops | Bilhões |
| Weaviate | Código aberto | Self-hosted, busca híbrida | 100M+ |
| Qdrant | Código aberto | Alto desempenho, filtragem | 100M+ |
| ChromaDB | Embarcado | Prototipagem, dev local | 1M |
| pgvector | Extensão Postgres | Já usando Postgres | 10M |
| FAISS | Biblioteca | Em processo, pesquisa | 1B+ |

### Estratégias de Chunking

Documentos são longos demais para serem transformados em um único vetor. Um PDF de 50 páginas cobre dezenas de tópicos — seu embedding se torna uma média de tudo, semelhante a nada específico. Você divide documentos em chunks e gera o embedding de cada um.

**Chunking de tamanho fixo**: dividir a cada N tokens com sobreposição de M tokens. Simples e previsível. Funciona bem quando documentos não têm estrutura clara. Um chunk de 512 tokens com sobreposição de 50 tokens: chunk 1 são tokens 0-511, chunk 2 são tokens 462-973.

**Chunking baseado em frases**: dividir nos limites de frases, agrupando frases até atingir o limite de tokens. Cada chunk tem pelo menos uma frase completa. Melhor que tamanho fixo porque você nunca corta um pensamento ao meio.

**Chunking recursivo**: tentar dividir no maior limite primeiro (cabeçalhos de seção). Se ainda for grande demais, tentar limites de parágrafo. Depois limites de frase. Depois limites de caracteres. Esse é o `RecursiveCharacterTextSplitter` do LangChain e funciona bem para corpora de formato misto.

**Chunking semântico**: gerar o embedding de cada frase e agrupar frases consecutivas cujos embeddings são semelhantes. Quando a similaridade dos embeddings cai abaixo de um limiar, iniciar um novo chunk. Caro (exige gerar embedding de cada frase individualmente), mas produz os chunks mais coerentes.

| Estratégia | Complexidade | Qualidade | Melhor para |
|------------|--------------|-----------|-------------|
| Tamanho fixo | Baixa | Decente | Texto não estruturado, logs |
| Baseado em frases | Baixa | Boa | Artigos, e-mails |
| Recursivo | Média | Boa | Markdown, HTML, documentos mistos |
| Semântico | Alta | Melhor | Qualidade crítica de recuperação |

O ponto ideal para a maioria dos sistemas: chunks de 256-512 tokens com sobreposição de 50 tokens.

### Bi-Encoders vs Cross-Encoders

Um bi-encoder gera o embedding da consulta e dos documentos de forma independente, depois compara os vetores. Rápido — você gera o embedding da consulta uma vez e compara contra embeddings de documentos pré-computados. É isso que você usa para recuperação.

Um cross-encoder recebe a consulta e um documento como uma única entrada e gera uma pontuação de relevância. Lento — ele processa cada par consulta-documento através do modelo completo. Mas muito mais preciso porque consegue aplicar atenção entre tokens da consulta e do documento simultaneamente.

O padrão em produção: bi-encoder recupera os top-100 candidatos, cross-encoder faz o reranking deles para top-10. Esse é o pipeline retrieve-then-rerank.

```mermaid
graph LR
    Q["Consulta"] --> BE["Bi-Encoder: gera embedding da consulta"]
    BE --> VS["Busca vetorial: top 100"]
    VS --> CE["Cross-Encoder: rerank"]
    CE --> R["Resultados Top 10"]
```

Modelos de reranking: Cohere Rerank 3.5 ($2 por 1000 consultas), BGE-reranker-v2 (gratuito, código aberto), Jina Reranker v2 (gratuito, código aberto).

### Embeddings Matryoshka

Embeddings tradicionais são tudo ou nada. Um vetor de 1536 dimensões usa 1536 floats. Você não pode truncar para 256 dimensões sem retreinar.

O Matryoshka Representation Learning (Kusupati et al., 2022) corrige isso. O modelo é treinado para que as primeiras N dimensões capturem as informações mais importantes, como uma boneca russa. Truncar um embedding Matryoshka de 1536-d para 256 dimensões perde alguma acurácia, mas continua funcional.

Os modelos `text-embedding-3-small` e `text-embedding-3-large` da OpenAI suportam truncamento Matryoshka via parâmetro `dimensions`. Solicitar 256 dimensões em vez de 1536 reduz o armazenamento em 6x com cerca de 3-5% de perda de acurácia em benchmarks MTEB.

### Quantização Binária

Um embedding de 1536 dimensões armazenado como float32 usa 6.144 bytes. Multiplique por 10 milhões de documentos: 61 GB apenas para vetores.

A quantização binária converte cada float em um único bit: valores positivos viram 1, valores negativos viram 0. O armazenamento cai de 6.144 bytes para 192 bytes — uma redução de 32x. A similaridade é calculada usando distância de Hamming (contar bits diferentes), o que CPUs conseguem fazer em uma única instrução.

A perda de acurácia fica em torno de 5-10% no recall de recuperação. O padrão comum: quantização binária para a busca de primeira passagem sobre milhões de vetores, depois repontuar os top-1000 com vetores de precisão total. Isso dá 95%+ da acurácia de precisão total com 32x menos memória.

```figure
cosine-similarity
```

## Construa na prática

Construímos um mecanismo de busca semântica do zero. Sem banco vetorial. Sem API externa de embedding. Python puro com numpy para a matemática.

### Passo 1: Chunking de Texto

```python
def chunk_text(text, chunk_size=200, overlap=50):
    words = text.split()
    chunks = []
    start = 0
    while start < len(words):
        end = start + chunk_size
        chunk = " ".join(words[start:end])
        chunks.append(chunk)
        start += chunk_size - overlap
    return chunks


def chunk_by_sentences(text, max_chunk_tokens=200):
    sentences = text.replace("\n", " ").split(".")
    sentences = [s.strip() + "." for s in sentences if s.strip()]
    chunks = []
    current_chunk = []
    current_length = 0
    for sentence in sentences:
        sentence_length = len(sentence.split())
        if current_length + sentence_length > max_chunk_tokens and current_chunk:
            chunks.append(" ".join(current_chunk))
            current_chunk = []
            current_length = 0
        current_chunk.append(sentence)
        current_length += sentence_length
    if current_chunk:
        chunks.append(" ".join(current_chunk))
    return chunks
```

### Passo 2: Construindo Embeddings do Zero

Implementamos um embedding denso simples usando TF-IDF com normalização L2. Isso não é um embedding neural, mas segue o mesmo contrato: entra texto, sai vetor de tamanho fixo, textos semelhantes produzem vetores semelhantes.

```python
import math
import numpy as np
from collections import Counter

class SimpleEmbedder:
    def __init__(self):
        self.vocab = []
        self.idf = []
        self.word_to_idx = {}

    def fit(self, documents):
        vocab_set = set()
        for doc in documents:
            vocab_set.update(doc.lower().split())
        self.vocab = sorted(vocab_set)
        self.word_to_idx = {w: i for i, w in enumerate(self.vocab)}
        n = len(documents)
        self.idf = np.zeros(len(self.vocab))
        for i, word in enumerate(self.vocab):
            doc_count = sum(1 for doc in documents if word in doc.lower().split())
            self.idf[i] = math.log((n + 1) / (doc_count + 1)) + 1

    def embed(self, text):
        words = text.lower().split()
        count = Counter(words)
        total = len(words) if words else 1
        vec = np.zeros(len(self.vocab))
        for word, freq in count.items():
            if word in self.word_to_idx:
                tf = freq / total
                vec[self.word_to_idx[word]] = tf * self.idf[self.word_to_idx[word]]
        norm = np.linalg.norm(vec)
        if norm > 0:
            vec = vec / norm
        return vec
```

### Passo 3: Funções de Similaridade

```python
def cosine_similarity(a, b):
    dot = np.dot(a, b)
    norm_a = np.linalg.norm(a)
    norm_b = np.linalg.norm(b)
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return float(dot / (norm_a * norm_b))


def dot_product(a, b):
    return float(np.dot(a, b))


def euclidean_distance(a, b):
    return float(np.linalg.norm(a - b))
```

### Passo 4: Índice Vetorial com Busca por Força Bruta

```python
class VectorIndex:
    def __init__(self):
        self.vectors = []
        self.texts = []
        self.metadata = []

    def add(self, vector, text, meta=None):
        self.vectors.append(vector)
        self.texts.append(text)
        self.metadata.append(meta or {})

    def search(self, query_vector, top_k=5, metric="cosine"):
        scores = []
        for i, vec in enumerate(self.vectors):
            if metric == "cosine":
                score = cosine_similarity(query_vector, vec)
            elif metric == "dot":
                score = dot_product(query_vector, vec)
            elif metric == "euclidean":
                score = -euclidean_distance(query_vector, vec)
            else:
                raise ValueError(f"Unknown metric: {metric}")
            scores.append((i, score))
        scores.sort(key=lambda x: x[1], reverse=True)
        results = []
        for idx, score in scores[:top_k]:
            results.append({
                "text": self.texts[idx],
                "score": score,
                "metadata": self.metadata[idx],
                "index": idx
            })
        return results

    def size(self):
        return len(self.vectors)
```

### Passo 5: O Mecanismo de Busca Semântica

```python
class SemanticSearchEngine:
    def __init__(self, chunk_size=200, overlap=50):
        self.embedder = SimpleEmbedder()
        self.index = VectorIndex()
        self.chunk_size = chunk_size
        self.overlap = overlap

    def index_documents(self, documents, source_names=None):
        all_chunks = []
        all_sources = []
        for i, doc in enumerate(documents):
            chunks = chunk_text(doc, self.chunk_size, self.overlap)
            all_chunks.extend(chunks)
            name = source_names[i] if source_names else f"doc_{i}"
            all_sources.extend([name] * len(chunks))
        self.embedder.fit(all_chunks)
        for chunk, source in zip(all_chunks, all_sources):
            vec = self.embedder.embed(chunk)
            self.index.add(vec, chunk, {"source": source})
        return len(all_chunks)

    def search(self, query, top_k=5, metric="cosine"):
        query_vec = self.embedder.embed(query)
        return self.index.search(query_vec, top_k, metric)

    def search_with_scores(self, query, top_k=5):
        results = self.search(query, top_k)
        return [
            {
                "text": r["text"][:200],
                "source": r["metadata"].get("source", "unknown"),
                "score": round(r["score"], 4)
            }
            for r in results
        ]
```

### Passo 6: Comparando Métricas de Similaridade

```python
def compare_metrics(engine, query, top_k=3):
    results = {}
    for metric in ["cosine", "dot", "euclidean"]:
        hits = engine.search(query, top_k=top_k, metric=metric)
        results[metric] = [
            {"score": round(h["score"], 4), "preview": h["text"][:80]}
            for h in hits
        ]
    return results
```

## Use na prática

Com uma API de embedding em produção, a arquitetura permanece idêntica. Apenas o embedder muda:

```python
from openai import OpenAI

client = OpenAI()

def openai_embed(texts, model="text-embedding-3-small", dimensions=None):
    kwargs = {"model": model, "input": texts}
    if dimensions:
        kwargs["dimensions"] = dimensions
    response = client.embeddings.create(**kwargs)
    return [item.embedding for item in response.data]
```

Truncamento Matryoshka com a OpenAI — mesmo modelo, menos dimensões, menor armazenamento:

```python
full = openai_embed(["semantic search query"], dimensions=1536)
compact = openai_embed(["semantic search query"], dimensions=256)
```

O vetor de 256-d usa 6x menos armazenamento. Para 10 milhões de documentos, são 10 GB contra 61 GB. A perda de acurácia é de aproximadamente 3-5% em benchmarks padrão.

Para reranking com Cohere:

```python
import cohere

co = cohere.ClientV2()

results = co.rerank(
    model="rerank-v3.5",
    query="What is the refund policy?",
    documents=["Full refund within 30 days...", "No refunds after 90 days..."],
    top_n=3
)
```

Para embeddings locais sem dependência de API:

```python
from sentence_transformers import SentenceTransformer

model = SentenceTransformer("BAAI/bge-small-en-v1.5")
embeddings = model.encode(["semantic search query", "another document"])
```

A classe `VectorIndex` da nossa implementação funciona com qualquer um desses. Troque a função de embedding, mantenha a lógica de busca.

## Entregue

Esta lição produz:
- `outputs/prompt-embedding-advisor.md` -- um prompt para escolher modelos de embedding e estratégias para casos de uso específicos
- `outputs/skill-embedding-patterns.md` -- uma skill que ensina agentes a usar embeddings de forma eficaz em produção

## Exercícios

1. **Comparação de métricas**: execute as mesmas 5 consultas contra os documentos de exemplo usando similaridade de cosseno, produto escalar e distância euclidiana. Registre os top-3 resultados de cada uma. Para quais consultas as métricas discordam? Por quê?

2. **Experimento de tamanho de chunk**: indexe os documentos de exemplo com tamanhos de chunk de 50, 100, 200 e 500 palavras. Para cada um, execute 5 consultas e registre a pontuação de similaridade top-1. Plote a relação entre tamanho de chunk e qualidade de recuperação. Encontre o ponto onde chunks maiores começam a prejudicar.

3. **Simulação Matryoshka**: construa um `SimpleEmbedder` que produza vetores de 500-d. Trunque para 50, 100, 200 e 500 dimensões. Meça como o recall de recuperação degrada em cada truncamento. Isso simula o comportamento Matryoshka sem precisar do truque real de treinamento.

4. **Quantização binária**: pegue os embeddings do mecanismo de busca, converta-os para binário (1 se positivo, 0 se negativo) e implemente busca por distância de Hamming. Compare os top-10 resultados contra similaridade de cosseno em precisão total. Meça a porcentagem de sobreposição.

5. **Chunking baseado em frases**: substitua o chunking de tamanho fixo por `chunk_by_sentences`. Execute as mesmas consultas e compare as pontuações de recuperação. Respeitar limites de frases melhora os resultados?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Embedding | "Texto para números" | Um vetor denso onde a proximidade geométrica codifica similaridade semântica |
| Word2Vec | "O embedding original" | Modelo de 2013 que aprendeu vetores de palavras prevendo palavras de contexto; provou que aritmética vetorial codifica significado |
| Similaridade de cosseno | "Quão semelhantes são dois vetores" | Cosseno do ângulo entre vetores; 1 = direção idêntica, 0 = ortogonal, -1 = oposto |
| HNSW | "Busca vetorial rápida" | Grafo Hierarchical Navigable Small World — estrutura multicamadas que permite busca aproximada de vizinho mais próximo em $O(\log n)$ |
| Bi-encoder | "Gera embedding separado, compara rápido" | Codifica consulta e documento de forma independente em vetores; permite pré-computação e recuperação rápida |
| Cross-encoder | "Reranker lento, mas preciso" | Processa o par consulta-documento conjuntamente através do modelo completo; maior acurácia, sem pré-computação |
| Embeddings Matryoshka | "Vetores truncáveis" | Embeddings treinados para que as primeiras N dimensões capturem as informações mais importantes, permitindo armazenamento de tamanho variável |
| Quantização binária | "Embeddings de 1 bit" | Converter vetores float para binário (apenas bit de sinal) para redução de 32x no armazenamento com busca por distância de Hamming |
| Chunking | "Dividir docs para embedding" | Quebrar documentos em segmentos de 256-512 tokens para que cada um possa ser independentemente transformado em embedding e recuperado |
| Banco vetorial | "Mecanismo de busca para embeddings" | Armazenamento de dados otimizado para guardar vetores e realizar busca aproximada de vizinhos mais próximos em escala |
| Aprendizado contrastivo | "Treinar por comparação" | Abordagem de treinamento que aproxima embeddings de pares semelhantes e afasta embeddings de pares diferentes |
| MTEB | "O benchmark de embedding" | Massive Text Embedding Benchmark — 56 datasets em 8 tarefas; padrão para comparar modelos de embedding |

## Leitura complementar

- Mikolov et al., "Efficient Estimation of Word Representations in Vector Space" (2013) -- o artigo do Word2Vec que iniciou a revolução dos embeddings com a analogia rei-rainha
- Reimers & Gurevych, "Sentence-BERT: Sentence Embeddings using Siamese BERT-Networks" (2019) -- como treinar bi-encoders para similaridade em nível de frase, base dos modelos modernos de embedding
- Kusupati et al., "Matryoshka Representation Learning" (2022) -- a técnica por trás de embeddings de dimensão variável que a OpenAI adotou para o text-embedding-3
- Malkov & Yashunin, "Efficient and Robust Approximate Nearest Neighbor using Hierarchical Navigable Small World Graphs" (2018) -- o artigo do HNSW, o algoritmo por trás da maioria das buscas vetoriais em produção
- OpenAI Embeddings Guide (platform.openai.com/docs/guides/embeddings) -- referência prática para modelos text-embedding-3 incluindo redução de dimensão Matryoshka
- MTEB Leaderboard (huggingface.co/spaces/mteb/leaderboard) -- benchmark ao vivo comparando todos os modelos de embedding entre tarefas e idiomas
- [Muennighoff et al., "MTEB: Massive Text Embedding Benchmark" (EACL 2023)](https://arxiv.org/abs/2210.07316) -- o benchmark que define 8 categorias de tarefas (classificação, agrupamento, classificação de pares, reranking, recuperação, STS, resumo, mineração de bitextos) que o leaderboard reporta; leia antes de confiar em qualquer pontuação única do MTEB.
- [Sentence Transformers documentation](https://www.sbert.net/) -- referência canônica para bi-encoder vs cross-encoder, estratégias de pooling e o pipeline RAG ingest-split-embed-store que esta lição implementa.
