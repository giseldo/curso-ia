# Gradient Checkpointing e Recomposição de Ativações

> Gradient checkpointing é uma técnica de treinamento que economiza memória mantendo apenas algumas ativações intermediárias durante o forward pass e recomputando o restante durante o backpropagation. Nesta lição você o constrói em NumPy, com um modelo de custo e um estimador de memória, e descobre quais segmentos valem a pena recomputar. O backprop guarda cada ativação intermediária. Com 70B parâmetros e contexto de 128K isso dá 3 TB de ativações por rank. O checkpointing troca FLOPs por memória: recompute em vez de salvar. A questão é quais segmentos descartar, e a resposta não é "todos eles".

**Tipo:** Build
**Linguagens:** Python (com numpy, torch opcional)
**Pré-requisitos:** Fase 10 Lição 04 (Pré-treinamento de Mini-GPT), Fase 10 Lição 05 (Escalonamento & Distribuído)
**Tempo:** ~70 minutos

## O problema

Treinar um transformer armazena, para cada camada, as entradas de toda operação que é diferenciada no backward: as entradas da atenção, as projeções Q/K/V, a saída do softmax, as entradas do FFN, as saídas de norm e o fluxo residual. Para uma camada com tamanho oculto `d`, comprimento de sequência `L`, batch `B`, isso é da ordem de `12 * B * L * d` floats por camada.

Para `d=8192, L=8192, B=1`, são cerca de 805M de valores, ou 1,6 GB/camada em BF16. Um modelo de 64 camadas tem cerca de 103 GB de ativações, e isso antes de multiplicar pelo tamanho do microbatch, antes de somar os intermediários do softmax de atenção (`L^2` por cabeça) e antes de considerar cópias parciais de tensor-parallel.

A conta dos dois lados: pesos BF16 mais estado do otimizador podem caber em 80GB, mas as ativações empurram você para fora. Gradient checkpointing (também conhecido como recomputação de ativações) é a correção padrão. Descarte a maioria das ativações; refaça o forward durante o backward para obtê-las de volta. Custo: FLOPs extras. Benefício: a memória cai pela razão entre segmentos de checkpoint e camadas totais.

Feito de forma ingênua, o checkpointing custa cerca de 33% mais FLOPs de forward pass por passo. Bem feito — checkpointing seletivo conforme a "seleção inteligente" de Korthikanti et al. — você economiza 5x de memória com menos de 5% de sobrecarga de FLOPs. E com multiplicações de matrizes em FP8, offload em FSDP e MoE com paralelismo de especialistas isso realmente importa: você não pode pagar nem pela memória nem pela computação desperdiçada.

## O conceito

### O que o Backward Realmente Precisa

`output = layer(input)`. O backward quer `grad_input` e `grad_params`. Para calculá-los ele precisa de:

- `input` (para calcular `grad_params = input.T @ grad_output` para camadas lineares)
- alguns intermediários da derivada da ativação (a derivada de ReLU/GELU/softmax depende do valor da ativação)

O forward pass armazena isso automaticamente no grafo de autograd. Todo `tensor.retain_grad()` e toda operação que precisa de sua entrada retém uma referência.

### Checkpointing Completo Ingênuo

Divida a rede em `N` segmentos. Durante o forward, armazene apenas a *entrada* de cada segmento. Quando o backward precisar de intermediários, reexecute o forward pass do segmento para materializá-los e depois diferencie.

Exemplo: transformer de 32 camadas dividido em 32 segmentos de 1 camada cada.

- Memória: 32 entradas de camada (pequeno) vs 32 * (volume de ativação por camada) (enorme).
- Computação extra: 1 forward extra por segmento, ou seja, ~33% mais FLOPs de forward no total (já que o backward é 2x o forward, o passo completo vira 1 + 1 + 2 = 4 unidades em vez de 1 + 2 = 3).

Esta é a receita original de Chen et al. 2016: um checkpoint a cada `sqrt(L)` camadas para equilibrar memória e computação. Para $L=64$, são 8 checkpoints.

### Checkpointing Seletivo (Korthikanti 2022)

Nem todas as ativações custam o mesmo. A saída do softmax de atenção tem tamanho `B*L*L*heads` e cresce *quadraticamente* com o comprimento da sequência. A ativação oculta do FFN tem tamanho `B*L*4d` e cresce linearmente. Para sequências longas, o softmax domina.

