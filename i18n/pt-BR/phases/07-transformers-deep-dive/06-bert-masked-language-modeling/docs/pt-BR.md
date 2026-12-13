# BERT — Masked Language Modeling

> O GPT prevê a próxima palavra. O BERT prevê uma palavra faltante. Uma frase de diferença — e meia década de tudo o que tem formato de embedding.

**Tipo:** Construir
**Linguagens:** Python, Rust
**Pré-requisitos:** Fase 7 · 05 (Transformer Completo), Fase 5 · 02 (Representação de Texto)
**Tempo:** ~45 minutos

## O problema

Em 2018, toda tarefa de NLP — sentimento, NER, QA, implicação textual — treinava seu próprio modelo do zero em seus próprios dados rotulados. Não existia um checkpoint pré-treinado de "entender inglês" que você pudesse ajustar (fine-tuning). O ELMo (2018) mostrou que era possível pré-treinar embeddings contextuais com uma LSTM bidirecional; ajudava, mas não generalizava.

O BERT (Devlin et al. 2018) perguntou: e se pegássemos um encoder de transformer, treinássemos em todas as frases da internet e o forçássemos a prever palavras faltantes a partir do contexto dos dois lados? Então você faz fine-tuning de uma cabeça na sua tarefa final. A eficiência de parâmetros foi uma revelação.

O resultado: em 18 meses, o BERT e suas variantes (RoBERTa, ALBERT, ELECTRA) dominaram todos os rankings de NLP que existiam. Em 2020, todo mecanismo de busca, pipeline de moderação de conteúdo e sistema de busca semântica no planeta tinha um BERT por dentro.

Em 2026, modelos encoder-only continuam sendo a ferramenta certa para classificação, recuperação e extração estruturada — eles rodam de 5 a 10× mais rápido por token do que decoders e seus embeddings são a espinha dorsal de todo stack moderno de recuperação. O ModernBERT (dezembro de 2024) levou a arquitetura para contexto de 8K com Flash Attention + RoPE + GeGLU.

## O conceito

![Masked language modeling: escolha tokens, mascare-os, preveja os originais](../assets/bert-mlm.svg)

### O sinal de treinamento

Pegue uma frase: `the quick brown fox jumps over the lazy dog`.

Mascare 15% dos tokens aleatoriamente:

```
input:  the [MASK] brown fox jumps [MASK] the lazy dog
target: the  quick brown fox jumps  over  the lazy dog
```

Treine o modelo para prever os tokens originais nas posições mascaradas. Como o encoder é bidirecional, prever `[MASK]` na posição 1 pode usar `brown fox jumps` nas posições 2+. Isso é o que o GPT não consegue fazer.

### As regras de máscara do BERT

Dos 15% de tokens selecionados para predição:

- 80% são substituídos por `[MASK]`.
- 10% são substituídos por um token aleatório.
- 10% são deixados inalterados.

Por que não sempre `[MASK]`? Porque `[MASK]` nunca aparece no momento da inferência. Treinar o modelo para esperar `[MASK]` em 100% das posições mascaradas criaria uma mudança de distribuição entre o pré-treinamento e o fine-tuning. Os 10% aleatórios + 10% inalterados mantêm o modelo honesto.

### Next Sentence Prediction (NSP) — e por que foi descartado

O BERT original também treinava em NSP: dadas duas frases A e B, prever se B vem depois de A. O RoBERTa (2019) fez ablação disso e mostrou que o NSP atrapalhava, não ajudava. Encoders modernos o ignoram.

### O que mudou em 2026: ModernBERT

O artigo ModernBERT de 2024 reconstruiu o bloco com primitivos de 2026:

| Componente | BERT original (2018) | ModernBERT (2024) |
|------------|----------------------|-------------------|
| Posicional | Absoluta aprendida | RoPE |
| Ativação | GELU | GeGLU |
| Normalização | LayerNorm | Pre-norm RMSNorm |
| Atenção | Densa completa | Alternando local (128) + global |
| Comprimento de contexto | 512 | 8192 |
| Tokenizer | WordPiece | BPE |

E diferente do stack de 2018, ele é nativo para Flash Attention. A inferência é de 2 a 3× mais rápida em comprimento de sequência 8K do que o DeBERTa-v3 com pontuações GLUE melhores.

### Casos de uso que ainda escolhem um encoder em 2026

| Tarefa | Por que encoder supera decoder |
|--------|-------------------------------|
| Embeddings para recuperação / busca semântica | Contexto bidirecional = melhor qualidade de embedding por token |
| Classificação (sentimento, intenção, toxicidade) | Um forward pass; sem sobrecarga de geração |
| NER / rotulagem de tokens | Saída por posição, nativamente bidirecional |
| Implicação zero-shot (NLI) | Cabeça classificadora sobre o encoder |
| Reranker para RAG | Pontuação via cross-encoder, 10x mais rápido que rerankers com LLM |

```figure
transformer-residual
```

## Construa na prática

### Passo 1: lógica de mascaramento

Veja `code/main.py`. A função `create_mlm_batch` recebe uma lista de IDs de tokens, um tamanho de vocabulário e uma probabilidade de máscara. Retorna IDs de entrada (com máscaras aplicadas) e rótulos (apenas nas posições mascaradas, -100 no restante — a convenção de índice ignorado do PyTorch).

