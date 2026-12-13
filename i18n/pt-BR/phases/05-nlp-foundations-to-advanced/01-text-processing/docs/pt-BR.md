# Processamento de Texto — Tokenização, Stemming e Lematização

> A linguagem é contínua. Os modelos são discretos. O pré-processamento é a ponte.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 2 · 14 (Naive Bayes)
**Tempo:** ~45 minutos

## O problema

Um modelo não consegue ler "The cats were running." Ele lê números inteiros.

Todo sistema de PLN começa com as mesmas três perguntas. Onde uma palavra começa? Qual é a raiz da palavra? Como tratamos "run", "running", "ran" como a mesma coisa quando isso ajuda, e como coisas diferentes quando não ajuda?

Se você errar na tokenização, o modelo aprende com lixo. Se o seu tokenizador trata `don't` como um token, mas `do n't` como dois, a distribuição de treinamento se divide. Se o seu stemmer colapsa `organization` e `organ` para o mesmo radical, a modelagem de tópicos morre. Se o seu lematizador precisa de contexto de classe gramatical (POS), mas você não o passa, verbos são tratados como substantivos.

Esta lição constrói as três etapas de pré-processamento do zero e, em seguida, mostra como o NLTK e o spaCy fazem o mesmo trabalho para que você possa ver os trade-offs.

## O conceito

Três operações. Cada uma tem uma função e um modo de falha.

**Tokenização** divide uma string em tokens. "Token" é deliberadamente vago porque a granularidade certa depende da tarefa. Nível de palavra para PLN clássico. Subpalavra para transformers. Caractere para idiomas sem espaços em branco.

**Stemming** corta sufixos com regras. Rápido, agressivo, ingênuo. `running -> run`. `organization -> organ`. Esse segundo exemplo é o modo de falha.

**Lematização** reduz uma palavra à sua forma de dicionário usando conhecimento gramatical. Mais lenta, precisa, necessita de uma tabela de consulta ou analisador morfológico. `ran -> run` (precisa saber que "ran" é o passado de "run"). `better -> good` (precisa saber formas comparativas).

Regra prática: use stemming quando a velocidade importar e você puder tolerar ruído (indexação de busca, classificação grosseira). Use lematização quando o significado importar (resposta a perguntas, busca semântica, qualquer coisa que o usuário vá ler).

```figure
edit-distance
```

## Construa na prática

### Passo 1: um tokenizador de palavras com regex

O tokenizador útil mais simples divide em caracteres não alfanuméricos, mantendo a pontuação como tokens próprios. Não é perfeito nem definitivo, mas funciona em uma linha.

```python
import re

def tokenize(text):
    return re.findall(r"[A-Za-z]+(?:'[A-Za-z]+)?|[0-9]+|[^\sA-Za-z0-9]", text)
```

Três padrões em ordem de precedência. Palavras com apóstrofo interno opcional (`don't`, `it's`). Números puros. Qualquer caractere único que não seja espaço em branco nem alfanumérico como um token isolado (pontuação).

```python
>>> tokenize("The cats weren't running at 3pm.")
['The', 'cats', "weren't", 'running', 'at', '3', 'pm', '.']
```

Modos de falha a observar: `3pm` se divide em `['3', 'pm']` porque alternamos entre sequências de letras e sequências de dígitos. Bom o suficiente para a maioria das tarefas. URLs, e-mails e hashtags quebram. Para produção, adicione padrões antes dos padrões gerais.

### Passo 2: um stemmer de Porter (apenas passo 1a)

O algoritmo de Porter completo tem cinco fases de regras. O passo 1a sozinho cobre os sufixos mais frequentes do inglês e ensina o padrão.

```python
def stem_step_1a(word):
    if word.endswith("sses"):
        return word[:-2]
    if word.endswith("ies"):
        return word[:-2]
    if word.endswith("ss"):
        return word
    if word.endswith("s") and len(word) > 1:
        return word[:-1]
    return word
```

```python
>>> [stem_step_1a(w) for w in ["caresses", "ponies", "caress", "cats"]]
['caress', 'poni', 'caress', 'cat']
```

Leia as regras de cima para baixo. A regra `ies -> i` explica por que `ponies -> poni`, e não `pony`. O Porter real tem o passo 1b que corrigiria isso. As regras competem. As regras anteriores vencem. A ordem importa mais do que qualquer regra isolada.

