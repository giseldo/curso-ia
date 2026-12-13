# Codecs Neurais de Áudio — EnCodec, SNAC, Mimi, DAC e a Divisão Semântico-Acústica

> A geração de áudio em 2026 é quase toda baseada em tokens. EnCodec, SNAC, Mimi e DAC transformam formas de onda contínuas em sequências discretas que um transformer consegue prever. A divisão entre tokens semânticos e acústicos — primeiro codebook como semântico, o restante como acústico — é a mudança arquitetural mais importante desde o Transformer para áudio.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 6 · 02 (Espectrogramas), Fase 10 · 11 (Quantização), Fase 5 · 19 (Tokenização por Subpalavras)
**Tempo:** ~60 minutos

## O problema

Modelos de linguagem operam sobre tokens discretos. O áudio é contínuo. Se você quer um modelo estilo LLM para fala / música — MusicGen, Moshi, Sesame CSM, VibeVoice, Orpheus — você primeiro precisa de um **codec neural de áudio**: um encoder aprendido que discretiza o áudio em um pequeno vocabulário de tokens e um decoder correspondente que reconstrói a forma de onda.

Duas famílias surgiram:

1. **Codecs focados em reconstrução** — EnCodec, DAC. Otimizam a qualidade perceptual do áudio. Os tokens são "acústicos" — capturam tudo, incluindo identidade do locutor, timbre e ruído de fundo.
2. **Codecs focados em semântica** — Mimi (Kyutai), SpeechTokenizer. Forçam o primeiro codebook a codificar conteúdo linguístico / fonético (frequentemente destilando do WavLM). Os codebooks subsequentes são detalhes acústicos.

A percepção de 2024–2026: **um codec puro de reconstrução gera fala borrada quando você tenta gerar a partir de texto.** O LLM sobre tokens de codec precisa aprender tanto a estrutura da linguagem QUANTO a estrutura acústica no mesmo codebook, o que não escala. Separá-los — codebook semântico 0, codebooks acústicos 1–N — é o que faz o Moshi e o Sesame CSM funcionarem.

## O conceito

![Panorama dos quatro codecs: EnCodec, DAC, SNAC (multiescala), Mimi (semântico+acústico)](../assets/codec-comparison.svg)

### O truque central: Quantização Vetorial Residual (RVQ)

Em vez de um único codebook gigante (que precisaria de milhões de códigos para boa qualidade), todos os codecs modernos de áudio usam **RVQ**: uma cascata de pequenos codebooks. O primeiro codebook quantiza a saída do encoder; o segundo quantiza o resíduo; e assim por diante. Cada codebook tem 1024 códigos. 8 codebooks = vocabulário efetivo de $1024^8 = 10^{24}$.

Na inferência, o decoder soma todos os códigos escolhidos por frame para reconstruir.

### Os quatro codecs que importam em 2026

**EnCodec (Meta, 2022).** A linha de base. Encoder-decoder sobre forma de onda, gargalo RVQ. 24 kHz, 32 codebooks possíveis, padrão de 4 codebooks @ 1,5 kbps. Usa arquitetura `1D conv + transformer + 1D conv`. Usado pelo MusicGen.

**DAC (Descript, 2023).** RVQ com codebooks normalizados por L2, funções de ativação periódicas e perdas aprimoradas. Maior fidelidade de reconstrução entre todos os codecs abertos — às vezes indistinguível da fala original com 12 codebooks. 44,1 kHz banda completa.

**SNAC (Hubert Siuzdak, 2024).** RVQ multiescala — os codebooks grossos operam em uma taxa de frames menor que os finos. Modela o áudio hierarquicamente de forma eficaz: um "rascunho" grosso a ~12 Hz mais detalhes a 50 Hz. Usado pelo Orpheus-3B porque a estrutura hierárquica mapeia bem para geração baseada em LM.

**Mimi (Kyutai, 2024).** O divisor de águas de 2026. Taxa de frames de 12,5 Hz (extremamente baixa), 8 codebooks @ 4,4 kbps. O codebook 0 é **destilado do WavLM** — treinado para prever as características de conteúdo de fala do WavLM. Os codebooks 1–7 são resíduos acústicos. Essa divisão alimenta o Moshi (Lição 15) e o Sesame CSM.

