# OCR e Compreensão de Documentos

> OCR é um pipeline de três estágios — detectar caixas de texto, reconhecer os caracteres e depois organizá-los em layout. Todo sistema moderno de OCR reordena esses estágios ou os funde.

**Tipo:** Aprender + Usar
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 06 (Detecção), Fase 7 Lição 02 (Autoatenção)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Traçar o pipeline clássico de OCR (detectar -> reconhecer -> layout) e as alternativas modernas de ponta a ponta (Donut, Qwen-VL-OCR)
- Implementar a perda CTC (Connectionist Temporal Classification) para treinamento de OCR sequência-para-sequência
- Usar PaddleOCR ou EasyOCR para parsing de documentos em produção sem treinamento
- Distinguir OCR, parsing de layout e compreensão de documentos — e escolher a ferramenta certa para cada tarefa

## O problema

Imagens cheias de texto estão em toda parte: recibos, faturas, documentos de identidade, livros digitalizados, formulários, quadros brancos, placas, capturas de tela. Extrair dados estruturados deles — não apenas os caracteres, mas "este é o valor total" — é um dos problemas de visão aplicada de maior valor.

A área se divide em três camadas de habilidade:

1. **OCR propriamente dito**: transformar pixels em texto.
2. **Parsing de layout**: agrupar a saída do OCR em regiões (título, corpo, tabela, cabeçalho).
3. **Compreensão de documentos**: extrair campos estruturados ("invoice_total = $42.50") a partir do layout.

Cada camada possui abordagens clássicas e modernas, e a distância entre "quero texto de uma imagem" e "preciso do valor total deste recibo" é maior do que a maioria das equipes imagina.

## O conceito

### O pipeline clássico

```mermaid
flowchart LR
    IMG["Image"] --> DET["Text detection<br/>(DB, EAST, CRAFT)"]
    DET --> BOX["Word/line<br/>bounding boxes"]
    BOX --> CROP["Crop each region"]
    CROP --> REC["Recognition<br/>(CRNN + CTC)"]
    REC --> TXT["Text strings"]
    TXT --> LAY["Layout<br/>ordering"]
    LAY --> OUT["Reading-order text"]

    style DET fill:#dbeafe,stroke:#2563eb
    style REC fill:#fef3c7,stroke:#d97706
    style OUT fill:#dcfce7,stroke:#16a34a
```

- **Detecção de texto** produz quadriláteros por linha ou por palavra.
- **Reconhecimento** recorta cada região para uma altura fixa e roda uma CNN + BiLSTM + CTC para produzir uma sequência de caracteres.
- **Layout** reconstrói a ordem de leitura (de cima para baixo, da esquerda para a direita para alfabeto latino; diferente para árabe, japonês).

### CTC em um parágrafo

O reconhecimento de OCR produz uma sequência de comprimento variável a partir de um mapa de features de comprimento fixo. A CTC (Graves et al., 2006) permite treinar isso sem alinhamento em nível de caractere. O modelo gera uma distribuição sobre (vocabulário + branco) a cada passo de tempo; a perda CTC marginaliza sobre todos os alinhamentos que se reduzem ao texto alvo após fundir repetições e remover os brancos.

```text
saída bruta: "h h h _ _ e e l l _ l l o _ _"
após fundir repetições e remover brancos: "hello"
```

A CTC é o motivo pelo qual o CRNN funcionou em 2015 e ainda treina a maioria dos modelos de OCR em produção em 2026.

### Modelos modernos de ponta a ponta

- **Donut** (Kim et al., 2022) — um encoder ViT + um decoder de texto; lê uma imagem e emite JSON diretamente. Sem detector de texto, sem módulo de layout.
- **TrOCR** — ViT + decoder transformer para OCR em nível de linha.
- **Qwen-VL-OCR / InternVL** — modelos visão-linguagem completos ajustados (fine-tuned) para tarefas de OCR; melhor acurácia em 2026 para documentos complexos.
- **PaddleOCR** — pipeline clássico DB + CRNN em um pacote maduro de produção; ainda o carro-chefe open-source.

Modelos de ponta a ponta precisam de mais dados e computação, mas evitam o acúmulo de erros dos pipelines multiestágio.

### Parsing de layout

Para documentos estruturados, execute um modelo de layout (LayoutLMv3, ou um detector treinado no dataset DocLayNet) que rotula cada região: Título, Parágrafo, Figura, Tabela, Nota de rodapé. A ordem de leitura então vira "iterar pelas regiões na ordem de layout e concatenar".

Para formulários, use modelos de **extração Chave-Valor** (Donut para documentos visualmente ricos, LayoutLMv3 para digitalizações simples). Eles recebem imagem + texto detectado + posições e preveem pares chave-valor estruturados.

### Métricas de avaliação

