# Estratégias de Chunking para RAG

> A configuração de chunking influencia a qualidade da recuperação tanto quanto a escolha do modelo de embedding (Vectara NAACL 2025). Erre no chunking e nenhuma quantidade de reranking vai salvá-lo.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 5 · 14 (Recuperação de Informação), Fase 5 · 22 (Modelos de Embedding)
**Tempo:** ~60 minutos

## O problema

Você coloca um contrato de 50 páginas em um sistema RAG. O usuário pergunta: "Qual é a cláusula de rescisão?" O recuperador retorna a página de capa. Por quê? Porque o modelo foi treinado em chunks de 512 tokens e a cláusula de rescisão está 20 páginas adiante, dividida por uma quebra de página, sem palavras-chave locais ligando-a à consulta.

A correção não é "comprar um modelo de embedding melhor". A correção é o chunking. Qual tamanho? Sobreposição (overlap)? Onde dividir? Com contexto ao redor?

Benchmarks de fevereiro de 2026 mostram resultados surpreendentes:

- Estudo da Vectara de 2026: chunking recursivo de 512 tokens superou chunking semântico de 69% → 54% de acurácia.
- SPLADE + Mistral-8B no Natural Questions: a sobreposição trouxe zero benefício mensurável.
- Penhasco de contexto (Context cliff): a qualidade da resposta cai drasticamente em torno de 2.500 tokens de contexto.

A resposta "óbvia" (chunking semântico, 20% de sobreposição, 1000 tokens) frequentemente está errada. Esta lição constrói intuição para seis estratégias e diz quando recorrer a cada uma.

## O conceito

![Seis estratégias de chunking visualizadas em uma passagem](../assets/chunking.svg)

**Chunking fixo.** Divida a cada N caracteres ou tokens. Baseline mais simples. Quebra no meio da frase. Boa compressão, coerência ruim.

**Recursivo.** O `RecursiveCharacterTextSplitter` do LangChain. Tente dividir em `\n\n` primeiro, depois `\n`, depois `.`, depois espaço. Faz fallback de forma limpa. O padrão de 2026.

**Semântico.** Gere embedding para cada frase. Calcule a similaridade do cosseno entre frases adjacentes. Divida onde a similaridade cair abaixo de um limiar. Preserva coerência de tópico. Mais lento; às vezes produz pequenos fragmentos de 40 tokens que prejudicam a recuperação.

**Por frase (Sentence).** Divida nas fronteiras de frase. Uma frase por chunk ou uma janela de N frases. Iguala o chunking semântico até ~5k tokens por uma fração do custo.

**Documento-pai (Parent-document).** Armazene chunks-filho pequenos para recuperação *e* o chunk-pai maior para contexto. Recupere pelo filho; retorne o pai. Degrada graciosamente: chunks-filho ruins ainda retornam pais razoáveis.

**Chunking tardio (Late chunking, 2024).** Gere embeddings do documento inteiro em nível de token primeiro e depois faça pooling dos embeddings de tokens em embeddings de chunk. Preserva contexto entre chunks. Funciona com embedders de contexto longo (BGE-M3, Jina v3). Maior custo computacional.

**Recuperação contextual (Contextual retrieval, Anthropic, 2024).** Prefixe cada chunk com um resumo gerado por LLM de sua posição no documento ("Este chunk é a seção 3.2 das cláusulas de rescisão..."). Melhoria de 35-50% na recuperação no próprio benchmark da Anthropic. Caro para indexar.

### A regra que supera todo padrão

Combine o tamanho do chunk com o tipo de consulta:

| Tipo de consulta | Tamanho do chunk |
|------------------|------------------|
| Factual ("qual é o nome do CEO?") | 256-512 tokens |
| Analítica / multi-hop | 512-1024 tokens |
| Compreensão de seção inteira | 1024-2048 tokens |

Benchmark de 2026 da NVIDIA. O chunk deve ser grande o suficiente para conter a resposta mais contexto local, pequeno o suficiente para que os top-K retornos do recuperador foquem na resposta em vez de ruído de contexto.

```figure
n5-chunk-cuts
```

## Construa na prática

### Passo 1: chunking fixo e recursivo