### Passo 3: um lematizador baseado em tabela de consulta

A lematização propriamente dita precisa de morfologia. Uma versão didática tratável usa uma pequena tabela de lemas e um fallback.

```python
LEMMA_TABLE = {
    ("running", "VERB"): "run",
    ("ran", "VERB"): "run",
    ("runs", "VERB"): "run",
    ("better", "ADJ"): "good",
    ("best", "ADJ"): "good",
    ("cats", "NOUN"): "cat",
    ("cat", "NOUN"): "cat",
    ("were", "VERB"): "be",
    ("was", "VERB"): "be",
    ("is", "VERB"): "be",
}

def lemmatize(word, pos):
    key = (word.lower(), pos)
    if key in LEMMA_TABLE:
        return LEMMA_TABLE[key]
    if pos == "VERB" and word.endswith("ing"):
        return word[:-3]
    if pos == "NOUN" and word.endswith("s"):
        return word[:-1]
    return word.lower()
```

```python
>>> lemmatize("running", "VERB")
'run'
>>> lemmatize("cats", "NOUN")
'cat'
>>> lemmatize("better", "ADJ")
'good'
>>> lemmatize("watched", "VERB")
'watched'
```

O último caso é o ponto didático principal. `watched` não está na nossa tabela e nosso fallback só lida com `ing`. A lematização real cobre `ed`, verbos irregulares, adjetivos comparativos e plurais com mudanças sonoras (`children -> child`). É por isso que sistemas de produção usam WordNet, o morfologizador do spaCy ou um analisador morfológico completo.

### Passo 4: conecte tudo em um pipeline

```python
def preprocess(text, pos_tagger=None):
    tokens = tokenize(text)
    stems = [stem_step_1a(t.lower()) for t in tokens]
    tags = pos_tagger(tokens) if pos_tagger else [(t, "NOUN") for t in tokens]
    lemmas = [lemmatize(word, pos) for word, pos in tags]
    return {"tokens": tokens, "stems": stems, "lemmas": lemmas}
```

A peça que falta é um etiquetador de POS (POS tagger). A Fase 5 · 07 (Etiquetagem POS) constrói um. Por enquanto, assuma `NOUN` como padrão para tudo e reconheça a limitação.

## Use na prática

NLTK e spaCy entregam as versões de produção. Poucas linhas cada.

### NLTK

```python
import nltk
nltk.download("punkt_tab")
nltk.download("wordnet")
nltk.download("averaged_perceptron_tagger_eng")

from nltk.tokenize import word_tokenize
from nltk.stem import PorterStemmer, WordNetLemmatizer
from nltk import pos_tag

text = "The cats were running."
tokens = word_tokenize(text)
stems = [PorterStemmer().stem(t) for t in tokens]
lemmatizer = WordNetLemmatizer()
tagged = pos_tag(tokens)


def nltk_pos_to_wordnet(tag):
    if tag.startswith("V"):
        return "v"
    if tag.startswith("J"):
        return "a"
    if tag.startswith("R"):
        return "r"
    return "n"


lemmas = [lemmatizer.lemmatize(t, nltk_pos_to_wordnet(tag)) for t, tag in tagged]
```

`word_tokenize` lida com contrações, Unicode e casos de borda que sua regex deixa passar. `PorterStemmer` executa todas as cinco fases. `WordNetLemmatizer` precisa da tag POS traduzida do esquema Penn Treebank do NLTK para o conjunto de abreviações do WordNet. Essa tradução acima é a parte que a maioria dos tutoriais pula.

### spaCy

```python
import spacy

nlp = spacy.load("en_core_web_sm")
doc = nlp("The cats were running.")

for token in doc:
    print(token.text, token.lemma_, token.pos_)
```

```text
The      the     DET
cats     cat     NOUN
were     be      AUX
running  run     VERB
.        .       PUNCT
```

O spaCy esconde todo o pipeline atrás de `nlp(text)`. Tokenização, etiquetagem POS e lematização rodam juntos. Mais rápido que o NLTK em escala. Mais preciso pronto para uso. O trade-off é que você não consegue trocar componentes individuais facilmente.

### Quando escolher cada um

