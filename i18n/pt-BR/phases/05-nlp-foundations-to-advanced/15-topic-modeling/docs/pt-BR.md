# Modelagem de Tópicos — LDA e BERTopic

> LDA: documentos são misturas de tópicos, tópicos são distribuições sobre palavras. BERTopic: documentos se agrupam no espaço de embeddings, clusters são tópicos. Mesmo objetivo, decomposições diferentes.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 02 (BoW + TF-IDF), Fase 5 · 03 (Word2Vec)
**Tempo:** ~45 minutos

## O problema

Você tem 10.000 tickets de suporte ao cliente, 50.000 artigos de notícias ou 200.000 tweets. Você precisa saber sobre o que é a coleção sem lê-la. Você não tem categorias rotuladas. Você nem sequer sabe quantas categorias existem.

A modelagem de tópicos responde a isso sem supervisão. Dê a ela um corpus, receba de volta um pequeno conjunto de tópicos coerentes e, para cada documento, uma distribuição sobre esses tópicos.

Duas famílias algorítmicas dominam. O LDA (2003) trata cada documento como uma mistura de tópicos latentes e cada tópico como uma distribuição sobre palavras. A inferência é bayesiana. Ele ainda é usado em produção onde você precisa de atribuições de tópicos com pertencimento misto e distribuições de probabilidade em nível de palavra explicáveis.

O BERTopic (2020) codifica documentos com BERT, reduz a dimensionalidade com UMAP, agrupa com HDBSCAN e extrai palavras do tópico via TF-IDF baseado em classes. Ele vence em textos curtos, mídias sociais e qualquer coisa em que a similaridade semântica importe mais do que a sobreposição de palavras. Um documento recebe um tópico, o que é uma limitação para conteúdo em formato longo.

Esta lição constrói intuição para ambos e nomeia qual escolher para um determinado corpus.

## O conceito

![Modelo de mistura LDA vs agrupamento BERTopic](../assets/topic-modeling.svg)

**História generativa do LDA.** Cada tópico é uma distribuição sobre palavras. Cada documento é uma mistura de tópicos. Para gerar uma palavra em um documento, amostre um tópico da mistura do documento e, em seguida, amostre uma palavra da distribuição daquele tópico. A inferência reverte isso: dadas as palavras observadas, infira a distribuição de tópicos por documento e a distribuição de palavras por tópico. Amostragem de Gibbs colapsada ou Bayes variacional fazem a matemática.

Saída-chave do LDA:

- `doc_topic`: matriz `(n_docs, n_topics)`, cada linha soma 1 (mistura de tópicos do documento).
- `topic_word`: matriz `(n_topics, vocab_size)`, cada linha soma 1 (distribuição de palavras do tópico).

**Pipeline do BERTopic.**

1. Codifique cada documento com um sentence transformer (por exemplo, `all-MiniLM-L6-v2`). Vetores de 384 dimensões.
2. Reduza a dimensionalidade com UMAP para ~5 dimensões. Embeddings BERT têm dimensionalidade alta demais para agrupamento.
3. Agrupe com HDBSCAN. Baseado em densidade, produz clusters de tamanho variável e um rótulo "outlier".
4. Para cada cluster, calcule o TF-IDF baseado em classes sobre os documentos do cluster para extrair as principais palavras.

A saída é um tópico por documento (mais um rótulo -1 de outlier). Opcionalmente, um pertencimento suave (soft membership) via vetor de probabilidades do HDBSCAN.

```figure
topic-drift
```

## Construa na prática

### Passo 1: LDA via scikit-learn

