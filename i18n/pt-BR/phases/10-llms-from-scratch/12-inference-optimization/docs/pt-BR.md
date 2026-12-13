# Otimização de Inferência

> Duas fases definem a inferência de LLM. O Prefill processa seu prompt em paralelo -- limitado por computação. O Decode gera tokens um por vez -- limitado por memória. Toda otimização mira uma ou ambas.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 10, Lições 01-08 (arquitetura Transformer, atenção)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Implementar KV-cache para eliminar computação redundante durante a geração autorregressiva de tokens
- Explicar as fases de prefill vs decode da inferência de LLM e por que cada uma tem gargalos diferentes (limitada por computação vs limitada por memória)
- Implementar conceitos de continuous batching e PagedAttention para maximizar a utilização de GPU sob requisições concorrentes
- Comparar técnicas de otimização de inferência (KV-cache, decodificação especulativa, flash attention) e seus tradeoffs de throughput/latência

## O problema

Você implanta o Llama 3 70B em 4xA100 GPUs. Um único usuário recebe ~50 tokens por segundo. Parece rápido. Então 100 usuários atingem o endpoint simultaneamente. O throughput cai para 3 tokens/segundo/usuário. Sua conta de GPU de US$ 25.000/mês está servindo respostas mais devagar do que um humano digita.

O modelo em si não muda entre 1 usuário e 100 usuários. Mesmos pesos, mesma arquitetura, mesma matemática. O que muda é como você agenda o trabalho. A inferência ingênua desperdiça 90%+ da computação de GPU disponível. Um usuário esperando pelo token 47 mantém um slot inteiro de lote aberto enquanto o barramento de memória da GPU fica ocioso entre matmuls. Enquanto isso, o prompt de 2.000 tokens de um novo usuário poderia preencher esse tempo morto com computação útil.

Isso não é um problema de escala. É um problema de agendamento (scheduling). As técnicas desta lição -- KV caching, continuous batching, PagedAttention, decodificação especulativa, prefix caching -- são o que separam uma conta de inferência de US$ 25k/mês de uma de US$ 5k/mês servindo o mesmo tráfego.

O vLLM servindo Llama 3 70B em 4xA100-80GB alcança ~50 tokens/segundo/usuário em baixa concorrência, e sustenta 15-25 TPS/usuário a 100 requisições concorrentes por meio de continuous batching e PagedAttention. Sem essas otimizações, o mesmo hardware serve 5 TPS/usuário nessa concorrência. Mesmas GPUs, mesmo modelo, 4x o throughput.

## O conceito

### Prefill vs Decode

Toda requisição de inferência de LLM tem duas fases distintas.

**Prefill** processa todo o prompt de entrada. Todos os tokens são conhecidos, então a atenção pode ser calculada em paralelo por toda a sequência. Essa é uma multiplicação de matrizes grande -- os núcleos da GPU ficam ocupados. O gargalo é computação: quantos FLOPS seu hardware consegue entregar por segundo. Uma A100 faz 312 TFLOPS (BF16). O prefill para um prompt de 4.096 tokens em um modelo de 70B leva ~400ms em uma única A100.

**Decode** gera tokens de saída um por vez. Cada novo token presta atenção a todos os tokens anteriores, mas apenas um token é produzido por forward pass. As matrizes de pesos têm o mesmo tamanho que durante o prefill, mas você as está multiplicando por um único vetor em vez de uma matriz. Os núcleos da GPU terminam em microssegundos e depois esperam o próximo lote de pesos chegar da memória. O gargalo é a largura de banda de memória: quão rápido você consegue transmitir pesos do modelo da HBM para as unidades de computação. Uma A100 tem 2 TB/s de largura de banda. Um modelo de 70B em FP16 tem 140 GB. Ler o modelo inteiro uma vez leva 70ms -- esse é o seu piso para um único passo de decode.

```mermaid
graph LR
    subgraph "Prefill (compute-bound)"
        P1["All prompt tokens"] --> P2["Parallel attention"]
        P2 --> P3["Full matmul utilization"]
    end

    subgraph "Decode (memory-bound)"
        D1["One token at a time"] --> D2["Sequential generation"]
        D2 --> D3["Waiting on memory reads"]
    end

    P3 --> D1
```

A **razão ops:byte** (também chamada de intensidade aritmética) captura esse tradeoff. Ela mede quantas operações você realiza por byte carregado da memória.

```
ops:byte ratio = FLOPs per token / bytes read from memory
```

Durante o prefill com um lote de 4.096 tokens, você realiza ~4.096 operações de multiplicação-acumulação por peso carregado. A razão é alta -- você está limitado por computação. Durante o decode com tamanho de lote 1, você realiza ~1 operação por peso carregado. A razão é baixa -- você está limitado por memória.

O insight fundamental: *o decode é limitado por memória porque você lê o modelo inteiro para produzir um único token*. Cada otimização abaixo ou reduz o que você lê, aumenta o lote de tokens processados por leitura ou evita leituras completamente.

### KV Cache

