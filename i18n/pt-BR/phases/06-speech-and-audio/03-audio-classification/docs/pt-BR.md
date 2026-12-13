# Classificação de Áudio — De k-NN em MFCCs até AST e BEATs

> Tudo, de "cachorro latindo vs sirene" até "qual idioma é este", é classificação de áudio. As características são mels. A arquitetura muda a cada década. A avaliação continua sendo AUC, F1 e recall por classe.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 6 · 02 (Espectrogramas e Mel), Fase 3 · 06 (CNNs), Fase 5 · 08 (CNNs e RNNs para Texto)
**Tempo:** ~75 minutos

## O problema

Você recebe um clipe de 10 segundos. Você quer saber: "o que é isso?" Som urbano (sirene, furadeira, cachorro), comando de voz (sim/não/parar), identificação de idioma (en/es/ar), emoção do locutor (raiva/neutro) ou som ambiental (interno/externo, burburinho). Tudo isso é *classificação de áudio*, e em 2026 a arquitetura de linha de base é madura: log-mel → CNN ou Transformer → softmax.

A dificuldade central não é a rede. São os dados. Datasets de áudio têm desbalanceamento brutal de classes, forte mudança de domínio (limpo vs ruidoso) e ruído de rótulo (quem decidiu "burburinho urbano" vs "ruído de restaurante"?). 80% do problema é curadoria, aumento de dados e avaliação, não trocar CNN por Transformer.

## O conceito

![Escada da classificação de áudio: k-NN em MFCCs para AST e BEATs](../assets/audio-classification.svg)

**k-NN em MFCCs (a linha de base dos anos 1990).** Achate os MFCCs por clipe, calcule a similaridade de cosseno com um banco rotulado e retorne o voto majoritário dos K melhores. Surpreendentemente forte em datasets limpos e pequenos (Speech Commands, ESC-50). Roda sem GPU.

**CNN 2D em log-mels (2015–2019).** Trate o log-mel `(T, n_mels)` como uma imagem. Aplique estilo ResNet-18 ou VGG. Faça global mean pooling no eixo do tempo. Softmax sobre as classes. Ainda é a linha de base na maioria das competições do Kaggle em 2026.

**Audio Spectrogram Transformer, AST (2021–2024).** Divida o log-mel em patches (ex.: patches 16×16), adicione embeddings de posição e alimente um ViT. Estado da arte no AudioSet (mAP 0,485) para aprendizado supervisionado.

**BEATs e WavLM-base (2024–2026).** Pré-treinamento autossupervisionado em milhões de horas. Faça fine-tuning na sua tarefa com 1–10% dos dados supervisionados de que você precisaria. Em 2026 este é o ponto de partida padrão para áudio que não é fala. O BEATs-iter3 supera o AST por 1–2 mAP no AudioSet usando 1/4 do poder computacional.

**Encoder do Whisper como backbone congelado (2024).** Pegue o encoder do Whisper, descarte o decoder e anexe um classificador linear. Quase SOTA em identificação de idioma e classificação simples de eventos com zero aumento de áudio. A linha de base "almoço grátis".

### Desbalanceamento de classes é o verdadeiro desafio

ESC-50: 50 classes, 40 clipes cada — balanceado, fácil. UrbanSound8K: 10 classes, desbalanceado 10:1. AudioSet: 632 classes com uma cauda longa de 100.000:1. Técnicas que funcionam:

- Amostragem balanceada durante o treinamento (não na avaliação).
- Mixup: interpolar linearmente dois clipes (e seus rótulos) como aumento de dados.
- SpecAugment: mascarar faixas aleatórias de tempo e frequência. Simples; crítico.

### Avaliação

- Multiclasse exclusivo (Speech Commands): acurácia top-1, acurácia top-5.
- Multiclasse multirrótulo (AudioSet, estilo UrbanSound): mean average precision (mAP).
- Fortemente desbalanceado: recall por classe + macro F1.

Números de 2026 que você deve conhecer:

| Benchmark | Linha de base | SOTA 2026 | Fonte |
|-----------|---------------|-----------|-------|
| ESC-50 | 82% (AST) | 97,0% (BEATs-iter3) | Artigo BEATs (2024) |
| AudioSet mAP | 0,485 (AST) | 0,548 (BEATs-iter3) | Leaderboard HEAR 2026 |
| Speech Commands v2 | 98% (CNN) | 99,0% (Audio-MAE) | Resultados HEAR v2 |

```figure
mfcc-pipeline
```

## Construa na prática

### Passo 1: extrair características

```python
def featurize_mfcc(signal, sr, n_mfcc=13, n_mels=40, frame_len=400, hop=160):
    mag = stft_magnitude(signal, frame_len, hop)
    fb = mel_filterbank(n_mels, frame_len, sr)
    mels = apply_filterbank(mag, fb)
    log = log_transform(mels)
    return [dct_ii(frame, n_mfcc) for frame in log]
```

### Passo 2: resumo de comprimento fixo

```python
def summarize(mfcc_frames):
    n = len(mfcc_frames[0])
    mean = [sum(f[i] for f in mfcc_frames) / len(mfcc_frames) for i in range(n)]
    var = [
        sum((f[i] - mean[i]) ** 2 for f in mfcc_frames) / len(mfcc_frames) for i in range(n)
    ]
    return mean + var
```

Simples, porém forte: média + variância ao longo do tempo fornece um embedding fixo de 26 dimensões para um MFCC de 13 coeficientes. Roda instantaneamente. Superou linhas de base de redes neurais estado da arte no ESC-50 ainda em 2017.

