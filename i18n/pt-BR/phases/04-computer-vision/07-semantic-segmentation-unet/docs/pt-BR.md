# Segmentação Semântica — U-Net

> Segmentação é classificação em cada pixel. A U-Net faz isso funcionar pareando um codificador que reduz a resolução com um decodificador que a expande e conectando atalhos (skip connections) entre eles.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 03 (CNNs), Fase 4 Lição 04 (Classificação de Imagens)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Distinguir segmentação semântica, de instância e panóptica e escolher a tarefa certa para um dado problema
- Construir uma U-Net do zero em PyTorch com blocos codificadores, um gargalo (bottleneck), um decodificador com convoluções transpostas/upsampling e skip connections
- Implementar cross-entropy pixel a pixel, Dice loss e a perda combinada que é o padrão atual para segmentação médica e industrial
- Ler métricas de IoU e Dice por classe e diagnosticar se uma pontuação ruim vem de revocação em objetos pequenos, precisão de borda ou desbalanceamento de classes

## O problema

Classificação produz um rótulo por imagem. Detecção produz um punhado de caixas por imagem. Segmentação produz um rótulo por pixel. Para uma entrada de tamanho `H x W`, a saída é um tensor de formato `H x W` (semântica) ou `H x W x N_instances` (instância). Isso são milhões de previsões por imagem, não uma.

A estrutura da segmentação é o motivo de ela alimentar quase todo produto de visão de previsão densa: imagens médicas (máscaras de tumor), direção autônoma (estrada, faixa, obstáculo), satélite (contornos de prédios, limites de plantações), análise de documentos (zonas de layout), robótica (regiões agarráveis). Nenhuma dessas tarefas pode ser resolvida colocando uma caixa ao redor do objeto; elas precisam da silhueta exata.

O problema arquitetural é simples de enunciar e não é simples de resolver: você precisa que a rede enxergue o contexto global de uma imagem (que tipo de cena é esta) e o detalhe local de pixel (exatamente qual pixel é estrada vs calçada) simultaneamente. Uma CNN padrão comprime espacialmente para ganhar contexto, o que joga fora o detalhe. A U-Net foi o design que conseguiu ambos.

## O conceito

### Semântica vs instância vs panóptica

```mermaid
flowchart LR
    IN["Imagem de entrada"] --> SEM["Semântica<br/>(pixel → classe)"]
    IN --> INS["Instância<br/>(pixel → id do objeto,<br/>apenas classes de primeiro plano)"]
    IN --> PAN["Panóptica<br/>(todo pixel → classe + id)"]

    style SEM fill:#dbeafe,stroke:#2563eb
    style INS fill:#fef3c7,stroke:#d97706
    style PAN fill:#dcfce7,stroke:#16a34a
```

- **Semântica** diz "este pixel é estrada, aquele pixel é carro". Dois carros lado a lado colapsam em uma única mancha.
- **Instância** diz "este pixel é o carro #3, aquele pixel é o carro #5". Ignora coisas de fundo ("stuff" = céu, estrada, grama).
- **Panóptica** unifica ambas: todo pixel recebe um rótulo de classe, toda instância recebe um id único, fundo e objetos contáveis são ambos segmentados.

Esta lição cobre a semântica. A próxima lição (Mask R-CNN) cobre a de instância.

### O formato da U-Net

```mermaid
flowchart LR
    subgraph ENC["Codificador (contração)"]
        E1["64<br/>H x W"] --> E2["128<br/>H/2 x W/2"]
        E2 --> E3["256<br/>H/4 x W/4"]
        E3 --> E4["512<br/>H/8 x W/8"]
    end
    subgraph BOT["Gargalo"]
        B1["1024<br/>H/16 x W/16"]
    end
    subgraph DEC["Decodificador (expansão)"]
        D4["512<br/>H/8 x W/8"] --> D3["256<br/>H/4 x W/4"]
        D3 --> D2["128<br/>H/2 x W/2"]
        D2 --> D1["64<br/>H x W"]
    end
    E4 --> B1 --> D4
    E1 -. skip .-> D1
    E2 -. skip .-> D2
    E3 -. skip .-> D3
    E4 -. skip .-> D4
    D1 --> OUT["conv 1x1<br/>classes"]

    style ENC fill:#dbeafe,stroke:#2563eb
    style BOT fill:#fef3c7,stroke:#d97706
    style DEC fill:#dcfce7,stroke:#16a34a
```

