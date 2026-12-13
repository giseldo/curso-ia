# Pipelines de Dados para Pré-Treinamento

> O modelo é um espelho. Ele reflete qualquer dado que você fornecer a ele. Alimente-o com lixo, ele reflete lixo com fluência perfeita.

**Tipo:** Build
**Linguagens:** Python, Rust
**Pré-requisitos:** Fase 10, Lições 01-02 (Tokenizers, Construindo um Tokenizer)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Construir um pipeline de dados em streaming que tokeniza, fatia, embaralha e agrupa em lotes terabytes de texto sem carregar tudo na memória
- Implementar filtros de qualidade de dados (desduplicação, detecção de idioma, filtragem de conteúdo) usados em pipelines reais de pré-treinamento
- Criar sequências de treinamento de comprimento fixo com máscaras de atenção adequadas e tratamento de fronteiras de documentos
- Perfilar a taxa de transferência (throughput) do pipeline para garantir que o dataloader acompanhe a velocidade de treinamento da GPU

## O problema

Você tem um tokenizer. Agora você precisa de dados.

Não um dataset. Não um arquivo CSV. Terabytes de texto -- limpos, desduplicados, filtrados por qualidade, tokenizados em sequências de comprimento fixo e servidos em lotes (batches) aleatórios rápido o suficiente para que seu cluster de 8 GPUs nunca espere pelo próximo lote.

A maioria das pessoas pensa que treinar um LLM é sobre a arquitetura do modelo. Não é. O Llama 3 usou 15,6 trilhões de tokens. O GPT-3 usou 300 bilhões. O DeepSeek-V2 usou 8,1 trilhões. A arquitetura em todos os três é praticamente a mesma: blocos transformer empilhados com camadas de atenção e feedforward. A diferença na qualidade da saída vem esmagadoramente dos dados.

O artigo Chinchilla da DeepMind deixou isso preciso. Para um dado orçamento computacional, existe uma razão ótima entre parâmetros do modelo e tokens de treinamento. O Chinchilla mostrou que a maioria dos modelos em 2022 estava drasticamente subtreinada -- eles tinham parâmetros demais para a quantidade de dados que viram. Um modelo de 70B de parâmetros treinado em 1,4 trilhão de tokens (ótimo de Chinchilla) superou um modelo de 280B treinado em 300 bilhões de tokens (Gopher).

Seu pipeline de dados determina se seu modelo aprende linguagem ou aprende ruído.

## O conceito

### De onde vêm os dados

Todo grande modelo de linguagem é treinado em uma mistura de fontes. A composição exata é um segredo bem guardado na maioria dos laboratórios, mas sabemos o suficiente para entender as categorias.

| Fonte | Tamanho | Qualidade | Usado por |
|--------|------|---------|---------|
| Common Crawl | ~250 TB brutos | Baixa (precisa de filtragem pesada) | GPT-3, Llama, maioria dos modelos abertos |
| Wikipedia | ~20 GB | Alta | Todo grande LLM |
| Código do GitHub | ~1 TB+ | Média (muitos duplicados, código morto) | StarCoder, CodeLlama, DeepSeek-Coder |
| Livros (BookCorpus, Pile) | ~100 GB | Alta | GPT-2, GPT-3, modelos iniciais |
| Artigos acadêmicos (arXiv, S2ORC) | ~100 GB | Alta para STEM | Llama, Galactica |
| StackOverflow, Reddit | ~100 GB | Média | Llama, Falcon |
| Web curada (C4, RefinedWeb) | ~5 TB | Média-Alta (pré-filtrada) | T5, Falcon |

O Llama 3 divulgou sua mistura de dados: aproximadamente 50% de dados da web, 25% de código, 13% de livros e artigos acadêmicos, 8% de dados matemáticos e 4% de dados multilíngues da web. O total foi de 15,6 trilhões de tokens de fontes que excedem 5 TB de texto bruto.

A proporção importa tanto quanto o tamanho total. Dados demais da web e o modelo vira um papagaio do Reddit. Pouco código e ele não consegue programar. Pouca matemática e ele falha em raciocínio. Acertar essa mistura é uma das partes mais difíceis de treinar um LLM, e não há fórmula -- exige experimentação e avaliação.

### Limpeza de dados

Dados brutos da web são imundos. Um dump típico do Common Crawl contém:

