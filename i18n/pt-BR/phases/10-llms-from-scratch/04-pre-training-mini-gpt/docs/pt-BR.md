# Pré-Treinando um Mini GPT (124M de Parâmetros)

> O GPT-2 Small tem 124 milhões de parâmetros. São 12 camadas transformer, 12 cabeças de atenção e embeddings de 768 dimensões. Você pode treiná-lo do zero em uma única GPU em algumas horas. A maioria das pessoas nunca faz isso. Elas usam checkpoints pré-treinados. Mas se você não treinar um por conta própria, você não entende de verdade o que está acontecendo dentro do modelo sobre o qual está construindo produtos.

**Tipo:** Build
**Linguagens:** Python (com numpy)
**Pré-requisitos:** Fase 10, Lições 01-03 (Tokenizers, Construindo um Tokenizer, Pipelines de Dados)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Implementar a arquitetura completa do GPT-2 (124M de parâmetros) do zero: embeddings de token, embeddings posicionais, blocos transformer e a cabeça do modelo de linguagem
- Treinar um modelo GPT em um corpus de texto usando predição do próximo token com perda de entropia cruzada (cross-entropy loss)
- Implementar geração de texto autorregressiva com amostragem por temperatura e filtragem top-k/top-p
- Monitorar curvas de perda de treinamento e validar que o modelo aprende padrões coerentes de linguagem

## O problema

Você sabe o que é um transformer. Você já leu os diagramas. Você consegue recitar "attention is all you need" e desenhar caixas rotuladas "Multi-Head Attention" em um quadro branco.

Nada disso significa que você entende o que acontece quando um modelo gera texto.

Existem 124.438.272 parâmetros no GPT-2 Small (com weight tying). Cada um deles foi definido executando um loop de treinamento: forward pass, calcular a perda, backward pass, atualizar os pesos. Doze blocos transformer. Doze cabeças de atenção por bloco. Um espaço de embedding de 768 dimensões. Um vocabulário de 50.257 tokens. Toda vez que o modelo gera um token, todos os 124 milhões de parâmetros participam de uma única cadeia de multiplicações de matrizes que pega uma sequência de IDs de token e produz uma distribuição de probabilidade sobre o próximo token.

Se você nunca construiu isso por conta própria, está trabalhando com uma caixa-preta. Você pode usar a API. Você pode fazer fine-tuning. Mas quando algo dá errado -- quando o modelo alucina, quando se repete, quando se recusa a seguir instruções -- você não tem modelo mental do *porquê*.

Esta lição constrói o GPT-2 Small do zero. Não em PyTorch. Em numpy. Cada multiplicação de matriz é visível. Cada gradiente é calculado pelo seu código. Você verá exatamente como 124 milhões de números conspiram para prever a próxima palavra.

## O conceito

### A arquitetura GPT

O GPT é um modelo de linguagem autorregressivo. "Autorregressivo" significa que ele gera um token por vez, cada um condicionado a todos os tokens anteriores. A arquitetura é uma pilha de blocos decodificadores transformer.

Aqui está o grafo de computação completo dos IDs de token até as probabilidades do próximo token:

1. IDs de token entram. Formato: (batch_size, seq_len).
2. Busca de embedding de token. Cada ID mapeia para um vetor de 768 dimensões. Formato: (batch_size, seq_len, 768).
3. Busca de embedding de posição. Cada posição (0, 1, 2, ...) mapeia para um vetor de 768 dimensões. Mesmo formato.
4. Somar embeddings de token + embeddings de posição.
5. Passar por 12 blocos transformer.
6. Normalização de camada (layer normalization) final.
7. Projeção linear para o tamanho do vocabulário. Formato: (batch_size, seq_len, vocab_size).
8. Softmax para obter probabilidades.

Esse é o modelo inteiro. Sem convoluções. Sem recorrência. Apenas embeddings, atenção, redes feedforward e normalizações de camada empilhadas 12 vezes.

