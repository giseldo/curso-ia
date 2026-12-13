# Construindo um Tokenizer do Zero

> A Lição 01 deu a você um brinquedo. Esta lição dá a você uma arma.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 10, Lição 01 (Tokenizers: BPE, WordPiece, SentencePiece)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Construir um tokenizer BPE de nível de produção que lida com Unicode, normalização de espaços em branco e tokens especiais
- Implementar fallback em nível de byte para que o tokenizer possa codificar qualquer entrada (incluindo emoji, CJK e código) sem tokens desconhecidos
- Adicionar padrões regex de pré-tokenização que dividem o texto nas fronteiras de palavras antes de aplicar as mesclagens BPE
- Treinar um tokenizer personalizado em um corpus e avaliar sua taxa de compressão contra o tiktoken em texto multilíngue

## O problema

Seu tokenizer BPE da Lição 01 funciona em texto em inglês. Agora jogue japonês nele. Ou emoji. Ou código Python com tabulações e espaços misturados.

Ele quebra.

Não porque o BPE esteja errado -- mas porque a implementação está incompleta. Um tokenizer de produção lida com bytes brutos em qualquer codificação, normaliza Unicode antes de dividir, gerencia tokens especiais que nunca são mesclados, encadeia pré-tokenização com divisão de subpalavras e faz tudo isso rápido o suficiente para não gargalar um pipeline de treinamento processando 15 trilhões de tokens.

O tokenizer do GPT-2 tem 50.257 tokens. O do Llama 3 tem 128.256. O do GPT-4 tem aproximadamente 100.000. Esses não são números de brinquedo. As tabelas de mesclagens por trás desses vocabulários foram treinadas em centenas de gigabytes de texto, e o maquinário ao redor -- normalização, pré-tokenização, injeção de tokens especiais, formatação de chat template -- é o que separa um tokenizer que lida com "hello world" de um que lida com a internet inteira.

Você vai construir esse maquinário.

## O conceito

### O pipeline completo

Um tokenizer de produção não é um único algoritmo. É um pipeline de cinco estágios, cada um resolvendo um problema diferente.

```mermaid
graph LR
    A[Raw Text] --> B[Normalize]
    B --> C[Pre-Tokenize]
    C --> D[BPE Merge]
    D --> E[Special Tokens]
    E --> F[Token IDs]

    style A fill:#1a1a2e,stroke:#e94560,color:#fff
    style B fill:#1a1a2e,stroke:#e94560,color:#fff
    style C fill:#1a1a2e,stroke:#e94560,color:#fff
    style D fill:#1a1a2e,stroke:#e94560,color:#fff
    style E fill:#1a1a2e,stroke:#e94560,color:#fff
    style F fill:#1a1a2e,stroke:#e94560,color:#fff
```

Cada estágio tem um trabalho específico:

| Estágio | O que faz | Por que importa |
|-------|-------------|----------------|
| Normalize | Unicode NFKC, minúsculas opcional, remover acentos opcional | A ligadura "fi" (U+FB01) vira "fi" (dois caracteres). Sem isso, a mesma palavra recebe tokens diferentes. |
| Pre-Tokenize | Dividir texto em blocos antes do BPE | Impede o BPE de mesclar através de fronteiras de palavras. "the cat" nunca deve produzir um token "e c". |
| BPE Merge | Aplicar regras de mesclagem aprendidas a sequências de bytes | A compressão central. Transforma bytes brutos em tokens de subpalavras. |
| Special Tokens | Injetar [BOS], [EOS], [PAD], marcadores de chat template | Esses tokens têm IDs fixos. Eles nunca participam de mesclagens BPE. O modelo precisa deles para estrutura. |
| ID Mapping | Converter strings de tokens em IDs inteiros | O modelo vê inteiros, não strings. |

### Byte-Level BPE

O tokenizer da Lição 01 operava sobre bytes UTF-8. Essa foi a escolha certa. Mas pulamos algo importante: o que acontece quando esses bytes não são UTF-8 válidos?

O BPE em nível de byte resolve isso tratando todo valor de byte possível (0-255) como um token válido. Seu vocabulário base tem exatamente 256 entradas. Qualquer arquivo -- texto, binário, corrompido -- pode ser tokenizado sem produzir um token desconhecido.

