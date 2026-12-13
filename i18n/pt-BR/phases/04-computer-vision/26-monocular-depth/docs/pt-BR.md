# Profundidade Monocular e Estimativa de Geometria

> Um mapa de profundidade é uma imagem de canal único em que cada pixel é uma distância da câmera. Prevê-lo a partir de um único quadro RGB costumava ser impossível sem estéreo ou LiDAR. Em 2026 um encoder ViT congelado mais uma cabeça leve chega a poucos pontos percentuais da verdade de base.

**Tipo:** Construir + Usar
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 14 (ViT), Fase 4 Lição 17 (Visão Autossupervisionada), Fase 4 Lição 07 (U-Net)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Distinguir profundidade relativa e métrica e enunciar qual delas cada modelo de produção (MiDaS, Marigold, Depth Anything V3, ZoeDepth) resolve
- Usar o Depth Anything V3 (backbone DINOv2) para prever profundidade para imagens individuais arbitrárias sem calibração
- Explicar por que a profundidade monocular funciona a partir de uma única imagem (pistas de perspectiva, gradientes de textura, priors aprendidos) e o que ela não consegue recuperar (escala absoluta, geometria ocluída)
- Elevar detecções 2D para pontos 3D usando um mapa de profundidade e intrínsecos de câmera pinhole

## O problema

A profundidade é o eixo ausente na visão computacional 2D. Dado RGB, você sabe onde as coisas aparecem no plano da imagem; você não sabe o quão longe estão. Sensores de profundidade (conjuntos estéreo, LiDAR, time-of-flight) resolvem isso diretamente, mas são caros, frágeis e limitados em alcance.

A estimativa de profundidade monocular — prever profundidade a partir de um único quadro RGB — costumava produzir saídas borradas e pouco confiáveis. Em 2026 grandes encoders pré-treinados mudaram isso: o Depth Anything V3 usa um backbone DINOv2 congelado e produz mapas de profundidade que generalizam entre domínios internos, externos, médicos e de satélite. O Marigold reformula a profundidade como um problema de difusão condicional. O ZoeDepth regride distâncias métricas verdadeiras.

A profundidade também é a ponte entre detecção 2D e compreensão 3D: multiplique os pixels de uma caixa detectada pela profundidade e você eleva o objeto 2D para uma nuvem de pontos 3D. Esse é o núcleo de todo sistema de oclusão em RA, todo pipeline de desvio de obstáculos e todo robô "pegue a xícara".

## O conceito

### Profundidade relativa vs métrica

- **Profundidade relativa** — valores `z` ordenados sem uma unidade do mundo real. "O pixel A está mais próximo que o pixel B, mas a razão das distâncias não está ancorada em metros."
- **Profundidade métrica** — distância absoluta em metros a partir da câmera. Exige que o modelo tenha aprendido a relação estatística entre pistas da imagem e distância real.

MiDaS e Depth Anything V3 produzem profundidade relativa. Marigold produz profundidade relativa. ZoeDepth, UniDepth e Metric3D produzem profundidade métrica. Modelos métricos são sensíveis aos intrínsecos da câmera; modelos relativos não são.

### O padrão encoder-decoder

```mermaid
flowchart LR
    IMG["Image (H x W x 3)"] --> ENC["Frozen ViT encoder<br/>(DINOv2 / DINOv3)"]
    ENC --> FEATS["Dense features<br/>(H/14, W/14, d)"]
    FEATS --> DEC["Depth decoder<br/>(conv upsampler,<br/>DPT-style)"]
    DEC --> DEPTH["Depth map<br/>(H, W, 1)"]

    style ENC fill:#dbeafe,stroke:#2563eb
    style DEC fill:#fef3c7,stroke:#d97706
    style DEPTH fill:#dcfce7,stroke:#16a34a
```

O Depth Anything V3 congela o encoder e treina apenas o decoder estilo DPT. O encoder fornece features ricas; o decoder as interpola de volta à resolução da imagem e regride a profundidade.

### Por que uma única imagem produz profundidade

