# Síntese de Fala (TTS) — Do Tacotron ao F5 e Kokoro

> O ASR inverte fala para texto; o TTS inverte texto para fala. A stack de 2026 tem três partes: texto → tokens, tokens → mel, mel → forma de onda. Cada parte tem um modelo padrão que cabe em um laptop.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 6 · 02 (Espectrogramas e Mel), Fase 5 · 09 (Seq2Seq), Fase 7 · 05 (Transformer Completo)
**Tempo:** ~75 minutos

## O problema

Você tem uma string: "Por favor, lembre-me de regar as plantas às 18h." Você precisa de um clipe de áudio de 3 segundos que soe natural, tenha prosódia correta (pausas, ênfase), pronuncie "plantas" com a vogal certa e rode em menos de 300 ms em uma CPU para um assistente de voz ao vivo. Você também precisa trocar vozes, lidar com entrada com alternância de idiomas ("remind me at 6 pm, daijoubu?") e não passar vergonha com nomes próprios.

Pipelines modernos de TTS se parecem com isto:

1. **Frontend de texto.** Normaliza texto (datas, números, e-mails), converte para fonemas ou tokens de subpalavra, prevê características de prosódia.
2. **Modelo acústico.** Texto → espectrograma mel. Tacotron 2 (2017), FastSpeech 2 (2020), VITS (2021), F5-TTS (2024), Kokoro (2024).
3. **Vocoder.** Mel → forma de onda. WaveNet (2016), WaveRNN, HiFi-GAN (2020), BigVGAN (2022), vocoders de codec neural em 2024+.

Em 2026 a divisão entre modelo acústico + vocoder se mistura com modelos ponta a ponta de difusão e flow-matching. Mas o modelo mental de três partes ainda se mantém para depuração.

## O conceito

![Tacotron, FastSpeech, VITS, F5/Kokoro lado a lado](../assets/tts.svg)

**Tacotron 2 (2017).** Seq2seq: embedding de caractere → encoder BiLSTM → atenção sensível à localização → decoder LSTM autorregressivo emite frames mel. Lento (AR), instável em textos longos. Ainda citado como linha de base.

**FastSpeech 2 (2020).** Não autorregressivo. Um preditor de duração informa quantos frames mel cada fonema recebe. 1 passada, 10× mais rápido que o Tacotron. Perde um pouco de naturalidade (alinhamento monotônico), mas roda em todo lugar.

**VITS (2021).** Treina em conjunto encoder + duração baseada em fluxo + vocoder HiFi-GAN ponta a ponta com inferência variacional. Alta qualidade, modelo único. TTS open-source dominante de 2022–2024. Variantes: YourTTS (múltiplos locutores zero-shot), XTTS v2 (2024, Coqui).

**F5-TTS (2024).** Diffusion transformer sobre flow matching. Prosódia natural, clonagem de voz zero-shot com 5 segundos de áudio de referência. No topo dos leaderboards open-source de TTS em 2026. 335M de parâmetros.

**Kokoro (2024).** Pequeno (82M), executável em CPU, melhor TTS em inglês da categoria para uso em tempo real. Vocabulário fechado apenas em inglês, Apache-2.0.

**OpenAI TTS-1-HD, ElevenLabs v2.5, Google Chirp-3.** Estado da arte comercial. As tags de emoção da ElevenLabs v2.5 ("[sussurrado]", "[rindo]") e vozes de personagens dominam a produção de audiolivros em 2026.

### Evolução dos vocoders

| Era | Vocoder | Latência | Qualidade |
|-----|---------|----------|-----------|
| 2016 | WaveNet | apenas offline | SOTA no lançamento |
| 2018 | WaveRNN | ~tempo real | boa |
| 2020 | HiFi-GAN | 100× tempo real | quase humana |
| 2022 | BigVGAN | 50× tempo real | generaliza entre locutores/idiomas |
| 2024 | SNAC, DAC (codecs neurais) | integrado com modelos AR | tokens discretos, eficiente em bits |

Em 2026 a maioria dos modelos de "TTS" são ponta a ponta do texto até a forma de onda; o espectrograma mel é uma representação interna.

### Avaliação

- **MOS (Mean Opinion Score).** Escala 1–5, feita por avaliadores humanos. Ainda o padrão ouro; dolorosamente lento.
- **CMOS (Comparative MOS).** Preferência A-vs-B. Intervalos de confiança mais estreitos por anotação.
- **UTMOS, DNSMOS.** Preditores neurais de MOS sem referência. Usados para leaderboards.
- **CER (Character Error Rate) via ASR.** Passe a saída do TTS pelo Whisper, calcule o CER contra o texto de entrada. Proxy para inteligibilidade.
- **SECS (Speaker Embedding Cosine Similarity).** Qualidade de clonagem de voz.

Números de 2026 no LibriTTS test-clean:

| Modelo | UTMOS | CER (via Whisper) | Tamanho |
|--------|-------|-------------------|---------|
| Verdade fundamental (Ground truth) | 4,08 | 1,2% | — |
| F5-TTS | 3,95 | 2,1% | 335M |
| XTTS v2 | 3,81 | 3,5% | 470M |
| VITS | 3,62 | 3,1% | 25M |
| Kokoro v0.19 | 3,87 | 1,8% | 82M |
| Parler-TTS Large | 3,76 | 2,8% | 2,3B |

```figure
sp-tts-stack
```

## Construa na prática

### Passo 1: fonemizar a entrada

```python
from phonemizer import phonemize
ph = phonemize("Hello world", language="en-us", backend="espeak")
# 'həloʊ wɜːld'
```

Fonemas são a ponte universal. Evite alimentar texto bruto para qualquer modelo abaixo do nível de qualidade do VITS.