O GPT-2 adicionou um truque: mapear cada byte para um caractere Unicode imprimível para que o vocabulário permaneça legível para humanos. O byte 0x20 (espaço) vira o caractere "G" no mapeamento deles. Isso é puramente cosmético. O algoritmo não se importa.

O verdadeiro poder: o BPE em nível de byte lida com qualquer idioma da Terra. Caracteres chineses têm 3 bytes UTF-8 cada. Japonês pode ter 3-4 bytes. Árabe, devanágari, emoji -- tudo são apenas sequências de bytes. O algoritmo BPE encontra padrões nessas sequências de bytes exatamente da mesma forma que encontra padrões em bytes ASCII em inglês.

### Pré-tokenização

Antes que o BPE toque no seu texto, você precisa dividi-lo em blocos (chunks). Isso impede que o algoritmo de mesclagem crie tokens que atravessam fronteiras de palavras.

O GPT-2 usa um padrão regex para dividir o texto:

```
'(?:[sdmt]|ll|ve|re)| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+
```

Esse padrão divide em contrações ("don't" vira "don" + "'t"), palavras com espaços iniciais opcionais, números, pontuação e espaços em branco. O espaço inicial é mantido anexado à palavra -- então "the cat" vira [" the", " cat"], não ["the", " ", "cat"].

O Llama usa o SentencePiece, que pula o regex completamente. Ele trata o fluxo de bytes bruto como uma única sequência longa e deixa o algoritmo BPE descobrir as fronteiras. Isso é mais simples, mas dá ao BPE mais liberdade para criar tokens entre palavras.

A escolha importa. O regex do GPT-2 impede que o tokenizer aprenda que "the" no final de uma palavra e "the" no início da próxima devam ser mesclados. O SentencePiece permite isso, o que às vezes produz compressão mais eficiente, mas tokens menos interpretáveis.

### Tokens especiais

Todo tokenizer de produção reserva IDs de token para marcadores estruturais:

| Token | Propósito | Usado por |
|-------|---------|---------|
| `[BOS]` / `<s>` | Início de sequência | Llama 3, GPT |
| `[EOS]` / `</s>` | Fim de sequência | Todos os modelos |
| `[PAD]` | Preenchimento para alinhamento de lote | BERT, T5 |
| `[UNK]` | Token desconhecido (byte-level BPE elimina isso) | BERT, WordPiece |
| `<\|im_start\|>` | Início de fronteira de mensagem de chat | ChatGPT, Qwen |
| `<\|im_end\|>` | Fim de fronteira de mensagem de chat | ChatGPT, Qwen |
| `<\|user\|>` | Marcador de turno do usuário | Llama 3 |
| `<\|assistant\|>` | Marcador de turno do assistente | Llama 3 |

Tokens especiais nunca são divididos pelo BPE. Eles são correspondidos exatamente antes de o algoritmo de mesclagem rodar, substituídos por seu ID fixo, e o texto ao redor é tokenizado normalmente.

### Chat Templates

É aqui que a maioria das pessoas se confunde e a maioria das implementações quebra.

Quando você envia mensagens para um modelo de chat, a API aceita uma lista de mensagens:

```
[
  {"role": "system", "content": "You are helpful."},
  {"role": "user", "content": "Hello"},
  {"role": "assistant", "content": "Hi there!"}
]
```

O modelo não vê JSON. Ele vê uma sequência plana de tokens. O chat template converte mensagens nessa sequência plana usando tokens especiais. Cada modelo faz isso de forma diferente:

```
Llama 3:
<|begin_of_text|><|start_header_id|>system<|end_header_id|>

You are helpful.<|eot_id|><|start_header_id|>user<|end_header_id|>

Hello<|eot_id|><|start_header_id|>assistant<|end_header_id|>

Hi there!<|eot_id|>

ChatGPT:
<|im_start|>system
You are helpful.<|im_end|>
<|im_start|>user
Hello<|im_end|>
<|im_start|>assistant
Hi there!<|im_end|>
```

Erre o template e o modelo produz lixo. Ele foi treinado em um formato exato. Qualquer desvio -- uma quebra de linha faltando, um token trocado, um espaço extra -- coloca a entrada fora da distribuição de treinamento.

### Velocidade

Python é lento demais para tokenização em produção.

O tiktoken (OpenAI) é escrito em Rust com bindings em Python. O HuggingFace tokenizers também é Rust. O SentencePiece é C++. Eles alcançam acelerações de 10 a 100x sobre Python puro.