O checkpointing seletivo mantém as ativações baratas de armazenar (projeções lineares, residuais) e recomputa apenas as caras (atenção). Você paga FLOPs mínimos para recomputar, mas economiza a memória $O(L^2)$.

O Megatron-Core implementa isso como recomputação de ativação "seletiva" (`selective`). Usado na maioria das execuções de treinamento de fronteira de 2024+.

### Offload

Alternativa à recomputação: enviar ativações para a RAM da CPU entre o forward e o backward. Requer largura de banda PCIe; benéfico quando a largura de banda ociosa excede o custo da rematerialização. Estratégias mistas são comuns: fazer checkpoint de algumas camadas, fazer offload de outras.

O FSDP2 traz o offload como opção de primeira classe. O offload brilha quando a GPU está gargalada em memória, mas a transferência CPU-GPU tem folga.

### Modelo de Custo de Recomputação

FLOPs por passo com checkpointing ingênuo a cada `k` camadas de `L`:

```
flops_fwd_normal = L * f_layer
flops_bwd_normal = 2 * L * f_layer
flops_total_normal = 3 * L * f_layer

flops_fwd_ckpt = L * f_layer
flops_recompute = L * f_layer  # um forward extra por camada no segmento
flops_bwd_ckpt = 2 * L * f_layer
flops_total_ckpt = 4 * L * f_layer
overhead = 4 / 3 - 1 = 0.33 = 33%
```

Com checkpointing seletivo você recomputa apenas o kernel de atenção, não a camada inteira:

```
flops_recompute_selective = L * f_attention ~= L * f_layer * 0.15
overhead_selective = (3 + 0.15) / 3 - 1 = 0.05 = 5%
```

### Modelo de Economia de Memória

Volume de ativação por camada: `A`. Para `L` camadas, memória total de ativação: `L * A`.

Checkpoint completo (tamanho de segmento 1): armazene apenas `L * input_volume` (~`L * 1/10 A` para um transformer padrão). Economiza ~`9 * L * A * 1/10`.

Checkpoint a cada `k` camadas: armazene `L/k * A` mais o equivalente a `k-1` camadas dentro do segmento ativo.

Em `k = sqrt(L)`, memória e custo de recomputação escalam ambos com `sqrt(L)` — o compromisso ótimo para camadas de custo uniforme.

### Quando Não Fazer Checkpoint

- As camadas mais internas de um estágio de pipeline que já estão em voo. Elas precisam terminar de qualquer jeito.
- A primeira e a última camadas se elas dominarem a computação do estágio (raro em transformers).
- Kernels de atenção que já usam FlashAttention — o Flash já recomputa o softmax rápido, então checkpointing adicional no nível de camada acrescenta pouco em cima.

### Padrões de Implementação

1. **Wrapper de função:** envolva um segmento em `torch.utils.checkpoint.checkpoint(fn, input)`. O PyTorch armazena apenas `input`, recomputa todo o resto no backward.

2. **Baseado em decorador:** marque camadas como passíveis de checkpoint; o treinador decide em tempo de configuração quais segmentos são envolvidos.

3. **Recomputação explícita manual:** escreva a passada backward você mesmo, chamando um `recompute_forward` customizado que duplica o forward com a entrada armazenada.

Todos os três dão o mesmo resultado funcional. Wrappers são o idioma padrão.

### Interação com TP / PP / FP8

- **Tensor parallel:** entradas de checkpoint devem ser reunidas (gathered) ou reespalhadas (rescattered) na recomputação; lide com o custo de comunicação.
- **Pipeline parallel:** padrão típico é fazer checkpoint do forward de cada estágio de pipeline para que microbatches em ordem reversa possam reutilizar a memória de ativação.
- **Recomputação FP8:** históricos de `amax` atualizados durante a recomputação devem coincidir com os do forward original, ou a escala FP8 deriva. A maioria dos frameworks tira um snapshot da escala.

```figure
activation-recompute
```

## Construa na prática

### Passo 1: Um Modelo Didático Com Segmentos

```python
import numpy as np


def linear_forward(x, w, b):
    return x @ w + b


def relu(x):
    return np.maximum(x, 0)


def layer_forward(x, w1, b1, w2, b2):
    h = relu(linear_forward(x, w1, b1))
    return linear_forward(h, w2, b2)


def model_forward(x, params):
    activations = [x]
    h = x
    for w1, b1, w2, b2 in params:
        h = layer_forward(h, w1, b1, w2, b2)
        activations.append(h)
    return h, activations
```

