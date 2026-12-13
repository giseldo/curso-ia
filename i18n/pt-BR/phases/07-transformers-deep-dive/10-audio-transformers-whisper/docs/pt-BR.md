# Audio Transformers — Arquitetura Whisper

> Áudio é uma imagem de frequência ao longo do tempo. O Whisper é um ViT que consome espectrogramas mel e responde falando de volta.

**Tipo:** Aprender
**Linguagens:** Python, Rust
**Pré-requisitos:** Fase 7 · 05 (Transformer Completo), Fase 7 · 08 (Encoder-Decoder), Fase 7 · 09 (ViT)
**Tempo:** ~45 minutos

## O problema

Antes do Whisper (OpenAI, Radford et al. 2022), reconhecimento automático de fala (ASR) estado da arte significava wav2vec 2.0 e HuBERT — extratores de features autossupervisionados mais uma cabeça ajustada por fine-tuning. Alta qualidade, pipelines de dados caros, frágeis entre domínios. O reconhecimento de fala multilíngue exigia modelos separados por família linguística.

O Whisper fez três apostas:

1. **Treinar em tudo.** 680.000 horas de áudio com rotulagem fraca coletadas da internet em 97 idiomas. Sem corpus acadêmico limpo. Sem rótulos de fonemas.
2. **Modelo único multitarefa.** Um decoder treinado conjuntamente em transcrição, tradução, detecção de atividade de voz, identificação de idioma e marcação de tempo (timestamps) via tokens de tarefa.
3. **Transformer encoder-decoder padrão.** O encoder consome espectrogramas log-mel. O decoder produz tokens de texto de forma autorregressiva. Sem vocoder, sem CTC, sem HMM.

O resultado: o Whisper large-v3 é robusto a sotaques, ruído e idiomas que têm zero dados limpos rotulados. É o front-end de fala padrão para todo assistente de voz open-source e para a maioria dos comerciais em 2026.

## O conceito

![Pipeline do Whisper: áudio → mel → encoder → decoder → texto](../assets/whisper.svg)

### Passo 1 — reamostrar + janelar

Áudio a 16 kHz. Corte/preencha (pad) para 30 segundos. Calcule o espectrograma log-mel: 80 bins mel, passo (stride) de 10 ms → ~3.000 quadros × 80 features. Essa é a "imagem de entrada" que o Whisper enxerga.

### Passo 2 — tronco convolucional (convolutional stem)

Duas camadas Conv1D com kernel 3 e stride 2 reduzem os 3.000 quadros para 1.500. Reduz o comprimento da sequência pela metade sem adicionar muitos parâmetros.

### Passo 3 — encoder

Um encoder de transformer de 24 camadas (para o large) sobre 1.500 passos temporais. Codificação posicional senoidal, autoatenção, FFN com GELU. Produz estados ocultos `1.500 × 1.280`.

### Passo 4 — decoder

Um decoder de transformer de 24 camadas. Ele produz autorregressivamente tokens de um vocabulário BPE que é um superconjunto do vocabulário do GPT-2 com alguns tokens especiais específicos de áudio.

### Passo 5 — tokens de tarefa

O prompt do decoder começa com tokens de controle que dizem ao modelo o que fazer:

```
<|startoftranscript|>  <|en|>  <|transcribe|>  <|0.00|>
```

ou

```
<|startoftranscript|>  <|fr|>  <|translate|>   <|0.00|>
```

O modelo foi treinado nessa convenção. Você controla a tarefa pelo prefixo. O equivalente de 2026 ao ajuste por instruções, mas aplicado à fala.

### Passo 6 — saída

Beam search (largura 5) com um limiar de log-probabilidade. Timestamps são previstos a cada 0,02 segundo de áudio quando o token `<|notimestamps|>` está ausente.

### Tamanhos do Whisper

| Modelo | Parâmetros | Camadas | d_model | Cabeças | VRAM (fp16) |
|--------|------------|---------|---------|---------|-------------|
| Tiny | 39M | 4 | 384 | 6 | ~1 GB |
| Base | 74M | 6 | 512 | 8 | ~1 GB |
| Small | 244M | 12 | 768 | 12 | ~2 GB |
| Medium | 769M | 24 | 1024 | 16 | ~5 GB |
| Large | 1550M | 32 | 1280 | 20 | ~10 GB |
| Large-v3 | 1550M | 32 | 1280 | 20 | ~10 GB |
| Large-v3-turbo | 809M | 32 | 1280 | 20 | ~6 GB (decoder de 4 camadas) |

