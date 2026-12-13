# Detecção de Objetos — YOLO do Zero

> Detecção é classificação mais regressão, executada em cada posição de um mapa de características e depois limpa com supressão não máxima.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 03 (CNNs), Fase 4 Lição 04 (Classificação de Imagens), Fase 4 Lição 05 (Transfer Learning)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Explicar o design de grade e âncoras que transforma detecção em um problema de previsão densa e dizer o que cada número no tensor de saída significa
- Computar Intersection-over-Union entre caixas e implementar non-maximum suppression do zero
- Construir uma cabeça estilo YOLO mínima sobre um backbone pré-treinado, incluindo as perdas de classificação, objectness e regressão de caixa
- Ler uma linha de métricas de detecção (precision@0.5, recall, mAP@0.5, mAP@0.5:0.95) e escolher qual botão girar em seguida

## O problema

Classificação diz "esta imagem é um cachorro". Detecção diz "há um cachorro nos pixels (112, 40, 280, 210), há um gato em (400, 180, 560, 310) e nada mais no quadro". Essa única mudança estrutural — prever um número variável de caixas rotuladas em vez de um rótulo por imagem — é aquilo de que todo sistema autônomo, todo produto de vigilância, todo analisador de layout de documentos e toda linha de visão industrial depende.

Detecção também é onde todo trade-off de engenharia em visão aparece de uma vez. Você quer caixas precisas (cabeça de regressão), quer a classe certa para cada caixa (cabeça de classificação), quer que o modelo saiba quando não há nada para detectar (pontuação de objectness) e quer exatamente uma previsão por objeto real (supressão não máxima). Erre qualquer um desses e o pipeline ou perde objetos, ou relata caixas alucinadas, ou prevê o mesmo objeto quinze vezes em posições ligeiramente diferentes.

YOLO (You Only Look Once, Redmon et al. 2016) foi o design que fez tudo isso rodar em tempo real fazendo tudo em uma única passada para frente de uma rede convolucional, e as mesmas decisões estruturais continuam sendo a espinha dorsal dos detectores modernos (YOLOv8, YOLOv9, YOLO-NAS, RT-DETR). Aprenda o núcleo e toda variante vira um rearranjo das mesmas peças.

## O conceito

### Detecção como previsão densa

Um classificador produz C números por imagem. Um detector estilo YOLO produz `(S x S x (5 + C))` números por imagem, onde S é o tamanho da grade espacial.

```mermaid
flowchart LR
    IMG["Entrada 416x416 RGB"] --> BB["Backbone<br/>(ResNet, DarkNet, ...)"]
    BB --> FM["Mapa de características<br/>(C_feat, 13, 13)"]
    FM --> HEAD["Cabeça de detecção<br/>(convs 1x1)"]
    HEAD --> OUT["Tensor de saída<br/>(13, 13, B * (5 + C))"]
    OUT --> DEC["Decodificar<br/>(grade + sigmoid + exp)"]
    DEC --> NMS["Supressão não máxima"]
    NMS --> RESULT["Caixas finais"]

    style IMG fill:#dbeafe,stroke:#2563eb
    style HEAD fill:#fef3c7,stroke:#d97706
    style NMS fill:#fecaca,stroke:#dc2626
    style RESULT fill:#dcfce7,stroke:#16a34a
```

Cada uma das `S * S` células da grade prevê `B` caixas. Para cada caixa:

- 4 números descrevem a geometria: `tx, ty, tw, th`.
- 1 número é a pontuação de objectness: "há um objeto centralizado nesta célula?"
- C números são probabilidades de classe.

Total por célula: `B * (5 + C)`. Para VOC com `S=13, B=2, C=20`, isso dá 50 números por célula.

### Por que grades e âncoras

Regressão simples preveria `(x, y, w, h)` para cada objeto como coordenada absoluta. Isso é difícil para uma rede convolucional porque transladar a imagem não deveria transladar todas as previsões pelo mesmo valor — cada objeto está ancorado espacialmente. A grade resolve isso atribuindo cada caixa verdadeira à célula da grade em que seu centro cai; apenas aquela célula é responsável por aquele objeto.

