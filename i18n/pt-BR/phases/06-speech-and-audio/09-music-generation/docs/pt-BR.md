# Geração de Música — MusicGen, Stable Audio, Suno e o Terremoto do Licenciamento

> Geração de música em 2026: Suno v5 e Udio v4 dominam o comercial; MusicGen, Stable Audio Open e ACE-Step lideram o open-source. O problema técnico está em grande parte resolvido. O problema jurídico (acordo de US$ 500 milhões da Warner Music, acordo da UMG) remodelou o campo em 2025–2026.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 6 · 02 (Espectrogramas), Fase 4 · 10 (Modelos de Difusão)
**Tempo:** ~75 minutos

## O problema

Texto → um clipe de música de 30 segundos a 4 minutos, com letra, vocais e estrutura. Três subproblemas:

1. **Geração instrumental.** Texto como "bateria lo-fi hip-hop com teclados quentes" → áudio. MusicGen, Stable Audio, AudioLDM.
2. **Geração de canção (com vocais + letra).** "Música country sobre noites chuvosas no Texas" → música completa. Suno, Udio, YuE, ACE-Step.
3. **Condicional / controlável.** Estender um clipe existente, regenerar uma ponte, trocar de gênero, separar stems ou fazer inpainting. O inpainting + separação de stems do Udio é o recurso de 2026 a ser igualado.

## O conceito

![Geração de música: LM de tokens vs difusão, o mapa de modelos de 2026](../assets/music-generation.svg)

### LM de tokens sobre tokens de codec neural

O **MusicGen** da Meta (2023, MIT) e muitos derivados: condiciona em embeddings de texto/melodia, prevê autorregressivamente tokens EnCodec (32 kHz, 4 codebooks) e decodifica com EnCodec. 300M–3,3B de parâmetros. Linha de base forte; tem dificuldade além de 30 segundos.

O **ACE-Step** (open-source, 4B XL lançado em abril de 2026) estende isso para geração de música completa condicionada por letra. O mais próximo que a comunidade aberta tem do Suno.

### Difusão sobre mels ou latentes

**Stable Audio (2023)** e **Stable Audio Open (2024)**: difusão latente em áudio comprimido. Excelente em loops, design de som, texturas ambientais. Não é ótimo em músicas completas estruturadas.

**AudioLDM / AudioLDM2**: texto-para-áudio via difusão latente estilo T2I, generalizado para música, efeitos sonoros e fala.

### Híbrido (produção) — Suno, Udio, Lyria

Pesos fechados. Provavelmente LM de codec AR + vocoder baseado em difusão com cabeças especializadas para voz / bateria / melodia. O Suno v5 (2026) é o líder de qualidade com ELO 1293. O Udio v4 adiciona inpainting + separação de stems (downloads separados de baixo, bateria, vocais).

### Avaliação

- **FAD (Fréchet Audio Distance).** Distância no nível de embedding entre a distribuição de áudio gerado vs real usando características VGGish ou PANNs. Menor é melhor. MusicGen small: 4,5 FAD no MusicCaps; SOTA ~3,0.
- **Musicalidade (subjetiva).** Preferência humana. Suno v5 ELO 1293 lidera.
- **Alinhamento texto-áudio.** Pontuação CLAP entre prompt e saída.
- **Artefatos de musicalidade.** Transições fora do tempo, deriva de frase vocal, perda de estrutura após 30 s.

## Mapa de modelos de 2026

| Modelo | Parâmetros | Duração | Vocais | Licença |
|--------|------------|---------|--------|---------|
| MusicGen-large | 3,3B | 30 s | não | MIT |
| Stable Audio Open | 1,2B | 47 s | não | Stability não comercial |
| ACE-Step XL (Abr 2026) | 4B | &gt; 2 min | sim | Apache-2.0 |
| YuE | 7B | &gt; 2 min | sim, multilíngue | Apache-2.0 |
| Suno v5 (fechado) | ? | 4 min | sim, ELO 1293 | comercial |
| Udio v4 (fechado) | ? | 4 min | sim + stems | comercial |
| Google Lyria 3 (fechado) | ? | tempo real | sim | comercial |
| MiniMax Music 2.5 | ? | 4 min | sim | API comercial |

## O cenário jurídico (2025–2026)

- **Acordo Warner Music vs Suno.** US$ 500M. A WMG agora tem supervisão sobre semelhança com IA, direitos musicais e faixas geradas por usuários no Suno. Acordo semelhante da UMG no Udio.
- **EU AI Act** + **California SB 942**: música gerada por IA deve ser declarada.
- **Riffusion / MusicGen** sob MIT não têm passivo de conformidade, mas também não têm vocais comerciais.

Padrões seguros para lançar em produção:

1. Gerar apenas instrumental (MusicGen, Stable Audio Open, saídas MIT/CC0).
2. Usar APIs comerciais (Suno, Udio, ElevenLabs Music) com licença por geração.
3. Treinar em catálogo próprio ou licenciado (a maioria das empresas acaba aqui).
4. Marcar gerações com marcas d'água + metadados.

```figure
sp-codec-tokens
```

## Construa na prática

### Passo 1: gerar com MusicGen

