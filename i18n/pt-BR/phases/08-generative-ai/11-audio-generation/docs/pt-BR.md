# Geração de Áudio

> Áudio é um sinal 1-D a 16-48 kHz. Um clipe de cinco segundos tem 80-240k amostras. Nenhum transformer faz atenção diretamente nessa sequência. A solução para todo modelo de áudio em produção em 2026 é a mesma: um codec neural (Encodec, SoundStream, DAC) comprime o áudio para tokens discretos a 50-75 Hz, e um modelo transformer ou de difusão gera os tokens.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 6 · 02 (Features de Áudio), Fase 6 · 04 (ASR), Fase 8 · 06 (DDPM)
**Tempo:** ~45 minutos

## O problema

Três tarefas de geração de áudio:

1. **Text-to-speech (TTS).** Dado um texto, produzir fala. Fala limpa é de banda estreita e tem forte estrutura fonética — bem resolvida por transformer sobre tokens. VALL-E (Microsoft), NaturalSpeech 3, ElevenLabs, OpenAI TTS.
2. **Geração de música.** Dado um prompt (texto, melodia, progressão de acordes, gênero), produzir música. Distribuição muito mais ampla. MusicGen (Meta), Stable Audio 2.5, Suno v4, Udio, Riffusion.
3. **Efeitos sonoros / design de som.** Dado um prompt, produzir som ambiente ou Foley. AudioGen, AudioLDM 2, Stable Audio Open.

Todas as três rodam no mesmo substrato: codec neural de áudio + gerador token-AR ou de difusão.

## O conceito

![Geração de áudio: tokens de codec + transformer ou difusão](../assets/audio-generation.svg)

### Codecs neurais de áudio

Encodec (Meta, 2022), SoundStream (Google, 2021), Descript Audio Codec (DAC, 2023). Um encoder convolucional comprime a forma de onda em um vetor por passo de tempo; a quantização vetorial residual (RVQ) converte cada vetor em uma cascata de K índices de codebook. O decoder reverte o processo. Áudio a 24 kHz a 2 kbps usando 8 codebooks RVQ a 75 Hz = 600 tokens/seg.

```
waveform (16000 samples/sec)
    └─ encoder conv ─┐
                     ├─ RVQ layer 1 → indices at 75 Hz
                     ├─ RVQ layer 2 → indices at 75 Hz
                     ├─ ...
                     └─ RVQ layer 8
```

### Dois paradigmas generativos por cima

**Autorregressivo por tokens (Token-AR).** Achate os tokens RVQ em uma sequência e rode um transformer decoder-only. O MusicGen usa "delayed parallel" para emitir K fluxos de codebook em paralelo com deslocamentos por fluxo. O VALL-E gera tokens de fala a partir de um prompt de texto + amostra de voz de 3 segundos.

**Difusão latente.** Empacote tokens do codec como latentes contínuos ou modele-os com difusão categórica. O Stable Audio 2.5 usa flow matching em latentes contínuos de áudio. O AudioLDM 2 usa difusão texto-para-mel-para-áudio.

A tendência de 2024-2026: flow matching está vencendo na música (inferência mais rápida, amostras mais limpas), enquanto token-AR ainda domina na fala porque é naturalmente causal e faz streaming bem.

## Cenário de produção

| Sistema | Tarefa | Backbone | Latência |
|---------|--------|----------|----------|
| ElevenLabs V3 | TTS | Token-AR + vocoder neural | ~300ms primeiro token |
| OpenAI GPT-4o audio | Fala full-duplex | AR multimodal ponta a ponta | ~200ms |
| NaturalSpeech 3 | TTS | Flow matching latente | Sem streaming |
| Stable Audio 2.5 | Música / SFX | DiT + flow matching em latentes de áudio | ~10s para clipe de 1 minuto |
| Suno v4 | Músicas completas | Não divulgado; suspeita-se de token-AR | ~30s por música |
| Udio v1.5 | Músicas completas | Não divulgado | ~30s por música |
| MusicGen 3.3B | Música | Token-AR no Encodec 32kHz | Tempo real |
| AudioCraft 2 | Música + SFX | Flow matching | ~5s para clipe de 5s |
| Riffusion v2 | Música | Difusão de espectrograma | ~10s |

