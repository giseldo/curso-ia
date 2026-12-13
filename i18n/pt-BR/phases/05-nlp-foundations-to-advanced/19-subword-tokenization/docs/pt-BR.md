# Tokenização por Subpalavras — BPE, WordPiece, Unigram, SentencePiece

> Tokenizadores de palavras engasgam em palavras não vistas. Tokenizadores de caracteres explodem o comprimento da sequência. Tokenizadores de subpalavras dividem a diferença. Todo LLM moderno roda em um deles.

**Tipo:** Aprendizado
**Linguagens:** Python
**Pré-requisitos:** Fase 5 · 01 (Processamento de Texto), Fase 5 · 04 (GloVe / FastText / Subword)
**Tempo:** ~60 minutos

## O problema

Seu vocabulário tem 50.000 palavras. Um usuário digita "untokenizable". Seu tokenizador retorna `[UNK]`. O modelo agora não tem nenhum sinal sobre a palavra. Pior: o documento no percentil 90 do seu corpus tem 40 palavras raras, o que significa 40 bits de informação perdida por documento.

A tokenização por subpalavras resolve isso. Palavras comuns permanecem tokens únicos. Palavras raras se decompõem em pedaços significativos: `untokenizable` → `un`, `token`, `izable`. Os dados de treinamento cobrem tudo porque qualquer string é, em última análise, uma sequência de bytes.

Todo LLM de fronteira em 2026 roda em um de três algoritmos (BPE, Unigram, WordPiece), encapsulado em uma de três bibliotecas (tiktoken, SentencePiece, HF Tokenizers). Você não pode colocar um modelo de linguagem em produção sem escolher um.

## O conceito

![BPE vs Unigram vs WordPiece, caractere por caractere](../assets/subword-tokenization.svg)

**BPE (Byte-Pair Encoding).** Comece com um vocabulário em nível de caractere. Conte cada par adjacente. Funda o par mais frequente em um novo token. Repita até atingir o tamanho de vocabulário alvo. Algoritmo dominante: GPT-2/3/4, Llama, Gemma, Qwen2, Mistral.

**BPE em nível de byte (Byte-level BPE).** Mesmo algoritmo, mas sobre bytes brutos (256 tokens base) em vez de caracteres Unicode. Garante zero tokens `[UNK]` — qualquer sequência de bytes é codificada. O GPT-2 usa 50.257 tokens (256 bytes + 50.000 fusões + 1 especial).

**Unigram.** Comece com um vocabulário enorme. Atribua a cada token uma probabilidade de unigram. Pode iterativamente tokens cuja remoção menos aumenta a log-verossimilhança do corpus. Probabilístico na inferência: pode amostrar tokenizações (útil para aumento de dados via regularização de subpalavras). Usado por T5, mBART, ALBERT, XLNet, Gemma.

**WordPiece.** Funde pares que maximizam a verossimilhança do corpus de treinamento em vez da frequência bruta. Usado por BERT, DistilBERT, ELECTRA.

**SentencePiece vs tiktoken.** SentencePiece é a biblioteca que *treina* vocabulários (BPE ou Unigram) diretamente em texto Unicode bruto, codificando espaços em branco como `▁`. tiktoken é o *codificador* rápido da OpenAI contra vocabulários pré-construídos; ele não treina.

Regra prática:

- **Treinar um novo vocabulário:** SentencePiece (multilíngue, sem pré-tokenização) ou HF Tokenizers.
- **Inferência rápida contra vocabulário GPT:** tiktoken (cl100k_base, o200k_base).
- **Ambos:** HF Tokenizers — uma biblioteca, treinamento + serviço.

```figure
bpe-merge
```

## Construa na prática

### Passo 1: BPE do zero

Veja `code/main.py`. O loop:

```python
def train_bpe(corpus, num_merges):
    vocab = {tuple(word) + ("</w>",): count for word, count in corpus.items()}
    merges = []
    for _ in range(num_merges):
        pairs = Counter()
        for symbols, freq in vocab.items():
            for a, b in zip(symbols, symbols[1:]):
                pairs[(a, b)] += freq
        if not pairs:
            break
        best = pairs.most_common(1)[0][0]
        merges.append(best)
        vocab = apply_merge(vocab, best)
    return merges
```

Três fatos que o algoritmo codifica. `</w>` marca o fim da palavra para que "low" (sufixo) e "lower" (prefixo) permaneçam distintos. A ponderação por frequência faz pares de alta frequência vencerem cedo. A lista de fusões é ordenada — a inferência aplica as fusões na ordem do treinamento.

### Passo 2: codificar com as fusões aprendidas

```python
def encode_bpe(word, merges):
    symbols = list(word) + ["</w>"]
    for a, b in merges:
        i = 0
        while i < len(symbols) - 1:
            if symbols[i] == a and symbols[i + 1] == b:
                symbols = symbols[:i] + [a + b] + symbols[i + 2:]
            else:
                i += 1
    return symbols
```

Ingênuo $O(n \cdot \lvert \text{merges} \rvert)$. Implementações de produção (tiktoken, HF Tokenizers) usam busca de rank de fusão com filas de prioridade e rodam em tempo quase linear.

### Passo 3: SentencePiece na prática

```python
import sentencepiece as spm

spm.SentencePieceTrainer.train(
    input="corpus.txt",
    model_prefix="my_tokenizer",
    vocab_size=8000,
    model_type="bpe",          # ou "unigram"
    character_coverage=0.9995, # menor para CJK (ex.: 0.9995 para inglês, 0.995 para japonês)
    normalization_rule_name="nmt_nfkc",
)

sp = spm.SentencePieceProcessor(model_file="my_tokenizer.model")
print(sp.encode("untokenizable", out_type=str))
# ['▁un', 'token', 'izable']
```

Observe: nenhuma pré-tokenização necessária, espaço codificado como `▁`, `character_coverage` controla o quão agressivamente caracteres raros são preservados vs mapeados para `<unk>`.

### Passo 4: tiktoken para vocabulários compatíveis com OpenAI

```python
import tiktoken
enc = tiktoken.get_encoding("o200k_base")
print(enc.encode("untokenizable"))        # [127340, 101028]
print(len(enc.encode("Hello, world!")))   # 4
```

Apenas codificação. Rápido (backend em Rust). Correspondência exata com a tokenização do GPT-4/5 para contagem de bytes, estimativa de custos e orçamento de janela de contexto.

## Armadilhas que ainda vão para produção em 2026

- **Deriva de tokenizador (Tokenizer drift).** Treinar no vocabulário A, implantar contra o vocabulário B. Os IDs de tokens diferem; o modelo gera lixo. Verifique o hash de `tokenizer.json` no CI.
- **Ambiguidade de espaços em branco.** Em BPE, "hello" vs " hello" produzem tokens diferentes. Sempre especifique `add_special_tokens` e `add_prefix_space` explicitamente.
- **Subtreinamento multilíngue.** Corpora pesados em inglês produzem vocabulários que dividem sistemas de escrita não latinos em 5-10x mais tokens. O mesmo prompt custa 5-10x mais em japonês/árabe no GPT-3.5. O `o200k_base` corrigiu isso parcialmente.
- **Divisões de emoji.** Um único emoji pode consumir 5 tokens. Verifique o tratamento de emojis ao orçar o contexto.

## Use na prática

A stack de 2026:

| Situação | Escolha |
|----------|---------|
| Treinar um modelo monolíngue do zero | HF Tokenizers (BPE) |
| Treinar um modelo multilíngue | SentencePiece (Unigram, `character_coverage=0.9995`) |
| Servir uma API compatível com OpenAI | tiktoken (`o200k_base` para GPT-4+) |
| Vocabulário específico de domínio (código, matemática, proteína) | Treinar BPE customizado no corpus do domínio, fundir com vocabulário base |
| Inferência na borda, modelo pequeno | Unigram (vocabulários menores funcionam melhor) |