- Tags HTML e JavaScript
- Cabeçalhos padrão, rodapés, menus de navegação
- Páginas duplicadas (exatas e quase duplicadas)
- Spam gerado por máquina
- Informações de identificação pessoal (PII)
- Texto de baixa qualidade (listas de palavras-chave, spam de SEO)
- Conteúdo não textual codificado como texto

Limpar isso não é opcional. É a diferença entre um modelo que gera parágrafos coerentes e um que cospe tags HTML misturadas com listagens de produtos.

```mermaid
graph TD
    A[Raw Text] --> B[HTML Strip]
    B --> C[Language Detection]
    C --> D[Quality Filter]
    D --> E[Deduplication]
    E --> F[PII Removal]
    F --> G[Clean Text]

    style A fill:#1a1a2e,stroke:#e94560,color:#fff
    style B fill:#1a1a2e,stroke:#e94560,color:#fff
    style C fill:#1a1a2e,stroke:#e94560,color:#fff
    style D fill:#1a1a2e,stroke:#e94560,color:#fff
    style E fill:#1a1a2e,stroke:#e94560,color:#fff
    style F fill:#1a1a2e,stroke:#e94560,color:#fff
    style G fill:#1a1a2e,stroke:#e94560,color:#fff
```

Cada etapa elimina uma categoria de ruído:

**Remoção de HTML:** Remova toda marcação. Mantenha apenas o conteúdo de texto visível. Bibliotecas como `trafilatura` ou `readability` extraem o conteúdo do artigo enquanto descartam navegação, anúncios e texto padrão.

**Detecção de idioma:** Use o modelo de identificação de idioma do fastText (lid.176.bin) para classificar cada documento. Filtre para seus idiomas-alvo. Um documento classificado como inglês com menos de 0,8 de confiança provavelmente não é inglês limpo.

**Filtragem de qualidade:** É aqui que fica interessante. O RefinedWeb (o dataset por trás do Falcon) usa um filtro baseado em perplexidade: treine um pequeno modelo de linguagem na Wikipedia e então pontue cada documento. Alta perplexidade significa que o documento é diferente da Wikipedia -- provavelmente spam, listas de palavras-chave ou conteúdo gerado por máquina. Documentos com perplexidade acima de um limiar são removidos.

**Desduplicação:** A etapa de limpeza de maior impacto. O Common Crawl contém quantidades enormes de páginas duplicadas -- avisos legais, avisos de cookies, termos de serviço. Treinar em duplicados desperdiça computação e pode fazer com que o modelo memorize e regurgite trechos específicos literalmente.

**Remoção de PII:** Nomes, endereços de e-mail, números de telefone, números de seguro social. Detecção baseada em regex para PII estruturada, modelos de NER para nomes em contexto.

### Desduplicação com MinHash

A desduplicação exata é fácil: faça o hash de cada documento, remova duplicados. Mas quase-duplicados são o problema real. Duas cópias do mesmo artigo de notícia com anúncios ligeiramente diferentes ao redor são quase-duplicados. O conteúdo é 95% idêntico, mas byte a byte eles diferem.

MinHash + Locality-Sensitive Hashing (LSH) resolve isso de forma eficiente.

```mermaid
graph LR
    A[Document] --> B[Shingling]
    B --> C[MinHash Signature]
    C --> D[LSH Buckets]
    D --> E[Candidate Pairs]
    E --> F[Jaccard Similarity]
    F --> G[Deduplicated Set]

    style A fill:#1a1a2e,stroke:#e94560,color:#fff
    style B fill:#1a1a2e,stroke:#e94560,color:#fff
    style C fill:#1a1a2e,stroke:#e94560,color:#fff
    style D fill:#1a1a2e,stroke:#e94560,color:#fff
    style E fill:#1a1a2e,stroke:#e94560,color:#fff
    style F fill:#1a1a2e,stroke:#e94560,color:#fff
    style G fill:#1a1a2e,stroke:#e94560,color:#fff
```

A ideia:

1. **Shingling:** Converta cada documento em um conjunto de n-gramas (por exemplo, 5-gramas de palavras ou caracteres). "the quick brown fox" com shingles de 3 palavras vira {"the quick brown", "quick brown fox"}.

