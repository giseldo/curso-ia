# Geração de Texto Antes dos Transformers — Modelos de Linguagem N-gram

> Se uma palavra é surpreendente, o modelo é ruim. A perplexidade transforma a surpresa em um número. A suavização a mantém finita.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 01 (Processamento de Texto), Fase 2 · 14 (Naive Bayes)
**Tempo:** ~45 minutos

## O problema

Antes dos transformers, antes das RNNs, antes dos word embeddings, um modelo de linguagem previa a próxima palavra contando com que frequência ela seguia as `n-1` palavras anteriores. Conte "the cat" → "sat" 47 vezes, "the cat" → "jumped" 12 vezes, "the cat" → "refrigerator" 0 vezes. Normalize para obter uma distribuição de probabilidade.

Esse é um modelo de linguagem n-gram. Ele rodou todo reconhecedor de fala, todo corretor ortográfico e todo sistema de tradução automática baseada em frases de 1980 a 2015. Ele ainda roda quando você precisa de modelagem de linguagem barata no dispositivo.

O problema interessante é o que fazer com n-grams não vistos. Um modelo baseado em contagens brutas atribui probabilidade zero a qualquer coisa que não tenha visto, o que é catastrófico porque frases são longas e quase toda frase longa contém pelo menos uma sequência não vista. Cinquenta anos de pesquisa em suavização resolveram isso. A suavização de Kneser-Ney é o resultado, e o deep learning moderno herdou sua tradição empírica.

## O conceito

![Modelo n-gram: contar, suavizar, gerar](../assets/ngram.svg)

### O jogo da previsão

Antes de toda essa maquinaria existir, um experimento definiu o que é um modelo de linguagem. Cubra a próxima letra de uma frase em inglês. Peça a alguém que a adivinhe, um palpite por vez, até acertar. Anote o número de palpites. Repita para algumas centenas de letras.

As contagens de palpites não são curiosidade. Elas são uma recodificação sem perdas do texto: entregue a sequência de contagens a um segundo adivinhador idêntico e ele poderá reconstruir cada letra, porque em cada posição sabe exatamente quais palpites vêm primeiro. Uma mensagem que você pode recodificar em menos símbolos carrega menos informação por símbolo, portanto as estatísticas de contagem de palpites estabelecem um teto para a entropia do inglês.

Shannon executou isso em 1951 e obteve um número que ainda governa a área. Um alfabeto de 27 símbolos (26 letras mais espaço) poderia carregar `log2(27) ≈ 4.75` bits por letra. Adivinhadores humanos com 100 letras de contexto ficaram entre 0,6 e 1,3 bits por letra. O inglês é aproximadamente três quartos de movimentos forçados. A estrutura que um modelo precisa aprender foi medida antes que qualquer modelo pudesse aprendê-la.

Todo modelo de linguagem desde então é um jogador mecânico desse jogo, e cada número de avaliação nesta lição é a pontuação do jogo:

- **Perda de entropia cruzada (Cross-entropy loss)** é o número médio de bits de que o modelo precisa por símbolo. Treinar um LM é literalmente minimizar sua pontuação no jogo de adivinhação.
- **Perplexidade** é `2^bits` (ou `e^nats`): o fator de ramificação que o modelo ainda enfrenta após seus palpites. Adivinhação uniforme sobre 27 símbolos tem perplexidade 27; um jogador de 1 bit por letra tem perplexidade 2.
- **Comprimento de contexto é a memória do jogador.** Um modelo trigram joga com dois tokens de memória. Um transformer joga o mesmo jogo com 100 mil tokens. As regras nunca mudaram; o jogador ficou melhor.

Uma mudança de unidade para acompanhar: o jogo pontua por letra em bits (`log2`), enquanto as fórmulas n-gram abaixo pontuam por token de palavra em nats (log natural) — e como a perplexidade `e^H` em nats é igual a `2^H` em bits, as duas visões são a mesma medição em unidades diferentes.

