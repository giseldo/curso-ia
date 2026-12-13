# Bag of Words, TF-IDF e Representação de Texto

> Conte primeiro, pense depois. O TF-IDF ainda supera embeddings em tarefas bem definidas em 2026.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 01 (Processamento de Texto), Fase 2 · 02 (Regressão Linear do Zero)
**Tempo:** ~75 minutos

## O problema

O modelo precisa de números. Você tem strings.

Todo pipeline de PLN precisa responder à mesma pergunta. Como transformamos um fluxo de tamanho variável de tokens em um vetor de tamanho fixo que um classificador possa consumir? A primeira resposta a que a área chegou foi a mais simples que funciona. Conte as palavras. Monte um vetor.

Esse vetor carregou mais PLN em produção do que qualquer modelo de embedding. Filtros de spam, classificadores de tópicos, detecção de anomalias em logs, ranqueamento de busca (antes do BM25), a primeira onda de análise de sentimentos e a primeira década de benchmarks acadêmicos de PLN. Profissionais em 2026 ainda recorrem a ele primeiro em tarefas de classificação restritas. Ele é rápido, interpretável e frequentemente indistinguível de um modelo de embedding de 400M parâmetros em tarefas em que a presença de palavras é o que importa.

Esta lição constrói Bag of Words e, em seguida, TF-IDF do zero. Depois mostra o scikit-learn fazendo o mesmo em três linhas. Por fim, nomeia o modo de falha que faz você recorrer a embeddings.

## O conceito

**Bag of Words (BoW)** descarta a ordem. Para cada documento, conte quantas vezes cada palavra do vocabulário aparece. O comprimento do vetor é o tamanho do vocabulário. A posição `i` é a contagem da palavra `i`.

**TF-IDF** repondera o BoW. Uma palavra que aparece em todo documento é pouco informativa, então reduza seu peso. Uma palavra rara no corpus, mas frequente em um único documento, é sinal, então aumente seu peso.

```math
\begin{aligned}
\text{TF-IDF}(w, d) &= \text{TF}(w, d) \cdot \text{IDF}(w) \\
&= \frac{\mathop{\mathrm{count}}(w \text{ in } d)}{|d|} \cdot \log\frac{N}{\mathop{\mathrm{df}}(w)}
\end{aligned}
```

Onde `TF` é a frequência do termo no documento, `df` é a frequência documental (quantos documentos contêm a palavra) e `N` é o total de documentos. O `log` mantém o peso limitado para palavras onipresentes.

Propriedade fundamental: ambos produzem vetores esparsos com eixos interpretáveis. Você pode olhar para os pesos de um classificador treinado e ler quais palavras empurram um documento para cada classe. Você não consegue fazer isso com um embedding do BERT de 768 dimensões.

```figure
bow-tfidf
```

## Construa na prática

### Passo 1: construa o vocabulário

```python
def build_vocab(docs):
    vocab = {}
    for doc in docs:
        for token in doc:
            if token not in vocab:
                vocab[token] = len(vocab)
    return vocab
```

Entrada: lista de documentos tokenizados (qualquer tokenizador em nível de palavra serve; o `code/main.py` desta lição usa uma variante simplificada em minúsculas). Saída: dicionário `{word: index}`. A ordem de inserção estável significa que o índice 0 da palavra é a primeira palavra vista no primeiro documento. A convenção varia; o scikit-learn ordena alfabeticamente.

### Passo 2: bag of words

```python
def bag_of_words(docs, vocab):
    matrix = [[0] * len(vocab) for _ in docs]
    for i, doc in enumerate(docs):
        for token in doc:
            if token in vocab:
                matrix[i][vocab[token]] += 1
    return matrix
```

```python
>>> docs = [["cat", "sat", "on", "mat"], ["cat", "cat", "ran"]]
>>> vocab = build_vocab(docs)
>>> bag_of_words(docs, vocab)
[[1, 1, 1, 1, 0], [2, 0, 0, 0, 1]]
```

Linhas são documentos. Colunas são índices do vocabulário. A entrada `[i][j]` é "quantas vezes a palavra `j` aparece no documento `i`". O Doc 1 tem `cat` duas vezes porque de fato apareceu duas vezes. O Doc 0 tem `ran` zero vezes porque não apareceu.

### Passo 3: frequência do termo e frequência documental

```python
import math


def term_frequency(doc_bow, doc_length):
    return [c / doc_length if doc_length else 0 for c in doc_bow]


def document_frequency(bow_matrix):
    df = [0] * len(bow_matrix[0])
    for row in bow_matrix:
        for j, count in enumerate(row):
            if count > 0:
                df[j] += 1
    return df


def inverse_document_frequency(df, n_docs):
    return [math.log((n_docs + 1) / (d + 1)) + 1 for d in df]
```

