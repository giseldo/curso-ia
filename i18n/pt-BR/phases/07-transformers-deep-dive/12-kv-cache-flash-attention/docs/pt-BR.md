# KV Cache, Flash Attention e Otimização de Inferência

> O treinamento é paralelo e limitado por FLOPs. A inferência é serial e limitada por memória. Gargalo diferente, truques diferentes.

**Tipo:** Construir
**Linguagens:** Python, Rust
**Pré-requisitos:** Fase 7 · 02 (Autoatenção), Fase 7 · 05 (Transformer Completo), Fase 7 · 07 (GPT)
**Tempo:** ~75 minutos

## O problema

Um decoder autorregressivo ingênuo faz trabalho $O(N^2)$ para gerar $N$ tokens: a cada passo ele recalcula a atenção sobre o prefixo inteiro. Para uma resposta de 4K tokens, isso dá 16M de operações de atenção, a maioria redundante. Todo estado oculto de um token de prefixo é determinístico uma vez calculado — você só precisa executar a query do novo token contra as keys e values em cache de tudo o que veio antes.

Além disso, a atenção em si movimenta muitos dados. A atenção padrão materializa uma matriz de pontuações N×N, saída de softmax N×d, saída final N×d — leituras e escritas demais na HBM. Para N≥2K, a atenção fica limitada por memória antes de ficar limitada por FLOPs. Kernels clássicos de atenção subutilizam GPUs modernas em 4–10×.

Duas otimizações, ambas de Dao et al., levaram a inferência de fronteira de "lenta" para "rápida":

1. **KV cache.** Armazene os vetores K e V de cada token do prefixo. A atenção de cada novo token é uma query contra as keys em cache. A inferência cai de $O(N^2)$ para $O(N)$ por passo de geração.
2. **Flash Attention.** Fatie (tile) o cálculo da atenção para que a matriz N×N completa nunca chegue à HBM. Todo o softmax + matmul acontece na SRAM. Ganho de velocidade de 2–4× na A100; 5–10× na H100 com FP8.

Em 2026 ambas são universais. Todo stack de inferência em produção (vLLM, TensorRT-LLM, SGLang, llama.cpp) assume ambas. Todo modelo de fronteira sai com Flash Attention habilitado.

## O conceito

![Crescimento do KV cache e tiling do Flash Attention](../assets/kv-cache-flash-attn.svg)

### Matemática do KV cache

Por camada de decoder, por token, em todas as cabeças de KV:

```
bytes_per_token_per_layer = 2 * n_kv_heads * d_head * dtype_size
                          ^
                          K and V
```

Para um modelo de 7B com 32 camadas, 32 cabeças (todas usadas para K e V), d_head=128, fp16:

```
per token per layer = 2 * 32 * 128 * 2 = 16384 bytes (16 KiB)
per token (32 layers) = 512 KiB
per 32K context = 16 GiB
```

Para o Llama 3 70B (80 camadas, d_head=128, GQA com 8 cabeças de KV):

```
per token per layer = 2 * 8 * 128 * 2 = 4096 bytes (4 KiB)
per 32K context = 10 GiB
```

Esses 10 GiB em 32K crescem para 40 GiB em 128K, o que é uma A100 inteira de 40 GB apenas para o KV cache com batch size 1.

**GQA é a vitória do KV-cache.** MHA com 64 cabeças de KV seria 8x maior, cerca de 80 GiB em 32K. MLA comprime ainda mais.

Arraste as dimensões e observe o tamanho do cache mudar. Aumente o comprimento da sequência ou o batch e veja quão rápido ele estoura uma única GPU:

```figure
kv-cache-sizer
```

### Flash Attention — o truque do tiling

Atenção padrão:

```
S = Q @ K^T          (HBM read, N×N, HBM write)
P = softmax(S)       (HBM read, HBM write)
O = P @ V            (HBM read, HBM write)
```

Três viagens de ida e volta à HBM. Na H100, a largura de banda da HBM é 3 TB/s; a da SRAM é 30 TB/s. Cada ida à HBM é uma desaceleração de um fator de 10 em comparação a manter tudo no chip.

Flash Attention:

```
for each block of Q (tile size ~128 × 128):
    load Q_tile into SRAM
    for each block of K, V:
        load K_tile, V_tile into SRAM
        compute S_tile = Q_tile @ K_tile^T     (SRAM)
        running softmax aggregation             (SRAM)
        accumulate into O_tile                  (SRAM)
    write O_tile to HBM
```

Uma ida à HBM por bloco (tile). A pegada total de memória cai de $O(N^2)$ para $O(N)$. O backward pass recalcula alguns valores do forward pass em vez de armazená-los — outra vitória de memória.

**Truque numérico.** O softmax contínuo (running softmax) mantém `(max, sum)` entre blocos para que a normalização final seja exata. Não é uma aproximação — o Flash Attention calcula saída idêntica bit a bit à atenção padrão (a menos da não associatividade em fp16).

**Evolução das versões:**

