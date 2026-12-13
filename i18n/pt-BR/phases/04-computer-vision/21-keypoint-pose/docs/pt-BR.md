# Detecção de Pontos-Chave e Estimativa de Pose

> Uma pose é um conjunto de pontos-chave ordenados. Um detector de pontos-chave é um regressor de mapas de calor (heatmaps). Todo o resto é contabilidade.

**Tipo:** Construir
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 06 (Detecção), Fase 4 Lição 07 (U-Net)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Distinguir estimativa de pose top-down e bottom-up e enunciar quando cada uma é usada
- Regredir mapas de calor para K pontos-chave com um alvo Gaussiano por ponto-chave e extrair coordenadas na inferência
- Explicar Part Affinity Fields (PAFs) e como pipelines bottom-up associam pontos-chave em instâncias
- Usar MediaPipe Pose ou MMPose para estimativa de pose em produção e compreender seu formato de saída

## O problema

Tarefas de pontos-chave (keypoints) se escondem sob muitos nomes: pose humana (17 articulações do corpo), marcos faciais (68 ou 478 pontos), mão (21 pontos), pose animal, pose de objetos robóticos, marcos anatômicos médicos. Cada uma delas compartilha a mesma estrutura: detectar K pontos discretos em um objeto e emitir suas coordenadas (x, y).

A estimativa de pose é a base de captura de movimento, aplicativos de fitness, análise esportiva, controle por gestos, animação, provadores em RA e preensão robótica. O caso 2D é maduro; a pose 3D (estimar posições de articulações em coordenadas do mundo a partir de uma única câmera) é a fronteira atual de pesquisa.

A questão de engenharia é escala. Pose de uma única pessoa em uma única imagem é um problema de 20ms. Pose multipessoa em uma multidão a 30 fps é um problema diferente com arquiteturas diferentes.

## O conceito

### Top-down vs bottom-up

```mermaid
flowchart LR
    subgraph TD["Top-down pipeline"]
        A1["Detect person boxes"] --> A2["Crop each box"]
        A2 --> A3["Per-box keypoint model<br/>(HRNet, ViTPose)"]
    end
    subgraph BU["Bottom-up pipeline"]
        B1["One pass over image"] --> B2["All keypoint heatmaps<br/>+ association field"]
        B2 --> B3["Group keypoints into<br/>instances (greedy matching)"]
    end

    style TD fill:#dbeafe,stroke:#2563eb
    style BU fill:#fef3c7,stroke:#d97706
```

- **Top-down** — detecta as pessoas primeiro, depois executa um modelo de pontos-chave por pessoa em cada recorte. Maior acurácia; escala linearmente com o número de pessoas.
- **Bottom-up** — um passo forward prevê todos os pontos-chave mais um campo de associação; depois os agrupa. Tempo constante independentemente do tamanho da multidão.

Top-down (HRNet, ViTPose) é o líder de acurácia; bottom-up (OpenPose, HigherHRNet) é o líder de throughput para cenas lotadas.

### Regressão de mapa de calor (Heatmap)

Em vez de regredir `(x, y)` diretamente, preveja um mapa de calor `H x W` por ponto-chave com uma mancha Gaussiana centrada na localização verdadeira.

```math
\text{target}[k, y, x] = \exp\left(-\frac{(x - \mathit{cx}_k)^2 + (y - \mathit{cy}_k)^2}{2 \sigma^2}\right)
```

Na inferência, o argmax de cada mapa de calor é a localização prevista do ponto-chave.

Por que mapas de calor funcionam melhor que regressão direta: a estrutura espacial da rede (mapa de features convolucional) se alinha naturalmente com a saída espacial. Alvos Gaussianos também regularizam — um pequeno erro de localização produz uma perda pequena, não zero.

### Localização subpixel

O argmax fornece coordenadas inteiras. Para precisão subpixel, refine ajustando uma parábola ao argmax e seus vizinhos, ou desloque o argmax na direção do vizinho mais alto com `dx = 0.25 * (heatmap[y, x+1] - heatmap[y, x-1])` e o mesmo para `dy`, como faz o código.

### Part Affinity Fields (PAFs)

O truque do OpenPose para associação bottom-up. Para cada par de pontos-chave conectados (ex.: ombro esquerdo ao cotovelo esquerdo), preveja um campo de 2 canais que codifica o vetor unitário apontando de um para o outro. Para associar um ombro ao seu cotovelo, integre o PAF ao longo da linha que conecta pares candidatos; o par com a maior integral é correspondido.