Dois truques de suavização que vale a pena nomear. O `(n+1)/(d+1)` evita `log(x/0)`. O `+1` no final garante que uma palavra presente em todos os documentos ainda tenha IDF 1 (não 0), correspondendo ao padrão do scikit-learn. Outras implementações usam `log(N/df)` bruto. Ambas funcionam; a versão suavizada é mais amigável.

### Passo 4: TF-IDF

```python
def tfidf(bow_matrix):
    n_docs = len(bow_matrix)
    df = document_frequency(bow_matrix)
    idf = inverse_document_frequency(df, n_docs)
    out = []
    for row in bow_matrix:
        length = sum(row)
        tf = term_frequency(row, length)
        out.append([tf_j * idf_j for tf_j, idf_j in zip(tf, idf)])
    return out
```

```python
>>> docs = [
...     ["the", "cat", "sat"],
...     ["the", "dog", "sat"],
...     ["the", "cat", "ran"],
... ]
>>> vocab = build_vocab(docs)
>>> bow = bag_of_words(docs, vocab)
>>> tfidf(bow)
```

Três documentos, cinco palavras no vocabulário (`the`, `cat`, `sat`, `dog`, `ran`). `the` aparece em todos os três, então seu IDF é baixo. `dog` aparece em um, então seu IDF é alto. Com um vocabulário real de milhares de palavras, esses vetores são esparsos (a maioria das entradas é zero). Mesmo neste exemplo simples, as palavras discriminativas se destacam.

### Passo 5: normalize as linhas com L2

```python
def l2_normalize(matrix):
    out = []
    for row in matrix:
        norm = math.sqrt(sum(x * x for x in row))
        out.append([x / norm if norm else 0 for x in row])
    return out
```

Sem normalização, um documento mais longo recebe um vetor maior e domina as pontuações de similaridade. A normalização L2 coloca cada documento na hiperesfera unitária. A similaridade do cosseno entre linhas passa a ser apenas um produto escalar.

## Use na prática

O scikit-learn traz a versão de produção.

```python
from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer

docs = ["the cat sat on the mat", "the dog sat on the mat", "the cat ran"]

bow_vectorizer = CountVectorizer()
bow = bow_vectorizer.fit_transform(docs)
print(bow_vectorizer.get_feature_names_out())
print(bow.toarray())

tfidf_vectorizer = TfidfVectorizer()
tfidf = tfidf_vectorizer.fit_transform(docs)
print(tfidf.toarray().round(3))
```

`CountVectorizer` faz tokenização, vocabulário e BoW em uma única chamada. `TfidfVectorizer` adiciona ponderação IDF e normalização L2. Ambos retornam matrizes esparsas. Para 100 mil documentos, a versão densa não cabe na memória; mantenha esparso até que o classificador exija denso.

Parâmetros que mudam tudo:

| Arg | Efeito |
|-----|--------|
| `ngram_range=(1, 2)` | Inclui bigramas. Geralmente melhora a classificação. |
| `min_df=2` | Descarta palavras em menos de 2 documentos. Enxuga o vocabulário em dados ruidosos. |
| `max_df=0.95` | Descarta palavras em mais de 95% dos documentos. Aproxima a remoção de stopwords sem uma lista fixa. |
| `stop_words="english"` | Lista de stopwords embutida do scikit-learn. Depende da tarefa — análise de sentimentos *não* deve descartar negações. |
| `sublinear_tf=True` | Usa `1 + log(tf)` em vez de `tf` bruto. Ajuda quando um termo se repete muitas vezes em um documento. |

### Quando o TF-IDF ainda vence (em 2026)

- Detecção de spam, rotulagem de tópicos, sinalização de anomalias em logs. A presença de palavras é o que importa; nuance semântica não.
- Regimes de poucos dados (centenas de exemplos rotulados). TF-IDF mais regressão logística não tem custo de pré-treinamento.
- Qualquer lugar onde a latência importa. TF-IDF mais um modelo linear responde em microssegundos. Gerar embedding de um documento através de um transformer leva 10-100ms.
- Sistemas que precisam explicar suas previsões. Inspecione os coeficientes do classificador. As palavras mais positivas são o motivo.

### Quando o TF-IDF falha

A falha de cegueira semântica. Considere estes dois documentos:

- "The movie was not good at all."
- "The movie was excellent."

Um é uma avaliação negativa. Um é positivo. A sobreposição de TF-IDF entre eles é exatamente `{the, movie, was}`. Um classificador bag-of-words precisa memorizar que a palavra `not` perto de `good` inverte o rótulo. Ele pode aprender isso com dados suficientes, mas nunca tão graciosamente quanto um modelo que entende sintaxe.

A outra falha: palavras fora do vocabulário (OOV) na inferência. Um modelo BoW treinado em avaliações do IMDb não tem ideia do que fazer com `Zoomer-approved` se esse token nunca apareceu no treinamento. Embeddings de subpalavras (lição 04) lidam com isso. O TF-IDF não consegue.