```mermaid
graph TD
    A["Token IDs\n(batch, seq_len)"] --> B["Token Embeddings\n(batch, seq_len, 768)"]
    A --> C["Position Embeddings\n(batch, seq_len, 768)"]
    B --> D["Add"]
    C --> D
    D --> E["Transformer Block 1"]
    E --> F["Transformer Block 2"]
    F --> G["..."]
    G --> H["Transformer Block 12"]
    H --> I["Layer Norm"]
    I --> J["Linear Head\n(768 -> 50257)"]
    J --> K["Softmax\nNext-token probabilities"]

    style A fill:#1a1a2e,stroke:#e94560,color:#fff
    style B fill:#1a1a2e,stroke:#0f3460,color:#fff
    style C fill:#1a1a2e,stroke:#0f3460,color:#fff
    style D fill:#1a1a2e,stroke:#16213e,color:#fff
    style E fill:#1a1a2e,stroke:#e94560,color:#fff
    style F fill:#1a1a2e,stroke:#e94560,color:#fff
    style H fill:#1a1a2e,stroke:#e94560,color:#fff
    style I fill:#1a1a2e,stroke:#16213e,color:#fff
    style J fill:#1a1a2e,stroke:#0f3460,color:#fff
    style K fill:#1a1a2e,stroke:#51cf66,color:#fff
```

### O bloco Transformer

Cada um dos 12 blocos segue o mesmo padrão. Arquitetura pre-norm (o GPT-2 usa pre-norm, não post-norm como o transformer original):

1. LayerNorm
2. Auto-atenção multi-cabeça (Multi-Head Self-Attention)
3. Conexão residual (somar a entrada de volta)
4. LayerNorm
5. Rede Feed-Forward (MLP)
6. Conexão residual (somar a entrada de volta)

As conexões residuais são críticas. Sem elas, os gradientes desaparecem quando chegam ao bloco 1 durante o backpropagation. Com elas, os gradientes podem fluir diretamente da perda para qualquer camada através do caminho de "atalho" (skip). É por isso que você pode empilhar 12, 32 ou até 96 blocos (há rumores de que o GPT-4 usa 120).

### Atenção: o mecanismo central

A auto-atenção permite que cada token olhe para cada token anterior e decida o quanto prestar atenção a cada um. Aqui está a matemática.

Para cada posição de token, calcule três vetores a partir da entrada:
- **Query (Q)**: "O que estou procurando?"
- **Key (K)**: "O que eu contenho?"
- **Value (V)**: "Qual informação eu carrego?"

```
Q = input @ W_q    (768 -> 768)
K = input @ W_k    (768 -> 768)
V = input @ W_v    (768 -> 768)

attention_scores = Q @ K^T / sqrt(d_k)
attention_scores = mask(attention_scores)   # máscara causal: -inf para posições futuras
attention_weights = softmax(attention_scores)
output = attention_weights @ V
```

A máscara causal é o que torna o GPT autorregressivo. A posição 5 pode prestar atenção às posições 0-5, mas não às 6, 7, 8 e assim por diante. Isso impede o modelo de "trapacear" olhando para tokens futuros durante o treinamento.

A **atenção multi-cabeça** divide o espaço de 768 dimensões em 12 cabeças de 64 dimensões cada. Cada cabeça aprende um padrão de atenção diferente. Uma cabeça pode rastrear relações sintáticas (concordância sujeito-verbo). Outra pode rastrear similaridade semântica (sinônimos). Outra pode rastrear proximidade posicional (palavras próximas). As saídas de todas as 12 cabeças são concatenadas e projetadas de volta para 768 dimensões.

```mermaid
graph LR
    subgraph MultiHead["Multi-Head Attention (12 heads)"]
        direction TB
        I["Input (768)"] --> S1["Split into 12 heads"]
        S1 --> H1["Head 1\n(64 dims)"]
        S1 --> H2["Head 2\n(64 dims)"]
        S1 --> H3["..."]
        S1 --> H12["Head 12\n(64 dims)"]
        H1 --> C["Concat (768)"]
        H2 --> C
        H3 --> C
        H12 --> C
        C --> O["Output Projection\n(768 -> 768)"]
    end

    subgraph SingleHead["Each Head Computes"]
        direction TB
        Q["Q = X @ W_q"] --> A["scores = Q @ K^T / 8"]
        K["K = X @ W_k"] --> A
        A --> M["Apply causal mask"]
        M --> SM["Softmax"]
        SM --> MUL["weights @ V"]
        V["V = X @ W_v"] --> MUL
    end

    style I fill:#1a1a2e,stroke:#e94560,color:#fff
    style O fill:#1a1a2e,stroke:#e94560,color:#fff
    style Q fill:#1a1a2e,stroke:#0f3460,color:#fff
    style K fill:#1a1a2e,stroke:#0f3460,color:#fff
    style V fill:#1a1a2e,stroke:#0f3460,color:#fff
```

