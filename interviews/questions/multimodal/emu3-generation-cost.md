---
id: emu3-generation-cost
title: Quanto custa gerar uma imagem em códigos e segundos
card: multimodal
kind: estimate
level: 2
roles: [applied-ai-engineer, inference-engineer]
rounds: [screen, system-design]
tags: [emu3, tokens, latency, image-generation, video]
minutes: 10
lessons: [phases/12-multimodal-ai/12-emu3-next-token-for-generation, phases/12-multimodal-ai/14-show-o-discrete-diffusion-unified, phases/12-multimodal-ai/11-chameleon-early-fusion-tokens]
manuals: []
practice: []
cheatsheet: [unified-multimodal, image-generation-compared]
related: [multimodal/early-or-late-fusion]
updated: 2026-11-03
---

Um modelo unificado de próximo token gera uma imagem 512 por 512 como uma sequência de códigos discretos. Estime quanto tempo uma imagem leva em uma velocidade típica de decodificação, compare com um modelo de difusão e diga quanto custa em códigos um clipe de vídeo de quatro segundos em baixa resolução. Em seguida, cite as alavancas que mudam essa resposta.

## Short answer

O tokenizador do modelo de referência reduz 8 por 8 pixels para um código, então uma imagem 512 por 512 tem 4096 códigos; a cerca de 30 códigos por segundo isso dá cerca de 2 minutos por imagem, contra 2 a 5 segundos para um modelo de difusão da mesma faixa de qualidade. Um clipe de 4 segundos a 8 quadros por segundo tem 32 quadros; com a mesma redução espacial de 8 vezes e redução temporal de 4 quadros, um clipe 256 por 256 tem 32 vezes 32 vezes 8, ou seja, 8,192 códigos. As alavancas são a quantidade de códigos por imagem, a velocidade de decodificação via amostragem especulativa ou KV cache, e um esquema diferente de decodificação como decodificação paralela mascarada, que precisa de cerca de 16 passadas em vez de uma passada por código.

## Full answer

### A imagem

```text
512 / 8 = 64 códigos por lado
64 x 64 = 4096 códigos por imagem
4096 códigos a cerca de 30 por segundo = cerca de 2 minutos
```

Um modelo de difusão amostra um latente contínuo em algumas dezenas de passos e termina em 2 a 5 segundos. A geração autorregressiva de imagens é pesada em computação por construção: uma passada por código.

### O vídeo

O tokenizador de vídeo é tridimensional: um código cobre 4 quadros por 8 por 8 pixels.

```text
quadros: 4 s x 8 por segundo = 32
códigos: (256 / 8) x (256 / 8) x (32 / 4) = 32 x 32 x 8 = 8,192
```

### Por que o modelo paga esse preço

Os mesmos pesos fazem geração de imagem, compreensão de imagem e vídeo com uma única loss de próximo token, sem agendamento de difusão e sem codificador de texto separado. A qualidade do tokenizador é o teto: a referência relata uma reconstrução de 30.5 dB contra cerca de 32 de um espaço latente contínuo, com quatro vezes mais códigos e quatro vezes o codebook do modelo early-fusion anterior.

### Os botões de inferência

- Classifier-free guidance: gerar com e sem a legenda e misturar os logits com um peso, tipicamente de 3.0 a 7.0; isso dobra as passadas forward por código.
- Temperatura: 0.8 para geração de imagem e 1.0 para compreensão na receita de referência.
- Amostragem especulativa reduz a distância até a difusão, assim como o KV cache, mas nenhum dos dois a elimina.

### Um esquema diferente de decodificação

A decodificação paralela mascarada mantém códigos discretos, mas prevê todas as posições mascaradas de uma vez e confirma as mais confiantes, em cerca de 16 passadas para uma imagem, contra cerca de 20 para difusão contínua e uma passada por código para geração simples de próximo token.

## Follow-ups

- **Level 2:** Por que o guidance dobra o custo? Expected: cada passo precisa de uma passada condicional e uma incondicional para misturar.
- **Level 2:** O que acontece com o tempo por imagem em 1024 por 1024? Expected: quatro vezes mais códigos na mesma redução, logo cerca de quatro vezes o tempo de decodificação; o exercício da lição pede essa conta.
- **Level 3:** Onde fica o teto de qualidade desse modelo e o que o elevou em relação ao primeiro modelo de vocabulário compartilhado? Expected: na reconstrução do tokenizador; quatro vezes mais códigos por imagem e um codebook quatro vezes maior elevaram para 30.5 dB.
- **Level 3:** Quando você ainda escolhe isso em vez de um modelo de difusão? Expected: quando um único modelo precisa compreender e gerar entre imagem, vídeo e texto com uma única loss, e o orçamento de latência comporta minutos por imagem ou um pipeline em lote.

## Wrong answers

- "Uma imagem tem algumas centenas de tokens, como uma entrada de VLM." Esses são tokens projetados de codificador para compreensão; geração precisa de códigos discretos na densidade do tokenizador, 4096 para esse tamanho de imagem.
- "Difusão é mais lenta porque itera." Difusão faz algumas dezenas de passadas sobre todos os pixels de uma vez; geração de próximo token faz uma passada por código, milhares por imagem.
- "Um codebook maior acelera a geração." Ele eleva a qualidade da reconstrução; a contagem de passadas é definida pelo número de códigos, não pelo tamanho do codebook.

## Taught in

A [lição de Emu3](../../../phases/12-multimodal-ai/12-emu3-next-token-for-generation/) conta os códigos de imagem e vídeo e dá o custo de decodificação, e a [lição de Show-o](../../../phases/12-multimodal-ai/14-show-o-discrete-diffusion-unified/) compara as contagens de passadas dos três esquemas de decodificação.