Para perspectiva: tokenizar 15 trilhões de tokens para o pré-treinamento do Llama 3 a 1 milhão de tokens por segundo (Python rápido) levaria 174 dias. A 100 milhões de tokens por segundo (Rust), leva 1,7 dia.

Você está construindo em Python para entender o algoritmo. Em produção, você usaria uma implementação compilada e só tocaria no wrapper Python.

```figure
weight-tying
```

## Construa na prática

### Passo 1: Codificação em nível de byte

A base. Converter qualquer string em uma sequência de bytes, mapear cada byte para um caractere imprimível para exibição e reverter o processo.

```python
def bytes_to_tokens(text):
    return list(text.encode("utf-8"))

def tokens_to_text(token_bytes):
    return bytes(token_bytes).decode("utf-8", errors="replace")
```

Teste em texto multilíngue para ver as contagens de bytes:

```python
texts = [
    ("English", "hello"),
    ("Chinese", "你好"),
    ("Emoji", "🔥"),
    ("Mixed", "hello你好🔥"),
]

for label, text in texts:
    b = bytes_to_tokens(text)
    print(f"{label}: {len(text)} chars -> {len(b)} bytes -> {b}")
```

"hello" tem 5 bytes. "你好" tem 6 bytes (3 por caractere). O emoji de fogo tem 4 bytes. O tokenizer em nível de byte não se importa com qual idioma é. Bytes são bytes.

### Passo 2: Pré-tokenizer com Regex

Divida o texto em blocos usando o padrão regex do GPT-2. Cada bloco é tokenizado de forma independente pelo BPE.

```python
import re

try:
    import regex
    GPT2_PATTERN = regex.compile(
        r"""'(?:[sdmt]|ll|ve|re)| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+"""
    )
except ImportError:
    GPT2_PATTERN = re.compile(
        r"""'(?:[sdmt]|ll|ve|re)| ?[^\W\d_]+| ?\d+| ?(?:[^\s\w]|_)+|\s+(?!\S)|\s+"""
    )

def pre_tokenize(text):
    return [match.group() for match in GPT2_PATTERN.finditer(text)]
```

O módulo `regex` suporta escapes de propriedades Unicode (`\p{L}` para letras, `\p{N}` para números). O módulo `re` da biblioteca padrão não suporta, então o fallback constrói as mesmas classes a partir de `\w`: `[^\W\d_]` corresponde a qualquer letra Unicode e `\d` a qualquer dígito Unicode. Para tokenizers multilíngues de produção, instale `regex`.

Teste:

```python
print(pre_tokenize("Hello, world! Don't stop."))
# ['Hello', ',', ' world', '!', ' Don', "'t", ' stop', '.']
```

O espaço inicial permanece anexado à palavra que o segue. A primeira palavra não tem espaço antes dela, então seu bloco é `Hello`. Contrações dividem no apóstrofo. A pontuação vira seu próprio bloco. O BPE nunca mesclará tokens através dessas fronteiras.

### Passo 3: BPE em sequências de bytes

O algoritmo central da Lição 01, mas agora operando em blocos pré-tokenizados de forma independente.

```python
from collections import Counter

def get_byte_pairs(chunks):
    pairs = Counter()
    for chunk in chunks:
        byte_seq = list(chunk.encode("utf-8"))
        for i in range(len(byte_seq) - 1):
            pairs[(byte_seq[i], byte_seq[i + 1])] += 1
    return pairs

def apply_merge(byte_seq, pair, new_id):
    merged = []
    i = 0
    while i < len(byte_seq):
        if i < len(byte_seq) - 1 and byte_seq[i] == pair[0] and byte_seq[i + 1] == pair[1]:
            merged.append(new_id)
            i += 2
        else:
            merged.append(byte_seq[i])
            i += 1
    return merged
```

### Passo 4: Tratamento de tokens especiais

Tokens especiais precisam de correspondência exata e IDs fixos. Eles ignoram o BPE completamente.