### Passo 3: k-NN

```python
def cosine(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1e-12
    nb = math.sqrt(sum(x * x for x in b)) or 1e-12
    return dot / (na * nb)

def knn_classify(q, bank, labels, k=5):
    sims = sorted(range(len(bank)), key=lambda i: -cosine(q, bank[i]))[:k]
    votes = Counter(labels[i] for i in sims)
    return votes.most_common(1)[0][0]
```

### Passo 4: evoluir para CNN em log-mels

Em PyTorch:

```python
import torch.nn as nn

class AudioCNN(nn.Module):
    def __init__(self, n_mels=80, n_classes=50):
        super().__init__()
        self.body = nn.Sequential(
            nn.Conv2d(1, 32, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
            nn.Conv2d(32, 64, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
            nn.Conv2d(64, 128, 3, padding=1), nn.ReLU(),
            nn.AdaptiveAvgPool2d(1),
        )
        self.head = nn.Linear(128, n_classes)

    def forward(self, x):  # x: (B, 1, T, n_mels)
        return self.head(self.body(x).flatten(1))
```

3M de parâmetros. Treina em ~10 min no ESC-50 com uma única RTX 4090. Acurácia acima de 80%.

### Passo 5: fazer fine-tuning de um transformer de áudio pré-treinado (AST mostrado)

```python
from transformers import ASTFeatureExtractor, ASTForAudioClassification

ext = ASTFeatureExtractor.from_pretrained("MIT/ast-finetuned-audioset-10-10-0.4593")
model = ASTForAudioClassification.from_pretrained(
    "MIT/ast-finetuned-audioset-10-10-0.4593",
    num_labels=50,
    ignore_mismatched_sizes=True,
)

inputs = ext(audio, sampling_rate=16000, return_tensors="pt")
logits = model(**inputs).logits
```

O exemplo faz fine-tuning do AST a partir do Hub. O BEATs, o padrão de 2026, não está no Hugging Face Hub: baixe um checkpoint do [lançamento do BEATs em microsoft/unilm](https://github.com/microsoft/unilm/tree/master/beats) e carregue-o com as classes `BEATs` e `BEATsConfig` daquele repositório; o laço de fine-tuning mantém o mesmo formato.

## Use na prática

A stack de 2026:

| Situação | Comece com |
|----------|------------|
| Dataset minúsculo (<1000 clipes) | k-NN em médias de MFCC (sua linha de base) + aumento de áudio |
| Dataset médio (1K–100K) | Fine-tuning de BEATs ou AST |
| Dataset grande (>100K) | Treinar do zero ou fazer fine-tuning do encoder do Whisper |
| Tempo real, edge | CNN em 40-MFCC, quantizada para int8 (estilo KWS) |
| Multirrótulo (AudioSet) | BEATs-iter3 com perda BCE + mixup + SpecAugment |
| Identificação de idioma | MMS-LID, linha de base SpeechBrain VoxLingua107 |

Regra de decisão: **comece com um backbone congelado, não um modelo do zero**. Fazer fine-tuning de um cabeçalho no BEATs coloca você a 95% do SOTA em horas, não semanas.

## Entregue

Salve como `outputs/skill-classifier-designer.md`. Escolha arquitetura, aumentos de dados, estratégia de balanceamento de classes e métrica de avaliação para uma determinada tarefa de classificação de áudio.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Ele treina a linha de base k-NN MFCC em um dataset sintético de 4 classes (tons puros em diferentes alturas). Reporte a matriz de confusão.
2. **Médio.** Substitua `summarize` por [média, variância, assimetria, curtose]. O pooling de 4 momentos supera média+variância no mesmo dataset sintético?
3. **Difícil.** Usando `torchaudio`, treine uma CNN 2D no fold 1 do ESC-50. Reporte a acurácia de validação cruzada de 5 folds. Adicione SpecAugment (máscara de tempo = 20, máscara de frequência = 10) e reporte a diferença.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| AudioSet | O ImageNet do áudio | Dataset do YouTube do Google com 2M de clipes e 632 classes fracamente rotuladas. |
| ESC-50 | Benchmark pequeno de classificação | 50 classes × 40 clipes de sons ambientais. |
| AST | Audio Spectrogram Transformer | ViT em patches log-mel; SOTA de 2021. |
| BEATs | Áudio autossupervisionado | Modelo da Microsoft, iter3 lidera o AudioSet em 2026. |
| Mixup | Aumento por pares | `x = λ·x1 + (1-λ)·x2; y = λ·y1 + (1-λ)·y2`. |
| SpecAugment | Aumento baseado em máscara | Zera faixas aleatórias de tempo e frequência do espectrograma. |
| mAP | Principal métrica multirrótulo | Mean average precision entre classes e limiares. |

## Leitura complementar

- [Gong, Chung, Glass (2021). AST: Audio Spectrogram Transformer](https://arxiv.org/abs/2104.01778) — a arquitetura de referência de 2021–2024.
- [Chen et al. (2022, rev. 2024). BEATs: Audio Pre-Training with Acoustic Tokenizers](https://arxiv.org/abs/2212.09058) — o padrão de 2024+.
- [Park et al. (2019). SpecAugment](https://arxiv.org/abs/1904.08779) — o aumento de dados dominante em áudio.
- [Piczak (2015). ESC-50 dataset](https://github.com/karolpiczak/ESC-50) — benchmark de 50 classes que continua vivo.
- [Gemmeke et al. (2017). AudioSet](https://research.google.com/audioset/) — taxonomia de 632 classes do YouTube; ainda o padrão ouro.