Âncoras resolvem um segundo problema. Uma conv 3x3 não consegue facilmente regredir uma caixa de 500 pixels de largura a partir de uma célula de características com campo receptivo de 16 pixels. Em vez disso, pré-definimos `B` formatos de caixa a priori (âncoras) por célula e prevemos pequenos deltas a partir de cada âncora. O modelo aprende a escolher a âncora certa e ajustá-la em vez de regredir do nada.

```
Priors de caixas-âncora (exemplo para entrada 416x416):

  pequena: (30,  60)
  média:   (75,  170)
  grande:  (200, 380)

Em cada célula da grade, toda âncora emite (tx, ty, tw, th, obj, c_1, ..., c_C).
```

Detectores modernos frequentemente usam FPN com conjuntos de âncoras diferentes por resolução — âncoras pequenas em mapas rasos de alta resolução, âncoras grandes em mapas profundos de baixa resolução. Mesma ideia, mais escalas.

### Decodificando previsões

Os `tx, ty, tw, th` brutos não são coordenadas de caixa; são alvos de regressão a serem transformados antes de plotar:

```math
\begin{aligned}
\text{centre } x &= (\sigma(t_x) + \text{cell}_x) \cdot \text{stride} \\
\text{centre } y &= (\sigma(t_y) + \text{cell}_y) \cdot \text{stride} \\
\text{width} &= \text{anchor}_w \cdot \exp(t_w) \\
\text{height} &= \text{anchor}_h \cdot \exp(t_h)
\end{aligned}
```

`sigmoid` mantém os deslocamentos do centro dentro da célula. `exp` permite que a largura escale livremente a partir da âncora sem inversão de sinal. `stride` escala as coordenadas da grade de volta para pixels. Esse passo de decodificação é o mesmo em toda versão do YOLO desde a v2.

### IoU

A métrica universal de similaridade da detecção entre duas caixas:

```math
\mathrm{IoU}(A, B) = \frac{\mathop{\mathrm{area}}(A \cap B)}{\mathop{\mathrm{area}}(A \cup B)}
```

$\mathrm{IoU} = 1$ significa idênticas; $\mathrm{IoU} = 0$ significa nenhuma sobreposição. IoU entre a previsão e a caixa verdadeira é o que decide se uma previsão conta como verdadeiro positivo (tipicamente $\mathrm{IoU} \ge 0.5$). IoU entre duas previsões é o que o NMS usa para desduplicar.

### Supressão não máxima (NMS)

Uma rede convolucional treinada em âncoras adjacentes frequentemente prevê caixas sobrepostas para o mesmo objeto. O NMS mantém a previsão de maior confiança e remove qualquer outra previsão com IoU acima de um limiar.

```
NMS(boxes, scores, iou_threshold):
    ordena boxes por score decrescente
    keep = []
    enquanto boxes não vazio:
        pega a caixa de maior score, adiciona a keep
        remove toda caixa com IoU > iou_threshold em relação à caixa escolhida
    retorna keep
```

Limiar típico: 0.45 para detecção de objetos. Detectores recentes substituem o NMS padrão por `soft-NMS`, `DIoU-NMS` ou aprendem a supressão diretamente (RT-DETR), mas o propósito estrutural é o mesmo.

### A função de perda

A perda do YOLO são três perdas somadas com pesos:

```math
\begin{aligned}
L = {} & \lambda_{\text{coord}} \cdot L_{\text{box}}(\text{pred}, \text{target}, \text{where obj}=1) \\
+ {} & \lambda_{\text{obj}} \cdot L_{\text{obj}}(\text{pred}, 1, \text{where obj}=1) \\
+ {} & \lambda_{\text{noobj}} \cdot L_{\text{obj}}(\text{pred}, 0, \text{where obj}=0) \\
+ {} & \lambda_{\text{cls}} \cdot L_{\text{cls}}(\text{pred}, \text{target}, \text{where obj}=1)
\end{aligned}
```