- **Taxa de Erro de Caractere (CER)** — distância de Levenshtein / comprimento da referência. Menor é melhor. Meta de produção: < 2% em digitalizações limpas.
- **Taxa de Erro de Palavra (WER)** — o mesmo em nível de palavra.
- **F1 em campos estruturados** — para tarefas chave-valor; mede se `{invoice_total: 42.50}` aparece corretamente.
- **Distância de edição em JSON** — para parsing de documentos de ponta a ponta; o artigo do Donut introduziu a distância de edição em árvore normalizada.

```figure
cv3-ctc-collapse
```

## Construa na prática

### Passo 1: Perda CTC + decodificador guloso (greedy)

```python
import torch
import torch.nn as nn
import torch.nn.functional as F


def ctc_loss(log_probs, targets, input_lengths, target_lengths, blank=0):
    """
    log_probs:      (T, N, C) log-softmax sobre o vocabulário incluindo branco no índice 0
    targets:        (N, S) alvos inteiros (sem brancos)
    input_lengths:  (N,) passos de tempo usados por amostra
    target_lengths: (N,) comprimento do alvo por amostra
    """
    return F.ctc_loss(log_probs, targets, input_lengths, target_lengths,
                      blank=blank, reduction="mean", zero_infinity=True)


def greedy_ctc_decode(log_probs, blank=0):
    """
    log_probs: (T, N, C) log-softmax
    returns: lista de sequências de índices (brancos removidos, repetições fundidas)
    """
    preds = log_probs.argmax(dim=-1).transpose(0, 1).cpu().tolist()
    out = []
    for seq in preds:
        decoded = []
        prev = None
        for idx in seq:
            if idx != prev and idx != blank:
                decoded.append(idx)
            prev = idx
        out.append(decoded)
    return out
```

`F.ctc_loss` usa a implementação eficiente em CuDNN quando disponível. O decodificador guloso é mais simples que um beam search e geralmente fica a menos de 1% de CER dele.

### Passo 2: Mini reconhecedor CRNN

CNN + BiLSTM mínima para OCR de linha.

```python
class TinyCRNN(nn.Module):
    def __init__(self, vocab_size=40, hidden=128, feat=32):
        super().__init__()
        self.cnn = nn.Sequential(
            nn.Conv2d(1, feat, 3, 1, 1), nn.BatchNorm2d(feat), nn.ReLU(inplace=True),
            nn.MaxPool2d(2),
            nn.Conv2d(feat, feat * 2, 3, 1, 1), nn.BatchNorm2d(feat * 2), nn.ReLU(inplace=True),
            nn.MaxPool2d(2),
            nn.Conv2d(feat * 2, feat * 4, 3, 1, 1), nn.BatchNorm2d(feat * 4), nn.ReLU(inplace=True),
            nn.MaxPool2d((2, 1)),
            nn.Conv2d(feat * 4, feat * 4, 3, 1, 1), nn.BatchNorm2d(feat * 4), nn.ReLU(inplace=True),
            nn.MaxPool2d((2, 1)),
        )
        self.rnn = nn.LSTM(feat * 4, hidden, bidirectional=True, batch_first=True)
        self.head = nn.Linear(hidden * 2, vocab_size)

    def forward(self, x):
        # x: (N, 1, H, W)
        f = self.cnn(x)                # (N, C, H', W')
        f = f.mean(dim=2).transpose(1, 2)  # (N, W', C)
        h, _ = self.rnn(f)
        return F.log_softmax(self.head(h).transpose(0, 1), dim=-1)  # (W', N, vocab)
```

Entrada de altura fixa (a CNN reduz a altura para 1). A largura é a dimensão temporal para a CTC.

### Passo 3: OCR sintético

Gere strings em preto no branco para um teste rápido (smoke test) de ponta a ponta. Cada caractere vira uma coluna de seis barras que soletram seu índice no vocabulário em binário. A imagem precisa carregar a identidade do caractere: se todo caractere fosse a mesma caixa em branco, o modelo não conseguiria distinguir `a` de `x`, e a perda estagnaria.

```python
import numpy as np

GLYPHS = "0123456789abcdefghijklmnopqrstuvwxyz"

def synthetic_line(text, height=32, char_width=16):
    W = char_width * len(text)
    img = np.ones((height, W), dtype=np.float32)
    for i, c in enumerate(text):
        x = i * char_width
        code = GLYPHS.find(c) + 1
        for bit in range(6):
            if code >> bit & 1:
                y = 4 + 4 * bit
                img[y:y + 3, x + 2:x + char_width - 2] = 0.0
    return img


def build_batch(strings, vocab):
    H = 32
    W = 16 * max(len(s) for s in strings)
    imgs = np.ones((len(strings), 1, H, W), dtype=np.float32)
    target_lengths = []
    targets = []
    for i, s in enumerate(strings):
        imgs[i, 0, :, :16 * len(s)] = synthetic_line(s)
        ids = [vocab.index(c) for c in s]
        targets.extend(ids)
        target_lengths.append(len(ids))
    return torch.from_numpy(imgs), torch.tensor(targets), torch.tensor(target_lengths)


vocab = ["_"] + list("0123456789abcdefghijklmnopqrstuvwxyz")
imgs, targets, lengths = build_batch(["hello", "world"], vocab)
print(f"images: {imgs.shape}   targets: {targets.shape}   lengths: {lengths.tolist()}")
```

