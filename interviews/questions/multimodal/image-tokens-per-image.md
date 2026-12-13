---
id: image-tokens-per-image
title: Quanto de contexto uma imagem consome
card: multimodal
kind: estimate
level: 1
roles: [applied-ai-engineer, inference-engineer, forward-deployed-ai-engineer]
rounds: [screen, system-design]
tags: [visual-tokens, context-budget, anyres, q-former]
minutes: 8
lessons: [phases/12-multimodal-ai/05-llava-visual-instruction-tuning, phases/12-multimodal-ai/03-blip2-qformer-bridge, phases/12-multimodal-ai/07-open-weight-vlm-recipes]
manuals: []
practice: []
cheatsheet: [vlm-architectures, vlm-model-families]
related: [multimodal/vlm-three-parts]
updated: 2026-11-03
---

Um gerente de produto pergunta quanto da janela de contexto uma imagem usa em um modelo no estilo LLaVA com um codificador de 336 pixels. Dê o número, diga de onde ele vem e explique como ele muda com recorte em grade de alta resolução ou com um conector de queries aprendidas.

## Short answer

Uma imagem custa 576 tokens: o codificador divide a imagem de 336 pixels em patches de 14 pixels, uma grade de 24 por 24, e o projetor repassa todos os tokens de patch. Em um contexto de 2048 tokens isso deixa 1472 tokens para texto; em 32k ou 128k é uma fração pequena. O recorte em grade multiplica isso: uma grade 2 por 2 de recortes de 336 pixels mais uma miniatura global gera cerca de 2880 tokens por imagem, e uma grade 1 por 3 mais a miniatura gera menos, porque tem um recorte a menos. Uma ponte baseada em queries comprime qualquer imagem para 32 tokens fixos, e um resampler para 64.

## Full answer

### De onde vem a contagem

```text
336 / 14 = 24 patches por lado
24 x 24 = 576 tokens de patch
cada token: largura 1024 do codificador, largura 4096 após o projetor
```

O codificador anterior de 224 pixels gerava 256 tokens. A mudança para 336 pixels elevou a contagem para 576, e as sequências de treino permaneceram em 2048 tokens.

### O que custa no contexto

| Contexto | Uma imagem |
|---|---|
| 2048 | 576 tokens, sobrando 1472 para texto |
| 32k | uma parcela pequena |
| 128k | erro de arredondamento |

### Recorte em grade para alta resolução

Documentos e gráficos precisam de mais pixels. O esquema de recorte em grade divide a imagem em uma grade 2 por 2 ou 1 por 3 de recortes de 336 pixels, adiciona uma visão global de baixa resolução e concatena os tokens de cada recorte: cerca de 2880 tokens visuais por imagem para a grade 2 por 2, e menos para a grade 1 por 3, que tem um recorte a menos. As notas de leitura e gráficos saltaram com isso.

### As pontes de compressão

Uma ponte baseada em queries usa um conjunto fixo de 32 vetores de query aprendidos que fazem atenção cruzada com os tokens de patch, então qualquer imagem vira 32 tokens. Um resampler com 64 latentes faz o mesmo em 64. O preço é um gargalo: o modelo de linguagem nunca enxerga os patches brutos.

### De quantos tokens você precisa

As ablações na lição de receitas colocam o ponto ideal para a maioria das tarefas entre 576 e 1024 tokens visuais por imagem, 64 como pouco demais para ler texto, e 2048 ou mais como úteis apenas para documentos e gráficos. A contagem de tokens explica mais da variância nas pontuações de benchmarks do que a arquitetura do conector.

## Follow-ups

- **Level 1:** Por que uma resolução de entrada maior aumenta a contagem de tokens? Expected: o tamanho do patch é fixo, então mais pixels por lado significam mais patches por lado, e a contagem cresce com o quadrado do lado.
- **Level 2:** Quais tarefas justificam o custo do recorte em grade? Expected: texto em imagens, gráficos e documentos; perguntas gerais sobre cenas ganham pouco com isso.
- **Level 2:** Quando a ponte de 32 tokens vence? Expected: quando o orçamento de tokens aperta, como em vídeo longo ou muitas imagens por prompt; para uma imagem em um contexto longo a compressão traz pouco ganho.
- **Level 3:** Como dimensionar o orçamento para vídeo? Expected: tokens por quadro vezes quadros, então uma ponte de compressão ou amostragem pesada de quadros é a única forma de caber minutos de vídeo; conte os tokens antes de escolher a ponte.

## Wrong answers

- "Uma imagem custa um token, o placeholder." O placeholder é substituído por um embedding por token de patch antes da passada forward; a grade do codificador define a contagem.
- "Resolução maior é gratuita porque o codificador é fixo." Mais patches significam mais tokens visuais na sequência do modelo de linguagem, e a computação do modelo de linguagem cresce junto com eles.
- "O conector decide a qualidade, então escolha a ponte primeiro." Em uma contagem fixa de tokens o conector quase não faz diferença; a contagem de tokens e o codificador importam mais.

## Taught in

A [lição de LLaVA](../../../phases/12-multimodal-ai/05-llava-visual-instruction-tuning/) conta os tokens por imagem e por imagem em grade, a [lição de BLIP-2](../../../phases/12-multimodal-ai/03-blip2-qformer-bridge/) explica a ponte de contagem fixa, e a [lição de receitas](../../../phases/12-multimodal-ai/07-open-weight-vlm-recipes/) traz as ablações de orçamento de tokens.