| Versão | Ano | Mudança principal | Ganho no hardware de referência |
|--------|-----|-------------------|---------------------------------|
| Flash 1 | 2022 | Kernel fatiado em SRAM | 2× na A100 |
| Flash 2 | 2023 | Melhor paralelismo, ordenação causal-first | 3× na A100 |
| Flash 3 | 2024 | Assincronia Hopper, FP8 | 1,5–2× na H100 (~740 TFLOPs FP16) |
| Flash 4 | 2026 | Pipeline de 5 estágios Blackwell, exp2 em software | Foco em inferência (apenas forward inicialmente) |

O Flash 4 é apenas forward pass no lançamento. O treinamento ainda usa Flash 3. O suporte a GQA e varlen para o Flash 4 está pendente (meados de 2026).

### Speculative decoding — a outra vitória de latência

Modelo barato propõe N tokens. Modelo grande verifica todos os N em paralelo. Se a verificação aceita k tokens, você pagou 1 forward pass do modelo grande para k gerações. Tipicamente k=3–5 em código e prosa.

Padrões de 2026:
- **EAGLE 2 / Medusa.** Cabeças de rascunho integradas que compartilham os estados ocultos do verificador. Ganho de velocidade de 2–3× sem perda de qualidade.
- **Speculative decoding com modelo rascunho.** Ganho de 2–4× em hardware de consumo.
- **Lookahead decoding.** Iteração de Jacobi; nenhum modelo rascunho necessário. Nicho, mas gratuito.

### Continuous batching

Inferência em lote clássica: esperar a sequência mais lenta terminar e só então iniciar um novo lote. Desperdiça GPU quando respostas curtas terminam cedo.

Continuous batching (lançado primeiro no Orca, agora no vLLM, TensorRT-LLM, SGLang): coloca novas requisições no lote assim que as antigas terminam. Ganho de throughput de 5–10× para cargas típicas de chat.

### PagedAttention — KV cache como memória virtual

O recurso principal do vLLM. O KV cache é alocado em blocos de 16 tokens; uma tabela de páginas mapeia posições lógicas para blocos físicos. Permite compartilhar KV entre amostras paralelas (beam search, amostragem paralela), trocar prefixos a quente para prompt caching e desfragmentar memória. Melhoria de 4× no throughput sobre alocação contígua ingênua.

```figure
flash-attention-memory
```

## Construa na prática

```figure
iso-machine {"machine":"kv-cache"}
```

Veja `code/main.py`, ou seu porte em Rust `code/main.rs`. Para rodar a versão em Rust: `rustc --edition 2021 -O code/main.rs -o /tmp/lesson && /tmp/lesson`. Implementamos:

1. Um decoder incremental ingênuo $O(N^2)$.
2. Um decoder com KV cache $O(N)$.
3. Um softmax fatiado (tiled) que simula o algoritmo de máximo contínuo do Flash Attention.

### Passo 1: KV cache

```python
class KVCache:
    def __init__(self, n_layers, n_heads, d_head):
        self.K = [[[] for _ in range(n_heads)] for _ in range(n_layers)]
        self.V = [[[] for _ in range(n_heads)] for _ in range(n_layers)]

    def append(self, layer, head, k, v):
        self.K[layer][head].append(k)
        self.V[layer][head].append(v)

    def read(self, layer, head):
        return self.K[layer][head], self.V[layer][head]
```

Simples: mantenha listas crescentes de vetores K e V por token, por camada e por cabeça.

### Passo 2: softmax fatiado (tiled)

```python
def tiled_softmax_dot(q, K, V, tile=4):
    """softmax(qK^T)V estilo Flash-attention com max/soma contínuos."""
    m = float("-inf")
    s = 0.0
    out = [0.0] * len(V[0])
    for start in range(0, len(K), tile):
        k_block = K[start:start + tile]
        v_block = V[start:start + tile]
        scores = [sum(qi * ki for qi, ki in zip(q, k)) for k in k_block]
        new_m = max(m, *scores)
        exp_old = math.exp(m - new_m) if m != float("-inf") else 0.0
        exp_new = [math.exp(sc - new_m) for sc in scores]
        s = s * exp_old + sum(exp_new)
        for j in range(len(out)):
            out[j] = out[j] * exp_old + sum(e * v[j] for e, v in zip(exp_new, v_block))
        m = new_m
    return [o / s for o in out]
```

Saída idêntica bit a bit a `softmax(qK) V` de uma só vez, mas a qualquer momento o conjunto de trabalho é um bloco `tile × d_head`, não o `N × d_head` completo.

### Passo 3: comparar decodificação ingênua vs com cache

Conte as operações de atenção. Ambos os decoders fazem as mesmas comparações query-key: o passo `t` atende a `t` tokens, então o total é 1 + 2 + ... + N = N(N+1)/2. O código usa N = 10 e imprime 55 para cada decoder. Para uma geração de 100 tokens, ambos fazem 5050 comparações. O cache economiza as projeções de K e V. Sem cache, cada passo calcula K e V novamente para o prefixo completo, então uma geração de 100 tokens calcula 5050 estados de token. Com o cache, o K e o V de cada token são calculados uma única vez, então a mesma geração calcula 100 estados de token.

