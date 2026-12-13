# Tokenizers: BPE, WordPiece, SentencePiece

> Um tokenizer transforma texto nos inteiros que um modelo de linguagem lê, e decide se esses inteiros carregam significado ou o desperdiçam. Um tokenizer BPE parte de caracteres ou bytes individuais e mescla repetidamente o par adjacente mais frequente até que o vocabulário atinja o tamanho-alvo. Nesta lição, você implementa BPE do zero, escreve a regra de mesclagem do WordPiece como exercício e aprende como a tokenização Unigram poda um vocabulário em vez de mesclar.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 05 (Fundamentos de NLP)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar a tokenização BPE do zero, escrever a regra de mesclagem do WordPiece como exercício e comparar ambos com o Unigram, que poda um vocabulário em vez de mesclar
- Explicar como o tamanho do vocabulário afeta a eficiência do modelo: pequeno demais cria sequências longas, grande demais desperdiça parâmetros de embedding
- Analisar artefatos de tokenização entre idiomas e código, identificando onde tokenizers específicos falham
- Usar as bibliotecas tiktoken e sentencepiece para tokenizar texto e inspecionar os IDs de token resultantes

## O problema

Seu LLM não lê inglês. Ele não lê nenhum idioma. Ele lê números.

A distância entre "Hello, world!" e [15496, 11, 995, 0] é o tokenizer. Cada palavra, cada espaço, cada sinal de pontuação precisa ser convertido em um inteiro antes que um modelo possa processá-lo. Essa conversão não é neutra. Ela embute suposições no modelo que não podem ser desfeitas depois.

Erre nisso e seu modelo desperdiça capacidade codificando palavras comuns com múltiplos tokens. "unfortunately" vira quatro tokens em vez de um. Sua janela de contexto de 128K acabou de encolher 75% para textos ricos em palavras polissilábicas. Acerte nisso e a mesma janela de contexto comporta o dobro de significado. A diferença entre "este modelo lida bem com código" e "este modelo engasga com Python" muitas vezes se resume a como o tokenizer foi treinado.

Cada chamada de API que você faz para o GPT-4 ou Claude é cobrada por token. Cada token que seu modelo gera custa computação. Quanto menos tokens forem necessários para representar uma saída, mais rápida é a inferência ponta a ponta. A tokenização não é pré-processamento. É arquitetura.

## O conceito

### Três abordagens que falharam (e uma que venceu)

Existem três maneiras óbvias de converter texto em números. Duas delas não funcionam em escala.

**Tokenização em nível de palavra (word-level)** divide em espaços e pontuação. "The cat sat" vira ["The", "cat", "sat"]. Simples. Mas e quanto a "tokenization"? Ou "GPT-4o"? Ou uma palavra composta alemã como "Geschwindigkeitsbegrenzung"? O nível de palavra exige um vocabulário massivo para cobrir cada palavra em cada idioma. Se faltar uma palavra, você recebe o temido token `[UNK]` -- a forma do modelo dizer "não faço ideia do que é isso". Só o inglês tem mais de um milhão de formas de palavras. Adicione código, URLs, notação científica e outros 100 idiomas e você precisará de um vocabulário infinito.

**Tokenização em nível de caractere (character-level)** vai na direção oposta. "hello" vira ["h", "e", "l", "l", "o"]. O vocabulário é minúsculo (algumas centenas de caracteres). Nunca há tokens desconhecidos. Mas as sequências ficam extremamente longas. Uma frase que teria 10 tokens no nível de palavra vira 50 tokens no nível de caractere. O modelo precisa aprender que "t", "h", "e" juntos significam "the" -- queimando capacidade de atenção em algo que um humano aprende aos três anos de idade.

**Tokenização por subpalavras (subword)** encontra o ponto ideal. Palavras comuns permanecem inteiras: "the" é um token. Palavras raras se decompõem em pedaços significativos: "unhappiness" vira ["un", "happi", "ness"]. O vocabulário permanece gerenciável (30K a 128K tokens). As sequências permanecem curtas. Tokens desconhecidos praticamente desaparecem porque qualquer palavra pode ser construída a partir de pedaços de subpalavras.