Durante a atenção, a query de cada token presta atenção aos vetores key e value de todo token anterior. Sem cache, gerar o token N exige recalcular as projeções key e value para todos os N-1 tokens anteriores. O token 1 é projetado ao gerar o token 2, depois novamente para o token 3, depois novamente para o token 4. No token 1.000, você projetou o token 1 um total de 999 vezes.

O KV cache armazena as projeções key e value de todos os tokens anteriores. Ao gerar o token N, você só calcula key e value para o token N, e depois os concatena com o K/V em cache dos tokens 1 até N-1.

```mermaid
graph TD
    subgraph "Without KV Cache"
        A1["Token 5: recompute K,V for tokens 1-4"]
        A2["Token 6: recompute K,V for tokens 1-5"]
        A3["Token 7: recompute K,V for tokens 1-6"]
    end

    subgraph "With KV Cache"
        B1["Token 5: compute K5,V5, read K1-4,V1-4 from cache"]
        B2["Token 6: compute K6,V6, read K1-5,V1-5 from cache"]
        B3["Token 7: compute K7,V7, read K1-6,V1-6 from cache"]
    end
```

**Fórmula de memória para KV cache:**

```
KV cache size = 2 * num_layers * num_kv_heads * head_dim * seq_len * bytes_per_param
```

Para o Llama 3 70B (80 camadas, 8 cabeças KV com GQA, head_dim=128, BF16):

```
por token: 2 * 80 * 8 * 128 * 2 bytes = 327.680 bytes = 320 KB
em 4.096 tokens: 320 KB * 4.096 = 1,28 GB
em 128K tokens: 320 KB * 131.072 = 40 GB
```

Uma única conversa de 128K de contexto para o Llama 3 70B consome 40 GB de KV cache -- metade da memória de uma A100. Com 100 usuários concorrentes a 4K tokens cada, o KV cache sozinho exige 128 GB. É por isso que o gerenciamento de KV cache é o desafio central da otimização de inferência.

### Continuous Batching

O batching estático espera até que um lote de N requisições chegue, processa-as juntas e espera até que *todas* terminem antes de aceitar novas requisições. Se uma requisição precisa de 500 tokens e outra precisa de 10, a requisição curta fica ociosa por 490 passos de decode depois que termina.

O continuous batching (também chamado de batching em nível de iteração) insere novas requisições no lote assim que qualquer requisição é concluída. O lote é reavaliado a cada passo de decode. Uma requisição que termina após 10 tokens é imediatamente substituída por uma requisição em espera.

```mermaid
sequenceDiagram
    participant GPU
    participant R1 as Request 1 (50 tokens)
    participant R2 as Request 2 (10 tokens)
    participant R3 as Request 3 (30 tokens)
    participant R4 as Request 4 (waiting)

    Note over GPU: Static batching
    GPU->>R1: Process batch [R1, R2, R3]
    Note over R2: R2 done at step 10
    Note over R2: Wasting 40 steps...
    Note over R3: R3 done at step 30
    Note over R3: Wasting 20 steps...
    GPU->>R4: Finally start R4 at step 50

    Note over GPU: Continuous batching
    GPU->>R1: Process batch [R1, R2, R3]
    Note over R2: R2 done at step 10
    GPU->>R4: Insert R4 at step 11
    Note over R3: R3 done at step 30
```

A melhoria de throughput depende de quanto os comprimentos de saída variam. Com comprimentos uniformes, o continuous batching iguala o batching estático. Com comprimentos variáveis (o caso comum), o continuous batching pode entregar throughput 2-5x maior porque os slots de GPU nunca ficam vazios.

### PagedAttention

O KV cache para cada requisição é um bloco contíguo de memória. Conforme requisições chegam e partem, a memória fragmenta -- exatamente como fragmentação de RAM em sistemas operacionais. Uma requisição de 4K tokens precisa de 1,28 GB contíguo. Mesmo que você tenha 2 GB livres no total, pode não ter 1,28 GB *contíguo*. Ou você desperdiça memória ou rejeita a requisição.

O PagedAttention (do vLLM) aplica memória virtual no estilo de SO ao KV cache. Em vez de alocar um bloco contíguo por requisição, ele aloca "páginas" de tamanho fixo (tipicamente 16 tokens cada). As páginas podem estar em qualquer lugar da memória física da GPU. Uma tabela de páginas mapeia as posições lógicas de sequência de cada requisição para localizações físicas de página.

```mermaid
graph TD
    subgraph "Contiguous allocation"
        C1["Request A: 2GB block"]
        C2["[free: 0.5GB]"]
        C3["Request B: 1GB block"]
        C4["[free: 1.5GB -- but fragmented]"]
    end

    subgraph "PagedAttention"
        P1["Page pool: 256 pages of 16 tokens each"]
        P2["Request A: pages 3,7,12,45,88..."]
        P3["Request B: pages 1,4,9,22,67..."]
        P4["No fragmentation, no waste"]
    end
```

