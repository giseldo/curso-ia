# Segmentação de Instâncias — Mask R-CNN

> Adicione um pequeno ramo de máscara a um detector Faster R-CNN e você tem segmentação de instâncias. A parte difícil é o RoIAlign, e ele é mais difícil do que parece.

**Tipo:** Construção + Aprendizado
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 06 (YOLO), Fase 4 Lição 07 (U-Net)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Traçar a arquitetura da Mask R-CNN ponta a ponta: backbone, FPN, RPN, RoIAlign, cabeça de caixa, cabeça de máscara
- Implementar RoIAlign do zero e explicar por que RoIPool não é mais usado
- Usar o modelo pré-treinado `maskrcnn_resnet50_fpn_v2` do torchvision para máscaras de instância em qualidade de produção e ler seu formato de saída corretamente
- Fazer fine-tuning de Mask R-CNN em um pequeno dataset customizado substituindo as cabeças de caixa e máscara e mantendo o backbone congelado

## O problema

A segmentação semântica dá uma máscara por classe. A segmentação de instâncias dá uma máscara por objeto, mesmo quando dois objetos compartilham uma classe. Contar indivíduos, rastrear entre quadros e medir coisas (a caixa delimitadora de cada tijolo em uma parede, cada célula em uma imagem de microscópio) exigem segmentação de instâncias.

A Mask R-CNN (He et al., 2017) resolveu isso reformulando a segmentação de instâncias como detecção-mais-uma-máscara. O design era tão limpo que pelos cinco anos seguintes quase todo artigo de segmentação de instâncias foi uma variante da Mask R-CNN, e a implementação do torchvision continua sendo o padrão de produção para datasets pequenos a médios.

O problema difícil de engenharia é a amostragem: como recortar uma região de características de tamanho fixo a partir de uma caixa proposta cujos cantos não se alinham com limites de pixels? Errar isso custa décimos de ponto de mAP em toda parte. RoIAlign é a resposta.

## O conceito

### A arquitetura

```mermaid
flowchart LR
    IMG["Entrada"] --> BB["Backbone<br/>ResNet"]
    BB --> FPN["Feature<br/>Pyramid Network"]
    FPN --> RPN["Region<br/>Proposal<br/>Network"]
    FPN --> RA["RoIAlign"]
    RPN -->|"top-K propostas"| RA
    RA --> BH["Cabeça de caixa<br/>(classe + refino)"]
    RA --> MH["Cabeça de máscara<br/>(conv 14x14)"]
    BH --> NMS["NMS"]
    MH --> NMS
    NMS --> OUT["caixas +<br/>classes + máscaras"]

    style BB fill:#dbeafe,stroke:#2563eb
    style FPN fill:#fef3c7,stroke:#d97706
    style RPN fill:#fecaca,stroke:#dc2626
    style OUT fill:#dcfce7,stroke:#16a34a
```

Cinco peças para entender:

1. **Backbone** — ResNet-50 ou ResNet-101 treinada no ImageNet. Produz uma hierarquia de mapas de características nos strides 4, 8, 16, 32.
2. **FPN (Feature Pyramid Network)** — conexões top-down + laterais que dão a cada nível C canais de características semanticamente ricas. A detecção consulta o nível da FPN correspondente ao tamanho do objeto.
3. **RPN (Region Proposal Network)** — uma pequena cabeça convolucional que, em cada posição de âncora, prevê "há um objeto aqui?" e "como refino a caixa?". Produz ~1.000 propostas por imagem.
4. **RoIAlign** — amostra um recorte de características de tamanho fixo (ex.: 7x7) de qualquer caixa em qualquer nível da FPN. Amostragem bilinear, sem quantização.
5. **Cabeças** — cabeça de caixa de duas camadas que refina a caixa e escolhe uma classe, mais uma pequena cabeça convolucional que emite uma máscara binária `28x28` para cada proposta.

### Por que RoIAlign, e não RoIPool

A Fast R-CNN original usava RoIPool, que divide uma caixa proposta em uma grade, pega a característica máxima em cada célula e arredonda todas as coordenadas para inteiros. Esse arredondamento desalinha o mapa de características das coordenadas de pixel de entrada em até um pixel inteiro do mapa de características — pequeno em uma imagem 224x224, catastrófico quando o mapa de características tem stride 32.

