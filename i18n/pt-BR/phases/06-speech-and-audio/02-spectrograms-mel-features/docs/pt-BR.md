# Espectrogramas, Escala Mel e Características de Áudio

> Um espectrograma mel é uma imagem do som: tempo em um eixo, frequência no outro, com os bins de frequência espaçados na escala mel para corresponder à forma como as pessoas ouvem altura (pitch). Espectrogramas log-mel são o frontend fixo mais comum para modelos de fala e áudio, embora alguns modelos aprendam diretamente da forma de onda bruta, então o frontend precisa combinar com o modelo que você alimenta. Nesta lição você constrói a STFT, o banco de filtros mel, características log-mel e MFCCs do zero.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 6 · 01 (Fundamentos de Áudio)
**Tempo:** ~45 minutos

## O problema

Pegue um clipe de 10 segundos a 16 kHz. Isso dá 160.000 floats, todos em `[-1, 1]`, quase perfeitamente descorrelacionados com o rótulo "cachorro latindo" ou "a palavra gato". A forma de onda bruta contém a informação, mas em um formato que o modelo não consegue extrair facilmente. Dois fonemas idênticos falados com 100 ms de diferença têm amostras brutas completamente diferentes.

Um espectrograma resolve isso. Ele colapsa o detalhe temporal onde a percepção humana o ignora (oscilações de microssegundos) e preserva a estrutura onde a percepção presta atenção (quais frequências têm energia, em janelas de tempo de ~10–25 ms).

Espectrogramas mel vão além. Humanos percebem altura (pitch) logaritmicamente: 100 Hz vs 200 Hz soa "a mesma distância" que 1000 Hz vs 2000 Hz. A escala mel deforma o eixo de frequência para corresponder a isso. Um espectrograma na escala mel é a característica mais importante em ML de fala de 2010 até 2026.

## O conceito

![Escada de forma de onda para STFT, espectrograma mel e MFCC](../assets/mel-features.svg)

**STFT (Short-Time Fourier Transform).** Fatie a forma de onda em frames sobrepostos (típico: janela de 25 ms, hop de 10 ms = 400 amostras / 160 amostras a 16 kHz). Multiplique cada frame por uma função de janela (Hann é o padrão; Hamming tem um tradeoff ligeiramente diferente). Aplique FFT em cada frame. Empilhe os espectros de magnitude em uma matriz de formato `(n_frames, n_freq_bins)`. Esse é o seu espectrograma.

**Log-magnitude.** Magnitudes brutas abrangem 5–6 ordens de grandeza. Aplique `log(|X| + 1e-6)` ou `20 * log10(|X|)` para comprimir o alcance dinâmico. Todo pipeline de produção usa log-magnitude, não magnitude bruta.

**Escala mel.** A frequência `f` em Hz mapeia para mel `m` por $m = 2595 \cdot \log_{10}(1 + f / 700)$. O mapeamento é aproximadamente linear abaixo de 1 kHz e aproximadamente logarítmico acima. 80 bins mel cobrindo 0–8 kHz é a entrada padrão de ASR.

**Banco de filtros mel (Mel filterbank).** Um conjunto de filtros triangulares espaçados igualmente na escala mel. Cada filtro é uma soma ponderada de bins FFT adjacentes. Multiplicar a magnitude da STFT pela matriz do banco de filtros gera o espectrograma mel em uma única multiplicação de matrizes.

**Espectrograma log-mel.** `log(mel_spec + 1e-10)`. A entrada do Whisper. A entrada do Parakeet. A entrada do SeamlessM4T. O frontend universal de áudio em 2026.

**MFCCs.** Pegue o espectrograma log-mel, aplique uma DCT (tipo II) e mantenha os primeiros 13 coeficientes. Descorrelaciona as características e comprime ainda mais. Característica dominante até cerca de 2015, quando CNNs/Transformers em log-mels brutos alcançaram o mesmo nível. Ainda usada em reconhecimento de locutor (x-vectors, ECAPA).