Uma imagem 2D contém muitas pistas monoculares que se correlacionam com profundidade:

- **Perspectiva** — linhas paralelas em 3D convergem em 2D.
- **Gradiente de textura** — superfícies distantes têm textura menor e mais densa.
- **Ordem de oclusão** — objetos mais próximos ocluem os mais distantes.
- **Constância de tamanho** — objetos conhecidos (carros, humanos) dão escala aproximada.
- **Perspectiva atmosférica** — objetos distantes parecem mais enevoados e azulados em cenas externas.

Um ViT treinado em bilhões de imagens internaliza essas pistas. Com dados suficientes e um backbone forte, a profundidade monocular atinge acurácia razoável sem qualquer supervisão 3D explícita.

### O que a profundidade monocular não consegue fazer

- **Escala métrica absoluta** sem intrínsecos ou um objeto conhecido na cena. A rede pode prever "a xícara está duas vezes mais longe que a colher" sem saber se a xícara está a 1 m ou 10 m de distância.
- **Geometria ocluída** — a parte de trás de uma cadeira não é vista e não pode ser inferida com confiabilidade.
- **Superfícies verdadeiramente sem textura / reflexivas** — espelhos, vidro, paredes uniformes. A rede reporta profundidade plausível, mas errada.

### Depth Anything V3 em 2026

- DINOv2 ViT-L/14 padrão como encoder (congelado).
- Decoder DPT.
- Treinado em pares de imagens com pose de fontes diversas (sem necessidade de supervisão explícita de profundidade além da consistência fotométrica).
- Prevê geometria espacialmente consistente a partir de **um número arbitrário de entradas visuais, com ou sem poses de câmera conhecidas**.
- SOTA em profundidade monocular, geometria de qualquer visão, renderização visual e estimativa de pose de câmera.

Este é o modelo pronto para chamar quando você precisa de profundidade em 2026.

### Marigold — difusão para profundidade

O Marigold (Ke et al., CVPR 2024) reformula a estimativa de profundidade como difusão condicional imagem-para-imagem. Condicionamento: RGB. Alvo: mapa de profundidade. Usa uma U-Net pré-treinada do Stable Diffusion 2 como backbone. Os mapas de profundidade de saída são excepcionalmente nítidos nas bordas dos objetos. Trade-off: inferência mais lenta que modelos feed-forward (10-50 passos de denoising).

### Intrínsecos e a câmera pinhole

Para elevar um pixel `(u, v)` com profundidade `d` para um ponto 3D `(X, Y, Z)` em coordenadas da câmera:

```math
\begin{aligned}
f_x, f_y, c_x, c_y &= \text{intrínsecos da câmera} \\
X &= (u - c_x) \cdot d / f_x \\
Y &= (v - c_y) \cdot d / f_y \\
Z &= d
\end{aligned}
```

Intrínsecos vêm de metadados EXIF, de um padrão de calibração ou de um estimador monocular de intrínsecos (Perspective Fields, UniDepth). Sem intrínsecos, você ainda pode renderizar uma nuvem de pontos assumindo um FOV de 60-70° e um ponto principal no centro da imagem. Isso é utilizável para visualização, não para medição.

### Avaliação

Duas métricas padrão:

- **AbsRel** (erro relativo absoluto): `mean(|d_pred - d_gt| / d_gt)`. Menor é melhor. 0,05-0,1 para modelos de produção.
- **delta < 1.25** (acurácia por limiar): fração de pixels onde `max(d_pred/d_gt, d_gt/d_pred) < 1.25`. Maior é melhor. 0,9+ para SOTA.

Para profundidade relativa (Depth Anything V3, MiDaS), a avaliação usa versões invariantes a escala e deslocamento de ambas as métricas.

```figure
depth-sweep
```

## Construa na prática

### Passo 1: Métricas de profundidade