Apenas células que contêm um objeto contribuem para as perdas de regressão de caixa e classificação. Células sem objetos contribuem apenas para a perda de objectness (ensinando o modelo a ficar quieto). `lambda_noobj` costuma ser pequeno (~0.5) porque a vasta maioria das células está vazia e, de outra forma, dominaria a perda total.

Variantes modernas trocam a perda de caixa MSE por CIoU / DIoU (que otimizam IoU diretamente), usam focal loss para desbalanceamento de classes e equilibram objectness com quality focal loss. A estrutura de três componentes permanece inalterada.

### Métricas de detecção

Acurácia não se transfere para detecção. Quatro números que se transferem:

- **Precision@IoU=0.5** — das previsões contadas como positivas, quantas estão realmente corretas.
- **Recall@IoU=0.5** — dos objetos reais, quantos encontramos.
- **AP@0.5** — área sob a curva precisão-revocação no limiar de IoU 0.5; um número por classe.
- **mAP@0.5:0.95** — média do AP sobre os limiares de IoU 0.5, 0.55, ..., 0.95. A métrica do COCO; mais rigorosa e informativa.

Relate todas as quatro. Um detector forte em mAP@0.5 mas fraco em mAP@0.5:0.95 está localizando de forma aproximada, mas não justa; corrija com uma perda de regressão de caixa melhor. Um detector com alta precisão e baixa revocação é conservador demais; diminua o limiar de confiança ou aumente o peso de objectness.

```figure
object-detection-nms
```

## Construa na prática

### Passo 1: IoU

O cavalo de batalha de toda a lição. Funciona em dois arrays de caixas no formato `(x1, y1, x2, y2)`.

```python
import numpy as np

def box_iou(boxes_a, boxes_b):
    ax1, ay1, ax2, ay2 = boxes_a[:, 0], boxes_a[:, 1], boxes_a[:, 2], boxes_a[:, 3]
    bx1, by1, bx2, by2 = boxes_b[:, 0], boxes_b[:, 1], boxes_b[:, 2], boxes_b[:, 3]

    inter_x1 = np.maximum(ax1[:, None], bx1[None, :])
    inter_y1 = np.maximum(ay1[:, None], by1[None, :])
    inter_x2 = np.minimum(ax2[:, None], bx2[None, :])
    inter_y2 = np.minimum(ay2[:, None], by2[None, :])

    inter_w = np.clip(inter_x2 - inter_x1, 0, None)
    inter_h = np.clip(inter_y2 - inter_y1, 0, None)
    inter = inter_w * inter_h

    area_a = (ax2 - ax1) * (ay2 - ay1)
    area_b = (bx2 - bx1) * (by2 - by1)
    union = area_a[:, None] + area_b[None, :] - inter
    return inter / np.clip(union, 1e-8, None)
```

Retorna uma matriz `(N_a, N_b)` de IoUs par a par. Use contra uma única caixa verdadeira fazendo um dos arrays ter formato `(1, 4)`.

### Passo 2: Supressão não máxima

```python
def nms(boxes, scores, iou_threshold=0.45):
    order = np.argsort(-scores)
    keep = []
    while len(order) > 0:
        i = order[0]
        keep.append(i)
        if len(order) == 1:
            break
        rest = order[1:]
        ious = box_iou(boxes[[i]], boxes[rest])[0]
        order = rest[ious <= iou_threshold]
    return np.array(keep, dtype=np.int64)
```

Determinístico, `O(N log N)` pela ordenação, e corresponde ao comportamento de `torchvision.ops.nms` em entradas idênticas.

### Passo 3: Codificação e decodificação de caixas

Converta entre coordenadas de pixel e os alvos `(tx, ty, tw, th)` que a rede realmente regride.

