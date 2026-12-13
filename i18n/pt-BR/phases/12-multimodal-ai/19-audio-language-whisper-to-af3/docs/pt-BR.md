# Modelos Áudio-Linguagem: o Arco do Whisper ao Audio Flamingo 3

> O Whisper (Radford et al., dezembro de 2022) resolveu o reconhecimento de fala — 680k horas de fala multilíngue fracamente supervisionada, um transformer encoder-decoder simples, um benchmark que fez todo lançamento subsequente de ASR citá-lo. Mas reconhecimento não é raciocínio. Perguntar "quais instrumentos estão nesta gravação", "qual emoção o falante está expressando" ou "o que aconteceu no minuto 3" exige compreensão de áudio, não transcrição. Qwen-Audio, SALMONN, LTU e o Audio Flamingo 3 da NVIDIA (AF3, julho de 2025) construíram progressivamente essa pilha: manter encoders da classe Whisper, acoplar Q-formers, treinar em dados de instrução áudio-texto e adicionar raciocínio chain-of-thought. Esta lição percorre esse arco.

**Tipo:** Construir
**Linguagens:** Python (stdlib, espectrograma log-Mel + esqueleto de Q-former de áudio), TypeScript
**Pré-requisitos:** Phase 6 (Speech and Audio), Phase 12 · 03 (Q-Former)
**Tempo:** ~180 minutos

## Objetivos de aprendizagem

- Calcular um espectrograma log-Mel a partir de uma forma de onda: janelamento, FFT, bancos de filtros, transformação logarítmica.
- Comparar opções de encoder: encoder do Whisper, BEATs, híbrido AF-Whisper. Quando cada um vence.
- Construir um Q-former de áudio: N queries aprendíveis fazendo atenção cruzada sobre patches do espectrograma.
- Explicar o treinamento em cascata (Whisper-depois-LLM) vs áudio-LLM ponta a ponta: por que o ponta a ponta escala melhor para raciocínio.

## O problema

O reconhecimento de fala foi resolvido pelo Whisper. O OCR do áudio virou commodity. Mas "commodity" para na transcrição. Se o modelo não consegue raciocinar sobre o que ouviu — temporização, falantes, emoção, estrutura musical, sons ambientais — a transcrição sozinha não sustenta recursos de produto.

Três rotas óbvias:

1. Cascata: Whisper transcreve, LLM raciocina sobre a transcrição. Funciona para cenários de fala pura. Falha para música, áudio ambiental, sobreposição de múltiplos falantes, emoção.

2. Áudio-LLM ponta a ponta: um encoder de áudio envia tokens de áudio diretamente a um LLM, pulando a transcrição. Preserva informação acústica (emoção, falante, ambiente). Precisa de novos dados de treinamento.

3. Híbrido: encoder de áudio + decoder de texto capaz de transcrever e raciocinar. Qwen-Audio e Audio Flamingo escolhem essa rota.

## O conceito

### Espectrograma log-Mel: a característica de entrada

Todo encoder de áudio começa com a mesma característica: um espectrograma log-Mel.

1. Reamostre para 16 kHz.
2. Transformada de Fourier de tempo curto (STFT) com janelas de 25ms e passo (hop) de 10ms.
3. Tome a magnitude do resultado da FFT.
4. Aplique bancos de filtros Mel (tipicamente 80 filtros espaçados logaritmicamente de 0–8000 Hz) para mapear para frequência perceptual.
5. Comprima com logaritmo $(\log(1 + x))$ para faixa dinâmica.

Resultado: um array 2D de formato (T, 80), onde T é o número de quadros temporais. Para um clipe de 30 segundos a uma taxa de 100 Hz: (3000, 80).

### O encoder do Whisper

O encoder do Whisper é um transformer estilo ViT de 12 camadas que processa o espectrograma log-Mel como uma sequência de quadros temporais. Saída: um vetor de estado oculto por quadro temporal.

