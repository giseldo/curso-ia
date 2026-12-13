# Rastreamento Multiobjeto e Memória de Vídeo

> Rastreamento é detecção mais associação. Detecte cada quadro. Associe as detecções deste quadro às trilhas (tracks) do quadro anterior por ID.

**Tipo:** Construir
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 06 (Detecção YOLO), Fase 4 Lição 08 (Mask R-CNN), Fase 4 Lição 24 (SAM 3)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Distinguir rastreamento por detecção (tracking-by-detection) de rastreamento baseado em consultas e nomear as famílias de algoritmos (SORT, DeepSORT, ByteTrack, BoT-SORT, rastreador de memória do SAM 2, SAM 3.1 Object Multiplex)
- Implementar IoU + atribuição húngara do zero para o tracking-by-detection clássico
- Explicar o banco de memória do SAM 2 e por que ele lida com oclusão melhor que a associação baseada em IoU
- Interpretar as três métricas de rastreamento (MOTA, IDF1, HOTA) e escolher qual importa para um determinado caso de uso

## O problema

Um detector diz onde os objetos estão em um único quadro. Um rastreador diz qual detecção no quadro `t` é o mesmo objeto que uma detecção no quadro `t-1`. Sem isso, você não consegue contar objetos cruzando uma linha, seguir uma bola através de uma oclusão ou saber que "o carro #4 está na faixa há 8 segundos".

O rastreamento é essencial para todo produto voltado a vídeo: análise esportiva, vigilância, direção autônoma, análise de vídeo médico, monitoramento de vida selvagem, contagem de marcas. Os blocos de construção centrais são compartilhados: um detector por quadro, um modelo de movimento (filtro de Kalman ou algo mais rico), uma etapa de associação (algoritmo húngaro sobre IoU / cosseno / features aprendidas) e um ciclo de vida da trilha (nascimento, atualização, morte).

2026 trouxe dois novos padrões: **rastreamento baseado em memória do SAM 2** (memória de features em vez de associação por modelo de movimento) e **SAM 3.1 Object Multiplex** (memória compartilhada para muitas instâncias do mesmo conceito). Esta lição percorre primeiro a stack clássica e depois a abordagem baseada em memória.

## O conceito

### Tracking-by-detection

```mermaid
flowchart LR
    F1["Frame t"] --> DET["Detector"] --> D1["Detections at t"]
    PREV["Tracks up to t-1"] --> PREDICT["Motion predict<br/>(Kalman)"]
    PREDICT --> PRED["Predicted tracks at t"]
    D1 --> ASSOC["Hungarian assignment<br/>(IoU / cosine / motion)"]
    PRED --> ASSOC
    ASSOC --> UPDATE["Update matched tracks"]
    ASSOC --> NEW["Birth new tracks"]
    ASSOC --> DEAD["Age unmatched tracks; delete after N"]
    UPDATE --> NEXT["Tracks at t"]
    NEW --> NEXT
    DEAD --> NEXT

    style DET fill:#dbeafe,stroke:#2563eb
    style ASSOC fill:#fef3c7,stroke:#d97706
    style NEXT fill:#dcfce7,stroke:#16a34a
```

Todo rastreador que você encontrará em 2026 é uma variação desse loop. As diferenças:

- **SORT** (2016): filtro de Kalman + húngaro por IoU. Simples, rápido, sem modelo de aparência.
- **DeepSORT** (2017): SORT + uma feature de aparência baseada em CNN por trilha (embedding ReID). Lida melhor com cruzamentos.
- **ByteTrack** (2021): associa detecções de baixa confiança como um segundo estágio; não precisa de features de aparência, mas é líder no MOT17.
- **BoT-SORT** (2022): Byte + compensação de movimento da câmera + ReID.
- **StrongSORT / OC-SORT** — descendentes do ByteTrack com melhor movimento e aparência.

### Filtro de Kalman em um parágrafo

Um filtro de Kalman mantém um estado por trilha `(x, y, w, h, dx, dy, dw, dh)` com uma covariância. A cada quadro, **prevê** o estado usando um modelo de velocidade constante e depois **atualiza** com a detecção correspondida. A atualização confia mais na detecção quando a incerteza da predição é alta. Isso gera trajetórias suaves e a capacidade de continuar uma trilha através de uma oclusão curta (1-5 quadros).