O Large-v3-turbo (2024) reduziu o decoder de 32 camadas para 4. Decodificação 8× mais rápida com <1 ponto de regressão em WER. Esse ganho de velocidade na decodificação é o motivo de o Whisper-turbo ser o padrão para agentes de voz em tempo real em 2026.

### O que o Whisper não faz

- Não faz diarização (quem está falando). Combine com pyannote para isso.
- Não faz streaming em tempo real nativamente — a janela de 30 segundos é fixa. Wrappers modernos (`faster-whisper`, `WhisperX`) acoplam streaming via VAD + sobreposição.
- Não tem contexto longo além de 30 s sem fatiamento externo. Funciona bem na prática porque a fala humana raramente precisa de contexto de longo alcance para transcrição.

### Panorama em 2026

| Tarefa | Modelo | Observações |
|--------|--------|-------------|
| ASR em inglês | Whisper-turbo, Moonshine | Moonshine é 4× mais rápido na borda |
| ASR multilíngue | Whisper-large-v3 | 97 idiomas |
| ASR em streaming | faster-whisper + VAD | Metas de 150 ms de latência alcançáveis |
| TTS | Piper, XTTS-v2, Kokoro | Padrão encoder-decoder, em formato semelhante ao Whisper |
| Áudio + linguagem | AudioLM, SeamlessM4T | Tokens de texto + tokens de áudio em um transformer |

```figure
n5-mel-decode
```

## Construa na prática

Veja `code/main.py`. Não treinamos o Whisper — construímos o pipeline de espectrograma log-mel + formatador de prompt de tokens de tarefa. Essas são as partes que você realmente toca em produção.

### Passo 1: sintetizar áudio

Gere uma onda senoidal de 1 segundo a 440 Hz amostrada a 16 kHz. 16.000 amostras.

### Passo 2: espectrograma log-mel (simplificado)

O espectrograma mel completo precisa de FFT. Fazemos uma versão simplificada de janelamento + energia por quadro que mostra o pipeline sem exigir `librosa`:

```python
def frame_signal(x, frame_size=400, hop=160):
    frames = []
    for start in range(0, len(x) - frame_size + 1, hop):
        frames.append(x[start:start + frame_size])
    return frames
```

Quadro = 25 ms, salto (hop) = 10 ms. Corresponde ao janelamento do Whisper. Energia por quadro substitui os bins mel para fins pedagógicos.

### Passo 3: preencher (pad) para 30 s

O Whisper sempre processa blocos de 30 segundos. Preencha (ou corte) o espectrograma para 3.000 quadros.

### Passo 4: construir os tokens de prompt

```python
def whisper_prompt(lang="en", task="transcribe", timestamps=True):
    tokens = ["<|startoftranscript|>", f"<|{lang}|>", f"<|{task}|>"]
    if not timestamps:
        tokens.append("<|notimestamps|>")
    return tokens
```

Essa é toda a superfície de controle de tarefa. Um prefixo de 4 tokens.

## Use na prática

```python
import whisper
model = whisper.load_model("large-v3-turbo")
result = model.transcribe("meeting.wav", language="en", task="transcribe")
print(result["text"])
print(result["segments"][0]["start"], result["segments"][0]["end"])
```

Mais rápido, compatível com OpenAI:

```python
from faster_whisper import WhisperModel
model = WhisperModel("large-v3-turbo", compute_type="int8_float16")
segments, info = model.transcribe("meeting.wav", vad_filter=True)
for s in segments:
    print(f"{s.start:.2f} - {s.end:.2f}: {s.text}")
```

**Quando escolher o Whisper em 2026:**

- ASR multilíngue com um único modelo.
- Transcrição robusta de áudio ruidoso e diverso.
- Pesquisa / protótipo de ASR — ponto de partida mais rápido.

**Quando escolher outra coisa:**

