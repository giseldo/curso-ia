# Reconhecimento de Fala (ASR) — CTC, RNN-T, Atenção

> Reconhecimento de fala é classificação de áudio a cada passo de tempo, costurada por um modelo de sequência que conhece o idioma e o silêncio. CTC, RNN-T e atenção são as três formas de fazer isso. Escolha uma e entenda o porquê.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 6 · 02 (Espectrogramas e Mel), Fase 5 · 08 (CNNs e RNNs para Texto), Fase 5 · 10 (Atenção)
**Tempo:** ~45 minutos

## O problema

Você tem um clipe de 10 segundos a 16 kHz. Você quer uma string: "acenda as luzes da cozinha". O desafio é estrutural: frames de áudio não se alinham um-para-um com caracteres. A palavra "ok" pode levar 200 ms ou 1200 ms. O silêncio pontua o enunciado. Alguns fonemas são mais longos que outros. O número de tokens de saída não é conhecido antecipadamente.

Três formulações resolvem isso:

1. **CTC (Connectionist Temporal Classification).** Emite probabilidades de token por frame incluindo um *blank* especial. Colapsa repetições e blanks no momento da decodificação. Não autorregressivo, rápido. Usado pelo wav2vec 2.0, MMS.
2. **RNN-T (Recurrent Neural Network Transducer).** Uma rede conjunta (joiner) prevê o próximo token dado o frame do encoder e os tokens anteriores. Compatível com streaming. Usado pelo ASR no dispositivo do Google e NVIDIA Parakeet.
3. **Encoder-decoder com atenção.** O encoder comprime o áudio em estados ocultos, o decoder faz atenção cruzada para gerar tokens autorregressivamente. Usado pelo Whisper, SeamlessM4T.

Em 2026, o WER SOTA no LibriSpeech test-clean é 1,4% (Parakeet-TDT-1.1B, NVIDIA) e 1,58% (Whisper-Large-v3-turbo). As diferenças na métrica são minúsculas; as diferenças de implantação são enormes.

## O conceito

![Três formulações de ASR: CTC, RNN-T, encoder-decoder com atenção](../assets/asr-formulations.svg)

**Intuição do CTC.** Deixe o encoder emitir `T` distribuições em nível de frame sobre `V+1` tokens (V caracteres + blank). Para uma string alvo `y` de comprimento `U < T`, qualquer alinhamento de frames que colapse para `y` conta. A perda CTC soma sobre todos esses alinhamentos. Inferência: argmax por frame, colapsar repetições, remover blanks.

Vantagens: não autorregressivo, compatível com streaming, zero lookahead. Desvantagem: *suposição de independência condicional* — cada predição de frame é independente das outras, então não há modelo de linguagem interno. Corrija com um LM externo via beam search ou shallow fusion.

**Intuição do RNN-T.** Adiciona uma rede *predictor* que gera embeddings do histórico de tokens e um *joiner* que combina o estado do predictor com o frame do encoder em uma distribuição conjunta sobre `V+1` (o `+1` é um nulo / sem emissão). Modela explicitamente a dependência condicional que o CTC ignorou. Compatível com streaming porque cada passo condiciona apenas em frames passados e tokens passados.

Vantagens: compatível com streaming + LM interno. Desvantagem: treinamento é mais complexo e consome muita memória (grade de perda 3D); kernels de perda RNN-T são uma categoria inteira de biblioteca por conta própria.

**Encoder-decoder com atenção.** Encoder (6–32 camadas transformer) sobre frames log-mel. Decoder (6–32 camadas transformer) faz atenção cruzada com as saídas do encoder para gerar tokens autorregressivamente. Sem restrição de alinhamento — a atenção pode olhar para qualquer lugar do áudio. Não compatível com streaming a menos que você restrinja a atenção (Whisper-Streaming em chunks, 2024).