```figure
prediction-game
```

**Probabilidade n-gram:** `P(w_i | w_{i-n+1}, ..., w_{i-1})`. Fixe `n` (tipicamente 3 para trigrams, 4 para 4-grams). Calcule a partir das contagens:

```math
P(w \mid \text{context}) = \frac{\mathop{\mathrm{count}}(\text{context}, w)}{\mathop{\mathrm{count}}(\text{context})}
```

**O problema da contagem zero.** Qualquer n-gram não visto no treinamento recebe probabilidade zero. Um estudo de 2007 no corpus Brown descobriu que mesmo um modelo 4-gram tinha 30% dos 4-grams de validação não vistos no treinamento. Você não pode avaliar em nenhum texto real sem suavização.

**Abordagens de suavização, em ordem de sofisticação:**

1. **Laplace (add-one).** Soma 1 a cada contagem. Simples, terrível em eventos raros.
2. **Good-Turing.** Realoca massa de probabilidade de eventos de maior frequência para eventos não vistos com base na frequência das frequências.
3. **Interpolação.** Combina estimativas de n-gram, (n-1)-gram, etc., com pesos ajustáveis.
4. **Backoff.** Se o n-gram tiver contagem zero, recorre ao (n-1)-gram. O backoff de Katz normaliza isso.
5. **Desconto absoluto (Absolute discounting).** Subtrai um desconto fixo `D` de todas as contagens e redistribui para os não vistos.
6. **Kneser-Ney.** Desconto absoluto mais uma escolha inteligente para o modelo de ordem inferior: usa *probabilidade de continuação* (em quantos contextos uma palavra aparece) em vez da frequência bruta.

A intuição do Kneser-Ney é profunda. "San Francisco" é um bigram comum. O unigram "Francisco" aparece principalmente depois de "San". Um desconto absoluto ingênuo dá a "Francisco" uma alta probabilidade de unigram (porque a contagem é alta). O Kneser-Ney percebe que "Francisco" aparece em apenas um contexto e reduz sua probabilidade de continuação de acordo. Resultado: um bigram novo terminado em "Francisco" recebe a probabilidade baixa apropriada.

**Avaliação: perplexidade.** A exponencial da log-verossimilhança negativa média por palavra em um conjunto de teste separado (held-out). Quanto menor, melhor. Uma perplexidade de 100 significa que o modelo está tão confuso quanto estaria escolhendo uniformemente entre 100 palavras.

```math
\text{perplexity} = \exp\left(-\frac{1}{N} \sum_i \log P(w_i \mid \text{context}_i)\right)
```

```figure
ngram-backoff
```

## Construa na prática

### Passo 1: contagens de trigram

```python
from collections import Counter, defaultdict


def train_ngram(corpus_tokens, n=3):
    ngrams = Counter()
    contexts = Counter()
    for sentence in corpus_tokens:
        padded = ["<s>"] * (n - 1) + sentence + ["</s>"]
        for i in range(len(padded) - n + 1):
            ctx = tuple(padded[i:i + n - 1])
            word = padded[i + n - 1]
            ngrams[ctx + (word,)] += 1
            contexts[ctx] += 1
    return ngrams, contexts


def raw_probability(ngrams, contexts, context, word):
    ctx = tuple(context)
    if contexts.get(ctx, 0) == 0:
        return 0.0
    return ngrams.get(ctx + (word,), 0) / contexts[ctx]
```

A entrada é uma lista de frases tokenizadas. A saída são contagens de n-grams e contagens de contextos. `<s>` e `</s>` são fronteiras de frase.

### Passo 2: suavização de Laplace

```python
def laplace_probability(ngrams, contexts, vocab_size, context, word):
    ctx = tuple(context)
    numerator = ngrams.get(ctx + (word,), 0) + 1
    denominator = contexts.get(ctx, 0) + vocab_size
    return numerator / denominator
```

