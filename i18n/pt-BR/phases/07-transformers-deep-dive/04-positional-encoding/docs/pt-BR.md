# Codificação Posicional — Senoidal, RoPE, ALiBi

> A atenção é invariante à permutação. "The cat sat on the mat" e "mat the on sat cat the" produzem a mesma saída sem sinal posicional. Três algoritmos resolvem isso — cada um com uma aposta diferente sobre o que "posição" significa.

**Tipo:** Construir
**Linguagens:** Python
**Pré-requisitos:** Fase 7 · 02 (Autoatenção), Fase 7 · 03 (Atenção Multi-Head)
**Tempo:** ~45 minutos

## O problema

A atenção por produto escalar escalonado é cega à ordem. A matriz de atenção `softmax(Q K^T / √d) V` é calculada a partir de similaridades par a par. Embaralhe as linhas de `X`, obtenha as linhas da saída embaralhadas da mesma forma. Nada dentro da atenção se importa com posição.

Isso não é um bug em um modelo bag-of-words. Para linguagem, código, áudio, vídeo — qualquer coisa em que a ordem carrega significado — é fatal.

A solução é injetar posição nos embeddings de alguma forma. Três eras de respostas:

1. **Senoidal absoluta** (Vaswani 2017). Adicionar `sin/cos` da posição ao embedding. Simples, sem parâmetros aprendidos, extrapola mal além dos comprimentos treinados.
2. **RoPE — Rotary Position Embeddings** (Su 2021). Rotacionar os vetores Q e K por um ângulo proporcional à posição. Codifica a posição *relativa* diretamente no produto escalar. Dominante em 2026.
3. **ALiBi — Attention with Linear Biases** (Press 2022). Pular embeddings por completo; adicionar uma penalidade linear por cabeça às pontuações de atenção com base na distância. Excelente extrapolação de comprimento.

Em 2026, essencialmente todo modelo aberto de ponta usa RoPE: Llama 2/3/4, Qwen 2/3, Mistral, Mixtral, DeepSeek-V3, Kimi. Um punhado de modelos de contexto longo usa ALiBi ou suas variantes modernas. A senoidal absoluta é histórica.

## O conceito

![Senoidal absoluta vs rotações RoPE vs viés de distância ALiBi](../assets/positional-encoding.svg)

### Senoidal absoluta

Pré-calcule uma matriz fixa `PE` de formato `(max_len, d_model)`:

```math
\begin{aligned}
PE_{(pos, 2i)} &= \sin\left(pos / 10000^{2i / d_{\text{model}}}\right) \\
PE_{(pos, 2i+1)} &= \cos\left(pos / 10000^{2i / d_{\text{model}}}\right)
\end{aligned}
```

Depois faça `X' = X + PE[:N]` antes da atenção. Cada dimensão é uma senoide em uma frequência diferente. O modelo aprende a ler a posição a partir do padrão de fase. Falha além de `max_len`: nada disse ao modelo o que acontece na posição 2048 quando ele só viu posições de 0 a 2047.

### RoPE

Rotacione os vetores Q e K (não os embeddings). Para um par de dimensões $(2i, 2i+1)$:

```math
\begin{bmatrix} q'_{2i} \\ q'_{2i+1} \end{bmatrix} = \begin{bmatrix} \cos(pos \cdot \theta_i) & -\sin(pos \cdot \theta_i) \\ \sin(pos \cdot \theta_i) & \cos(pos \cdot \theta_i) \end{bmatrix} \begin{bmatrix} q_{2i} \\ q_{2i+1} \end{bmatrix}
\qquad \theta_i = \text{base}^{-2i / d_{\text{head}}}, \quad \text{base} = 10000 \text{ por padrão}
```

Aplique a mesma rotação às keys com posição `pos_k`. O produto escalar $q'_m \cdot k'_n$ se torna função apenas de $(m - n)$. Ou seja: **a pontuação de atenção depende apenas da distância relativa**, mesmo que a rotação tenha sido indexada por posições absolutas. Truque elegante.

Estendendo o RoPE: `base` pode ser escalonado (NTK-aware, YaRN, LongRoPE) para extrapolar para contextos mais longos sem retreinar. O Llama 3 estendeu de 8K para 128K de contexto dessa maneira.

