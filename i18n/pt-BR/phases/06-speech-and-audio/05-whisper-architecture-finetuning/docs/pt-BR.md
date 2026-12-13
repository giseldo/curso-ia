# Whisper — Arquitetura e Fine-Tuning

> O Whisper é um transformer encoder-decoder com janela de 30 segundos, treinado em 680 mil horas de pares áudio-texto multilíngues com supervisão fraca. Uma arquitetura, múltiplas tarefas, robusto em 99 idiomas. O ASR de referência de 2026.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 6 · 04 (ASR), Fase 5 · 10 (Atenção), Fase 7 · 05 (Transformer Completo)
**Tempo:** ~75 minutos

## O problema

O Whisper, lançado pela OpenAI em setembro de 2022, foi o primeiro modelo de ASR a ser entregue como commodity: cole o áudio, receba o texto, 99 idiomas, robusto a ruído, roda em um laptop. Em 2024 a OpenAI lançou as variantes Large-v3 e Turbo; em 2026, o Whisper é a linha de base padrão para tudo, desde transcrição de podcasts até assistentes de voz e legendas do YouTube.

Mas o Whisper não é um pipeline que você pode tratar como caixa-preta para sempre. A mudança de domínio o destrói — jargão técnico, sotaques de locutores, nomes próprios, clipes curtos, silêncio. Você precisa saber:

1. O que ele realmente é por dentro.
2. Como fornecer a ele áudio em chunks, em streaming ou de formato longo corretamente.
3. Quando fazer fine-tuning e como.

## O conceito

![Encoder-decoder do Whisper, tarefas, inferência em chunks, fine-tuning](../assets/whisper.svg)

**Arquitetura.** Transformer encoder-decoder padrão.

- Entrada: espectrograma log-mel de 30 segundos, 80 mels, hop de 10 ms → 3000 frames. Clipes mais curtos recebem zero-padding, clipes mais longos são divididos em chunks.
- Encoder: downsampling convolucional (stride 2) + `N` blocos transformer. Para Large-v3: 32 camadas, 1280 dimensões, 20 cabeças.
- Decoder: `N` blocos transformer com autoatenção causal + atenção cruzada para a saída do encoder. Mesmo tamanho que o encoder.
- Saída: tokens BPE sobre um vocabulário de 51.865 tokens.

O Large-v3 tem 1,55B de parâmetros. O Turbo usa um decoder de 4 camadas (em vez de 32), reduzindo a latência em 8× com uma perda <1% de WER.

**O formato de prompt.** O Whisper é um modelo multitarefa guiado por tokens especiais no prompt do decoder:

```text
<|startoftranscript|><|en|><|transcribe|><|notimestamps|> Hello world.<|endoftext|>
```

- `<|en|>`: tag de idioma; indica o idioma falado no áudio. Omita e o Whisper detecta o idioma primeiro.
- `<|transcribe|>` ou `<|translate|>`: tag de tarefa; transcreve a fala em seu idioma de origem ou traduz para texto em inglês.
- `<|notimestamps|>`: pula timestamps em nível de palavra (mais rápido).

O prompt é o que permite que um único modelo execute várias tarefas. Troque `<|en|>` por `<|fr|>` e ele transcreve francês.

**Janela de 30 segundos.** Tudo é fixado em 30 segundos. Clipes maiores precisam de chunking; clipes menores recebem padding. Janelas não são processadas em streaming nativamente — é por isso que existem WhisperX, Whisper-Streaming e faster-whisper.

**Normalização log-mel.** `(log_mel - mean) / std` onde as estatísticas vêm do próprio corpus de treinamento do Whisper. Você *deve* usar o pré-processamento do Whisper (`whisper.audio.log_mel_spectrogram`), não `librosa.feature.melspectrogram`.

### Variantes em 2026