```python
def chunk_fixed(text, size=512, overlap=0):
    step = size - overlap
    return [text[i:i + size] for i in range(0, len(text), step)]


def chunk_recursive(text, size=512, seps=("\n\n", "\n", ". ", " ")):
    if len(text) <= size:
        return [text]
    for sep in seps:
        if sep not in text:
            continue
        parts = text.split(sep)
        chunks = []
        buf = ""
        for p in parts:
            if len(p) > size:
                if buf:
                    chunks.append(buf)
                    buf = ""
                chunks.extend(chunk_recursive(p, size=size, seps=seps[1:] or (" ",)))
                continue
            candidate = buf + sep + p if buf else p
            if len(candidate) <= size:
                buf = candidate
            else:
                if buf:
                    chunks.append(buf)
                buf = p
        if buf:
            chunks.append(buf)
        return [c for c in chunks if c.strip()]
    return chunk_fixed(text, size)
```

### Passo 2: chunking semântico

```python
def chunk_semantic(text, encoder, threshold=0.6, min_chars=200, max_chars=2048):
    sentences = split_sentences(text)
    if not sentences:
        return []
    embs = encoder.encode(sentences, normalize_embeddings=True)
    chunks = [[sentences[0]]]
    for i in range(1, len(sentences)):
        sim = float(embs[i] @ embs[i - 1])
        current_len = sum(len(s) for s in chunks[-1])
        if sim < threshold and current_len >= min_chars:
            chunks.append([sentences[i]])
        else:
            chunks[-1].append(sentences[i])

    result = []
    for group in chunks:
        text_group = " ".join(group)
        if len(text_group) > max_chars:
            result.extend(chunk_recursive(text_group, size=max_chars))
        else:
            result.append(text_group)
    return result
```

Ajuste `threshold` no seu domínio. Alto demais → fragmentos. Baixo demais → um chunk gigante.

### Passo 3: documento-pai

```python
def chunk_parent_child(text, parent_size=2048, child_size=256):
    parents = chunk_recursive(text, size=parent_size)
    mapping = []
    for p_idx, parent in enumerate(parents):
        children = chunk_recursive(parent, size=child_size)
        for child in children:
            mapping.append({"child": child, "parent_idx": p_idx, "parent": parent})
    return mapping


def retrieve_parent(child_query, mapping, encoder, top_k=3):
    child_embs = encoder.encode([m["child"] for m in mapping], normalize_embeddings=True)
    q_emb = encoder.encode([child_query], normalize_embeddings=True)[0]
    scores = child_embs @ q_emb
    top = np.argsort(-scores)[:top_k]
    seen, parents = set(), []
    for i in top:
        if mapping[i]["parent_idx"] not in seen:
            parents.append(mapping[i]["parent"])
            seen.add(mapping[i]["parent_idx"])
    return parents
```

Intuição principal: desduplicar pais. Múltiplos filhos podem mapear para o mesmo pai; retornar todos desperdiçaria contexto.

### Passo 4: recuperação contextual (padrão Anthropic)

```python
def contextualize_chunks(document, chunks, llm):
    context_prompts = [
        f"""<document>{document}</document>
Here is the chunk to situate: <chunk>{c}</chunk>
Write 50-100 words placing this chunk in the document's context."""
        for c in chunks
    ]
    contexts = llm.batch(context_prompts)
    return [f"{ctx}\n\n{c}" for ctx, c in zip(contexts, chunks)]
```

Indexe os chunks contextualizados. Em tempo de consulta, a recuperação se beneficia do sinal extra ao redor.

### Passo 5: avaliar

```python
def recall_at_k(queries, corpus_chunks, encoder, k=5):
    chunk_embs = encoder.encode(corpus_chunks, normalize_embeddings=True)
    hits = 0
    for q_text, gold_idxs in queries:
        q_emb = encoder.encode([q_text], normalize_embeddings=True)[0]
        top = np.argsort(-(chunk_embs @ q_emb))[:k]
        if any(i in gold_idxs for i in top):
            hits += 1
    return hits / len(queries)
```

Sempre faça benchmark. A "melhor" estratégia para o seu corpus pode não corresponder a nenhum post de blog.

## Armadilhas

- **Chunking avaliado apenas em consultas factuais.** Consultas multi-hop revelam vencedores muito diferentes. Use um conjunto de avaliação estratificado por tipo de consulta.
- **Chunking semântico sem tamanho mínimo.** Produz fragmentos de 40 tokens que prejudicam a recuperação. Sempre imponha `min_tokens`.
- **Sobreposição como culto à carga.** Estudos de 2026 mostram que a sobreposição frequentemente traz zero benefício e dobra o custo do índice. Meça, não presuma.
- **Sem imposição de mín/máx.** Chunks de 5 tokens ou 5000 tokens quebram a recuperação. Limite-os.
- **Chunking entre documentos.** Nunca deixe um chunk abranger dois documentos. Sempre faça chunking por documento e depois junte.