A divisão por $\sqrt{d_k}$ -- $\sqrt{64} = 8$ -- é o escalonamento. Sem ela, os produtos escalares ficam grandes para vetores de alta dimensão, empurrando o softmax para regiões onde os gradientes são quase zero. Esse foi um dos insights-chave do artigo original "Attention Is All You Need".

### KV Cache: por que a inferência é rápida

Durante o treinamento, você processa a sequência inteira de uma vez. Durante a inferência, você gera um token por vez. Sem otimização, gerar o token $N$ exige recalcular a atenção para todos os $N-1$ tokens anteriores. Isso é $O(N^2)$ por token gerado, ou $O(N^3)$ no total para uma sequência de comprimento $N$.

O KV Cache resolve isso. Após calcular K e V para cada token, armazene-os. Ao gerar o token $N+1$, você só precisa calcular Q para o novo token e consultar o K e o V em cache de todos os tokens anteriores. Isso reduz o custo por token de $O(N)$ para $O(1)$ na computação de K e V. O cálculo da pontuação de atenção ainda é $O(N)$ porque você presta atenção a todas as posições anteriores, mas você evita multiplicações de matriz redundantes na entrada.

Para o GPT-2 com 12 camadas e 12 cabeças, o KV cache armazena 2 (K + V) x 12 camadas x 12 cabeças x 64 dims = 18.432 valores por token. Para uma sequência de 1024 tokens, isso dá cerca de 75MB em FP32. Para o Llama 3 405B com 128 camadas, o KV cache para uma única sequência pode exceder 10GB. É por isso que a inferência de contexto longo é limitada por memória (memory-bound).

### Prefill vs Decode: duas fases da inferência

Quando você envia um prompt para um LLM, a inferência acontece em duas fases distintas.

O **Prefill** processa todo o seu prompt em paralelo. Todos os tokens são conhecidos, então o modelo pode calcular a atenção para todas as posições simultaneamente. Essa fase é limitada por computação (compute-bound) -- a GPU está fazendo multiplicações de matrizes em taxa de transferência máxima. Para um prompt de 1000 tokens em uma A100, o prefill leva aproximadamente 20-50ms.

O **Decode** gera tokens um por vez. Cada novo token depende de todos os tokens anteriores. Essa fase é limitada por memória (memory-bound) -- o gargalo é ler os pesos do modelo e o KV cache da memória da GPU, não a matemática das matrizes em si. Os núcleos de computação da GPU ficam em grande parte ociosos esperando leituras de memória. Para o GPT-2, cada passo de decode leva aproximadamente o mesmo tempo independentemente de quantos FLOPs as multiplicações de matrizes exigem, porque a largura de banda de memória é a restrição.

Essa distinção importa para sistemas de produção. A taxa de transferência do prefill escala com a computação da GPU (mais FLOPS = prefill mais rápido). A taxa de transferência do decode escala com a largura de banda de memória (memória mais rápida = decode mais rápido). É por isso que a H100 da NVIDIA focou em melhorias de largura de banda de memória em relação à A100 -- isso acelera diretamente a geração de tokens.

```mermaid
graph LR
    subgraph Prefill["Phase 1: Prefill"]
        direction TB
        P1["Full prompt\n(all tokens known)"]
        P2["Parallel computation\n(compute-bound)"]
        P3["Builds KV Cache"]
        P1 --> P2 --> P3
    end

    subgraph Decode["Phase 2: Decode"]
        direction TB
        D1["Generate token N"]
        D2["Read KV Cache\n(memory-bound)"]
        D3["Append to KV Cache"]
        D4["Generate token N+1"]
        D1 --> D2 --> D3 --> D4
        D4 -.->|repeat| D1
    end

    Prefill --> Decode

    style P1 fill:#1a1a2e,stroke:#51cf66,color:#fff
    style P2 fill:#1a1a2e,stroke:#51cf66,color:#fff
    style P3 fill:#1a1a2e,stroke:#51cf66,color:#fff
    style D1 fill:#1a1a2e,stroke:#e94560,color:#fff
    style D2 fill:#1a1a2e,stroke:#e94560,color:#fff
    style D3 fill:#1a1a2e,stroke:#e94560,color:#fff
    style D4 fill:#1a1a2e,stroke:#e94560,color:#fff
```

