# Word Embeddings — Word2Vec do Zero

> Uma palavra é a companhia que ela mantém. Treine uma rede rasa com essa ideia e a geometria surge naturalmente.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 5 · 02 (BoW + TF-IDF), Fase 3 · 03 (Backpropagation do Zero)
**Tempo:** ~75 minutos

## O problema

O TF-IDF sabe que `dog` e `puppy` são palavras diferentes. Ele não sabe que elas significam quase a mesma coisa. Um classificador treinado em `dog` não consegue generalizar para uma avaliação sobre `puppy`. Você pode contornar isso listando sinônimos, mas isso falha em termos raros, jargão de domínio e em todo idioma que você não previu.

Você quer uma representação onde `dog` e `puppy` caiam próximos no espaço. Onde `king - man + woman` caia perto de `queen`. Onde um modelo treinado em `dog` transfira algum sinal para `puppy` de graça.

O Word2Vec nos deu esse espaço. Rede neural de duas camadas, rodadas de treinamento com trilhões de tokens, publicado em 2013. A arquitetura é quase constrangedoramente simples. Os resultados remodelaram o PLN por uma década.

## O conceito

**Hipótese distribucional** (Firth, 1957): "Você conhecerá uma palavra pela companhia que ela mantém." Se duas palavras aparecem em contextos semelhantes, elas provavelmente significam coisas semelhantes.

O Word2Vec vem em duas variantes, ambas explorando essa ideia.

- **Skip-gram.** Dada uma palavra central, preveja as palavras ao redor. `cat -> (the, sat, on)` com janela de tamanho 2.
- **CBOW (continuous bag of words).** Dadas as palavras ao redor, preveja a central. `(the, sat, on) -> cat`.

O Skip-gram é mais lento para treinar, mas lida melhor com palavras raras. Ele se tornou o padrão.

A rede tem uma camada oculta sem não-linearidade. A entrada é um vetor one-hot sobre o vocabulário. A saída é um softmax sobre o vocabulário. Após o treinamento, você descarta a camada de saída. Os pesos da camada oculta são os embeddings.

```text
one-hot(center) ── W ──▶ hidden (d-dim) ── W' ──▶ softmax(vocab)
                          ^
                          este é o embedding
```

O truque: o softmax sobre 100 mil palavras é proibitivamente caro. O Word2Vec usa **amostragem negativa (negative sampling)** para transformá-lo em uma tarefa de classificação binária. Preveja "esta palavra de contexto apareceu perto desta palavra central, sim ou não?". Amostre um punhado de palavras negativas (que não co-ocorrem) por par de treinamento em vez de calcular o softmax sobre todo o vocabulário.

```figure
word-vector-arithmetic
```

## Construa na prática

### Passo 1: pares de treinamento a partir de um corpus

```python
def skipgram_pairs(docs, window=2):
    pairs = []
    for doc in docs:
        for i, center in enumerate(doc):
            for j in range(max(0, i - window), min(len(doc), i + window + 1)):
                if i == j:
                    continue
                pairs.append((center, doc[j]))
    return pairs
```

```python
>>> skipgram_pairs([["the", "cat", "sat", "on", "mat"]], window=2)
[('the', 'cat'), ('the', 'sat'),
 ('cat', 'the'), ('cat', 'sat'), ('cat', 'on'),
 ('sat', 'the'), ('sat', 'cat'), ('sat', 'on'), ('sat', 'mat'),
 ...]
```

Cada par `(center, context)` em uma janela é um exemplo positivo de treinamento.

### Passo 2: tabelas de embeddings

Duas matrizes. `W` é a tabela de embeddings da palavra central (a que você mantém). `W'` é a tabela da palavra de contexto (frequentemente descartada, às vezes somada/média com `W`).

```python
import numpy as np


def init_embeddings(vocab_size, dim, seed=0):
    rng = np.random.default_rng(seed)
    W = rng.normal(0, 0.1, size=(vocab_size, dim))
    W_prime = rng.normal(0, 0.1, size=(vocab_size, dim))
    return W, W_prime
```

Inicialização aleatória pequena. Tamanho de vocabulário 10k e dimensão 100 é realista; para fins didáticos, 50 de vocabulário x 16 de dimensão é suficiente para ver a geometria.

### Passo 3: objetivo de amostragem negativa

Para cada par positivo `(center, context)`, amostre `k` palavras aleatórias do vocabulário como negativas. Treine o modelo para que o produto escalar `W[center] · W'[context]` seja alto para positivos e baixo para negativos.