### Híbrido: embeddings ponderados por TF-IDF

O padrão pragmático de 2026 para classificação com volume médio de dados: use pesos TF-IDF como atenção sobre embeddings de palavras.

```python
def tfidf_weighted_embedding(doc, tfidf_scores, embedding_table, dim):
    vec = [0.0] * dim
    total_weight = 0.0
    for token in doc:
        if token not in embedding_table or token not in tfidf_scores:
            continue
        weight = tfidf_scores[token]
        emb = embedding_table[token]
        for i in range(dim):
            vec[i] += weight * emb[i]
        total_weight += weight
    if total_weight == 0:
        return vec
    return [v / total_weight for v in vec]
```

Você obtém capacidade semântica dos embeddings e ênfase em palavras raras do TF-IDF. O classificador treina sobre o vetor agregado. Isso supera qualquer um dos dois isoladamente para classificação de sentimento, tópico e intenção abaixo de cerca de 50 mil exemplos rotulados.

## Entregue

Salve como `outputs/prompt-vectorization-picker.md`:

```markdown
---
name: vectorization-picker
description: Given a text-classification task, recommend BoW, TF-IDF, embeddings, or a hybrid.
phase: 5
lesson: 02
---

You recommend a text-vectorization strategy. Given a task description, output:

1. Representation (BoW, TF-IDF, transformer embeddings, or a hybrid). Explain why in one sentence.
2. Specific vectorizer configuration. Name the library. Quote the arguments (`ngram_range`, `min_df`, `max_df`, `sublinear_tf`, `stop_words`).
3. One failure mode to test before shipping.

Refuse to recommend embeddings when the user has under 500 labeled examples unless they show evidence of semantic failure in a TF-IDF baseline. Refuse to remove stopwords for sentiment analysis (negations carry signal). Flag class imbalance as needing more than a vectorizer change.

Example input: "Classifying 30k customer support tickets into 12 categories. Most tickets are 2-3 sentences. English only. Need explainability for audit logs."

Example output:

- Representation: TF-IDF. 30k examples is not small; explainability requirement rules out dense embeddings.
- Config: `TfidfVectorizer(ngram_range=(1, 2), min_df=3, max_df=0.95, sublinear_tf=True, stop_words=None)`. Keep stopwords because category keywords sometimes are stopwords ("not working" vs "working").
- Failure to test: verify `min_df=3` does not drop rare category keywords. Run `get_feature_names_out` filtered by class and eyeball.
```

## Exercícios

1. **Fácil.** Implemente `cosine_similarity(doc_vec_a, doc_vec_b)` na saída do TF-IDF normalizada por L2. Verifique que documentos idênticos pontuam 1.0 e documentos com vocabulário disjunto pontuam 0.0.
2. **Médio.** Adicione suporte a `n-gram` ao `bag_of_words`. O parâmetro `n` produz contagens sobre `n`-gramas. Teste que `n=2` em `["the", "cat", "sat"]` produz contagens de bigramas para `["the cat", "cat sat"]`.
3. **Difícil.** Construa o híbrido de embedding ponderado por TF-IDF acima usando vetores GloVe 100d (baixe uma vez, faça cache). Compare a acurácia de classificação contra TF-IDF puro e embeddings com média simples (mean-pooled) no conjunto de dados 20 Newsgroups. Relate qual vence onde.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| BoW | Vetor de frequência de palavras | Contagens de palavras do vocabulário em um documento. Descarta a ordem. |
| TF | Frequência do termo | Contagem de uma palavra em um documento, opcionalmente normalizada pelo tamanho do documento. |
| DF | Frequência documental | Contagem de documentos que contêm a palavra pelo menos uma vez. |
| IDF | Frequência inversa de documento | `log(N / df)` suavizado. Reduz o peso de palavras que aparecem em todo lugar. |
| Vetor esparso | Maioria de zeros | O vocabulário tem tipicamente 10k-100k palavras; a maioria está ausente de qualquer documento específico. |
| Similaridade do cosseno | Ângulo entre vetores | Produto escalar de vetores normalizados por L2. 1 é idêntico, 0 é ortogonal. |

## Leitura complementar

- [scikit-learn — feature extraction from text](https://scikit-learn.org/stable/modules/feature_extraction.html#text-feature-extraction) — a referência canônica da API, além de notas sobre cada parâmetro.
- [Salton, G., & Buckley, C. (1988). Term-weighting approaches in automatic text retrieval](https://www.sciencedirect.com/science/article/pii/0306457388900210) — o artigo que tornou o TF-IDF o padrão por uma década.
- ["Why TF-IDF Still Beats Embeddings" — Ashfaque Thonikkadavan (Medium)](https://medium.com/@cmtwskb/why-tf-idf-still-beats-embeddings-ad85c123e1b2) — visão de 2026 sobre quando o método antigo vence e por quê.