O codificador reduz a resolução espacial pela metade quatro vezes e dobra os canais. O decodificador faz o inverso: dobra a resolução espacial quatro vezes e reduz os canais pela metade. As skip connections concatenam características correspondentes do codificador com características do decodificador em cada resolução. A conv 1x1 final mapeia `64 -> num_classes` em resolução total.

Por que skip connections são necessárias: o decodificador só viu mapas de características pequenos quando tenta emitir previsões em nível de pixel. Sem os atalhos, ele não consegue localizar bordas com precisão porque essa informação foi comprimida no codificador. As skip connections entregam a ele os mapas de características de alta resolução que o codificador computou na descida.

### Convolução transposta vs upsampling bilinear

O decodificador precisa expandir dimensões espaciais. Duas opções:

- **Convolução transposta** (`nn.ConvTranspose2d`) — upsample aprendível. Padrão histórico da U-Net. Pode produzir artefatos em xadrez se stride e tamanho de kernel não dividirem exatamente.
- **Upsample bilinear + conv 3x3** — upsample suave seguido de uma conv. Menos artefatos, menos parâmetros, hoje o padrão moderno.

Ambas aparecem na prática. Para uma primeira U-Net, bilinear é mais segura.

### Cross-entropy em uma grade de pixels

Para segmentação semântica com $C$ classes, a saída do modelo é `(N, C, H, W)`. O alvo é `(N, H, W)` com IDs inteiros de classe. A cross-entropy é idêntica ao caso de classificação, apenas aplicada em cada posição espacial:

```math
\text{Loss} = \mathop{\mathrm{mean}}\limits_{(n, h, w)} \left[ -\log\left( \mathop{\mathrm{softmax}}(\text{logits}[n, :, h, w])[\text{target}[n, h, w]] \right) \right]
```

`F.cross_entropy` no PyTorch lida com esse formato nativamente. Nenhum reshape necessário.

### Dice loss e por que você precisa dela

A cross-entropy trata todos os pixels igualmente. Isso está errado quando uma classe domina o quadro (imagens médicas: 99% fundo, 1% tumor). A rede pode marcar 99% de acurácia prevendo fundo em toda parte e ainda ser inútil.

A Dice loss resolve isso otimizando diretamente a sobreposição entre a máscara prevista e a verdadeira:

```math
\begin{aligned}
\mathop{\mathrm{Dice}}(p, y) &= \frac{2 \sum (p \cdot y)}{\sum p + \sum y + \epsilon} \\
\text{Dice}_{\text{loss}} &= 1 - \text{Dice}
\end{aligned}
```

onde `p` é o mapa de probabilidade sigmoid/softmax para uma classe e `y` é a máscara binária verdadeira. A perda é zero apenas quando a sobreposição é perfeita. Por ser baseada em razão, o desbalanceamento de classes é irrelevante.

Na prática, use a **perda combinada**:

```math
L = L_{\text{cross\_entropy}} + \lambda \cdot L_{\text{dice}} \qquad (\lambda \approx 1)
```

A cross-entropy dá gradientes estáveis no início do treino; o Dice foca a cauda do treino em realmente casar com o formato da máscara. Essa combinação é o padrão em imagens médicas e difícil de bater em qualquer dataset com desbalanceamento de classes.

### Métricas de avaliação

- **Acurácia de pixel** — porcentagem de pixels previstos corretamente. Barata. Quebrada em dados desbalanceados pelo mesmo motivo da acurácia na classificação.
- **IoU por classe** — interseção sobre união para a máscara de cada classe; média entre classes = mIoU.
- **Dice (F1 em pixels)** — similar ao IoU; $\text{Dice} = 2 \cdot \text{IoU} / (1 + \text{IoU})$. A área médica prefere Dice, a comunidade de direção autônoma prefere IoU; são monotonicamente relacionadas.
- **Boundary F1** — mede quão próximas as bordas previstas estão das bordas verdadeiras, penalizando até pequenos deslocamentos. Importante para tarefas de alta precisão como inspeção de semicondutores.

Relate IoU por classe, não apenas mIoU. Mean IoU esconde uma classe em 15% quando nove outras estão em 85%.

### Trade-off de resolução de entrada