Todo LLM moderno usa tokenização por subpalavras. GPT-2, GPT-4, BERT, Llama 3, Claude -- todos eles. A questão é qual algoritmo.

```mermaid
graph TD
    A["Text: 'unhappiness'"] --> B{"Tokenization Strategy"}
    B -->|Word-level| C["['unhappiness']\n1 token if in vocab\n[UNK] if not"]
    B -->|Character-level| D["['u','n','h','a','p','p','i','n','e','s','s']\n11 tokens"]
    B -->|Subword BPE| E["['un','happi','ness']\n3 tokens"]

    style C fill:#ff6b6b,color:#fff
    style D fill:#ffa500,color:#fff
    style E fill:#51cf66,color:#fff
```

### BPE: Byte Pair Encoding

BPE é um algoritmo de compressão guloso (greedy) reaproveitado para tokenização. A ideia é simples o suficiente para caber em uma ficha pautada.

Comece com caracteres individuais. Conte cada par adjacente no corpus de treinamento. Mescle o par mais frequente em um novo token. Repita até atingir o tamanho de vocabulário desejado.

```figure
tokenizer-bpe
```

Aqui está o BPE rodando em um corpus minúsculo com as palavras "lower", "lowest" e "newest":

```
Corpus (com frequências das palavras):
  "lower"  x5
  "lowest" x2
  "newest" x6

Passo 0 -- Começar com caracteres:
  l o w e r       (x5)
  l o w e s t     (x2)
  n e w e s t     (x6)

Passo 1 -- Contar pares adjacentes:
  (e,s): 8    (s,t): 8    (l,o): 7    (o,w): 7
  (w,e): 13   (e,r): 5    (n,e): 6    ...

Passo 2 -- Mesclar o par mais frequente (w,e) -> "we":
  l o we r        (x5)
  l o we s t      (x2)
  n e we s t      (x6)

Passo 3 -- Recontar e mesclar (e,s) -> "es":
  l o we r        (x5)
  l o we s t      (x2)    <- 'es' só se forma de 'e'+'s', não de 'we'+'s'
  n e we s t      (x6)    <- espere, o 'e' antes de 'we' e 's' depois de 'we'

Acompanhando isso com precisão:
  Após a mesclagem de "we", pares restantes:
  (l,o): 7   (o,we): 7   (we,r): 5   (we,s): 8
  (s,t): 8   (n,e): 6    (e,we): 6

Passo 3 -- Mesclar (we,s) -> "wes" ou (s,t) -> "st" (empatados em 8, escolha o primeiro):
  Mesclar (we,s) -> "wes":
  l o we r        (x5)
  l o wes t       (x2)
  n e wes t       (x6)

Passo 4 -- Mesclar (wes,t) -> "west":
  l o we r        (x5)
  l o west        (x2)
  n e west        (x6)

...continuar até atingir o tamanho-alvo do vocabulário.
```

A tabela de mesclagens (merge table) é o tokenizer. Para codificar um texto novo, aplique as mesclagens na ordem em que foram aprendidas. O corpus de treinamento determina quais mesclagens existem, e essa escolha molda permanentemente o que o modelo vê.

```mermaid
graph LR
    subgraph Training["BPE Training Loop"]
        direction TB
        T1["Start: character vocabulary"] --> T2["Count all adjacent pairs"]
        T2 --> T3["Merge most frequent pair"]
        T3 --> T4["Add merged token to vocab"]
        T4 --> T5{"Reached target\nvocab size?"}
        T5 -->|No| T2
        T5 -->|Yes| T6["Done: save merge table"]
    end
```

### Byte-Level BPE (GPT-2, GPT-3, GPT-4)