Um dataset real de OCR adiciona fontes, ruído, rotação, desfoque e cor. O pipeline acima é idêntico.

### Passo 4: Esboço de treinamento

```python
model = TinyCRNN(vocab_size=len(vocab))
opt = torch.optim.Adam(model.parameters(), lr=1e-3)

for step in range(400):
    strings = ["abc" + str(step % 10)] * 4 + ["xyz" + str((step + 1) % 10)] * 4
    imgs, targets, target_lens = build_batch(strings, vocab)
    log_probs = model(imgs)  # (W', 8, vocab)
    input_lens = torch.full((8,), log_probs.size(0), dtype=torch.long)
    loss = ctc_loss(log_probs, targets, input_lens, target_lens, blank=0)
    opt.zero_grad(); loss.backward(); opt.step()
```

A perda deve cair de dois dígitos para cerca de 0,3 em 400 passos nesses dados sintéticos triviais. `code/main.py` executa o mesmo loop em seu próprio conjunto de strings e depois decodifica três strings de teste.

## Use na prática

Três caminhos de produção:

- **PaddleOCR** — maduro, rápido, multilíngue. Uso em uma linha: `paddleocr.PaddleOCR(lang="en").ocr(image_path)`.
- **EasyOCR** — nativo em Python, multilíngue, backbone PyTorch.
- **Tesseract** — clássico; ainda útil para documentos antigos digitalizados quando os modelos têm dificuldade.

Para parsing de documentos de ponta a ponta, use Donut ou um VLM:

```python
from transformers import DonutProcessor, VisionEncoderDecoderModel

processor = DonutProcessor.from_pretrained("naver-clova-ix/donut-base-finetuned-cord-v2")
model = VisionEncoderDecoderModel.from_pretrained("naver-clova-ix/donut-base-finetuned-cord-v2")
```

Para recibos, faturas e formulários com estrutura repetível, faça fine-tuning do Donut. Para documentos arbitrários ou OCR com raciocínio, um VLM como o Qwen-VL-OCR é o padrão atual.

## Entregue

Esta lição produz:

- `outputs/prompt-ocr-stack-picker.md` — um prompt que escolhe entre Tesseract / PaddleOCR / Donut / VLM-OCR dados o tipo de documento, o idioma e a estrutura.
- `outputs/skill-ctc-decoder.md` — uma skill que escreve decodificadores CTC guloso e beam-search do zero, incluindo normalização por comprimento.

## Exercícios

1. **(Fácil)** Treine o TinyCRNN em strings numéricas aleatórias de 5 dígitos por 500 passos. Reporte a CER em um conjunto retido.
2. **(Médio)** Substitua a decodificação gulosa por beam search (`beam_width=5`). Reporte o delta de CER. Em quais entradas o beam search vence?
3. **(Difícil)** Use o PaddleOCR em um conjunto de 20 recibos, extraia os itens de linha e calcule o F1 contra a verdade de base rotulada manualmente para pares `{item_name, price}`.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| OCR | "Texto a partir de pixels" | Transformar regiões de imagem em sequências de caracteres |
| CTC | "Perda sem alinhamento" | Perda que treina um modelo de sequência sem rótulos por passo de tempo; marginaliza sobre alinhamentos |
| CRNN | "Modelo clássico de OCR" | Extrator de features conv + BiLSTM + CTC; a linha de base de 2015 ainda usada em produção |
| Donut | "OCR ponta a ponta" | Encoder ViT + decoder de texto; emite JSON diretamente da imagem |
| Parsing de layout | "Encontrar regiões" | Detectar e rotular regiões de Título/Tabela/Figura/Parágrafo em um documento |
| Ordem de leitura | "Sequência do texto" | Ordenação das regiões reconhecidas em uma frase; trivial para alfabeto latino, não trivial para layouts mistos |
| CER / WER | "Taxas de erro" | Distância de Levenshtein / comprimento de referência em granularidade de caractere ou palavra |
| VLM-OCR | "LLM que lê" | Um modelo visão-linguagem treinado ou instruído por prompt para tarefas de OCR; SOTA atual em documentos complexos |

## Leitura complementar

- [CRNN (Shi et al., 2015)](https://arxiv.org/abs/1507.05717) — a arquitetura original CNN+RNN+CTC
- [CTC (Graves et al., 2006)](https://www.cs.toronto.edu/~graves/icml_2006.pdf) — o artigo original da CTC; densamente recheado com as ideias algorítmicas
- [Donut (Kim et al., 2022)](https://arxiv.org/abs/2111.15664) — transformer para compreensão de documentos sem OCR
- [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) — a stack open-source de OCR em produção