### O loop de treinamento

Treinar um LLM é predição do próximo token. Dados os tokens [0, 1, 2, ..., N-1], prever os tokens [1, 2, 3, ..., N]. A função de perda é a entropia cruzada entre a distribuição de probabilidade prevista pelo modelo e o próximo token real.

Um passo de treinamento:

1. **Forward pass**: Passar o lote por todos os 12 blocos. Obter logits (pontuações pré-softmax) para cada posição.
2. **Calcular perda**: Entropia cruzada entre logits e tokens-alvo (a entrada deslocada por uma posição).
3. **Backward pass**: Calcular gradientes para todos os 124M de parâmetros usando backpropagation.
4. **Passo do otimizador**: Atualizar pesos. O GPT-2 usa Adam com aquecimento (warmup) da taxa de aprendizado e decaimento por cosseno.

O cronograma da taxa de aprendizado importa mais do que você imagina. O GPT-2 aquece de 0 até a taxa de aprendizado de pico nos primeiros 2.000 passos, depois decai seguindo uma curva de cosseno. Começar com uma taxa de aprendizado alta faz o modelo divergir. Manter uma taxa alta constante causa oscilação no treinamento tardio. O padrão de aquecimento seguido de decaimento é usado por todo grande LLM.

### GPT-2 Small: os números

| Componente | Formato | Parâmetros |
|-----------|-------|------------|
| Embeddings de token | (50257, 768) | 38.597.376 |
| Embeddings de posição | (1024, 768) | 786.432 |
| Atenção por bloco ($W_q, W_k, W_v, W_{\text{out}}$) | 4 x (768, 768) | 2.359.296 |
| FFN por bloco (up + down) | (768, 3072) + (3072, 768) | 4.718.592 |
| LayerNorms por bloco (2x) | 2 x 768 x 2 | 3.072 |
| LayerNorm final | 768 x 2 | 1.536 |
| **Total por bloco** | | **7.080.960** |
| **Total (12 blocos)** | | **85.054.464 + 39.383.808 = 124.438.272** |

A projeção de saída (cabeça de logits) compartilha pesos com a matriz de embedding de token. Isso é chamado de weight tying -- reduz a contagem de parâmetros em 38M e melhora o desempenho porque força o modelo a usar o mesmo espaço de representação para entrada e saída.

## Construa na prática

```figure
iso-machine {"machine":"mini-gpt"}
```

### Passo 1: Camada de Embedding

Embeddings de token mapeiam cada um dos 50.257 tokens possíveis para um vetor de 768 dimensões. Embeddings de posição adicionam informação sobre onde cada token se encontra na sequência. Os dois são somados.

```python
import numpy as np

class Embedding:
    def __init__(self, vocab_size, embed_dim, max_seq_len):
        self.token_embed = np.random.randn(vocab_size, embed_dim) * 0.02
        self.pos_embed = np.random.randn(max_seq_len, embed_dim) * 0.02

    def forward(self, token_ids):
        seq_len = token_ids.shape[-1]
        tok_emb = self.token_embed[token_ids]
        pos_emb = self.pos_embed[:seq_len]
        return tok_emb + pos_emb
```

O desvio padrão de 0,02 para inicialização vem do artigo do GPT-2. Grande demais e as passagens diretas iniciais produzem valores extremos que desestabilizam o treinamento. Pequeno demais e as saídas iniciais são quase idênticas para todas as entradas, tornando os sinais iniciais de gradiente inúteis.

### Passo 2: Auto-atenção com máscara causal

Atenção de cabeça única primeiro. A máscara causal define posições futuras como infinito negativo antes do softmax, garantindo que cada posição só possa prestar atenção a si mesma e a posições anteriores.

```python
def attention(Q, K, V, mask=None):
    d_k = Q.shape[-1]
    scores = Q @ K.transpose(0, -1, -2 if Q.ndim == 4 else 1) / np.sqrt(d_k)
    if mask is not None:
        scores = scores + mask
    weights = np.exp(scores - scores.max(axis=-1, keepdims=True))
    weights = weights / weights.sum(axis=-1, keepdims=True)
    return weights @ V
```