```figure
score-matching
```

## Construa na prática

`code/main.py` simula a ideia central: treinar um pequeno transformer de próximo token em sequências sintéticas de "tokens de áudio" geradas a partir de dois "estilos" distintos (tokens baixos e altos alternados para o estilo A, rampa monotônica para o estilo B). Condicione no estilo e amostre.

### Passo 1: tokens de áudio sintéticos

```python
def make_tokens(style, length, vocab_size, rng):
    if style == 0:  # "estilo fala": alternado
        return [i % vocab_size for i in range(length)]
    # "estilo música": rampa
    return [(i * 3) % vocab_size for i in range(length)]
```

### Passo 2: treinar um pequeno preditor de tokens

Um preditor estilo bigrama condicionado no estilo. O ponto é o padrão: tokens de codec → treinamento com entropia cruzada → amostragem autorregressiva.

### Passo 3: amostrar condicionalmente

Dado o token de estilo e um token inicial, amostre o próximo token da distribuição prevista. Continue por 20-40 tokens.

## Armadilhas

- **A qualidade do codec limita a qualidade da saída.** Se o codec não consegue representar um som fielmente, nenhuma qualidade do gerador ajuda. DAC é o melhor modelo aberto atual.
- **Acúmulo de erro no RVQ.** Cada camada RVQ modela o resíduo da anterior. Erros na camada 1 se propagam. Amostrar com temperatura 0 nas camadas superiores ajuda.
- **Estrutura musical.** 30 segundos de tokens dão 20k+ tokens a 75 Hz. Difícil para transformers. O MusicGen usa janela deslizante + continuação de prompt; o Stable Audio usa clipes menores + crossfading.
- **Artefatos nas bordas.** O crossfading entre clipes gerados exige overlap-add cuidadoso.
- **Apetite por dados limpos.** Geradores de música precisam de dezenas de milhares de horas de música licenciada. O processo da RIAA contra Suno / Udio (2024) trouxe isso à tona.
- **Ética de clonagem de voz.** Uma amostra de 3 segundos mais um prompt de texto bastam para VALL-E / XTTS / ElevenLabs clonarem uma voz. Todo modelo em produção precisa de detecção de abuso + listas de opt-out.

## Use na prática

| Tarefa | Stack em 2026 |
|--------|---------------|
| TTS comercial | ElevenLabs, OpenAI TTS ou Azure Neural |
| Clonagem de voz (com consentimento verificado) | XTTS v2 (aberto) ou ElevenLabs Pro |
| Música de fundo, rápido | API do Stable Audio 2.5, Suno ou Udio |
| Música com letra | Suno v4 ou Udio v1.5 |
| Efeitos sonoros / Foley | AudioCraft 2, ElevenLabs SFX ou Stable Audio Open |
| Agente de voz em tempo real | GPT-4o realtime ou Gemini Live |
| Pesquisa em música com pesos abertos | MusicGen 3.3B, Stable Audio Open 1.0, AudioLDM 2 |
| Dublagem / tradução | HeyGen, ElevenLabs Dubbing |

## Entregue

Salve `outputs/skill-audio-brief.md`. A skill recebe um briefing de áudio (tarefa, duração, estilo, voz, licença) e retorna: modelo + hospedagem, formato de prompt (tags de gênero, descritores de estilo, marcadores estruturais), cadeia codec + gerador + vocoder, protocolo de seed e plano de avaliação (MOS / score CLAP / CER para TTS / A/B com usuários).

## Exercícios