```
RoIPool:
  caixa (34.7, 51.3, 98.2, 142.9)
  arredonda -> (34, 51, 98, 142)
  divide grade -> arredonda cada borda de célula
  desalinhamento se acumula a cada passo

RoIAlign:
  caixa (34.7, 51.3, 98.2, 142.9)
  amostra em coordenadas float exatas usando interpolação bilinear
  sem arredondamento em nenhum lugar
```

O RoIAlign eleva o mask AP em 3-4 pontos no COCO de graça. Todo detector que se importa com localização agora o usa — YOLOv7 seg, RT-DETR, Mask2Former igualmente.

### A RPN em um parágrafo

Em cada posição de um mapa de características, coloque K caixas-âncora de diferentes tamanhos e formatos. Preveja uma pontuação de objectness para cada âncora e um deslocamento de regressão para transformar a âncora em uma caixa mais ajustada. Mantenha as ~1.000 melhores caixas por pontuação, aplique NMS com IoU 0.7 e entregue as sobreviventes às cabeças. A RPN é treinada com sua própria mini-perda — a mesma estrutura da perda do YOLO da Lição 6, apenas com duas classes (objeto / não objeto).

### A cabeça de máscara

Para cada proposta (após o RoIAlign), a cabeça de máscara é uma FCN minúscula: quatro convs 3x3, uma deconv 2x, uma conv 1x1 final que produz `num_classes` canais de saída na resolução `28x28`. Apenas o canal correspondente à classe prevista é mantido; os outros são ignorados. Isso desacopla a previsão da máscara da classificação.

Amplie a máscara 28x28 para o tamanho original em pixels da proposta para produzir a máscara binária final.

### Perdas

A Mask R-CNN tem cinco perdas somadas:

```math
L = L_{\text{rpn\_cls}} + L_{\text{rpn\_box}} + L_{\text{box\_cls}} + L_{\text{box\_reg}} + L_{\text{mask}}
```

- `L_rpn_cls`, `L_rpn_box` — objectness + regressão de caixa para as propostas da RPN.
- `L_box_cls` — cross-entropy sobre (C+1) classes (incluindo fundo) no classificador da cabeça.
- `L_box_reg` — smooth L1 no refinamento de caixa da cabeça.
- `L_mask` — binary cross-entropy por pixel na saída de máscara 28x28.

Cada perda tem seu próprio peso padrão; a implementação do torchvision os expõe como argumentos do construtor.

### Formato de saída

`torchvision.models.detection.maskrcnn_resnet50_fpn_v2` retorna uma lista de dicionários, um por imagem:

```
{
    "boxes":  (N, 4) em coordenadas de pixel (x1, y1, x2, y2),
    "labels": (N,) IDs de classe, 0 = fundo então índices começam em 1,
    "scores": (N,) pontuações de confiança,
    "masks":  (N, 1, H, W) máscaras float em [0, 1] — aplique limiar 0.5 para binária,
}
```

A máscara já está na resolução total da imagem. A saída 28x28 da cabeça já foi ampliada internamente.

```figure
cv3-roialign-sampling
```

## Construa na prática

### Passo 1: RoIAlign do zero

Este é o único componente da Mask R-CNN que é mais simples de entender em código do que em prosa.

```python
import torch
import torch.nn.functional as F

def roi_align_single(feature, box, output_size=7, spatial_scale=1 / 16.0):
    """
    feature: (C, H, W) mapa de características de uma única imagem
    box: (x1, y1, x2, y2) em coordenadas de pixel da imagem original
    output_size: lado da grade de saída (7 para cabeça de caixa, 14 para cabeça de máscara)
    spatial_scale: recíproco do stride do mapa de características
    """
    C, H, W = feature.shape
    x1, y1, x2, y2 = [c * spatial_scale - 0.5 for c in box]
    bin_w = (x2 - x1) / output_size
    bin_h = (y2 - y1) / output_size

    grid_y = torch.linspace(y1 + bin_h / 2, y2 - bin_h / 2, output_size)
    grid_x = torch.linspace(x1 + bin_w / 2, x2 - bin_w / 2, output_size)
    yy, xx = torch.meshgrid(grid_y, grid_x, indexing="ij")

    gx = 2 * (xx + 0.5) / W - 1
    gy = 2 * (yy + 0.5) / H - 1
    grid = torch.stack([gx, gy], dim=-1).unsqueeze(0)
    sampled = F.grid_sample(feature.unsqueeze(0), grid, mode="bilinear",
                            align_corners=False)
    return sampled.squeeze(0)
```