A implementação do softmax subtrai o máximo antes de exponenciar. Sem isso, exp(número_grande) transborda para infinito. Esse é um truque de estabilidade numérica que não altera a saída porque $\mathop{\mathrm{softmax}}(x - c) = \mathop{\mathrm{softmax}}(x)$ para qualquer constante $c$.

### Passo 3: Atenção multi-cabeça

Divida a entrada de 768 dimensões em 12 cabeças de 64 dimensões cada. Cada cabeça calcula a atenção de forma independente. Concatene os resultados e projete de volta para 768 dimensões.

```python
class MultiHeadAttention:
    def __init__(self, embed_dim, num_heads):
        self.num_heads = num_heads
        self.head_dim = embed_dim // num_heads
        self.W_q = np.random.randn(embed_dim, embed_dim) * 0.02
        self.W_k = np.random.randn(embed_dim, embed_dim) * 0.02
        self.W_v = np.random.randn(embed_dim, embed_dim) * 0.02
        self.W_out = np.random.randn(embed_dim, embed_dim) * 0.02

    def forward(self, x, mask=None):
        batch, seq_len, d = x.shape
        Q = (x @ self.W_q).reshape(batch, seq_len, self.num_heads, self.head_dim).transpose(0, 2, 1, 3)
        K = (x @ self.W_k).reshape(batch, seq_len, self.num_heads, self.head_dim).transpose(0, 2, 1, 3)
        V = (x @ self.W_v).reshape(batch, seq_len, self.num_heads, self.head_dim).transpose(0, 2, 1, 3)

        scores = Q @ K.transpose(0, 1, 3, 2) / np.sqrt(self.head_dim)
        if mask is not None:
            scores = scores + mask
        weights = np.exp(scores - scores.max(axis=-1, keepdims=True))
        weights = weights / weights.sum(axis=-1, keepdims=True)
        attn_out = weights @ V

        attn_out = attn_out.transpose(0, 2, 1, 3).reshape(batch, seq_len, d)
        return attn_out @ self.W_out
```

A dança de reshape-transpose-reshape é a parte mais confusa da atenção multi-cabeça. Eis o que acontece: o tensor (batch, seq_len, 768) vira (batch, seq_len, 12, 64), depois (batch, 12, seq_len, 64). Agora cada uma das 12 cabeças tem sua própria matriz (seq_len, 64) para rodar a atenção. Após a atenção, revertemos o processo: (batch, 12, seq_len, 64) vira (batch, seq_len, 12, 64) e vira (batch, seq_len, 768).

### Passo 4: Bloco Transformer

Um bloco transformer completo: LayerNorm, atenção multi-cabeça com residual, LayerNorm, feedforward com residual.

```python
class LayerNorm:
    def __init__(self, dim, eps=1e-5):
        self.gamma = np.ones(dim)
        self.beta = np.zeros(dim)
        self.eps = eps

    def forward(self, x):
        mean = x.mean(axis=-1, keepdims=True)
        var = x.var(axis=-1, keepdims=True)
        return self.gamma * (x - mean) / np.sqrt(var + self.eps) + self.beta


class FeedForward:
    def __init__(self, embed_dim, ff_dim):
        self.W1 = np.random.randn(embed_dim, ff_dim) * 0.02
        self.b1 = np.zeros(ff_dim)
        self.W2 = np.random.randn(ff_dim, embed_dim) * 0.02
        self.b2 = np.zeros(embed_dim)

    def forward(self, x):
        h = x @ self.W1 + self.b1
        h = np.maximum(0, h)  # Aproximação de GELU: ReLU por simplicidade
        return h @ self.W2 + self.b2


class TransformerBlock:
    def __init__(self, embed_dim, num_heads, ff_dim):
        self.ln1 = LayerNorm(embed_dim)
        self.attn = MultiHeadAttention(embed_dim, num_heads)
        self.ln2 = LayerNorm(embed_dim)
        self.ffn = FeedForward(embed_dim, ff_dim)

    def forward(self, x, mask=None):
        x = x + self.attn.forward(self.ln1.forward(x), mask)
        x = x + self.ffn.forward(self.ln2.forward(x))
        return x
```

