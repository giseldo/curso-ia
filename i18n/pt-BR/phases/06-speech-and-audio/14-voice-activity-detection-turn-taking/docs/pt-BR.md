# Detecção de Atividade Vocal e Troca de Turnos — Silero, Cobra e o Truque do Flush

> Todo agente de voz vive ou morre por duas decisões: o usuário está falando agora e ele terminou? O VAD responde à primeira. A detecção de turno (VAD + tolerância de silêncio + modelo de fim de turno semântico) responde à segunda. Erre qualquer uma e seu assistente ou corta os usuários ou nunca se cala.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 6 · 11 (Áudio em Tempo Real), Fase 6 · 12 (Assistente de Voz)
**Tempo:** ~45 minutos

## O problema

Três decisões distintas que um agente de voz toma a cada chunk de 20 ms:

1. **Este frame é fala?** — VAD. Binário, por frame.
2. **O usuário começou um novo enunciado?** — detecção de início (onset).
3. **O usuário terminou?** — detecção de fim de turno (end-pointing).

A resposta ingênua (limiar de energia) falha com qualquer ruído — trânsito, teclados, burburinho de multidão. A resposta de 2026: Silero VAD (aberto, aprendizado profundo) + um modelo de detecção de turno (end-pointing semântico) + uma tolerância de silêncio calibrada pelo VAD.

## O conceito

![Cascata de VAD: energia → Silero → detector de turno → truque do flush](../assets/vad-turn-taking.svg)

### A cascata de VAD em três níveis

**Nível 1: portão de energia.** Mais barato. Limiar RMS em -40 dBFS. Filtra silêncio óbvio, mas dispara com qualquer ruído acima do limiar.

**Nível 2: Silero VAD** (2020–2026, MIT). 1M de parâmetros. Treinado em mais de 6000 idiomas. Roda em ~1 ms por chunk de 30 ms em uma única thread de CPU. 87,7% TPR a 5% FPR. O padrão open-source.

**Nível 3: detector de turno semântico.** O modelo de detecção de turno do LiveKit (2024–2026) ou seu próprio classificador pequeno. Distingue "pausa no meio da frase" de "terminou de falar". Usa contexto linguístico (entonação + palavras recentes), não apenas silêncio.

### Parâmetros-chave e seus padrões

- **Limiar (Threshold).** O Silero gera uma probabilidade; classifique como fala em &gt; 0,5 (padrão) ou &gt; 0,3 (sensível). Limiar menor = menos cortes na primeira palavra, mais falsos positivos.
- **Duração mínima de fala.** Rejeite fala menor que 250 ms — geralmente tosses ou barulho de cadeira.
- **Tolerância de silêncio (Silence hangover / end-pointing).** Após o VAD retornar para 0, aguarde 500–800 ms antes de declarar fim de turno. Curto demais → interrompe o usuário. Longo demais → parece lento.
- **Buffer pre-roll.** Mantenha 300–500 ms de áudio antes do VAD disparar. Evita que "oi" seja cortado.

### O truque do flush (Kyutai 2025)

Modelos de STT em streaming têm um atraso de look-ahead (500 ms para Kyutai STT-1B, 2,5 s para STT-2.6B). Normalmente você esperaria todo esse tempo após o fim da fala pela transcrição. Truque do flush: quando o VAD dispara fim de fala, **envie um sinal de flush para o STT** que força a saída imediata. O STT processa a ~4× tempo real, então o buffer de 500 ms termina em ~125 ms.

Ponta a ponta: 125 ms VAD + flush STT = latência conversacional.

### Comparação de VAD em 2026

| VAD | TPR @ 5% FPR | Latência | Licença |
|-----|--------------|----------|---------|
| WebRTC VAD (Google, 2013) | 50,0% | 30 ms | BSD |
| Silero VAD (2020–2026) | 87,7% | ~1 ms | MIT |
| Cobra VAD (Picovoice) | 98,9% | ~1 ms | comercial |
| segmentação pyannote | 95% | ~10 ms | estilo MIT |

O Silero é o padrão certo. O Cobra é o upgrade de conformidade / acurácia. VAD apenas por energia não tem lugar em produção em 2026.

```figure
sp-vad-cascade
```

## Construa na prática

### Passo 1: o portão de energia

```python
def energy_vad(chunk, threshold_dbfs=-40.0):
    rms = (sum(x * x for x in chunk) / len(chunk)) ** 0.5
    dbfs = 20.0 * math.log10(max(rms, 1e-10))
    return dbfs > threshold_dbfs
```

### Passo 2: Silero VAD em Python

```python
from silero_vad import load_silero_vad, get_speech_timestamps

vad = load_silero_vad()
audio = torch.tensor(waveform_16k, dtype=torch.float32)
segments = get_speech_timestamps(
    audio, vad, sampling_rate=16000,
    threshold=0.5,
    min_speech_duration_ms=250,
    min_silence_duration_ms=500,
    speech_pad_ms=300,
)
for s in segments:
    print(f"{s['start']/16000:.2f}s - {s['end']/16000:.2f}s")
```