Todo rastreador clássico usa um filtro de Kalman na etapa de predição de movimento.

### O algoritmo húngaro

Dada uma matriz de custo `M x N` (trilhas x detecções), encontre a atribuição um-para-um que minimiza o custo total. O custo geralmente é `1 - IoU(track_bbox, detection_bbox)` ou a similaridade de cosseno negativa das features de aparência. O tempo de execução é $O((M+N)^3)$; para $M, N$ até ~1000 é rápido o suficiente em Python via `scipy.optimize.linear_sum_assignment`.

### A ideia principal do ByteTrack

Rastreadores padrão descartam detecções de baixa confiança (< 0,5). O ByteTrack as mantém como **candidatas de segundo estágio**: após associar trilhas a detecções de alta confiança, trilhas não correspondidas tentam se associar a detecções de baixa confiança com um limiar de IoU ligeiramente mais frouxo. Recupera oclusões curtas e trocas de ID perto de multidões.

### Rastreamento baseado em memória do SAM 2

O SAM 2 lida com vídeo mantendo um **banco de memória** de features espaço-temporais por instância. Dado um prompt (clique, caixa ou máscara) em um quadro, ele codifica a instância na memória. Nos quadros subsequentes, a memória passa por atenção cruzada contra as features do novo quadro, e o decoder produz uma máscara para a mesma instância no novo quadro.

Sem filtro de Kalman, sem atribuição húngara. A associação está implícita na operação de atenção na memória.

Prós:
- Robusto a oclusões grandes (a memória carrega a identidade da instância ao longo de muitos quadros).
- Vocabulário aberto quando combinado com os prompts de texto do SAM 3.
- Funciona sem um modelo de movimento separado.

Contras:
- Mais lento que o ByteTrack para rastreamento de muitos objetos.
- O banco de memória cresce; limita a janela de contexto.

### SAM 3.1 Object Multiplex

O rastreamento anterior do SAM 2 / SAM 3 mantém um banco de memória separado por instância. Para 50 objetos, 50 bancos de memória. O Object Multiplex (março de 2026) os colapsa em uma única memória compartilhada com **tokens de consulta por instância**. O custo escala de forma sublinear com o número de instâncias.

O Multiplex é o novo padrão para rastreamento em multidões em 2026: plateias de shows, trabalhadores em armazéns, cruzamentos de trânsito.

### Três métricas para conhecer

- **MOTA (Multi-Object Tracking Accuracy)** — `1 - (FN + FP + ID switches) / GT`. Ponderada por tipo de erro; uma única métrica que mistura falhas de detecção e de associação.
- **IDF1 (ID F1)** — média harmônica da precisão e revocação de ID. Foca especificamente em quão bem cada trilha de verdade de base mantém seu ID ao longo do tempo. Melhor que MOTA para tarefas sensíveis a trocas de ID.
- **HOTA (Higher Order Tracking Accuracy)** — decompõe em acurácia de detecção (DetA) e acurácia de associação (AssA). O padrão da comunidade desde 2020; a mais abrangente.

Para vigilância (quem é quem): IDF1 é o que você reporta. Para análise esportiva (contar passes): HOTA. Para comparação acadêmica geral: HOTA.

```figure
cv3-track-assoc
```

## Construa na prática

### Passo 1: Matriz de custo baseada em IoU

```python
import numpy as np


def bbox_iou(a, b):
    """
    a, b: arrays (N, 4) de [x1, y1, x2, y2].
    Retorna matriz de IoU (N_a, N_b).
    """
    ax1, ay1, ax2, ay2 = a[:, 0], a[:, 1], a[:, 2], a[:, 3]
    bx1, by1, bx2, by2 = b[:, 0], b[:, 1], b[:, 2], b[:, 3]
    inter_x1 = np.maximum(ax1[:, None], bx1[None, :])
    inter_y1 = np.maximum(ay1[:, None], by1[None, :])
    inter_x2 = np.minimum(ax2[:, None], bx2[None, :])
    inter_y2 = np.minimum(ay2[:, None], by2[None, :])
    inter = np.clip(inter_x2 - inter_x1, 0, None) * np.clip(inter_y2 - inter_y1, 0, None)
    area_a = (ax2 - ax1) * (ay2 - ay1)
    area_b = (bx2 - bx1) * (by2 - by1)
    union = area_a[:, None] + area_b[None, :] - inter
    return inter / np.clip(union, 1e-8, None)
```