A rede feedforward expande a entrada de 768 dimensões para 3.072 dimensões (4x), aplica uma não linearidade e então projeta de volta para 768. Esse padrão de expansão-contração dá ao modelo uma representação interna "mais larga" para trabalhar em cada posição. O GPT-2 usa ativação GELU, mas usamos ReLU aqui por simplicidade -- a diferença é pequena para entender a arquitetura.

### Passo 5: Modelo GPT completo

Empilhe 12 blocos transformer. Adicione a camada de embedding na frente e a projeção de saída atrás.

```python
class MiniGPT:
    def __init__(self, vocab_size=50257, embed_dim=768, num_heads=12,
                 num_layers=12, max_seq_len=1024, ff_dim=3072):
        self.embedding = Embedding(vocab_size, embed_dim, max_seq_len)
        self.blocks = [
            TransformerBlock(embed_dim, num_heads, ff_dim)
            for _ in range(num_layers)
        ]
        self.ln_f = LayerNorm(embed_dim)
        self.vocab_size = vocab_size
        self.embed_dim = embed_dim

    def forward(self, token_ids):
        seq_len = token_ids.shape[-1]
        mask = np.triu(np.full((seq_len, seq_len), -1e9), k=1)

        x = self.embedding.forward(token_ids)
        for block in self.blocks:
            x = block.forward(x, mask)
        x = self.ln_f.forward(x)

        logits = x @ self.embedding.token_embed.T
        return logits

    def count_parameters(self):
        total = 0
        total += self.embedding.token_embed.size
        total += self.embedding.pos_embed.size
        for block in self.blocks:
            total += block.attn.W_q.size + block.attn.W_k.size
            total += block.attn.W_v.size + block.attn.W_out.size
            total += block.ffn.W1.size + block.ffn.b1.size
            total += block.ffn.W2.size + block.ffn.b2.size
            total += block.ln1.gamma.size + block.ln1.beta.size
            total += block.ln2.gamma.size + block.ln2.beta.size
        total += self.ln_f.gamma.size + self.ln_f.beta.size
        return total
```

Observe o weight tying: `logits = x @ self.embedding.token_embed.T`. A projeção de saída reutiliza a matriz de embedding de token (transposta). Isso não é apenas um truque de economia de parâmetros. Significa que o modelo usa o mesmo espaço vetorial para entender tokens (embeddings) e prevê-los (saída).

### Passo 6: Loop de treinamento

Para uma execução real de treinamento em 124M de parâmetros, você precisaria de uma GPU e PyTorch. Este loop de treinamento demonstra a mecânica em um modelo pequeno que roda em numpy puro. Usamos um modelo minúsculo (4 camadas, 4 cabeças, 128 dims) para torná-lo tratável.

```python
def cross_entropy_loss(logits, targets):
    batch, seq_len, vocab_size = logits.shape
    logits_flat = logits.reshape(-1, vocab_size)
    targets_flat = targets.reshape(-1)

    max_logits = logits_flat.max(axis=-1, keepdims=True)
    log_softmax = logits_flat - max_logits - np.log(
        np.exp(logits_flat - max_logits).sum(axis=-1, keepdims=True)
    )

    loss = -log_softmax[np.arange(len(targets_flat)), targets_flat].mean()
    return loss


def train_mini_gpt(text, vocab_size=256, embed_dim=128, num_heads=4,
                   num_layers=4, seq_len=64, num_steps=200, lr=3e-4):
    tokens = np.array(list(text.encode("utf-8")[:2048]))
    model = MiniGPT(
        vocab_size=vocab_size, embed_dim=embed_dim, num_heads=num_heads,
        num_layers=num_layers, max_seq_len=seq_len, ff_dim=embed_dim * 4
    )

    print(f"Model parameters: {model.count_parameters():,}")
    print(f"Training tokens: {len(tokens):,}")
    print(f"Config: {num_layers} layers, {num_heads} heads, {embed_dim} dims")
    print()

    for step in range(num_steps):
        start_idx = np.random.randint(0, max(1, len(tokens) - seq_len - 1))
        batch_tokens = tokens[start_idx:start_idx + seq_len + 1]

        input_ids = batch_tokens[:-1].reshape(1, -1)
        target_ids = batch_tokens[1:].reshape(1, -1)

        logits = model.forward(input_ids)
        loss = cross_entropy_loss(logits, target_ids)

        if step % 20 == 0:
            print(f"Step {step:4d} | Loss: {loss:.4f}")

    return model
```