```python
def encode(box_xyxy, cell_x, cell_y, stride, anchor_wh):
    x1, y1, x2, y2 = box_xyxy
    cx = 0.5 * (x1 + x2)
    cy = 0.5 * (y1 + y2)
    w = x2 - x1
    h = y2 - y1
    off_x = np.clip(cx / stride - cell_x, 1e-6, 1 - 1e-6)
    off_y = np.clip(cy / stride - cell_y, 1e-6, 1 - 1e-6)
    tx = np.log(off_x / (1 - off_x))
    ty = np.log(off_y / (1 - off_y))
    tw = np.log(w / anchor_wh[0] + 1e-8)
    th = np.log(h / anchor_wh[1] + 1e-8)
    return np.array([tx, ty, tw, th])


def decode(tx_ty_tw_th, cell_x, cell_y, stride, anchor_wh):
    tx, ty, tw, th = tx_ty_tw_th
    cx = (sigmoid(tx) + cell_x) * stride
    cy = (sigmoid(ty) + cell_y) * stride
    w = anchor_wh[0] * np.exp(tw)
    h = anchor_wh[1] * np.exp(th)
    return np.array([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2])


def sigmoid(x):
    return 1.0 / (1.0 + np.exp(-x))
```

Teste: codifique uma caixa cujo centro está estritamente dentro da célula, depois decodifique, e você deve recuperar a caixa original até o erro de ponto flutuante. `encode` armazena o deslocamento do centro como um logit, o inverso do `sigmoid` em `decode`. O clip mantém o logit finito; um centro exatamente na borda da célula se move no máximo `1e-6` células. `assign_targets` abaixo armazena os mesmos logits, então a cabeça treina no espaço que `decode` espera.

### Passo 4: Uma cabeça YOLO mínima

Uma conv 1x1 em um mapa de características, reformatando para `(B, S, S, num_anchors, 5 + C)`.

```python
import torch
import torch.nn as nn

class YOLOHead(nn.Module):
    def __init__(self, in_c, num_anchors, num_classes):
        super().__init__()
        self.num_anchors = num_anchors
        self.num_classes = num_classes
        self.conv = nn.Conv2d(in_c, num_anchors * (5 + num_classes), kernel_size=1)

    def forward(self, x):
        n, _, h, w = x.shape
        y = self.conv(x)
        y = y.view(n, self.num_anchors, 5 + self.num_classes, h, w)
        y = y.permute(0, 3, 4, 1, 2).contiguous()
        return y
```

Formato de saída: `(N, H, W, num_anchors, 5 + C)`. A última dimensão guarda `[tx, ty, tw, th, obj, cls_0, ..., cls_{C-1}]`.

### Passo 5: Atribuição de alvos (ground-truth assignment)

Para cada caixa verdadeira, decida qual `(célula, âncora)` é responsável.

```python
def assign_targets(boxes_xyxy, classes, anchors, stride, grid_size, num_classes):
    num_anchors = len(anchors)
    target = np.zeros((grid_size, grid_size, num_anchors, 5 + num_classes), dtype=np.float32)
    has_obj = np.zeros((grid_size, grid_size, num_anchors), dtype=bool)

    for box, cls in zip(boxes_xyxy, classes):
        x1, y1, x2, y2 = box
        cx, cy = 0.5 * (x1 + x2), 0.5 * (y1 + y2)
        gx, gy = int(cx / stride), int(cy / stride)
        bw, bh = x2 - x1, y2 - y1

        ious = np.array([
            (min(bw, aw) * min(bh, ah)) / (bw * bh + aw * ah - min(bw, aw) * min(bh, ah))
            for aw, ah in anchors
        ])
        best = int(np.argmax(ious))
        aw, ah = anchors[best]

        off_x = np.clip(cx / stride - gx, 1e-6, 1 - 1e-6)
        off_y = np.clip(cy / stride - gy, 1e-6, 1 - 1e-6)
        target[gy, gx, best, 0] = np.log(off_x / (1 - off_x))
        target[gy, gx, best, 1] = np.log(off_y / (1 - off_y))
        target[gy, gx, best, 2] = np.log(bw / aw + 1e-8)
        target[gy, gx, best, 3] = np.log(bh / ah + 1e-8)
        target[gy, gx, best, 4] = 1.0
        target[gy, gx, best, 5 + cls] = 1.0
        has_obj[gy, gx, best] = True
    return target, has_obj
```