### Passo 2: Rastreador mínimo estilo SORT

Kalman de velocidade constante omitido por brevidade — usamos uma associação simples por IoU aqui; em produção a predição de Kalman é essencial. O pacote Python `sort` fornece a versão completa.

```python
from scipy.optimize import linear_sum_assignment


class Track:
    def __init__(self, tid, bbox, frame):
        self.id = tid
        self.bbox = bbox
        self.last_frame = frame
        self.hits = 1

    def update(self, bbox, frame):
        self.bbox = bbox
        self.last_frame = frame
        self.hits += 1


class SimpleTracker:
    def __init__(self, iou_threshold=0.3, max_age=5):
        self.tracks = []
        self.next_id = 1
        self.iou_threshold = iou_threshold
        self.max_age = max_age

    def step(self, detections, frame):
        if not self.tracks:
            for d in detections:
                self.tracks.append(Track(self.next_id, d, frame))
                self.next_id += 1
            return [(t.id, t.bbox) for t in self.tracks]

        track_boxes = np.array([t.bbox for t in self.tracks])
        det_boxes = np.array(detections) if len(detections) else np.empty((0, 4))

        iou = bbox_iou(track_boxes, det_boxes) if len(det_boxes) else np.zeros((len(track_boxes), 0))
        cost = 1 - iou
        cost[iou < self.iou_threshold] = 1e6

        matched_track = set()
        matched_det = set()
        if cost.size > 0:
            row, col = linear_sum_assignment(cost)
            for r, c in zip(row, col):
                if cost[r, c] < 1.0:
                    self.tracks[r].update(det_boxes[c], frame)
                    matched_track.add(r); matched_det.add(c)

        for i, d in enumerate(det_boxes):
            if i not in matched_det:
                self.tracks.append(Track(self.next_id, d, frame))
                self.next_id += 1

        self.tracks = [t for t in self.tracks if frame - t.last_frame <= self.max_age]
        return [(t.id, t.bbox) for t in self.tracks]
```

60 linhas. Recebe detecções por quadro, retorna IDs de trilha por quadro. Sistemas reais adicionam a predição de Kalman, a re-associação de segundo estágio do ByteTrack e features de aparência.

### Passo 3: Teste de trajetória sintética

```python
def synthetic_frames(num_frames=20, num_objects=3, H=240, W=320, seed=0):
    rng = np.random.default_rng(seed)
    starts = rng.uniform(20, 200, size=(num_objects, 2))
    velocities = rng.uniform(-5, 5, size=(num_objects, 2))
    frames = []
    for f in range(num_frames):
        dets = []
        for i in range(num_objects):
            cx, cy = starts[i] + f * velocities[i]
            dets.append([cx - 10, cy - 10, cx + 10, cy + 10])
        frames.append(dets)
    return frames


tracker = SimpleTracker()
for f, dets in enumerate(synthetic_frames()):
    tracks = tracker.step(dets, f)
```

Três objetos se movendo em linhas retas devem manter seus IDs ao longo de todos os 20 quadros.

### Passo 4: Métrica de troca de ID (ID-switch)

```python
def count_id_switches(tracks_per_frame, gt_per_frame):
    """
    tracks_per_frame:  lista de lista de (track_id, bbox)
    gt_per_frame:      lista de lista de (gt_id, bbox)
    Retorna o número de trocas de ID.
    """
    prev_assignment = {}
    switches = 0
    for tracks, gts in zip(tracks_per_frame, gt_per_frame):
        if not tracks or not gts:
            continue
        t_boxes = np.array([b for _, b in tracks])
        g_boxes = np.array([b for _, b in gts])
        iou = bbox_iou(g_boxes, t_boxes)
        for g_idx, (gt_id, _) in enumerate(gts):
            j = iou[g_idx].argmax()
            if iou[g_idx, j] > 0.5:
                t_id = tracks[j][0]
                if gt_id in prev_assignment and prev_assignment[gt_id] != t_id:
                    switches += 1
                prev_assignment[gt_id] = t_id
    return switches
```

Esta é uma métrica simplificada adjacente ao IDF1: conta quantas vezes um objeto de verdade de base muda o ID de trilha previsto atribuído a ele. Ferramentas reais de MOTA / IDF1 / HOTA vivem em `py-motmetrics` e `TrackEval`.