Para ASR, o decoder do Whisper é um transformer com atenção cruzada que gera tokens de texto condicionados na saída do encoder. Encoder-decoder padrão.

Para ALMs (áudio-LLMs), você quer a saída do encoder como entrada para um LLM diferente. O padrão: encoder do Whisper congelado, Q-former treinável, LLM congelado ou ajustado.

### BEATs e encoders específicos para áudio

O Whisper foi treinado em dados dominados por fala. Ele é mais fraco para música e áudio ambiental.

O BEATs (Chen et al., 2022) é um transformer autossupervisionado treinado no AudioSet. Captura música e sons ambientais melhor que o Whisper na mesma contagem de parâmetros.

AF-Whisper (o encoder do Audio Flamingo 3): parte do encoder do Whisper-large-v3 e continua treinando-o em fala, som e música juntos, para que um único encoder carregue tanto o sinal linguístico quanto o acústico. Sistemas anteriores como o SALMONN obtinham a mesma cobertura concatenando características do Whisper e do BEATs.

### Q-former de áudio

Mesmo padrão do Q-former visual do BLIP-2. Um número fixo de queries aprendíveis (frequentemente 32 ou 64) faz atenção cruzada sobre os quadros de saída do encoder de áudio. As queries tornam-se tokens de áudio consumidos pelo LLM.

Estágio de treinamento de alinhamento: apenas Q-former, perdas contrastiva + legendagem em pares áudio-texto (AudioCaps, Clotho). Estágio de instrução: ponta a ponta, descongela o LLM, treina em dados de instrução.

### O arco — SALMONN, Qwen-Audio, AF3

SALMONN (Tang et al., 2023): Whisper + BEATs + Q-former + LLaMA. O primeiro áudio-LLM aberto com capacidade séria de raciocínio. Benchmarks no MMAU mostram ~0,55 composto.

Qwen-Audio (Chu et al., 2023): arquitetura semelhante, treinado em um conjunto de dados mais rico, ajustado para diálogo multi-turno. MMAU ~0,60.

LTU — Listen, Think, Understand (Gong et al., 2023): dados explícitos de raciocínio, foco em chain-of-thought sobre clipes de áudio. Menor, porém mais focado.

Audio Flamingo 3 (Goel et al., julho de 2025): o atual SOTA aberto. Backbone LLM de 7B (Qwen2.5-7B), um encoder de áudio AF-Whisper construído a partir do Whisper-large-v3, pequenas camadas adaptadoras para o LLM, treinado em 1M+ pares de instrução áudio-texto. MMAU 0,72, empata com a fronteira proprietária em algumas subtarefas.

O AF3 também introduz chain-of-thought sob demanda para áudio: o modelo pode opcionalmente emitir tokens de pensamento ("deixe-me identificar os instrumentos primeiro: ...") antes da resposta final. A acurácia em tarefas complexas de raciocínio sobe 3–5 pontos quando o pensamento está habilitado.

### Cascata vs ponta a ponta

Pipeline em cascata:

1. Whisper transcreve áudio → texto.
2. LLM raciocina sobre texto.

Funciona perfeitamente para "resuma este podcast". Falha para:
- "Qual é o clima emocional desta música?" — o clima está no som, não nas palavras.
- "Quem está falando, Alice ou Bob?" — exige identificação de falante.
- "Em que segundo acontece a explosão?" — o aterramento temporal se perde no texto.
- "Este áudio é real ou gerado?" — detecção de deepfake precisa de características acústicas.

Ponta a ponta preserva o sinal acústico. Qwen-Audio e AF3 lidam nativamente com música, ambiente e emoção.

### Receita de produção de 2026

Para um novo produto de compreensão de áudio:

- Em cascata se: o objetivo é transcrição, sem música, sem inferência de emoção.
- Família AF3 / Qwen-Audio se: música, emoção, múltiplos falantes ou raciocínio complexo sobre áudio.

