# Visão em Tempo Real — Implantação na Borda (Edge)

> A inferência na borda é a disciplina de fazer um modelo com 90% de acurácia rodar a 30 fps em um dispositivo com 2 GB de RAM. Cada ponto percentual de acurácia é negociado em troca de milissegundos de latência.

**Tipo:** Aprender + Construir
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 04 (Classificação de Imagens), Fase 10 Lição 11 (Quantização)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Medir a latência de inferência, o pico de memória e o throughput de qualquer modelo PyTorch, e interpretar o trade-off entre FLOPs / parâmetros / latência
- Quantizar um modelo de visão para INT8 usando a quantização pós-treinamento do PyTorch e verificar se a perda de acurácia é < 1%
- Exportar para ONNX e compilar com ONNX Runtime ou TensorRT; nomear as três falhas de exportação mais comuns e suas correções
- Explicar quando escolher MobileNetV3, EfficientNet-Lite, ConvNeXt-Tiny ou MobileViT para uma restrição de borda

## O problema

Um modelo de visão em tempo de treinamento é um monstro de ponto flutuante. 100M de parâmetros, 10 GFLOPs por passo forward, 2 GB de VRAM. Nada disso cabe em um celular, na central multimídia de um carro, em uma câmera industrial ou em um drone. Colocar um sistema de visão em produção significa encaixar as mesmas predições em um orçamento 100x menor.

Três botões fazem a maior parte do trabalho: escolha do modelo (uma arquitetura menor com a mesma receita), quantização (INT8 em vez de FP32) e o runtime de inferência (ONNX Runtime, TensorRT, Core ML, TFLite). Acertar esses três pontos é a diferença entre uma demo que roda em uma estação de trabalho e um produto que roda em um módulo de câmera de US$ 30.

Esta lição estabelece primeiro a disciplina de medição (você não pode otimizar o que não pode medir) e depois percorre os três botões. O objetivo não é aprender todos os runtimes de borda, mas saber quais alavancas existem e como verificar se cada uma faz o que você espera.

## O conceito

### Os três orçamentos

```mermaid
flowchart LR
    M["Model"] --> LAT["Latency<br/>ms per image"]
    M --> MEM["Memory<br/>peak MB"]
    M --> PWR["Power<br/>mJ per inference"]

    LAT --> SHIP["Ship / no-ship<br/>decision"]
    MEM --> SHIP
    PWR --> SHIP

    style LAT fill:#fecaca,stroke:#dc2626
    style MEM fill:#fef3c7,stroke:#d97706
    style PWR fill:#dbeafe,stroke:#2563eb
```

- **Latência**: p50, p95, p99. Reportar apenas o p50 (ou a média) esconde o comportamento de cauda que importa em sistemas de tempo real.
- **Pico de memória**: o máximo que o dispositivo já vê, não a média em regime estacionário. Importa porque erros de OOM (falta de memória) são fatais em alvos embarcados.
- **Potência / energia**: milijoules por inferência em um dispositivo alimentado por bateria. Frequentemente aproximado pela utilização de CPU/GPU * tempo.

Uma tabela de (modelo, latência, memória, acurácia) é o que fundamenta uma decisão de implantação na borda. Cada célula é medida no dispositivo de destino, não na estação de trabalho.

### Disciplina de medição

Três regras que todo perfilamento de borda deve seguir:

1. **Aqueça (warm up)** o modelo com 5 a 10 passos forward fictícios antes de medir. Caches frios e compilação JIT produzem primeiros números não representativos.
2. **Sincronize** cargas de trabalho na GPU com `torch.cuda.synchronize()` antes e depois do bloco cronometrado. Sem isso, você mede o despacho do kernel, não a execução do kernel.
3. **Fixe os tamanhos de entrada** na resolução de produção. A latência em 224x224 não é a latência em 512x512.

### FLOPs como proxy