2. **MinHash:** Para o conjunto de shingles de cada documento, calcule k valores de hash. Cada valor de hash é o hash mínimo entre todos os shingles sob uma função hash diferente. Isso cria uma "assinatura" de tamanho fixo que aproxima a similaridade de Jaccard entre quaisquer dois documentos.

3. **LSH:** Agrupe documentos em buckets com base em bandas de sua assinatura MinHash. Documentos no mesmo bucket são candidatos a quase-duplicados. Isso evita comparar todo par -- você só compara candidatos.

4. **Verificar:** Para cada par candidato, calcule a similaridade de Jaccard exata. Remova uma cópia se a similaridade exceder um limiar (tipicamente 0,8).

A equipe do Llama relatou ter removido aproximadamente 38% de seus dados da web por meio da desduplicação. Isso não é um número pequeno. Mais de um terço do Common Crawl é conteúdo duplicado ou quase duplicado.

### Empacotamento de sequências (Sequence Packing)

Seu modelo espera sequências de entrada de comprimento fixo. Seus documentos têm comprimento variável. Alguns têm 50 tokens. Alguns têm 50.000 tokens.

Abordagem ingênua: preencher (pad) cada documento até o comprimento máximo de sequência. Isso desperdiça computação enorme em tokens de preenchimento que não contribuem em nada para o aprendizado.

Abordagem melhor: empacotar múltiplos documentos em uma única sequência, separados por tokens de fim de sequência. Uma sequência de 2048 tokens pode conter três documentos curtos concatenados com tokens [EOS] entre eles.

```mermaid
graph TD
    subgraph Naive Packing
        A1["Doc A (200 tokens)"] --> P1["[PAD] x 1848"]
        A2["Doc B (500 tokens)"] --> P2["[PAD] x 1548"]
        A3["Doc C (100 tokens)"] --> P3["[PAD] x 1948"]
    end

    subgraph Efficient Packing
        B1["Doc A (200) | Doc B (500) | Doc C (100) | Doc D (400) | Doc E (848)"]
    end

    style A1 fill:#1a1a2e,stroke:#e94560,color:#fff
    style A2 fill:#1a1a2e,stroke:#e94560,color:#fff
    style A3 fill:#1a1a2e,stroke:#e94560,color:#fff
    style P1 fill:#333,stroke:#666,color:#999
    style P2 fill:#333,stroke:#666,color:#999
    style P3 fill:#333,stroke:#666,color:#999
    style B1 fill:#1a1a2e,stroke:#16c784,color:#fff
```

A máscara de atenção precisa ser configurada corretamente. Tokens do Documento A não devem prestar atenção a tokens do Documento B dentro da mesma sequência empacotada. Isso exige uma máscara de atenção diagonal em blocos.

Documentos longos são truncados ou divididos em blocos nas fronteiras de sequência. O ponto de divisão importa: dividir no meio de uma frase força o modelo a ver pensamentos incompletos. Alguns pipelines alinham as divisões a fronteiras de parágrafo ou frase quando possível.

### A Lei de Escala de Chinchilla

Para um orçamento computacional fixo $C$ (medido em FLOPs), o tamanho ótimo do modelo $N$ e o tamanho do dataset $D$ seguem:

```math
\begin{aligned}
N_{\text{opt}} &\sim C^{0.5} \\
D_{\text{opt}} &\sim C^{0.5}
\end{aligned}
```

Na prática, isso significa que você deve escalar o tamanho do modelo e o tamanho do dataset aproximadamente na mesma proporção. Um modelo com 10x mais parâmetros precisa de aproximadamente 10x mais tokens de treinamento para atingir a mesma perda.

| Modelo | Parâmetros | Tokens de Treinamento | Ótimo de Chinchilla? |
|-------|-----------|----------------|-------------------|
| GPT-3 | 175B | 300B | Não (subtreinado 3-4x) |
| Chinchilla | 70B | 1.4T | Sim (por design) |
| Llama 2 | 70B | 2T | Supertreinado (intencionalmente) |
| Llama 3 | 70B | 15T | Fortemente supertreinado |

O Llama 3 viola deliberadamente a lei de Chinchilla. A Meta descobriu que supertreinar em mais dados -- muito além da razão ótima em computação -- produz modelos melhores para inferência. O custo extra de treinamento é pago uma vez, mas o modelo menor é mais barato de servir para sempre. Isso às vezes é chamado de abordagem de escala "ótima para inferência", e se tornou o padrão da indústria desde 2024.

