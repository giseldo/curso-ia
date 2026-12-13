# Compreensão de Vídeo — Modelagem Temporal

> Um vídeo é uma sequência de imagens mais a física que as conecta. Todo modelo de vídeo trata o tempo como um eixo extra (conv 3D), uma sequência sobre a qual prestar atenção (transformer) ou uma característica para extrair uma vez e agregar (2D+pool).

**Tipo:** Aprendizado + Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 03 (CNNs), Fase 4 Lição 04 (Classificação de Imagens)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Distinguir as três principais abordagens de modelagem de vídeo (2D+pool, conv 3D, transformer espaço-temporal) e prever seus trade-offs de custo e acurácia
- Implementar amostragem de quadros, pooling temporal e uma linha de base classificadora 2D+pool em PyTorch
- Explicar por que os kernels 3D "inflados" do I3D transferem bem a partir de pesos do ImageNet e o que uma conv fatorada (2+1)D faz de diferente
- Ler os datasets e métricas padrão de reconhecimento de ações: Kinetics-400/600, UCF101, Something-Something V2; acurácia top-1 em nível de clipe e de vídeo

## O problema

Um vídeo de 30 segundos a 30 fps são 900 imagens. Ingenuamente, classificação de vídeo é classificação de imagens executada 900 vezes seguida de algum tipo de agregação. Isso funciona quando a ação é visível em quase todo quadro (esportes, culinária, vídeos de exercícios) e falha feio quando a ação é definida pelo próprio movimento: "empurrar algo da esquerda para a direita" parece dois objetos parados em cada quadro isolado.

A pergunta central para toda arquitetura de vídeo é: quando a estrutura temporal é modelada, e como? A resposta dirige todo o resto — custo computacional, estratégia de pré-treinamento, se você pode reutilizar pesos do ImageNet, em quais datasets o modelo treina.

Esta lição é deliberadamente mais curta que as lições de imagem estática. O maquinário central de imagem já está no lugar, e a compreensão de vídeo trata principalmente da história temporal: amostrar, modelar e agregar.

## O conceito

### As três famílias arquiteturais

```mermaid
flowchart LR
    V["Clipe de vídeo<br/>(T quadros)"] --> A1["2D + pool<br/>roda CNN 2D por quadro,<br/>faz média no tempo"]
    V --> A2["Conv 3D<br/>convolui sobre<br/>T x H x W"]
    V --> A3["Transformer<br/>espaço-temporal<br/>atenção sobre<br/>tokens (t, h, w)"]

    A1 --> C["Logits"]
    A2 --> C
    A3 --> C

    style A1 fill:#dbeafe,stroke:#2563eb
    style A2 fill:#fef3c7,stroke:#d97706
    style A3 fill:#dcfce7,stroke:#16a34a
```

### 2D + pool

Pegue uma CNN 2D (ResNet, EfficientNet, ViT). Rode-a independentemente em cada quadro amostrado. Faça a média (ou max-pool, ou attention-pool) dos embeddings por quadro. Alimente o vetor agregado a um classificador.

Prós:
- Pré-treinamento no ImageNet se transfere diretamente.
- Mais simples de implementar.
- Barato: T quadros * custo de inferência de uma imagem.

Contras:
- Não consegue modelar movimento. Ação = agregado de aparências.
- Pooling temporal é invariante à ordem; "abrir porta" e "fechar porta" parecem iguais.

Quando usar: tarefas dominadas por aparência, transfer learning em datasets pequenos de vídeo, linhas de base iniciais.

### Convoluções 3D

Substitua kernels 2D (H, W) por kernels 3D (T, H, W). A rede convolui tanto sobre espaço quanto sobre tempo. Família inicial: C3D, I3D, SlowFast.

Truque do I3D: pegue um modelo 2D pré-treinado no ImageNet e "infle" cada kernel 2D copiando-o ao longo de um novo eixo de tempo. Uma conv 2D 3x3 vira uma conv 3D 3x3x3. Isso dá ao modelo 3D pesos pré-treinados fortes em vez de treinar do zero.

Prós:
- Modela movimento diretamente.
- A inflação do I3D dá transfer learning de graça.

