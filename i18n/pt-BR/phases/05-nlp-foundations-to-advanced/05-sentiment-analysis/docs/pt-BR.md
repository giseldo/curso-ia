# Análise de Sentimentos

> A tarefa canônica de PLN. A maior parte do que você precisa saber sobre classificação clássica de texto aparece aqui.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 02 (BoW + TF-IDF), Fase 2 · 14 (Naive Bayes)
**Tempo:** ~75 minutos

## O problema

"The food was not great." Positivo ou negativo?

Sentimento parece simples. Um avaliador disse que gostou ou não gostou de algo. Rotule a frase. O motivo pelo qual isso se tornou a tarefa canônica de PLN é que todo caso aparentemente fácil esconde um difícil. A negação inverte o significado. O sarcasmo o inverte. "Not bad at all" é positivo apesar de duas palavras de conotação negativa. Emojis carregam mais sinal do que o texto ao redor. O vocabulário do domínio importa (`tight` em uma crítica de música versus `tight` em uma crítica de moda).

Sentimento é um laboratório prático para o PLN clássico. Se você entende por que todo baseline ingênuo tem um modo de falha específico, você entende por que todo modelo mais rico foi inventado. Esta lição constrói um baseline Naive Bayes do zero, adiciona regressão logística e nomeia as armadilhas que tornam o sentimento em produção um problema de nível de conformidade.

## O conceito

Sentimento clássico é uma receita de duas etapas.

1. **Representar.** Transforme o texto em um vetor de features. BoW, TF-IDF ou n-gramas.
2. **Classificar.** Ajuste um modelo linear (Naive Bayes, regressão logística, SVM) em exemplos rotulados.

Naive Bayes é o modelo mais simples que funciona. Assuma que cada feature é independente dado o rótulo. Estime `P(word | positive)` e `P(word | negative)` a partir das contagens. Na inferência, multiplique as probabilidades. A suposição "ingênua" de independência é absurdamente errada e, ainda assim, os resultados são surpreendentemente fortes. O motivo: com features de texto esparsas e dados moderados, o classificador se importa mais com o lado para o qual cada palavra pende do que com o quanto.

A regressão logística corrige a suposição de independência. Ela aprende um peso por feature, incluindo pesos negativos. `not good` como feature de bigrama recebe um peso negativo. O Naive Bayes não consegue fazer isso para bigramas que nunca rotulou.

```figure
sentiment-logits
```

## Construa na prática

### Passo 1: um mini-dataset real

```python
POSITIVE = [
    "absolutely loved this movie",
    "beautiful cinematography and a great story",
    "one of the best films of the year",
    "brilliant acting from the lead",
    "heartwarming and funny",
]

NEGATIVE = [
    "boring and far too long",
    "not worth your time",
    "the plot made no sense",
    "terrible acting, awful script",
    "i want my two hours back",
]
```

Pequeno de propósito. O trabalho real usa dezenas de milhares de exemplos (IMDb, SST-2, polaridade do Yelp). A matemática é idêntica.

### Passo 2: Naive Bayes multinomial do zero

```python
import math
from collections import Counter


def train_nb(docs_by_class, vocab, alpha=1.0):
    class_priors = {}
    class_word_probs = {}
    total_docs = sum(len(d) for d in docs_by_class.values())

    for cls, docs in docs_by_class.items():
        class_priors[cls] = len(docs) / total_docs
        counts = Counter()
        for doc in docs:
            for token in doc:
                counts[token] += 1
        total = sum(counts.values()) + alpha * len(vocab)
        class_word_probs[cls] = {
            w: (counts[w] + alpha) / total for w in vocab
        }
    return class_priors, class_word_probs


def predict_nb(doc, class_priors, class_word_probs):
    scores = {}
    for cls in class_priors:
        s = math.log(class_priors[cls])
        for token in doc:
            if token in class_word_probs[cls]:
                s += math.log(class_word_probs[cls][token])
        scores[cls] = s
    return max(scores, key=scores.get)
```

A suavização aditiva (alpha=1.0) é a suavização de Laplace. Sem ela, uma palavra não vista em uma classe tem probabilidade zero e o log explode. `alpha=0.01` é comum na prática. `alpha=1.0` é o padrão didático.

### Passo 3: regressão logística do zero