A perda começa perto de ln(vocab_size) -- para um vocabulário em nível de byte de 256 tokens, isso é ln(256) = 5,55. Um modelo aleatório atribui probabilidade igual a todo token. Conforme o treinamento progride, a perda cai porque o modelo aprende a prever padrões comuns: "th" depois de "t", espaço depois de um ponto e assim por diante.

Em produção, você usaria o otimizador Adam com acumulação de gradientes, aquecimento de taxa de aprendizado e recorte de gradientes (gradient clipping). O loop forward-pass-perda-backward-atualização é idêntico. O otimizador é mais sofisticado.

### Passo 7: Geração de texto

A geração usa o modelo treinado para prever um token por vez. Cada predição é amostrada da distribuição de saída (ou tomada de forma gulosa como o argmax).

```python
def generate(model, prompt_tokens, max_new_tokens=100, temperature=0.8):
    tokens = list(prompt_tokens)
    seq_len = model.embedding.pos_embed.shape[0]

    for _ in range(max_new_tokens):
        context = np.array(tokens[-seq_len:]).reshape(1, -1)
        logits = model.forward(context)
        next_logits = logits[0, -1, :]

        next_logits = next_logits / temperature
        probs = np.exp(next_logits - next_logits.max())
        probs = probs / probs.sum()

        next_token = np.random.choice(len(probs), p=probs)
        tokens.append(next_token)

    return tokens
```

A temperatura controla a aleatoriedade. Temperatura 1,0 usa a distribuição bruta. Temperatura 0,5 a aguça (mais determinístico -- o modelo escolhe suas principais opções com mais frequência). Temperatura 1,5 a achata (mais aleatório -- tokens de baixa probabilidade ganham uma chance maior). Temperatura 0,0 é decodificação gulosa (sempre escolher o token de maior probabilidade).

A janela `tokens[-seq_len:]` é necessária porque o modelo tem um comprimento máximo de contexto (1024 para o GPT-2). Assim que você o excede, precisa descartar os tokens mais antigos. Essa é a "janela de contexto" de que todo mundo fala.

```figure
sampling-decoder
```

## Use na prática

### Demonstração completa de treinamento e geração

```python
corpus = """The transformer architecture has revolutionized natural language processing.
Attention mechanisms allow the model to focus on relevant parts of the input.
Self-attention computes relationships between all pairs of positions in a sequence.
Multi-head attention splits the representation into multiple subspaces.
Each attention head can learn different types of relationships.
The feedforward network provides nonlinear transformations at each position.
Residual connections enable gradient flow through deep networks.
Layer normalization stabilizes training by normalizing activations.
Position embeddings give the model information about token ordering.
The causal mask ensures autoregressive generation during training.
Pre-training on large text corpora teaches the model general language understanding.
Fine-tuning adapts the pre-trained model to specific downstream tasks."""

model = train_mini_gpt(corpus, num_steps=200)

prompt = list("The transformer".encode("utf-8"))
output_tokens = generate(model, prompt, max_new_tokens=100, temperature=0.8)
generated_text = bytes(output_tokens).decode("utf-8", errors="replace")
print(f"\nGenerated: {generated_text}")
```

Em um corpus pequeno com um modelo pequeno, o texto gerado será semicoerente na melhor das hipóteses. Ele aprenderá alguns padrões em nível de byte do texto de treinamento, mas não conseguirá generalizar da forma como o GPT-2 faz com 40GB de dados de treinamento e a arquitetura completa de 124M de parâmetros. O ponto não é a qualidade da saída. O ponto é que você consegue rastrear cada etapa: busca de embedding, computação de atenção, transformação feedforward, projeção de logits, softmax e amostragem. Cada operação está visível.

## Entregue

Esta lição produz `outputs/prompt-gpt-architecture-analyzer.md` -- um prompt que analisa as escolhas de arquitetura em qualquer modelo no estilo GPT. Forneça a ele um model card ou relatório técnico e ele detalha a alocação de parâmetros, o design da atenção e as decisões de escala.

