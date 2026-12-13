# Reconhecimento e Verificação de Locutor

> O ASR pergunta "o que foi dito?" O reconhecimento de locutor pergunta "quem disse?" A matemática parece a mesma — embeddings mais cosseno —, mas toda decisão de produção depende de um único número de EER.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 6 · 02 (Espectrogramas e Mel), Fase 5 · 22 (Modelos de Embedding)
**Tempo:** ~45 minutos

## O problema

Um usuário diz uma frase-senha. Você quer saber: esta é a pessoa que ela afirma ser (*verificação*, 1:1), ou é a primeira pessoa no seu banco de cadastro (*identificação*, 1:N)? Ou nenhuma delas — este é um locutor desconhecido (*conjunto aberto / open-set*)?

Antes de 2018: GMM-UBM + i-vectors. EER razoável, mas frágil à mudança de canal (telefone vs laptop) e emoção. 2018–2022: x-vectors (backbone TDNN treinado com margem angular). 2022+: embeddings ECAPA-TDNN e WavLM-large. Em 2026 o campo é dominado por três modelos e uma métrica.

A métrica é **EER** — Equal Error Rate (Taxa de Erro Igual). Defina seu limiar de decisão de modo que a Taxa de Falsa Aceitação (False Accept Rate) = Taxa de Falsa Rejeição (False Reject Rate). O cruzamento é o EER. Usado em todo artigo, todo leaderboard, toda chamada de contratação.

## O conceito

![Pipeline de cadastro + verificação com embedding + cosseno + EER](../assets/speaker-verification.svg)

**O pipeline.** Cadastro (enrollment): grave 5–30 segundos do locutor-alvo; calcule um embedding de dimensão fixa (192-d para ECAPA-TDNN, 256-d para WavLM-large). Verificação: obtenha o embedding do enunciado de teste; calcule a similaridade de cosseno; compare com um limiar.

**ECAPA-TDNN (2020, ainda dominante em 2026).** Emphasized Channel Attention, Propagation and Aggregation - Time-Delay Neural Network. Blocos convolucionais 1D com squeeze-excitation, pooling de atenção multi-cabeça, seguido por uma camada linear para 192-d. Treinado no VoxCeleb 1+2 (2.700 locutores, 1,1M de enunciados) com perda Additive Angular Margin (AAM-softmax).

**WavLM-SV (2022+).** Faça fine-tuning de um backbone SSL WavLM-large pré-treinado com perda AAM. Qualidade superior, porém mais lento — 300+ MB vs 15 MB.

**x-vector (linha de base).** TDNN + pooling de estatísticas. Clássico; ainda útil em CPU / edge.

**AAM-softmax.** Softmax padrão com margem adicionada `m` no espaço angular: `cos(θ + m)` para a classe correta. Força a separação angular entre classes. Típico `m=0.2`, escala `s=30`.

### Pontuação (Scoring)

- **Cosseno** entre embeddings de cadastro e teste. Decisão baseada em limiar.
- **PLDA (Probabilistic LDA).** Projeta embeddings em um espaço latente onde mesmo-locutor vs locutor-diferente tem uma razão de verossimilhança em forma fechada. Adicionado sobre o cosseno para redução de +10–20% no EER. Padrão pré-2020; hoje usado apenas em configurações de conjunto fechado.
- **Normalização de pontuação.** `S-norm` ou `AS-norm`: normaliza cada pontuação contra uma coorte de médias e desvios padrão de impostores. Essencial para avaliação entre domínios.

### Números que você deve conhecer (2026)

| Modelo | VoxCeleb1-O EER | Parâmetros | Vazão (A100) |
|--------|-----------------|------------|--------------|
| x-vector (clássico) | 3,10% | 5 M | 400× RT |
| ECAPA-TDNN | 0,87% | 15 M | 200× RT |
| WavLM-SV large | 0,42% | 316 M | 20× RT |
| Pyannote 3.1 segmentação + embedding | 0,65% | 6 M | 100× RT |
| ReDimNet (2024) | 0,39% | 24 M | 100× RT |

### Diarização

"Quem falou quando" em um clipe com múltiplos locutores. Pipeline: VAD → segmentar → gerar embedding de cada segmento → agrupar (aglomerativo ou espectral) → suavizar fronteiras. Stack moderna: `pyannote.audio` 3.1, que empacota segmentação de locutor + embedding + agrupamento em uma única chamada. O DER SOTA em 2026 no AMI é ~15% (abaixo dos 23% em 2022).

```figure
sp-eer-crossover
```

## Construa na prática

### Passo 1: embedding simples a partir de estatísticas MFCC

```python
def embed_mfcc_stats(signal, sr):
    frames = featurize_mfcc(signal, sr, n_mfcc=13)
    mean = [sum(f[i] for f in frames) / len(frames) for i in range(13)]
    std = [
        math.sqrt(sum((f[i] - mean[i]) ** 2 for f in frames) / len(frames))
        for i in range(13)
    ]
    return mean + std  # 26-d
```

Longe de ser SOTA — apenas para fins didáticos. `code/main.py` usa isso como prova de conceito em dados sintéticos de locutores.

### Passo 2: similaridade de cosseno + limiar

```python
def cosine(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(x * x for x in b))
    return dot / (na * nb) if na and nb else 0.0

def verify(enroll, test, threshold=0.75):
    return cosine(enroll, test) >= threshold
```