```figure
l5-data-pipeline
```

## Construa na prática

### Passo 1: Limpeza de texto

Remova HTML, normalize espaços em branco, remova conteúdo não textual. Usaremos um texto em domínio público (Project Gutenberg) como nosso pequeno corpus.

```python
import re

def clean_text(text):
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"http\S+", "", text)
    text = re.sub(r"[^\x20-\x7E\n]", "", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    text = re.sub(r" {2,}", " ", text)
    return text.strip()

def quality_filter(text, min_words=50, max_ratio_caps=0.3, max_ratio_special=0.1):
    words = text.split()
    if len(words) < min_words:
        return False
    caps_ratio = sum(1 for w in words if w.isupper()) / len(words)
    if caps_ratio > max_ratio_caps:
        return False
    special_chars = sum(1 for c in text if not c.isalnum() and not c.isspace())
    if special_chars / max(len(text), 1) > max_ratio_special:
        return False
    return True
```

O filtro de qualidade captura spam de SEO (TUDO MAIÚSCULO), ruído gerado por máquina (alta proporção de caracteres especiais) e páginas vazias (curtas demais). Essas três verificações sozinhas removem uma quantidade surpreendente de lixo de rastreamentos da web.

### Passo 2: Desduplicação com MinHash

Implemente o MinHash do zero. Nenhuma biblioteca externa necessária -- apenas `hashlib`.

```python
import hashlib
from collections import defaultdict

def get_shingles(text, k=5):
    words = text.lower().split()
    if len(words) < k:
        return set()
    return {" ".join(words[i:i+k]) for i in range(len(words) - k + 1)}

def minhash_signature(shingles, num_hashes=128):
    signature = []
    for i in range(num_hashes):
        min_hash = float("inf")
        for shingle in shingles:
            h = int(hashlib.sha256(f"{i}:{shingle}".encode()).hexdigest(), 16)
            min_hash = min(min_hash, h)
        signature.append(min_hash)
    return signature

def lsh_buckets(signature, bands=16):
    rows_per_band = len(signature) // bands
    buckets = []
    for b in range(bands):
        start = b * rows_per_band
        band_data = tuple(signature[start:start + rows_per_band])
        bucket_hash = hashlib.md5(str(band_data).encode()).hexdigest()
        buckets.append((b, bucket_hash))
    return buckets

def deduplicate(documents, threshold=0.8, num_hashes=128, bands=16):
    signatures = []
    shingle_sets = []
    for doc in documents:
        shingles = get_shingles(doc)
        shingle_sets.append(shingles)
        signatures.append(minhash_signature(shingles, num_hashes))

    bucket_map = defaultdict(list)
    for doc_idx, sig in enumerate(signatures):
        for band_id, bucket_hash in lsh_buckets(sig, bands):
            bucket_map[(band_id, bucket_hash)].append(doc_idx)

    duplicate_pairs = set()
    for bucket_docs in bucket_map.values():
        if len(bucket_docs) < 2:
            continue
        for i in range(len(bucket_docs)):
            for j in range(i + 1, len(bucket_docs)):
                duplicate_pairs.add((bucket_docs[i], bucket_docs[j]))

    removed = set()
    for i, j in duplicate_pairs:
        if i in removed or j in removed:
            continue
        s1, s2 = shingle_sets[i], shingle_sets[j]
        if not s1 or not s2:
            continue
        jaccard = len(s1 & s2) / len(s1 | s2)
        if jaccard >= threshold:
            removed.add(j)

    return [doc for idx, doc in enumerate(documents) if idx not in removed], len(removed)
```

Os parâmetros `num_hashes=128` e `bands=16` controlam o tradeoff entre precisão e revocação (recall). Mais hashes fornecem estimativas de similaridade mais precisas. Mais bandas aumentam a revocação (capturam mais duplicados) ao custo de mais falsos positivos. Esses valores funcionam bem para texto típico da web.

### Passo 3: Tokenizar e empacotar sequências

Pegue o texto limpo e desduplicado, tokenize-o e empacote-o em sequências de comprimento fixo para treinamento.