```python
import torch

def abs_rel_error(pred, target, mask=None):
    if mask is not None:
        pred = pred[mask]
        target = target[mask]
    return (torch.abs(pred - target) / target.clamp(min=1e-6)).mean().item()


def delta_accuracy(pred, target, threshold=1.25, mask=None):
    if mask is not None:
        pred = pred[mask]
        target = target[mask]
    ratio = torch.maximum(pred / target.clamp(min=1e-6), target / pred.clamp(min=1e-6))
    return (ratio < threshold).float().mean().item()
```

Sempre mascare pixels de profundidade inválidos (zero, NaN, saturados) antes da avaliação.

### Passo 2: Alinhamento de escala e deslocamento

Para modelos de profundidade relativa, alinhe a predição à verdade de base antes de calcular as métricas. Ajuste por mínimos quadrados de `a * pred + b = target`:

```python
def align_scale_shift(pred, target, mask=None):
    if mask is not None:
        p = pred[mask]
        t = target[mask]
    else:
        p = pred.flatten()
        t = target.flatten()
    A = torch.stack([p, torch.ones_like(p)], dim=1)
    coeffs, *_ = torch.linalg.lstsq(A, t.unsqueeze(-1))
    a, b = coeffs[:2, 0]
    return a * pred + b
```

Execute `align_scale_shift` antes de `abs_rel_error` ao avaliar MiDaS / Depth Anything.

### Passo 3: Elevar profundidade para uma nuvem de pontos

```python
import numpy as np

def depth_to_point_cloud(depth, intrinsics):
    H, W = depth.shape
    fx, fy, cx, cy = intrinsics
    v, u = np.meshgrid(np.arange(H), np.arange(W), indexing="ij")
    z = depth
    x = (u - cx) * z / fx
    y = (v - cy) * z / fy
    return np.stack([x, y, z], axis=-1)


depth = np.random.uniform(0.5, 4.0, (240, 320))
intr = (320.0, 320.0, 160.0, 120.0)
pc = depth_to_point_cloud(depth, intr)
print(f"point cloud shape: {pc.shape}  (H, W, 3)")
```

Uma função, todas as aplicações elevadas para 3D. Exporte a nuvem de pontos para `.ply` e abra no MeshLab ou CloudCompare.

### Passo 4: Teste rápido (smoke test) com uma cena sintética de profundidade

```python
def synthetic_depth(size=96):
    yy, xx = np.meshgrid(np.arange(size), np.arange(size), indexing="ij")
    # Chão: gradiente linear de perto (topo) para longe (base)
    depth = 1.0 + (yy / size) * 4.0
    # Caixa no meio: mais próxima
    mask = (np.abs(xx - size / 2) < size / 6) & (np.abs(yy - size * 0.6) < size / 6)
    depth[mask] = 2.0
    return depth.astype(np.float32)


gt = torch.from_numpy(synthetic_depth(96))
pred = gt + 0.3 * torch.randn_like(gt)  # predição simulada
aligned = align_scale_shift(pred, gt)
print(f"before align  absRel = {abs_rel_error(pred, gt):.3f}")
print(f"after align   absRel = {abs_rel_error(aligned, gt):.3f}")
```

### Passo 5: Uso do Depth Anything V2 (referência)

```python
import numpy as np
from transformers import pipeline
from PIL import Image

pipe = pipeline(task="depth-estimation", model="depth-anything/Depth-Anything-V2-Large-hf")

image = Image.open("street.jpg").convert("RGB")
out = pipe(image)
depth_np = np.array(out["depth"])
```

Três linhas. `out["depth"]` é uma imagem PIL em escala de cinza; converta para numpy para fazer contas. O Depth Anything 3 (novembro de 2025) não carrega através desse pipeline. Ele vem em seu próprio pacote `depth_anything_3`: `DepthAnything3.from_pretrained("depth-anything/DA3MONO-LARGE")` carrega o modelo monocular relativo, e `model.inference(images).depth` retorna um array de profundidade `[N, H, W]`.

## Use na prática

