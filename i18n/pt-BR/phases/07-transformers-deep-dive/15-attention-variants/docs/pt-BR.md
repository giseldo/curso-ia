# Variantes de Atenção — Janela Deslizante, Esparsa, Diferencial

> A atenção completa é um círculo. Todo token enxerga todo token, e a memória paga o preço. Três variantes dobram o formato do círculo e recuperam metade do custo.

**Tipo:** Construir
**Linguagens:** Python, Rust
**Pré-requisitos:** Fase 7 · 02 (Autoatenção), Fase 7 · 03 (Multi-Head), Fase 7 · 12 (KV Cache / Flash Attention)
**Tempo:** ~60 minutos

## O problema

A atenção completa custa $O(N^2)$ de memória e $O(N^2)$ de computação no comprimento da sequência. Para um Llama 3 70B com contexto de 128K, são 16 bilhões de entradas de atenção por camada, vezes 80 camadas. O Flash Attention (Lição 12) esconde a memória de ativação $O(N^2)$, mas não muda o custo aritmético — todo token ainda atende a todos os outros tokens.

Três classes de variantes mudam a topologia da própria matriz de atenção:

1. **Atenção por janela deslizante (SWA — Sliding Window Attention).** Cada token atende a uma janela fixa de vizinhos, não ao prefixo completo. Memória e computação caem para $O(N \cdot W)$ onde $W$ é a janela. Gemma 2/3, primeiras camadas do Mistral 7B, Phi-3-Long.
2. **Atenção esparsa / em blocos.** Apenas pares selecionados `(i, j)` são pontuados; o restante é forçado a peso zero. Longformer, BigBird, sparse transformer da OpenAI.
3. **Atenção diferencial.** Calcula dois mapas de atenção com projeções Q/K separadas e subtrai um do outro. Elimina o "sumidouro de atenção" (attention sink) que drena peso para os primeiros tokens. DIFF Transformer da Microsoft (2024).

Elas coexistem. Um modelo de fronteira em 2026 frequentemente as mistura: a maioria das camadas é SWA-1024, uma a cada cinco é atenção completa global, e um punhado são cabeças diferenciais que limpam a recuperação. A razão 5:1 de SWA para global do Gemma 3 é o padrão atual dos manuais.

## O conceito

### Sliding Window Attention (SWA)

Cada query na posição $i$ atende apenas às posições em $[i - W, i]$ (SWA causal) ou $[i - W/2, i + W/2]$ (bidirecional). Tokens fora da janela recebem $-\infty$ na matriz de pontuações.

```
full causal:           sliding window (W=4):
positions 0-7          positions 0-7, W=4
    0 1 2 3 4 5 6 7        0 1 2 3 4 5 6 7
0 | x                0 |  x
1 | x x              1 |  x x
2 | x x x            2 |  x x x
3 | x x x x          3 |  x x x x
4 | x x x x x        4 |    x x x x
5 | x x x x x x      5 |      x x x x
6 | x x x x x x x    6 |        x x x x
7 | x x x x x x x x  7 |          x x x x
```

Para $N = 8192$ e $W = 1024$, a matriz de pontuações tem 1024 × 8192 entradas não nulas em expectativa — uma redução de 8×.

**O KV cache encolhe com SWA.** Apenas os últimos $W$ tokens de K e V precisam ser mantidos por camada. Para uma configuração estilo Gemma 3 (janela 1024, contexto 128K), o KV cache cai 128×.

**Custo de qualidade.** Transformers apenas com SWA têm dificuldade com recuperação de longo alcance. A solução: intercalar camadas SWA com camadas de atenção completa. O Gemma 3 usa 5:1 SWA:global. O Mistral 7B usava uma pilha SWA causal onde a informação "flui para frente" através de janelas sobrepostas — cada camada estende o campo receptivo efetivo em $W$, e após `L` camadas o modelo consegue atender `L × W` tokens para trás.

### Atenção Esparsa / em Blocos

Escolha um padrão de esparsidade `N × N` antecipadamente. Três formatos canônicos:

- **Local + com passo (OpenAI sparse transformer).** Atende aos últimos $W$ tokens mais cada `stride`-ésimo token antes disso. Captura tanto o local quanto o longo alcance com computação $O(N \cdot \sqrt{N})$.
- **Longformer / BigBird.** Janela local + um pequeno conjunto de tokens globais (ex.: `[CLS]`) que atendem a todos e são atendidos por todos + conexões esparsas aleatórias. Contexto 2× empírico com mesma qualidade.
- **Native Sparse Attention (DeepSeek, 2025).** Aprende quais blocos de `(Q, K)` importam; pula os blocos zero no nível do kernel. Compatível com FlashAttention.

Atenção esparsa é uma história de engenharia de kernel. A matemática é simples (mascarar a matriz de pontuações); o ganho vem de nunca carregar as entradas zero para a SRAM. O FlashAttention-3 e a API FlexAttention de 2026 tornam padrões esparsos customizados cidadãos de primeira classe no PyTorch.

### Atenção Diferencial (DIFF Transformer, 2024)