O BPE padrão opera sobre caracteres Unicode. O BPE em nível de byte (byte-level BPE) opera sobre bytes brutos (0-255). Isso oferece um vocabulário base de exatamente 256 entradas, lida com qualquer idioma ou codificação e nunca produz um token desconhecido.

O GPT-2 introduziu essa abordagem. O vocabulário base cobre todo byte possível. As mesclagens BPE constroem em cima disso. A biblioteca tiktoken da OpenAI implementa BPE em nível de byte com estes tamanhos de vocabulário:

- GPT-2: 50.257 tokens
- GPT-3.5/GPT-4: ~100.256 tokens (codificação cl100k_base)
- GPT-4o: 200.019 tokens (codificação o200k_base)

### WordPiece (BERT)

O WordPiece parece semelhante ao BPE, mas escolhe as mesclagens de forma diferente. Em vez de frequência bruta, ele maximiza a verossimilhança (likelihood) dos dados de treinamento:

```
Critério de mesclagem BPE:       count(A, B)
Critério de mesclagem WordPiece: count(AB) / (count(A) * count(B))
```

O BPE pergunta: "Qual par aparece com mais frequência?" O WordPiece pergunta: "Qual par aparece junto com mais frequência do que você esperaria por acaso?" Essa diferença sutil produz vocabulários diferentes. O WordPiece favorece mesclagens em que a coocorrência é surpreendente, não apenas frequente.

O WordPiece também usa um prefixo "##" para subpalavras de continuação:

```
"unhappiness" -> ["un", "##happi", "##ness"]
"embedding"   -> ["em", "##bed", "##ding"]
```

O prefixo "##" informa que este pedaço continua um token anterior. O BERT usa WordPiece com um vocabulário de 30.522 tokens. Toda variante do BERT -- o tokenizer do RoBERTa na verdade é BPE, mas o próprio BERT é WordPiece.

### SentencePiece (Llama, T5)

O SentencePiece trata a entrada como um fluxo bruto de caracteres Unicode, incluindo espaços em branco. Sem etapa de pré-tokenização. Sem regras específicas de idioma sobre fronteiras de palavras. Isso o torna genuinamente agnóstico a idiomas -- funciona em chinês, japonês, tailandês e outros idiomas onde espaços não separam palavras.

O SentencePiece suporta dois algoritmos:
- **Modo BPE**: mesma lógica de mesclagem do BPE padrão, aplicada a sequências brutas de caracteres
- **Modo Unigram**: começa com um vocabulário grande e remove iterativamente os tokens que menos afetam a verossimilhança geral. O inverso do BPE -- podar em vez de mesclar.

O Llama 2 usa SentencePiece BPE com um vocabulário de 32.000 tokens. O T5 usa SentencePiece Unigram com 32.000 tokens. Nota: o Llama 3 mudou para um tokenizer BPE em nível de byte baseado em tiktoken com 128.256 tokens.

### Tradeoffs de tamanho de vocabulário

Esta é uma decisão real de engenharia com consequências mensuráveis.

```mermaid
graph LR
    subgraph Small["Small Vocab (32K)\ne.g., BERT, T5"]
        S1["More tokens per text"]
        S2["Longer sequences"]
        S3["Smaller embedding matrix"]
        S4["Better rare-word handling"]
    end
    subgraph Large["Large Vocab (128K+)\ne.g., Llama 3, GPT-4o"]
        L1["Fewer tokens per text"]
        L2["Shorter sequences"]
        L3["Larger embedding matrix"]
        L4["Faster inference"]
    end
```

Números concretos. Para um vocabulário de 128K com embeddings de 4.096 dimensões, a matriz de embeddings sozinha tem 128.000 x 4.096 = 524 milhões de parâmetros. Para um vocabulário de 32K, são 131 milhões de parâmetros. Isso é uma diferença de 400M de parâmetros apenas pela escolha do tokenizer.

Mas vocabulários maiores comprimem o texto de forma mais agressiva. O mesmo parágrafo em inglês que leva 100 tokens com um vocabulário de 32K pode levar 70 tokens com um vocabulário de 128K. Isso significa 30% menos passagens diretas (forward passes) durante a geração. Para um modelo atendendo milhões de requisições, isso é uma redução direta no custo computacional.