O PagedAttention também habilita **copy-on-write** para prefixos compartilhados. Se 50 requisições compartilham o mesmo prompt de sistema, as páginas de KV cache para esse prompt de sistema são armazenadas uma vez e referenciadas por todas as 50 requisições. Apenas quando uma requisição diverge (mensagens de usuário diferentes) ela recebe suas próprias páginas. Isso reduz drasticamente o uso de memória para aplicações com prompts de sistema compartilhados.

O vLLM relata desperdício de memória próximo de zero (~4% vs ~60-80% na alocação ingênua) por meio do PagedAttention.

### Decodificação especulativa (Speculative Decoding)

O decode é lento porque é sequencial -- você gera um token, alimenta-o de volta, gera o próximo. Mas e se você pudesse chutar os próximos 5 tokens de forma barata e depois verificá-los todos de uma vez?

A decodificação especulativa usa um **modelo rascunho (draft model)** pequeno e rápido para gerar K tokens candidatos. O **modelo alvo (target model)** grande então processa todos os K candidatos em um único forward pass (que parece um prefill -- paralelo, limitado por computação, eficiente). Se o modelo alvo concordar com as predições do modelo rascunho, você aceita todos os K tokens no tempo de um forward pass do alvo. Se ele discordar na posição j, você aceita os tokens 1 até j-1 e descarta o resto.

```mermaid
graph LR
    D["Draft model (1B)"] -->|"Generate 5 tokens<br/>~5ms"| C["Candidates: the cat sat on the"]
    C --> T["Target model (70B)"]
    T -->|"Verify all 5 in one pass<br/>~70ms"| V{"Match?"}
    V -->|"4 of 5 match"| A["Accept 4 tokens in 75ms<br/>vs 280ms sequential"]
    V -->|"Mismatch at pos 5"| R["Reject token 5<br/>Resample from target"]
```

A aceleração depende da **taxa de aceitação** -- com que frequência as predições do modelo rascunho coincidem com o alvo. Para um Llama 3 8B fazendo rascunho para o Llama 3 70B, taxas de aceitação de 70-85% são típicas em linguagem natural. Isso se traduz em aceleração de 2-3x no decode.

Três abordagens para decodificação especulativa:

| Método | Fonte do rascunho | Taxa de aceitação | Sobrecarga |
|--------|-------------|-----------------|----------|
| Draft-target (Leviathan et al.) | Modelo pequeno separado | 70-85% | Memória do modelo rascunho |
| EAGLE (Li et al.) | Cabeça leve no alvo | 75-90% | ~1% parâmetros extras |
| Busca de N-gramas | Tabela de n-gramas de tokens | 40-60% | Desprezível |

O **EAGLE** treina uma pequena cabeça autorregressiva sobre os estados ocultos do modelo alvo. Ele prevê o embedding do próximo token usando as features da penúltima camada do modelo alvo. Como opera nas próprias representações do modelo alvo (não nas de um modelo separado), alcança taxas de aceitação mais altas com memória extra mínima. O EAGLE-2 adiciona uma árvore de rascunho dinâmica que ajusta a contagem de candidatos com base no contexto.

A **decodificação especulativa por N-gramas** mantém uma tabela de continuações de n-gramas do contexto atual ou de um corpus pré-construído. Se o rascunho corresponder ao que apareceu antes na mesma conversa (padrões repetitivos, código, saída estruturada), ele dispara com zero sobrecarga de rede neural. As taxas de aceitação são menores em média, mas o custo por especulação é essencialmente gratuito.

A decodificação especulativa é *matematicamente exata* -- a distribuição de saída é idêntica à distribuição do modelo alvo. Não é uma aproximação. A etapa de verificação garante que todo token aceito tenha exatamente a probabilidade que o modelo alvo teria atribuído.

### Prefix Caching

Muitas requisições compartilham o mesmo prefixo. Um prompt de sistema de chatbot. Um bloco de contexto RAG. Um conjunto de exemplos few-shot. Sem prefix caching, toda requisição recalcula o KV cache para esses tokens compartilhados do zero.

O prefix caching armazena o KV cache para prefixos comuns e o reutiliza entre requisições. Quando uma nova requisição chega com um prefixo conhecido, o sistema copia (ou referencia) as entradas KV em cache e só calcula o KV para o sufixo único.

Para um prompt de sistema de 2.000 tokens compartilhado entre todas as requisições, o prefix caching elimina ~400ms de prefill por requisição. A 100 requisições/segundo, isso economiza 40 segundos de computação de GPU por segundo -- mais do que o trabalho de uma GPU inteira.

O RadixAttention do SGLang implementa prefix caching com uma árvore radix (trie) que indexa prefixos pelo seu conteúdo de tokens. Qualquer requisição que corresponda a um prefixo armazenado recebe seu KV cache de graça. A árvore permite correspondências parciais de prefixo -- se você compartilha 1.500 de 2.000 tokens de prefixo com uma entrada em cache, você reutiliza esses 1.500 e recalcula apenas 500.

### Motores de inferência

Três motores dominam o serviço de LLMs em produção:

| Motor | Inovação principal | Melhor para |
|--------|---------------|----------|
| vLLM | PagedAttention, continuous batching | Serviço de propósito geral, maior compatibilidade |
| SGLang | RadixAttention (prefix caching), geração estruturada | Chatbots multi-turno, decodificação restrita |
| TensorRT-LLM | Fusão de kernels NVIDIA, quantização FP8 | Máximo throughput em única GPU em hardware NVIDIA |

O **vLLM** é o ponto de partida padrão. Ele suporta a mais ampla gama de modelos, roda em qualquer fabricante de GPU (NVIDIA, AMD, Intel) e alcança forte throughput via PagedAttention + continuous batching. A API compatível com OpenAI significa que você pode usá-lo como substituto direto para qualquer chamada de API da OpenAI.

O **SGLang** constrói sobre as mesmas bases que o vLLM, mas adiciona RadixAttention para prefix caching e uma linguagem específica de domínio para programas LLM estruturados. Se sua carga de trabalho envolve conversas multi-turno, uso de ferramentas ou decodificação restrita (saída JSON, geração guiada por regex), o SGLang frequentemente supera o vLLM em 2-5x por meio da reutilização de prefixos.

O **TensorRT-LLM** compila modelos em kernels de GPU NVIDIA otimizados. Ele funde operações (atenção + linear + ativação em um único kernel), usa FP8 em GPUs H100 e integra-se com o NVIDIA Triton Inference Server para implantação em produção. Ele alcança o maior throughput em uma única GPU em hardware NVIDIA, mas exige mais configuração e só funciona em GPUs NVIDIA.

Números do mundo real para Llama 3 70B (4xA100-80GB, BF16):

| Métrica | vLLM | SGLang | TensorRT-LLM |
|--------|------|--------|---------------|
| Throughput (1 usuário) | ~50 TPS | ~55 TPS | ~65 TPS |
| Throughput (100 usuários) | ~2.500 TPS totais | ~3.200 TPS totais | ~3.000 TPS totais |
| Tempo até o primeiro token | ~400ms | ~300ms (acerto de prefixo) | ~350ms |
| Contexto máximo | 128K | 128K | 128K |

### O framework Ops:Byte

Você não consegue otimizar o que não mede. A razão ops:byte informa se você está limitado por computação ou limitado por memória, o que determina quais otimizações importam.

```
Teto de computação: FLOPS de pico da GPU
Teto de memória:    largura de banda de pico * razão ops:byte
```

Quando ops:byte é baixo (decode, lotes pequenos), você bate no teto de largura de banda de memória. Adicionar mais computação (clock maior, mais núcleos) não ajuda. Você precisa reduzir leituras de memória (quantização, compressão de KV cache) ou aumentar o tamanho do lote para amortizar leituras em mais trabalho útil.

Quando ops:byte é alto (prefill, lotes grandes), você bate no teto de computação. Otimização de largura de banda de memória não ajuda. Você precisa de GPUs mais rápidas, fusão de kernels ou precisão reduzida para extrair mais FLOPS.

| Cenário | ops:byte | Limitado por | Otimizar com |
|----------|----------|-------|---------------|
| Prefill, batch=1 | ~4.096 | Computação | Fusão de kernels, FP8 |
| Decode, batch=1 | ~1 | Memória | Quantização, compressão de KV |
| Decode, batch=32 | ~32 | Memória | Lote maior, continuous batching |
| Decode, batch=256 | ~256 | Em transição | Ambos importam |
| Decode, batch=1024 | ~1.024 | Computação | Fusão de kernels, paralelismo de tensor |

O ponto de transição na A100 fica em torno de ops:byte = 156 (312 TFLOPS / 2 TB/s). Abaixo de 156, você está limitado por memória. Acima de 156, está limitado por computação. O continuous batching empurra o decode em direção a essa transição empacotando mais tokens por iteração.

```figure
context-window-slide
```

## Construa na prática

### Passo 1: KV Cache do zero

Construímos um KV cache multi-cabeça que armazena projeções key e value por camada, por cabeça, e demonstra o padrão de crescimento de memória.

```python
import numpy as np

class KVCache:
    def __init__(self, num_layers, num_heads, head_dim, max_seq_len, dtype=np.float16):
        self.num_layers = num_layers
        self.num_heads = num_heads
        self.head_dim = head_dim
        self.max_seq_len = max_seq_len
        self.dtype = dtype

        self.k_cache = np.zeros(
            (num_layers, num_heads, max_seq_len, head_dim), dtype=dtype
        )
        self.v_cache = np.zeros(
            (num_layers, num_heads, max_seq_len, head_dim), dtype=dtype
        )
        self.seq_len = 0

    def update(self, layer_idx, new_keys, new_values):
        num_new = new_keys.shape[1]
        end = self.seq_len + num_new
        self.k_cache[layer_idx, :, self.seq_len:end, :] = new_keys
        self.v_cache[layer_idx, :, self.seq_len:end, :] = new_values
        return (
            self.k_cache[layer_idx, :, :end, :],
            self.v_cache[layer_idx, :, :end, :]
        )

    def advance(self, num_tokens):
        self.seq_len += num_tokens

    def memory_bytes(self):
        return self.k_cache.nbytes + self.v_cache.nbytes

    def used_bytes(self):
        per_token = 2 * self.num_layers * self.num_heads * self.head_dim * np.dtype(self.dtype).itemsize
        return per_token * self.seq_len
```