## Use na prática

A stack de 2026:

| Situação | Estratégia |
|----------|------------|
| Primeira construção, corpus desconhecido | Recursivo, 512 tokens, sem sobreposição |
| QA factual | Recursivo, 256-512 tokens |
| Analítico / multi-hop | Recursivo, 512-1024 tokens + documento-pai |
| Muita referência cruzada (contratos, artigos) | Chunking tardio ou recuperação contextual |
| Corpus conversacional / de diálogo | Chunks em nível de turno + metadados de falante |
| Enunciados curtos (tweets, avaliações) | Um documento = um chunk |

Comece com recursivo 512. Meça recall@5 em um conjunto de avaliação de 50 consultas. Ajuste a partir daí.

## Entregue

Salve como `outputs/skill-chunker.md`:

```markdown
---
name: chunker
description: Pick a chunking strategy, size, and overlap for a given corpus and query distribution.
version: 1.0.0
phase: 5
lesson: 23
tags: [nlp, rag, chunking]
---

Given a corpus (document types, avg length, domain) and query distribution (factoid / analytical / multi-hop), output:

1. Strategy. Recursive / sentence / semantic / parent-document / late / contextual. Reason.
2. Chunk size. Token count. Reason tied to query type.
3. Overlap. Default 0; justify if >0.
4. Min/max enforcement. `min_tokens`, `max_tokens` guards.
5. Evaluation plan. Recall@5 on 50-query stratified eval set (factoid, analytical, multi-hop).

Refuse any chunking strategy without min/max chunk size enforcement. Refuse overlap above 20% without an ablation showing it helps. Flag semantic chunking recommendations without a min-token floor.
```

## Exercícios

1. **Fácil.** Faça chunking de um documento de 20 páginas com fixo(512, 0), recursivo(512, 0) e recursivo(512, 100). Compare contagens de chunks e qualidade das fronteiras.
2. **Médio.** Construa um conjunto de avaliação de 30 consultas sobre 5 documentos. Meça recall@5 para recursivo, semântico e documento-pai. Qual vence? Corresponde aos posts de blog?
3. **Difícil.** Implemente recuperação contextual. Meça a melhoria de MRR sobre o recursivo baseline. Relate o custo de indexação (chamadas de LLM) vs ganho de acurácia.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Chunk | Um pedaço de um doc | Unidade sub-documento que é codificada, indexada e recuperada. |
| Sobreposição (Overlap) | Margem de segurança | N tokens compartilhados entre chunks adjacentes; frequentemente inútil em benchmarks de 2026. |
| Chunking semântico | Chunking inteligente | Dividir onde a similaridade de embedding entre frases adjacentes cai. |
| Documento-pai | Recuperação em dois níveis | Recuperar filhos pequenos, retornar pais maiores. |
| Chunking tardio (Late chunking) | Chunk após embedding | Gerar embedding do doc inteiro em nível de token, agrupar em vetores de chunk. |
| Recuperação contextual | Truque da Anthropic | Resumo gerado por LLM prefixado a cada chunk antes da indexação. |
| Penhasco de contexto | Parede de 2500 tokens | Queda de qualidade observada em torno de 2,5k tokens de contexto em RAG (jan 2026). |

## Leitura adicional

- [Yepes et al. / LangChain — Recursive Character Splitting docs](https://python.langchain.com/docs/how_to/recursive_text_splitter/) — o padrão em produção.
- [Vectara (2024, NAACL 2025). Chunking configurations analysis](https://arxiv.org/abs/2410.13070) — o chunking importa tanto quanto a escolha do embedding.
- [Jina AI — Late Chunking in Long-Context Embedding Models (2024)](https://jina.ai/news/late-chunking-in-long-context-embedding-models/) — o artigo de chunking tardio.
- [Anthropic — Contextual Retrieval](https://www.anthropic.com/news/contextual-retrieval) — melhoria de 35-50% na recuperação com prefixos de contexto gerados por LLM.
- [NVIDIA 2026 chunk-size benchmark — Premai summary](https://blog.premai.io/rag-chunking-strategies-the-2026-benchmark-guide/) — tamanho de chunk por tipo de consulta.