### Passo 2: Backward Ingênuo Precisando de Todas as Ativações

```python
def model_backward(grad_output, activations, params):
    grads = [None] * len(params)
    g = grad_output
    for i in range(len(params) - 1, -1, -1):
        w1, b1, w2, b2 = params[i]
        x_in = activations[i]
        h_pre = linear_forward(x_in, w1, b1)
        h = relu(h_pre)
        gh = g @ w2.T
        gw2 = h.T @ g
        gb2 = g.sum(axis=0)
        g_pre = gh * (h_pre > 0)
        gx = g_pre @ w1.T
        gw1 = x_in.T @ g_pre
        gb1 = g_pre.sum(axis=0)
        grads[i] = (gw1, gb1, gw2, gb2)
        g = gx
    return g, grads
```

### Passo 3: Memória de Checkpoint a Cada k

```python
def model_forward_checkpointed(x, params, k=4):
    saved_inputs = [x]
    h = x
    for i, (w1, b1, w2, b2) in enumerate(params):
        h = layer_forward(h, w1, b1, w2, b2)
        if (i + 1) % k == 0:
            saved_inputs.append(h)
    return h, saved_inputs


def model_backward_checkpointed(grad_output, saved_inputs, params, k=4):
    grads = [None] * len(params)
    g = grad_output
    segments = [(j * k, min((j + 1) * k, len(params))) for j in range(len(saved_inputs))]
    for seg_idx in range(len(saved_inputs) - 1, -1, -1):
        start, end = segments[seg_idx]
        if start >= end:
            continue
        x_in = saved_inputs[seg_idx]
        _, seg_acts = model_forward(x_in, params[start:end])
        g, seg_grads = model_backward(g, seg_acts, params[start:end])
        for j, gr in enumerate(seg_grads):
            grads[start + j] = gr
    return g, grads
```

### Passo 4: Modelo de Custo

```python
def checkpoint_cost(n_layers, segment_size, flops_per_layer=1.0):
    fwd = n_layers * flops_per_layer
    recompute = n_layers * flops_per_layer
    bwd = 2 * n_layers * flops_per_layer
    return {
        "fwd": fwd,
        "recompute": recompute,
        "bwd": bwd,
        "total": fwd + recompute + bwd,
        "overhead_vs_no_ckpt": (fwd + recompute + bwd) / (fwd + bwd) - 1.0,
    }


def selective_checkpoint_cost(n_layers, attention_fraction=0.15,
                              flops_per_layer=1.0):
    fwd = n_layers * flops_per_layer
    recompute = n_layers * attention_fraction * flops_per_layer
    bwd = 2 * n_layers * flops_per_layer
    return {
        "fwd": fwd,
        "recompute": recompute,
        "bwd": bwd,
        "total": fwd + recompute + bwd,
        "overhead_vs_no_ckpt": (fwd + recompute + bwd) / (fwd + bwd) - 1.0,
    }
```

### Passo 5: Estimador de Memória

```python
def activation_memory_mb(n_layers, hidden=8192, seq=8192,
                        batch=1, bytes_per_value=2):
    per_layer = 12 * batch * seq * hidden * bytes_per_value
    return n_layers * per_layer / 1e6


def memory_after_checkpoint(n_layers, segment_size, hidden=8192,
                           seq=8192, batch=1, bytes_per_value=2):
    n_seg = max(1, n_layers // segment_size)
    saved = (n_seg + segment_size) * 1 * batch * seq * hidden * bytes_per_value
    return saved / 1e6
```

### Passo 6: Tamanho Ótimo de Segmento

```python
def optimal_segment(n_layers):
    return int(round(np.sqrt(n_layers)))
```

### Passo 7: Decisão de Checkpoint Seletivo

```python
def should_recompute(layer_type, activation_bytes, recompute_flops_ratio):
    if layer_type == "attention" and activation_bytes > 100 * 1e6:
        return True
    if layer_type == "ffn" and activation_bytes > 500 * 1e6:
        return recompute_flops_ratio < 0.1
    return False
```

## Use na prática