### ALiBi

Pule o truque de embedding. Adicione um viés diretamente às pontuações de atenção:

```math
\text{attn\_score}[i, j] = \frac{q_i \cdot k_j}{\sqrt{d}} - m_h \cdot |i - j|
```

Onde $m_h$ é uma inclinação específica da cabeça (por exemplo, $1 / 2^{8h/H}$). Tokens mais próximos recebem impulso; tokens distantes são penalizados. Sem custo em tempo de treinamento. O artigo mostra que a extrapolação de comprimento supera a senoidal e iguala o RoPE no comprimento original treinado.

### O que escolher em 2026

| Variante | Extrapolação | Custo de treinamento | Usado por |
|----------|--------------|----------------------|-----------|
| Senoidal absoluta | ruim | grátis | transformer original, BERT inicial |
| Absoluta aprendida | nenhuma | mínimo | GPT-2, GPT-3 |
| RoPE | boa com escalonamento | grátis | Llama 2/3/4, Qwen 2/3, Mistral, DeepSeek-V3, Kimi |
| RoPE + YaRN | excelente | etapa de fine-tuning | Qwen2-1M, Llama 3.1 128K |
| ALiBi | excelente | grátis | BLOOM, MPT, Baichuan |

O RoPE venceu porque se encaixa na atenção sem mudar a arquitetura, codifica posição relativa e seu hiperparâmetro `base` oferece um ajuste limpo para fine-tuning de contexto longo.

```figure
rope-explorer
```

## Construa na prática

### Passo 1: codificação senoidal

Veja `code/main.py`. Um cálculo de 4 linhas:

```python
def sinusoidal(N, d):
    pe = [[0.0] * d for _ in range(N)]
    for pos in range(N):
        for i in range(d // 2):
            theta = pos / (10000 ** (2 * i / d))
            pe[pos][2 * i]     = math.sin(theta)
            pe[pos][2 * i + 1] = math.cos(theta)
    return pe
```

Some isso à matriz de embeddings antes da primeira camada de atenção.

### Passo 2: RoPE aplicado a Q, K

O RoPE opera in-place em Q e K. Para cada par de dimensões:

```python
def apply_rope(x, pos, base=10000):
    d = len(x)
    out = list(x)
    for i in range(d // 2):
        theta = pos / (base ** (2 * i / d))
        c, s = math.cos(theta), math.sin(theta)
        a, b = x[2 * i], x[2 * i + 1]
        out[2 * i]     = a * c - b * s
        out[2 * i + 1] = a * s + b * c
    return out
```

Crucial: aplique a mesma função a Q na posição $m$ e K na posição $n$. O produto escalar entre eles ganha um fator $\cos((m-n) \cdot \theta_i)$ em cada par de coordenadas. A atenção aprende posição relativa de graça.

### Passo 3: inclinações e viés do ALiBi

```python
def alibi_bias(n_heads, seq_len):
    # slope_h = 2 ** (-8 * h / n_heads) para h = 1..n_heads
    slopes = [2 ** (-8 * (h + 1) / n_heads) for h in range(n_heads)]
    bias = []
    for m in slopes:
        row = [[-m * abs(i - j) for j in range(seq_len)] for i in range(seq_len)]
        bias.append(row)
    return bias  # somar às pontuações de atenção antes do softmax
```

Some `bias[h]` à matriz de pontuações de atenção `(seq_len, seq_len)` da cabeça `h` e então aplique softmax.

### Passo 4: verificar a propriedade de distância relativa do RoPE

Escolha dois vetores aleatórios `a, b`. Rotacione por `(pos_a, pos_b)`. Depois por `(pos_a + k, pos_b + k)`. Ambos os produtos escalares devem coincidir dentro do erro de ponto flutuante. Essa propriedade é todo o propósito do RoPE — ele é invariante ao deslocamento absoluto, apenas a diferença relativa importa.

## Use na prática

O PyTorch 2.5+ traz utilitários de RoPE em `torch.nn.functional`. A maioria do código em produção usa `flash_attn` ou `xformers` onde o RoPE é aplicado dentro do kernel de atenção.

```python
from transformers import AutoModel
model = AutoModel.from_pretrained("meta-llama/Llama-3.2-3B")
# model.config.rope_scaling → {"type": "yarn", "factor": 32.0, "original_max_position_embeddings": 8192}
```