- Streaming de latência ultrabaixa na borda — Moonshine supera o Whisper com qualidade equivalente.
- IA conversacional em tempo real precisando de <200 ms — ASR dedicado para streaming.
- Diarização de locutores — o Whisper não faz isso; acople pyannote.

## Entregue

Veja `outputs/skill-asr-configurator.md`. A skill escolhe um modelo de ASR, parâmetros de decodificação e pipeline de pré-processamento para uma nova aplicação de fala.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Confirme que a contagem de quadros para um sinal de 1 segundo a 16 kHz com salto de 10 ms é ~100 quadros. Para 30 segundos: ~3.000 quadros.
2. **Médio.** Construa o espectrograma log-mel completo usando `numpy.fft`. Verifique se os 80 bins mel batem com `librosa.feature.melspectrogram(n_mels=80)` dentro do erro numérico.
3. **Difícil.** Implemente inferência em streaming: fatie o áudio em janelas de 10 s com 2 s de sobreposição, execute o Whisper em cada bloco e mescle as transcrições. Meça a taxa de erro de palavras (WER) contra passada única em uma amostra de podcast de 5 minutos.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Espectrograma mel | "Imagem do áudio" | Representação 2D: bins de frequência em um eixo, quadros de tempo no outro; energia em escala log por célula. |
| Log-mel | "O que o Whisper enxerga" | Espectrograma mel passado por log; aproxima a percepção humana de volume. |
| Quadro (Frame) | "Uma fatia de tempo" | Uma janela de 25 ms de amostras; sobrepondo com passo de 10 ms. |
| Token de tarefa | "Prefixo de prompt para fala" | Tokens especiais como `<\|transcribe\|>` / `<\|translate\|>` no prompt do decoder. |
| Detecção de atividade de voz (VAD) | "Encontrar a fala" | Porta que remove silêncio antes do ASR; reduz o custo drasticamente. |
| CTC | "Connectionist Temporal Classification" | Função de perda clássica de ASR para treinamento sem alinhamento; o Whisper NÃO a usa. |
| Whisper-turbo | "Decoder pequeno, encoder completo" | Encoder do large-v3 + decoder de 4 camadas; decodificação 8× mais rápida. |
| Faster-whisper | "O wrapper de produção" | Reimplementação em CTranslate2; quantização int8; 4× mais rápido que a referência da OpenAI. |

## Leitura complementar

- [Radford et al. (2022). Robust Speech Recognition via Large-Scale Weak Supervision](https://arxiv.org/abs/2212.04356) — artigo do Whisper.
- [Repositório OpenAI Whisper](https://github.com/openai/whisper) — código de referência + pesos do modelo. Leia `whisper/model.py` para ver o tronco Conv1D + encoder + decoder de ponta a ponta em ~400 linhas.
- [OpenAI Whisper — `whisper/decoding.py`](https://github.com/openai/whisper/blob/main/whisper/decoding.py) — a lógica de beam-search + tokens de tarefa descrita nos Passos 5–6 está aqui; 500 linhas, totalmente legível.
- [Baevski et al. (2020). wav2vec 2.0: A Framework for Self-Supervised Learning of Speech Representations](https://arxiv.org/abs/2006.11477) — precursor; ainda tem features SOTA em alguns cenários.
- [SYSTRAN/faster-whisper](https://github.com/SYSTRAN/faster-whisper) — wrapper de produção, 4× mais rápido que a referência.
- [Jia et al. (2024). Moonshine: Speech Recognition for Live Transcription and Voice Commands](https://arxiv.org/abs/2410.15608) — ASR amigável para borda de 2024, formato parecido com Whisper, mas menor.
- [Blog da HuggingFace — "Fine-Tune Whisper For Multilingual ASR with 🤗 Transformers"](https://huggingface.co/blog/fine-tune-whisper) — receita canônica de fine-tuning incluindo pré-processador de espectrograma mel e tratamento de timestamps de tokens.
- [HuggingFace `modeling_whisper.py`](https://github.com/huggingface/transformers/blob/main/src/transformers/models/whisper/modeling_whisper.py) — implementação completa (encoder, decoder, atenção cruzada, geração) que espelha o diagrama de arquitetura da lição.
