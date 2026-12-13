# O Transformer Completo — Encoder + Decoder

> A atenção é a estrela. Todo o resto — residuais, normalização, feed-forward, atenção cruzada — é o andaime que permite empilhar camadas em profundidade.

**Tipo:** Construir
**Linguagens:** Python
**Pré-requisitos:** Fase 7 · 02 (Autoatenção), Fase 7 · 03 (Atenção Multi-Head), Fase 7 · 04 (Codificação Posicional)
**Tempo:** ~75 minutos

## O problema

Uma única camada de atenção é um extrator de características, não um modelo. Uma multiplicação de matrizes por camada não tem capacidade suficiente para linguagem. Você precisa de profundidade — e a profundidade quebra sem a tubulação certa.

O artigo de Vaswani de 2017 empacotou seis decisões de design que transformaram uma camada de atenção em um bloco empilhável. Todo transformer desde então — apenas encoder (BERT), apenas decoder (GPT), encoder-decoder (T5) — herda o mesmo esqueleto. Em 2026 os blocos foram refinados (RMSNorm, SwiGLU, pre-norm, RoPE), mas o esqueleto é idêntico.

Esta lição é o esqueleto. As próximas lições o especializam — 06 para encoders, 07 para decoders, 08 para encoder-decoder.

## O conceito

![Internos dos blocos de encoder e decoder, conectados](../assets/full-transformer.svg)

### As seis peças

1. **Embedding + sinal posicional.** Tokens → vetores. Posição injetada via RoPE (moderno) ou senoidal (clássico).
2. **Autoatenção.** Cada posição atende a todas as outras. Mascarada nos decoders.
3. **Rede feed-forward (FFN).** MLP de duas camadas aplicada por posição: `W_2 · activation(W_1 · x)`. Razão de expansão 4× por padrão.
4. **Conexão residual.** `x + sublayer(x)`. Sem isso, os gradientes desaparecem depois de ~6 camadas.
5. **Normalização de camada.** `LayerNorm` ou `RMSNorm` (moderno). Estabiliza o fluxo residual.
6. **Atenção cruzada (apenas decoder).** Queries vêm do decoder; keys e values vêm da saída do encoder.

Observe um vetor fluir por um bloco: a atenção mistura informações entre posições, a conexão residual o carrega adiante, a FFN o transforma e a normalização mantém o fluxo estável.

```figure
transformer-block
```

### Bloco de encoder (usado por BERT, encoder do T5)

```
x → LN → MHA(self) → + → LN → FFN → + → out
                     ^              ^
                     |              |
                     └── residual ──┘
```

O encoder é bidirecional. Sem mascaramento. Todas as posições enxergam todas as posições.

### Bloco de decoder (usado por GPT, decoder do T5)

```
x → LN → MHA(masked self) → + → LN → MHA(cross to encoder) → + → LN → FFN → + → out
```

O decoder tem três subcamadas por bloco. A do meio — atenção cruzada (cross-attention) — é o único lugar onde a informação flui do encoder para o decoder. Em uma arquitetura puramente decoder-only (GPT), a atenção cruzada é omitida e você fica apenas com autoatenção mascarada + FFN.

### Pre-norm vs post-norm

Artigo original: `x + sublayer(LN(x))` vs `LN(x + sublayer(x))`. Post-norm perdeu espaço por volta de 2019 — é mais difícil treinar em profundidade sem um warmup cuidadoso. Pre-norm (`LN` *antes* da subcamada) é o padrão em 2026: Llama, Qwen, GPT-3+, Mistral todos usam.

### O bloco modernizado de 2026

Vaswani 2017 veio com LayerNorm + ReLU. Stacks modernos substituíram ambos. Como os blocos de produção realmente se parecem:

| Componente | 2017 | 2026 |
|------------|------|------|
| Normalização | LayerNorm | RMSNorm |
| Ativação da FFN | ReLU | SwiGLU |
| Expansão da FFN | 4× | 2.6× (SwiGLU usa três matrizes, o total de parâmetros equivale) |
| Posição | Senoidal absoluta | RoPE |
| Atenção | MHA completo | GQA (ou MLA) |
| Termos de viés (bias) | Sim | Não |

RMSNorm remove a centralização pela média do LayerNorm (uma subtração a menos), o que economiza computação e é empiricamente pelo menos tão estável quanto. SwiGLU (`Swish(W1 x) ⊙ W3 x`) supera consistentemente FFNs com ReLU/GELU em ~0,5 ponto de perplexidade nos artigos do Llama, PaLM e Qwen.

### Contagem de parâmetros

Para um bloco com `d_model = d` e expansão da FFN `r`:

- MHA: `4 · d²` (projeções Q, K, V, O)
- FFN (SwiGLU): `3 · d · (r · d)` ≈ `3rd²`
- Normalizações: desprezível

Com `d = 4096, r = 2.6, layers = 32` (aproximadamente Llama 3 8B), total: `32 · (4·4096² + 3·2.6·4096²) ≈ 32 · (67M + 131M) ≈ 32 · 198M ≈ 6,3B` de parâmetros nos blocos, mais cerca de 1B para os embeddings e a cabeça de saída (vocabulário de 128K × 4096, sem compartilhamento de pesos). Isso chega perto dos 8B publicados. O modelo real usa GQA (projeções K e V menores) e uma FFN mais larga (`r = 3.5`), o que move parâmetros da atenção para a FFN, mas mantém o total próximo de 8B.

## Construa na prática

### Passo 1: os blocos de construção

Usando a pequena classe `Matrix` da Lição 03 (copiada para este arquivo por independência):

- `layer_norm(x, eps=1e-5)` — subtrai a média, divide pelo desvio padrão.
- `rms_norm(x, eps=1e-6)` — divide pelo RMS. Sem subtração da média.
- `gelu(x)` e `silu(x) * W3 x` (SwiGLU).
- `ffn_swiglu(x, W1, W2, W3)`.
- `encoder_block(x, params)` e `decoder_block(x, enc_out, params)`.

Veja `code/main.py` para a conexão completa.

### Passo 2: conectar um encoder de 2 camadas e um decoder de 2 camadas

Empilhe-os. Passe a saída do encoder para dentro de cada atenção cruzada do decoder. Adicione um LN final antes da projeção de saída.

```python
def encode(tokens, params):
    x = embed(tokens, params.emb) + sinusoidal(len(tokens), params.d)
    for block in params.encoder_blocks:
        x = encoder_block(x, block)
    return x

def decode(target_tokens, encoder_out, params):
    x = embed(target_tokens, params.emb) + sinusoidal(len(target_tokens), params.d)
    for block in params.decoder_blocks:
        x = decoder_block(x, encoder_out, block)
    return x
```

### Passo 3: executar o forward em um exemplo simples

Passe uma origem de 6 tokens e um alvo de 5 tokens. Verifique se o formato de saída é `(5, vocab)`. Sem treinamento — esta lição é sobre a arquitetura, não sobre a função de perda.

### Passo 4: trocar por RMSNorm + SwiGLU

Substitua LayerNorm e ReLU-FFN por RMSNorm e SwiGLU. Confirme que os formatos continuam compatíveis. Esta é a modernização de 2026 com uma substituição de função.

## Use na prática

As implementações de referência em PyTorch/TF: `nn.TransformerEncoderLayer`, `nn.TransformerDecoderLayer`. Mas a maioria do código de produção em 2026 implementa seu próprio bloco porque:

- O Flash Attention é chamado dentro da atenção, não via `nn.MultiheadAttention`.
- GQA / MLA não estão na referência da stdlib.
- RoPE, RMSNorm, SwiGLU não são os padrões do PyTorch.

O `transformers` da HF tem blocos de referência limpos que você deve ler: `modeling_llama.py` é o bloco decoder-only canônico de 2026. Tem ~500 linhas e vale a pena percorrer uma vez.

