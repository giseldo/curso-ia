# RAG (Retrieval-Augmented Generation)

> Seu LLM sabe tudo até a data de corte do treinamento. Ele não sabe nada sobre os documentos da sua empresa, sua base de código ou as notas da reunião da semana passada. O RAG resolve isso recuperando documentos relevantes e inserindo-os no prompt. É o padrão mais implantado em IA em produção. Se você construir uma única coisa deste curso, construa um pipeline RAG.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 10 (LLMs do Zero), Fase 11 Lições 01-05
**Tempo:** ~90 minutos
**Relacionado:** Fase 5 · 23 (Estratégias de Chunking para RAG) para os seis algoritmos de chunking e quando cada um vence. Fase 5 · 22 (Mergulho Profundo em Modelos de Embedding) para escolher o embedder. Fase 11 · 07 (RAG Avançado) para busca híbrida, reranking e transformação de consulta.

## Objetivos de aprendizagem

- Construir um pipeline RAG completo: carregamento de documentos, chunking, embedding, armazenamento vetorial, recuperação e geração
- Implementar busca semântica usando um banco vetorial (ChromaDB, FAISS ou Pinecone) com indexação adequada
- Explicar por que o RAG é preferido ao fine-tuning para aplicações baseadas em conhecimento (custo, atualização, atribuição)
- Avaliar a qualidade do RAG usando métricas de recuperação (precision, recall) e métricas de geração (fidelidade, relevância)

## O problema

Você constrói um chatbot para a sua empresa. Um cliente pergunta: "What's the refund policy for enterprise plans?" O LLM responde com uma resposta genérica sobre políticas típicas de reembolso de SaaS. A política real, enterrada em um wiki interno de 200 páginas, diz que clientes enterprise têm uma janela de 60 dias com reembolsos proporcionais. O LLM nunca viu esse documento. Ele não tem como saber o que não foi treinado para saber.

Fine-tuning é uma solução. Pegue o LLM, treine-o nos seus documentos internos e implante o modelo atualizado. Isso funciona, mas tem problemas sérios. Fine-tuning custa milhares de dólares em computação. O modelo fica obsoleto no instante em que um documento muda. Você não tem como saber de qual fonte o modelo extraiu a informação. E se a empresa adquirir outra linha de produtos no mês que vem, você faz fine-tuning de novo.

RAG é a outra solução. Deixe o modelo intocado. Quando uma pergunta chega, busque passagens relevantes no seu repositório de documentos, cole-as no prompt antes da pergunta e deixe o modelo responder usando essas passagens como contexto. O repositório de documentos pode ser atualizado em minutos. Você consegue ver exatamente quais documentos foram recuperados. O modelo em si nunca muda. É por isso que o RAG é o padrão dominante em produção: é mais barato, mais atualizado, mais auditável e funciona com qualquer LLM.

## O conceito

### O Padrão RAG

O padrão inteiro cabe em quatro etapas:

```mermaid
graph LR
    Q["Consulta do Usuário"] --> R["Recuperar"]
    R --> A["Aumentar Prompt"]
    A --> G["Gerar"]
    G --> Ans["Resposta"]

    subgraph "Recuperar"
        R --> Embed["Gerar embedding da consulta"]
        Embed --> Search["Buscar no banco vetorial"]
        Search --> TopK["Retornar top-k chunks"]
    end

    subgraph "Aumentar"
        TopK --> Format["Formatar chunks no prompt"]
        Format --> Combine["Combinar com pergunta do usuário"]
    end

    subgraph "Gerar"
        Combine --> LLM["LLM gera resposta"]
        LLM --> Cite["Resposta fundamentada nos docs recuperados"]
    end
```

Consulta -> Recuperar -> Aumentar prompt -> Gerar. Todo sistema RAG segue esse padrão. As diferenças entre sistemas RAG em produção estão nos detalhes de cada etapa: como você faz chunking, como gera embeddings, como busca e como constrói o prompt.

### Por que o RAG vence o Fine-Tuning

| Preocupação | Fine-tuning | RAG |
|-------------|-------------|-----|
| Custo | $1.000-$100.000+ por execução de treinamento | $0,01-$0,10 por consulta (embedding + LLM) |
| Atualidade | Obsoleto até retreinar | Atualizado em minutos reindexando documentos |
| Auditabilidade | Não consegue rastrear resposta até a fonte | Consegue mostrar passagens exatas recuperadas |
| Alucinação | Ainda alucina livremente | Fundamentado nos documentos recuperados |
| Privacidade de dados | Dados de treinamento gravados nos pesos | Documentos ficam no seu banco vetorial |