```python
def tokenize_corpus(documents, tokenizer):
    all_tokens = []
    for doc in documents:
        tokens = tokenizer.encode(doc)
        all_tokens.extend(tokens)
        all_tokens.append(tokenizer.eos_id)
    return all_tokens

def pack_sequences(token_ids, seq_length, pad_id=0):
    sequences = []
    attention_masks = []
    for i in range(0, len(token_ids), seq_length):
        seq = token_ids[i:i + seq_length]
        mask = [1] * len(seq)
        if len(seq) < seq_length:
            pad_count = seq_length - len(seq)
            seq = seq + [pad_id] * pad_count
            mask = mask + [0] * pad_count
        sequences.append(seq)
        attention_masks.append(mask)
    return sequences, attention_masks
```

### Passo 4: DataLoader para treinamento

Produza lotes aleatórios de sequências empacotadas. É isso que o loop de treinamento consome.

```python
import random

class PreTrainingDataLoader:
    def __init__(self, sequences, attention_masks, batch_size, shuffle=True):
        self.sequences = sequences
        self.attention_masks = attention_masks
        self.batch_size = batch_size
        self.shuffle = shuffle

    def __len__(self):
        return (len(self.sequences) + self.batch_size - 1) // self.batch_size

    def __iter__(self):
        indices = list(range(len(self.sequences)))
        if self.shuffle:
            random.shuffle(indices)
        for start in range(0, len(indices), self.batch_size):
            batch_idx = indices[start:start + self.batch_size]
            batch_seqs = [self.sequences[i] for i in batch_idx]
            batch_masks = [self.attention_masks[i] for i in batch_idx]
            yield batch_seqs, batch_masks
```

### Passo 5: Estatísticas do dataset

Calcule os números que importam: total de tokens, tokens únicos, taxa de compressão, distribuição de comprimento dos documentos.

```python
from collections import Counter

def compute_statistics(documents, token_ids, sequences, tokenizer_vocab_size):
    total_chars = sum(len(d) for d in documents)
    total_tokens = len(token_ids)
    unique_tokens = len(set(token_ids))
    compression_ratio = total_chars / total_tokens

    doc_lengths = [len(d.split()) for d in documents]
    avg_doc_length = sum(doc_lengths) / max(len(doc_lengths), 1)
    max_doc_length = max(doc_lengths) if doc_lengths else 0
    min_doc_length = min(doc_lengths) if doc_lengths else 0

    token_counts = Counter(token_ids)
    top_tokens = token_counts.most_common(10)

    non_pad_tokens = sum(sum(1 for t in seq if t != 0) for seq in sequences)
    total_positions = sum(len(seq) for seq in sequences)
    utilization = non_pad_tokens / max(total_positions, 1)

    stats = {
        "total_documents": len(documents),
        "total_characters": total_chars,
        "total_tokens": total_tokens,
        "unique_tokens": unique_tokens,
        "vocab_utilization": unique_tokens / tokenizer_vocab_size,
        "compression_ratio": compression_ratio,
        "avg_doc_length_words": avg_doc_length,
        "max_doc_length_words": max_doc_length,
        "min_doc_length_words": min_doc_length,
        "num_sequences": len(sequences),
        "sequence_utilization": utilization,
        "top_10_tokens": top_tokens,
    }
    return stats
```

A taxa de compressão informa quão eficiente é o tokenizer neste corpus. Texto em inglês tipicamente comprime para cerca de 3-4 caracteres por token. Se você vir 1,5 caractere por token, seu tokenizer está dividindo agressivamente demais. Se vir 8+, ele aprendeu mesclagens muito específicas do domínio.

A utilização de sequência informa quanto das suas sequências empacotadas é dado real versus preenchimento. Abaixo de 90% significa que seu empacotamento é ineficiente -- você está desperdiçando computação com tokens de preenchimento.

## Use na prática

### Comparar com HuggingFace Datasets

Carregue o mesmo corpus pela biblioteca datasets da HuggingFace e compare a velocidade do pipeline.

```python
from datasets import load_dataset
from transformers import AutoTokenizer

ds = load_dataset("wikitext", "wikitext-2-raw-v1", split="train")
tokenizer = AutoTokenizer.from_pretrained("meta-llama/Meta-Llama-3-8B")

import time

start = time.time()
tokenized = ds.map(
    lambda x: tokenizer(x["text"], truncation=True, max_length=2048),
    batched=True,
    num_proc=4,
)
hf_time = time.time() - start
total_tokens = sum(len(t) for t in tokenized["input_ids"])
print(f"HuggingFace: {total_tokens:,} tokens in {hf_time:.2f}s ({total_tokens/hf_time:,.0f} tokens/sec)")
```