```python
class SpecialTokenHandler:
    def __init__(self):
        self.special_tokens = {}
        self.pattern = None

    def add_token(self, token_str, token_id):
        self.special_tokens[token_str] = token_id
        escaped = [re.escape(t) for t in sorted(self.special_tokens.keys(), key=len, reverse=True)]
        self.pattern = re.compile("|".join(escaped))

    def split_with_specials(self, text):
        if not self.pattern:
            return [(text, False)]
        parts = []
        last_end = 0
        for match in self.pattern.finditer(text):
            if match.start() > last_end:
                parts.append((text[last_end:match.start()], False))
            parts.append((match.group(), True))
            last_end = match.end()
        if last_end < len(text):
            parts.append((text[last_end:], False))
        return parts
```

### Passo 5: Classe completa do Tokenizer

Encadeie tudo: normalizar, dividir em tokens especiais, pré-tokenizar, mesclar BPE, mapear para IDs.

```python
import unicodedata

class ProductionTokenizer:
    def __init__(self):
        self.merges = {}
        self.vocab = {i: bytes([i]) for i in range(256)}
        self.special_handler = SpecialTokenHandler()
        self.next_id = 256

    def normalize(self, text):
        return unicodedata.normalize("NFKC", text)

    def train(self, text, num_merges):
        text = self.normalize(text)
        chunks = pre_tokenize(text)
        chunk_bytes = [list(chunk.encode("utf-8")) for chunk in chunks]

        for i in range(num_merges):
            pairs = Counter()
            for seq in chunk_bytes:
                for j in range(len(seq) - 1):
                    pairs[(seq[j], seq[j + 1])] += 1
            if not pairs:
                break
            best = max(pairs, key=pairs.get)
            new_id = self.next_id
            self.next_id += 1
            self.merges[best] = new_id
            self.vocab[new_id] = self.vocab[best[0]] + self.vocab[best[1]]
            chunk_bytes = [apply_merge(seq, best, new_id) for seq in chunk_bytes]

    def add_special_token(self, token_str):
        token_id = self.next_id
        self.next_id += 1
        self.special_handler.add_token(token_str, token_id)
        self.vocab[token_id] = token_str.encode("utf-8")
        return token_id

    def encode(self, text):
        text = self.normalize(text)
        parts = self.special_handler.split_with_specials(text)
        all_ids = []
        for part_text, is_special in parts:
            if is_special:
                all_ids.append(self.special_handler.special_tokens[part_text])
            else:
                for chunk in pre_tokenize(part_text):
                    byte_seq = list(chunk.encode("utf-8"))
                    for pair, new_id in self.merges.items():
                        byte_seq = apply_merge(byte_seq, pair, new_id)
                    all_ids.extend(byte_seq)
        return all_ids

    def decode(self, ids):
        byte_parts = []
        for token_id in ids:
            if token_id in self.vocab:
                byte_parts.append(self.vocab[token_id])
        return b"".join(byte_parts).decode("utf-8", errors="replace")

    def vocab_size(self):
        return len(self.vocab)
```

### Passo 6: Teste multilíngue

O teste real. Jogue inglês, chinês, emoji e código nele.

```python
corpus = (
    "The quick brown fox jumps over the lazy dog. "
    "The quick brown fox runs through the forest. "
    "Machine learning models process natural language. "
    "Deep learning transforms how we build software. "
    "def train(model, data): return model.fit(data) "
    "def predict(model, x): return model(x) "
)

tok = ProductionTokenizer()
tok.train(corpus, num_merges=50)

bos = tok.add_special_token("<|begin|>")
eos = tok.add_special_token("<|end|>")

test_texts = [
    "The quick brown fox.",
    "你好世界",
    "Hello 🌍 World",
    "def foo(x): return x + 1",
    f"<|begin|>Hello<|end|>",
]

for text in test_texts:
    ids = tok.encode(text)
    decoded = tok.decode(ids)
    print(f"Input:   {text}")
    print(f"Tokens:  {len(ids)} ids")
    print(f"Decoded: {decoded}")
    print()
```

Caracteres chineses produzem 3 bytes cada. O emoji produz 4 bytes. Nenhum deles trava o tokenizer. Nenhum produz tokens desconhecidos. Esse é o poder do BPE em nível de byte.

## Use na prática

### Comparando tokenizers reais

Carregue os tokenizers reais do Llama 3, GPT-4 e Mistral. Veja como cada um lida com o mesmo parágrafo multilíngue.