## Use na prática

```python
# HuggingFace transformers habilita KV cache automaticamente no generate() decoder-only.
from transformers import AutoModelForCausalLM
model = AutoModelForCausalLM.from_pretrained(
    "meta-llama/Llama-3.2-3B",
    attn_implementation="flash_attention_2",  # use FA3 se for Hopper
    torch_dtype="bfloat16",
)
# generate() usa KV cache automaticamente
```

Produção com vLLM:

```bash
pip install vllm
vllm serve meta-llama/Llama-3.1-70B-Instruct \
    --tensor-parallel-size 4 \
    --max-model-len 32768 \
    --enable-prefix-caching \
    --kv-cache-dtype fp8
```

Prefix caching entre requisições é uma grande vitória de 2026 — o mesmo prompt de sistema, exemplos few-shot ou documento de contexto longo reutiliza KV entre chamadas. Para cargas de trabalho de agentes com prompts de ferramentas repetidos, prefix caching dá rotineiramente um ganho de 5× no throughput.

## Entregue

Veja `outputs/skill-inference-optimizer.md`. A skill escolhe implementação de atenção, estratégia de KV cache, quantização e speculative decoding para uma nova implantação de inferência.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Confirme que os decoders ingênuo e com cache produzem a mesma saída; observe a diferença na contagem de operações.
2. **Médio.** Implemente prefix caching: dado um prompt P e vários completamentos, execute um forward pass sobre P para preencher o KV cache e depois ramifique por completamento. Meça o ganho de velocidade contra recodificar P para cada um.
3. **Difícil.** Implemente um PagedAttention simplificado: KV cache em blocos fixos de 16 tokens com uma free-list. Quando uma sequência terminar, devolva seus blocos ao pool. Simule 1.000 completamentos de chat com comprimentos variados. Compare a fragmentação de memória contra alocação contígua.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| KV cache | "O truque que deixa a decodificação rápida" | K e V armazenados de cada token de prefixo; novas queries atendem a eles em vez de recalcular. |
| HBM | "Memória principal da GPU" | High Bandwidth Memory; 80 GB na H100, 192 GB na B200. Largura de banda de ~3 TB/s. |
| SRAM | "Memória no chip" | Memória rápida por SM, ~256 KB por SM na H100. Largura de banda de ~30 TB/s. |
| Flash Attention | "Kernel de atenção fatiado" | Calcula atenção sem materializar N×N na HBM. |
| Continuous batching | "Batching sem espera" | Tira sequências finalizadas e coloca novas sem esvaziar o lote. |
| PagedAttention | "A manchete do vLLM" | KV cache alocado em blocos fixos com uma tabela de páginas; elimina fragmentação. |
| Prefix caching | "Reutilizar prompts longos" | Faz cache do KV para um prefixo compartilhado entre requisições; grande corte de custo para agentes. |
| Speculative decoding | "Rascunho + verificação" | Modelo rascunho barato propõe tokens; modelo grande verifica k em uma passada. |

## Leitura complementar

- [Dao et al. (2022). FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness](https://arxiv.org/abs/2205.14135) — Flash 1.
- [Dao (2023). FlashAttention-2: Faster Attention with Better Parallelism and Work Partitioning](https://arxiv.org/abs/2307.08691) — Flash 2.
- [Shah et al. (2024). FlashAttention-3: Fast and Accurate Attention with Asynchrony and Low-precision](https://arxiv.org/abs/2407.08608) — Flash 3.
- [Notas de lançamento do FlashAttention-4 (Dao-AILab, 2026)](https://github.com/Dao-AILab/flash-attention) — pipeline de 5 estágios Blackwell e o truque de exp2 em software; leia o README do repositório para as ressalvas do lançamento apenas forward que esta lição menciona.
- [Kwon et al. (2023). Efficient Memory Management for Large Language Model Serving with PagedAttention](https://arxiv.org/abs/2309.06180) — artigo do vLLM.
- [Leviathan et al. (2023). Fast Inference from Transformers via Speculative Decoding](https://arxiv.org/abs/2211.17192) — spec decoding.
- [Li et al. (2024). EAGLE: Speculative Sampling Requires Rethinking Feature Uncertainty](https://arxiv.org/abs/2401.15077) — artigo do EAGLE-1/2 para a abordagem de rascunho integrado que a lição cita.
- [Cai et al. (2024). Medusa: Simple LLM Inference Acceleration Framework with Multiple Decoding Heads](https://arxiv.org/abs/2401.10774) — a abordagem Medusa referenciada junto com EAGLE.
- [Documentação do vLLM — PagedAttention](https://docs.vllm.ai/en/latest/design/kernel/paged_attention.html) — o mergulho profundo canônico no design de blocos de 16 tokens e tabela de páginas.