Cada número está em uma posição amostrada bilinearmente. Sem arredondamento, sem quantização, sem gradientes perdidos.

### Passo 2: Comparar com o RoIAlign do torchvision

```python
from torchvision.ops import roi_align

feature = torch.randn(1, 16, 50, 50)
boxes = torch.tensor([[0, 10, 20, 100, 90]], dtype=torch.float32)  # (batch_idx, x1, y1, x2, y2)

ours = roi_align_single(feature[0], boxes[0, 1:].tolist(), output_size=7, spatial_scale=1/4)
theirs = roi_align(feature, boxes, output_size=(7, 7), spatial_scale=1/4, sampling_ratio=1, aligned=True)[0]

print(f"shape ours:   {tuple(ours.shape)}")
print(f"shape theirs: {tuple(theirs.shape)}")
print(f"max|diff|:    {(ours - theirs).abs().max().item():.3e}")
```

Com `sampling_ratio=1` e `aligned=True`, os dois coincidem dentro de `1e-5`.

### Passo 3: Carregar uma Mask R-CNN pré-treinada

```python
import torch
from torchvision.models.detection import maskrcnn_resnet50_fpn_v2, MaskRCNN_ResNet50_FPN_V2_Weights

model = maskrcnn_resnet50_fpn_v2(weights=MaskRCNN_ResNet50_FPN_V2_Weights.DEFAULT)
model.eval()
print(f"params: {sum(p.numel() for p in model.parameters()):,}")
print(f"classes (including background): {len(model.roi_heads.box_predictor.cls_score.out_features * [0])}")
```

46M de parâmetros, 91 classes (COCO). A primeira classe (id 0) é fundo; tudo o que o modelo realmente detecta começa no id 1.

### Passo 4: Executar inferência

```python
with torch.no_grad():
    x = torch.randn(3, 400, 600)
    predictions = model([x])
p = predictions[0]
print(f"boxes:  {tuple(p['boxes'].shape)}")
print(f"labels: {tuple(p['labels'].shape)}")
print(f"scores: {tuple(p['scores'].shape)}")
print(f"masks:  {tuple(p['masks'].shape)}")
```

O tensor de máscara tem formato `(N, 1, H, W)`. Aplique limiar 0.5 para obter uma máscara binária por objeto:

```python
binary_masks = (p['masks'] > 0.5).squeeze(1)  # (N, H, W) booleano
```

### Passo 5: Trocar as cabeças para uma contagem de classes customizada

A receita comum de fine-tuning: reutilize o backbone, a FPN e a RPN; substitua as duas cabeças classificadoras.

```python
from torchvision.models.detection.faster_rcnn import FastRCNNPredictor
from torchvision.models.detection.mask_rcnn import MaskRCNNPredictor

def build_custom_maskrcnn(num_classes):
    model = maskrcnn_resnet50_fpn_v2(weights=MaskRCNN_ResNet50_FPN_V2_Weights.DEFAULT)
    in_features = model.roi_heads.box_predictor.cls_score.in_features
    model.roi_heads.box_predictor = FastRCNNPredictor(in_features, num_classes)
    in_features_mask = model.roi_heads.mask_predictor.conv5_mask.in_channels
    hidden_layer = 256
    model.roi_heads.mask_predictor = MaskRCNNPredictor(in_features_mask, hidden_layer, num_classes)
    return model

custom = build_custom_maskrcnn(num_classes=5)
print(f"custom cls_score.out_features: {custom.roi_heads.box_predictor.cls_score.out_features}")
```

`num_classes` precisa incluir a classe de fundo, então um dataset com 4 classes de objetos usa `num_classes=5`.

### Passo 6: Congelar o que não precisa de treino

Em datasets pequenos, congele o backbone e a FPN. Apenas o objectness + regressão da RPN e as duas cabeças aprendem.

```python
def freeze_backbone_and_fpn(model):
    # A Mask R-CNN do torchvision empacota a FPN dentro de `model.backbone` (como
    # `model.backbone.fpn`), então iterar `model.backbone.parameters()` cobre
    # tanto as camadas de características ResNet quanto as convs laterais/de saída da FPN.
    for p in model.backbone.parameters():
        p.requires_grad = False
    return model

custom = freeze_backbone_and_fpn(custom)
trainable = sum(p.numel() for p in custom.parameters() if p.requires_grad)
print(f"trainable after freeze: {trainable:,}")
```

