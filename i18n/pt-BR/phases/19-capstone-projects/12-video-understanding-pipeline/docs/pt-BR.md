# Capstone 12 — Pipeline de compreensão de vídeo (cena, QA, busca)

> A Twelve Labs transformou Marengo + Pegasus em produto. A VideoDB lançou a API CRUD-para-vídeo. O Molmo 2 do AI2 publicou checkpoints abertos de VLM. O contexto longo do Gemini lida nativamente com horas de vídeo. O TimeLens-100K definiu o temporal grounding em escala. O pipeline de 2026 está estabelecido: segmentação de cenas, legenda + embedding por cena, alinhamento de transcrição, índice multivetorial e uma consulta que responde com timestamps (início, fim) mais prévias de frames. O capstone é ingerir 100 horas, atingir benchmarks públicos e medir alucinação em perguntas de contagem e de ação.

**Tipo:** Capstone
**Linguagens:** Python (pipeline), TypeScript (UI, scaffold do pipeline)
**Pré-requisitos:** Fase 4 (CV), Fase 6 (fala), Fase 7 (transformers), Fase 11 (engenharia de LLMs), Fase 12 (multimodal), Fase 17 (infraestrutura)
**Fases exercitadas:** P4 · P6 · P7 · P11 · P12 · P17
**Tempo:** 30 horas

## O problema

O QA de vídeo longo é o problema multimodal mais faminto por banda na escala de 2026. O Gemini 2.5 Pro consegue ler nativamente um vídeo de 2 horas, mas ingerir 100 horas de vídeo em um corpus consultável ainda exige um índice em nível de cena. O formato de produção combina segmentação de cenas (TransNetV2 ou PySceneDetect), legendagem por cena com um VLM (Gemini 2.5, Qwen3-VL-Max ou Molmo 2), alinhamento de transcrição (Whisper-v3-turbo com timestamps por palavra) e um índice multivetorial que armazena legenda, embedding de frame e transcrição lado a lado. O pipeline de consulta responde com timestamps (início, fim) mais prévias de frames.

Os benchmarks são públicos (ActivityNet-QA, NeXT-GQA) mais o seu próprio conjunto customizado de 100 consultas. A alucinação em perguntas de contagem e de tipo ação é a classe de falha sabidamente difícil; o capstone a mede explicitamente.

## O conceito

Três pipelines rodam em paralelo na ingestão. A **segmentação de cenas** corta o vídeo em cenas. A **legendagem por VLM** gera uma legenda por cena e um embedding de frame a partir de um keyframe. O **alinhamento de ASR** produz timestamps em nível de palavra. Os três fluxos são unidos por (scene_id, intervalo de tempo). Cada cena recebe três tipos de vetor em um índice multivetorial (Qdrant): embedding da legenda, embedding do keyframe, embedding da transcrição.

Na hora da consulta, a pergunta em linguagem natural é disparada contra os três vetores; os resultados são combinados com RRF; um adaptador de temporal grounding (estilo TimeLens) refina a janela (início, fim) dentro da melhor cena. O sintetizador VLM (Gemini 2.5 Pro ou Qwen3-VL-Max) recebe consulta + melhores cenas + frames recortados e responde com timestamps citados e uma prévia do frame.

A medição de alucinação importa. Perguntas de contagem ("quantas pessoas entram na sala?") e de tipo ação ("o chef despeja antes de mexer?") são notoriamente pouco confiáveis. Reporte a acurácia separadamente das perguntas descritivas.

## Arquitetura

```
video file / URL
      |
      v
PySceneDetect / TransNetV2  (scene segmentation)
      |
      +--- per-scene keyframe --- VLM caption + frame embedding
      |                            (Gemini 2.5 Pro / Qwen3-VL-Max / Molmo 2)
      |
      +--- audio channel --- Whisper-v3-turbo ASR + word timestamps
      |
      v
multi-vector Qdrant: {caption_emb, keyframe_emb, transcript_emb}
      |
query:
  dense queries against all three -> RRF merge -> top-k scenes
      |
      v
TimeLens / VideoITG temporal grounding (refine start/end within scene)
      |
      v
VLM synth: query + top scenes + frame previews
      |
      v
answer + (start, end) timestamps + frame thumbs + citations
```

## Stack

- Segmentação de cenas: TransNetV2 (estado da arte 2024-26) ou PySceneDetect
- ASR: Whisper-v3-turbo via faster-whisper com timestamps por palavra
- Legendador + respondedor VLM: Gemini 2.5 Pro, Qwen3-VL-Max ou Molmo 2
- Temporal grounding: adaptador treinado com TimeLens-100K ou VideoITG
- Índice: Qdrant com suporte multivetorial (legenda / frame / transcrição)
- UI: Next.js 15 com player de vídeo HTML5 e miniaturas de cenas
- Avaliação: ActivityNet-QA, NeXT-GQA, conjunto customizado de 100 perguntas rotuladas à mão
- Benchmark de alucinação: subconjuntos de contagem e de tipo ação com rótulos manuais

```figure
cf-scene-index
```

## Construa na prática

1. **Walker de ingestão.** Aceite URLs do YouTube ou MP4s locais. Reduza para 720p se necessário. Persista `{video_id, file_path}`.