```python
def sigmoid(x):
    return 1.0 / (1.0 + np.exp(-np.clip(x, -20, 20)))


def train_pair(W, W_prime, center_idx, context_idx, negative_indices, lr):
    v_c = W[center_idx]
    u_pos = W_prime[context_idx]
    u_negs = W_prime[negative_indices]

    pos_score = sigmoid(v_c @ u_pos)
    neg_scores = sigmoid(u_negs @ v_c)

    grad_center = (pos_score - 1) * u_pos
    for i, u in enumerate(u_negs):
        grad_center += neg_scores[i] * u

    W[context_idx] = W[context_idx]
    W_prime[context_idx] -= lr * (pos_score - 1) * v_c
    for i, neg_idx in enumerate(negative_indices):
        W_prime[neg_idx] -= lr * neg_scores[i] * v_c
    W[center_idx] -= lr * grad_center
```

A fórmula mágica: perda logística no par positivo (queremos sigmoid perto de 1) mais perda logística nos pares negativos (queremos sigmoid perto de 0). Os gradientes fluem para ambas as tabelas. A derivação completa está no artigo original; refaça-a uma vez com lápis e papel se quiser que fixe.

### Passo 4: treine em um corpus simples

```python
def train(docs, dim=16, window=2, k_neg=5, epochs=100, lr=0.05, seed=0):
    vocab = build_vocab(docs)
    vocab_size = len(vocab)
    rng = np.random.default_rng(seed)
    W, W_prime = init_embeddings(vocab_size, dim, seed=seed)
    pairs = skipgram_pairs(docs, window=window)

    for epoch in range(epochs):
        rng.shuffle(pairs)
        for center, context in pairs:
            c_idx = vocab[center]
            ctx_idx = vocab[context]
            negs = rng.integers(0, vocab_size, size=k_neg)
            negs = [n for n in negs if n != ctx_idx and n != c_idx]
            train_pair(W, W_prime, c_idx, ctx_idx, negs, lr)
    return vocab, W
```

Após épocas suficientes em um corpus grande, palavras que compartilham contextos têm embeddings centrais semelhantes. Em um corpus simples, você vê o efeito levemente. Em bilhões de tokens, você vê dramaticamente.

### Passo 5: o truque da analogia

```python
def nearest(vocab, W, target_vec, topk=5, exclude=None):
    exclude = exclude or set()
    inv_vocab = {i: w for w, i in vocab.items()}
    norms = np.linalg.norm(W, axis=1, keepdims=True) + 1e-9
    W_norm = W / norms
    target = target_vec / (np.linalg.norm(target_vec) + 1e-9)
    sims = W_norm @ target
    order = np.argsort(-sims)
    out = []
    for i in order:
        if i in exclude:
            continue
        out.append((inv_vocab[i], float(sims[i])))
        if len(out) == topk:
            break
    return out


def analogy(vocab, W, a, b, c, topk=5):
    v = W[vocab[b]] - W[vocab[a]] + W[vocab[c]]
    return nearest(vocab, W, v, topk=topk, exclude={vocab[a], vocab[b], vocab[c]})
```

Nos vetores pré-treinados de 300d do Google News:

```python
>>> analogy(vocab, W, "man", "king", "woman")
[('queen', 0.71), ('monarch', 0.62), ('princess', 0.59), ...]
```

`king - man + woman = queen`. Não porque o modelo sabe o que é realeza. Porque o vetor `(king - man)` captura algo como "real/realeza", e somá-lo a `woman` cai perto da região de realeza feminina.

## Use na prática

Escrever Word2Vec do zero é didático. PLN em produção usa `gensim`.

```python
from gensim.models import Word2Vec

sentences = [
    ["the", "cat", "sat", "on", "the", "mat"],
    ["the", "dog", "ran", "across", "the", "room"],
]

model = Word2Vec(
    sentences,
    vector_size=100,
    window=5,
    min_count=1,
    sg=1,
    negative=5,
    workers=4,
    epochs=30,
)

print(model.wv["cat"])
print(model.wv.most_similar("cat", topn=3))
```

Para trabalho real, você quase nunca treina Word2Vec do zero. Você baixa vetores pré-treinados.

- **GloVe** — abordagem de fatoração da matriz de co-ocorrência de Stanford. Checkpoints de 50d, 100d, 200d, 300d. Boa cobertura geral. A lição 04 cobre GloVe especificamente.
- **fastText** — extensão do Word2Vec do Facebook que cria embeddings de n-gramas de caracteres. Lida com palavras fora do vocabulário compondo subpalavras. Lição 04.
- **Word2Vec pré-treinado no Google News** — 300d, vocabulário de 3M de palavras, publicado em 2013. Ainda baixado diariamente.

### Quando o Word2Vec ainda vence em 2026