### Taxas de frames importam para modelagem de linguagem

Menor taxa de frames = sequência mais curta = LM mais rápido.

| Codec | Taxa de frames | 1 s = N frames | Bom para |
|-------|----------------|----------------|----------|
| EnCodec-24k | 75 Hz | 75 | música, áudio geral |
| DAC-44.1k | 86 Hz | 86 | música de alta fidelidade |
| SNAC-24k (grosso) | ~12 Hz | 12 | eficiente para AR-LM |
| Mimi | 12,5 Hz | 12,5 | fala em streaming |

A 12,5 Hz, um enunciado de 10 segundos tem apenas 125 frames de codec — um transformer consegue prevê-los facilmente.

### Tokens semânticos vs acústicos

```text
frame_t → [semantic_token_t, acoustic_token_0_t, acoustic_token_1_t, ..., acoustic_token_6_t]
```

- **Token semântico (codebook 0 no Mimi).** Codifica o que foi dito — fonemas, palavras, conteúdo. Destilado do WavLM via uma perda auxiliar de predição.
- **Tokens acústicos (codebooks 1–7).** Codificam timbre, identidade do locutor, prosódia, ruído de fundo, detalhes finos.

Um LM AR prevê o token semântico primeiro (condicionado no texto) e depois prevê os tokens acústicos (condicionados no semântico + referência de locutor). Essa fatoração é o motivo pelo qual o TTS moderno consegue clonar vozes zero-shot: o modelo semântico cuida do conteúdo; o modelo acústico cuida do timbre.

### Qualidade de reconstrução em 2026 (bits por segundo, menor taxa de bits é melhor)

| Codec | Taxa de bits | PESQ | ViSQOL |
|-------|--------------|------|--------|
| Opus-20kbps | 20 kbps | 4,0 | 4,3 |
| EnCodec-6kbps | 6 kbps | 3,2 | 3,8 |
| DAC-6kbps | 6 kbps | 3,5 | 4,0 |
| SNAC-3kbps | 3 kbps | 3,3 | 3,8 |
| Mimi-4.4kbps | 4,4 kbps | 3,1 | 3,7 |

Codecs tradicionais como o Opus ainda vencem por bit em qualidade perceptual. Codecs neurais vencem em **tokens discretos** (que o Opus não produz) e **qualidade para modelos generativos** (o que o LM consegue fazer com esses tokens).

```figure
rvq-codec-cascade
```

## Construa na prática

### Passo 1: codificar com EnCodec

```python
from encodec import EncodecModel
import torch

model = EncodecModel.encodec_model_24khz()
model.set_target_bandwidth(6.0)  # kbps

wav = torch.randn(1, 1, 24000)
with torch.no_grad():
    encoded = model.encode(wav)
codes, scale = encoded[0]
# codes: (1, n_codebooks, n_frames), dtype=int64
```

`n_codebooks=8` a 6 kbps. Cada código é 0–1023 (10 bits).

### Passo 2: decodificar e medir a reconstrução

```python
with torch.no_grad():
    wav_recon = model.decode([(codes, scale)])

from torchaudio.functional import compute_deltas
import torch.nn.functional as F

mse = F.mse_loss(wav_recon[:, :, :wav.shape[-1]], wav).item()
```

### Passo 3: a divisão semântico-acústica (estilo Mimi)

```python
from moshi.models import loaders
mimi = loaders.get_mimi()

with torch.no_grad():
    codes = mimi.encode(wav)  # formato (1, 8, frames@12.5Hz)

semantic = codes[:, 0]
acoustic = codes[:, 1:]
```

O codebook semântico 0 é alinhado ao WavLM. Você pode treinar um transformer texto-para-semântico — vocabulário muito menor do que ir direto para o áudio. Então um decoder separado acústico-para-forma-de-onda condiciona em uma referência de locutor.

### Passo 4: por que um LM AR sobre tokens de codec funciona

Para um clipe de fala de 10 s a 12,5 Hz × 8 codebooks do Mimi:

```math
N_{\text{tokens}} = 10 \times 12.5 \times 8 = 1000 \text{ tokens}
```

1000 tokens é um contexto trivial para um transformer. Um transformer de 256M de parâmetros consegue gerar 10 segundos de fala em milissegundos em uma GPU moderna.

## Use na prática

Mapeie problema → codec:

| Tarefa | Codec |
|--------|-------|
| Geração geral de música | EnCodec-24k |
| Reconstrução de maior fidelidade | DAC-44.1k |
| LM AR sobre fala (TTS) | SNAC ou Mimi |
| Fala full-duplex em streaming | Mimi (12,5 Hz) |
| Biblioteca de efeitos sonoros com texto | EnCodec + condição T5 |
| Edição refinada de áudio | DAC + inpainting |

Regra prática: **se você está construindo um modelo generativo, comece com Mimi ou SNAC. Se está construindo um pipeline de compressão, use Opus.**

## Armadilhas

- **Codebooks demais.** Adicionar codebooks aumenta a fidelidade linearmente, mas também aumenta linearmente o comprimento da sequência do LM. Pare em 8–12.
- **Incompatibilidade de taxa de frames.** Treinar LM no Mimi a 12,5 Hz e depois fazer fine-tuning no EnCodec a 50 Hz falha silenciosamente.
- **Assumir que todos os codebooks são iguais.** No Mimi, o codebook 0 carrega o conteúdo; perdê-lo destrói a inteligibilidade. Perder o codebook 7 é quase imperceptível.
- **Usar qualidade de reconstrução como única métrica.** Um codec pode ter ótima reconstrução, mas ser inútil para geração baseada em LM se a estrutura semântica for ruim.

## Entregue

Salve como `outputs/skill-codec-picker.md`. Escolha um codec para uma determinada tarefa generativa ou de compressão.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Ele implementa um quantizador escalar + residual simples e mede o erro de reconstrução conforme você adiciona codebooks.
2. **Médio.** Instale `encodec` e compare 1, 4, 8, 32 codebooks em um clipe de fala separado. Plote PESQ ou MSE vs taxa de bits.
3. **Difícil.** Carregue o Mimi. Codifique um clipe. Substitua o codebook 0 por inteiros aleatórios; decodifique. Depois substitua o codebook 7 de forma semelhante. Compare as duas corrupções — a corrupção do codebook 0 deve destruir a inteligibilidade; a corrupção do codebook 7 mal deve alterar algo.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| RVQ | Quantização residual | Cascata de pequenos codebooks; cada um quantiza o resíduo anterior. |
| Taxa de frames | Velocidade do codec | Quantos frames de tokens por segundo. Menor = LM mais rápido. |
| Codebook semântico | Codebook 0 (Mimi) | Codebook destilado de características SSL; codifica conteúdo. |
| Codebooks acústicos | Todo o resto | Timbre, prosódia, ruído, detalhes finos. |
| PESQ / ViSQOL | Qualidade perceptual | Métricas objetivas que correlacionam com MOS. |
| EnCodec | Codec da Meta | A linha de base RVQ; usado pelo MusicGen. |
| Mimi | Codec da Kyutai | Taxa de frames de 12,5 Hz; divisão semântico-acústica; alimenta o Moshi. |

## Leitura complementar

- [Défossez et al. (2023). EnCodec](https://arxiv.org/abs/2210.13438) — a linha de base RVQ.
- [Kumar et al. (2023). Descript Audio Codec (DAC)](https://arxiv.org/abs/2306.06546) — maior fidelidade entre os abertos.
- [Siuzdak (2024). SNAC](https://arxiv.org/abs/2410.14411) — RVQ multiescala.
- [Kyutai (2024). Mimi codec](https://kyutai.org/codec-explainer) — divisão semântico-acústica, destilação do WavLM.
- [Borsos et al. (2023). AudioLM](https://arxiv.org/abs/2209.03143) — o paradigma em dois estágios semântico/acústico.
- [Zeghidour et al. (2021). SoundStream](https://arxiv.org/abs/2107.03312) — o codec RVQ original compatível com streaming.