- **torch.utils.checkpoint**: `from torch.utils.checkpoint import checkpoint` — o wrapper canônico no PyTorch. Envolve uma função; armazena apenas entradas, recomputa no backward.
- **Recomputação de ativações do Megatron-Core**: suporta os modos `selective`, `full` e `block`. Padrão em treinamentos de fronteira de 2024+.
- **Offload do FSDP2**: `module.to_empty(device="cpu")` com `offload_policy` no FSDP2 fragmenta ativações para a CPU em vez de recomputar.
- **DeepSpeed ZeRO-Offload**: offload para CPU para estados do otimizador e ativações, complementando o checkpointing.

## Entregue

Esta lição produz `outputs/prompt-activation-recompute-policy.md` — um prompt que recebe a configuração do seu modelo (camadas, hidden, seq, batch) e a memória de GPU disponível e emite uma política de recomputação por camada (none / selective / full / offload).

## Exercícios

1. Verifique a corretude. Execute `model_forward` + `model_backward` (ativações completas) vs `model_forward_checkpointed` + `model_backward_checkpointed` (segmentos). Os gradientes dos parâmetros devem ser idênticos até a precisão de máquina.

2. Varie o tamanho de segmento `k` de 1 até `L`. Trace a sobrecarga de FLOPs e a memória. Encontre o joelho da curva.

3. Implemente o checkpointing seletivo: armazene a entrada do módulo de atenção, mas não seus intermediários. Meça a sobrecarga de FLOPs vs checkpointing de camada completa para um modelo de 32 camadas em seq=8192.

4. Adicione offload. Salve entradas de segmento em um "buffer de CPU" simulado (uma lista separada). Meça a "largura de banda PCIe" como bytes/tempo e encontre o ponto de equilíbrio entre offload e recomputação.

5. Faça o benchmark de um transformer PyTorch real com e sem `torch.utils.checkpoint`. Meça a memória (via `torch.cuda.max_memory_allocated`) e o tempo por passo.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Gradient checkpointing | "Economizar memória refazendo o forward" | Armazena apenas entradas de segmento; recomputa intermediários durante o backward para obter tensores de suporte ao gradiente |
| Recomposição de ativações (Activation recomputation) | "O mesmo que checkpointing" | O nome com sabor de HPC para a mesma técnica |
| Tamanho do segmento (k) | "Quantas camadas por checkpoint" | Número de camadas cujos intermediários são descartados e rematerializados juntos |
| Checkpointing seletivo | "O truque de Korthikanti" | Recomputa apenas ativações caras de armazenar (softmax da atenção); mantém as baratas |
| Checkpointing completo | "A versão ingênua" | Recomputa os intermediários de cada camada em cada segmento |
| Checkpointing por bloco | "Granularidade grossa" | Faz checkpoint de blocos transformer inteiros; maior granularidade |
| Sobrecarga de FLOPs | "O imposto de computação" | FLOPs extras por passo = (FLOPs de recomputação) / (FLOPs fwd + bwd); 33% ingênuo, 5% seletivo |
| Offload de ativações | "Enviar para a CPU" | Move ativações para a RAM da CPU entre forward->backward; alternativa à recomputação |
| Regra da raiz de L (sqrt-L) | "O ótimo clássico" | Para camadas de custo uniforme, o espaçamento ótimo de checkpoint é $\sqrt{L}$ camadas |
| Volume do softmax da atenção | "O problema O(L^2)" | $L^2 \cdot \text{heads} \cdot \text{batch}$ floats; domina a memória de ativação em contextos longos |

## Leitura complementar

- [Chen et al., 2016 -- "Training Deep Nets with Sublinear Memory Cost"](https://arxiv.org/abs/1604.06174) -- o artigo original que formalizou o gradient checkpointing
- [Korthikanti et al., 2022 -- "Reducing Activation Recomputation in Large Transformer Models"](https://arxiv.org/abs/2205.05198) -- recomputação seletiva de ativações e a análise formal de custo
- [Pudipeddi et al., 2020 -- "Training Large Neural Networks with Constant Memory using a New Execution Algorithm"](https://arxiv.org/abs/2002.05645) -- abordagem alternativa de memória constante via rematerialização em modo reverso
- [Ren et al., 2021 -- "ZeRO-Offload: Democratizing Billion-Scale Model Training"](https://arxiv.org/abs/2101.06840) -- offload de ativações em escala
- [PyTorch torch.utils.checkpoint docs](https://pytorch.org/docs/stable/checkpoint.html) -- a API padrão
- [Megatron Bridge activation recomputation documentation](https://docs.nvidia.com/nemo/megatron-bridge/latest/training/activation-recomputation.html) -- modos selective, full e block