O codificador da U-Net reduz a resolução pela metade quatro vezes, então as skip connections se alinham exatamente apenas quando a entrada é divisível por 16. Outros tamanhos precisam de padding ou do redimensionamento no bloco de subida (Passo 2). Imagens médicas costumam ser 512x512 ou 1024x1024. Recortes de direção autônoma são 2048x1024. O custo de memória da U-Net escala com `H * W * C_max`, e em 1024x1024 com 1024 canais no gargalo a passada forward já consome gigabytes de VRAM.

Duas soluções padrão:
1. Fatiar a entrada (tiling) — processar blocos 256x256 com sobreposição e costurar.
2. Substituir o gargalo por convoluções dilatadas que mantêm a resolução espacial mais alta, mas ampliam o campo receptivo (a família DeepLab).

Para um primeiro modelo, uma entrada 256x256 com uma U-Net de base 64 canais treina confortavelmente em 8 GB de VRAM.

```figure
segmentation-flood
```

## Construa na prática

### Passo 1: Bloco codificador

Duas convs 3x3 com batch norm e ReLU. A primeira conv muda a contagem de canais; a segunda mantém.

```python
import torch
import torch.nn as nn
import torch.nn.functional as F

class DoubleConv(nn.Module):
    def __init__(self, in_c, out_c):
        super().__init__()
        self.net = nn.Sequential(
            nn.Conv2d(in_c, out_c, kernel_size=3, padding=1, bias=False),
            nn.BatchNorm2d(out_c),
            nn.ReLU(inplace=True),
            nn.Conv2d(out_c, out_c, kernel_size=3, padding=1, bias=False),
            nn.BatchNorm2d(out_c),
            nn.ReLU(inplace=True),
        )

    def forward(self, x):
        return self.net(x)
```

Este bloco é reutilizado em toda a rede. `bias=False` porque o beta do BN cuida do viés.

### Passo 2: Blocos de descida e subida

```python
class Down(nn.Module):
    def __init__(self, in_c, out_c):
        super().__init__()
        self.net = nn.Sequential(
            nn.MaxPool2d(2),
            DoubleConv(in_c, out_c),
        )

    def forward(self, x):
        return self.net(x)


class Up(nn.Module):
    def __init__(self, in_c, out_c):
        super().__init__()
        self.up = nn.Upsample(scale_factor=2, mode="bilinear", align_corners=False)
        self.conv = DoubleConv(in_c, out_c)

    def forward(self, x, skip):
        x = self.up(x)
        if x.shape[-2:] != skip.shape[-2:]:
            x = F.interpolate(x, size=skip.shape[-2:], mode="bilinear", align_corners=False)
        x = torch.cat([skip, x], dim=1)
        return self.conv(x)
```

A verificação apenas espacial de formato (`shape[-2:]`) lida com entradas cujas dimensões não são divisíveis por 16; um `F.interpolate` seguro alinha o tensor antes da concatenação. Comparar o formato completo também dispararia em diferenças de contagem de canais, o que deve ser um erro barulhento, não uma interpolação silenciosa.

### Passo 3: A U-Net

```python
class UNet(nn.Module):
    def __init__(self, in_channels=3, num_classes=2, base=64):
        super().__init__()
        self.inc = DoubleConv(in_channels, base)
        self.d1 = Down(base, base * 2)
        self.d2 = Down(base * 2, base * 4)
        self.d3 = Down(base * 4, base * 8)
        self.d4 = Down(base * 8, base * 16)
        self.u1 = Up(base * 16 + base * 8, base * 8)
        self.u2 = Up(base * 8 + base * 4, base * 4)
        self.u3 = Up(base * 4 + base * 2, base * 2)
        self.u4 = Up(base * 2 + base, base)
        self.outc = nn.Conv2d(base, num_classes, kernel_size=1)

    def forward(self, x):
        x1 = self.inc(x)
        x2 = self.d1(x1)
        x3 = self.d2(x2)
        x4 = self.d3(x3)
        x5 = self.d4(x4)
        x = self.u1(x5, x4)
        x = self.u2(x, x3)
        x = self.u3(x, x2)
        x = self.u4(x, x1)
        return self.outc(x)

net = UNet(in_channels=3, num_classes=2, base=32)
x = torch.randn(1, 3, 256, 256)
print(f"output: {net(x).shape}")
print(f"params: {sum(p.numel() for p in net.parameters()):,}")
```