```python
import tiktoken

gpt4_enc = tiktoken.get_encoding("cl100k_base")

test_paragraph = "Machine learning is powerful. 机器学习很强大。 L'apprentissage automatique est puissant. 🤖💪"

tokens = gpt4_enc.encode(test_paragraph)
pieces = [gpt4_enc.decode([t]) for t in tokens]
print(f"GPT-4 ({len(tokens)} tokens): {pieces}")
```

```python
from transformers import AutoTokenizer

llama_tok = AutoTokenizer.from_pretrained("meta-llama/Meta-Llama-3-8B")
mistral_tok = AutoTokenizer.from_pretrained("mistralai/Mistral-7B-v0.1")

for name, tok in [("Llama 3", llama_tok), ("Mistral", mistral_tok)]:
    tokens = tok.encode(test_paragraph)
    pieces = tok.convert_ids_to_tokens(tokens)
    print(f"{name} ({len(tokens)} tokens): {pieces[:20]}...")
```

Você verá contagens de tokens diferentes para o mesmo texto. O Llama 3 com vocabulário de 128K é mais agressivo ao mesclar padrões comuns. O GPT-4 com 100K fica no meio. O Mistral com 32K produz mais tokens, mas tem uma camada de embedding menor.

O tradeoff é sempre o mesmo: vocabulário maior significa sequências mais curtas, porém mais parâmetros.

## Entregue

Esta lição produz um prompt para construir e depurar tokenizers de produção. Veja `outputs/prompt-tokenizer-builder.md`.

## Exercícios

1. **Fácil:** Adicione um método `get_token_bytes(id)` que mostra os bytes brutos para qualquer ID de token. Use-o para inspecionar o que seus tokens mesclados mais comuns realmente representam.
2. **Médio:** Implemente o pré-tokenizer no estilo Llama que divide em espaços em branco e dígitos, mas mantém os espaços iniciais. Compare seu vocabulário com a abordagem regex do GPT-2 no mesmo corpus.
3. **Difícil:** Adicione um método de chat template que recebe uma lista de mensagens `{"role": ..., "content": ...}` e produz a sequência correta de tokens para o formato de chat do Llama 3. Teste-o contra a implementação do HuggingFace.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|----------------------|
| Byte-level BPE | "Tokenizer que funciona em bytes" | BPE com vocabulário base de 256 valores de byte -- lida com qualquer entrada sem tokens desconhecidos |
| Pré-tokenização | "Dividir antes do BPE" | Divisão baseada em regex ou regras que impede o BPE de mesclar através de fronteiras de palavras |
| Normalização NFKC | "Limpeza Unicode" | Decomposição canônica seguida de composição de compatibilidade -- ligadura "fi" vira "fi", "A" de largura total vira "A" |
| Chat template | "Como mensagens viram tokens" | O formato exato para converter uma lista de mensagens role/content em uma sequência plana de tokens -- específico do modelo e deve corresponder ao formato de treinamento |
| Tokens especiais | "Tokens de controle" | IDs de token reservados que ignoram o BPE -- [BOS], [EOS], [PAD], marcadores de chat -- correspondidos exatamente antes da mesclagem |
| Fertilidade | "Tokens por palavra" | Razão de tokens de saída para palavras de entrada -- 1,3 para inglês no GPT-4, 2-3 para coreano, maior significa contexto desperdiçado |
| tiktoken | "Tokenizer da OpenAI" | Implementação BPE em Rust com bindings Python -- 10-100x mais rápida que Python puro |
| Tabela de mesclagens | "O vocabulário" | Lista ordenada de mesclagens de pares de bytes aprendida durante o treinamento -- isso É o conhecimento aprendido do tokenizer |

## Leitura adicional

- [Código-fonte do OpenAI tiktoken](https://github.com/openai/tiktoken) -- implementação BPE em Rust usada pelo GPT-3.5/4
- [HuggingFace tokenizers](https://github.com/huggingface/tokenizers) -- biblioteca de tokenizers em Rust suportando BPE, WordPiece, Unigram
- [Artigo do Llama 3 (Meta, 2024)](https://arxiv.org/abs/2407.21783) -- detalhes sobre vocabulário de 128K e treinamento de tokenizer
- [SentencePiece (Kudo & Richardson, 2018)](https://arxiv.org/abs/1808.06226) -- tokenização agnóstica a idiomas
- [Código-fonte do tokenizer do GPT-2](https://github.com/openai/gpt-2/blob/master/src/encoder.py) -- o mapeamento original de bytes para Unicode