### Passo 2: Atenção com KV Cache

Uma atenção multi-cabeça simplificada que usa o KV cache para passos de decode.

```python
def scaled_dot_product_attention(query, keys, values):
    head_dim = query.shape[-1]
    scores = np.matmul(query, keys.transpose(0, 1, 3, 2)) / np.sqrt(head_dim)
    seq_len_q = scores.shape[-2]
    seq_len_k = scores.shape[-1]
    if seq_len_q > 1:
        mask = np.triu(np.ones((seq_len_q, seq_len_k), dtype=np.float32), k=seq_len_k - seq_len_q + 1)
        scores = scores + mask * (-1e9)
    max_scores = np.max(scores, axis=-1, keepdims=True)
    exp_scores = np.exp(scores - max_scores)
    attn_weights = exp_scores / np.sum(exp_scores, axis=-1, keepdims=True)
    return np.matmul(attn_weights, values)


class MultiHeadAttention:
    def __init__(self, d_model, num_heads):
        self.num_heads = num_heads
        self.head_dim = d_model // num_heads
        scale = np.sqrt(2.0 / d_model)
        self.W_q = np.random.randn(d_model, d_model).astype(np.float32) * scale
        self.W_k = np.random.randn(d_model, d_model).astype(np.float32) * scale
        self.W_v = np.random.randn(d_model, d_model).astype(np.float32) * scale
        self.W_o = np.random.randn(d_model, d_model).astype(np.float32) * scale

    def forward(self, x, kv_cache=None, layer_idx=0):
        batch, seq_len, d_model = x.shape
        Q = np.matmul(x, self.W_q).reshape(batch, seq_len, self.num_heads, self.head_dim).transpose(0, 2, 1, 3)
        K = np.matmul(x, self.W_k).reshape(batch, seq_len, self.num_heads, self.head_dim).transpose(0, 2, 1, 3)
        V = np.matmul(x, self.W_v).reshape(batch, seq_len, self.num_heads, self.head_dim).transpose(0, 2, 1, 3)

        if kv_cache is not None:
            K_full, V_full = kv_cache.update(layer_idx, K[0], V[0])
            K = K_full[np.newaxis, :, :, :]
            V = V_full[np.newaxis, :, :, :]
            if seq_len == 1:
                kv_cache.advance(1)

        attn_out = scaled_dot_product_attention(Q, K, V)
        attn_out = attn_out.transpose(0, 2, 1, 3).reshape(batch, -1, d_model)
        return np.matmul(attn_out, self.W_o)
```

### Passo 3: Simulador de Continuous Batching

Isso simula a diferença de agendamento entre batching estático e continuous batching.

```python
import heapq

class Request:
    def __init__(self, request_id, prompt_tokens, output_tokens, arrival_step):
        self.request_id = request_id
        self.prompt_tokens = prompt_tokens
        self.output_tokens = output_tokens
        self.arrival_step = arrival_step
        self.tokens_generated = 0
        self.start_step = None
        self.end_step = None

    def is_done(self):
        return self.tokens_generated >= self.output_tokens


def simulate_static_batching(requests, batch_size):
    step = 0
    completed = []
    queue = list(requests)
    queue.sort(key=lambda r: r.arrival_step)

    while queue:
        batch = []
        while queue and len(batch) < batch_size:
            r = queue.pop(0)
            r.start_step = max(step, r.arrival_step)
            batch.append(r)

        if batch:
            step = max(step, max(r.start_step for r in batch))
            max_output = max(r.output_tokens for r in batch)
            for r in batch:
                r.tokens_generated = r.output_tokens
                r.end_step = step + max_output
            step += max_output
            completed.extend(batch)

    return completed


def simulate_continuous_batching(requests, batch_size):
    step = 0
    completed = []
    queue = sorted(requests, key=lambda r: r.arrival_step)
    queue_idx = 0
    active = []
    waiting = []

    while queue_idx < len(queue) or active or waiting:
        while queue_idx < len(queue) and queue[queue_idx].arrival_step <= step:
            waiting.append(queue[queue_idx])
            queue_idx += 1

        while waiting and len(active) < batch_size:
            r = waiting.pop(0)
            r.start_step = step
            active.append(r)

        if not active:
            if waiting:
                step += 1
                continue
            elif queue_idx < len(queue):
                step = queue[queue_idx].arrival_step
                continue
            else:
                break

        for r in active:
            r.tokens_generated += 1

        done = [r for r in active if r.is_done()]
        for r in done:
            r.end_step = step + 1
            completed.append(r)
        active = [r for r in active if not r.is_done()]

        step += 1

    return completed


def batching_stats(completed):
    latencies = [r.end_step - r.arrival_step for r in completed]
    total_time = max(r.end_step for r in completed) - min(r.arrival_step for r in completed)
    total_tokens = sum(r.output_tokens for r in completed)
    return {
        "avg_latency": np.mean(latencies),
        "p50_latency": np.median(latencies),
        "p99_latency": np.percentile(latencies, 99),
        "total_time": total_time,
        "throughput": total_tokens / total_time if total_time > 0 else 0,
    }
```