```python
from audiocraft.models import MusicGen
import torchaudio

model = MusicGen.get_pretrained("facebook/musicgen-small")
model.set_generation_params(duration=10)
wav = model.generate(["upbeat synthwave with driving drums, 128 BPM"])
torchaudio.save("out.wav", wav[0].cpu(), 32000)
```

Três tamanhos: `small` (300M, rápido), `medium` (1,5B), `large` (3,3B). O Small basta para testar "se a ideia funciona".

### Passo 2: condicionamento por melodia

```python
melody, sr = torchaudio.load("humming.wav")
wav = model.generate_with_chroma(
    ["jazz piano cover"],
    melody.squeeze(),
    sr,
)
```

O MusicGen-melody recebe um cromagrama e preserva a melodia enquanto troca o timbre. Útil para "me dê esta melodia como um quarteto de cordas".

### Passo 3: avaliação FAD

```python
from frechet_audio_distance import FrechetAudioDistance
fad = FrechetAudioDistance()

fad.get_fad_score("generated_folder/", "reference_folder/")
```

Calcula a distância de embeddings VGGish. Útil para testes de regressão no nível de gênero; não substitui ouvintes humanos.

### Passo 4: integrando ao fluxo de trabalho LLM-música

Combine com as ideias das Lições 7–8:

```python
prompt = "Write a 30-second jazz loop. Describe the drums, bass, and piano voicing."
description = llm.complete(prompt)
music = musicgen.generate([description], duration=30)
```

## Use na prática

| Objetivo | Stack |
|----------|-------|
| Design de som instrumental | Stable Audio Open |
| Música adaptativa / de jogos | Google Lyria RealTime (fechado) |
| Músicas completas com vocais (comercial) | Suno v5 ou Udio v4 com licença explícita |
| Músicas completas com vocais (aberto) | ACE-Step XL ou YuE |
| Jingle curto de anúncio | MusicGen condicionado por melodia em uma referência cantarolada |
| Fundo de videoclipe | MusicGen + Stable Video Diffusion |

## Armadilhas que ainda vão para produção em 2026

- **Prompts de lavagem de direitos autorais.** "Música no estilo de Taylor Swift" — Suno/Udio comerciais filtram isso hoje, modelos abertos não. Adicione sua própria lista de filtros.
- **Repetição / deriva após 30 s.** Modelos AR entram em loop. Faça crossfade de múltiplas gerações ou use ACE-Step para coerência estrutural.
- **Deriva de andamento (tempo).** Modelos fogem do BPM. Use tags de BPM no prompt e pós-filtre com `beat_track` do librosa.
- **Inteligibilidade vocal.** O Suno é excelente; modelos abertos frequentemente embolam palavras. Se a letra importa, use uma API comercial ou faça fine-tuning.
- **Saída mono.** Modelos abertos geram mono ou estéreo falso. Melhore com uma reconstrução estéreo adequada (ezst, difusão estéreo da Cartesia).

## Entregue

Salve como `outputs/skill-music-designer.md`. Escolha modelo, estratégia de licença, plano de duração / estrutura e metadados de divulgação para uma implantação de geração de música.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Ele produz uma progressão de acordes "generativa" + padrão de bateria como símbolos ASCII — um desenho animado de geração de música. Reproduza via qualquer renderizador MIDI se quiser.
2. **Médio.** Instale `audiocraft`, gere clipes de 10 segundos em 4 prompts de gênero com MusicGen-small e meça o FAD contra um conjunto de gênero de referência.
3. **Difícil.** Usando ACE-Step (ou MusicGen-melody), gere três variações da mesma melodia com diferentes prompts de timbre. Calcule a similaridade CLAP com o prompt para verificar o alinhamento.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| FAD | FID de áudio | Distância de Fréchet entre distribuições de embeddings de áudio real vs gerado. |
| Cromagrama | Melodia como alturas | Vetor de 12 dimensões por frame; entrada para condicionamento por melodia. |
| Stems | Faixas de instrumentos | Baixo / bateria / vocais / melodia separados como WAV. |
| Inpainting | Regenerar uma seção | Mascara uma janela de tempo; o modelo regenera apenas aquela parte. |
| CLAP | CLIP de texto-áudio | Embedding contrastivo áudio-texto; avalia alinhamento texto-áudio. |
| EnCodec | Codec de música | Codec neural da Meta usado pelo MusicGen; 32 kHz, 4 codebooks. |

## Leitura complementar

- [Copet et al. (2023). MusicGen](https://arxiv.org/abs/2306.05284) — o benchmark autorregressivo aberto.
- [Evans et al. (2024). Stable Audio Open](https://arxiv.org/abs/2407.14358) — o padrão para design de som.
- [ACE-Step](https://github.com/ace-step/ACE-Step) — gerador aberto de 4B para músicas completas, abril de 2026.
- [Suno v5 platform docs](https://suno.com) — o líder comercial de qualidade.
- [AudioLDM2](https://arxiv.org/abs/2308.05734) — difusão latente para música + efeitos sonoros.
- [WMG-Suno settlement coverage](https://www.musicbusinessworldwide.com/warner-music-group-settles-with-suno-strikes-first-of-its-kind-deal-with-ai-song-generator/) — precedente de nov. de 2025.