```text
Para cada conexão (membro):
  Canais PAF: 2 (vetor unitário x, y)
  Integral de linha: soma sobre pontos amostrados de (PAF . direção_da_linha)
  Maior integral = correspondência mais forte
```

Elegante e escala para tamanhos arbitrários de multidão sem recortes por pessoa.

### Pontos-chave do COCO

O dataset padrão de pose corporal: 17 pontos-chave por pessoa, PCK (Percentage of Correct Keypoints) e OKS (Object Keypoint Similarity) como métricas. OKS é o análogo de pontos-chave do IoU e é o que o COCO mAP@OKS reporta.

### 2D vs 3D

- **Pose 2D** — coordenadas de imagem; resolvida com qualidade de produção (MediaPipe, HRNet, ViTPose).
- **Pose 3D** — coordenadas do mundo / câmera; ainda pesquisa ativa. Abordagens comuns:
  - Elevar predições 2D para 3D com um pequeno MLP (VideoPose3D).
  - Regressão 3D direta a partir da imagem (PyMAF, MHFormer).
  - Configurações multivisão (CMU Panoptic) para verdade de base.

```figure
cv3-pose-heatmap
```

## Construa na prática

### Passo 1: Alvo de mapa de calor Gaussiano

```python
import numpy as np
import torch

def gaussian_heatmap(size, cx, cy, sigma=2.0):
    yy, xx = np.meshgrid(np.arange(size), np.arange(size), indexing="ij")
    return np.exp(-((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * sigma ** 2)).astype(np.float32)

hm = gaussian_heatmap(64, 32, 32, sigma=2.0)
print(f"peak: {hm.max():.3f} at ({hm.argmax() % 64}, {hm.argmax() // 64})")
```

Mapas de calor por ponto-chave empilhados ao longo de um eixo de canais fornecem o tensor alvo completo.

### Passo 2: Mini cabeça de pontos-chave

Um modelo estilo U-Net que gera K canais de mapa de calor.

```python
import torch.nn as nn
import torch.nn.functional as F

class TinyKeypointNet(nn.Module):
    def __init__(self, num_keypoints=4, base=16):
        super().__init__()
        self.down1 = nn.Sequential(nn.Conv2d(3, base, 3, 2, 1), nn.ReLU(inplace=True))
        self.down2 = nn.Sequential(nn.Conv2d(base, base * 2, 3, 2, 1), nn.ReLU(inplace=True))
        self.mid = nn.Sequential(nn.Conv2d(base * 2, base * 2, 3, 1, 1), nn.ReLU(inplace=True))
        self.up1 = nn.ConvTranspose2d(base * 2, base, 2, 2)
        self.up2 = nn.ConvTranspose2d(base, num_keypoints, 2, 2)

    def forward(self, x):
        h1 = self.down1(x)
        h2 = self.down2(h1)
        h3 = self.mid(h2)
        u1 = self.up1(h3)
        return self.up2(u1)
```

Entrada `(N, 3, H, W)`, saída `(N, K, H, W)`. A perda é o MSE por pixel contra alvos Gaussianos.

### Passo 3: Inferência — extrair coordenadas de pontos-chave

```python
def heatmap_to_coords(heatmaps):
    """
    heatmaps: (N, K, H, W)
    returns:  (N, K, 2) coordenadas em ponto flutuante em pixels da imagem
    """
    N, K, H, W = heatmaps.shape
    hm = heatmaps.reshape(N, K, -1)
    idx = hm.argmax(dim=-1)
    ys = (idx // W).float()
    xs = (idx % W).float()
    return torch.stack([xs, ys], dim=-1)

coords = heatmap_to_coords(torch.randn(2, 4, 32, 32))
print(f"coords: {coords.shape}")  # (2, 4, 2)
```

Uma linha na inferência. Para refinamento subpixel, interpole ao redor do argmax.

### Passo 4: Dataset sintético de pontos-chave

Simples: desenhe quatro pontos em uma tela branca e aprenda a prevê-los.

```python
def make_synthetic_sample(size=64):
    img = np.ones((3, size, size), dtype=np.float32)
    rng = np.random.default_rng()
    kps = rng.integers(8, size - 8, size=(4, 2))
    for cx, cy in kps:
        img[:, cy - 2:cy + 2, cx - 2:cx + 2] = 0.0
    hms = np.stack([gaussian_heatmap(size, cx, cy) for cx, cy in kps])
    return img, hms, kps
```