## Exercícios

1. Modifique o modelo para usar 24 camadas e 16 cabeças em vez de 12/12. Conte os parâmetros. Como dobrar a profundidade se compara a dobrar a largura (dimensão de embedding)?

2. Implemente a função de ativação GELU $(\mathop{\mathrm{GELU}}(x) = x \cdot 0.5 \cdot (1 + \mathop{\mathrm{erf}}(x / \sqrt{2})))$ e substitua a ReLU na rede feedforward. Execute o treinamento por 500 passos com cada ativação e compare a perda final.

3. Adicione um KV cache à função de geração. Armazene os tensores K e V para cada camada após o primeiro forward pass e reutilize-os para os tokens subsequentes. Meça a aceleração: gere 200 tokens com e sem o cache e compare o tempo de relógio (wall-clock time).

4. Implemente amostragem top-k (considerar apenas os k tokens de maior probabilidade) e amostragem top-p (nucleus sampling: considerar o menor conjunto de tokens cuja probabilidade acumulada excede p). Compare a qualidade da saída na temperatura 0,8 com top-k=50 vs top-p=0,95.

5. Construa um plotador de curva de perda de treinamento. Treine o modelo por 1000 passos e plote perda vs passo. Identifique as três fases: descida inicial rápida (aprendendo bytes comuns), fase intermediária mais lenta (aprendendo padrões de bytes) e platô (overfitting no corpus pequeno). O formato dessa curva é o mesmo quer você esteja treinando um modelo de 128 dims ou o GPT-4.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|----------------------|
| Autorregressivo | "Ele gera uma palavra por vez" | Cada token de saída é condicionado a todos os tokens anteriores -- o modelo prevê P(token_n \| token_0, ..., token_{n-1}) |
| Máscara causal | "Ele não consegue ver o futuro" | Uma matriz triangular superior de valores -infinito que impede atenção a posições futuras durante o treinamento |
| Atenção multi-cabeça | "Múltiplos padrões de atenção" | Dividir Q, K, V em cabeças paralelas (ex.: 12 cabeças de 64 dims cada no GPT-2) para que cada cabeça aprenda diferentes tipos de relação |
| KV Cache | "Cache para velocidade" | Armazenar tensores Key e Value calculados de tokens anteriores para evitar computação redundante durante a geração autorregressiva |
| Prefill | "Processar o prompt" | A primeira fase de inferência onde todos os tokens do prompt são processados em paralelo -- limitada por FLOPS da GPU |
| Decode | "Gerar tokens" | A segunda fase de inferência onde tokens são gerados um por vez -- limitada por largura de banda de memória da GPU |
| Weight tying | "Compartilhar embeddings" | Usar a mesma matriz para embeddings de token de entrada e a cabeça de projeção de saída -- economiza 38M de parâmetros no GPT-2 |
| Conexão residual | "Conexão de atalho" | Somar a entrada diretamente à saída de uma subcamada (x + sublayer(x)) -- permite fluxo de gradiente em redes profundas |
| Normalização de camada | "Normalizar ativações" | Normalizar ao longo da dimensão de features para média 0 e variância 1, com parâmetros aprendíveis de escala e viés |
| Perda de entropia cruzada | "Quão erradas estão as predições" | $-\log(\text{probabilidade atribuída ao próximo token correto})$, em média sobre todas as posições -- o objetivo padrão de treinamento de LLM |

## Leitura adicional

- [Radford et al., 2019 -- "Language Models are Unsupervised Multitask Learners" (GPT-2)](https://cdn.openai.com/better-language-models/language_models_are_unsupervised_multitask_learners.pdf) -- o artigo do GPT-2 que introduziu a família de 124M a 1,5B de parâmetros
- [Vaswani et al., 2017 -- "Attention Is All You Need"](https://arxiv.org/abs/1706.03762) -- o artigo original do transformer com atenção por produto escalar escalonado e atenção multi-cabeça
- [Llama 3 Technical Report](https://arxiv.org/abs/2407.21783) -- como a Meta escalou a arquitetura GPT para 405B de parâmetros com 16K GPUs
- [Pope et al., 2022 -- "Efficiently Scaling Transformer Inference"](https://arxiv.org/abs/2211.05102) -- o artigo que formalizou prefill vs decode e análise de KV cache