A tendência é clara: os tamanhos de vocabulário estão crescendo. O GPT-2 usou 50.257. O GPT-4 usa ~100K. O Llama 3 usa 128K. O GPT-4o usa 200K.

| Modelo | Tamanho do Vocab | Tipo de Tokenizer | Média de Tokens por Palavra em Inglês |
|-------|-----------|----------------|---------------------------|
| BERT | 30.522 | WordPiece | ~1,4 |
| GPT-2 | 50.257 | Byte-level BPE | ~1,3 |
| Llama 2 | 32.000 | SentencePiece BPE | ~1,4 |
| GPT-4 | ~100.256 | Byte-level BPE | ~1,2 |
| Llama 3 | 128.256 | Byte-level BPE (tiktoken) | ~1,1 |
| GPT-4o | 200.019 | Byte-level BPE | ~1,0 |

### O imposto multilíngue

Tokenizers treinados principalmente em inglês são brutais com outros idiomas. Texto em coreano no tokenizer do GPT-2 tem em média 2 a 3 tokens por palavra. Chinês pode ser pior. Isso significa que um usuário coreano efetivamente tem uma janela de contexto com metade do tamanho da de um usuário em inglês -- pagando o mesmo preço por menos densidade de informação.

É por isso que o Llama 3 quadruplicou seu vocabulário de 32K para 128K. Mais tokens dedicados a escritas não latinas significam uma compressão mais justa entre idiomas.

```figure
tokenizer-tradeoff
```

## Construa na prática

### Passo 1: Tokenizer em nível de caractere

Comece pela base. Um tokenizer em nível de caractere mapeia cada caractere para seu code point Unicode. Sem necessidade de treinamento. Sem tokens desconhecidos. Apenas um mapeamento direto.

```python
class CharTokenizer:
    def encode(self, text):
        return [ord(c) for c in text]

    def decode(self, tokens):
        return "".join(chr(t) for t in tokens)
```

"hello" vira [104, 101, 108, 108, 111]. Cada caractere é seu próprio token. Esta é a linha de base sobre a qual vamos melhorar.

### Passo 2: Tokenizer BPE do zero

A implementação real. Treinamos sobre bytes brutos (como o GPT-2), contamos pares, mesclamos o mais frequente e registramos cada mesclagem em ordem. A tabela de mesclagens é o tokenizer.

```python
from collections import Counter

class BPETokenizer:
    def __init__(self):
        self.merges = {}
        self.vocab = {}

    def _get_pairs(self, tokens):
        pairs = Counter()
        for i in range(len(tokens) - 1):
            pairs[(tokens[i], tokens[i + 1])] += 1
        return pairs

    def _merge_pair(self, tokens, pair, new_token):
        merged = []
        i = 0
        while i < len(tokens):
            if i < len(tokens) - 1 and tokens[i] == pair[0] and tokens[i + 1] == pair[1]:
                merged.append(new_token)
                i += 2
            else:
                merged.append(tokens[i])
                i += 1
        return merged

    def train(self, text, num_merges):
        tokens = list(text.encode("utf-8"))
        self.vocab = {i: bytes([i]) for i in range(256)}

        for i in range(num_merges):
            pairs = self._get_pairs(tokens)
            if not pairs:
                break
            best_pair = max(pairs, key=pairs.get)
            new_token = 256 + i
            tokens = self._merge_pair(tokens, best_pair, new_token)
            self.merges[best_pair] = new_token
            self.vocab[new_token] = self.vocab[best_pair[0]] + self.vocab[best_pair[1]]

        return self

    def encode(self, text):
        tokens = list(text.encode("utf-8"))
        for pair, new_token in self.merges.items():
            tokens = self._merge_pair(tokens, pair, new_token)
        return tokens

    def decode(self, tokens):
        byte_sequence = b"".join(self.vocab[t] for t in tokens)
        return byte_sequence.decode("utf-8", errors="replace")
```

