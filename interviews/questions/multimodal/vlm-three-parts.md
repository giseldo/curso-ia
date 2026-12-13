---
id: vlm-three-parts
title: As três partes de um modelo visão-linguagem
card: multimodal
kind: concept
level: 1
roles: [applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, ml-breadth]
tags: [vlm, projector, vision-encoder, alignment]
minutes: 8
lessons: [phases/04-computer-vision/25-vision-language-models, phases/19-capstone-projects/60-projection-layer-modality-align, phases/12-multimodal-ai/05-llava-visual-instruction-tuning]
manuals: []
practice: []
cheatsheet: [vlm-architectures, vlm-from-scratch]
related: [multimodal/train-only-the-projector, multimodal/image-tokens-per-image]
updated: 2026-11-03
---

Desenhe a arquitetura padrão de um modelo visão-linguagem que responde perguntas sobre uma imagem. Nomeie suas três partes, diga com o que cada uma contribui e diga qual parte você esperaria treinar quando uma equipe faz fine-tuning em alguns milhares de imagens rotuladas.

## Short answer

Um codificador de visão, um projetor e um modelo de linguagem. O codificador, um vision transformer pré-treinado, transforma a imagem em tokens de patch. O projetor, um pequeno MLP de duas a quatro camadas ou uma ponte baseada em queries, mapeia esses tokens para o espaço de embeddings do modelo de linguagem, onde substituem um token placeholder no prompt. O decodificador lê tokens de imagem e tokens de texto como uma única sequência e escreve a resposta; na maioria dos fine-tunings o codificador e o LLM ficam congelados ou recebem adaptadores, e o projetor é onde o treino acontece.

## Full answer

### As três partes

1. Codificador de visão. Um vision transformer pré-treinado, treinado de forma contrastiva ou autossupervisionada, produz um token por patch. Com entrada de 336 pixels e patch de 14 pixels, o modelo de referência obtém 576 tokens de largura 1024.
2. Projetor. Um MLP de duas camadas com GELU entre as camadas, da largura do codificador para a largura do modelo de linguagem, 1024 para 4096 para 4096 no modelo de referência. A cabeça didática do capstone, 768 para 1024 para 512, tem cerca de 1.3M parâmetros.
3. Modelo de linguagem. Um modelo apenas decodificador que recebe os tokens de imagem projetados no lugar de um placeholder de imagem e os tokens de texto depois deles, e então gera texto.

### Como as peças se encontram

O prompt contém um token placeholder de imagem. Antes da passada forward, os embeddings nessas posições são sobrescritos pelos tokens de visão projetados, e o lote recebe padding para que toda amostra tenha a mesma contagem. O modelo de linguagem enxerga uma única sequência; nada mais nele muda.

### Quem treina

- Estágio um, alinhamento: congele o codificador e o modelo de linguagem, e treine o projetor em pares de imagem e legenda com a loss de modelagem de linguagem na legenda. A versão do capstone usa uma loss de alinhamento por cosseno entre um vetor de imagem em pooling e um vetor de legenda, e essa loss cai de cerca de 1.07 para cerca de 0.80 em 200 passos com apenas o projetor se movendo.
- Estágio dois, ajuste de instruções: descongele o modelo de linguagem, frequentemente por adaptadores, mantenha o projetor treinável e treine em triplas de imagem, pergunta e resposta.
- Pré-treino em grande escala em dados intercalados de imagem e texto fica entre os dois nas receitas de fronteira e está fora do alcance de uma equipe pequena.

### Por que o projetor basta

O codificador já representa a imagem, e o modelo de linguagem já raciocina em palavras. O trabalho do projetor é expressar um no vocabulário do outro, o que uma pequena dobra do espaço consegue fazer. O codificador do capstone tem 86M parâmetros e seu projetor cerca de 1.3M; treinar apenas o projetor significa algumas centenas de passos em uma GPU.

## Follow-ups

- **Level 1:** Por que o projetor precisa de duas camadas e não de uma? Expected: uma camada linear apenas rotaciona e escala; a não linearidade entre duas camadas permite que o mapa dobre, o que basta para alinhar features contrastivas de visão aos embeddings de um modelo de linguagem.
- **Level 2:** O que o LLM recebe no lugar onde a imagem estava? Expected: uma sequência de embeddings, um por token de patch projetado, no lugar do placeholder; o modelo os trata como tokens sem tratamento especial.
- **Level 2:** O que uma ponte com um conjunto fixo de queries aprendidas muda? Expected: ela comprime os tokens de patch para uma contagem fixa, o que economiza contexto ao custo de um gargalo; o MLP mantém todo patch.
- **Level 3:** Qual parte define o teto na qualidade de raciocínio? Expected: o modelo de linguagem; o codificador só consegue alimentá-lo, então um modelo de linguagem maior eleva mais os benchmarks do que uma ponte mais esperta.

## Wrong answers

- "O modelo de linguagem olha para os pixels por atenção cruzada na imagem." Nesse padrão a imagem entra como tokens na sequência de entrada; pontes de atenção cruzada são outra família.
- "Faça fine-tuning do codificador de visão primeiro; ele é a parte que enxerga." O codificador é pré-treinado e congelado no estágio um; o projetor é onde vai o orçamento de treino de uma equipe pequena.
- "O projetor precisa ser uma rede grande para carregar a imagem." Ele é um MLP de duas camadas muito menor que o codificador no capstone, e treina em minutos.

## Taught in

A [lição de modelos visão-linguagem](../../../phases/04-computer-vision/25-vision-language-models/) apresenta o padrão e seus três estágios de treino, o [capstone de projeção](../../../phases/19-capstone-projects/60-projection-layer-modality-align/) treina apenas a ponte, e a [lição de LLaVA](../../../phases/12-multimodal-ai/05-llava-visual-instruction-tuning/) traz a receita de referência.