**Compromisso de resolução.** FFT maior = melhor resolução em frequência, mas pior resolução no tempo. 25 ms / 10 ms é o padrão em ML de áudio; 50 ms / 12,5 ms para música; 5 ms / 2 ms para detecção de transientes (batidas de bateria, plosivas).

```figure
spectrogram-window
```

## Construa na prática

### Passo 1: enquadrar a forma de onda

```python
def frame(signal, frame_len, hop):
    n = 1 + (len(signal) - frame_len) // hop
    return [signal[i * hop : i * hop + frame_len] for i in range(n)]
```

Um clipe de 10 segundos a 16 kHz com `frame_len=400, hop=160` gera 998 frames.

### Passo 2: janela de Hann

```python
import math

def hann(N):
    return [0.5 * (1 - math.cos(2 * math.pi * n / (N - 1))) for n in range(N)]
```

Multiplique elemento a elemento antes da FFT. Remove o vazamento espectral causado pelo truncamento em extremidades não nulas.

### Passo 3: magnitude da STFT

```python
def stft_magnitude(signal, frame_len=400, hop=160):
    win = hann(frame_len)
    frames = frame(signal, frame_len, hop)
    return [magnitudes(dft([w * s for w, s in zip(win, f)])) for f in frames]
```

Em produção usa-se `torch.stft` ou `librosa.stft` (baseados em FFT, vetorizados). O laço aqui é pedagógico; ele roda em clipes curtos em `code/main.py`.

### Passo 4: banco de filtros mel

```python
def hz_to_mel(f):
    return 2595.0 * math.log10(1.0 + f / 700.0)

def mel_to_hz(m):
    return 700.0 * (10 ** (m / 2595.0) - 1)

def mel_filterbank(n_mels, n_fft, sr, fmin=0, fmax=None):
    fmax = fmax or sr / 2
    mels = [hz_to_mel(fmin) + (hz_to_mel(fmax) - hz_to_mel(fmin)) * i / (n_mels + 1)
            for i in range(n_mels + 2)]
    hzs = [mel_to_hz(m) for m in mels]
    bins = [int(h * n_fft / sr) for h in hzs]
    fb = [[0.0] * (n_fft // 2 + 1) for _ in range(n_mels)]
    for m in range(n_mels):
        for k in range(bins[m], bins[m + 1]):
            fb[m][k] = (k - bins[m]) / max(1, bins[m + 1] - bins[m])
        for k in range(bins[m + 1], bins[m + 2]):
            fb[m][k] = (bins[m + 2] - k) / max(1, bins[m + 2] - bins[m + 1])
    return fb
```

80 mels cobrindo 0–8 kHz com `n_fft=400` gera uma matriz `(80, 201)`. Multiplique a magnitude da STFT `(n_frames, 201)` pela transposta para obter o espectrograma mel `(n_frames, 80)`.

### Passo 5: log-mel

```python
def log_mel(mel_spec, eps=1e-10):
    return [[math.log(max(v, eps)) for v in frame] for frame in mel_spec]
```

Alternativas comuns: `librosa.power_to_db` (dB normalizado por referência), `10 * log10(power + eps)`. O Whisper usa uma rotina mais elaborada de recorte + normalização (veja `log_mel_spectrogram` no Whisper).

### Passo 6: MFCCs

```python
def dct_ii(x, n_coeffs):
    N = len(x)
    return [
        sum(x[n] * math.cos(math.pi * k * (2 * n + 1) / (2 * N)) for n in range(N))
        for k in range(n_coeffs)
    ]
```

Aplique a DCT a cada frame log-mel e mantenha os primeiros 13 coeficientes. Essa é a sua matriz MFCC. O primeiro coeficiente geralmente é descartado (ele codifica a energia global).

## Use na prática

A stack de 2026:

| Tarefa | Características |
|--------|-----------------|
| ASR (Whisper, Parakeet, SeamlessM4T) | 80 log-mels, hop de 10 ms, janela de 25 ms |
| Modelo acústico TTS (VITS, F5-TTS, Kokoro) | 80 mels, hop de 5–12 ms para controle temporal fino |
| Classificação de áudio (AST, PANNs, BEATs) | 128 log-mels, hop de 10 ms |
| Embedding de locutor (ECAPA-TDNN, WavLM) | 80 log-mels ou SSL em forma de onda bruta |
| Música (MusicGen, Stable Audio 2) | Tokens discretos do EnCodec (não mels) |
| Detecção de palavra-chave (Keyword spotting) | 40 MFCCs para dispositivos minúsculos |