O loop de treinamento é o núcleo do BPE: contar pares, mesclar o vencedor, repetir. Cada mesclagem reduz a contagem total de tokens. Após `num_merges` rodadas, o vocabulário cresce de 256 (bytes base) para 256 + num_merges.

A codificação aplica as mesclagens na ordem exata em que foram aprendidas. Isso importa. Se a mesclagem 1 criou "th" e a mesclagem 5 criou "the", a codificação precisa aplicar a mesclagem 1 primeiro para que "the" possa se formar a partir de "th" + "e" na mesclagem 5.

A decodificação é o inverso: consultar cada ID de token no vocabulário, concatenar os bytes e decodificar para UTF-8.

### Passo 3: Ciclo completo de codificação e decodificação

```python
corpus = (
    "The cat sat on the mat. The cat ate the rat. "
    "The dog sat on the log. The dog ate the frog. "
    "Natural language processing is the study of how computers "
    "understand and generate human language. "
    "Tokenization is the first step in any NLP pipeline."
)

tokenizer = BPETokenizer()
tokenizer.train(corpus, num_merges=40)

test_sentences = [
    "The cat sat on the mat.",
    "Natural language processing",
    "tokenization pipeline",
    "unhappiness",
]

for sentence in test_sentences:
    encoded = tokenizer.encode(sentence)
    decoded = tokenizer.decode(encoded)
    raw_bytes = len(sentence.encode("utf-8"))
    ratio = len(encoded) / raw_bytes
    print(f"'{sentence}'")
    print(f"  Tokens: {len(encoded)} (from {raw_bytes} bytes) -- ratio: {ratio:.2f}")
    print(f"  Roundtrip: {'PASS' if decoded == sentence else 'FAIL'}")
```

A taxa de compressão informa quão eficaz é o tokenizer. Uma taxa de 0,50 significa que o tokenizer comprimiu o texto para metade dos tokens em relação aos bytes brutos. Menor é melhor. No corpus de treinamento, a taxa será boa. Em texto fora da distribuição como "unhappiness" (que não aparece no corpus), a taxa será pior -- o tokenizer recorre à codificação em nível de caractere para padrões não vistos.

### Passo 4: Comparar com tiktoken

```python
import tiktoken

enc = tiktoken.get_encoding("cl100k_base")

texts = [
    "The cat sat on the mat.",
    "unhappiness",
    "Hello, world!",
    "def fibonacci(n): return n if n < 2 else fibonacci(n-1) + fibonacci(n-2)",
    "Geschwindigkeitsbegrenzung",
]

for text in texts:
    our_tokens = tokenizer.encode(text)
    tiktoken_tokens = enc.encode(text)
    tiktoken_pieces = [enc.decode([t]) for t in tiktoken_tokens]
    print(f"'{text}'")
    print(f"  Our BPE:   {len(our_tokens)} tokens")
    print(f"  tiktoken:  {len(tiktoken_tokens)} tokens -> {tiktoken_pieces}")
```

O tiktoken usa exatamente o mesmo algoritmo, mas treinado em centenas de gigabytes de texto com 100.000 mesclagens. O algoritmo é idêntico. A diferença está nos dados de treinamento e no número de mesclagens. Seu tokenizer treinado em um parágrafo com 40 mesclagens não pode competir com as 100K mesclagens do tiktoken em um corpus massivo. Mas o mecanismo é o mesmo.

### Passo 5: Análise de vocabulário