FLOPs (operações de ponto flutuante por inferência) é um proxy barato e independente de dispositivo para a latência. Útil para comparar arquiteturas, enganoso como tempo absoluto de relógio. Um modelo com 10% mais FLOPs pode ser 2x mais rápido na prática porque usa operações amigáveis ao hardware (convoluções depthwise compilam bem, convoluções grandes 7x7 não).

Regra: use FLOPs para busca de arquitetura, use latência no dispositivo para decisões de implantação.

### Quantização em um parágrafo

Substitua pesos e ativações FP32 por INT8. O tamanho do modelo cai 4x, a largura de banda de memória cai 4x e a computação cai de 2 a 4x em hardwares que possuem kernels INT8 (todo SoC móvel moderno, toda GPU NVIDIA com Tensor Cores). A perda de acurácia em tarefas de visão é tipicamente de 0,1 a 1 ponto percentual com quantização estática pós-treinamento.

Tipos:

- **Dinâmica** — quantiza pesos para INT8, ativações calculadas em FP. Fácil, pequeno ganho de velocidade.
- **Estática (pós-treinamento)** — quantiza pesos + calibra intervalos de ativação em um pequeno conjunto de calibração. Muito mais rápida que a dinâmica.
- **Treinamento consciente de quantização (QAT)** — simula a quantização durante o treinamento para que o modelo aprenda a lidar com ela. Melhor acurácia, precisa de dados rotulados.

Para visão, a quantização estática pós-treinamento entrega 95% do benefício com 5% do esforço. Use QAT apenas quando a perda de acurácia do PTQ for inaceitável.

### Poda (Pruning) e destilação

- **Pruning** — remove pesos pouco importantes (baseado em magnitude) ou canais (estruturado). Funciona bem em modelos superparametrizados; menos útil em arquiteturas já compactas.
- **Destilação** — treina um aluno pequeno para imitar os logits de um professor grande. Frequentemente recupera a maior parte da acurácia perdida ao encolher o modelo. Padrão para modelos de borda em produção.

### Os runtimes de inferência

- **PyTorch eager** — lento, não é para implantação. Use apenas para desenvolvimento.
- **TorchScript** — legado. Substituído por `torch.compile` e exportação ONNX.
- **ONNX Runtime** — o runtime neutro. CPU, CUDA, CoreML, TensorRT e OpenVINO possuem provedores ONNX. Comece por aqui.
- **TensorRT** — o compilador da NVIDIA. Melhor latência em GPUs NVIDIA (estação de trabalho e Jetson). Integra-se ao ONNX Runtime ou funciona de forma independente.
- **Core ML** — o runtime da Apple para iOS/macOS. Precisa de `.mlmodel` ou `.mlpackage`.
- **TFLite** — o runtime do Google para Android/ARM. Precisa de `.tflite`.
- **OpenVINO** — o runtime da Intel para CPU/VPU. Precisa de `.xml` + `.bin`.

Na prática: exporte PyTorch -> ONNX -> escolha o runtime para o alvo. ONNX é a língua franca.

### Seletor de arquitetura para borda

| Orçamento | Modelo | Por quê |
|-----------|--------|---------|
| < 3M params | MobileNetV3-Small | Compila em qualquer lugar, boa linha de base |
| 3-10M | EfficientNet-Lite-B0 | Melhor acurácia por parâmetro no TFLite |
| 10-20M | ConvNeXt-Tiny | Melhor acurácia por parâmetro, amigável à CPU |
| 20-30M | MobileViT-S ou EfficientViT | Transformer com acurácia de ImageNet |
| 30-80M | Swin-V2-Tiny | Se a stack suportar window attention |

Quantize todos esses para INT8, a menos que tenha um motivo específico para não fazê-lo.

```figure
cnn-param-count
```

## Construa na prática

### Passo 1: Medir a latência corretamente