Regra prática: **se você não está trabalhando com música, comece com 80 log-mels.** O ônus da prova recai sobre qualquer desvio.

## Armadilhas que ainda vão para produção em 2026

- **Incompatibilidade na contagem de mels.** Treinar com 80 mels, inferir com 128 mels. Falha silenciosa. Registre o formato da característica em ambas as pontas.
- **Incompatibilidade da taxa de amostragem a montante.** Mels calculados a 22,05 kHz parecem diferentes dos de 16 kHz. Corrija a `sr` *antes* da extração de características.
- **dB vs log.** O Whisper espera log-mel, não dB-mel. Alguns pipelines da HF detectam automaticamente; seu código personalizado não fará isso.
- **Deriva de normalização.** Normalização por enunciado durante o treinamento, normalização global durante a inferência. Bug de produção que dobra o WER.
- **Vazamento por padding.** Preencher com zeros o final de um clipe produz um espectro plano nos frames finais. Faça padding simétrico ou por replicação.

## Entregue

Salve como `outputs/skill-feature-extractor.md`. A skill escolhe o tipo de característica, contagem de mels, frame/hop e normalização para um determinado modelo alvo.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Ele sintetiza um chirp (frequência varrida de 200 → 4000 Hz) e imprime o bin mel argmax por frame. Plote (opcional) e confirme que ele acompanha a varredura.
2. **Médio.** Execute novamente com `n_mels` em `{40, 80, 128}` e `frame_len` em `{200, 400, 800}`. Meça a largura de banda do pico nítido ao longo do eixo do tempo. Qual combinação resolve melhor o chirp?
3. **Difícil.** Implemente `power_to_db` e compare a acurácia de ASR de um classificador CNN minúsculo no AudioMNIST usando (a) log-mel bruto, (b) dB-mel com `ref=max`, (c) MFCC-13 + delta + delta-delta. Reporte a acurácia top-1.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Frame | Uma fatia | Pedaço de 25 ms de forma de onda enviado para uma FFT. |
| Hop | Passo (stride) | Amostras entre frames consecutivos; 10 ms é o padrão de ASR. |
| Janela | Coisa de Hann/Hamming | Multiplicador ponto a ponto que atenua as bordas do frame até zero. |
| STFT | Gerador de espectrograma | FFT enquadrada + janelada; gera matriz tempo × frequência. |
| Mel | Frequência deformada | Escala de percepção logarítmica; `m = 2595·log10(1 + f/700)`. |
| Banco de filtros | A matriz | Filtros triangulares que projetam a STFT nos bins mel. |
| Log-mel | Entrada do Whisper | `log(mel_spec + eps)`; padronizada em 2026. |
| MFCC | Característica das antigas | DCT do log-mel; 13 coeficientes, descorrelacionados. |

## Leitura complementar

- [Davis, Mermelstein (1980). Comparison of parametric representations for monosyllabic word recognition](https://ieeexplore.ieee.org/document/1163420) — o artigo do MFCC.
- [Stevens, Volkmann, Newman (1937). A Scale for the Measurement of the Psychological Magnitude Pitch](https://pubs.aip.org/asa/jasa/article-abstract/8/3/185/735757/) — a escala mel original.
- [OpenAI — Whisper source, log_mel_spectrogram](https://github.com/openai/whisper/blob/main/whisper/audio.py) — leia a implementação de referência.
- [librosa feature extraction docs](https://librosa.org/doc/latest/api/feature.html) — referência para `mfcc`, `melspectrogram` e hop/janela.
- [NVIDIA NeMo — audio preprocessing](https://docs.nvidia.com/deeplearning/nemo/user-guide/docs/en/main/asr/asr_all.html#featurizers) — pipeline em escala de produção para os modelos Parakeet + Canary.