Fine-tuning muda os pesos do modelo permanentemente. RAG muda o contexto do modelo temporariamente. Para a maioria das aplicações, contexto temporário é o que você quer.

O único caso onde fine-tuning vence: quando você precisa que o modelo adote um estilo específico, tom ou padrão de raciocínio que não pode ser alcançado apenas com prompting. Para recuperação de conhecimento factual, RAG vence todas as vezes.

### Modelos de Embedding

Um modelo de embedding converte texto em um vetor denso. Textos semelhantes produzem vetores próximos nesse espaço de alta dimensão. "How do I reset my password?" e "I need to change my password" produzem vetores quase idênticos apesar de compartilharem poucas palavras. "The cat sat on the mat" produz um vetor muito diferente.

Modelos de embedding comuns (linha de 2026 — veja Fase 5 · 22 para análise completa):

| Modelo | Dimensões | Provedor | Notas |
|--------|-----------|----------|-------|
| text-embedding-3-small | 1536 (Matryoshka) | OpenAI | Melhor custo-benefício para maioria dos casos |
| text-embedding-3-large | 3072 (Matryoshka) | OpenAI | Maior acurácia, truncável para 256/512/1024 |
| Gemini Embedding 2 | 3072 (Matryoshka) | Google | Líder MTEB em recuperação; contexto 8K |
| voyage-4 | 1024/2048 (Matryoshka) | Voyage AI | Variantes de domínio (código, finanças, direito) |
| Cohere embed-v4 | 1024 (Matryoshka) | Cohere | Forte multilíngue, contexto 128K |
| BGE-M3 | 1024 (dense + sparse + ColBERT) | BAAI (pesos abertos) | Três visões a partir de um modelo |
| Qwen3-Embedding | 4096 (Matryoshka) | Alibaba (pesos abertos) | Maior pontuação de recuperação em pesos abertos |
| all-MiniLM-L6-v2 | 384 | Pesos abertos (Sentence Transformers) | Linha de base para prototipagem |

Para esta lição, construímos nosso próprio embedding simples usando TF-IDF. Não porque TF-IDF seja o que sistemas em produção usam, mas porque torna o conceito concreto: texto entra, um vetor sai, textos semelhantes produzem vetores semelhantes.

### Similaridade Vetorial

Dados dois vetores, como medir a similaridade? Três opções:

**Similaridade de cosseno**: o cosseno do ângulo entre dois vetores. Varia de -1 (oposto) a 1 (idêntico). Ignora magnitude, importa apenas a direção. Esse é o padrão para RAG.

```math
\mathop{\mathrm{cosine\_sim}}(a, b) = \frac{\mathop{\mathrm{dot}}(a, b)}{\lVert a \rVert \cdot \lVert b \rVert}
```

**Produto escalar (Dot product)**: o produto interno bruto. Vetores maiores recebem pontuações maiores. Útil quando a magnitude carrega informação (documentos mais longos podem ser mais relevantes).

```math
\mathop{\mathrm{dot}}(a, b) = \sum_i a_i b_i
```

**Distância L2 (Euclidiana)**: distância em linha reta no espaço vetorial. Menor distância = mais semelhante. Sensível a diferenças de magnitude.

```math
\mathop{\mathrm{L2}}(a, b) = \sqrt{\sum_i (a_i - b_i)^2}
```

Similaridade de cosseno é o padrão. Ela lida com documentos de tamanhos diferentes de forma elegante porque normaliza pela magnitude. Quando alguém diz "busca vetorial", quase sempre significa similaridade de cosseno.

### Estratégias de Chunking

Documentos são longos demais para gerar um único vetor. Um PDF de 50 páginas pode produzir um embedding péssimo porque contém dezenas de tópicos. Em vez disso, você divide documentos em chunks e gera o embedding de cada chunk separadamente.

**Chunking de tamanho fixo**: dividir a cada N tokens. Simples e previsível. Um chunk de 512 tokens com sobreposição de 50 tokens significa que o chunk 1 são tokens 0-511, o chunk 2 são tokens 462-973, e assim por diante. A sobreposição garante que você não corte uma frase em um limite infeliz.

**Chunking semântico**: dividir em limites naturais. Parágrafos, seções ou cabeçalhos markdown. Cada chunk é uma unidade coerente de significado. Mais complexo de implementar, mas produz melhor recuperação.