O pipeline da HuggingFace usa tokenizers em Rust por baixo dos panos e processamento paralelo em 4 núcleos. Seu pipeline em Python puro será 10-50x mais lento. Essa diferença é o motivo pelo qual equipes de produção usam tokenizers compilados. O algoritmo é o mesmo. A linguagem de implementação é a diferença.

## Entregue

Esta lição produz um prompt para validar e depurar a qualidade de dados em pipelines de treinamento de LLM. Veja `outputs/prompt-data-quality-checker.md`.

## Exercícios

1. **Fácil:** Adicione detecção de idioma ao pipeline de limpeza usando uma heurística simples (análise de conjunto de caracteres). Filtre apenas para documentos em inglês e meça quantos documentos são removidos.
2. **Médio:** Implemente desduplicação exata usando hashes SHA-256 junto com a quase-desduplicação MinHash. Compare o número de duplicados capturados por cada método em um corpus coletado da web.
3. **Difícil:** Construa um filtro de qualidade baseado em perplexidade. Treine um pequeno modelo de linguagem de bigramas em texto da Wikipedia, pontue cada documento por perplexidade e remova os 20% piores. Compare a qualidade da saída do modelo ao treinar com dados filtrados vs não filtrados.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|----------------------|
| Common Crawl | "A internet" | Uma organização sem fins lucrativos que rastreia a web mensalmente -- ~250TB brutos, o ponto de partida para a maioria dos dados de treinamento de LLM |
| MinHash | "Algum truque de hash" | Uma técnica para estimar a similaridade de Jaccard entre conjuntos usando assinaturas de tamanho fixo -- permite detecção de quase-duplicados em escala |
| LSH | "Locality-Sensitive Hashing" | Um método para agrupar itens semelhantes no mesmo bucket -- reduz comparações par a par de $O(n^2)$ para quase linear |
| Empacotamento de sequências | "Concatenar documentos" | Encaixar múltiplos documentos em sequências de comprimento fixo com máscaras de atenção adequadas -- elimina desperdício de preenchimento |
| Escala de Chinchilla | "Treinar em mais dados" | Para um orçamento computacional fixo, o desempenho ótimo exige escalar o tamanho do modelo e os tokens de treinamento aproximadamente na mesma proporção |
| Fertilidade | "Tokens por palavra" | Número médio de tokens por palavra -- 1,3 para inglês no GPT-4, maior para escritas não latinas |
| Mistura de dados | "Escolher dados de treinamento" | A proporção de código vs texto vs matemática vs dados multilíngues -- sem fórmula, exige experimentação |
| Filtro de perplexidade | "Pontuação de qualidade" | Usar um pequeno modelo de linguagem para pontuar documentos -- alta perplexidade significa que o texto é diferente dos dados de referência limpos |
| Desduplicação | "Remover cópias" | Eliminar documentos exatos e quase duplicados -- tipicamente remove 30-40% dos dados brutos da web |
| Máscara de atenção | "Quais tokens olhar" | Uma máscara binária que impede a atenção através de fronteiras de documentos em sequências empacotadas |

## Leitura adicional

- [Hoffmann et al., 2022 -- Training Compute-Optimal Large Language Models (Chinchilla)](https://arxiv.org/abs/2203.15556) -- o artigo que mudou como pensamos sobre escala de dados
- [Penedo et al., 2023 -- The RefinedWeb Dataset for Falcon LLM](https://arxiv.org/abs/2306.01116) -- como filtrar o Common Crawl para alta qualidade
- [Touvron et al., 2023 -- Llama 2: Open Foundation and Fine-Tuned Chat Models](https://arxiv.org/abs/2307.09288) -- detalhes do pipeline de dados para o Llama 2
- [Lee et al., 2022 -- Deduplicating Training Data Makes Language Models Better](https://arxiv.org/abs/2107.06499) -- por que a desduplicação importa mais do que você pensa
- [Broder, 1997 -- On the Resemblance and Containment of Documents](https://ieeexplore.ieee.org/document/666900) -- o artigo original do MinHash
- [Meta, 2024 -- Llama 3 Technical Report](https://arxiv.org/abs/2407.21783) -- 15,6T de tokens, proporções de mistura de dados, pipeline de filtragem
