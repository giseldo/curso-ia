# Speculative Decoding — Rascunhar, Verificar, Repetir

> A decodificação autorregressiva é serial. Cada token espera pelo anterior. O speculative decoding quebra a corrente: um modelo barato rascunha N tokens, o modelo caro verifica todos os N em um único forward pass. Quando o rascunho acerta, você pagou uma passada grande para N gerações.

**Tipo:** Construir
**Linguagens:** Python, Rust
**Pré-requisitos:** Fase 7 · 07 (GPT Causal LM), Fase 7 · 12 (KV Cache & Flash Attention)
**Tempo:** ~60 minutos

## O problema

Um LLM de 70B amostrando um token leva ~30 ms em uma H100. Um modelo rascunho de 3B leva ~3 ms. Se deixarmos o 3B rascunhar 5 tokens à frente e depois rodarmos o 70B *uma vez* para verificar todos os 5, o total é $5 \times 3 + 30 = 45$ ms para até 5 tokens aceitos — contra `5×30 = 150 ms` na geração em linha reta. Essa é a proposta completa do speculative decoding: trocar uma pequena quantidade de memória extra na GPU (modelo rascunho) por latência de decodificação de 2 a 4× menor.

O truque precisa preservar a distribuição. A amostragem especulativa, introduzida por Leviathan et al. (2023) e por Chen et al. simultaneamente, garante que a sequência de saída seja **identicamente distribuída** ao que o modelo grande teria produzido sozinho. Sem troca de qualidade. Apenas mais rápido.

Quatro famílias de pares rascunho-verificador dominam a inferência em 2026:

1. **Especulativa clássica (Leviathan 2023).** Modelo rascunho separado (ex.: Llama 3 1B) + verificador (ex.: Llama 3 70B).
2. **Medusa (Cai 2024).** Múltiplas cabeças de decodificação no verificador preveem as posições `t+1..t+k` em paralelo. Sem modelo rascunho separado.
3. **Família EAGLE (Li 2024, 2025).** Rascunho leve que reutiliza os estados ocultos do verificador; taxa de aceitação mais próxima do que a clássica; tipicamente 3–4×.
4. **Lookahead decoding (Fu 2024).** Iteração de Jacobi; nenhum modelo rascunho necessário. Autoespeculação. Nicho, mas livre de dependências.

Todo stack de inferência em produção em 2026 vem com speculative decoding por padrão. vLLM, TensorRT-LLM, SGLang e llama.cpp suportam pelo menos a clássica + EAGLE-2.

## O conceito

### O algoritmo central

Dados um verificador $M_q$ e um rascunho mais barato $M_p$:

1. Seja $x_1 \ldots x_k$ o prefixo já decodificado.
2. **Rascunhar (Draft)**: use $M_p$ para propor autorregressivamente $d_{k+1}, d_{k+2}, \ldots, d_{k+N}$ com probabilidades do rascunho $p_1 \ldots p_N$.
3. **Verificar em paralelo**: execute $M_q$ uma vez em $x_1 \ldots x_k, d_{k+1}, \ldots, d_{k+N}$, obtendo probabilidades do verificador $q_1 \ldots q_{N+1}$ para as posições $k+1 \ldots k+N+1$.
4. **Aceitar/rejeitar cada token do rascunho da esquerda para a direita**: para cada $i$, aceite com probabilidade $\min(1, q_i(d_i) / p_i(d_i))$.
5. Na primeira rejeição na posição $j$: amostre $t_j$ da distribuição "residual" $(q_j - p_j)_+$ normalizada. Todos os rascunhos após $j$ são descartados.
6. Ao aceitar todos os $N$: amostre um token extra $t_{N+1}$ de $q_{N+1}$ (o token bônus gratuito).

O truque da distribuição residual é a sacada matemática que mantém a saída distribuída exatamente como se $M_q$ tivesse amostrado do zero.

### O que determina o ganho de velocidade

Seja $\alpha$ = taxa de aceitação esperada por token rascunhado. Seja $c$ = razão de custo rascunho-para-verificador. Por passo:

- A geração ingênua faz 1 chamada ao modelo grande por token.
- A especulativa faz 1 chamada ao modelo grande a cada $(1 - \alpha^{N+1}) / (1 - \alpha) \approx 1/(1-\alpha)$ tokens quando $\alpha$ é alto.

