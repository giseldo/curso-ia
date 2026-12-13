# Atenção Multi-Head

> Uma cabeça de atenção aprende uma relação por vez. Oito cabeças aprendem oito. Cabeças são baratas. Use mais delas.

**Tipo:** Construir
**Linguagens:** Python
**Pré-requisitos:** Fase 7 · 02 (Autoatenção do Zero)
**Tempo:** ~75 minutos

## O problema

Uma única cabeça de autoatenção calcula uma matriz de atenção. Essa matriz captura um tipo de relacionamento — geralmente aquele que minimiza a função de perda para o sinal de treinamento disponível. Se os seus dados têm concordância sujeito-verbo, correferência, discurso de longo alcance e agrupamento sintático todos misturados, uma única cabeça espalha tudo em uma única distribuição softmax e perde metade do sinal.

A solução do artigo de Vaswani de 2017: executar várias funções de atenção em paralelo, cada uma com suas próprias projeções Q, K, V, e concatenar as saídas. Cada cabeça opera em um subespaço menor de dimensão $d_{\text{model}} / n_{\text{heads}}$. O total de parâmetros permanece o mesmo. O poder expressivo aumenta.

A atenção multi-head é o padrão com o qual todo transformer em 2026 vem equipado. A única discussão é sobre *quantas* cabeças usar e se keys e values compartilham projeções (Grouped-Query Attention, Multi-Query Attention, Multi-head Latent Attention).

## O conceito

![Atenção multi-head divide, atende, concatena](../assets/multi-head-attention.svg)

**Dividir.** Pegue `X` de formato `(N, d_model)`. Projete para Q, K, V cada um com formato `(N, d_model)`. Redimensione para `(N, n_heads, d_head)` onde $d_{\text{head}} = d_{\text{model}} / n_{\text{heads}}$. Transponha para `(n_heads, N, d_head)`.

**Atender em paralelo.** Execute a autoatenção por produto escalar escalonado dentro de cada cabeça. Cada cabeça produz `(N, d_head)`. As cabeças operam em subespaços diferentes do embedding e nunca se comunicam durante o cálculo da atenção em si.

**Concatenar e projetar.** Empilhe as cabeças de volta para `(N, d_model)` e multiplique por uma matriz de saída aprendida `W_o` de formato `(d_model, d_model)`. `W_o` é onde as cabeças se misturam.

**Por que funciona.** Cada cabeça pode se especializar sem competir com as outras por orçamento representacional. Estudos de sondagem (probing) de 2019–2024 mostram papéis distintos para as cabeças: cabeças posicionais, cabeça que atende ao token anterior, cabeças de cópia, cabeças de entidades nomeadas, cabeças de indução (que fundamentam o in-context learning).

**A linhagem de variações em 2026:**

| Variante | Cabeças Q | Cabeças K/V | Usado por |
|----------|-----------|-------------|-----------|
| Multi-head (MHA) | N | N | GPT-2, BERT, T5 |
| Multi-query (MQA) | N | 1 | PaLM, Falcon |
| Grouped-query (GQA) | N | G (ex.: N/8) | Llama 2 70B, Llama 3+, Qwen 2+, Mistral |
| Multi-head latent (MLA) | N | comprimido para low-rank | DeepSeek-V2, V3 |

GQA é o padrão moderno porque reduz a memória do KV-cache por um fator de $N/G$ mantendo quase toda a qualidade. MLA vai além ao comprimir K/V em um espaço latente e projetar de volta no momento do cálculo — custa FLOPs, mas economiza muito mais memória.

```figure
multihead-split
```

## Construa na prática

### Passo 1: dividir cabeças a partir da atenção de cabeça única que já temos

Pegue o `SelfAttention` da Lição 02 e envolva-o com um par split/concat. Veja `code/main.py` para uma implementação em numpy; a lógica é:

```python
def split_heads(X, n_heads):
    n, d = X.shape
    d_head = d // n_heads
    return X.reshape(n, n_heads, d_head).transpose(1, 0, 2)  # (heads, n, d_head)

def combine_heads(H):
    h, n, d_head = H.shape
    return H.transpose(1, 0, 2).reshape(n, h * d_head)
```

Um reshape e uma transposição. Sem laço. É exatamente isso que o PyTorch faz sob `nn.MultiheadAttention`.

### Passo 2: executar atenção por produto escalar escalonado por cabeça

Cada cabeça recebe sua própria fatia de Q, K, V. A atenção se torna uma multiplicação de matrizes em lote:

```python
def mha_forward(X, W_q, W_k, W_v, W_o, n_heads):
    Q = X @ W_q
    K = X @ W_k
    V = X @ W_v
    Qh = split_heads(Q, n_heads)         # (heads, n, d_head)
    Kh = split_heads(K, n_heads)
    Vh = split_heads(V, n_heads)
    scores = Qh @ Kh.transpose(0, 2, 1) / np.sqrt(Qh.shape[-1])
    weights = softmax(scores, axis=-1)
    out = weights @ Vh                    # (heads, n, d_head)
    concat = combine_heads(out)
    return concat @ W_o, weights
```

Em hardware real, `Qh @ Kh.transpose(...)` é um único `bmm`. A GPU enxerga uma única multiplicação em lote de formato `(heads, N, d_head) × (heads, d_head, N) -> (heads, N, N)`. Adicionar cabeças sai de graça.

### Passo 3: Variante Grouped-Query Attention

Apenas as projeções de key e value mudam. Q recebe `n_heads` grupos; K e V recebem `n_kv_heads < n_heads` grupos e são repetidos para combinar:

```python
def gqa_project(X, W, n_kv_heads, n_heads):
    kv = split_heads(X @ W, n_kv_heads)       # (kv_heads, n, d_head)
    repeat = n_heads // n_kv_heads
    return np.repeat(kv, repeat, axis=0)      # (n_heads, n, d_head)
```

Na inferência isso economiza memória porque apenas `n_kv_heads` cópias ficam no KV cache, e não `n_heads`. O Llama 3 70B usa 64 cabeças de query com 8 cabeças de KV — uma redução de 8× no cache.

### Passo 4: investigar o que cada cabeça aprendeu

Execute MHA em uma frase curta com 4 cabeças. Para cada cabeça, imprima a matriz de atenção `(N, N)`. Você verá cabeças diferentes capturarem estruturas diferentes mesmo com inicialização aleatória — isso é em parte sinal, em parte simetria rotacional nos subespaços.

## Use na prática

Em PyTorch, a versão em uma linha:

```python
import torch.nn as nn

mha = nn.MultiheadAttention(embed_dim=512, num_heads=8, batch_first=True)
```

GQA a partir do PyTorch 2.5+:

```python
from torch.nn.functional import scaled_dot_product_attention

# scaled_dot_product_attention despacha Flash Attention automaticamente em CUDA.
# Para GQA, passe Q de formato (B, n_heads, N, d_head) e K,V de formato
# (B, n_kv_heads, N, d_head). O PyTorch cuida da repetição.
out = scaled_dot_product_attention(q, k, v, is_causal=True, enable_gqa=True)
```

**Quantas cabeças?** Regras práticas de modelos de produção em 2026:

| Tamanho do modelo | d_model | n_heads | d_head |
|-------------------|---------|---------|--------|
| Pequeno (~125M) | 768 | 12 | 64 |
| Base (~350M) | 1024 | 16 | 64 |
| Grande (~1B) | 2048 | 16 | 128 |
| Fronteira (~70B) | 8192 | 64 | 128 |

`d_head` quase sempre cai em 64 ou 128. É a unidade do quanto uma cabeça consegue "enxergar". Se cair abaixo de 32, as cabeças começam a brigar com o fator de escala $\sqrt{d_{\text{head}}}$; se passar de 256, você perde o benefício de "muitos pequenos especialistas".

## Entregue

Veja `outputs/skill-mha-configurator.md`. A skill recomenda contagem de cabeças, contagem de cabeças kv e estratégia de projeção para um novo transformer dado orçamento de parâmetros, comprimento de sequência e alvo de implantação.

## Exercícios

1. **Fácil.** Pegue o MHA de `code/main.py` e mude `n_heads` de 1 para 16 com `d_model=64` fixo. Plote a perda de um pequeno modelo de uma camada em uma tarefa sintética de cópia. Mais cabeças ajudam, estabilizam ou atrapalham?
2. **Médio.** Implemente MQA (uma cabeça de KV compartilhada entre todas as cabeças de query). Meça o quanto a contagem de parâmetros cai em relação ao MHA completo. Calcule quanto o tamanho do KV-cache encolhe na inferência para N=2048.
3. **Difícil.** Implemente uma versão minúscula de Multi-head Latent Attention: comprima K,V para um latente de posto `r`, armazene o latente no KV cache e descomprima no momento da atenção. Em qual `r` a memória de cache cai abaixo de 1/8 do MHA completo enquanto a qualidade se mantém dentro de 1 bit de perplexidade de validação?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Head (Cabeça) | "Um único circuito de atenção" | Uma projeção Q/K/V de dimensão $d_{\text{head}} = d_{\text{model}} / n_{\text{heads}}$ com sua própria matriz de atenção. |
| d_head | "Dimensão da cabeça" | Largura oculta por cabeça; quase sempre 64 ou 128 em produção. |
| Split / combine | "Truques de reshape" | Reshape+transposição `(N, d_model) ↔ (n_heads, N, d_head)` em torno da atenção. |
| W_o | "Projeção de saída" | Matriz `(d_model, d_model)` aplicada após concatenar as cabeças; onde as cabeças se misturam. |
| MQA | "Uma cabeça de KV" | Multi-Query Attention: projeção K/V única compartilhada. Menor KV cache, alguma perda de qualidade. |
| GQA | "O padrão desde o Llama 2" | Grouped-Query Attention com `n_kv_heads < n_heads`; repete para corresponder a Q. |
| MLA | "O truque do DeepSeek" | Multi-head Latent Attention: K,V comprimidos para latente de posto baixo, descomprimidos no momento da atenção. |
| Induction head | "O circuito por trás do in-context learning" | Um par de cabeças que detectam ocorrências anteriores e copiam o que veio depois delas. |

## Leitura complementar

- [Vaswani et al. (2017). Attention Is All You Need §3.2.2](https://arxiv.org/abs/1706.03762) — a especificação original de multi-head.
- [Shazeer (2019). Fast Transformer Decoding: One Write-Head is All You Need](https://arxiv.org/abs/1911.02150) — o artigo do MQA.
- [Ainslie et al. (2023). GQA: Training Generalized Multi-Query Transformer Models from Multi-Head Checkpoints](https://arxiv.org/abs/2305.13245) — como converter MHA em GQA após o treinamento.
- [DeepSeek-AI (2024). DeepSeek-V2 Technical Report](https://arxiv.org/abs/2405.04434) — MLA e por que ele vence MHA/GQA em memória de cache.
- [Olsson et al. (2022). In-context Learning and Induction Heads](https://transformer-circuits.pub/2022/in-context-learning-and-induction-heads/index.html) — visão mecanística do que as cabeças realmente fazem.