| Variante | Parâmetros | Latência (A100) | WER (LibriSpeech-clean) |
|----------|------------|-----------------|-------------------------|
| Tiny | 39M | 1× tempo real | 5,4% |
| Base | 74M | 1× | 4,1% |
| Small | 244M | 1× | 3,0% |
| Medium | 769M | 1× | 2,7% |
| Large-v3 | 1,55B | 2× | 1,8% |
| Large-v3-turbo | 809M | 8× | 1,58% |
| Whisper-Streaming (2024) | 1,55B | streaming | 2,0% |

### Fine-tuning

Fluxo de trabalho canônico em 2026:

1. Colete 10–100 horas de áudio do domínio-alvo com transcrições alinhadas.
2. Execute `transformers.Seq2SeqTrainer` com callback `generate_with_loss`.
3. Eficiente em parâmetros: LoRA em `q_proj`, `k_proj`, `v_proj` das camadas de atenção reduz a memória da GPU em 4× com custo <0,3 no WER.
4. Congele o encoder se você tiver <10 horas. Ajuste apenas o decoder.
5. Use o próprio tokenizador e formato de prompt do Whisper; nunca troque o tokenizador.

Resultados da comunidade: fazer fine-tuning do Medium em 20 horas de ditado médico reduz o WER de 12% para 4,5% em vocabulário médico. Fazer fine-tuning do Turbo em 4 horas de islandês reduz o WER de 18% para 6%.

```figure
sp-asr-attention
```

## Construa na prática

### Passo 1: rodar o Whisper pronto para uso

```python
import whisper
model = whisper.load_model("large-v3-turbo")
result = model.transcribe(
    "clip.wav",
    language="en",
    task="transcribe",
    temperature=0.0,
    condition_on_previous_text=False,  # evita repetição descontrolada
)
print(result["text"])
for seg in result["segments"]:
    print(f"[{seg['start']:.2f}–{seg['end']:.2f}] {seg['text']}")
```

Padrões importantes que você deve sempre sobrescrever: `temperature=0.0` (a amostragem usa por padrão uma cadeia de fallback 0.0 → 0.2 → 0.4 …), `condition_on_previous_text=False` (previne o problema de alucinação em cascata) e `no_speech_threshold=0.6` (detecção de silêncio).

### Passo 2: formato longo em chunks

```python
# whisperx é a referência de 2026 para formato longo com timestamps por palavra
import whisperx
model = whisperx.load_model("large-v3-turbo", device="cuda", compute_type="float16")
segments = model.transcribe("1hour.mp3", batch_size=16, chunk_size=30)
```

O WhisperX adiciona (1) filtragem com Silero VAD, (2) alinhamento em nível de palavra via wav2vec 2.0, (3) diarização via `pyannote.audio`. O cavalo de batalha de 2026 para transcrição em produção.

### Passo 3: fine-tuning com LoRA

```python
from transformers import WhisperForConditionalGeneration, WhisperProcessor
from peft import LoraConfig, get_peft_model

model = WhisperForConditionalGeneration.from_pretrained("openai/whisper-large-v3-turbo")
lora = LoraConfig(
    r=16, lora_alpha=32, target_modules=["q_proj", "v_proj"],
    lora_dropout=0.1, bias="none", task_type="SEQ_2_SEQ_LM",
)
model = get_peft_model(model, lora)
# model.print_trainable_parameters()  -> ~3M treináveis / 809M total
```

Depois o laço padrão do Trainer. Salve checkpoint a cada 1000 passos. Avalie com WER no conjunto de validação.

### Passo 4: inspecionar o que cada camada aprende

```python
# Capture os pesos de atenção cruzada durante a decodificação para ver o que o decoder atende.
with torch.inference_mode():
    out = model.generate(
        input_features=features,
        return_dict_in_generate=True,
        output_attentions=True,
    )
# out.cross_attentions: camada × cabeça × passo × comp_origem
```

Visualize com um mapa de calor — você verá um alinhamento diagonal conforme os passos do decoder varrem os frames do encoder. Essa diagonal é a noção do Whisper de timestamps de palavras.