- **Depth Anything V3** (Meta AI / ByteDance, 2024-2026) — o padrão para profundidade relativa. Modelo com backbone ViT-large mais rápido em produção.
- **Marigold** (ETH, 2024) — maior qualidade visual, inferência lenta.
- **UniDepth** (ETH, 2024) — profundidade métrica com estimativa de intrínsecos da câmera.
- **ZoeDepth** (Intel, 2023) — profundidade métrica; mais antigo, ainda confiável.
- **MiDaS v3.1** — legado, mas estável; boa linha de base para comparação.

Padrão típico de integração:

1. Quadro RGB chega.
2. Modelo de profundidade produz mapa de profundidade.
3. Detector produz caixas.
4. Eleve os centroides das caixas através da profundidade para 3D; funda com nuvem de pontos se disponível.
5. Downstream: oclusão em RA, planejamento de trajetória, estimativa de tamanho de objeto, substituição de estéreo.

Para uso em tempo real, o Depth Anything V2 Small (quantizado em INT8) atinge ~30 fps em uma GPU de consumo a 518x518.

## Entregue

Esta lição produz:

- `outputs/prompt-depth-model-picker.md` — escolhe entre Depth Anything V3, Marigold, UniDepth e MiDaS dados latência, necessidade métrica vs relativa e tipo de cena.
- `outputs/skill-depth-to-pointcloud.md` — uma skill que constrói nuvens de pontos a partir de mapas de profundidade com tratamento correto de intrínsecos e exportação para `.ply`.

## Exercícios

1. **(Fácil)** Execute o Depth Anything V2 em 10 imagens da sua mesa. Salve a profundidade como PNGs em escala de cinza e inspecione. Identifique um objeto cuja profundidade prevista pareça errada e explique por que as pistas monoculares falharam.
2. **(Médio)** Dados RGB + profundidade do Depth Anything V2, eleve para uma nuvem de pontos e renderize com `open3d`. Compare duas cenas (interna / externa) e observe qual parece mais crível.
3. **(Difícil)** Pegue cinco pares de imagens que diferem apenas pela posição de um objeto conhecido (ex.: garrafa movida 30 cm para mais perto). Use o UniDepth para prever profundidade métrica em ambos. Reporte o delta de distância previsto vs os 30 cm verdadeiros.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Profundidade monocular | "Profundidade de imagem única" | Estimativa de profundidade a partir de um único quadro RGB, sem estéreo ou LiDAR |
| Profundidade relativa | "Profundidade ordenada" | Valores z ordenados sem unidades do mundo real |
| Profundidade métrica | "Distância absoluta" | Profundidade em metros; exige calibração ou modelo treinado com supervisão métrica |
| AbsRel | "Erro relativo absoluto" | Média de $\lvert d_{\text{pred}} - d_{\text{gt}} \rvert / d_{\text{gt}}$; métrica padrão de profundidade |
| Acurácia delta | "delta < 1.25" | Fração de pixels com predição dentro de 25% da verdade de base |
| Câmera pinhole | "fx, fy, cx, cy" | O modelo de câmera usado para elevar (u, v, d) para (X, Y, Z) |
| DPT | "Dense Prediction Transformer" | O decoder baseado em conv usado sobre encoders ViT congelados para profundidade |
| Backbone DINOv2 | "O motivo de funcionar" | Features autossupervisionadas que generalizam entre domínios sem rótulos de profundidade |

## Leitura complementar

- [Depth Anything V3 paper page](https://depth-anything.github.io/) — profundidade monocular SOTA com encoder DINOv2
- [Marigold (Ke et al., CVPR 2024)](https://marigoldmonodepth.github.io/) — estimativa de profundidade baseada em difusão
- [UniDepth (Piccinelli et al., 2024)](https://arxiv.org/abs/2403.18913) — profundidade métrica com intrínsecos
- [MiDaS v3.1 (Intel ISL)](https://github.com/isl-org/MiDaS) — a linha de base canônica de profundidade relativa
- [DINOv3 blog post (Meta)](https://ai.meta.com/blog/dinov3-self-supervised-vision-model/) — a família de encoders que eleva a acurácia de profundidade