Formato de saída `(1, 2, 256, 256)` — mesmo tamanho espacial da entrada, `num_classes` canais. Cerca de 7,7M de parâmetros com `base=32`.

### Passo 4: Funções de perda

```python
def dice_loss(logits, targets, num_classes, eps=1e-6):
    probs = F.softmax(logits, dim=1)
    targets_one_hot = F.one_hot(targets, num_classes).permute(0, 3, 1, 2).float()
    dims = (0, 2, 3)
    intersection = (probs * targets_one_hot).sum(dim=dims)
    denom = probs.sum(dim=dims) + targets_one_hot.sum(dim=dims)
    dice = (2 * intersection + eps) / (denom + eps)
    return 1 - dice.mean()


def combined_loss(logits, targets, num_classes, lam=1.0):
    ce = F.cross_entropy(logits, targets)
    dc = dice_loss(logits, targets, num_classes)
    return ce + lam * dc, {"ce": ce.item(), "dice": dc.item()}
```

O Dice é computado por classe e depois calculada a média (macro Dice). O `eps` evita divisão por zero em classes ausentes do lote.

### Passo 5: Métrica IoU

```python
@torch.no_grad()
def iou_per_class(logits, targets, num_classes):
    preds = logits.argmax(dim=1)
    ious = torch.zeros(num_classes)
    for c in range(num_classes):
        pred_c = (preds == c)
        true_c = (targets == c)
        inter = (pred_c & true_c).sum().float()
        union = (pred_c | true_c).sum().float()
        ious[c] = (inter / union) if union > 0 else torch.tensor(float("nan"))
    return ious
```

Retorna um vetor de comprimento C. `nan` marca classes ausentes do lote — não inclua essas na média ao computar mIoU.

### Passo 6: Dataset sintético para verificação ponta a ponta

Gere formas em fundos coloridos para que a rede tenha que aprender forma, não cor de pixel.

```python
import numpy as np
from torch.utils.data import Dataset, DataLoader

def synthetic_segmentation(num_samples=200, size=64, seed=0):
    rng = np.random.default_rng(seed)
    images = np.zeros((num_samples, size, size, 3), dtype=np.float32)
    masks = np.zeros((num_samples, size, size), dtype=np.int64)
    for i in range(num_samples):
        bg = rng.uniform(0, 1, (3,))
        images[i] = bg
        masks[i] = 0
        num_shapes = rng.integers(1, 4)
        for _ in range(num_shapes):
            cls = int(rng.integers(1, 3))
            color = rng.uniform(0, 1, (3,))
            cx, cy = rng.integers(10, size - 10, size=2)
            r = int(rng.integers(4, 12))
            yy, xx = np.meshgrid(np.arange(size), np.arange(size), indexing="ij")
            if cls == 1:
                mask = (xx - cx) ** 2 + (yy - cy) ** 2 < r ** 2
            else:
                mask = (np.abs(xx - cx) < r) & (np.abs(yy - cy) < r)
            images[i][mask] = color
            masks[i][mask] = cls
        images[i] += rng.normal(0, 0.02, images[i].shape)
        images[i] = np.clip(images[i], 0, 1)
    return images, masks


class SegDataset(Dataset):
    def __init__(self, images, masks):
        self.images = images
        self.masks = masks

    def __len__(self):
        return len(self.images)

    def __getitem__(self, i):
        img = torch.from_numpy(self.images[i]).permute(2, 0, 1).float()
        mask = torch.from_numpy(self.masks[i]).long()
        return img, mask
```

Três classes: fundo (0), círculos (1), quadrados (2). A rede precisa aprender a distinguir forma.

### Passo 7: Laço de treinamento

```python
def train_one_epoch(model, loader, optimizer, device, num_classes):
    model.train()
    loss_sum, total = 0.0, 0
    iou_sum = torch.zeros(num_classes)
    for x, y in loader:
        x, y = x.to(device), y.to(device)
        logits = model(x)
        loss, _ = combined_loss(logits, y, num_classes)
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
        loss_sum += loss.item() * x.size(0)
        total += x.size(0)
        iou_sum += iou_per_class(logits, y, num_classes).nan_to_num(0)
    return loss_sum / total, iou_sum / len(loader)
```

Rode isso por 10-30 épocas no dataset sintético e veja o mIoU passar de 0.9 para as classes de formas. Note que `nan_to_num(0)` trata classes ausentes de um lote como zero; para IoU por classe preciso, mascare por presença e use `torch.nanmean` entre lotes no momento da avaliação em vez de fazer a média aqui.