**Chunking recursivo**: tentar dividir no maior limite primeiro (cabeçalhos de seção). Se uma seção ainda for grande demais, dividir em limites de parágrafo. Se um parágrafo ainda for grande demais, dividir em limites de frase. Essa é a abordagem `RecursiveCharacterTextSplitter` do LangChain e funciona bem na prática.

O tamanho do chunk importa mais do que as pessoas pensam:

- Pequeno demais (64-128 tokens): cada chunk carece de contexto. "It increased 15% last quarter" não significa nada sem saber a que "it" se refere.
- Grande demais (2048+ tokens): cada chunk cobre múltiplos tópicos, diluindo a relevância. Quando você busca dados de receita, recebe um chunk que é 10% sobre receita e 90% sobre quadro de funcionários.
- Ponto ideal (256-512 tokens): contexto suficiente para ser autocontido, focado o suficiente para ser relevante.

A maioria dos sistemas RAG em produção usa chunks de 256-512 tokens com sobreposição de 50 tokens. As diretrizes de RAG da Anthropic recomendam essa faixa.

### Bancos Vetoriais

Depois de ter embeddings, você precisa de algum lugar para armazená-los e buscá-los. Opções:

| Banco de dados | Tipo | Melhor para |
|----------------|------|-------------|
| FAISS | Biblioteca (em processo) | Prototipagem, datasets pequenos a médios |
| Chroma | BD leve | Desenvolvimento local, pequenas implantações |
| Pinecone | Serviço gerenciado | Produção sem sobrecarga operacional |
| Weaviate | BD código aberto | Produção self-hosted |
| pgvector | Extensão Postgres | Já usando Postgres |
| Qdrant | BD código aberto | Self-hosted de alto desempenho |

Para esta lição, construímos um armazenamento vetorial simples em memória. Ele guarda vetores em uma lista e faz busca por similaridade de cosseno por força bruta. Isso equivale ao FAISS com um índice flat. Escala até talvez 100.000 vetores antes de ficar lento. Sistemas em produção usam algoritmos de vizinho mais próximo aproximado (ANN) como HNSW para buscar milhões de vetores em milissegundos.

### O Pipeline Completo

```mermaid
graph TD
    subgraph "Indexação (offline)"
        D["Documentos"] --> C["Chunk"]
        C --> E["Gerar embedding de cada chunk"]
        E --> S["Armazenar vetores + texto"]
    end

    subgraph "Consulta (online)"
        Q["Consulta do usuário"] --> QE["Gerar embedding da consulta"]
        QE --> VS["Busca vetorial (top-k)"]
        VS --> P["Construir prompt com chunks"]
        P --> LLM["LLM gera resposta"]
    end

    S -.->|"mesmo espaço vetorial"| VS
```

A fase de indexação roda uma vez por documento (ou quando documentos são atualizados). A fase de consulta roda em cada requisição do usuário. Em produção, a indexação pode processar milhões de documentos ao longo de horas. A consulta deve responder em menos de um segundo.

### Números Reais

A maioria dos sistemas RAG em produção usa estes parâmetros:

- **k = 5 a 10** chunks recuperados por consulta
- **Tamanho do chunk = 256 a 512 tokens** com sobreposição de 50 tokens
- **Orçamento de contexto**: 2.500-5.000 tokens de conteúdo recuperado por consulta
- **Prompt total**: ~8.000-16.000 tokens (system prompt + chunks recuperados + histórico de conversa + consulta do usuário)
- **Dimensão do embedding**: 384-3072 dependendo do modelo
- **Vazão de indexação**: 100-1.000 documentos por segundo com embeddings via API
- **Latência de consulta**: 50-200ms para recuperação, 500-3000ms para geração

```figure
rag-chunking
```

## Construa na prática

### Passo 1: Chunking de Documentos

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
```

### Passo 2: Embeddings TF-IDF

Construímos uma função de embedding simples. TF-IDF (Term Frequency-Inverse Document Frequency) não é um embedding neural, mas converte texto em vetores de uma forma que captura a importância das palavras. Palavras frequentes em um documento recebem TF maior. Palavras raras no corpus recebem IDF maior. O produto gera um vetor onde palavras importantes e distintivas têm valores altos.

```python
import math
from collections import Counter

def build_vocabulary(documents):
    vocab = set()
    for doc in documents:
        vocab.update(doc.lower().split())
    return sorted(vocab)

def compute_tf(text, vocab):
    words = text.lower().split()
    count = Counter(words)
    total = len(words)
    return [count.get(word, 0) / total for word in vocab]