### Passo 2: rodar o Kokoro (padrão CPU de 2026)

```python
from kokoro import KPipeline
tts = KPipeline(lang_code="a")  # "a" = Inglês Americano
audio, sr = tts("Please remind me to water the plants at 6 pm.", voice="af_bella")
# audio: tensor float32, sr=24000
```

Roda offline, arquivo único, 82M de parâmetros.

### Passo 3: rodar o F5-TTS com clonagem de voz

```python
from f5_tts.api import F5TTS
tts = F5TTS()
wav = tts.infer(
    ref_file="my_voice_5s.wav",
    ref_text="The quick brown fox jumps over the lazy dog.",
    gen_text="Please remind me to water the plants.",
)
```

Passe um clipe de referência de 5 segundos + sua transcrição; o F5 clona prosódia e timbre.

### Passo 4: vocoder HiFi-GAN do zero

Grande demais para caber em um script de tutorial, mas o formato é:

```python
class HiFiGAN(nn.Module):
    def __init__(self, mel_channels=80, upsample_rates=[8, 8, 2, 2]):
        super().__init__()
        # 4 blocos de upsample, total 256x para ir da taxa mel para a taxa de áudio
        ...
    def forward(self, mel):
        return self.blocks(mel)  # -> forma de onda
```

Treinamento: adversarial (discriminador em janelas curtas) + perda de reconstrução de espectrograma mel + perda de feature-matching. Commoditizado — use checkpoints pré-treinados do repositório `hifi-gan` ou nvidia-NeMo.

### Passo 5: o pipeline completo (pseudocódigo)

```python
text = "Please remind me at 6 pm."
phones = phonemize(text)
mel = acoustic_model(phones, speaker=alice)      # [T, 80]
wav = vocoder(mel)                                # [T * 256]
soundfile.write("out.wav", wav, 24000)
```

## Use na prática

A stack de 2026:

| Situação | Escolha |
|----------|---------|
| Assistente de voz em inglês em tempo real | Kokoro (CPU) ou XTTS v2 (GPU) |
| Clonagem de voz a partir de referência de 5 s | F5-TTS |
| Vozes comerciais de personagens | ElevenLabs v2.5 |
| Narração de audiolivros | ElevenLabs v2.5 ou XTTS v2 + fine-tuning |
| Idioma com poucos recursos | Treinar VITS em 5–20 h de dados no idioma-alvo |
| Expressivo / tags de emoção | ElevenLabs v2.5 ou fine-tuning de StyleTTS 2 |

Líder open-source em 2026: **F5-TTS para qualidade, Kokoro para eficiência**. Não recorra ao Tacotron a menos que você seja um historiador.

## Armadilhas

- **Sem normalizador de texto.** "Dr. Smith" lê como "Doutor" ou "Drive"? "2026" como "dois mil e vinte e seis" ou "dois zero dois seis"? Normalize ANTES do fonemizador.
- **Nomes próprios fora do vocabulário (OOV).** "Ghumare" → "ghyu-mair"? Envie um modelo fallback grafema-para-fonema para tokens desconhecidos.
- **Clipping.** A saída do vocoder raramente sofre clipping, mas incompatibilidade de escala mel na inferência pode ultrapassar ±1,0. Sempre aplique `np.clip(wav, -1, 1)`.
- **Incompatibilidade de taxa de amostragem.** O Kokoro gera 24 kHz; seu pipeline downstream espera 16 kHz → faça resample ou tenha aliasing.

## Entregue

Salve como `outputs/skill-tts-designer.md`. Projete um pipeline de TTS para uma determinada voz, latência e idioma-alvo.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Constrói um dicionário de fonemas a partir de um vocabulário simples, estima a duração por fonema e imprime um cronograma "mel" simulado.
2. **Médio.** Instale o Kokoro, sintetize a mesma frase com a voz `af_bella` e `am_adam`. Compare as durações de áudio e a qualidade subjetiva.
3. **Difícil.** Grave um clipe de referência de 5 segundos seu. Use o F5-TTS para cloná-lo. Reporte o SECS entre a referência e a saída clonada.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Fonema | Unidade sonora | Classe sonora abstrata; 39 em inglês (ARPABet). |
| Preditor de duração | Quanto tempo cada fonema dura | Saída de modelo não-AR; frames inteiros por fonema. |
| Vocoder | Mel → forma de onda | Rede neural mapeando espectrograma mel para amostras brutas. |
| HiFi-GAN | Vocoder padrão | Baseado em GAN; dominante em 2020–2024. |
| MOS | Qualidade subjetiva | Pontuação média de opinião 1–5 de avaliadores humanos. |
| SECS | Métrica de clonagem de voz | Similaridade de cosseno entre embedding do locutor alvo e de saída. |
| F5-TTS | SOTA open-source de 2024 | Difusão com flow-matching; clonagem zero-shot. |
| Kokoro | Líder em inglês para CPU | Modelo de 82M de parâmetros, Apache 2.0. |

## Leitura complementar

- [Shen et al. (2017). Tacotron 2](https://arxiv.org/abs/1712.05884) — a linha de base seq2seq.
- [Kim, Kong, Son (2021). VITS](https://arxiv.org/abs/2106.06103) — ponta a ponta baseado em fluxo.
- [Chen et al. (2024). F5-TTS](https://arxiv.org/abs/2410.06885) — SOTA open-source atual.
- [Kong, Kim, Bae (2020). HiFi-GAN](https://arxiv.org/abs/2010.05646) — o vocoder que ainda vai para produção em 2026.
- [Kokoro-82M on HuggingFace](https://huggingface.co/hexgrad/Kokoro-82M) — TTS em inglês amigável para CPU de 2024.