A seleção da âncora é "melhor IoU de formato com o ground truth" — um proxy barato que corresponde à atribuição do YOLOv2/v3. v5 e posteriores usam estratégias mais sofisticadas (task-aligned matching, dynamic k) que refinam a mesma ideia.

### Passo 6: As três perdas

```python
def yolo_loss(pred, target, has_obj, lambda_coord=5.0, lambda_obj=1.0, lambda_noobj=0.5, lambda_cls=1.0):
    has_obj_t = torch.from_numpy(has_obj).bool()
    target_t = torch.from_numpy(target).float()

    # perda de regressão de caixa: apenas em células com objetos
    box_pred = pred[..., :4][has_obj_t]
    box_true = target_t[..., :4][has_obj_t]
    loss_box = torch.nn.functional.mse_loss(box_pred, box_true, reduction="sum")

    # perda de objectness
    obj_pred = pred[..., 4]
    obj_true = target_t[..., 4]
    loss_obj_pos = torch.nn.functional.binary_cross_entropy_with_logits(
        obj_pred[has_obj_t], obj_true[has_obj_t], reduction="sum")
    loss_obj_neg = torch.nn.functional.binary_cross_entropy_with_logits(
        obj_pred[~has_obj_t], obj_true[~has_obj_t], reduction="sum")

    # perda de classificação em células com objetos
    cls_pred = pred[..., 5:][has_obj_t]
    cls_true = target_t[..., 5:][has_obj_t]
    loss_cls = torch.nn.functional.binary_cross_entropy_with_logits(
        cls_pred, cls_true, reduction="sum")

    total = (lambda_coord * loss_box
             + lambda_obj * loss_obj_pos
             + lambda_noobj * loss_obj_neg
             + lambda_cls * loss_cls)
    return total, {"box": loss_box.item(), "obj_pos": loss_obj_pos.item(),
                   "obj_neg": loss_obj_neg.item(), "cls": loss_cls.item()}
```

Quatro pesos de perda que todo tutorial de YOLO ou fixa no código ou varre em busca. As razões importam: `lambda_coord=5, lambda_noobj=0.5` espelha o artigo original do YOLOv1 e ainda funciona como um padrão razoável.

### Passo 7: Pipeline de inferência

Decodifique a saída bruta da cabeça, aplique sigmoid/exp, filtre por objectness e rode NMS.

```python
def postprocess(pred_tensor, anchors, stride, img_size, conf_threshold=0.25, iou_threshold=0.45):
    pred = pred_tensor.detach().cpu().numpy()
    grid_h, grid_w = pred.shape[1], pred.shape[2]
    num_anchors = len(anchors)

    boxes, scores, classes = [], [], []
    for gy in range(grid_h):
        for gx in range(grid_w):
            for a in range(num_anchors):
                tx, ty, tw, th, obj, *cls = pred[0, gy, gx, a]
                score = sigmoid(obj) * sigmoid(np.array(cls)).max()
                if score < conf_threshold:
                    continue
                cls_idx = int(np.argmax(cls))
                cx = (sigmoid(tx) + gx) * stride
                cy = (sigmoid(ty) + gy) * stride
                w = anchors[a][0] * np.exp(tw)
                h = anchors[a][1] * np.exp(th)
                boxes.append([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2])
                scores.append(float(score))
                classes.append(cls_idx)

    if not boxes:
        return np.zeros((0, 4)), np.zeros((0,)), np.zeros((0,), dtype=int)
    boxes = np.array(boxes)
    scores = np.array(scores)
    classes = np.array(classes)
    keep = nms(boxes, scores, iou_threshold)
    return boxes[keep], scores[keep], classes[keep]
```

Esse é o caminho completo de avaliação: cabeça -> decodificação -> limiar -> NMS.

## Use na prática

`torchvision.models.detection` traz detectores de produção com a mesma estrutura conceitual. Carregar um modelo pré-treinado leva três linhas.