```python
def analyze_vocabulary(tokenizer, test_texts):
    total_tokens = 0
    total_chars = 0
    token_usage = Counter()

    for text in test_texts:
        encoded = tokenizer.encode(text)
        total_tokens += len(encoded)
        total_chars += len(text)
        for t in encoded:
            token_usage[t] += 1

    print(f"Vocabulary size: {len(tokenizer.vocab)}")
    print(f"Total tokens across all texts: {total_tokens}")
    print(f"Total characters: {total_chars}")
    print(f"Avg tokens per character: {total_tokens / total_chars:.2f}")

    print(f"\nMost used tokens:")
    for token_id, count in token_usage.most_common(10):
        token_bytes = tokenizer.vocab[token_id]
        display = token_bytes.decode("utf-8", errors="replace")
        print(f"  Token {token_id:4d}: '{display}' (used {count} times)")

    unused = [t for t in tokenizer.vocab if t not in token_usage]
    print(f"\nUnused tokens: {len(unused)} out of {len(tokenizer.vocab)}")
```

Isso revela a distribuição de Zipf no seu vocabulário. Poucos tokens dominam (espaços, "the", "e"). A maioria dos tokens raramente é usada. Tokenizers de produção otimizam para essa distribuição -- padrões comuns recebem IDs de token curtos, padrões raros recebem representações mais longas.

## Use na prática

Seu BPE do zero funciona. Agora veja como são as ferramentas de produção.

### tiktoken (OpenAI)

```python
import tiktoken

enc = tiktoken.get_encoding("cl100k_base")

text = "Tokenizers convert text to integers"
tokens = enc.encode(text)
print(f"Tokens: {tokens}")
print(f"Pieces: {[enc.decode([t]) for t in tokens]}")
print(f"Roundtrip: {enc.decode(tokens)}")
```

O tiktoken é escrito em Rust com bindings em Python. Ele codifica milhões de tokens por segundo. Mesmo algoritmo BPE, implementação de nível industrial.

### Hugging Face tokenizers

```python
from tokenizers import Tokenizer
from tokenizers.models import BPE
from tokenizers.trainers import BpeTrainer
from tokenizers.pre_tokenizers import ByteLevel

tokenizer = Tokenizer(BPE())
tokenizer.pre_tokenizer = ByteLevel()

trainer = BpeTrainer(vocab_size=1000, special_tokens=["<pad>", "<eos>", "<unk>"])
tokenizer.train(["corpus.txt"], trainer)

output = tokenizer.encode("The cat sat on the mat.")
print(f"Tokens: {output.tokens}")
print(f"IDs: {output.ids}")
```

A biblioteca tokenizers da Hugging Face também é Rust por baixo dos panos. Ela treina BPE em corpora na escala de gigabytes em segundos. É isso que você usa ao treinar seu próprio modelo.

### Carregando o Tokenizer do Llama

```python
from transformers import AutoTokenizer

tokenizer = AutoTokenizer.from_pretrained("meta-llama/Llama-3.1-8B")

text = "Tokenizers are the unsung heroes of LLMs"
tokens = tokenizer.encode(text)
print(f"Token IDs: {tokens}")
print(f"Tokens: {tokenizer.convert_ids_to_tokens(tokens)}")
print(f"Vocab size: {tokenizer.vocab_size}")

multilingual = ["Hello world", "Hola mundo", "Bonjour le monde"]
for text in multilingual:
    ids = tokenizer.encode(text)
    print(f"'{text}' -> {len(ids)} tokens")
```

O vocabulário de 128K do Llama 3 comprime texto não inglês significativamente melhor que o vocabulário de 50K do GPT-2. Você pode verificar isso por conta própria -- codifique a mesma frase em vários idiomas e conte os tokens.

## Entregue

Esta lição produz `outputs/prompt-tokenizer-analyzer.md` -- um prompt reutilizável que analisa a eficiência de tokenização para qualquer combinação de texto e modelo. Forneça uma amostra de texto a ele e ele informa qual tokenizer de modelo lida melhor com ela.

## Exercícios

1. Modifique o tokenizer BPE para imprimir o vocabulário a cada passo de mesclagem. Observe como "t" + "h" vira "th", depois "th" + "e" vira "the". Acompanhe como palavras comuns em inglês são montadas pedaço por pedaço.