### Passo 3: máquina de estados de fim de turno

```python
class TurnDetector:
    def __init__(self, silence_hangover_ms=500, min_speech_ms=250):
        self.state = "idle"
        self.speech_ms = 0
        self.silence_ms = 0
        self.silence_hangover_ms = silence_hangover_ms
        self.min_speech_ms = min_speech_ms

    def update(self, is_speech, chunk_ms=20):
        if is_speech:
            self.speech_ms += chunk_ms
            self.silence_ms = 0
            if self.state == "idle" and self.speech_ms >= self.min_speech_ms:
                self.state = "speaking"
                return "START"
        else:
            self.silence_ms += chunk_ms
            if self.state == "speaking" and self.silence_ms >= self.silence_hangover_ms:
                self.state = "idle"
                self.speech_ms = 0
                return "END"
        return None
```

### Passo 4: o esqueleto do truque do flush

```python
def flush_on_end(stt_client, audio_buffer):
    stt_client.send_audio(audio_buffer)
    stt_client.send_flush()
    return stt_client.recv_transcript(timeout_ms=150)
```

O STT (Kyutai, Deepgram, AssemblyAI) precisa suportar flush para isso funcionar. O Whisper streaming não suporta — ele é baseado em blocos e sempre aguarda pelos chunks.

## Use na prática

| Situação | Escolha de VAD |
|----------|----------------|
| Aberto, rápido, geral | Silero VAD |
| Call center comercial | Cobra VAD |
| No dispositivo (celular) | Silero VAD ONNX |
| Pesquisa / diarização | segmentação pyannote |
| Fallback sem dependências | WebRTC VAD (legado) |
| Precisa de qualidade no fim de turno | Silero + detector de turno do LiveKit em camadas |

Regra prática: nunca lance VAD apenas por energia a menos que você realmente não tenha outra opção.

## Armadilhas

- **Limiar fixo.** Funciona no silêncio, falha no ruído. Ou calibre no dispositivo ou mude para Silero.
- **Tolerância de silêncio curta demais.** O agente interrompe no meio da frase. 500–800 ms é o ponto ideal para fala conversacional.
- **Tolerância longa demais.** Parece lento. Faça teste A/B com usuários-alvo.
- **Sem buffer pre-roll.** Primeiros 200–300 ms de áudio do usuário perdidos. Sempre mantenha um pre-roll contínuo.
- **Ignorar end-pointing semântico.** "Hmm, deixa eu pensar..." contém pausas longas. Usuários odeiam ser cortados no meio do pensamento. Use o detector de turno do LiveKit ou similar.

## Entregue

Salve como `outputs/skill-vad-tuner.md`. Escolha modelo de VAD, limiar, tolerância, pre-roll e estratégia de detecção de turno para uma carga de trabalho.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Ele simula uma sequência de fala + silêncio + fala + tosses e testa três níveis de VAD.
2. **Médio.** Instale `silero-vad`, processe uma gravação de 5 min e ajuste o limiar para minimizar tanto cortes na primeira palavra quanto disparos falsos. Reporte precisão/recall.
3. **Difícil.** Construa um mini detector de turno: Silero VAD + um MLP de 3 camadas sobre os embeddings das últimas 10 palavras (use sentence-transformers). Treine em um dataset de fim de turno rotulado manualmente. Supere o Silero puro em 10% de F1.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| VAD | Detector de voz | Binário por frame: isto é fala? |
| Detecção de turno | End-pointing | VAD + tolerância de silêncio + endpoint semântico. |
| Tolerância de silêncio | Espera pós-fala | Tempo a aguardar antes de declarar fim de turno; 500–800 ms. |
| Pre-roll | Buffer pré-fala | Mantém 300–500 ms de áudio antes do VAD disparar. |
| Truque do flush | Hack da Kyutai | VAD → flush-STT → 125 ms em vez de 500 ms de atraso. |
| Endpoint semântico | "Eles queriam parar?" | Classificador de ML que olha para as palavras, não apenas para o silêncio. |
| TPR @ FPR 5% | Ponto ROC | Benchmark padrão de VAD; 87,7% para Silero, 50% WebRTC. |

## Leitura complementar

- [Silero VAD](https://github.com/snakers4/silero-vad) — o VAD aberto de referência.
- [Picovoice Cobra VAD](https://picovoice.ai/products/voice/voice-activity-detection/) — líder comercial em acurácia.
- [Kyutai — Unmute + flush trick](https://kyutai.org/stt) — o truque de engenharia sub-200 ms.
- [LiveKit — turn detection](https://docs.livekit.io/agents/logic/turns/) — end-pointing semântico em produção.
- [WebRTC VAD](https://webrtc.googlesource.com/src/) — a linha de base legada.
- [pyannote segmentation](https://github.com/pyannote/pyannote-audio) — segmentação de nível de diarização.