Vantagens: maior qualidade em ASR offline, fácil de treinar com ferramentas padrão de seq2seq. Desvantagem: latência autorregressiva é proporcional ao comprimento da saída; não faz streaming sem engenharia adicional.

### WER: o único número

**Word Error Rate** = $(S + D + I) / N$, onde $S$=substituições, $D$=deleções, $I$=inserções, $N$=contagem de palavras de referência. Corresponde à distância de edição de Levenshtein em nível de palavra. Menor é melhor. Um WER acima de 20% é geralmente inutilizável; abaixo de 5% está em paridade humana para fala lida. Números de 2026 em benchmarks padrão:

| Modelo | LibriSpeech test-clean | LibriSpeech test-other | Tamanho |
|--------|------------------------|------------------------|---------|
| Parakeet-TDT-1.1B | 1,40% | 2,78% | 1,1B params |
| Whisper-Large-v3-turbo | 1,58% | 3,03% | 809M |
| Canary-1B Flash | 1,48% | 2,87% | 1B |
| Seamless M4T v2 | 1,7% | 3,5% | 2,3B |

Todos esses são baseados em encoder-decoder ou RNN-T. Sistemas CTC puros (wav2vec 2.0) ficam em torno de 1,8–2,1% no test-clean.

```figure
ctc-collapse
```

## Construa na prática

### Passo 1: decodificação gulosa (greedy) do CTC

```python
def ctc_greedy(frame_logits, blank=0, vocab=None):
    # frame_logits: lista de vetores de probabilidade por frame
    preds = [max(range(len(p)), key=lambda i: p[i]) for p in frame_logits]
    out = []
    prev = -1
    for p in preds:
        if p != prev and p != blank:
            out.append(p)
        prev = p
    return "".join(vocab[i] for i in out) if vocab else out
```

Duas regras: colapsar repetições consecutivas, descartar blanks. Exemplo: `a a _ _ a b b _ c` → `a a b c`.

### Passo 2: beam-search no CTC

```python
def ctc_beam(frame_logits, beam=8, blank=0):
    import math
    beams = [([], 0.0)]  # (tokens, log_prob)
    for p in frame_logits:
        log_p = [math.log(max(pi, 1e-10)) for pi in p]
        candidates = []
        for seq, lp in beams:
            for t, lpt in enumerate(log_p):
                new = seq[:] if t == blank else (seq + [t] if not seq or seq[-1] != t else seq)
                candidates.append((new, lp + lpt))
        candidates.sort(key=lambda x: -x[1])
        beams = candidates[:beam]
    return beams[0][0]
```

Em produção usa-se beam search em árvore de prefixos com fusão de LM; este é o esqueleto conceitual.

### Passo 3: WER

```python
def wer(ref, hyp):
    r, h = ref.split(), hyp.split()
    dp = [[0] * (len(h) + 1) for _ in range(len(r) + 1)]
    for i in range(len(r) + 1):
        dp[i][0] = i
    for j in range(len(h) + 1):
        dp[0][j] = j
    for i in range(1, len(r) + 1):
        for j in range(1, len(h) + 1):
            cost = 0 if r[i - 1] == h[j - 1] else 1
            dp[i][j] = min(
                dp[i - 1][j] + 1,
                dp[i][j - 1] + 1,
                dp[i - 1][j - 1] + cost,
            )
    return dp[len(r)][len(h)] / max(1, len(r))
```

### Passo 4: inferência com Whisper

```python
import whisper
model = whisper.load_model("large-v3-turbo")
result = model.transcribe("clip.wav")
print(result["text"])
```

Uma linha para o ASR geral mais forte de 2026. Roda em uma GPU de 24 GB a ~20× tempo real.

### Passo 5: streaming com Parakeet ou wav2vec 2.0

```python
from transformers import pipeline
asr = pipeline("automatic-speech-recognition", model="nvidia/parakeet-tdt-1.1b")
for chunk in streaming_audio():
    print(asr(chunk, return_timestamps=True))
```