Em cascata é mais barato e simples. Ponta a ponta é mais capaz.

### MMAU — o benchmark de raciocínio em áudio

MMAU (Massive Multimodal Audio Understanding) é o benchmark de raciocínio em áudio de 2024–2025:

- 10.000 pares de QA áudio-texto entre fala, música e sons ambientais.
- Cobre classificação, raciocínio temporal, raciocínio causal e QA aberto.
- Testa o que pipelines em cascata sistematicamente perdem.

SOTA aberto (AF3) em 0,72; fronteira proprietária ~0,78 (Gemini 2.5 Pro, Claude Opus 4.7). A lacuna é menor do que a diferença aberto-vs-fechado do VideoMME, indicando que os áudio-LLMs estão amadurecendo.

```figure
audio-text-ctc
```

## Use na prática

`code/main.py`:

- Implementa cálculo de espectrograma log-Mel em stdlib: janelamento, DFT ingênua, banco de filtros Mel.
- Esqueleto de Q-former de áudio: dados os quadros de saída do encoder, calcula Q, K, V, atenção e emite N tokens.
- Comparação cascata-vs-ponta-a-ponta em uma tarefa simples.

## Entregue

Esta lição produz `outputs/skill-audio-llm-pipeline-picker.md`. Dada uma tarefa de áudio (transcrição, marcação musical, inferência de emoção, diarização multi-falante, classificação de ambiente), ele escolhe cascata, AF3 ponta a ponta ou um híbrido.

## Exercícios

1. Calcule a dimensão do espectrograma log-Mel para um clipe de 30 segundos a 16kHz, janela de 25ms, passo de 10ms, 80 bins Mel. Como isso muda a 48kHz?

2. Por que o Whisper tem desempenho inferior em música? Quais características de áudio o BEATs captura que o Whisper não captura?

3. Q-former de áudio com 64 queries vs 32: em qual complexidade de tarefa 64 compensam? 32 economizam computação para quê?

4. Leia a Seção 4 do AF3 sobre pensamento sob demanda. Proponha três tarefas de áudio em que chain-of-thought mais ajuda.

5. Implemente um pipeline mínimo de diarização usando a saída do AF3. Como você sinaliza trocas de falante?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Espectrograma log-Mel | "Características Mel" | Array 2D (tempo, frequência) de valores de log-magnitude após bancos de filtros Mel |
| Q-former de áudio | "Perceiver de áudio" | Gargalo de atenção cruzada da saída do encoder de áudio para queries de tamanho fixo que alimentam o LLM |
| Cascata | "ASR-depois-LLM" | Pipeline onde o Whisper transcreve e um LLM de texto raciocina; perde informação acústica |
| Ponta a ponta | "Áudio-LLM" | Características de áudio entram diretamente no LLM via Q-former; preserva sinal acústico |
| BEATs | "Encoder AudioSet" | Transformer SSL treinado no AudioSet; forte em música + sons ambientais |
| MMAU | "Benchmark de raciocínio em áudio" | 10k pares de QA entre fala, música e ambiente; padrão de avaliação de 2024 |
| Pensamento sob demanda | "CoT de áudio" | O modelo pode opcionalmente emitir tokens de raciocínio antes da resposta final, elevando a acurácia em 3–5 pts |

## Leitura complementar

- [Radford et al. — Whisper (arXiv:2212.04356)](https://arxiv.org/abs/2212.04356)
- [Chu et al. — Qwen-Audio (arXiv:2311.07919)](https://arxiv.org/abs/2311.07919)
- [Goel et al. — Audio Flamingo 3 (arXiv:2507.08128)](https://arxiv.org/abs/2507.08128)
- [Tang et al. — SALMONN (arXiv:2310.13289)](https://arxiv.org/abs/2310.13289)
- [Gong et al. — LTU (arXiv:2305.10790)](https://arxiv.org/abs/2305.10790)