A atenção comum tem um problema de "sumidouro de atenção" (attention sink): o softmax força cada linha a somar 1, então tokens que não querem atender a nada em particular despejam peso no primeiro token (ou nos primeiros). Isso rouba capacidade que deveria ir para conteúdo real.

A atenção diferencial resolve isso calculando **dois** mapas de atenção e subtraindo:

```math
\begin{aligned}
A_1 &= \mathop{\mathrm{softmax}}(Q_1 K_1^T / \sqrt{d}) \\
A_2 &= \mathop{\mathrm{softmax}}(Q_2 K_2^T / \sqrt{d}) \\
\text{DiffAttn} &= (A_1 - \lambda \cdot A_2) V
\end{aligned}
```

onde $\lambda$ é um escalar aprendido (tipicamente 0,5–0,8). A1 captura pesos de conteúdo real; A2 captura o sumidouro. A subtração cancela o sumidouro e realoca peso para tokens relevantes.

Resultados relatados (Microsoft 2024): perplexidade 5–10% menor, contexto efetivo 1,5–2× maior no mesmo comprimento treinado, recuperação agulha-no-palheiro mais precisa.

### Comparação de Variantes

| Variante | Computação | KV cache | Qualidade vs completa | Uso em produção |
|----------|------------|----------|-----------------------|-----------------|
| Atenção completa | $O(N^2)$ | $O(N)$ por camada | baseline | camada padrão de todo modelo |
| SWA (janela 1024) | $O(N \cdot W)$ | $O(W)$ por camada | -0,1 ppl, boa com camadas globais | Gemma 2/3, Phi-3-Long |
| Esparsa local + strided | $O(N \cdot \sqrt{N})$ | misto | similar à SWA | OpenAI sparse transformer, Longformer |
| BigBird (local + global + aleatória) | $O(N)$ aprox | misto | iguala completa em contexto 2× | BERT inicial de contexto longo |
| Native Sparse (DeepSeek-V3.2) | $O(N \cdot \text{fração ativa})$ | $O(N)$ | dentro de 0,05 ppl | DeepSeek-V3.2, 2025 |
| Diferencial | $O(2 \cdot N^2)$ | $O(2N)$ | -5 a -10% ppl | DIFF Transformer, modelos iniciais de 2026 |

```figure
gqa-kv-sharing
```

## Construa na prática

Veja `code/main.py`, ou seu porte em Rust `code/main.rs`. Para rodar a versão em Rust: `rustc --edition 2021 -O code/main.rs -o /tmp/lesson && /tmp/lesson`. Implementamos um comparador de máscaras causais que mostra atenção completa, SWA, local+strided e diferencial lado a lado em uma sequência simples.

### Passo 1: máscara causal completa (baseline)

```python
def causal_mask(n):
    return [[0.0 if j <= i else float("-inf") for j in range(n)] for i in range(n)]
```

Baseline da Lição 07. Triangular inferior; peso zero acima da diagonal.

### Passo 2: máscara causal de janela deslizante

```python
def swa_mask(n, window):
    M = [[float("-inf")] * n for _ in range(n)]
    for i in range(n):
        lo = max(0, i - window + 1)
        for j in range(lo, i + 1):
            M[i][j] = 0.0
    return M
```

Um parâmetro — `window`. Para `window >= n`, você recupera a atenção causal completa. Para `window = 1`, cada token atende apenas a si mesmo.

### Passo 3: máscara esparsa local + strided

```python
def strided_mask(n, window, stride):
    M = [[float("-inf")] * n for _ in range(n)]
    for i in range(n):
        lo = max(0, i - window + 1)
        for j in range(lo, i + 1):
            M[i][j] = 0.0
        for j in range(0, i + 1, stride):
            M[i][j] = 0.0
    return M
```

Janela local densa mais cada `stride`-ésimo token de volta ao início da sequência. O campo receptivo cresce em passos logarítmicos com camadas adicionais.

### Passo 4: atenção diferencial

```python
def diff_attention(Q1, K1, Q2, K2, V, lam):
    A1 = softmax_causal(Q1 @ K1.T / sqrt_d)
    A2 = softmax_causal(Q2 @ K2.T / sqrt_d)
    return (A1 - lam * A2) @ V
```

Duas passadas de atenção, subtraia com um coeficiente de mistura aprendido. No código comparamos o mapa de calor de sumidouro de atenção da simples vs diferencial e vemos o sumidouro colapsar.

### Passo 5: tamanhos de KV cache

Imprima o tamanho do cache por camada em $N = 131072$ para cada variante. SWA e variantes esparsas caem de 10 a 100×. A diferencial dobra. Pague sua conta de memória conscientemente.

## Use na prática

Padrões de produção em 2026:

```python
from transformers import AutoModelForCausalLM
# Gemma 3 mistura SWA (window=1024) e camadas globais na proporção 5:1.
model = AutoModelForCausalLM.from_pretrained("google/gemma-3-27b-it")
# print(model.config.sliding_window, model.config.layer_types)
```

FlexAttention no PyTorch 2.5+ aceita uma função de máscara:

```python
from torch.nn.attention.flex_attention import flex_attention, create_block_mask

def swa_pattern(b, h, q_idx, kv_idx):
    return (q_idx - kv_idx < 1024) & (q_idx >= kv_idx)

mask = create_block_mask(swa_pattern, B=batch, H=heads, Q_LEN=n, KV_LEN=n)
out = flex_attention(q, k, v, block_mask=mask)
```

Isso compila para um kernel Triton customizado. Dentro de 10% da velocidade do FlashAttention-3 para padrões comuns, e a função de máscara é um callable Python.

**Quando escolher cada uma:**

- **Atenção completa pura** — toda camada até ~16K de contexto, ou quando qualidade de recuperação é primordial.
- **Mistura SWA + global** — contexto longo (>32K), treinamento e inferência limitados por memória. O padrão de 2026 acima de 32K.
- **Atenção em blocos esparsa** — kernel customizado, padrão customizado. Reservada para cargas especializadas (recuperação, áudio).
- **Atenção diferencial** — qualquer carga onde contaminação por sumidouro de atenção prejudica (RAG de contexto longo, agulha-no-palheiro).

## Entregue

Veja `outputs/skill-attention-variant-picker.md`. A skill escolhe uma topologia de atenção para um novo modelo dado comprimento de contexto alvo, demandas de recuperação e perfil de computação de treinamento/inferência.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Verifique que SWA com `window=4` zera tudo fora dos últimos 4 tokens por linha. Verifique que `window=n` reproduz a atenção causal completa bit a bit.
2. **Médio.** Implemente SWA causal com `window=1024` sobre o projeto final da Lição 07. Treine por 1.000 passos em tinyshakespeare. Quanto a perda de validação regride em relação à atenção completa? Quanto cai o pico de memória?
3. **Difícil.** Implemente uma mistura de camadas 5:1 estilo Gemma 3 (5 SWA, 1 global) no modelo do projeto final. Compare perda, memória e qualidade de geração contra baselines puramente SWA e puramente global com parâmetros equivalentes.
4. **Difícil.** Implemente atenção diferencial com um $\lambda$ aprendido por cabeça. Treine em uma tarefa sintética de recuperação (uma agulha, 2.000 distratores). Meça a acurácia de recuperação contra um baseline de atenção única com parâmetros equivalentes.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Sliding window attention (SWA) | "Atenção local" | Cada query atende aos seus últimos $W$ tokens; KV cache encolhe para $O(W)$. |
| Campo receptivo efetivo | "Quão longe atrás o modelo enxerga" | Em uma pilha SWA de $L$ camadas com janela $W$, até $L \times W$ tokens. |
| Longformer / BigBird | "Local + global + aleatória" | Padrões esparsos com alguns tokens globais sempre atentos; abordagem inicial de contexto longo. |
| Native Sparse Attention | "O truque de kernel do DeepSeek" | Aprende esparsidade em nível de bloco; pula blocos zero no nível do kernel mantendo qualidade. |
| Atenção diferencial | "Dois mapas, um subtrai" | DIFF Transformer: subtrai um $\lambda$ aprendido vezes um segundo mapa de atenção do primeiro para cancelar sumidouros de atenção. |
| Sumidouro de atenção (Attention sink) | "Peso vaza para o token 0" | A normalização softmax força linhas a somarem 1; queries não informativas despejam peso na posição 0. |
| FlexAttention | "Máscara como Python" | API do PyTorch 2.5+ que compila funções de máscara arbitrárias em kernels estilo FlashAttention. |
| Mistura de tipos de camada | "5:1 SWA para global" | Intercala camadas de atenção esparsa e completa em uma pilha para manter qualidade com menos memória. |

## Leitura complementar

- [Beltagy, Peters, Cohan (2020). Longformer: The Long-Document Transformer](https://arxiv.org/abs/2004.05150) — o artigo canônico de janela deslizante + token global.
- [Zaheer et al. (2020). Big Bird: Transformers for Longer Sequences](https://arxiv.org/abs/2007.14062) — local + global + aleatória.
- [Child et al. (2019). Generating Long Sequences with Sparse Transformers](https://arxiv.org/abs/1904.10509) — o padrão local+strided da OpenAI.
- [Gemma Team (2024). Gemma 2: Improving Open Language Models at a Practical Size](https://arxiv.org/abs/2408.00118) — a mistura 1:1 SWA:global.
- [Gemma Team (2025). Gemma 3 technical report](https://arxiv.org/abs/2503.19786) — a mistura 5:1 com window=1024 que agora é o padrão dos manuais.
- [Ye et al. (2024). Differential Transformer](https://arxiv.org/abs/2410.05258) — artigo do DIFF Transformer.
- [Yuan et al. (2025). Native Sparse Attention](https://arxiv.org/abs/2502.11089) — atenção com esparsidade aprendida do DeepSeek-V3.2.
- [PyTorch — blog e docs do FlexAttention](https://pytorch.org/blog/flexattention/) — referência da API para o padrão máscara-como-callable em Use na prática.
