# Anti-Spoofing de Voz e Marca d'Água em Áudio — ASVspoof 5, AudioSeal, WaveVerify

> A clonagem de voz chegou ao mercado mais rápido que as defesas. Sistemas de voz em produção em 2026 precisam de duas coisas: um detector (AASIST, RawNet2) que classifica fala real vs falsa e uma marca d'água (AudioSeal) que sobrevive à compressão e edição. Entregue ambos ou não entregue clonagem de voz.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 6 · 06 (Reconhecimento de Locutor), Fase 6 · 08 (Clonagem de Voz)
**Tempo:** ~75 minutos

## O problema

Três defesas relacionadas:

1. **Anti-spoofing / detecção de deepfake.** Dado um clipe de áudio, ele é sintético ou real? Os benchmarks ASVspoof (ASVspoof 2019 → 2021 → 5) são o padrão ouro.
2. **Marca d'água em áudio.** Incorporar um sinal imperceptível no áudio gerado que um detector possa extrair depois. AudioSeal (Meta) e WavMark são as opções abertas.
3. **Proveniência autenticada.** Assinatura criptográfica de arquivos de áudio + metadados. C2PA / Content Authenticity Initiative.

A detecção lida com adversários que não cooperam. A marca d'água lida com conformidade — áudio gerado por IA deve ser identificável como tal. Ambos são obrigatórios em 2026.

## O conceito