2. Adicione tokens especiais (`<pad>`, `<eos>`, `<unk>`) ao tokenizer BPE. Atribua a eles os IDs 0, 1, 2 e desloque todos os outros tokens adequadamente. Implemente uma etapa de pré-tokenização que divide em espaços em branco antes de executar o BPE.

3. Implemente o critério de mesclagem do WordPiece (razão de verossimilhança em vez de frequência). Treine tanto o BPE quanto o WordPiece no mesmo corpus com o mesmo número de mesclagens. Compare os vocabulários resultantes -- qual deles produz subpalavras mais linguisticamente significativas?

4. Construa um benchmark de eficiência de tokenizer multilíngue. Pegue 10 frases em inglês, espanhol, chinês, coreano e árabe. Tokenize cada uma com o tiktoken (cl100k_base) e meça a média de tokens por caractere. Quantifique o "imposto multilíngue" para cada idioma.

5. Treine seu tokenizer BPE em um corpus maior (baixe um artigo da Wikipedia). Ajuste o número de mesclagens para atingir uma taxa de compressão dentro de 10% do tiktoken nesse mesmo texto. Isso força você a entender a relação entre tamanho do corpus, contagem de mesclagens e qualidade da compressão.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|----------------------|
| Token | "Uma palavra" | Uma unidade no vocabulário do modelo -- pode ser um caractere, subpalavra, palavra ou bloco de múltiplas palavras |
| BPE | "Alguma coisa de compressão" | Byte Pair Encoding -- mesclar iterativamente o par adjacente mais frequente de tokens até atingir o tamanho-alvo do vocabulário |
| WordPiece | "O tokenizer do BERT" | Como o BPE, mas as mesclagens maximizam a razão de verossimilhança count(AB)/(count(A)*count(B)) em vez da frequência bruta |
| SentencePiece | "Uma biblioteca de tokenizer" | Um tokenizer agnóstico a idiomas que opera sobre Unicode bruto sem pré-tokenização, suportando os algoritmos BPE e Unigram |
| Tamanho do vocabulário | "Quantas palavras ele conhece" | O número total de tokens únicos: GPT-2 tem 50.257, BERT tem 30.522, Llama 3 tem 128.256 |
| Fertilidade | "Não é um termo de tokenizer" | Número médio de tokens por palavra -- mede a eficiência do tokenizer entre idiomas (1,0 é perfeito, 3,0 significa que o modelo trabalha três vezes mais) |
| Byte-level BPE | "O tokenizer do GPT" | BPE operando sobre bytes brutos (0-255) em vez de caracteres Unicode, garantindo ausência de tokens desconhecidos para qualquer entrada |
| Tabela de mesclagens | "O arquivo do tokenizer" | Lista ordenada de mesclagens de pares aprendida durante o treinamento -- isso É o tokenizer, e a ordem importa |
| Pré-tokenização | "Dividir nos espaços" | Regras aplicadas antes da tokenização por subpalavras: divisão por espaços em branco, separação de dígitos, tratamento de pontuação |
| Taxa de compressão | "Quão eficiente é o tokenizer" | Tokens produzidos divididos pelos bytes de entrada -- menor significa melhor compressão e inferência mais rápida |

## Leitura adicional

- [Sennrich et al., 2016 -- "Neural Machine Translation of Rare Words with Subword Units"](https://arxiv.org/abs/1508.07909) -- o artigo que introduziu o BPE para NLP, transformando um algoritmo de compressão de 1994 na base da tokenização moderna
- [Kudo & Richardson, 2018 -- "SentencePiece: A simple and language independent subword tokenizer"](https://arxiv.org/abs/1808.06226) -- tokenização agnóstica a idiomas que tornou os modelos multilíngues práticos
- [Repositório OpenAI tiktoken](https://github.com/openai/tiktoken) -- implementação BPE de produção em Rust com bindings em Python, usada pelo GPT-3.5/4/4o
- [Documentação Hugging Face Tokenizers](https://huggingface.co/docs/tokenizers) -- treinamento de tokenizers de nível de produção com desempenho em Rust