Soma 1 a cada contagem. Suaviza, mas aloca massa demais para eventos não vistos, prejudicando também eventos raros conhecidos.

### Passo 3: Kneser-Ney (bigram, interpolado)

```python
def kneser_ney_bigram_model(corpus_tokens, discount=0.75):
    unigrams = Counter()
    bigrams = Counter()
    unigram_contexts = defaultdict(set)

    for sentence in corpus_tokens:
        padded = ["<s>"] + sentence + ["</s>"]
        for i, w in enumerate(padded):
            unigrams[w] += 1
            if i > 0:
                prev = padded[i - 1]
                bigrams[(prev, w)] += 1
                unigram_contexts[w].add(prev)

    total_unique_bigrams = sum(len(ctx_set) for ctx_set in unigram_contexts.values())
    continuation_prob = {
        w: len(ctx_set) / total_unique_bigrams for w, ctx_set in unigram_contexts.items()
    }

    context_totals = Counter()
    for (prev, w), count in bigrams.items():
        context_totals[prev] += count

    unique_follow = defaultdict(set)
    for (prev, w) in bigrams:
        unique_follow[prev].add(w)

    def prob(prev, w):
        count = bigrams.get((prev, w), 0)
        denom = context_totals.get(prev, 0)
        if denom == 0:
            return continuation_prob.get(w, 1e-9)
        first_term = max(count - discount, 0) / denom
        lambda_prev = discount * len(unique_follow[prev]) / denom
        return first_term + lambda_prev * continuation_prob.get(w, 1e-9)

    return prob
```

Três peças móveis. `continuation_prob` captura "em quantos contextos diferentes esta palavra aparece?" (a inovação do Kneser-Ney). `lambda_prev` é a massa liberada pelo desconto, usada para ponderar o backoff. A probabilidade final é o termo principal descontado mais o termo de continuação ponderado.

### Passo 4: gerando texto com amostragem

```python
import random


def generate(prob_fn, vocab, prefix, max_len=30, seed=0):
    rng = random.Random(seed)
    tokens = list(prefix)
    for _ in range(max_len):
        candidates = [(w, prob_fn(tokens[-1], w)) for w in vocab]
        total = sum(p for _, p in candidates)
        r = rng.random() * total
        acc = 0.0
        for w, p in candidates:
            acc += p
            if r <= acc:
                tokens.append(w)
                break
        if tokens[-1] == "</s>":
            break
    return tokens
```

Amostragem proporcional à probabilidade. Sempre produz uma saída diferente por semente (seed). Para uma saída estilo beam-search, escolha o argmax em cada passo (guloso) e adicione um pequeno botão de aleatoriedade (temperatura).

### Passo 5: perplexidade

```python
import math


def perplexity(prob_fn, sentences):
    total_log_prob = 0.0
    total_tokens = 0
    for sentence in sentences:
        padded = ["<s>"] + sentence + ["</s>"]
        for i in range(1, len(padded)):
            p = prob_fn(padded[i - 1], padded[i])
            total_log_prob += math.log(max(p, 1e-12))
            total_tokens += 1
    return math.exp(-total_log_prob / total_tokens)
```

Quanto menor, melhor. Para o corpus Brown, um modelo 4-gram KN bem ajustado atinge perplexidade em torno de 140. Um LM transformer atinge 15-30 no mesmo conjunto de teste. A diferença é de cerca de 10x. Essa diferença é o motivo pelo qual a área avançou.

## Use na prática

- **Ensino clássico de NLP.** A exposição mais clara que você pode obter sobre suavização, MLE e perplexidade.
- **KenLM.** Biblioteca de n-gram para produção. Usada como rescorer em sistemas de fala e MT onde baixa latência importa.
- **Autocompletar no dispositivo.** Modelos trigram em teclados. Ainda hoje.
- **Baselines.** Sempre calcule a perplexidade de um LM n-gram antes de declarar que seu LM neural é bom. Se seu transformer não superar o KN por uma margem ampla, algo está errado.