Regra prática típica em $\alpha = 0.75$ e $N = 5$: 3× menos chamadas ao modelo grande. O custo do rascunho é 5× barato. O tempo total de execução cai ~2,5×.

**$\alpha$ depende de:**

- Quão bem o rascunho aproxima o verificador. Mesma família / mesmos dados de treinamento aumentam $\alpha$ significativamente.
- Estratégia de decodificação. Rascunho greedy contra verificador greedy: $\alpha$ alto. Amostragem com temperatura: mais difícil de coincidir; aceitação cai.
- Tipo de tarefa. Código e saída estruturada aceitam mais (previsíveis); escrita criativa livre aceita menos.

### Medusa — rascunhos sem um modelo rascunho

O Medusa substitui o modelo rascunho por cabeças de saída extras no verificador. Na posição `t`:

```
shared trunk → hidden h_t
    ├── head_0: predict token at t+1  (standard LM head)
    ├── head_1: predict token at t+2
    ├── head_2: predict token at t+3
    ├── head_3: predict token at t+4
```

Cada cabeça gera seus próprios logits. Na inferência você amostra de cada cabeça para obter uma sequência candidata, depois verifica com um forward pass usando um esquema de atenção em árvore (tree-attention) que considera todas as continuações candidatas de uma vez.

Prós: sem segundo modelo. Contras: adiciona parâmetros treináveis; precisa de uma etapa de fine-tuning supervisionado (~1B de tokens); taxa de aceitação um pouco menor que a especulativa clássica com um bom rascunho.

### EAGLE — rascunho melhor reutilizando estados ocultos

EAGLE-1/2/3 (Li et al., 2024–2025) faz do modelo rascunho um transformer minúsculo (tipicamente 1 camada) que ingere os estados ocultos da última camada do verificador. Como o rascunho enxerga a representação de features do verificador, suas predições se correlacionam fortemente com a distribuição de saída do verificador. As taxas de aceitação sobem de ~0,6 (clássica) para 0,85+. Essas são taxas por token em benchmarks de chat, com um rascunho treinado em dados de chat compatíveis. Em tráfego misto de produção, a Fase 17 · 05 planeja com 0,6 a 0,8 para EAGLE-3, e tráfego específico de domínio pode ser menor.

O EAGLE-3 (2025) adicionou busca em árvore sobre continuações candidatas. vLLM e SGLang entregam EAGLE-2/3 como caminho especulativo padrão para Llama 3/4 e Qwen 3.

### A dança do KV cache

A verificação alimenta $N$ tokens rascunhados no verificador em um único forward pass. Isso estende o KV cache do verificador em $N$ entradas. Se alguns rascunhos forem rejeitados, você precisa retroceder o cache para o comprimento do prefixo aceito.

Implementações de produção (`--speculative-config` do vLLM, `LookaheadDecoder` do TensorRT-LLM) lidam com isso com buffers temporários de KV. Escreva primeiro, efetive (commit) na aceitação. Não é conceitualmente difícil, mas é trabalhoso.

```figure
draft-verify-tokens
```

## Construa na prática

Veja `code/main.py`. Implementamos o algoritmo central de amostragem especulativa (passo de rejeição + distribuição residual) com:

- Um "modelo grande" que é um softmax determinístico sobre uma distribuição codificada à mão (para podermos verificar a matemática de aceitação analiticamente).
- Um "modelo rascunho" que é uma perturbação do modelo grande.
- Um laço de aceitação / rejeição que produz a mesma distribuição marginal que a amostragem direta.

`code/main.rs` é um porte em Rust com as mesmas funções e demonstrações. Usa apenas a biblioteca padrão. Os números aleatórios diferem dos do Python, mas as conclusões impressas são as mesmas.

```bash
python3 code/main.py
rustc --edition 2021 -O code/main.rs -o /tmp/lesson && /tmp/lesson
```

### Passo 1: o passo de rejeição

```python
def accept_or_reject(q_prob, p_prob, draft_token, u):
    ratio = q_prob / p_prob if p_prob > 0 else float("inf")
    return u < min(1.0, ratio)
```

