# Processamento de Áudio em Tempo Real

> Pipelines em lote processam um arquivo. Pipelines em tempo real processam os próximos 20 milissegundos antes que os próximos 20 cheguem. Toda IA conversacional, estúdio de transmissão e bot de telefonia vive e morre por esse orçamento de latência.

**Tipo:** Construir
**Linguagens:** Python
**Pré-requisitos:** Fase 6 · 02 (Espectrogramas), Fase 6 · 04 (ASR), Fase 6 · 07 (TTS)
**Tempo:** ~75 minutos

## O problema

Você quer um assistente de voz que pareça vivo. A latência conversacional humana na troca de turnos é de ~230 ms (do silêncio à resposta). Qualquer coisa acima de 500 ms parece robótica; acima de 1500 ms parece quebrada. O orçamento para um ciclo completo **ouvir → entender → responder → falar** em 2026 é:

| Estágio | Orçamento |
|---------|-----------|
| Microfone → buffer | 20 ms |
| VAD | 10 ms |
| ASR (streaming) | 150 ms |
| LLM (primeiro token) | 100 ms |
| TTS (primeiro chunk) | 100 ms |
| Renderização → alto-falante | 20 ms |
| **Total** | **~400 ms** |

O Moshi (Kyutai, 2024) registrou 200 ms em full-duplex. O GPT-4o-realtime (2024) registra ~320 ms. Pipelines em cascata em 2022 entregavam em 2500 ms. A melhoria de 10× veio de três técnicas: (1) streaming em todo lugar, (2) pipelining assíncrono com resultados parciais, (3) geração interrompível.

## O conceito

![Pipeline de áudio em streaming com ring buffer, portão VAD e interrupção](../assets/real-time.svg)

**Frame / chunk / janela.** O áudio em tempo real flui como blocos de tamanho fixo. Escolha comum: 20 ms (320 amostras a 16 kHz). Tudo a jusante deve acompanhar essa cadência.

**Ring buffer.** Buffer circular de tamanho fixo. A thread produtora escreve novos frames, a thread consumidora lê. Evita alocações no caminho crítico. Tamanho ≈ latência-máxima × taxa-de-amostragem; um anel de 2 segundos a 16 kHz = 32.000 amostras.

**VAD (Voice Activity Detection).** Bloqueia o trabalho downstream quando ninguém está falando. O Silero VAD 4.0 (2024) roda em <1 ms por frame de 30 ms na CPU. `webrtcvad` é a alternativa mais antiga.

**ASR em streaming.** Modelos que emitem transcrições parciais conforme o áudio chega. O Parakeet-CTC-0.6B em modo streaming (NeMo, 2024) alcança 2–5% de WER a 320 ms de latência. O Whisper-Streaming (Macháček et al., 2023) divide o Whisper em chunks para quase-streaming a ~2 s de latência.

**Interrupção.** Quando o usuário fala enquanto o assistente está falando, você deve (a) detectar o barge-in, (b) parar o TTS, (c) descartar o restante da saída do LLM. Tudo em até 100 ms, ou o usuário percebe um assistente surdo.

**Transporte WebRTC Opus.** Frames de 20 ms, 48 kHz, taxa de bits adaptativa de 8–128 kbps. Padrão para navegador e mobile. LiveKit, Daily.co e Pion são as stacks de 2026 para construir apps de voz.

**Jitter buffer.** Pacotes de rede chegam fora de ordem / atrasados. O jitter buffer reordena e suaviza; pequeno demais → falhas audíveis, grande demais → latência. 60–80 ms típico.

### Armadilhas comuns

- **Contenção de threads.** O GIL do Python + modelos pesados pode deixar a thread de áudio sem CPU. Use uma biblioteca de áudio com callback em C (sounddevice, PortAudio) e mantenha o Python fora do caminho crítico.
- **Latência de conversão de taxa de amostragem.** Fazer resampling dentro do pipeline adiciona 5–20 ms. Ou faça resample antes ou use um resampler de latência zero (PolyPhase, `soxr_hq`).
- **Aquecimento do TTS.** Mesmo TTS rápidos como o Kokoro têm um aquecimento de 100–200 ms na primeira requisição. Faça cache do modelo + aqueça-o com uma execução dummy antes do primeiro turno real.
- **Cancelamento de eco.** Sem AEC, a saída do TTS entra novamente no microfone e aciona o ASR na própria voz do bot. O WebRTC AEC3 é o padrão open-source.

```figure
nyquist-aliasing
```

## Construa na prática

### Passo 1: ring buffer

```python
import collections

class RingBuffer:
    def __init__(self, capacity):
        self.buf = collections.deque(maxlen=capacity)
    def write(self, frame):
        self.buf.extend(frame)
    def read(self, n):
        return [self.buf.popleft() for _ in range(min(n, len(self.buf)))]
    def level(self):
        return len(self.buf)
```

A capacidade determina a latência máxima de buffering. 32.000 amostras a 16 kHz = 2 s.