def compute_idf(documents, vocab):
    n = len(documents)
    idf = []
    for word in vocab:
        doc_count = sum(1 for doc in documents if word in doc.lower().split())
        idf.append(math.log((n + 1) / (doc_count + 1)) + 1)
    return idf

def tfidf_embed(text, vocab, idf):
    tf = compute_tf(text, vocab)
    return [t * i for t, i in zip(tf, idf)]
```

### Passo 3: Busca por Similaridade de Cosseno

```python
def cosine_similarity(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(x * x for x in b))
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return dot / (norm_a * norm_b)

def search(query_embedding, stored_embeddings, top_k=5):
    scores = []
    for i, emb in enumerate(stored_embeddings):
        sim = cosine_similarity(query_embedding, emb)
        scores.append((i, sim))
    scores.sort(key=lambda x: x[1], reverse=True)
    return scores[:top_k]
```

### Passo 4: Construção do Prompt

É aqui que acontece o "augmented" no RAG. Pegue os chunks recuperados, formate-os em um prompt e peça ao LLM para responder com base no contexto fornecido.

```python
def build_rag_prompt(query, retrieved_chunks):
    context = "\n\n---\n\n".join(
        f"[Source {i+1}]\n{chunk}"
        for i, chunk in enumerate(retrieved_chunks)
    )
    return f"""Answer the question based ONLY on the following context.
If the context doesn't contain enough information, say "I don't have enough information to answer that."

Context:
{context}

Question: {query}

Answer:"""
```

### Passo 5: O Pipeline RAG Completo

```python
class RAGPipeline:
    def __init__(self):
        self.chunks = []
        self.embeddings = []
        self.vocab = []
        self.idf = []

    def index(self, documents):
        all_chunks = []
        for doc in documents:
            all_chunks.extend(chunk_text(doc))
        self.chunks = all_chunks
        self.vocab = build_vocabulary(all_chunks)
        self.idf = compute_idf(all_chunks, self.vocab)
        self.embeddings = [
            tfidf_embed(chunk, self.vocab, self.idf)
            for chunk in all_chunks
        ]

    def query(self, question, top_k=5):
        query_emb = tfidf_embed(question, self.vocab, self.idf)
        results = search(query_emb, self.embeddings, top_k)
        retrieved = [(self.chunks[i], score) for i, score in results]
        prompt = build_rag_prompt(
            question, [chunk for chunk, _ in retrieved]
        )
        return prompt, retrieved
```

### Passo 6: Geração (simulada)

Em produção, é aqui que você chama a API do LLM. Para esta lição, simulamos a geração extraindo a frase mais relevante do contexto recuperado.

```python
def simple_generate(prompt, retrieved_chunks):
    query_words = set(prompt.lower().split("question:")[-1].split())
    best_sentence = ""
    best_score = 0
    for chunk in retrieved_chunks:
        for sentence in chunk.split("."):
            sentence = sentence.strip()
            if not sentence:
                continue
            words = set(sentence.lower().split())
            overlap = len(query_words & words)
            if overlap > best_score:
                best_score = overlap
                best_sentence = sentence
    return best_sentence if best_sentence else "I don't have enough information."
```

## Use na prática

Com um modelo de embedding real e um LLM, o código quase não muda:

```python
from openai import OpenAI

client = OpenAI()

def embed(text):
    response = client.embeddings.create(
        model="text-embedding-3-small",
        input=text
    )
    return response.data[0].embedding

def generate(prompt):
    response = client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[{"role": "user", "content": prompt}],
        temperature=0
    )
    return response.choices[0].message.content
```

Ou com a Anthropic:

```python
import anthropic

client = anthropic.Anthropic()

def generate(prompt):
    response = client.messages.create(
        model="claude-sonnet-5",
        max_tokens=1024,
        messages=[{"role": "user", "content": prompt}]
    )
    return response.content[0].text
```

O pipeline é o mesmo. Troque a função de embedding. Troque a função de geração. A lógica de recuperação, chunking, construção de prompt — tudo idêntico independentemente de quais modelos você usa.

Para armazenamento vetorial em escala, substitua a busca por força bruta por um banco vetorial adequado:

```python
import chromadb

client = chromadb.Client()
collection = client.create_collection("my_docs")

collection.add(
    documents=chunks,
    ids=[f"chunk_{i}" for i in range(len(chunks))]
)