O tamanho do vocabulário é uma decisão de escala, não uma constante. Heurística aproximada: 32k para <1B de parâmetros, 50-100k para 1-10B, 200k+ para multilíngue/fronteira.

## Entregue

Salve como `outputs/skill-bpe-vs-wordpiece.md`:

```markdown
---
name: tokenizer-picker
description: Pick tokenizer algorithm, vocab size, library for a given corpus and deployment target.
version: 1.0.0
phase: 5
lesson: 19
tags: [nlp, tokenization]
---

Given a corpus (size, languages, domain) and deployment target (training from scratch / fine-tuning / API-compatible inference), output:

1. Algorithm. BPE, Unigram, or WordPiece. One-sentence reason.
2. Library. SentencePiece, HF Tokenizers, or tiktoken. Reason.
3. Vocab size. Rounded to nearest 1k. Reason tied to model size and language coverage.
4. Coverage settings. `character_coverage`, `byte_fallback`, special-token list.
5. Validation plan. Average tokens-per-word on held-out set, OOV rate, compression ratio, round-trip decode equality.

Refuse to train a character-coverage <0.995 tokenizer on corpora with rare-script content. Refuse to ship a vocab without a frozen `tokenizer.json` hash check in CI. Flag any monolingual tokenizer under 16k vocab as likely under-spec.
```

## Exercícios

1. **Fácil.** Treine um BPE de 500 fusões no pequeno corpus de `code/main.py`. Codifique três palavras de validação. Quantas produziram exatamente 1 token vs >1 token?
2. **Médio.** Compare contagens de tokens em 100 frases da Wikipedia em inglês entre `cl100k_base`, `o200k_base` e um BPE SentencePiece que você treinar com vocab=32k. Relate a taxa de compressão de cada um.
3. **Difícil.** Treine o mesmo corpus com BPE, Unigram e WordPiece. Meça a acurácia downstream ao usar cada um em um pequeno classificador de sentimentos. A escolha altera o resultado em mais de 1 ponto de F1?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| BPE | Byte-Pair Encoding | Fusão gulosa dos pares de caracteres mais frequentes até atingir o tamanho de vocabulário alvo. |
| BPE em nível de byte | Nunca há tokens desconhecidos | BPE sobre os 256 bytes brutos; GPT-2 / Llama usam isso. |
| Unigram | Tokenizador probabilístico | Poda a partir de um grande conjunto candidato usando log-verossimilhança; usado por T5, Gemma. |
| SentencePiece | O dos espaços em branco | Biblioteca que treina BPE/Unigram em texto bruto; espaço codificado como `▁`. |
| tiktoken | O rápido | Codificador BPE em Rust da OpenAI para vocabulários pré-construídos. Sem treinamento. |
| Lista de fusões (Merge list) | Os números mágicos | Lista ordenada de fusões `(a, b) → ab`; a inferência aplica na ordem. |
| Cobertura de caracteres | Quão raro é raro demais? | Fração de caracteres no corpus de treinamento que o tokenizador deve cobrir; ~0,9995 típico. |

## Leitura adicional

- [Sennrich, Haddow, Birch (2015). Neural Machine Translation of Rare Words with Subword Units](https://arxiv.org/abs/1508.07909) — o artigo do BPE.
- [Kudo (2018). Subword Regularization with Unigram Language Model](https://arxiv.org/abs/1804.10959) — o artigo do Unigram.
- [Kudo, Richardson (2018). SentencePiece: A simple and language independent subword tokenizer](https://arxiv.org/abs/1808.06226) — a biblioteca.
- [Hugging Face — Summary of the tokenizers](https://huggingface.co/docs/transformers/tokenizer_summary) — referência concisa.
- [OpenAI tiktoken repo](https://github.com/openai/tiktoken) — cookbook + lista de codificações.