- Recuperação leve específica de domínio. Treine em resumos médicos em uma hora em um laptop, obtenha vetores especializados que nenhum modelo geral captura.
- Engenharia de features estilo analogia. `gender_vector = mean(man - woman pairs)`. Subtraia-o de outras palavras para obter um eixo neutro em relação a gênero. Ainda usado em pesquisas de equidade (fairness).
- Interpretabilidade. 100d é pequeno o suficiente para plotar via PCA ou t-SNE e realmente ver clusters se formarem.
- Qualquer lugar onde a inferência precise rodar no dispositivo sem GPU. A busca no Word2Vec é uma única leitura de linha.

### Onde o Word2Vec falha

A barreira da polissemia. `bank` tem um único vetor. `river bank` (margem do rio) e `financial bank` (banco financeiro) o compartilham. `table` (planilha vs. mobília) o compartilham. Um classificador downstream não consegue distinguir os sentidos a partir do vetor.

Embeddings contextuais (ELMo, BERT, todo transformer desde então) resolveram isso produzindo um vetor diferente para cada ocorrência da palavra com base no contexto ao redor. Esse é o salto do Word2Vec para o BERT: de estático para contextual. A Fase 7 cobre a metade dos transformers.

O problema de fora do vocabulário (OOV) é a outra falha. O Word2Vec nunca viu `Zoomer-approved` se isso não estava nos dados de treinamento. Sem fallback. O fastText corrige isso com composição de subpalavras (lição 04).

## Entregue

Salve como `outputs/skill-embedding-probe.md`:

```markdown
---
name: embedding-probe
description: Inspect a word2vec model. Run analogies, find neighbors, diagnose quality.
version: 1.0.0
phase: 5
lesson: 03
tags: [nlp, embeddings, debugging]
---

You probe trained word embeddings to verify they are working. Given a `gensim.models.KeyedVectors` object and a vocabulary, you run:

1. Three canonical analogy tests. `king : man :: queen : woman`. `paris : france :: tokyo : japan`. `walking : walked :: swimming : ?`. Report the top-1 result and its cosine.
2. Five nearest-neighbor tests on domain-specific words the user supplies. Print top-5 neighbors with cosines.
3. One symmetry check. `similarity(a, b) == similarity(b, a)` to within float precision.
4. One degenerate check. If any embedding has a norm below 0.01 or above 100, the model has a training bug. Flag it.

Refuse to declare a model good on analogy accuracy alone. Analogy benchmarks are gameable and do not transfer to downstream tasks. Recommend intrinsic + downstream evaluation together.
```

## Exercícios

1. **Fácil.** Execute o loop de treinamento em um corpus minúsculo (20 frases sobre gatos e cachorros). Após 200 épocas, verifique se `nearest(vocab, W, W[vocab["cat"]])` retorna `dog` entre os 3 primeiros. Se não, aumente as épocas ou o vocabulário.
2. **Médio.** Adicione subamostragem de palavras frequentes. Palavras com frequência acima de `10^-5` são descartadas dos pares de treinamento com probabilidade proporcional à sua frequência. Meça o efeito na similaridade de palavras raras.
3. **Difícil.** Treine um modelo no corpus 20 Newsgroups. Calcule dois eixos de viés: `he - she` e `doctor - nurse`. Projete palavras de profissões em ambos os eixos. Relate quais profissões têm a maior lacuna de viés. Esse é o tipo de sondagem que pesquisadores de equidade usam.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Word embedding | Palavra como vetor | Uma representação densa de baixa dimensão (tipicamente 100-300) aprendida a partir do contexto. |
| Skip-gram | Truque do Word2Vec | Prever palavras de contexto a partir da palavra central. Mais lento que o CBOW, melhor para palavras raras. |
| Amostragem negativa | Atalho de treinamento | Substitui o softmax sobre todo o vocabulário por classificação binária contra `k` palavras aleatórias. |
| Embedding estático | Um vetor por palavra | Mesmo vetor independentemente do contexto. Falha na polissemia. |
| Embedding contextual | Vetor sensível ao contexto | Vetor diferente para cada ocorrência com base nas palavras ao redor. O que transformers produzem. |
| OOV | Fora do vocabulário | Palavra não vista no treinamento. O Word2Vec não consegue produzir um vetor para ela. |

## Leitura complementar

- [Mikolov et al. (2013). Distributed Representations of Words and Phrases and their Compositionality](https://arxiv.org/abs/1310.4546) — o artigo da amostragem negativa. Curto e legível.
- [Rong, X. (2014). word2vec Parameter Learning Explained](https://arxiv.org/abs/1411.2738) — a derivação mais clara dos gradientes, se a matemática do artigo original parecer densa.
- [gensim Word2Vec tutorial](https://radimrehurek.com/gensim/models/word2vec.html) — configurações de treinamento em produção que realmente funcionam.