`u` é um número aleatório uniforme. `q_prob` é a probabilidade do verificador para o token rascunhado. `p_prob` é a probabilidade do modelo rascunho. O teorema de Leviathan diz que essa decisão de Bernoulli, seguida pela amostragem do residual na rejeição, preserva exatamente a distribuição do verificador.

### Passo 2: distribuição residual

```python
def residual_dist(q, p):
    raw = [max(0.0, qi - pi) for qi, pi in zip(q, p)]
    s = sum(raw)
    return [r / s for r in raw]
```

Subtraia `p` de `q` elemento a elemento, limite valores negativos a zero, renormalize. Amostre daqui em qualquer rejeição.

### Passo 3: um passo especulativo

```python
def spec_step(prefix, q_model, p_model, N, rng):
    drafts = []
    p_probs = []
    ctx = list(prefix)
    for _ in range(N):
        p_dist = p_model(ctx)
        d = sample(p_dist, rng)
        drafts.append(d)
        p_probs.append(p_dist[d])
        ctx.append(d)

    q_dists = [q_model(prefix + drafts[:i]) for i in range(N + 1)]

    for i, d in enumerate(drafts):
        u = rng.random()
        q_prob = q_dists[i][d]
        p_prob = p_probs[i]
        if u < min(1.0, q_prob / p_prob if p_prob > 0 else float("inf")):
            prefix = prefix + [d]
        else:
            res = residual_dist(q_dists[i], p_model(prefix))
            prefix = prefix + [sample(res, rng)]
            return prefix
    prefix = prefix + [sample(q_dists[N], rng)]
    return prefix
```

Cinco aceitos → um bônus → seis tokens produzidos em uma passada do verificador.

### Passo 4: medir a taxa de aceitação

Execute 10.000 passos especulativos em vários níveis de qualidade do rascunho. Plote a taxa de aceitação vs. divergência KL entre as distribuições do rascunho e do verificador. Você deve ver uma relação monotônica limpa.

### Passo 5: verificar equivalência de distribuição

Empiricamente: o histograma de tokens produzidos pelo laço especulativo deve bater com o histograma produzido por amostragem direta do verificador. Esse é o teorema de Leviathan na prática. Um teste qui-quadrado confirma dentro do erro amostral.

## Use na prática

Produção:

```bash
# vLLM com EAGLE
vllm serve meta-llama/Llama-3.1-70B-Instruct \
    --speculative-config '{"method": "eagle", "model": "/models/llama-3.1-eagle-70b", "draft_tensor_parallel_size": 1, "num_speculative_tokens": 5}'

# vLLM com modelo rascunho clássico
vllm serve meta-llama/Llama-3.1-70B-Instruct \
    --speculative-config '{"method": "draft_model", "model": "meta-llama/Llama-3.2-1B-Instruct", "num_speculative_tokens": 5}'
```

O TensorRT-LLM tem o caminho Medusa mais rápido em meados de 2026. `faster-whisper` encapsula speculative decoding para o Whisper-large com um rascunho pequeno.

**Escolhendo um rascunho:**

| Estratégia | Quando escolher | Ganho de velocidade |
|------------|-----------------|---------------------|
| Rascunho clássico (família Llama 1B/3B) | Protótipo rápido, sem treinamento | 1,8–2,3× |
| Cabeças Medusa | Você pode fazer fine-tuning do verificador | 2–3× |
| EAGLE-2 / 3 | Produção, velocidade máxima | 3–4× |
| Lookahead | Sem rascunho, sem treinamento, sem parâmetros extras | 1,3–1,6× |

**Quando NÃO usar speculative decoding:**

- Geração de sequência única de 1–5 tokens. A sobrecarga domina.
- Amostragem altamente criativa / temperatura alta ($\alpha$ cai).
- Implantações limitadas por memória (modelo rascunho adiciona VRAM).

## Entregue