Contras:
- Cerca de 3x os FLOPs da rede 2D rodada quadro a quadro, porque cada kernel 3x3 vira 3x3x3.
- Kernels temporais são pequenos; movimento de longo alcance precisa de uma pirâmide ou abordagem de fluxo duplo.

Quando usar: reconhecimento de ações onde o movimento é o sinal (Something-Something V2, Kinetics com classes pesadas em movimento).

### Transformers espaço-temporais

Tokenize o vídeo em uma grade de patches espaço-temporais e preste atenção entre todos eles. TimeSformer, ViViT, Video Swin, VideoMAE.

Padrões de atenção que importam:
- **Conjunta (Joint)** — uma grande atenção sobre (t, h, w). Quadrática em `T*H*W`; cara.
- **Dividida (Divided)** — duas atenções por bloco: uma sobre o tempo, uma sobre o espaço. Escala quase linear.
- **Fatorada (Factorised)** — atenção no tempo alterna com atenção no espaço entre blocos.

Prós:
- Acurácia estado da arte em todo grande benchmark.
- Transfere de transformers de imagem (ViT) via inflação de patches.
- Suporta vídeo de contexto longo via atenção esparsa.

Contras:
- Faminto por computação.
- Exige escolha cuidadosa do padrão de atenção ou o tempo de execução explode.

Quando usar: datasets grandes, compreensão de vídeo de alta fidelidade, tarefas multimodais vídeo+texto.

### Amostragem de quadros

Um clipe de 10 segundos a 30 fps tem 300 quadros; alimentar todos os 300 a qualquer modelo é desperdício. Estratégias padrão:

- **Amostragem uniforme** — escolhe T quadros espaçados igualmente ao longo do clipe. Padrão para 2D+pool.
- **Amostragem densa** — janela contígua aleatória de T quadros. Comum para convs 3D porque movimento exige quadros vizinhos.
- **Multi-clipe** — amostra múltiplas janelas de T quadros do mesmo vídeo, classifica cada uma, faz a média das previsões no momento do teste.

T geralmente é 8, 16, 32 ou 64. T maior = mais sinal temporal com mais computação.

### Avaliação

Dois níveis:
- **Acurácia em nível de clipe** — modelo vê um clipe de T quadros, relata top-k.
- **Acurácia em nível de vídeo** — média das previsões em nível de clipe entre múltiplos clipes por vídeo; maior e mais estável.

Sempre relate ambas. Um modelo que marca 78% clipe / 82% vídeo está dependendo fortemente de média em tempo de teste; um que marca 80% / 81% é mais robusto por clipe.

### Datasets que você vai encontrar

- **Kinetics-400 / 600 / 700** — o dataset de ações de propósito geral. 400 mil clipes; URLs do YouTube (muitas agora mortas).
- **Something-Something V2** — ações definidas por movimento ("movendo X da esquerda para a direita"). Não pode ser resolvido por 2D+pool.
- **UCF-101**, **HMDB-51** — mais antigos, menores, ainda relatados.
- **AVA** — *localização* de ações no espaço e no tempo; mais difícil que classificação.

```figure
v4-video-temporal
```

## Construa na prática

### Passo 1: Amostrador de quadros

Amostradores uniforme e denso que funcionam em uma lista de quadros (ou em um tensor de vídeo).

```python
import numpy as np

def sample_uniform(num_frames_total, T):
    if num_frames_total <= T:
        return list(range(num_frames_total)) + [num_frames_total - 1] * (T - num_frames_total)
    step = num_frames_total / T
    return [int(i * step) for i in range(T)]


def sample_dense(num_frames_total, T, rng=None):
    rng = rng or np.random.default_rng()
    if num_frames_total <= T:
        return list(range(num_frames_total)) + [num_frames_total - 1] * (T - num_frames_total)
    start = int(rng.integers(0, num_frames_total - T + 1))
    return list(range(start, start + T))
```

Ambos retornam `T` índices que você usa para fatiar o tensor de vídeo.

### Passo 2: Uma linha de base 2D+pool

Rode uma ResNet-18 2D sobre cada quadro, faça average-pool das características e classifique.