## Use na prática

Para produção, `segmentation_models_pytorch` ("smp") encapsula toda arquitetura padrão de segmentação com qualquer backbone torchvision ou timm. Três linhas:

```python
import segmentation_models_pytorch as smp

model = smp.Unet(
    encoder_name="resnet34",
    encoder_weights="imagenet",
    in_channels=3,
    classes=3,
)
```

Também vale conhecer para trabalho real:
- **DeepLabV3+** substitui downsampling baseado em max-pool por convs dilatadas para que o gargalo mantenha resolução; bordas mais rápidas em dados de satélite e direção.
- **SegFormer** troca o codificador convolucional por um transformer hierárquico; estado da arte atual em muitos benchmarks.
- **Mask2Former** / **OneFormer** unificam segmentação semântica, de instância e panóptica em uma única arquitetura.

Todos os três são substituições diretas em `smp` ou `transformers` com o mesmo data loader.

## Entregue

Esta lição produz:

- `outputs/prompt-segmentation-task-picker.md` — um prompt que escolhe entre segmentação semântica, de instância e panóptica e indica a arquitetura para uma dada tarefa.
- `outputs/skill-segmentation-mask-inspector.md` — uma skill que relata distribuição de classes, estatísticas das máscaras previstas e as classes que estão sub-previstas ou com bordas borradas.

## Exercícios

1. **(Fácil)** Implemente `bce_dice_loss` para uma tarefa de segmentação binária (primeiro plano vs fundo). Verifique em um dataset sintético de duas classes que a perda combinada converge mais rápido que BCE sozinho quando o primeiro plano ocupa 5% dos pixels.
2. **(Médio)** Substitua o bloco de subida `nn.Upsample + conv` por um bloco `nn.ConvTranspose2d`. Treine ambos no dataset sintético e compare o mIoU. Observe onde artefatos em xadrez aparecem na versão com convolução transposta.
3. **(Difícil)** Pegue um dataset real de segmentação (Oxford-IIIT Pets, mini split do Cityscapes ou um subconjunto médico) e treine a U-Net até ficar a menos de 2 pontos de IoU da referência `smp.Unet`. Relate o IoU por classe e identifique quais classes mais se beneficiam ao adicionar Dice à perda.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Segmentação semântica | "Rotular cada pixel" | Classificação por pixel em C classes; instâncias da mesma classe se fundem |
| Segmentação de instância | "Rotular cada objeto" | Separa instâncias distintas da mesma classe; apenas primeiro plano |
| Segmentação panóptica | "Semântica + instância" | Todo pixel recebe uma classe; toda instância de objeto contável também recebe um id único |
| Skip connection | "Ponte da U-Net" | Concatenação de características do codificador em características de resolução correspondente do decodificador; preserva detalhes de alta frequência |
| Convolução transposta | "Deconvolução" | Upsampling aprendível; pode produzir artefatos em xadrez |
| Dice loss | "Perda de sobreposição" | 1 - 2|A ∩ B| / (|A| + |B|); otimiza a sobreposição de máscaras diretamente e é robusta a desbalanceamento de classes |
| mIoU | "Mean intersection over union" | Média do IoU entre classes; a métrica padrão da comunidade para segmentação |
| Boundary F1 | "Acurácia de borda" | Pontuação F1 computada apenas em pixels de borda; importa para tarefas críticas em precisão |

## Leitura complementar

- [U-Net: Convolutional Networks for Biomedical Image Segmentation (Ronneberger et al., 2015)](https://arxiv.org/abs/1505.04597) — o artigo original; a figura que todo mundo copia está na página 2
- [Fully Convolutional Networks (Long et al., 2015)](https://arxiv.org/abs/1411.4038) — o artigo que primeiro tornou a segmentação um problema convolucional ponta a ponta
- [segmentation_models_pytorch](https://github.com/qubvel/segmentation_models.pytorch) — a referência para segmentação em produção; toda arquitetura padrão mais toda função de perda padrão
- [iafoss, Unet34 submission with TTA (Kaggle notebook)](https://www.kaggle.com/code/iafoss/unet34-submission-tta-0-699-new-public-lb) — test-time augmentation para uma U-Net em uma competição real de segmentação