Fácil o suficiente para um modelo minúsculo aprender em um minuto.

### Passo 5: Treinamento

```python
model = TinyKeypointNet(num_keypoints=4)
opt = torch.optim.Adam(model.parameters(), lr=3e-3)

for step in range(200):
    batch = [make_synthetic_sample() for _ in range(16)]
    imgs = torch.from_numpy(np.stack([b[0] for b in batch]))
    hms = torch.from_numpy(np.stack([b[1] for b in batch]))
    pred = model(imgs)
    # Faz upsample da predição para a resolução completa
    pred = F.interpolate(pred, size=hms.shape[-2:], mode="bilinear", align_corners=False)
    loss = F.mse_loss(pred, hms)
    opt.zero_grad(); loss.backward(); opt.step()
```

## Use na prática

- **MediaPipe Pose** — estimador de pose em produção do Google; entrega runtimes WebGL + mobile com latência abaixo de 10ms.
- **MMPose** (OpenMMLab) — base de código de pesquisa abrangente; toda arquitetura SOTA com pesos pré-treinados.
- **YOLOv8-pose** — pose multipessoa em tempo real mais rápida com um único passo forward.
- **transformers HumanDPT / PoseAnything** — abordagens visão-linguagem mais novas para pose de vocabulário aberto (qualquer objeto, qualquer conjunto de pontos-chave).

## Entregue

Esta lição produz:

- `outputs/prompt-pose-stack-picker.md` — um prompt que escolhe entre MediaPipe / YOLOv8-pose / HRNet / ViTPose dados latência, tamanho da multidão e necessidade 2D vs 3D.
- `outputs/skill-heatmap-to-coords.md` — uma skill que escreve a rotina subpixel de mapa de calor para coordenadas usada por todo modelo de pose em produção.

## Exercícios

1. **(Fácil)** Treine o modelo mínimo de pontos-chave no dataset sintético de 4 pontos. Reporte o erro L2 médio entre pontos-chave previstos e verdadeiros após 200 passos.
2. **(Médio)** Adicione refinamento subpixel: dada a posição do argmax, ajuste uma parábola 1D ao longo de x e y a partir dos pixels vizinhos. Reporte o ganho de acurácia vs argmax inteiro.
3. **(Difícil)** Construa um dataset sintético de 2 pessoas em que cada imagem mostra duas instâncias do padrão de 4 pontos-chave. Treine um pipeline bottom-up com PAFs que prevejam qual ponto-chave pertence a qual instância e avalie o OKS.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Ponto-chave (Keypoint) | "Um marco" | Um ponto ordenado específico em um objeto (articulação, canto, feição) |
| Pose | "O esqueleto" | Um conjunto ordenado de pontos-chave pertencentes a uma instância |
| Top-down | "Detectar e depois pose" | Pipeline em dois estágios: detector de pessoas + modelo de pontos-chave por recorte; maior acurácia |
| Bottom-up | "Pose primeiro, agrupar depois" | Predição de todos os pontos-chave em passo único + agrupamento; tempo constante no tamanho da multidão |
| Mapa de calor (Heatmap) | "Alvo Gaussiano" | Tensor H x W por ponto-chave com pico na localização verdadeira; o alvo de regressão preferido |
| PAF | "Part Affinity Field" | Campo vetorial unitário de 2 canais codificando direções de membros; usado para agrupar pontos-chave em instâncias |
| OKS | "IoU de pontos-chave" | Object Keypoint Similarity; a métrica do COCO para pose |
| HRNet | "High-Resolution Net" | A arquitetura top-down dominante de pontos-chave; preserva features de alta resolução de ponta a ponta |

## Leitura complementar

- [OpenPose (Cao et al., 2017)](https://arxiv.org/abs/1812.08008) — bottom-up com PAFs; ainda o melhor texto explicativo da abordagem
- [HRNet (Sun et al., 2019)](https://arxiv.org/abs/1902.09212) — a arquitetura de referência top-down
- [ViTPose (Xu et al., 2022)](https://arxiv.org/abs/2204.12484) — ViT simples como backbone de pose; SOTA atual em muitos benchmarks
- [MediaPipe Pose](https://developers.google.com/mediapipe/solutions/vision/pose_landmarker) — pose em tempo real de produção; a stack implantada mais rápida em 2026