### Passo 2: portão VAD

```python
def simple_energy_vad(frame, threshold=0.01):
    return sum(x * x for x in frame) / len(frame) > threshold ** 2
```

Substitua pelo Silero VAD em produção:

```python
import torch
vad, _ = torch.hub.load("snakers4/silero-vad", "silero_vad")
is_speech = vad(torch.tensor(frame), 16000).item() > 0.5
```

### Passo 3: ASR em streaming

```python
# Parakeet-CTC-0.6B streaming via NeMo
from nemo.collections.asr.models import EncDecCTCModelBPE
asr = EncDecCTCModelBPE.from_pretrained("nvidia/parakeet-ctc-0.6b")
# chunk_ms=320 ms, look_ahead_ms=80 ms
for chunk in audio_stream():
    partial_text = asr.transcribe_streaming(chunk)
    print(partial_text, end="\r")
```

### Passo 4: tratador de interrupção

```python
class Dialog:
    def __init__(self):
        self.tts_task = None

    def on_user_speech(self, frame):
        if self.tts_task and not self.tts_task.done():
            self.tts_task.cancel()   # barge-in
        # depois envia para o ASR em streaming

    def on_final_user_utterance(self, text):
        self.tts_task = asyncio.create_task(self.reply(text))

    async def reply(self, text):
        async for tts_chunk in llm_then_tts(text):
            speaker.write(tts_chunk)
```

Depende de I/O assíncrono e streaming de TTS cancelável. `peerconnection.stop()` do WebRTC na faixa de áudio é a forma canônica.

## Use na prática

A stack de 2026:

| Camada | Escolha |
|--------|---------|
| Transporte | LiveKit (WebRTC) ou Pion (Go) |
| VAD | Silero VAD 4.0 |
| ASR em streaming | Parakeet-CTC-0.6B ou Whisper-Streaming |
| Primeiro token do LLM | Groq, Cerebras, vLLM-streaming |
| TTS em streaming | Kokoro ou ElevenLabs Turbo v2.5 |
| Cancelamento de eco | WebRTC AEC3 |
| Nativo ponta a ponta | OpenAI Realtime API ou Moshi |

## Armadilhas

- **Fazer buffering de 500 ms por segurança.** O buffer *é* o seu piso de latência. Diminua-o.
- **Não fixar prioridades de threads.** Callback de áudio em uma thread com prioridade menor que a UI = falhas sob carga.
- **Chunks de TTS pequenos demais.** Chunks abaixo de 200 ms tornam artefatos do vocoder audíveis. Chunks de 320 ms são o ponto ideal.
- **Sem jitter buffer.** Redes reais têm jitter; sem suavização você ouve estalos.
- **Tratamento de erro de tentativa única.** Pipelines de áudio precisam ser à prova de quedas. Uma exceção derruba a sessão.

## Entregue

Salve como `outputs/skill-realtime-designer.md`. Projete um pipeline de áudio em tempo real com orçamentos concretos de latência por estágio.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Simula um ring buffer + VAD por energia; imprime latências por estágio para um stream simulado de 10 segundos.
2. **Médio.** Usando `sounddevice`, construa um laço de passthrough que processa seu microfone em frames de 20 ms e imprime o estado do VAD em cada frame.
3. **Difícil.** Construa um teste de eco full-duplex com `aiortc`: navegador → WebRTC → Python → WebRTC → navegador. Meça a latência ponta a ponta (glass-to-glass) com um pulso de 1 kHz.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Ring buffer | A fila circular | FIFO de tamanho fixo, lock-free (ou SPSC-locked) para frames de áudio. |
| VAD | Portão de silêncio | Modelo ou heurística marcando fala vs não-fala. |
| ASR em streaming | STT em tempo real | Emite texto parcial conforme o áudio chega; lookahead limitado. |
| Jitter buffer | Suavizador de rede | Fila que reordena pacotes fora de ordem; 60–80 ms típico. |
| AEC | Cancelamento de eco | Subtrai o caminho de realimentação alto-falante-para-microfone. |
| Barge-in | Interrupção do usuário | Sistema detecta fala do usuário no meio do TTS; deve cancelar a reprodução. |
| Full duplex | Simultâneo nos dois sentidos | Usuário e bot podem falar ao mesmo tempo; Moshi é full duplex. |

## Leitura complementar

- [Macháček et al. (2023). Whisper-Streaming](https://arxiv.org/abs/2307.14743) — Whisper em chunks quase-streaming.
- [Kyutai (2024). Moshi](https://kyutai.org/Moshi.pdf) — latência full-duplex de 200 ms.
- [LiveKit Agents framework (2024)](https://docs.livekit.io/agents/) — orquestração de agentes de áudio em produção.
- [Silero VAD repo](https://github.com/snakers4/silero-vad) — VAD sub-1 ms, Apache 2.0.
- [WebRTC AEC3 paper](https://webrtc.googlesource.com/src/+/main/modules/audio_processing/aec3/) — cancelamento de eco em código aberto.