Em datasets de 500 imagens, essa é a diferença entre convergência e overfitting.

## Use na prática

O laço completo de treinamento para Mask R-CNN no torchvision tem 40 linhas e não muda significativamente entre tarefas — troque os datasets e rode.

```python
def train_step(model, images, targets, optimizer):
    model.train()
    loss_dict = model(images, targets)
    losses = sum(loss for loss in loss_dict.values())
    optimizer.zero_grad()
    losses.backward()
    optimizer.step()
    return {k: v.item() for k, v in loss_dict.items()}
```

A lista `targets` deve ter dicionários por imagem com `boxes`, `labels` e `masks` (como tensores binários `(num_instances, H, W)`). O modelo retorna um dicionário de cinco perdas durante o treino e uma lista de previsões durante a avaliação, chaveado por `model.training`.

O avaliador `pycocotools` produz mAP@IoU=0.5:0.95 tanto para caixas quanto para máscaras; você precisa de ambos os números para saber se a cabeça de caixa ou a cabeça de máscara é o gargalo.

## Entregue

Esta lição produz:

- `outputs/prompt-instance-vs-semantic-router.md` — um prompt que faz três perguntas e escolhe instância vs semântica vs panóptica mais o modelo exato para começar.
- `outputs/skill-mask-rcnn-head-swapper.md` — uma skill que gera as 10 linhas de código para trocar cabeças em qualquer modelo de detecção do torchvision, dado o novo `num_classes`.

## Exercícios

1. **(Fácil)** Verifique seu RoIAlign contra `torchvision.ops.roi_align` em 100 caixas aleatórias. Relate a diferença absoluta máxima. Também rode RoIPool (comportamento pré-2017) e mostre que ele diverge em ~1-2 pixels do mapa de características em caixas perto da borda.
2. **(Médio)** Faça fine-tuning de `maskrcnn_resnet50_fpn_v2` em um dataset customizado de 50 imagens (quaisquer duas classes: balões, peixes, buracos, logotipos). Congele o backbone, treine por 20 épocas e relate o mask AP@0.5.
3. **(Difícil)** Substitua a cabeça de máscara da Mask R-CNN por uma que prevê em 56x56 em vez de 28x28. Meça o mAP@IoU=0.75 antes e depois. Explique por que o ganho (ou falta dele) corresponde ao trade-off esperado entre precisão de borda e memória.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Mask R-CNN | "Detecção mais máscaras" | Faster R-CNN + uma pequena cabeça FCN que prevê uma máscara 28x28 por proposta por classe |
| FPN | "Pirâmide de características" | Conexões top-down + laterais que dão a cada nível de stride C canais de características semanticamente ricas |
| RPN | "Propositor de regiões" | Uma pequena cabeça convolucional que produz ~1.000 propostas objeto/não-objeto por imagem |
| RoIAlign | "Recorte sem arredondamento" | Amostra bilinearmente uma grade de características de tamanho fixo a partir de qualquer caixa em coordenadas float |
| RoIPool | "Recorte pré-2017" | Mesmo propósito do RoIAlign, mas arredonda coordenadas da caixa; obsoleto |
| Mask AP | "mAP de instância" | Precisão média computada com IoU de máscara em vez de IoU de caixa; a métrica COCO de segmentação de instâncias |
| Cabeça de máscara binária | "Máscara por classe" | Prevê uma máscara binária por classe para cada proposta; apenas o canal da classe prevista é mantido |
| Classe de fundo | "Classe 0" | A classe coringa "nenhum objeto"; índices para classes reais começam em 1 |

## Leitura complementar

- [Mask R-CNN (He et al., 2017)](https://arxiv.org/abs/1703.06870) — o artigo; a seção 3 sobre RoIAlign é a leitura crítica
- [FPN: Feature Pyramid Networks (Lin et al., 2017)](https://arxiv.org/abs/1612.03144) — o artigo da FPN; todo detector moderno a utiliza
- [torchvision Mask R-CNN tutorial](https://pytorch.org/tutorials/intermediate/torchvision_tutorial.html) — a referência para o laço de fine-tuning
- [Detectron2 model zoo](https://github.com/facebookresearch/detectron2/blob/main/MODEL_ZOO.md) — implementações de produção com pesos treinados para quase toda variante de detecção e segmentação