```python
import numpy as np


def sigmoid(x):
    return 1.0 / (1.0 + np.exp(-np.clip(x, -20, 20)))


def train_lr(X, y, epochs=500, lr=0.05, l2=0.01):
    n_features = X.shape[1]
    w = np.zeros(n_features)
    b = 0.0
    for _ in range(epochs):
        logits = X @ w + b
        preds = sigmoid(logits)
        err = preds - y
        grad_w = X.T @ err / len(y) + l2 * w
        grad_b = err.mean()
        w -= lr * grad_w
        b -= lr * grad_b
    return w, b


def predict_lr(X, w, b):
    return (sigmoid(X @ w + b) >= 0.5).astype(int)
```

A regularização L2 importa aqui. Features de texto são esparsas; sem L2 o modelo memoriza exemplos de treinamento. Comece em `0.01` e ajuste.

### Passo 4: lidando com negação (o modo de falha)

Considere "not good" e "not bad". Um classificador BoW vê `{not, good}` e `{not, bad}` e aprende com qual apareceu mais no treinamento. Um classificador de bigramas vê `not_good` e `not_bad` e os aprende como features distintas. Isso geralmente é suficiente.

Uma correção mais simples que funciona quando você não tem bigramas: **escopo de negação (negation scoping)**. Adicione o prefixo `NOT_` aos tokens após uma palavra de negação até a próxima pontuação.

```python
NEGATION_WORDS = {"not", "no", "never", "nor", "none", "nothing", "neither"}
NEGATION_TERMINATORS = {".", "!", "?", ",", ";"}


def apply_negation(tokens):
    out = []
    negate = False
    for token in tokens:
        if token in NEGATION_TERMINATORS:
            negate = False
            out.append(token)
            continue
        if token in NEGATION_WORDS:
            negate = True
            out.append(token)
            continue
        out.append(f"NOT_{token}" if negate else token)
    return out
```

```python
>>> apply_negation(["not", "good", "at", "all", ".", "but", "funny"])
['not', 'NOT_good', 'NOT_at', 'NOT_all', '.', 'but', 'funny']
```

Agora `good` e `NOT_good` são features diferentes. O classificador pode ponderá-las de forma oposta. Três linhas de pré-processamento, salto mensurável de acurácia em benchmarks de sentimento.

### Passo 5: métricas de avaliação que importam

A acurácia sozinha é enganosa se as classes estiverem desbalanceadas. Corpora reais de sentimento são geralmente 70-80% positivos ou 70-80% negativos; um classificador constante na classe majoritária obtém 80% de acurácia e é inútil. Relate cada uma das seguintes métricas:

- **Precisão e revocação (recall) por classe.** Um par por classe. Faça a média macro delas para obter um único número que respeite o balanceamento das classes.
- **Macro-F1 (métrica primária para dados desbalanceados).** Média dos escores F1 por classe, com pesos iguais. Use isso em vez de acurácia quando as classes estiverem desbalanceadas.
- **Weighted-F1 (alternativa).** Igual ao macro, mas ponderado pela frequência da classe. Relate junto com o macro-F1 quando o próprio desbalanceamento tiver significado de negócio.
- **Matriz de confusão.** Contagens brutas. Sempre inspecione antes de confiar em qualquer métrica escalar; ela revela qual par de classes o modelo confunde.
- **Amostras de erro por classe.** Separe 5 previsões erradas por classe. Leia-as. Nada substitui ler os erros reais.

Para dados severamente desbalanceados (proporção > 95-5), relate **AUROC** e **AUPRC** em vez de acurácia. A AUPRC é mais sensível à classe minoritária, que é o que normalmente importa (spam, fraude, sentimento raro).

**Bug comum a evitar.** Relatar micro-F1 em vez de macro-F1 em dados desbalanceados gera um número que parece alto porque é dominado pela classe majoritária. O macro-F1 força você a enxergar o desempenho na classe minoritária.

```python
def evaluate(y_true, y_pred):
    tp = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 1)
    fp = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 1)
    fn = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 0)
    tn = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 0)
    precision = tp / (tp + fp) if tp + fp else 0
    recall = tp / (tp + fn) if tp + fn else 0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0
    return {"tp": tp, "fp": fp, "tn": tn, "fn": fn, "precision": precision, "recall": recall, "f1": f1}
```

## Use na prática

O scikit-learn faz isso em seis linhas, corretamente.

```python
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

pipe = Pipeline([
    ("tfidf", TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, stop_words=None)),
    ("clf", LogisticRegression(C=1.0, max_iter=1000)),
])
pipe.fit(X_train, y_train)
print(pipe.score(X_test, y_test))
```

Três coisas a notar. `stop_words=None` mantém as negações. `ngram_range=(1, 2)` adiciona bigramas para que `not good` se torne uma feature (o scikit-learn une as duas palavras com um espaço). `sublinear_tf=True` atenua palavras repetidas. Essas três flags são a diferença entre um baseline de 75% de acurácia e um baseline de 85% de acurácia no SST-2.