## Use na prática

A stack de 2026:

| Situação | Escolha |
|----------|---------|
| Inglês geral, offline | Large-v3-turbo via `whisperx` |
| Mobile / edge | Whisper-Tiny quantizado (int8) ou Moonshine |
| Formato longo multilíngue | Large-v3 via `whisperx` + diarização |
| Idioma com poucos recursos | Fine-tuning de Medium ou Turbo com LoRA |
| Streaming (latência de 2 s) | Whisper-Streaming ou Parakeet-TDT |
| Timestamps por palavra | WhisperX (alinhamento forçado via wav2vec 2.0) |

`faster-whisper` (backend CTranslate2) é o runtime de inferência CPU+GPU mais rápido em 2026 — 4× mais rápido que o original com saída idêntica.

## Armadilhas que ainda vão para produção em 2026

- **Texto alucinado no silêncio.** O Whisper treinado em legendas inclui "Obrigado por assistir!", "Inscreva-se!", letras de música. Sempre aplique VAD antes de chamar.
- **Cascata de `condition_on_previous_text`.** Uma alucinação polui as janelas subsequentes. Defina `False` a menos que você precise de fluência entre chunks.
- **Padding em clipes curtos.** Um clipe de 2 segundos preenchido até 30 segundos pode alucinar no silêncio final. Use `pad=False` ou aplique VAD.
- **Estatísticas mel erradas.** Usar os mels do librosa em vez dos do Whisper produz saída quase aleatória. Use `whisper.audio.log_mel_spectrogram`.

## Entregue

Salve como `outputs/skill-whisper-tuner.md`. Projete um pipeline de fine-tuning ou inferência do Whisper para um determinado domínio.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Ele tokeniza um prompt no estilo Whisper, calcula orçamentos de formato decodificado e imprime o cronograma de chunks para um clipe de 10 minutos.
2. **Médio.** Instale `faster-whisper`, transcreva um podcast de 10 minutos, compare o WER contra uma transcrição humana. Teste `language="auto"` vs `language="en"` forçado.
3. **Difícil.** Usando `datasets` da HF, escolha um idioma em que o Whisper tem dificuldade (ex.: urdu), faça fine-tuning do Medium com LoRA por 2 épocas em 2 horas e reporte a variação no WER.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Janela de 30 s | O limite do Whisper | Limite rígido de entrada; divida áudios mais longos. |
| SOT | Start-of-transcript | `<\|startoftranscript\|>` inicia o prompt do decoder. |
| Token de timestamps | Alinhamento temporal | Cada deslocamento de 0,02 s é um token especial no vocabulário de 51k. |
| Turbo | A variante rápida | 4 camadas de decoder, 8× mais rápido, <1% de regressão no WER. |
| WhisperX | O wrapper de formato longo | VAD + Whisper + alinhamento wav2vec + diarização. |
| Fine-tuning LoRA | Ajuste eficiente | Adiciona adaptadores de baixo posto à atenção; treina ~0,3% dos parâmetros. |
| Alucinação | A falha silenciosa | Whisper produz texto fluente a partir de ruído/silêncio. |

## Leitura complementar

- [Radford et al. (2022). Whisper paper](https://arxiv.org/abs/2212.04356) — a arquitetura original e receita de treinamento.
- [OpenAI (2024). Whisper Large-v3-turbo release](https://github.com/openai/whisper/discussions/2363) — decoder de 4 camadas, ganho de velocidade de 8×.
- [Bain et al. (2023). WhisperX](https://arxiv.org/abs/2303.00747) — formato longo, alinhado por palavra, diarizado.
- [Systran — faster-whisper repo](https://github.com/SYSTRAN/faster-whisper) — baseado em CTranslate2, 4× mais rápido.
- [HuggingFace — Whisper fine-tune tutorial](https://huggingface.co/blog/fine-tune-whisper) — guia canônico de LoRA / fine-tuning completo.