### Passo 4: Prefix Cache

Um cache de prefixos baseado em trie que armazena entradas KV para prefixos compartilhados.

```python
class TrieNode:
    def __init__(self):
        self.children = {}
        self.kv_data = None
        self.hit_count = 0


class PrefixCache:
    def __init__(self, max_entries=1000):
        self.root = TrieNode()
        self.max_entries = max_entries
        self.total_entries = 0
        self.hits = 0
        self.misses = 0

    def _walk(self, token_ids):
        node = self.root
        depth = 0
        for tid in token_ids:
            if tid not in node.children:
                break
            node = node.children[tid]
            depth += 1
        return node, depth

    def lookup(self, token_ids):
        node, depth = self._walk(token_ids)
        if depth > 0:
            self.hits += 1
            current = self.root
            for tid in token_ids[:depth]:
                current = current.children[tid]
                current.hit_count += 1
            kv_entries = []
            current = self.root
            for tid in token_ids[:depth]:
                current = current.children[tid]
                if current.kv_data is not None:
                    kv_entries.append(current.kv_data)
            return depth, kv_entries
        self.misses += 1
        return 0, []

    def insert(self, token_ids, kv_per_token):
        node = self.root
        for i, tid in enumerate(token_ids):
            if tid not in node.children:
                if self.total_entries >= self.max_entries:
                    return i
                node.children[tid] = TrieNode()
                self.total_entries += 1
            node = node.children[tid]
            if i < len(kv_per_token):
                node.kv_data = kv_per_token[i]
        return len(token_ids)

    def hit_rate(self):
        total = self.hits + self.misses
        return self.hits / total if total > 0 else 0.0
```

### Passo 5: Simulador de Decodificação Especulativa

Simulamos decodificação especulativa draft-target com taxas de aceitação configuráveis.

```python
class DraftModel:
    def __init__(self, vocab_size, acceptance_rate=0.8):
        self.vocab_size = vocab_size
        self.acceptance_rate = acceptance_rate

    def generate(self, context, num_tokens):
        tokens = np.random.randint(0, self.vocab_size, size=num_tokens)
        return tokens

    def get_probs(self, context, token):
        probs = np.random.dirichlet(np.ones(self.vocab_size))
        return probs


class TargetModel:
    def __init__(self, vocab_size):
        self.vocab_size = vocab_size

    def get_probs(self, context, tokens=None):
        if tokens is not None:
            return [np.random.dirichlet(np.ones(self.vocab_size)) for _ in tokens]
        return np.random.dirichlet(np.ones(self.vocab_size))


def speculative_decode(draft_model, target_model, context, num_speculative=5,
                       draft_cost=1.0, target_cost=10.0, verify_cost=12.0):
    total_tokens = 0
    total_cost = 0.0
    accepted_counts = []
    context = list(context)

    max_tokens = 100

    while total_tokens < max_tokens:
        draft_tokens = draft_model.generate(context, num_speculative)
        total_cost += draft_cost * num_speculative

        target_probs = target_model.get_probs(context, draft_tokens)
        total_cost += verify_cost

        accepted = 0
        for i, token in enumerate(draft_tokens):
            draft_p = draft_model.get_probs(context + list(draft_tokens[:i]), token)
            target_p = target_probs[i]

            r = np.random.random()
            acceptance_prob = min(1.0, target_p[token] / (draft_p[token] + 1e-10))

            if r < draft_model.acceptance_rate:
                accepted += 1
                context.append(token)
                total_tokens += 1
            else:
                new_token = np.random.choice(draft_model.vocab_size, p=target_p)
                context.append(new_token)
                total_tokens += 1
                break

        accepted_counts.append(accepted)

        if accepted == num_speculative:
            bonus_probs = target_model.get_probs(context)
            bonus_token = np.random.choice(draft_model.vocab_size, p=bonus_probs)
            context.append(bonus_token)
            total_tokens += 1

    sequential_cost = total_tokens * target_cost
    return {
        "total_tokens": total_tokens,
        "speculative_cost": total_cost,
        "sequential_cost": sequential_cost,
        "speedup": sequential_cost / total_cost if total_cost > 0 else 1.0,
        "avg_accepted": np.mean(accepted_counts),
        "acceptance_rate": np.mean(accepted_counts) / num_speculative,
    }


def compare_speculation_strategies(vocab_size=1000, num_trials=20):
    results = {}

    for name, acceptance_rate, spec_tokens in [
        ("Draft-target (8B->70B)", 0.78, 5),
        ("EAGLE", 0.85, 6),
        ("N-gram", 0.50, 4),
        ("No speculation", 0.0, 0),
    ]:
        if spec_tokens == 0:
            results[name] = {
                "speedup": 1.0,
                "acceptance_rate": 0.0,
                "avg_accepted": 0.0,
            }
            continue

        trial_results = []
        for _ in range(num_trials):
            draft = DraftModel(vocab_size, acceptance_rate=acceptance_rate)
            target = TargetModel(vocab_size)
            context = list(np.random.randint(0, vocab_size, size=10))
            result = speculative_decode(draft, target, context, num_speculative=spec_tokens)
            trial_results.append(result)

        results[name] = {
            "speedup": np.mean([r["speedup"] for r in trial_results]),
            "acceptance_rate": np.mean([r["acceptance_rate"] for r in trial_results]),
            "avg_accepted": np.mean([r["avg_accepted"] for r in trial_results]),
        }

    return results
```