1. **Fácil.** Execute `code/main.py` e defina o estilo explicitamente. Verifique se as sequências geradas correspondem ao padrão do estilo.
2. **Médio.** Adicione decodificação paralela atrasada (delayed parallel): simule 2 fluxos de tokens que devem permanecer defasados por 1 passo. Treine um preditor conjunto.
3. **Difícil.** Use o HuggingFace transformers para rodar o MusicGen-small localmente. Gere um clipe de 10 segundos com três prompts diferentes; faça um A/B para aderência ao estilo.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Codec | "Compressão neural" | Encoder / decoder para áudio; saída típica são tokens a 50-75 Hz. |
| RVQ | "VQ Residual" | Cascata de K quantizadores; cada um modela o resíduo do anterior. |
| Token | "Um símbolo do codec" | Índice discreto em um codebook; 1024 ou 2048 típico. |
| Delayed parallel | "Codebooks defasados" | Emite K fluxos de tokens com deslocamentos escalonados para reduzir o comprimento da sequência. |
| Flow matching | "A vitória de 2024 para áudio" | Alternativa à difusão com trajetórias mais retas; amostragem mais rápida. |
| Prompt de voz | "Amostra de 3 segundos" | Embedding de locutor ou prefixo de tokens que guia a voz clonada. |
| Espectrograma Mel | "O visual" | Espectrograma perceptual em log-magnitude; usado por muitos sistemas de TTS. |
| Vocoder | "Mel para onda" | Componente neural que converte espectrogramas mel de volta para áudio. |

## Nota de produção: áudio é um problema de streaming

Áudio é a única modalidade de saída que os usuários esperam receber *enquanto está sendo gerada*, não tudo de uma vez. Em termos de produção, isso significa que o TPOT importa (Time Per Output Token) porque a velocidade de escuta do usuário é o throughput-alvo — não a velocidade de leitura. Para áudio a 16kHz tokenizado a ~75 tokens/segundo (Encodec), o servidor precisa gerar ≥75 tokens/seg por usuário para manter a reprodução fluida.

Duas consequências arquiteturais:

- **Modelos de áudio com flow-matching não fazem streaming trivialmente.** Stable Audio 2.5 e AudioCraft 2 renderizam um clipe de comprimento fixo em uma única passagem. Para fazer streaming, você divide o clipe em blocos e sobrepõe as bordas — pense em difusão em janela deslizante — adicionando 100-300ms de overhead de latência em comparação a um modelo AR de codec.

Se o produto é "chat de voz ao vivo" ou "continuação musical em tempo real", escolha o caminho AR de codec. Se é "renderizar um clipe de 30 segundos ao enviar", o flow-matching vence em qualidade e latência total.

## Leitura complementar

- [Défossez et al. (2022). Encodec: High Fidelity Neural Audio Compression](https://arxiv.org/abs/2210.13438) — o padrão de codec.
- [Zeghidour et al. (2021). SoundStream](https://arxiv.org/abs/2107.03312) — o primeiro codec neural de áudio amplamente usado.
- [Kumar et al. (2023). High-Fidelity Audio Compression with Improved RVQGAN (DAC)](https://arxiv.org/abs/2306.06546) — DAC.
- [Wang et al. (2023). Neural Codec Language Models are Zero-Shot Text to Speech Synthesizers (VALL-E)](https://arxiv.org/abs/2301.02111) — VALL-E.
- [Copet et al. (2023). Simple and Controllable Music Generation (MusicGen)](https://arxiv.org/abs/2306.05284) — MusicGen.
- [Liu et al. (2023). AudioLDM 2: Learning Holistic Audio Generation with Self-supervised Pretraining](https://arxiv.org/abs/2308.05734) — AudioLDM 2.
- [Stability AI (2025). Stable Audio 2.5](https://stability.ai/news-updates/stability-ai-introduces-stable-audio-25-the-first-audio-model-built-for-enterprise-sound-production-at-scale) — text-to-music de 2025 com flow matching.