**Truques de contexto longo em 2026:**

- **Interpolação NTK-aware.** Reescala `base` para `base * (scale_factor)^(d/(d-2))` ao estender de 4K para 16K+.
- **YaRN.** Interpolação mais inteligente que preserva a entropia da atenção em contextos longos. O Llama 3.1 128K usa.
- **LongRoPE.** Método da Microsoft de 2024 que usa busca evolutiva para escolher fatores de escala por dimensão. O Phi-3-Long usa.
- **Interpolação de posição + fine-tuning.** Apenas encolha as posições pelo fator de extensão e faça fine-tuning por 1–5B de tokens. Surpreendentemente eficaz.

## Entregue

Veja `outputs/skill-positional-encoding-picker.md`. A skill escolhe uma estratégia de codificação para um novo modelo dado o comprimento de contexto alvo, necessidades de extrapolação e orçamento de treinamento.

## Exercícios

1. **Fácil.** Plote a matriz `PE` senoidal como um mapa de calor para `max_len=512, d=128`. Confirme o padrão de que "as faixas ficam mais largas conforme o índice da dimensão cresce".
2. **Médio.** Implemente escalonamento RoPE NTK-aware. Treine um pequeno LM em sequências de comprimento 256 e teste no comprimento 1024 com e sem escalonamento. Meça a perplexidade.
3. **Difícil.** Implemente ALiBi e RoPE no mesmo módulo de atenção. Treine um transformer de 4 camadas em uma tarefa de cópia com sequências de comprimento 512. Extrapole para 2048 no tempo de teste. Compare a degradação.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Codificação posicional | "Informa à atenção sobre a ordem" | Qualquer sinal adicionado aos embeddings ou à atenção que codifica posição. |
| Senoidal | "A original" | `sin/cos` em frequências geométricas adicionados aos embeddings; não extrapola. |
| RoPE | "Embeddings rotativos" | Rotaciona Q, K por ângulo dependente da posição; o produto escalar codifica distância relativa. |
| ALiBi | "Truque do viés linear" | Adiciona $-m \cdot \lvert i-j \rvert$ às pontuações de atenção; sem necessidade de embedding, ótima extrapolação. |
| base | "O botão do RoPE" | O escalonador de frequência no RoPE; aumente para estender o contexto na inferência. |
| NTK-aware | "Um truque de escalonamento de RoPE" | Reescala `base` para que dimensões de alta frequência não sejam esmagadas quando o contexto expande. |
| YaRN | "A versão sofisticada" | Interpolação+extrapolação por dimensão que preserva a entropia da atenção. |
| Extrapolação | "Funciona além do comprimento treinado" | Se o esquema de posição consegue gerar saída correta além de `max_len` visto no treinamento. |

## Leitura complementar

- [Vaswani et al. (2017). Attention Is All You Need §3.5](https://arxiv.org/abs/1706.03762) — senoidal original.
- [Su et al. (2021). RoFormer: Enhanced Transformer with Rotary Position Embedding](https://arxiv.org/abs/2104.09864) — artigo do RoPE.
- [Press, Smith, Lewis (2021). Train Short, Test Long: Attention with Linear Biases Enables Input Length Extrapolation](https://arxiv.org/abs/2108.12409) — ALiBi.
- [Peng et al. (2023). YaRN: Efficient Context Window Extension of Large Language Models](https://arxiv.org/abs/2309.00071) — estado da arte em escalonamento de RoPE.
- [Chen et al. (2023). Extending Context Window of Large Language Models via Positional Interpolation](https://arxiv.org/abs/2306.15595) — artigo de contexto longo do Llama 2 da Meta.
- [Ding et al. (2024). LongRoPE: Extending LLM Context Window Beyond 2 Million Tokens](https://arxiv.org/abs/2402.13753) — o método da Microsoft usado pelo Phi-3-Long e citado na seção Use na prática.
- [HuggingFace Transformers — `modeling_rope_utils.py`](https://github.com/huggingface/transformers/blob/main/src/transformers/modeling_rope_utils.py) — implementações em nível de produção de cada esquema de escalonamento de RoPE (default, linear, dynamic, YaRN, LongRoPE, Llama-3).