### Passo 6: Perfilador de memória de KV Cache

Calcule os requisitos de memória de KV cache para configurações reais de modelos.

```python
MODEL_CONFIGS = {
    "Llama-3-8B": {
        "num_layers": 32, "num_kv_heads": 8, "head_dim": 128,
        "model_params_b": 8, "gqa": True,
    },
    "Llama-3-70B": {
        "num_layers": 80, "num_kv_heads": 8, "head_dim": 128,
        "model_params_b": 70, "gqa": True,
    },
    "Llama-3-405B": {
        "num_layers": 126, "num_kv_heads": 8, "head_dim": 128,
        "model_params_b": 405, "gqa": True,
    },
    "Mistral-7B": {
        "num_layers": 32, "num_kv_heads": 8, "head_dim": 128,
        "model_params_b": 7, "gqa": True,
    },
    "GPT-4-est": {
        "num_layers": 120, "num_kv_heads": 96, "head_dim": 128,
        "model_params_b": 1800, "gqa": False,
    },
}


def kv_cache_memory(config, seq_len, dtype_bytes=2):
    per_token = 2 * config["num_layers"] * config["num_kv_heads"] * config["head_dim"] * dtype_bytes
    total = per_token * seq_len
    return {
        "per_token_bytes": per_token,
        "per_token_kb": per_token / 1024,
        "total_bytes": total,
        "total_mb": total / (1024 ** 2),
        "total_gb": total / (1024 ** 3),
    }


def memory_budget(config, gpu_memory_gb, model_dtype_bytes=2, kv_dtype_bytes=2):
    model_memory_gb = config["model_params_b"] * 1e9 * model_dtype_bytes / (1024 ** 3)
    overhead_gb = gpu_memory_gb * 0.1
    available_for_kv = gpu_memory_gb - model_memory_gb - overhead_gb

    if available_for_kv <= 0:
        return {"error": "Model does not fit in GPU memory", "model_memory_gb": model_memory_gb}

    per_token = 2 * config["num_layers"] * config["num_kv_heads"] * config["head_dim"] * kv_dtype_bytes
    max_tokens = int(available_for_kv * (1024 ** 3) / per_token)

    return {
        "gpu_memory_gb": gpu_memory_gb,
        "model_memory_gb": round(model_memory_gb, 1),
        "overhead_gb": round(overhead_gb, 1),
        "available_for_kv_gb": round(available_for_kv, 1),
        "max_total_tokens": max_tokens,
        "max_users_at_2k": max_tokens // 2048,
        "max_users_at_4k": max_tokens // 4096,
        "max_users_at_32k": max_tokens // 32768,
    }
```

## Use na prática

Com vLLM:

```python
from vllm import LLM, SamplingParams

llm = LLM(
    model="meta-llama/Meta-Llama-3-70B-Instruct",
    tensor_parallel_size=4,
    enable_prefix_caching=True,
    max_model_len=8192,
    gpu_memory_utilization=0.9,
)

params = SamplingParams(temperature=0.7, max_tokens=256)
outputs = llm.generate(["Explain inference optimization in one paragraph."], params)
```

Com SGLang para prefix caching + saída estruturada:

```python
import sglang as sgl

@sgl.function
def classify(s, text):
    s += sgl.system("You are a classifier. Output JSON only.")
    s += sgl.user(f"Classify this text: {text}")
    s += sgl.assistant(sgl.gen("result", regex=r'\{"label": "(positive|negative|neutral)"\}'))

runtime = sgl.Runtime(model_path="meta-llama/Meta-Llama-3-70B-Instruct", tp_size=4)
sgl.set_default_backend(runtime)

results = classify.run_batch([
    {"text": "This product is amazing!"},
    {"text": "Terrible experience."},
    {"text": "It was okay I guess."},
])
```

Com TensorRT-LLM:

```python
import tensorrt_llm
from tensorrt_llm.runtime import ModelRunner

runner = ModelRunner.from_dir("./llama-70b-trt-engine/", rank=0)

outputs = runner.generate(
    batch_input_ids=[tokenizer.encode("Explain KV caching.")],
    max_new_tokens=256,
    temperature=0.7,
)
```

## Entregue