ASR em streaming precisa de atenção do encoder em chunks e estado transportado (carryover); use uma biblioteca que suporte isso (NeMo para Parakeet, pipeline do `transformers` com `chunk_length_s`).

## Use na prática

A stack de 2026:

| Situação | Escolha |
|----------|---------|
| Inglês, offline, qualidade máxima | Whisper-large-v3-turbo |
| Multilíngue, robusto | SeamlessM4T v2 |
| Streaming, baixa latência | Parakeet-TDT-1.1B ou Riva |
| Edge, mobile, latência <500 ms | Whisper-Tiny quantizado ou Moonshine (2024) |
| Formato longo | Whisper com chunking baseado em VAD (WhisperX) |
| Específico de domínio (médico, jurídico) | Fine-tuning de wav2vec 2.0 + fusão com LM de domínio |

## Armadilhas que ainda vão para produção em 2026

- **Sem VAD.** Rodar o Whisper no silêncio produz alucinações ("Obrigado por assistir!"). Sempre proteja com VAD.
- **WER em nível de caractere vs palavra vs subpalavra.** Reporte WER em nível de palavra *após* normalização (minúsculas, pontuação removida).
- **Deriva de identificação de idioma.** O LID automático do Whisper roteia clipes ruidosos para japonês ou galês; force `language="en"` quando você souber.
- **Clipes longos sem chunking.** O Whisper tem uma janela de 30 segundos. Use `chunk_length_s=30, stride=5` para qualquer coisa maior.

## Entregue

Salve como `outputs/skill-asr-picker.md`. Escolha modelo, estratégia de decodificação, chunking e fusão de LM para um determinado alvo de implantação.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Ele decodifica de forma gulosa uma saída CTC criada manualmente e calcula o WER contra uma referência.
2. **Médio.** Implemente corretamente o beam search em árvore de prefixos do Passo 2 (considere a regra de mesclagem do blank). Compare com a decodificação gulosa em um dataset sintético de 10 exemplos.
3. **Difícil.** Use `whisper-large-v3-turbo` no [LibriSpeech test-clean](https://www.openslr.org/12). Calcule o WER nos primeiros 100 enunciados. Compare com os números publicados.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| CTC | A perda do token blank | Marginal sobre todos os alinhamentos frame-para-token; não-AR. |
| RNN-T | A perda de streaming | CTC + preditor do próximo token; lida com ordem das palavras. |
| Enc-dec com atenção | Estilo Whisper | Encoder + decoder com atenção cruzada; melhor qualidade offline. |
| WER | O número que você reporta | `(S+D+I)/N` em nível de palavra. |
| Blank | O vazio | Token especial no CTC sinalizando "nenhuma emissão neste frame". |
| Fusão de LM | Modelo de linguagem externo | Soma log-probs ponderadas do LM durante o beam search. |
| VAD | O portão de silêncio | Detector de atividade vocal; recorta trechos sem fala. |

## Leitura complementar

- [Graves et al. (2006). Connectionist Temporal Classification](https://www.cs.toronto.edu/~graves/icml_2006.pdf) — o artigo do CTC.
- [Graves (2012). Sequence Transduction with RNNs](https://arxiv.org/abs/1211.3711) — o artigo do RNN-T.
- [Radford et al. / OpenAI (2022). Whisper: Robust Speech Recognition via Large-Scale Weak Supervision](https://arxiv.org/abs/2212.04356) — o artigo canônico de 2022; extensão v3-turbo em 2024.
- [NVIDIA NeMo — Parakeet-TDT card](https://huggingface.co/nvidia/parakeet-tdt-1.1b) — líder do Open ASR Leaderboard de 2026.
- [Hugging Face — Open ASR Leaderboard](https://huggingface.co/spaces/hf-audio/open_asr_leaderboard) — benchmark ao vivo entre mais de 25 modelos.