```python
import torch
import torch.nn as nn
from torchvision.models import resnet18, ResNet18_Weights

class FramePool(nn.Module):
    def __init__(self, num_classes=400, pretrained=True):
        super().__init__()
        weights = ResNet18_Weights.IMAGENET1K_V1 if pretrained else None
        backbone = resnet18(weights=weights)
        self.features = nn.Sequential(*(list(backbone.children())[:-1]))  # global avg pool mantido
        self.head = nn.Linear(512, num_classes)

    def forward(self, x):
        # x: (N, T, 3, H, W)
        N, T = x.shape[:2]
        x = x.view(N * T, *x.shape[2:])
        feats = self.features(x).view(N, T, -1)
        pooled = feats.mean(dim=1)
        return self.head(pooled)

model = FramePool(num_classes=10)
x = torch.randn(2, 8, 3, 224, 224)
print(f"output: {model(x).shape}")
print(f"params: {sum(p.numel() for p in model.parameters()):,}")
```

Onze milhões de parâmetros, pré-treinado no ImageNet, roda por quadro, faz média, classifica. Essa linha de base frequentemente fica a 5-10 pontos de modelos 3D completos em tarefas dominadas por aparência — às vezes melhor, porque reutiliza um backbone mais forte do ImageNet.

### Passo 3: Uma conv 3D inflada estilo I3D

Transforme uma única conv 2D em uma conv 3D repetindo pesos ao longo de um novo eixo de tempo.

```python
def inflate_2d_to_3d(conv2d, time_kernel=3):
    out_c, in_c, kh, kw = conv2d.weight.shape
    weight_3d = conv2d.weight.data.unsqueeze(2)  # (out, in, 1, kh, kw)
    weight_3d = weight_3d.repeat(1, 1, time_kernel, 1, 1) / time_kernel
    conv3d = nn.Conv3d(in_c, out_c, kernel_size=(time_kernel, kh, kw),
                        padding=(time_kernel // 2, conv2d.padding[0], conv2d.padding[1]),
                        stride=(1, conv2d.stride[0], conv2d.stride[1]),
                        bias=False)
    conv3d.weight.data = weight_3d
    return conv3d

conv2d = nn.Conv2d(3, 64, kernel_size=3, padding=1, bias=False)
conv3d = inflate_2d_to_3d(conv2d, time_kernel=3)
print(f"2D weight shape:  {tuple(conv2d.weight.shape)}")
print(f"3D weight shape:  {tuple(conv3d.weight.shape)}")
x = torch.randn(1, 3, 8, 56, 56)
print(f"3D output shape:  {tuple(conv3d(x).shape)}")
```

A divisão por `time_kernel` mantém as magnitudes das ativações aproximadamente constantes — importante para não quebrar as estatísticas de batch-norm na primeira passada.

### Passo 4: Conv fatorada (2+1)D

Divida uma conv 3D em uma conv 2D (espacial) e uma 1D (temporal). Mesmo campo receptivo, menos parâmetros, melhor acurácia em alguns benchmarks.

```python
class Conv2Plus1D(nn.Module):
    def __init__(self, in_c, out_c, kernel_size=3):
        super().__init__()
        mid_c = (in_c * out_c * kernel_size * kernel_size * kernel_size) \
                // (in_c * kernel_size * kernel_size + out_c * kernel_size)
        self.spatial = nn.Conv3d(in_c, mid_c, kernel_size=(1, kernel_size, kernel_size),
                                 padding=(0, kernel_size // 2, kernel_size // 2), bias=False)
        self.bn = nn.BatchNorm3d(mid_c)
        self.act = nn.ReLU(inplace=True)
        self.temporal = nn.Conv3d(mid_c, out_c, kernel_size=(kernel_size, 1, 1),
                                  padding=(kernel_size // 2, 0, 0), bias=False)

    def forward(self, x):
        return self.temporal(self.act(self.bn(self.spatial(x))))

c = Conv2Plus1D(3, 64)
x = torch.randn(1, 3, 8, 56, 56)
print(f"(2+1)D output: {tuple(c(x).shape)}")
```

Uma rede R(2+1)D completa é igual a uma ResNet-18 com cada conv 3x3 substituída por `Conv2Plus1D`.