```python
import time
import torch

def measure_latency(model, input_shape, device="cpu", warmup=10, iters=50):
    model = model.to(device).eval()
    x = torch.randn(input_shape, device=device)
    with torch.no_grad():
        for _ in range(warmup):
            model(x)
        if device == "cuda":
            torch.cuda.synchronize()
        times = []
        for _ in range(iters):
            if device == "cuda":
                torch.cuda.synchronize()
            t0 = time.perf_counter()
            model(x)
            if device == "cuda":
                torch.cuda.synchronize()
            times.append((time.perf_counter() - t0) * 1000)
    times.sort()
    return {
        "p50_ms": times[len(times) // 2],
        "p95_ms": times[int(len(times) * 0.95)],
        "p99_ms": times[int(len(times) * 0.99)],
        "mean_ms": sum(times) / len(times),
    }
```

Aqueça, sincronize, use `time.perf_counter()`. Reporte percentis, não apenas a média.

### Passo 2: Contagem de parâmetros e FLOPs

```python
def parameter_count(model):
    return sum(p.numel() for p in model.parameters())

def flops_estimate(model, input_shape):
    """
    Contagem aproximada de FLOPs para um modelo apenas com conv/linear. Para produção use `fvcore` ou `ptflops`.
    """
    total = 0
    def conv_hook(m, inp, out):
        nonlocal total
        c_out, c_in, kh, kw = m.weight.shape
        h, w = out.shape[-2:]
        total += 2 * c_in * c_out * kh * kw * h * w
    def linear_hook(m, inp, out):
        nonlocal total
        total += 2 * m.in_features * m.out_features
    hooks = []
    for m in model.modules():
        if isinstance(m, torch.nn.Conv2d):
            hooks.append(m.register_forward_hook(conv_hook))
        elif isinstance(m, torch.nn.Linear):
            hooks.append(m.register_forward_hook(linear_hook))
    model.eval()
    with torch.no_grad():
        model(torch.randn(input_shape))
    for h in hooks:
        h.remove()
    return total
```

Para projetos reais use `fvcore.nn.FlopCountAnalysis` ou `ptflops`; eles lidam corretamente com todos os tipos de módulo.

### Passo 3: Quantização estática pós-treinamento

```python
def quantise_ptq(model, calibration_loader, backend="x86"):
    import torch.ao.quantization as tq
    model = model.eval().cpu()
    model.qconfig = tq.get_default_qconfig(backend)
    tq.prepare(model, inplace=True)
    with torch.no_grad():
        for x, _ in calibration_loader:
            model(x)
    tq.convert(model, inplace=True)
    return model
```

Três passos: configurar, preparar (inserir observadores), calibrar com dados reais e converter (fundir + quantizar). Exige que o modelo seja fundido (`Conv -> BN -> ReLU` -> `ConvBnReLU`), o que `torch.ao.quantization.fuse_modules` faz.

### Passo 4: Exportar para ONNX

```python
def export_onnx(model, sample_input, path="model.onnx"):
    model = model.eval()
    torch.onnx.export(
        model,
        sample_input,
        path,
        input_names=["input"],
        output_names=["output"],
        dynamic_axes={"input": {0: "batch"}, "output": {0: "batch"}},
        opset_version=17,
    )
    return path
```

`opset_version=17` é o padrão seguro em 2026. `dynamic_axes` permite rodar o modelo ONNX com tamanho de batch arbitrário.

### Passo 5: Fazer benchmark e comparar regimes

```python
import torch.nn as nn
from torchvision.models import mobilenet_v3_small

def compare_regimes():
    model = mobilenet_v3_small(weights=None, num_classes=10)
    params = parameter_count(model)
    flops = flops_estimate(model, (1, 3, 224, 224))
    lat_fp32 = measure_latency(model, (1, 3, 224, 224), device="cpu")
    print(f"FP32 MobileNetV3-Small: {params:,} params  {flops/1e9:.2f} GFLOPs  "
          f"p50={lat_fp32['p50_ms']:.2f}ms  p95={lat_fp32['p95_ms']:.2f}ms")
```

