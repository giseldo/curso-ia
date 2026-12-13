# Clonagem de Voz e Conversão de Voz

> A clonagem de voz lê o seu texto com a voz de outra pessoa. A conversão de voz reescreve a sua voz para a de outra pessoa preservando o que você disse. Ambas dependem da mesma decomposição: separar a identidade do locutor do conteúdo.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 6 · 06 (Reconhecimento de Locutor), Fase 6 · 07 (TTS)
**Tempo:** ~75 minutos

## O problema

Em 2026, um clipe de áudio de 5 segundos é suficiente para produzir um clone de alta qualidade da voz de qualquer pessoa com uma GPU de consumidor. ElevenLabs, F5-TTS, OpenVoice v2, VoiceBox todos entregam clonagem zero-shot ou few-shot. A tecnologia é uma bênção (TTS de acessibilidade, dublagem, vozes assistivas) e uma arma (golpes telefônicos, deepfakes políticos, roubo de propriedade intelectual).

Duas tarefas estreitamente relacionadas:

- **Clonagem de voz (lado TTS):** texto + 5 segundos de voz de referência → áudio naquela voz.
- **Conversão de voz (lado fala):** áudio de origem (pessoa A dizendo X) + voz de referência da pessoa B → áudio de B dizendo X.

Ambas fatoram uma forma de onda em (conteúdo, locutor, prosódia) e recombinam o conteúdo de uma fonte com o locutor de outra.

Restrição fundamental sob a qual você agora implanta em 2026: **marca d'água e portões de consentimento são exigidos por lei na UE (AI Act, aplicável a partir de agosto de 2026) e na Califórnia (AB 2905, em vigor desde 2025)**. Seu pipeline precisa emitir uma marca d'água inaudível e recusar clones não consensuais.

## O conceito

![Clonagem de voz vs conversão: fatorar, trocar locutor, recombinar](../assets/voice-cloning.svg)

**Clonagem zero-shot.** Passe um clipe de 5 segundos para um modelo que foi treinado em milhares de locutores. O encoder de locutor mapeia o clipe para um embedding de locutor; o decoder TTS condiciona nesse embedding mais o texto.

Usado por: F5-TTS (2024), YourTTS (2022), XTTS v2 (2024), OpenVoice v2 (2024).

**Fine-tuning few-shot.** Grave 5–30 minutos da voz-alvo. Faça fine-tuning com LoRA de um modelo base por uma hora. A qualidade salta de "ok" para "indistinguível". Coqui e ElevenLabs suportam esse padrão; a comunidade o usa com F5-TTS.

**Conversão de voz (VC).** Duas famílias:

- **Reconhecimento-síntese.** Execute um modelo estilo ASR para extrair a representação de conteúdo (ex.: posteriores fonéticas suaves, PPGs) e então ressintetize com o embedding do locutor-alvo. Robusto a idioma e sotaque. Usado por KNN-VC (2023), Diff-HierVC (2023).
- **Desembaraçamento (Disentanglement).** Treine um autoencoder que separa conteúdo, locutor e prosódia no espaço latente no gargalo. Troque o embedding de locutor na inferência. Qualidade menor, porém mais rápido. Usado por AutoVC (2019), variantes VITS-VC.

**Clonagem baseada em codec neural (2024+).** VALL-E, VALL-E 2, NaturalSpeech 3, VoiceBox — tratam o áudio como tokens discretos de SoundStream / EnCodec, treinam um grande modelo autorregressivo ou de flow-matching sobre tokens de codec. Qualidade comparável à ElevenLabs em prompts curtos.

### A parte ética, não um remendo

**Marca d'água (Watermarking).** PerTh (Perth) e SilentCipher (2024) incorporam um ID de ~16–32 bits imperceptivelmente no áudio. Sobrevive à recodificação, streaming e edições comuns. Open source pronto para produção.

**Portões de consentimento.** Deve parear cada saída clonada com um registro de consentimento verificável. "Eu, Rohit, em 2026-04-22, autorizo esta voz para o propósito X." Armazene em um log à prova de adulteração.

**Detecção.** AASIST, RawNet2 e Wav2Vec2-AASIST vêm prontos como detectores. O desafio ASVspoof 2025 publicou EERs de 0,8–2,3% para detectores estado da arte contra saídas de ElevenLabs, VALL-E 2 e Bark.

### Números (2026)

| Modelo | Zero-shot? | SECS (sim. alvo) | WER (intelig.) | Parâmetros |
|--------|-----------|------------------|----------------|------------|
| F5-TTS | Sim | 0,72 | 2,1% | 335M |
| XTTS v2 | Sim | 0,65 | 3,5% | 470M |
| OpenVoice v2 | Sim | 0,70 | 2,8% | 220M |
| VALL-E 2 | Sim | 0,77 | 2,4% | 370M |
| VoiceBox | Sim | 0,78 | 2,1% | 330M |

SECS > 0,70 é geralmente indistinguível do alvo para a maioria dos ouvintes.

```figure
sp-voice-factorize
```

## Construa na prática

### Passo 1: decompor com reconhecimento-síntese (demo apenas em código em main.py)

```python
def clone_pipeline(ref_audio, text, target_embedder, tts_model):
    speaker_emb = target_embedder.encode(ref_audio)
    mel = tts_model(text, speaker=speaker_emb)
    return vocoder(mel)
```

Conceitualmente simples; o peso da implementação está em `tts_model` e no encoder de locutor.

### Passo 2: clonagem zero-shot com F5-TTS