2. **Segmentação de cenas.** Rode TransNetV2 ou PySceneDetect para produzir `[{scene_id, start_ms, end_ms, keyframe_path}]`. Meta de 100 horas: ~6k-8k cenas.

3. **Passe de ASR.** Rode o Whisper-v3-turbo no áudio; exporte timestamps em nível de palavra; divida em fatias de transcrição por cena.

4. **Legendagem com VLM.** Por cena, chame o Gemini 2.5 Pro (ou Qwen3-VL-Max) com o keyframe e um template curto de legenda. Produza legenda + embedding de frame.

5. **Índice multivetorial.** Coleção Qdrant com três vetores nomeados. Payload: `{video_id, scene_id, start_ms, end_ms, keyframe_url}`.

6. **Consulta.** A pergunta em linguagem natural dispara três consultas densas; combine com reciprocal rank fusion; top-k=5 cenas.

7. **Temporal grounding.** Rode um adaptador estilo TimeLens na melhor cena para refinar a janela (início, fim) dentro da cena.

8. **Síntese com VLM.** Chame o Gemini 2.5 Pro com a consulta + os 3 melhores clipes de cena (como imagens ou clipes curtos) + transcrições. Exija citações `(video_id, start_ms, end_ms)`.

9. **Avaliação.** Rode ActivityNet-QA e NeXT-GQA. Construa um conjunto customizado de 100 consultas. Reporte acurácia geral + detalhamento por classe (contagem, ação, descritiva).

## Use na prática

```
$ video-qa ask --url=https://youtube.com/watch?v=X "how many cars pass the intersection in the first minute?"
[scene]    23 scenes detected
[asr]      transcript complete, 4m12s
[index]    69 vectors written (23 scenes x 3)
[query]    top scene: scene 3 [01:32-01:54], confidence 0.84
[ground]   refined window: [00:12-00:58]
[synth]    gemini 2.5 pro, 1.4s
answer:    5 cars pass the intersection between 00:12 and 00:58.
citations: [scene 3: 00:12-00:58]
          [frame preview at 00:14, 00:27, 00:44, 00:51, 00:57]
```

## Entregue

`outputs/skill-video-qa.md` é o entregável. Dada uma URL do YouTube ou um vídeo enviado, o pipeline indexa as cenas e responde perguntas com citações com timestamps.

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | IoU de temporal grounding | Interseção sobre união em conjunto de grounding separado |
| 20 | Acurácia de QA | NeXT-GQA e as 100 consultas customizadas |
| 20 | Vazão de ingestão | Horas de vídeo por dólar gasto |
| 20 | UI e UX de citações | Links de timestamp, faixa de miniaturas, salto para o frame |
| 15 | Taxa de alucinação | Acurácia em contagem e em tipo ação, separadamente |
| **100** | | |

## Exercícios

1. Troque o Gemini 2.5 Pro pelo Qwen3-VL-Max no passe de legendagem. Reporte a variação de qualidade das legendas em uma amostra de 50 cenas avaliada por humanos.

2. Reduza o embedding de frame por cena a um único vetor agregado em vez de multivetor. Meça a regressão na recuperação.

3. Construa um modo "contagem estrita": o sintetizador extrai cada instância contada com um timestamp e o usuário clica para verificar. Meça se a verificação pelo usuário reduz a alucinação.

4. Faça benchmark do custo de ingestão: horas de vídeo por dólar com três escolhas de VLM. Escolha o ponto ideal.

5. Adicione transcrição com diarização de falantes: rode a diarização do pyannote no áudio e gere embeddings de transcrições por falante. Demonstre consultas do tipo "o que a Alice disse sobre X?".

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Segmentação de cenas | "Detecção de planos" | Cortar o vídeo em cenas nas fronteiras de planos |
| Índice multivetorial | "Legenda + frame + transcrição" | Coleção Qdrant com vetores nomeados por representação |
| Temporal grounding | "Quando exatamente aconteceu" | Refinar a janela (início, fim) da resposta a uma consulta |
| Embedding de frame | "Representação visual" | Embedding vetorial de um keyframe; usado para similaridade visual entre cenas |
| Fusão RRF | "Reciprocal rank fusion" | Estratégia de combinação de várias listas ranqueadas; um truque clássico de recuperação híbrida |
| Alucinação de contagem | "Contagem errada" | Modo de falha conhecido dos VLMs em perguntas "quantos X" |
| ActivityNet-QA | "Benchmark de video-QA" | Benchmark de acurácia de QA em vídeos longos |

## Leitura complementar

- [AI2 Molmo 2](https://allenai.org/blog/molmo2) — checkpoints abertos de VLM
- [TimeLens (CVPR 2026)](https://github.com/TencentARC/TimeLens) — temporal grounding em escala
- [Gemini Video long-context](https://deepmind.google/technologies/gemini) — a referência hospedada
- [VideoDB](https://videodb.io) — referência de API CRUD-para-vídeo
- [Twelve Labs Marengo + Pegasus](https://www.twelvelabs.io) — referência comercial
- [TransNetV2](https://github.com/soCzech/TransNetV2) — modelo de segmentação de cenas
- [PySceneDetect](https://github.com/Breakthrough/PySceneDetect) — alternativa open source clássica
- [ActivityNet-QA](https://arxiv.org/abs/1906.02467) — benchmark de avaliação de referência