![Anti-spoofing vs marca d'água vs proveniência — três camadas de defesa](../assets/spoofing-watermark.svg)

### ASVspoof 5 — o benchmark de 2024–2025

Maior mudança em relação às edições anteriores:

- **Dados via crowdsourcing** (não limpos de estúdio) — condições realistas.
- **~2000 locutores** (vs ~100 antes).
- **32 algoritmos de ataque.** TTS + conversão de voz + perturbação adversarial.
- **Duas trilhas.** Contramedida (CM) detecção isolada; ASV robusto a spoofing (SASV) para sistemas biométricos.

Estado da arte no ASVspoof 5: ~7,23% EER. No mais antigo ASVspoof 2019 LA: 0,42% EER. Implantação no mundo real: espere 5–10% de EER em clipes soltos na natureza.

### AASIST e RawNet2 — famílias de modelos de detecção

**AASIST** (2021, atualizado até 2026). Atenção em grafos sobre características espectrais. SOTA atual na tarefa de contramedida do ASVspoof 5.

**RawNet2.** Frontend convolucional sobre forma de onda bruta + backbone TDNN. Linha de base mais simples; ainda competitiva com fine-tuning.

**NeXt-TDNN + características SSL.** Variante de 2025: estilo ECAPA + características WavLM + focal loss. Atinge os 0,42% de EER no ASVspoof 2019 LA.

### AudioSeal — o padrão de marca d'água de 2024

**AudioSeal** da Meta (jan. 2024, v0.2 dez. 2024). Projeto principal:

- **Localizado.** Detecta a marca d'água por frame em resolução de amostra de 16 kHz (1/16000 s).
- **Gerador + detector treinados em conjunto.** O gerador aprende a incorporar sinal inaudível; o detector aprende a encontrá-lo através de aumentos de dados.
- **Robusto.** Sobrevive à compressão MP3 / AAC, equalização, mudança de velocidade ±10%, mistura de ruído +10 dB SNR.
- **Rápido.** O detector roda a 485× tempo real; 1000× mais rápido que o WavMark.
- **Capacidade.** Payload de 16 bits (pode codificar ID do modelo, timestamp de geração, ID do usuário) incorporável em cada enunciado.

### WavMark

A linha de base aberta pré-AudioSeal. Rede neural invertível, 32 bits/s. Problemas:

- Sincronização por força bruta é lenta.
- Pode ser removida por ruído gaussiano ou compressão MP3.
- Não é amigável para tempo real.

### WaveVerify (julho de 2025)

Endereça as fraquezas do AudioSeal — especificamente manipulações temporais (reversão, velocidade). Usa gerador baseado em FiLM + detector Mixture-of-Experts. Competitivo com o AudioSeal em ataques padrão; lida com edições temporais.

### A brecha que adversários exploram

Do AudioMarkBench: "sob mudança de altura (pitch shift), todas as marcas d'água mostram Bit Recovery Accuracy abaixo de 0,6, indicando remoção quase completa." **Mudança de pitch é o ataque universal.** Nenhuma marca d'água de 2026 é totalmente robusta a modificações agressivas de pitch. É por isso que você precisa de detecção (AASIST) junto com marca d'água.

### C2PA / Content Authenticity Initiative

Não é uma técnica de ML — é um formato de manifesto. Arquivos de áudio carregam metadados assinados criptograficamente sobre ferramenta de criação, autor e data. Audobox / Seamless o utilizam. Bom para proveniência; não faz nada se um agente mal-intencionado recodificar e remover os metadados.

```figure
v4-audio-watermark
```

## Construa na prática

### Passo 1: um detector simples de característica espectral (didático)

```python
def spectral_rolloff(spec, percentile=0.85):
    cum = 0
    total = sum(spec)
    if total == 0:
        return 0
    threshold = total * percentile
    for k, v in enumerate(spec):
        cum += v
        if cum >= threshold:
            return k
    return len(spec) - 1

def is_suspicious(audio):
    spec = magnitude_spectrum(audio)
    rolloff = spectral_rolloff(spec)
    return rolloff / len(spec) > 0.92
```

Fala sintética frequentemente tem energia de alta frequência incomumente plana. Detectores de produção usam AASIST, não isso. Mas a intuição se mantém.

### Passo 2: incorporar + detectar com AudioSeal

```python
from audioseal import AudioSeal
import torch

generator = AudioSeal.load_generator("audioseal_wm_16bits")
detector = AudioSeal.load_detector("audioseal_detector_16bits")

audio = load_wav("generated.wav", sr=16000)[None, None, :]
payload = torch.tensor([[1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1, 1, 0]])
watermark = generator.get_watermark(audio, sample_rate=16000, message=payload)
watermarked = audio + watermark

result, decoded_payload = detector.detect_watermark(watermarked, sample_rate=16000)
# result: float em [0, 1] — probabilidade de presença da marca d'água
# decoded_payload: 16 bits; compare com o payload incorporado
```

### Passo 3: avaliação — EER

```python
def eer(real_scores, fake_scores):
    thresholds = sorted(set(real_scores + fake_scores))
    best = (1.0, 0.0)
    for t in thresholds:
        far = sum(1 for s in fake_scores if s >= t) / len(fake_scores)
        frr = sum(1 for s in real_scores if s < t) / len(real_scores)
        if abs(far - frr) < best[0]:
            best = (abs(far - frr), (far + frr) / 2)
    return best[1]
```

### Passo 4: a integração em produção

```python
def safe_tts(text, voice, clone_reference=None):
    if clone_reference is not None:
        verify_consent(user_id, clone_reference)
    audio = tts_model.synthesize(text, voice)
    audio_with_wm = audioseal_embed(audio, payload=build_payload(user_id, model_id))
    manifest = c2pa_sign(audio_with_wm, user_id, timestamp=now())
    return audio_with_wm, manifest
```

Toda geração entrega: (1) marca d'água, (2) manifesto assinado, (3) log de auditoria em conformidade com a política de retenção.

## Use na prática

| Caso de uso | Defesa |
|-------------|--------|
| Entregar TTS / clonagem de voz | Incorporação AudioSeal em toda saída (inegociável) |
| Desbloqueio biométrico por voz | Ensemble AASIST + ECAPA; desafio de vivacidade (liveness) |
| Detecção de fraude em call center | AASIST em amostra de 20% das chamadas recebidas |
| Autenticidade de podcast | Assinatura C2PA no upload, AudioSeal se gerado por IA |
| Pesquisa / treinamento de detectores | Conjuntos train/dev/eval do ASVspoof 5 |

## Armadilhas

- **Marca d'água sem o detector jamais rodar.** Inútil. Coloque o detector no seu CI.
- **Detecção sem calibração.** O AASIST treinado no ASVspoof LA sofre overfitting; a acurácia no mundo real cai. Calibre no seu domínio.
- **Brecha do pitch-shift.** Mudança agressiva de pitch remove a maioria das marcas d'água. Tenha um fallback de detecção.
- **Remover metadados e rehospedar.** O C2PA é trivialmente contornado por recodificação. Sempre adicione defesa criptográfica + perceptual (marca d'água) juntas.
- **Vivacidade como detecção.** Pedir ao usuário para dizer uma frase aleatória previne ataques de replay, mas não clonagem em tempo real.

## Entregue

Salve como `outputs/skill-spoof-defender.md`. Escolha modelo de detecção, marca d'água, manifesto de proveniência e manual operacional para uma implantação de geração de voz.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Detector simples + incorporação/detecção de marca d'água simples em áudio sintético.
2. **Médio.** Instale `audioseal`, incorpore um payload de 16 bits em uma saída TTS, decodifique novamente. Corrompa o áudio com ruído e meça a Bit Recovery Accuracy.
3. **Difícil.** Faça fine-tuning de um RawNet2 ou AASIST no ASVspoof 2019 LA. Meça o EER. Teste em um conjunto separado de clipes gerados pelo F5-TTS — veja como a detecção fora da distribuição (OOD) degrada.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| ASVspoof | O benchmark | Desafio bienal; 2024 = ASVspoof 5. |
| CM (contramedida) | Detector | Classificador: fala real vs sintética / convertida. |
| SASV | Verif. de locutor + CM | Detecção biométrica + de spoofing integrada. |
| AudioSeal | Marca d'água da Meta | Localizada, payload de 16 bits, 485× mais rápida que WavMark. |
| Bit Recovery Accuracy | Sobrevivência da marca d'água | Fração de bits do payload recuperados após ataque. |
| C2PA | Manifesto de proveniência | Metadados criptográficos sobre criação / autoria. |
| AASIST | Família de detectores | SOTA de anti-spoofing baseado em atenção em grafos. |

## Leitura complementar

- [Todisco et al. (2024). ASVspoof 5](https://dl.acm.org/doi/10.1016/j.csl.2025.101825) — o benchmark atual.
- [Defossez et al. (2024). AudioSeal](https://arxiv.org/abs/2401.17264) — o padrão de marca d'água.
- [Chen et al. (2025). WaveVerify](https://arxiv.org/abs/2507.21150) — detector MoE para ataques temporais.
- [Jung et al. (2022). AASIST](https://arxiv.org/abs/2110.01200) — o backbone SOTA de detecção.
- [AudioMarkBench (2024)](https://proceedings.neurips.cc/paper_files/paper/2024/file/5d9b7775296a641a1913ab6b4425d5e8-Paper-Datasets_and_Benchmarks_Track.pdf) — avaliação de robustez.
- [C2PA specification](https://spec.c2pa.org/specifications/specifications/2.4/index.html) — formato do manifesto de proveniência.