| Situação | Escolha |
|----------|---------|
| Ensino, pesquisa, troca de componentes | NLTK |
| Produção, múltiplos idiomas, velocidade importa | spaCy |
| Pipeline com Transformer (você já vai tokenizar com o tokenizador do modelo) | Use `tokenizers` / `transformers` e pule o pré-processamento clássico |

### Os dois modos de falha sobre os quais ninguém avisa

A maioria dos tutoriais ensina os algoritmos e para. Duas coisas vão derrubar um pipeline real de pré-processamento, e elas quase nunca são abordadas.

**Desvio de reprodutibilidade (reproducibility drift).** NLTK e spaCy mudam o comportamento de tokenização e lematização entre versões. O que produzia `['do', "n't"]` no spaCy 2.x pode produzir `["don't"]` no 3.x. Seu modelo foi treinado em uma distribuição. A inferência agora roda em outra diferente. A acurácia degrada silenciosamente e ninguém sabe por quê. Fixe as versões das bibliotecas no `requirements.txt`. Escreva um teste de regressão de pré-processamento que congele a tokenização esperada de 20 frases de exemplo. Execute-o a cada atualização.

**Incompatibilidade entre treinamento e inferência.** Treine com pré-processamento agressivo (minúsculas, remoção de stopwords, stemming), faça deploy com entrada bruta do usuário e veja o desempenho despencar. Essa é a falha mais comum em PLN de produção. Se você pré-processa durante o treinamento, precisa executar a função idêntica durante a inferência. Entregue o pré-processamento como uma função dentro do pacote do modelo, não como uma célula de notebook que a equipe de serving reescreve.

## Entregue

Um prompt reutilizável que ajuda engenheiros a escolher uma estratégia de pré-processamento sem precisar ler três livros-texto.

Salve como `outputs/prompt-preprocessing-advisor.md`:

```markdown
---
name: preprocessing-advisor
description: Recommends a tokenization, stemming, and lemmatization setup for an NLP task.
phase: 5
lesson: 01
---

You advise on classical NLP preprocessing. Given a task description, you output:

1. Tokenization choice (regex, NLTK word_tokenize, spaCy, or transformer tokenizer). Explain why.
2. Whether to stem, lemmatize, both, or neither. Explain why.
3. Specific library calls. Name the functions. Quote the POS-tag translation if NLTK is involved.
4. One failure mode the user should test for.

Refuse to recommend stemming for user-visible text. Refuse to recommend lemmatization without POS tags. Flag non-English input as needing a different pipeline.
```

## Exercícios

1. **Fácil.** Estenda `tokenize` para manter URLs como tokens únicos. Teste: `tokenize("Visit https://example.com today.")` deve produzir um único token de URL.
2. **Médio.** Implemente o passo 1b de Porter. Se uma palavra contém uma vogal e termina em `ed` ou `ing`, remova-o. Trate a regra da consoante dupla (`hopping -> hop`, não `hopp`).
3. **Difícil.** Construa um lematizador que use o WordNet como tabela de consulta, mas faça fallback para o seu stemmer de Porter quando o WordNet não tiver entrada. Meça a acurácia em um corpus etiquetado em comparação com o WordNet puro e o Porter puro.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Token | Uma palavra | Qualquer unidade que o modelo consome. Pode ser palavra, subpalavra, caractere ou byte. |
| Stem (Radical) | Raiz de uma palavra | Resultado do corte de sufixos baseado em regras. Nem sempre é uma palavra real. |
| Lema | Forma de dicionário | A forma que você procuraria no dicionário. Requer contexto gramatical para ser calculada corretamente. |
| Tag POS | Classe gramatical | Categoria como NOUN, VERB, ADJ. Necessária para lematizar com precisão. |
| Morfologia | Regras de forma das palavras | Como uma palavra muda de forma com base em tempo verbal, número, caso. A lematização depende dela. |

## Leitura complementar

- [Porter, M. F. (1980). An algorithm for suffix stripping](https://tartarus.org/martin/PorterStemmer/def.txt) — o artigo original, cinco páginas, ainda a explicação mais clara.
- [spaCy 101 — linguistic features](https://spacy.io/usage/linguistic-features) — como um pipeline real é conectado.
- [NLTK book, chapter 3](https://www.nltk.org/book/ch03.html) — casos de borda de tokenização nos quais você ainda não pensou.