```python
from f5_tts.api import F5TTS
tts = F5TTS()
wav = tts.infer(
    ref_file="rohit_5s.wav",
    ref_text="The quick brown fox jumps over the lazy dog.",
    gen_text="Please add milk and bread to my list.",
)
```

A transcrição de referência deve corresponder exatamente ao áudio; incompatibilidade quebra o alinhamento.

### Passo 3: conversão de voz com KNN-VC

```python
import torch
from knnvc import KNNVC  # modelo de 2023, https://github.com/bshall/knn-vc
vc = KNNVC.load("wavlm-base-plus")
out_wav = vc.convert(source="my_voice.wav", target_pool=["alice_1.wav", "alice_2.wav"])
```

O KNN-VC executa o WavLM para extrair embeddings por frame para a origem e o pool alvo, depois substitui cada frame de origem pelo seu vizinho mais próximo no pool. Não paramétrico, funciona com um minuto de fala do alvo.

### Passo 4: incorporar uma marca d'água

```python
from silentcipher import SilentCipher
sc = SilentCipher(model="2024-06-01")
payload = b"consent_id:abc123;ts:1745353200"
watermarked = sc.embed(wav, sr=24000, message=payload)
detected = sc.detect(watermarked, sr=24000)   # retorna bytes do payload
```

~32 bits de payload, detectável após recodificação MP3 e ruído leve.

### Passo 5: portão de consentimento

```python
def cloned_inference(text, ref_audio, consent_record):
    assert verify_signature(consent_record), "Signed consent required"
    assert consent_record["speaker_id"] == hash_speaker(ref_audio)
    wav = tts.infer(ref_file=ref_audio, gen_text=text)
    wav = watermark(wav, payload=consent_record["id"])
    return wav
```

## Use na prática

A stack de 2026:

| Situação | Escolha |
|----------|---------|
| Clone zero-shot de 5 s, open-source | F5-TTS ou OpenVoice v2 |
| Clonagem comercial em produção | ElevenLabs Instant Voice Clone v2.5 |
| Conversão de voz (reescrita) | KNN-VC ou Diff-HierVC |
| Fine-tuning multi-locutor | StyleTTS 2 + adaptador de locutor |
| Clonagem multilíngue (cross-lingual) | XTTS v2 ou VALL-E X |
| Detecção de deepfake | Wav2Vec2-AASIST |

## Armadilhas

- **Transcrição de referência desalinhada.** F5-TTS e similares exigem que o texto de referência corresponda exatamente ao áudio de referência, incluindo pontuação.
- **Referência reverberante.** Eco destrói o clone. Grave seco, com microfone próximo.
- **Incompatibilidade emocional.** Referência de treinamento "alegre" produz clones alegres de tudo. Combine a emoção da referência com o uso-alvo.
- **Vazamento de idioma.** Clonar um falante de inglês e pedir ao modelo para falar francês muitas vezes carrega o sotaque mesmo assim; use modelos cross-lingual (XTTS, VALL-E X).
- **Sem marca d'água.** Legalmente impossível de lançar na UE a partir de agosto de 2026.

## Entregue

Salve como `outputs/skill-voice-cloner.md`. Projete um pipeline de clonagem ou conversão com portão de consentimento + marca d'água + meta de qualidade.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Demonstra a troca de embedding de locutor calculando o cosseno entre dois "locutores" antes e depois da troca.
2. **Médio.** Use o OpenVoice v2 para clonar sua própria voz. Meça o SECS entre referência e clone. Meça o CER via Whisper.
3. **Difícil.** Aplique marca d'água SilentCipher em 20 clones, passe-os por codificação+decodificação MP3 de 128 kbps e detecte o payload. Reporte a acurácia de bits.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Clone zero-shot | 5 segundos bastam | Modelo pré-treinado + embedding de locutor; sem treinamento. |
| PPG | Fonetic posteriorgram | Posteriores de ASR por frame usadas como rep. de conteúdo agnóstica a idioma. |
| KNN-VC | Conversão por vizinho mais próximo | Substitui cada frame de origem pelo frame mais próximo do pool alvo. |
| TTS por codec neural | Estilo VALL-E | Modelo AR sobre tokens EnCodec/SoundStream. |
| Marca d'água | Assinatura inaudível | Bits incorporados no áudio, sobrevivem à recodificação. |
| SECS | Fidelidade da clonagem | Cosseno entre embeddings de locutor alvo e clone. |
| AASIST | Detector de deepfake | Modelo anti-spoof; detecta fala sintetizada. |

## Leitura complementar

- [Chen et al. (2024). F5-TTS](https://arxiv.org/abs/2410.06885) — SOTA open-source em clonagem zero-shot.
- [Baevski et al. / Microsoft (2023). VALL-E](https://arxiv.org/abs/2301.02111) e [VALL-E 2 (2024)](https://arxiv.org/abs/2406.05370) — TTS por codec neural.
- [Qian et al. (2019). AutoVC](https://arxiv.org/abs/1905.05879) — conversão de voz baseada em desembaraçamento.
- [Baas, Waubert de Puiseau, Kamper (2023). KNN-VC](https://arxiv.org/abs/2305.18975) — VC baseada em recuperação.
- [SilentCipher (2024) — Audio Watermarking](https://github.com/sony/silentcipher) — marca d'água de áudio de 32 bits pronta para produção.
- [ASVspoof 2025 results](https://www.asvspoof.org/) — corrida armamentista detector vs sintetizador, atualizado em 2026.