Rode a mesma função para `resnet50`, `efficientnet_v2_s` e `convnext_tiny` e você terá a tabela comparativa necessária para uma decisão de implantação.

## Use na prática

Stacks de produção convergem para um de três caminhos:

- **Web / serverless**: PyTorch -> ONNX -> ONNX Runtime (provedor CPU ou CUDA). Mais fácil, bom o suficiente para a maioria.
- **Borda NVIDIA (Jetson, servidor GPU)**: PyTorch -> ONNX -> TensorRT. Melhor latência, maior esforço de engenharia.
- **Mobile**: PyTorch -> ONNX -> Core ML (iOS) ou TFLite (Android). Quantize antes de exportar.

Para medição, `torch-tb-profiler`, `nvprof` / `nsys` e Instruments no macOS fornecem detalhamentos camada por camada. `benchmark_app` (OpenVINO) e `trtexec` (TensorRT) fornecem números independentes via CLI.

## Entregue

Esta lição produz:

- `outputs/prompt-edge-deployment-planner.md` — um prompt que escolhe backbone, estratégia de quantização e runtime dados o dispositivo de destino e o SLA de latência.
- `outputs/skill-latency-profiler.md` — uma skill que escreve um script completo de benchmark de latência com aquecimento, sincronização, percentis e rastreamento de memória.

## Exercícios

1. **(Fácil)** Meça a latência p50 para `resnet18`, `mobilenet_v3_small`, `efficientnet_v2_s` e `convnext_tiny` em 224x224 na CPU. Reporte a tabela e identifique qual arquitetura tem a melhor acurácia por ms.
2. **(Médio)** Aplique quantização estática pós-treinamento ao `mobilenet_v3_small`. Reporte a latência FP32 vs INT8 e a perda de acurácia em um subconjunto retido do CIFAR-10 ou similar.
3. **(Difícil)** Exporte `convnext_tiny` para ONNX, rode-o através do `onnxruntime` com o `CPUExecutionProvider` e compare a latência com a linha de base eager do PyTorch. Identifique a primeira camada em que o ONNX Runtime é mais rápido e explique por quê.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Latência | "Quão rápido" | Tempo da entrada à saída; percentis p50/p95/p99, não média |
| FLOPs | "Tamanho do modelo" | Operações de ponto flutuante por passo forward; proxy aproximado do custo computacional |
| Quantização INT8 | "8 bits" | Substituir pesos/ativações FP32 por inteiros de 8 bits; ~4x menor, 2-4x mais rápido |
| PTQ | "Quantização pós-treinamento" | Quantizar um modelo treinado sem retreinar; fácil, geralmente suficiente |
| QAT | "Treinamento consciente de quantização" | Simular quantização durante o treinamento; melhor acurácia, exige dados rotulados |
| ONNX | "O formato neutro" | Formato de intercâmbio de modelos suportado por todo runtime de inferência convencional |
| TensorRT | "Compilador da NVIDIA" | Compila ONNX em um motor otimizado para GPUs NVIDIA |
| Destilação | "Professor -> aluno" | Treinar um modelo pequeno para imitar os logits de um modelo grande; recupera a maior parte da acurácia perdida |

## Leitura complementar

- [EfficientNet (Tan & Le, 2019)](https://arxiv.org/abs/1905.11946) — escalonamento composto para arquiteturas eficientes
- [MobileNetV3 (Howard et al., 2019)](https://arxiv.org/abs/1905.02244) — arquitetura mobile-first com h-swish e squeeze-excite
- [Accelerating Inference Up to 6x Faster in PyTorch with Torch-TensorRT (NVIDIA)](https://developer.nvidia.com/blog/accelerating-inference-up-to-6x-faster-in-pytorch-with-torch-tensorrt/) — como realmente obter os números de throughput do artigo
- [ONNX Runtime docs](https://onnxruntime.ai/docs/) — quantização, otimização de grafo, seleção de provedor