## Entregue

Salve como `outputs/prompt-lm-baseline.md`:

```markdown
---
name: lm-baseline
description: Build a reproducible n-gram language model baseline before training a neural LM.
phase: 5
lesson: 16
---

Given a corpus and target use (next-word prediction, rescoring, perplexity baseline), output:

1. N-gram order. Trigram for general English, 4-gram if corpus is large, 5-gram for speech rescoring.
2. Smoothing. Modified Kneser-Ney is the default; Laplace only for teaching.
3. Library. `kenlm` for production, `nltk.lm` for teaching, roll your own only to learn.
4. Evaluation. Held-out perplexity with consistent tokenization between train and test sets.

Refuse to report perplexity computed with different tokenization between systems being compared — perplexity numbers are comparable only under identical tokenization. Flag OOV rate in test set; KN handles OOV poorly unless you reserve a special <UNK> token during training.
```

## Exercícios

1. **Fácil.** Treine um LM trigram em um corpus de Shakespeare com 1.000 frases. Gere 20 frases. Elas serão localmente plausíveis, mas globalmente incoerentes. Esta é a demonstração canônica.
2. **Médio.** Implemente a perplexidade para seu modelo KN em uma divisão de validação (held-out) de Shakespeare. Compare contra Laplace. Você deve ver o KN reduzir a perplexidade em 30-50%.
3. **Difícil.** Construa um corretor ortográfico trigram: dada uma palavra escrita incorretamente e seu contexto, gere correções e ranqueie pela probabilidade de contexto sob o LM. Avalie no corpus ortográfico Birkbeck (público).

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| N-gram | Sequência de palavras | Sequência de `n` tokens consecutivos. |
| Suavização (Smoothing) | Evitar zeros | Realocar massa de probabilidade para que eventos não vistos recebam probabilidade não nula. |
| Perplexidade | Métrica de qualidade de LM | `exp(-average log-prob)` em dados de validação (held-out). Quanto menor, melhor. |
| Backoff | Recorrer a contexto menor | Se a contagem do trigram for zero, use bigram. O backoff de Katz formaliza isso. |
| Kneser-Ney | Melhor suavização para n-grams | Desconto absoluto + probabilidade de continuação para o modelo de ordem inferior. |
| Probabilidade de continuação | Específico do KN | `P(w)` ponderado pelo número de contextos em que `w` aparece, não pela contagem bruta. |
| Entropia do texto | Informação por símbolo | Média de bits necessários para codificar o próximo símbolo dado o contexto. Estimativa de Shannon em 1951 para inglês impresso com até 100 letras de contexto: 0,6-1,3 bits/letra, medida antes de qualquer modelo existir. |

## Leitura adicional

- [Shannon (1951). Prediction and Entropy of Printed English](https://www.princeton.edu/~wbialek/rome/refs/shannon_51.pdf) — o experimento do jogo de adivinhação que definiu o alvo que todo modelo de linguagem ainda otimiza.
- [Jurafsky and Martin — Speech and Language Processing, Chapter 3 (2026 draft)](https://web.stanford.edu/~jurafsky/slp3/3.pdf) — o tratamento canônico de LMs n-gram e suavização.
- [Chen and Goodman (1998). An Empirical Study of Smoothing Techniques for Language Modeling](https://dash.harvard.edu/handle/1/25104739) — o artigo que estabeleceu o Kneser-Ney como o melhor suavizador para n-grams.
- [Kneser and Ney (1995). Improved Backing-off for M-gram Language Modeling](https://ieeexplore.ieee.org/document/479394) — o artigo original do KN.
- [KenLM](https://kheafield.com/code/kenlm/) — LM n-gram rápido para produção, ainda usado em 2026 em aplicações sensíveis à latência.