### Quando recorrer a um transformer

- Detecção de sarcasmo. Modelos clássicos falham aqui. Ponto final.
- Avaliações longas onde o sentimento muda no meio do documento.
- Sentimento baseado em aspectos. "Camera was great but battery was terrible." Você precisa atribuir o sentimento aos aspectos. Apenas transformers ou modelos de saída estruturada.
- Idiomas não-ingleses e com poucos recursos. O BERT multilíngue lhe dá um baseline zero-shot de graça.

Se você precisar de qualquer um dos itens acima, pule para a fase 7 (mergulho profundo em transformers). Caso contrário, Naive Bayes ou regressão logística sobre TF-IDF mais bigramas mais tratamento de negação é o seu baseline de produção em 2026.

### A armadilha da reprodutibilidade (novamente)

Retreinar modelos de sentimento é rotina. Reavaliá-los não é. Os números de acurácia relatados em artigos usam divisões específicas, pré-processamento específico, tokenizadores específicos. Se você comparar seu novo modelo a um baseline sem usar o pipeline idêntico, obterá deltas enganosos. Sempre regenere o baseline no seu pipeline, não o número do artigo.

## Entregue

Salve como `outputs/prompt-sentiment-baseline.md`:

```markdown
---
name: sentiment-baseline
description: Design a sentiment analysis baseline for a new dataset.
phase: 5
lesson: 05
---

Given a dataset description (domain, language, size, label granularity, latency budget), you output:

1. Feature extraction recipe. Specify tokenizer, n-gram range, stopword policy (usually keep), negation handling (scoped prefix or bigrams).
2. Classifier. Naive Bayes for baseline, logistic regression for production, transformer only if the domain needs sarcasm / aspects / cross-lingual.
3. Evaluation plan. Report precision, recall, F1, confusion matrix, and per-class error samples (not just scalars).
4. One failure mode to monitor post-deployment. Domain drift and sarcasm are the top two.

Refuse to recommend dropping stopwords for sentiment tasks. Refuse to report accuracy as the sole metric when classes are imbalanced (e.g., 90% positive). Flag subword-rich languages as needing FastText or transformer embeddings over word-level TF-IDF.
```

## Exercícios

1. **Fácil.** Adicione `apply_negation` como uma etapa de pré-processamento no pipeline do scikit-learn e meça o delta de F1 em um pequeno dataset de sentimentos.
2. **Médio.** Implemente regressão logística ponderada por classe (passe `class_weight="balanced"` para o scikit-learn, ou derive o gradiente você mesmo). Meça o efeito em um desbalanceamento sintético de classes 90-10.
3. **Difícil.** Construa um detector de sarcasmo treinando um segundo classificador nos resíduos do modelo de sentimento. Documente sua configuração experimental. Avise o leitor quando sua acurácia estiver abaixo do acaso (o nível do acaso em sarcasmo de 2 classes é ~50%, e a maioria das primeiras tentativas cai aí).

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Polaridade | Positivo ou negativo | Rótulo binário; às vezes estendido para neutro ou granularidade fina (5 estrelas). |
| Sentimento baseado em aspectos | Polaridade por aspecto | Atribuir sentimento a entidades ou atributos específicos mencionados no texto. |
| Escopo de negação | Inverter tokens próximos | Adicionar o prefixo `NOT_` aos tokens após "not" até a pontuação. |
| Suavização de Laplace | Somar 1 às contagens | Evita features com probabilidade zero no Naive Bayes. |
| Regularização L2 | Encolher pesos | Adiciona `lambda * sum(w^2)` à perda. Essencial para features de texto esparsas. |

## Leitura complementar

- [Pang and Lee (2008). Opinion Mining and Sentiment Analysis](https://www.cs.cornell.edu/home/llee/opinion-mining-sentiment-analysis-survey.html) — o levantamento fundamental. Longo, mas as quatro primeiras seções cobrem tudo o que é clássico.
- [Wang and Manning (2012). Baselines and Bigrams: Simple, Good Sentiment and Topic Classification](https://aclanthology.org/P12-2018/) — o artigo que mostrou que bigramas + Naive Bayes é difícil de superar em textos curtos.
- [scikit-learn text feature extraction docs](https://scikit-learn.org/stable/modules/feature_extraction.html#text-feature-extraction) — referência para `CountVectorizer`, `TfidfVectorizer` e todo parâmetro que você vai ajustar.