```python
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.decomposition import LatentDirichletAllocation
import numpy as np


def fit_lda(documents, n_topics=5, max_features=1000):
    cv = CountVectorizer(
        max_features=max_features,
        stop_words="english",
        min_df=2,
        max_df=0.9,
    )
    X = cv.fit_transform(documents)
    lda = LatentDirichletAllocation(
        n_components=n_topics,
        random_state=42,
        max_iter=50,
        learning_method="online",
    )
    doc_topic = lda.fit_transform(X)
    feature_names = cv.get_feature_names_out()
    return lda, cv, doc_topic, feature_names


def print_top_words(lda, feature_names, n_top=10):
    for idx, topic in enumerate(lda.components_):
        top_idx = np.argsort(-topic)[:n_top]
        words = [feature_names[i] for i in top_idx]
        print(f"topic {idx}: {' '.join(words)}")
```

Note: stopwords removidas, `min_df` e `max_df` filtram termos raros e onipresentes, `CountVectorizer` (não `TfidfVectorizer`) porque o LDA espera contagens brutas.

### Passo 2: BERTopic (produção)

```python
from bertopic import BERTopic

topic_model = BERTopic(
    embedding_model="sentence-transformers/all-MiniLM-L6-v2",
    min_topic_size=15,
    verbose=True,
)

topics, probs = topic_model.fit_transform(documents)
info = topic_model.get_topic_info()
print(info.head(20))
valid_topics = info[info["Topic"] != -1]["Topic"].tolist()
for topic_id in valid_topics[:5]:
    print(f"topic {topic_id}: {topic_model.get_topic(topic_id)[:10]}")
```

O filtro em `Topic != -1` descarta o balde de outliers do BERTopic (documentos que o HDBSCAN não conseguiu agrupar). `min_topic_size` controla o tamanho mínimo de cluster do HDBSCAN; o padrão da biblioteca BERTopic é 10. Este exemplo define explicitamente como 15 para a escala da lição. Para corpora com mais de 10.000 documentos, aumente para 50 ou 100.

### Passo 3: avaliação

Ambos os métodos geram palavras de tópico. A questão é se essas palavras têm coerência.

- **Coerência de tópico (c_v).** Combina NPMI (informação mútua pontual normalizada) de pares de palavras principais sobre contextos de janela deslizante, agrega as pontuações em vetores de tópico e compara esses vetores via similaridade do cosseno. Quanto maior, melhor. Use `gensim.models.CoherenceModel` com `coherence="c_v"`.
- **Diversidade de tópicos.** Fração de palavras únicas entre as palavras principais de todos os tópicos. Quanto maior, melhor (tópicos não se sobrepõem).
- **Inspeção qualitativa.** Leia as principais palavras de cada tópico. Elas nomeiam algo real? O julgamento humano ainda é a última linha de defesa.

## Quando escolher cada um

| Situação | Escolha |
|----------|---------|
| Texto curto (tweets, avaliações, manchetes) | BERTopic |
| Documentos longos com misturas de tópicos | LDA |
| Sem GPU / computação limitada | LDA ou NMF |
| Precisa de distribuições multitópicos em nível de documento | LDA |
| Integração com LLM para rotulagem de tópicos | BERTopic (suporte direto) |
| Deploy em edge com restrição de recursos | LDA |
| Máxima coerência semântica | BERTopic |

A maior consideração prática é o comprimento do documento. Embeddings BERT truncam; contagens do LDA funcionam em qualquer comprimento. Para documentos mais longos que o contexto do modelo de embedding, faça chunking + agregação ou use LDA.

## Use na prática

A stack de 2026:

- **BERTopic.** Padrão para texto curto e qualquer coisa em que a semântica importe.
- **`gensim.models.LdaModel`.** LDA clássico para produção, maduro, testado em batalha.
- **`sklearn.decomposition.LatentDirichletAllocation`.** LDA fácil para experimentos.
- **NMF.** Fatoração de matrizes não negativas. Alternativa rápida ao LDA, qualidade comparável em texto curto.
- **Top2Vec.** Design semelhante ao BERTopic. Comunidade menor, mas bom em alguns benchmarks.
- **FASTopic.** Mais novo, mais rápido que o BERTopic em corpora muito grandes.
- **Rotulagem baseada em LLM.** Execute qualquer agrupamento e, em seguida, peça a um modelo para nomear cada cluster.