## Use na prática

Rastreadores de produção em 2026:

- `ultralytics` — YOLOv8 + ByteTrack / BoT-SORT integrados. `results = model.track(source, tracker="bytetrack.yaml")`. O padrão.
- `supervision` (Roboflow) — wrappers do ByteTrack mais utilitários de anotação.
- SAM 2 / SAM 3.1 — rastreamento baseado em memória via `processor.track()`.
- Stack customizada: detector (YOLOv8 / RT-DETR) + `sort-tracker` / `OC-SORT` / `StrongSORT`.

Escolha:

- Pedestres / carros / caixas a 30+ fps: **ByteTrack com ultralytics**.
- Muitas instâncias de uma classe em uma multidão: **SAM 3.1 Object Multiplex**.
- Oclusões pesadas com aparência identificável: **DeepSORT / StrongSORT** (features ReID).
- Esportes / interações complexas: **BoT-SORT** ou rastreadores aprendidos (MOTRv3).

## Entregue

Esta lição produz:

- `outputs/prompt-tracker-picker.md` — escolhe entre SORT / ByteTrack / BoT-SORT / SAM 2 / SAM 3.1 dados tipo de cena, padrões de oclusão e orçamento de latência.
- `outputs/skill-mot-evaluator.md` — escreve um harness completo de avaliação para MOTA / IDF1 / HOTA contra trilhas de verdade de base.

## Exercícios

1. **(Fácil)** Execute o rastreador sintético acima com 3, 10 e 30 objetos. Reporte a contagem de trocas de ID em cada caso. Identifique onde a associação simples apenas por IoU começa a falhar.
2. **(Médio)** Adicione uma etapa de predição de Kalman com velocidade constante antes da associação. Mostre que oclusões curtas (2-3 quadros) não causam mais trocas de ID.
3. **(Difícil)** Integre o rastreador baseado em memória do SAM 2 (via `transformers`) como um backend alternativo de rastreamento. Execute tanto o SimpleTracker quanto o SAM 2 em um clipe de 30 segundos de uma multidão e compare as contagens de troca de ID, rotulando manualmente os IDs de verdade de base para 5 pessoas salientes.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Tracking-by-detection | "Detectar e depois associar" | Detector por quadro + atribuição húngara sobre IoU / aparência |
| Filtro de Kalman | "Predição de movimento" | Dinâmica linear + covariância para predições suaves de trilha e tratamento de oclusão |
| Algoritmo húngaro | "Atribuição ótima" | Resolve o problema de casamento bipartido de custo mínimo; `scipy.optimize.linear_sum_assignment` |
| ByteTrack | "Segundo passo de baixa confiança" | Reassocia trilhas não correspondidas a detecções de baixa confiança para recuperar oclusões curtas |
| DeepSORT | "SORT + aparência" | Adiciona uma feature ReID para correspondência entre quadros; melhor para preservação de ID |
| Banco de memória | "Truque do SAM 2" | Features espaço-temporais por instância armazenadas entre quadros; atenção cruzada substitui associação explícita |
| Object Multiplex | "Memória compartilhada do SAM 3.1" | Memória compartilhada única com consultas por instância para rastreamento rápido de muitos objetos |
| HOTA | "Métrica moderna de rastreamento" | Decompõe em acurácia de detecção e de associação; padrão da comunidade |

## Leitura complementar

- [SORT (Bewley et al., 2016)](https://arxiv.org/abs/1602.00763) — o artigo mínimo de tracking-by-detection
- [DeepSORT (Wojke et al., 2017)](https://arxiv.org/abs/1703.07402) — adiciona feature de aparência
- [ByteTrack (Zhang et al., 2022)](https://arxiv.org/abs/2110.06864) — segundo passo de baixa confiança
- [BoT-SORT (Aharon et al., 2022)](https://arxiv.org/abs/2206.14651) — compensação de movimento da câmera
- [HOTA (Luiten et al., 2020)](https://arxiv.org/abs/2009.07736) — métrica de rastreamento decomposta
- [SAM 2 video segmentation (Meta, 2024)](https://ai.meta.com/sam2/) — rastreador baseado em memória
- [SAM 3.1 Object Multiplex (Meta, March 2026)](https://ai.meta.com/blog/segment-anything-model-3/)