## Use na prática

Duas bibliotecas cobrem o trabalho de vídeo em produção:

- `torchvision.models.video` — R(2+1)D, MViT, Swin3D com pesos pré-treinados do Kinetics. Mesma API dos modelos de imagem.
- `pytorchvideo` (Meta) — model zoo, data loaders para Kinetics / SSv2 / AVA, transformações padrão.

Para modelos Visão-Linguagem de vídeo (legenda de vídeo, QA de vídeo), use `transformers` (`VideoMAE`, `VideoLLaMA`, `InternVideo`).

## Entregue

Esta lição produz:

- `outputs/prompt-video-architecture-picker.md` — um prompt que escolhe 2D+pool / I3D / (2+1)D / transformer com base em aparência-vs-movimento, tamanho do dataset e orçamento computacional.
- `outputs/skill-frame-sampler-auditor.md` — uma skill que inspeciona o amostrador de um pipeline de vídeo e aponta bugs comuns: índice deslocado por um (off-by-one), amostragem desigual quando `num_frames < T`, falta de recorte que preserva proporção de aspecto, etc.

## Exercícios

1. **(Fácil)** Calcule os FLOPs (aproximados) para `FramePool` com T=8 vs uma ResNet 3D estilo I3D com T=8. Justifique por que 2D+pool é 3-5x mais barato.
2. **(Médio)** Gere um dataset sintético de vídeo: bolas aleatórias se movendo em direções aleatórias, rotuladas pela direção do movimento ("esquerda-para-direita", "direita-para-esquerda", "diagonal-cima"). Treine o `FramePool` nele. Mostre que ele atinge acurácia próxima ao acaso, provando que aparência sozinha é insuficiente para tarefas de movimento.
3. **(Difícil)** Construa uma R(2+1)D-18 substituindo cada Conv2d em uma ResNet-18 por `Conv2Plus1D`. Infle os pesos da primeira conv a partir de uma ResNet-18 pré-treinada no ImageNet. Treine no dataset de movimento do exercício 2 e supere o `FramePool`.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| 2D + pool | "Classificador por quadro" | Roda uma CNN 2D em cada quadro amostrado, faz média das características ao longo do tempo e classifica |
| Convolução 3D | "Kernel espaço-temporal" | Kernel que convolui sobre (T, H, W); consegue modelar movimento nativamente |
| Inflação | "Elevar pesos 2D para 3D" | Inicializar pesos de conv 3D repetindo os pesos de uma conv 2D ao longo do novo eixo de tempo e dividindo por kernel_T para preservar a escala das ativações |
| (2+1)D | "Conv fatorada" | Divide 3D em 2D espacial + 1D temporal; menos parâmetros, não linearidade extra no meio |
| Atenção dividida | "Tempo depois espaço" | Bloco transformer com duas atenções por camada: uma sobre tokens no mesmo quadro, uma sobre tokens na mesma posição |
| Clipe | "Janela de T quadros" | Uma subsequência amostrada de T quadros; a unidade que um modelo de vídeo consome |
| Acurácia clipe vs vídeo | "Duas configurações de avaliação" | Clipe = uma amostra por vídeo, vídeo = média entre múltiplos clipes amostrados |
| Kinetics | "O ImageNet de vídeo" | 400-700 classes de ação, 300 mil+ clipes do YouTube, o corpus padrão de pré-treinamento de vídeo |

## Leitura complementar

- [I3D: Quo Vadis, Action Recognition (Carreira & Zisserman, 2017)](https://arxiv.org/abs/1705.07750) — introduz a inflação e o dataset Kinetics
- [R(2+1)D: A Closer Look at Spatiotemporal Convolutions (Tran et al., 2018)](https://arxiv.org/abs/1711.11248) — conv fatorada, ainda uma forte linha de base
- [TimeSformer: Is Space-Time Attention All You Need? (Bertasius et al., 2021)](https://arxiv.org/abs/2102.05095) — o primeiro transformer de vídeo forte
- [VideoMAE (Tong et al., 2022)](https://arxiv.org/abs/2203.12602) — pré-treinamento com masked autoencoder para vídeo; receita dominante atual de pré-treinamento