Esta lição produz:
- `outputs/skill-inference-optimization.md` -- uma skill para diagnosticar e otimizar o serviço de inferência de LLM

## Exercícios

1. Modifique o perfilador de KV cache para comparar quantização de KV cache FP16 vs FP8 vs INT4. Para o Llama 3 70B em contexto 4K, calcule o máximo de usuários concorrentes para cada um em 4xA100-80GB. A quantização de KV para INT4 deve aproximadamente quadruplicar a capacidade de usuários.

2. Estenda o simulador de continuous batching para rastrear a utilização de GPU (fração de slots do lote preenchidos por passo). Plote a utilização ao longo do tempo para batching estático e contínuo com 50 requisições cujos comprimentos de saída seguem uma distribuição de Pareto (shape=1.5, scale=20). O continuous batching deve manter >80% de utilização.

3. Implemente uma versão de grouped-query attention (GQA) do KV cache onde `num_kv_heads < num_query_heads`. O Llama 3 70B usa 64 cabeças de query, mas apenas 8 cabeças de KV. Calcule a economia de memória em relação à atenção multi-cabeça completa (redução de 8x no tamanho do KV cache).

4. Construa um prefix cache que usa remoção LRU. Defina max_entries como 500 e gere 1.000 requisições onde 60% compartilham um de 5 prefixos comuns. Meça a taxa de acerto (hit rate) e compare com cache ilimitado. Com boa política de remoção, a taxa de acerto deve permanecer acima de 55%.

5. Estenda o simulador de decodificação especulativa para implementar especulação baseada em árvore (estilo EAGLE-2). Em vez de uma única cadeia de K tokens rascunho, gere uma árvore de candidatos (ex.: 2 ramificações em cada um de 3 níveis = 8 candidatos folha). Compare o total de tokens aceitos por rodada de verificação vs especulação linear.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|----------------|----------------------|
| Prefill | "Processar o prompt" | Calcular atenção sobre todos os tokens de entrada em paralelo -- limitado por computação porque a multiplicação de matrizes completa mantém os núcleos da GPU ocupados |
| Decode | "Gerar tokens" | Produzir um token por forward pass, lendo os pesos completos do modelo a cada vez -- limitado por memória porque a computação termina antes de os próximos pesos chegarem |
| KV cache | "Fazer cache de estados de atenção" | Armazenar as projeções key e value para todos os tokens anteriores para que não sejam recalculadas a cada passo de decode -- troca memória por computação |
| Continuous batching | "Batching dinâmico" | Inserir novas requisições no lote em execução assim que qualquer requisição termina, avaliado a cada iteração de decode em vez de esperar pelo lote inteiro |
| PagedAttention | "Memória virtual para KV cache" | Alocar KV cache em páginas de tamanho fixo em vez de blocos contíguos, eliminando fragmentação de memória e habilitando copy-on-write para prefixos compartilhados |
| Decodificação especulativa | "Rascunhar e verificar" | Usar um modelo rascunho rápido para propor múltiplos tokens e então verificá-los todos em um forward pass do modelo alvo -- matematicamente exato, aceleração de 2-3x |
| EAGLE | "Decodificação autoespeculativa" | Uma variante de decodificação especulativa que treina uma cabeça leve nos próprios estados ocultos do modelo alvo, alcançando taxas de aceitação maiores que um modelo rascunho separado |
| Prefix caching | "Reutilizar KV do prompt de sistema" | Armazenar entradas de KV cache calculadas para prefixos comuns (prompts de sistema, exemplos few-shot) e reutilizá-las entre requisições para pular prefill redundante |
| Razão ops:byte | "Intensidade aritmética" | A razão entre operações de computação e bytes lidos da memória -- determina se uma carga de trabalho é limitada por computação (razão alta) ou por memória (razão baixa) |
| Tempo até o primeiro token | "TTFT" | Latência desde o recebimento de uma requisição até a produção do primeiro token de saída -- dominada pelo tempo de prefill para prompts longos |

## Leitura adicional

- Kwon et al., "Efficient Memory Management for Large Language Model Serving with PagedAttention" (2023) -- o artigo do vLLM que introduziu gerenciamento paginado de KV cache, agora o padrão da indústria para serviço de inferência
- Leviathan et al., "Fast Inference from Transformers via Speculative Decoding" (2023) -- o artigo fundamental provando que a especulação draft-verify produz distribuições exatas do modelo alvo enquanto alcança aceleração de 2-3x
- Li et al., "EAGLE: Speculative Sampling Requires Rethinking Feature Uncertainty" (2024) -- alcança taxas de aceitação maiores treinando uma cabeça nas próprias features do modelo alvo em vez de usar um modelo rascunho separado
- Zheng et al., "SGLang: Efficient Execution of Structured Language Model Programs" (2024) -- introduz RadixAttention para prefix caching e um modelo de programação para programas LLM com múltiplas chamadas
- Williams et al., "Roofline: An Insightful Visual Performance Model for Multicore Architectures" (2009) -- o artigo original de roofline que formalizou o framework ops:byte para raciocinar sobre gargalos de computação vs memória