results = collection.query(
    query_texts=["What is the refund policy?"],
    n_results=5
)
```

O Chroma cuida do embedding internamente (ele usa `all-MiniLM-L6-v2` por padrão) e armazena os vetores em um banco de dados local. Mesmo padrão, encanamento diferente.

## Entregue

Esta lição produz:
- `outputs/prompt-rag-architect.md` -- um prompt para projetar sistemas RAG para casos de uso específicos
- `outputs/skill-rag-pipeline.md` -- uma skill que ensina agentes a construir e depurar pipelines RAG

## Exercícios

1. Substitua os embeddings TF-IDF por uma abordagem simples de bag-of-words (binário: 1 se a palavra está presente, 0 se não). Compare a qualidade da recuperação nos documentos de exemplo. O TF-IDF deve superar porque atribui peso maior a palavras raras.

2. Experimente com tamanhos de chunk: tente 50, 100, 200 e 500 palavras no mesmo conjunto de documentos. Para cada tamanho, execute as mesmas 5 consultas e conte quantas retornam um chunk relevante no top-3. Encontre o ponto ideal onde a qualidade de recuperação atinge o pico.

3. Adicione metadados a cada chunk (nome do documento fonte, posição do chunk). Modifique o template de prompt para incluir atribuição de fonte para que o LLM cite suas fontes.

4. Implemente uma avaliação simples: dados 10 pares de pergunta-resposta, passe cada pergunta pelo pipeline RAG e meça qual porcentagem dos chunks recuperados contém a resposta. Isso é recall de recuperação em k.

5. Construa um pipeline RAG consciente de conversa: mantenha um histórico das últimas 3 trocas e inclua-as no prompt junto com os chunks recuperados. Teste com perguntas de acompanhamento como "What about enterprise?" depois de perguntar sobre preços.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| RAG | "IA que lê seus documentos" | Recuperar documentos relevantes, colá-los no prompt e gerar uma resposta fundamentada nesses documentos |
| Embedding | "Converter texto em números" | Uma representação vetorial densa de texto onde significados semelhantes produzem vetores semelhantes |
| Banco vetorial | "Mecanismo de busca para IA" | Um armazenamento de dados otimizado para guardar vetores e encontrar os vizinhos mais próximos por similaridade |
| Chunking | "Dividir docs em pedaços" | Quebrar documentos em segmentos menores (tipicamente 256-512 tokens) para que cada um possa ser transformado em embedding e recuperado independentemente |
| Similaridade de cosseno | "Quão semelhantes são dois vetores" | O cosseno do ângulo entre dois vetores; 1 = direção idêntica, 0 = ortogonal, -1 = oposto |
| Recuperação Top-k | "Pegar as k melhores correspondências" | Retornar os k chunks mais semelhantes à consulta do armazenamento vetorial |
| Janela de contexto | "Quanto texto o LLM consegue ver" | O número máximo de tokens que o LLM pode processar em uma única requisição; os chunks recuperados precisam caber nisso |
| Geração aumentada | "Responder usando contexto dado" | Gerar uma resposta usando documentos recuperados como contexto em vez de depender apenas do conhecimento treinado |
| TF-IDF | "Pontuação de importância de palavras" | Term Frequency vezes Inverse Document Frequency; pondera palavras pelo quão distintivas são dentro de um corpus |
| Indexação | "Preparar docs para busca" | O processo offline de fazer chunking, embedding e armazenar documentos para que possam ser buscados em tempo de consulta |

## Leitura complementar

- Lewis et al., "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks" (2020) -- o artigo original de RAG da Facebook AI Research que formalizou o padrão retrieve-then-generate
- Anthropic's RAG documentation (docs.anthropic.com) -- diretrizes práticas para tamanhos de chunk, construção de prompt e avaliação
- Pinecone Learning Center, "What is RAG?" -- explicações visuais claras do pipeline RAG com considerações de produção
- Sentence-BERT: Reimers & Gurevych (2019) -- o artigo por trás dos modelos de embedding all-MiniLM, mostrando como treinar bi-encoders para similaridade semântica
- [Karpukhin et al., "Dense Passage Retrieval for Open-Domain Question Answering" (EMNLP 2020)](https://arxiv.org/abs/2004.04906) -- o artigo DPR que provou que recuperação por bi-encoder denso supera BM25 em QA de domínio aberto e definiu o padrão para recuperadores RAG modernos.
- [LlamaIndex High-Level Concepts](https://docs.llamaindex.ai/en/stable/getting_started/concepts.html) -- os principais conceitos para saber ao construir pipelines RAG: data loaders, node parsers, indices, retrievers, response synthesizers.
- [LangChain RAG tutorial](https://python.langchain.com/docs/tutorials/rag/) -- o orquestrador de sabor oposto; visão em cadeia de runnables do mesmo padrão retrieve-then-generate.