```python
def create_mlm_batch(tokens, vocab_size, mask_prob=0.15, rng=None):
    input_ids = list(tokens)
    labels = [-100] * len(tokens)
    for i, t in enumerate(tokens):
        if rng.random() < mask_prob:
            labels[i] = t
            r = rng.random()
            if r < 0.8:
                input_ids[i] = MASK_ID
            elif r < 0.9:
                input_ids[i] = rng.randrange(vocab_size)
            # senão: mantém original
    return input_ids, labels
```

### Passo 2: executar predição de MLM em um corpus minúsculo

Treine um encoder de 2 camadas + cabeça MLM em um vocabulário de 20 palavras, 200 frases. Sem gradiente — fazemos verificações de sanidade do forward pass. Treinamento completo precisa de PyTorch.

### Passo 3: comparar tipos de máscara

Mostre como a regra de três vias mantém o modelo utilizável sem `[MASK]`. Faça predições em uma frase sem máscara e em uma frase mascarada. Ambas devem produzir distribuições de tokens razoáveis porque o modelo viu ambos os padrões no treinamento.

### Passo 4: cabeça de fine-tuning

Substitua a cabeça MLM por uma cabeça de classificação em um conjunto simples de sentimentos. Apenas a cabeça treina; o encoder fica congelado. Esse é o padrão que toda aplicação BERT segue.

## Use na prática

```python
from transformers import AutoModel, AutoTokenizer

tok = AutoTokenizer.from_pretrained("answerdotai/ModernBERT-base")
model = AutoModel.from_pretrained("answerdotai/ModernBERT-base")

text = "Attention is all you need."
inputs = tok(text, return_tensors="pt")
out = model(**inputs).last_hidden_state   # (1, N, 768)
```

**Modelos de embedding são BERT com fine-tuning.** Modelos `sentence-transformers` como `all-MiniLM-L6-v2` são BERTs treinados com perda contrastiva. O encoder é o mesmo. A perda mudou.

**Rerankers cross-encoder também são BERT com fine-tuning.** Classificação de pares em `[CLS] query [SEP] doc [SEP]`. A atenção bidirecional entre query e documento é exatamente o que dá aos cross-encoders sua vantagem de qualidade sobre biencoders.

**Quando não escolher BERT em 2026.** Qualquer coisa generativa. O encoder não tem uma maneira sensata de produzir tokens de forma autorregressiva. Além disso: qualquer coisa abaixo de 1B de parâmetros onde um decoder pequeno pode igualar a qualidade com mais flexibilidade (Phi-3-Mini, Qwen2-1.5B).

## Entregue

Veja `outputs/skill-bert-finetuner.md`. A skill define o escopo de um fine-tune de BERT (escolha de backbone, especificação de cabeça, dados, avaliação, critério de parada) para uma nova tarefa de classificação ou extração.

## Exercícios

1. **Fácil.** Execute `code/main.py` e imprima a distribuição de máscaras em 10.000 tokens. Confirme que ~15% são selecionados e, desses, ~80% viram `[MASK]`.
2. **Médio.** Implemente whole-word masking: se uma palavra é tokenizada em subpalavras, mascare todas as subpalavras juntas ou nenhuma. Meça se isso melhora a acurácia de MLM em um corpus de 500 frases.
3. **Difícil.** Treine um BERT minúsculo (2 camadas, d=64) em 10.000 frases de um dataset público. Faça fine-tuning do token `[CLS]` para sentimento no SST-2. Compare contra um baseline decoder-only com parâmetros equivalentes — qual vence?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| MLM | "Masked language modeling" | Sinal de treinamento: substituir aleatoriamente 15% dos tokens por `[MASK]` e prever os originais. |
| Bidirecional | "Olha para os dois lados" | A atenção do encoder não tem máscara causal — cada posição enxerga todas as outras posições. |
| `[CLS]` | "O token de pooling" | Um token especial prefixado a toda sequência; seu embedding final é usado como representação da frase. |
| `[SEP]` | "Separador de segmento" | Separa sequências pareadas (ex.: query/doc, frase A/B). |
| NSP | "Next sentence prediction" | Segunda tarefa de pré-treinamento do BERT; provou-se inútil no RoBERTa, abandonada após 2019. |
| Fine-tuning | "Adaptar para uma tarefa" | Manter o encoder majoritariamente congelado; treinar uma pequena cabeça no topo para a tarefa final. |
| Cross-encoder | "Um reranker" | Um BERT que recebe tanto query quanto documento como entrada e gera uma pontuação de relevância. |
| ModernBERT | "Atualização de 2024" | Encoder reconstruído com RoPE, RMSNorm, GeGLU, atenção local/global alternada, contexto de 8K. |

## Leitura complementar

- [Devlin et al. (2018). BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding](https://arxiv.org/abs/1810.04805) — artigo original.
- [Liu et al. (2019). RoBERTa: A Robustly Optimized BERT Pretraining Approach](https://arxiv.org/abs/1907.11692) — como treinar BERT do jeito certo; elimina NSP.
- [Clark et al. (2020). ELECTRA: Pre-training Text Encoders as Discriminators Rather Than Generators](https://arxiv.org/abs/2003.10555) — detecção de token substituído supera MLM com mesma computação.
- [Warner et al. (2024). Smarter, Better, Faster, Longer: A Modern Bidirectional Encoder](https://arxiv.org/abs/2412.13663) — artigo do ModernBERT.
- [HuggingFace `modeling_bert.py`](https://github.com/huggingface/transformers/blob/main/src/transformers/models/bert/modeling_bert.py) — referência canônica de encoder.
