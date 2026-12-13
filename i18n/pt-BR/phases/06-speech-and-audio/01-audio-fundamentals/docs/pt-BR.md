# Fundamentos de Áudio — Formas de Onda, Amostragem, Transformada de Fourier

> Formas de onda são o sinal bruto. Espectrogramas são a representação. Características Mel são o formato amigável para ML. Todo pipeline moderno de ASR e TTS percorre essa escada, e o primeiro degrau é entender amostragem e Fourier.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 1 · 06 (Vetores e Matrizes), Fase 1 · 14 (Distribuições de Probabilidade)
**Tempo:** ~45 minutos

## O problema

Um microfone produz um sinal de pressão ao longo do tempo. Sua rede neural consome tensores. Entre eles existe uma pilha de convenções que, quando violadas, geram bugs silenciosos: o modelo treina bem, mas o WER dobra, ou o TTS sai com chiado, ou um sistema de clonagem de voz memoriza o microfone em vez do locutor.

Todo bug em sistemas de fala remonta a uma de três perguntas:

1. Em qual taxa de amostragem os dados foram gravados e o que o modelo espera?
2. O sinal sofreu aliasing?
3. Você está operando sobre amostras brutas ou sobre uma representação em frequência?

Acerte essas três e o restante da Fase 6 será tratável. Erre e até o Whisper-Large-v4 produzirá lixo.

## O conceito

![Forma de onda, amostragem, DFT e bins de frequência visualizados](../assets/audio-fundamentals.svg)

**Forma de onda (Waveform).** Um array unidimensional de floats em `[-1.0, 1.0]`. Indexado pelo número da amostra. Para converter para segundos, divida pela taxa de amostragem: `t = n / sr`. Um clipe de 10 segundos a 16 kHz é um array de 160.000 floats.

**Taxa de amostragem (`sr`).** Quantas amostras por segundo. Taxas comuns em 2026:

| Taxa | Uso |
|------|-----|
| 8 kHz | Telefonia, VOIP legado. Nyquist a 4 kHz destrói consoantes. Evite para ASR. |
| 16 kHz | Padrão de ASR. Whisper, Parakeet, SeamlessM4T v2 todos consomem 16 kHz. |
| 22.05 kHz | Treinamento de vocoders TTS em modelos mais antigos. |
| 24 kHz | TTS moderno (Kokoro, F5-TTS, xTTS v2). |
| 44.1 kHz | Áudio de CD, música. |
| 48 kHz | Cinema, áudio profissional, TTS de alta fidelidade (VALL-E 2, NaturalSpeech 3). |

**Nyquist-Shannon.** Uma taxa de amostragem `sr` consegue representar sem ambiguidade frequências de até `sr/2`. O limite `sr/2` é a *frequência de Nyquist*. Energia acima de Nyquist sofre *aliasing* — é dobrada para baixo em frequências menores — e corrompe o sinal. Sempre aplique um filtro passa-baixa antes de fazer downsampling.

**Profundidade de bits (Bit depth).** PCM de 16 bits (int16 com sinal, intervalo ±32.767) é o formato universal de troca. 24 bits para música, float de 32 bits para DSP interno. Bibliotecas como `soundfile` leem int16, mas expõem arrays float32 em `[-1, 1]`.

**Transformada de Fourier.** Qualquer sinal finito é uma soma de senoides em diferentes frequências. A Transformada Discreta de Fourier (DFT) calcula, para `N` amostras, `N` coeficientes complexos — um por bin de frequência. O `bin k` mapeia para a frequência `k · sr / N` Hz. A magnitude é a amplitude naquela frequência; o ângulo é a fase.

**FFT.** Fast Fourier Transform: um algoritmo `O(N log N)` para a DFT quando `N` é uma potência de 2. Toda biblioteca de áudio usa FFT por baixo dos panos. Uma FFT de 1024 amostras a 16 kHz gera 512 bins de frequência utilizáveis cobrindo 0–8 kHz com resolução de 15,6 Hz.

**Enquadramento + janela (Framing + window).** Não aplicamos FFT em um clipe inteiro. Cortamos o sinal em *frames* sobrepostos (tipicamente 25 ms com passo/hop de 10 ms), multiplicamos cada frame por uma função de janela (Hann, Hamming) para eliminar descontinuidades nas bordas e então aplicamos FFT em cada frame. Essa é a Transformada de Fourier de Tempo Curto (STFT). A Lição 02 continua a partir daqui.

```figure
mel-scale
```

## Construa na prática

### Passo 1: ler um clipe e plotar a forma de onda

`code/main.py` usa apenas o módulo `wave` da stdlib para manter a demonstração livre de dependências. Em produção você usará `soundfile` ou `torchaudio.load` (ambos retornam tuplas `(waveform, sr)`):

```python
import soundfile as sf
waveform, sr = sf.read("clip.wav", dtype="float32")  # formato (T,), sr=int
```

### Passo 2: sintetizar uma onda senoidal a partir dos primeiros princípios

```python
import math

def sine(freq_hz, sr, seconds, amp=0.5):
    n = int(sr * seconds)
    return [amp * math.sin(2 * math.pi * freq_hz * i / sr) for i in range(n)]
```

Uma senoide de 440 Hz (Lá de concerto) a 16 kHz por 1 segundo tem 16.000 floats. Grave com `wave.open(..., "wb")` usando codificação PCM de 16 bits.