Veja `outputs/skill-spec-decode-picker.md`. A skill escolhe uma estratégia de speculative decoding (clássica / Medusa / EAGLE / lookahead) e parâmetros de ajuste (N, temperatura do rascunho) para uma nova carga de inferência.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Confirme que a distribuição especulativa de tokens bate com a distribuição de amostragem direta do verificador em 50.000 tokens dentro do qui-quadrado p > 0,05.
2. **Médio.** Plote o ganho de velocidade (tokens por forward do modelo grande) como função de $N$ para $\alpha = 0.5, 0.7, 0.85$. Identifique o $N$ ótimo para cada $\alpha$. (Dica: tokens esperados por chamada de verificação = $(1 - \alpha^{N+1}) / (1 - \alpha)$.)
3. **Difícil.** Implemente um Medusa minúsculo: pegue o GPT do projeto final da Lição 14, adicione 3 cabeças de LM extras que prevejam as posições t+2, t+3, t+4. Treine em tinyshakespeare com uma perda conjunta multi-cabeça. Compare as taxas de aceitação contra um rascunho clássico feito truncando o mesmo modelo.
4. **Difícil.** Implemente rollback: comece com um KV cache de prefixo de 10 tokens, alimente 5 tokens rascunhados, simule uma rejeição na posição 3. Verifique se as leituras do seu cache correspondem corretamente a "prefixo + primeiros 2 rascunhos aceitos" na próxima iteração.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Modelo rascunho (Draft model) | "O barato" | Um modelo menor que propõe tokens candidatos; geralmente 10–50× mais barato que o verificador. |
| Verificador (Verifier) | "O grande" | O modelo alvo cuja distribuição preservamos; roda uma vez por passo especulativo. |
| Taxa de aceitação ($\alpha$) | "Com que frequência o rascunho acerta" | Probabilidade por token de o verificador aceitar o rascunho. 0,7–0,9 típico. |
| Distribuição residual | "O plano B na rejeição" | `(q - p)_+` normalizado; amostrar daqui na rejeição preserva a distribuição do verificador. |
| Token bônus | "O gratuito" | Quando todos os N rascunhos são aceitos, amostra mais um da distribuição do próximo passo do verificador. |
| Medusa | "Especulativa sem rascunho" | Múltiplas cabeças de LM no verificador preveem posições t+1..t+k em paralelo. |
| EAGLE | "Rascunho por estado oculto" | Transformer rascunho minúsculo condicionado nos estados ocultos da última camada do verificador. |
| Lookahead decoding | "Iteração de Jacobi" | Autoespeculação usando iteração de ponto fixo; sem modelo rascunho. |
| Atenção em árvore (Tree attention) | "Verificar muitos candidatos de uma vez" | Verificação ramificada que considera várias continuações rascunhadas simultaneamente. |
| Rollback de KV | "Desfazer rascunhos rejeitados" | Buffer temporário de KV; efetiva na aceitação, descarta na rejeição. |

## Leitura complementar

- [Leviathan, Kalman, Matias (2023). Fast Inference from Transformers via Speculative Decoding](https://arxiv.org/abs/2211.17192) — o algoritmo central e o teorema de equivalência.
- [Chen et al. (2023). Accelerating Large Language Model Decoding with Speculative Sampling](https://arxiv.org/abs/2302.01318) — introdução simultânea; prova limpa de rejeição de Bernoulli.
- [Cai et al. (2024). Medusa: Simple LLM Inference Acceleration Framework with Multiple Decoding Heads](https://arxiv.org/abs/2401.10774) — artigo do Medusa; verificação por atenção em árvore.
- [Li et al. (2024). EAGLE: Speculative Sampling Requires Rethinking Feature Uncertainty](https://arxiv.org/abs/2401.15077) — EAGLE-1; rascunho condicionado por estado oculto.
- [Li et al. (2024). EAGLE-2: Faster Inference of Language Models with Dynamic Draft Trees](https://arxiv.org/abs/2406.16858) — EAGLE-2; profundidade dinâmica da árvore.
- [Li et al. (2025). EAGLE-3: Scaling up Inference Acceleration of Large Language Models via Training-Time Test](https://arxiv.org/abs/2503.01840) — EAGLE-3.
- [Fu et al. (2024). Break the Sequential Dependency of LLM Inference Using Lookahead Decoding](https://arxiv.org/abs/2402.02057) — lookahead, abordagem sem rascunho.
- [Documentação do vLLM — Speculative Decoding](https://docs.vllm.ai/en/latest/features/spec_decode.html) — referência canônica de produção com todas as quatro estratégias conectadas.
- [SafeAILab / Implementação de referência EAGLE](https://github.com/SafeAILab/EAGLE) — o código de referência para EAGLE-1/2/3.