## Entregue

Salve como `outputs/skill-topic-picker.md`:

```markdown
---
name: topic-picker
description: Pick LDA or BERTopic for a corpus. Specify library, knobs, evaluation.
version: 1.0.0
phase: 5
lesson: 15
tags: [nlp, topic-modeling]
---

Given a corpus description (document count, avg length, domain, language, compute budget), output:

1. Algorithm. LDA / NMF / BERTopic / Top2Vec / FASTopic. One-sentence reason.
2. Configuration. Number of topics: `recommended = max(5, round(sqrt(n_docs)))`, clamped to 200 for corpora under 40,000 docs; permit >200 only when the corpus is genuinely large (>40k) and note the increased compute cost. `min_df` / `max_df` filters and embedding model for neural approaches also belong here.
3. Evaluation. Topic coherence (c_v) via `gensim.models.CoherenceModel`, topic diversity, and a 20-sample human read.
4. Failure mode to probe. For LDA, "junk topics" absorbing stopwords and frequent terms. For BERTopic, the -1 outlier cluster swallowing ambiguous documents.

Refuse BERTopic on documents longer than the embedding model's context window without a chunking strategy. Refuse LDA on very short text (tweets, reviews under 10 tokens) as coherence collapses. Flag any n_topics choice below 5 as likely wrong; flag >200 on corpora under 40k docs as likely over-splitting.
```

## Exercícios

1. **Fácil.** Ajuste o LDA com 5 tópicos no dataset 20 Newsgroups. Imprima as 10 principais palavras por tópico. Rotule cada tópico manualmente. O algoritmo encontrou as categorias reais?
2. **Médio.** Ajuste o BERTopic no mesmo subconjunto do 20 Newsgroups. Compare o número de tópicos encontrados, as principais palavras e a coerência qualitativa contra o LDA. Qual revela as categorias reais de forma mais limpa?
3. **Difícil.** Calcule a coerência `c_v` tanto para LDA quanto para BERTopic no seu corpus. Execute cada um com 5, 10, 20, 50 tópicos. Plote coerência vs. contagem de tópicos. Relate qual método é mais estável entre contagens de tópicos.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Tópico | Um assunto sobre o qual o corpus trata | Uma distribuição de probabilidade sobre palavras (LDA) ou um cluster de documentos semelhantes (BERTopic). |
| Pertencimento misto | Doc pertence a vários tópicos | O LDA atribui a cada documento uma distribuição sobre todos os tópicos. |
| UMAP | Redução de dimensionalidade | Aprendizado de variedades (manifold) que preserva estrutura local; usado no BERTopic. |
| HDBSCAN | Agrupamento por densidade | Encontra clusters de tamanho variável; produz rótulo de "ruído" (-1) para outliers. |
| Coerência c_v | Métrica de qualidade de tópico | NPMI das principais palavras do tópico sobre janelas deslizantes, transformadas em vetores de contexto e comparadas com similaridade do cosseno. |

## Leitura complementar

- [Blei, Ng, Jordan (2003). Latent Dirichlet Allocation](https://www.jmlr.org/papers/volume3/blei03a/blei03a.pdf) — o artigo do LDA.
- [Grootendorst (2022). BERTopic: Neural topic modeling with a class-based TF-IDF procedure](https://arxiv.org/abs/2203.05794) — o artigo do BERTopic.
- [Röder, Both, Hinneburg (2015). Exploring the Space of Topic Coherence Measures](https://svn.aksw.org/papers/2015/WSDM_Topic_Evaluation/public.pdf) — o artigo que introduziu `c_v` e afins.
- [BERTopic documentation](https://maartengr.github.io/BERTopic/) — a referência de produção. Excelentes exemplos.