### Passo 3: EER a partir de pares de similaridade

```python
def eer(same_scores, diff_scores):
    thresholds = sorted(set(same_scores + diff_scores))
    best = (1.0, 1.0, 0.0)  # (fa, fr, threshold)
    for t in thresholds:
        fr = sum(1 for s in same_scores if s < t) / len(same_scores)
        fa = sum(1 for s in diff_scores if s >= t) / len(diff_scores)
        if abs(fa - fr) < abs(best[0] - best[1]):
            best = (fa, fr, t)
    return (best[0] + best[1]) / 2, best[2]
```

Retorna `(eer, threshold_at_eer)`. Reporte ambos.

### Passo 4: produção com SpeechBrain

```python
from speechbrain.pretrained import EncoderClassifier

clf = EncoderClassifier.from_hparams(source="speechbrain/spkrec-ecapa-voxceleb")

# cadastro: faça a média dos embeddings de 3-5 amostras limpas
enroll = torch.stack([clf.encode_batch(load(x)) for x in enrollment_clips]).mean(0)
# verificação
score = clf.similarity(enroll, clf.encode_batch(load("test.wav"))).item()
verdict = score > 0.25   # limiar típico do ECAPA; ajuste nos seus dados
```

### Passo 5: diarizar com pyannote

```python
from pyannote.audio import Pipeline

pipe = Pipeline.from_pretrained("pyannote/speaker-diarization-3.1")
diarization = pipe("meeting.wav", num_speakers=None)
for turn, _, speaker in diarization.itertracks(yield_label=True):
    print(f"{turn.start:.1f}–{turn.end:.1f}  {speaker}")
```

## Use na prática

A stack de 2026:

| Situação | Escolha |
|----------|---------|
| Verificação 1:1 em conjunto fechado, edge | ECAPA-TDNN + limiar de cosseno |
| Verificação em conjunto aberto, nuvem | WavLM-SV + AS-norm |
| Diarização (reuniões, podcasts) | `pyannote/speaker-diarization-3.1` |
| Anti-spoofing (detecção de replay / deepfake) | AASIST ou RawNet2 |
| Embarcado minúsculo (KWS + cadastro) | Titanet-Small (NeMo) |

## Armadilhas

- **Incompatibilidade de canal.** Modelo treinado no VoxCeleb (vídeo da web) ≠ áudio de ligação telefônica. Sempre avalie no canal-alvo.
- **Enunciados curtos.** O EER degrada acentuadamente abaixo de 3 segundos de áudio de teste.
- **Cadastro com ruído.** Um único cadastro ruidoso envenena a âncora. Use ≥3 amostras limpas e tire a média.
- **Limiar fixo entre condições.** Sempre ajuste o limiar em um conjunto de desenvolvimento separado do domínio-alvo.
- **Cosseno em embeddings não normalizados.** Normalize por L2 primeiro; caso contrário a magnitude domina.

## Entregue

Salve como `outputs/skill-speaker-verifier.md`. Escolha modelo, protocolo de cadastro, plano de ajuste de limiar e salvaguardas contra fraude.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Constrói "locutores" sintéticos (perfis de tons diferentes), cadastra e calcula o EER em uma lista de 100 pares de teste.
2. **Médio.** Use ECAPA do SpeechBrain em 30 enunciados do VoxCeleb1 (5 locutores × 6 cada). Calcule o EER com cosseno vs PLDA.
3. **Difícil.** Construa o pipeline completo cadastrar → diarizar → verificar com `pyannote.audio`. Avalie o DER no conjunto dev do AMI.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| EER | A métrica principal | Limiar onde Falsa Aceitação = Falsa Rejeição. |
| Verificação | 1:1 | "Esta é a Alice?" |
| Identificação | 1:N | "Quem está falando?" |
| Conjunto aberto (Open-set) | Desconhecido possível | Conjunto de teste pode conter locutores não cadastrados. |
| Cadastro (Enrollment) | Registrar | Calcular o embedding de referência de um locutor. |
| AAM-softmax | A perda | Softmax com margem angular aditiva; força separação de clusters. |
| PLDA | Pontuação clássica | LDA probabilístico; pontuação por razão de verossimilhança sobre embeddings. |
| DER | Métrica de diarização | Diarization Error Rate — omissão + alarme falso + confusão. |

## Leitura complementar

- [Snyder et al. (2018). X-Vectors: Robust DNN Embeddings for Speaker Recognition](https://www.danielpovey.com/files/2018_icassp_xvectors.pdf) — o artigo clássico de embeddings profundos.
- [Desplanques et al. (2020). ECAPA-TDNN](https://arxiv.org/abs/2005.07143) — arquitetura dominante de 2020–2026.
- [Chen et al. (2022). WavLM: Large-Scale Self-Supervised Pre-Training for Full Stack Speech Processing](https://arxiv.org/abs/2110.13900) — backbone SSL para SV e diarização.
- [Bredin et al. (2023). pyannote.audio 3.1](https://github.com/pyannote/pyannote-audio) — stack de produção para diarização + embedding.
- [VoxCeleb leaderboard (updated 2026)](https://www.robots.ox.ac.uk/~vgg/data/voxceleb/) — classificação atual de EER entre modelos.