```python
import torch
from torchvision.models.detection import fasterrcnn_resnet50_fpn_v2

model = fasterrcnn_resnet50_fpn_v2(weights="DEFAULT")
model.eval()
with torch.no_grad():
    predictions = model([torch.randn(3, 400, 600)])
print(predictions[0].keys())
print(f"boxes:  {predictions[0]['boxes'].shape}")
print(f"scores: {predictions[0]['scores'].shape}")
print(f"labels: {predictions[0]['labels'].shape}")
```

Para pipelines de inferência em tempo real, `ultralytics` (YOLOv8/v9) é o padrão: `from ultralytics import YOLO; model = YOLO('yolov8n.pt'); model(img)`. O modelo cuida da decodificação e do NMS internamente e retorna o mesmo trio `boxes / scores / labels` que você construiu acima.

## Entregue

Esta lição produz:

- `outputs/prompt-detection-metric-reader.md` — um prompt que transforma uma linha `precision, recall, AP, mAP@0.5:0.95` em um diagnóstico de uma linha e no próximo experimento mais útil.
- `outputs/skill-anchor-designer.md` — uma skill que, dado um dataset de caixas verdadeiras, roda k-means em `(w, h)` e retorna conjuntos de âncoras por nível de FPN mais as estatísticas de cobertura necessárias para escolher o número certo de âncoras.

## Exercícios

1. **(Fácil)** Implemente `box_iou` e execute-o contra `torchvision.ops.box_iou` em 1.000 pares aleatórios de caixas. Verifique que a diferença absoluta máxima é menor que `1e-6`.
2. **(Médio)** Porte `yolo_loss` para uma versão que usa perda de caixa `CIoU` em vez de MSE. Mostre em um dataset sintético de 100 imagens que CIoU converge para um mAP@0.5:0.95 final melhor do que MSE no mesmo número de épocas.
3. **(Difícil)** Implemente inferência multiescala: alimente a mesma imagem em três resoluções pelo modelo, una as previsões de caixas e rode um único NMS ao final. Meça o ganho de mAP vs inferência em escala única em um conjunto de validação.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Âncora | "Prior de caixa" | Um formato de caixa pré-definido em cada célula da grade a partir do qual a rede prevê deltas em vez de coordenadas absolutas |
| IoU | "Sobreposição" | Interseção sobre união de duas caixas; a medida universal de similaridade em detecção |
| NMS | "Desduplicar" | Algoritmo guloso que mantém as previsões de maior pontuação e remove as sobrepostas acima de um limiar |
| Objectness | "Tem algo aqui" | Escalar por âncora e por célula que prevê se um objeto está centralizado naquela célula |
| Stride da grade | "Fator de downsample" | Pixels por célula da grade; uma entrada de 416 px com cabeça de grade 13 tem stride 32 |
| mAP | "Mean average precision" | Média da área sob a curva precisão-revocação, ponderada/calculada em média sobre classes e (para COCO) limiares de IoU |
| AP@0.5 | "AP do PASCAL VOC" | Precisão média com limiar de IoU 0.5; a versão mais leniente da métrica |
| mAP@0.5:0.95 | "AP do COCO" | Média sobre limiares de IoU 0.5..0.95 com passo 0.05; a versão rigorosa e padrão atual da comunidade |

## Leitura complementar

- [YOLOv1: You Only Look Once (Redmon et al., 2016)](https://arxiv.org/abs/1506.02640) — o artigo fundador; todo YOLO desde então é um refinamento dessa estrutura
- [YOLOv3 (Redmon & Farhadi, 2018)](https://arxiv.org/abs/1804.02767) — o artigo que introduziu cabeças multiescala estilo FPN; ainda o diagrama mais claro
- [Ultralytics YOLOv8 docs](https://docs.ultralytics.com) — a referência atual de produção; cobre formatos de dataset, augmentations e receitas de treinamento
- [The Illustrated Guide to Object Detection (Jonathan Hui)](https://jonathan-hui.medium.com/object-detection-series-24d03a12f904) — melhor tour em linguagem clara de todo o zoológico de detectores; inestimável para entender como DETR, RetinaNet, FCOS e YOLO se relacionam