### Passo 3: calcular a DFT manualmente

```python
def dft(x):
    N = len(x)
    out = []
    for k in range(N):
        re = sum(x[n] * math.cos(-2 * math.pi * k * n / N) for n in range(N))
        im = sum(x[n] * math.sin(-2 * math.pi * k * n / N) for n in range(N))
        out.append((re, im))
    return out
```

`O(N²)` — bom para `N=256` para confirmar a corretude, inútil para áudio real. Código real chama `numpy.fft.rfft` ou `torch.fft.rfft`.

### Passo 4: encontrar a frequência dominante

O índice de pico de magnitude `k_star` mapeia para a frequência `k_star * sr / N`. Executar isso na senoide de 440 Hz deve retornar um pico no bin `440 * N / sr`.

### Passo 5: demonstrar aliasing

Amostre uma senoide de 7 kHz a 10 kHz (Nyquist = 5 kHz). O tom de 7 kHz está acima de Nyquist e se dobra para `10 − 7 = 3 kHz`. O pico da FFT aparece em 3 kHz. Essa é a demonstração clássica de aliasing e o motivo pelo qual todo DAC/ADC vem equipado com um filtro passa-baixa abrupto (brick-wall).

## Use na prática

A stack que você realmente vai colocar em produção em 2026:

| Tarefa | Biblioteca | Por quê |
|--------|------------|---------|
| Ler/gravar WAV/FLAC/OGG | `soundfile` (wrapper de libsndfile) | Mais rápida, estável, retorna float32. |
| Reamostrar (Resample) | `torchaudio.transforms.Resample` ou `librosa.resample` | Anti-aliasing correto embutido. |
| STFT / Mel | `torchaudio` ou `librosa` | Amigável para GPU; ecossistema PyTorch. |
| Streaming em tempo real | `sounddevice` ou `pyaudio` | Bindings PortAudio multiplataforma. |
| Inspecionar um arquivo | `ffprobe` ou `soxi` | CLI, rápido, reporta sr/canais/codec. |

Regra de decisão: **alinhe a taxa de amostragem antes de alinhar qualquer outra coisa**. O Whisper espera float32 mono a 16 kHz. Passe estéreo a 44,1 kHz e você obterá lixo que parece um bug do modelo.

## Entregue

Salve como `outputs/skill-audio-loader.md`. A skill ajuda a verificar se a entrada de áudio corresponde às expectativas do modelo downstream e faz o resampling corretamente quando não corresponder.

## Exercícios

1. **Fácil.** Sintetize uma mistura de 1 segundo de 220 Hz + 440 Hz + 880 Hz a 16 kHz. Execute a DFT. Confirme três picos nos bins esperados.
2. **Médio.** Grave um WAV de 3 segundos da sua voz a 48 kHz. Faça downsample para 16 kHz usando `torchaudio.transforms.Resample` (com anti-aliasing) e depois para 16 kHz usando decimação ingênua (pegando uma a cada três amostras). Aplique FFT em ambos. Onde o aliasing aparece?
3. **Difícil.** Construa a STFT do zero usando apenas `math` e a DFT do Passo 3. Tamanho de frame 400, hop 160, janela de Hann. Plote as magnitudes com `matplotlib.pyplot.imshow`. Esse é o espectrograma da Lição 02.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Taxa de amostragem | Quantas amostras por segundo | Frequência em Hz na qual o ADC mede o sinal. |
| Nyquist | A frequência máxima que você pode representar | `sr/2`; energia acima disso sofre aliasing para baixo. |
| Profundidade de bits | Resolução de cada amostra | `int16` = 65.536 níveis; `float32` = precisão de 24 bits em `[-1, 1]`. |
| DFT | A transformada de Fourier para sequências | `N` amostras → `N` coeficientes complexos de frequência. |
| FFT | A DFT rápida | Algoritmo `O(N log N)` que exige `N` = potência de 2. |
| Bin | Coluna de frequência | `k · sr / N` Hz; resolução = `sr / N`. |
| STFT | Espectrograma por baixo dos panos | FFT enquadrada + janelada ao longo do tempo. |
| Aliasing | Fantasmas de frequência estranhos | Energia acima de Nyquist espelhando para baixo em bins menores. |

## Leitura complementar

- [Shannon (1949). Communication in the Presence of Noise](https://people.math.harvard.edu/~ctm/home/text/others/shannon/entropy/entropy.pdf) — o artigo por trás do teorema da amostragem.
- [Smith — The Scientist and Engineer's Guide to Digital Signal Processing](https://www.dspguide.com/ch8.htm) — livro-texto canônico e gratuito de DSP.
- [librosa docs — audio primer](https://librosa.org/doc/latest/auto_tutorials/index.html) — guia prático com código.
- [Heinrich Kuttruff — Room Acoustics (6th ed.)](https://www.taylorfrancis.com/books/mono/10.1201/9781315372150/room-acoustics-heinrich-kuttruff) — referência do porquê áudio do mundo real não é uma senoide limpa.
- [Steve Eddins — FFT Interpretation notebook](https://blogs.mathworks.com/steve/2020/03/30/fft-spectrum-and-spectral-densities/) — intuição de bins de frequência esclarecida em 10 minutos.