**Encoder vs decoder vs encoder-decoder — quando escolher:**

| Necessidade | Escolha | Exemplo |
|-------------|---------|---------|
| Classificação, embeddings, QA sobre texto | Apenas encoder (Encoder-only) | BERT, DeBERTa, ModernBERT |
| Geração de texto, chat, código, raciocínio | Apenas decoder (Decoder-only) | GPT, Llama, Claude, Qwen |
| Entrada estruturada → saída estruturada (tradução, sumarização) | Encoder-decoder | T5, BART, Whisper |

Decoder-only venceu na linguagem porque escala de forma mais limpa e lida tanto com compreensão quanto com geração. Encoder-decoder continua sendo melhor quando a entrada tem uma identidade clara de "sequência de origem" (tradução, reconhecimento de fala, tarefas estruturadas).

## Entregue

Veja `outputs/skill-transformer-block-reviewer.md`. A skill revisa uma nova implementação de bloco transformer em relação aos padrões de 2026 e sinaliza peças faltantes (pre-norm, RoPE, RMSNorm, GQA, razão de expansão da FFN).

## Exercícios

1. **Fácil.** Conte os parâmetros no seu `encoder_block` com `d_model=512, n_heads=8, ffn_expansion=4, swiglu=True`. Valide implementando o bloco e usando `sum(p.numel() for p in block.parameters())`.
2. **Médio.** Mude de post-norm para pre-norm. Inicialize ambos e meça a norma da ativação após 12 camadas empilhadas em entrada aleatória. As ativações do post-norm devem explodir; as do pre-norm devem permanecer limitadas.
3. **Difícil.** Implemente um encoder-decoder de 4 camadas em uma tarefa simples de cópia (copiar `x` invertido). Treine por 100 passos. Relate a perda. Troque para RMSNorm + SwiGLU + RoPE — a perda cai?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Bloco | "Uma camada de transformer" | Pilha de norm + atenção + norm + FFN, envolvida em conexões residuais. |
| Residual | "Conexão de atalho (skip)" | Saída `x + f(x)`; permite o fluxo de gradientes através de pilhas profundas. |
| Pre-norm | "Normaliza antes, não depois" | Moderno: `x + sublayer(LN(x))`. Treina mais fundo sem malabarismos de warmup. |
| RMSNorm | "LayerNorm sem a média" | Divide pelo RMS; uma operação a menos, mesma estabilidade empírica. |
| SwiGLU | "A FFN para a qual todos migraram" | `Swish(W1 x) ⊙ W3 x → W2`. Supera ReLU/GELU em perplexidade de LM. |
| Atenção cruzada (Cross-attention) | "Como o decoder vê o encoder" | MHA com Q do decoder e K/V das saídas do encoder. |
| Expansão da FFN | "Quão larga é a MLP do meio" | Razão entre o tamanho oculto e d_model, geralmente 4 (LayerNorm) ou 2.6 (SwiGLU). |
| Sem viés (Bias-free) | "Remova os termos +b" | Stacks modernos omitem termos de viés nas camadas lineares; leve melhora de perplexidade, modelo menor. |

## Leitura complementar

- [Vaswani et al. (2017). Attention Is All You Need](https://arxiv.org/abs/1706.03762) — especificação original do bloco.
- [Xiong et al. (2020). On Layer Normalization in the Transformer Architecture](https://arxiv.org/abs/2002.04745) — por que pre-norm supera post-norm em profundidade.
- [Zhang, Sennrich (2019). Root Mean Square Layer Normalization](https://arxiv.org/abs/1910.07467) — RMSNorm.
- [Shazeer (2020). GLU Variants Improve Transformer](https://arxiv.org/abs/2002.05202) — o artigo do SwiGLU.
- [HuggingFace `modeling_llama.py`](https://github.com/huggingface/transformers/blob/main/src/transformers/models/llama/modeling_llama.py) — bloco decoder-only canônico de 2026.
