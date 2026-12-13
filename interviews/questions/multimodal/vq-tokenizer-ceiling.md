---
id: vq-tokenizer-ceiling
title: Por que o tokenizador limita a imagem gerada
card: multimodal
kind: concept
level: 3
roles: [applied-ai-engineer]
rounds: [ml-depth]
tags: [vq-vae, tokenizer-ceiling, transfusion, image-generation]
minutes: 12
lessons: [phases/12-multimodal-ai/11-chameleon-early-fusion-tokens, phases/12-multimodal-ai/12-emu3-next-token-for-generation, phases/12-multimodal-ai/13-transfusion-autoregressive-diffusion, phases/12-multimodal-ai/14-show-o-discrete-diffusion-unified]
manuals: []
practice: []
cheatsheet: [unified-multimodal, image-generation-compared]
related: [multimodal/emu3-generation-cost, multimodal/early-or-late-fusion]
updated: 2026-11-03
---

Na família de geração unificada, diz-se que a qualidade de uma imagem gerada é limitada pelo tokenizador, não pelo transformer. Explique por quê, mostre o que elevou o teto entre duas gerações de modelos e diga qual design evita o teto por completo e a que custo.

## Short answer

Um tokenizador discreto de imagem tem perdas: o decodificador só consegue renderizar o que os códigos carregam, então a melhor imagem que o modelo pode produzir é a própria reconstrução do tokenizador sobre uma imagem real. O primeiro modelo de vocabulário compartilhado usava 1024 códigos por imagem 512 por 512 de um codebook de 8192 e reconstruía em cerca de 26 a 28 dB; a geração seguinte usou quatro vezes mais códigos, 4096, e um codebook quatro vezes maior, 32768, e alcançou 30.5 dB, perto dos 32 dB da difusão latente contínua. O design que evita o teto mantém os patches de imagem contínuos e treina uma loss de difusão neles ao lado da loss de texto em um único transformer; ele dispensa o quantizador e ganha fidelidade, e paga com duas losses em escalas diferentes para equilibrar e um loop de amostragem na geração.

## Full answer

### Por que o teto existe

O transformer prevê códigos. O decodificador transforma códigos em pixels sem nenhuma outra entrada. Qualquer detalhe que o quantizador descartou na codificação não pode voltar: um transformer perfeito que preveja os códigos exatos de uma imagem real renderiza a reconstrução do tokenizador daquela imagem, nada melhor. A qualidade de reconstrução é, portanto, um limite superior de fidelidade a uma imagem real, que é o que os números em dB abaixo medem. Métricas de distribuição medem outra propriedade e não compartilham esse limite.

### O que moveu o teto

| Geração do modelo | Códigos por imagem 512 por 512 | Codebook | Reconstrução |
|---|---|---|---|
| primeiro modelo de vocabulário compartilhado | 1024 | 8192 | cerca de 26 a 28 dB |
| modelo de geração de próximo token | 4096 | 32768 | 30.5 dB |
| difusão latente contínua, para referência | contínuo | nenhum | cerca de 32 dB |

Quatro vezes mais códigos carregam quatro vezes mais detalhe espacial, e um codebook quatro vezes maior carrega valores mais finos por código. A principal contribuição do modelo mais novo é um tokenizador melhor, e com ele a predição de próximo token igualou um modelo de difusão em um benchmark de geração de imagens.

### O custo de mais códigos

Cada código é uma passada de decodificação na geração simples de próximo token, então quatro vezes mais códigos significa quatro vezes o tempo de geração. A decodificação paralela mascarada mantém códigos discretos e prevê todas as posições mascaradas de uma vez em cerca de 16 passadas, o que paga de volta o custo da grade maior.

### O design sem teto

Mantenha a imagem contínua. Projete patches com uma camada linear, como um vision transformer faz na entrada, e treine um único transformer com duas losses: entropia cruzada em tokens de texto e uma loss de flow-matching em patches de imagem ruidosos. Não há quantizador para limitar o detalhe. O artigo relata uma pontuação de imagem melhor que a de um modelo discreto do mesmo tamanho em 3 a 5 pontos. O preço: duas losses de magnitudes diferentes cujos pesos precisam de ajuste, uma máscara de atenção triangular em blocos e um loop de denoising de algumas dezenas de passos por imagem na geração.

### Qual escolher

Códigos discretos quando uma única pilha de próximo token precisar lidar com compreensão e geração de imagens e vídeo com uma loss, e você aceitar o teto do tokenizador. Patches contínuos quando fidelidade de imagem for a prioridade e o encanamento de duas losses for aceitável.

## Follow-ups

- **Level 3:** Por que a nota de reconstrução do quantizador é a métrica certa para ler antes de treinar o transformer? Expected: ela é o teto; nenhuma escala de transformer eleva uma imagem gerada acima do que o decodificador consegue renderizar a partir dos códigos.
- **Level 3:** O que mais além do codebook e da contagem de códigos eleva um tokenizador? Expected: o design do quantizador; os modelos mais novos usam uma família de quantizador de gargalo inverso que aproveita bem o codebook maior, onde um codebook maior ingênuo deixa códigos sem uso.
- **Level 4:** Como a máscara de atenção difere no design contínuo? Expected: causal sobre tokens de texto, bidirecional entre os patches de uma imagem, texto atende a imagens que fecharam antes dele e patches de imagem atendem ao texto anterior; uma máscara triangular em blocos.
- **Level 4:** Em qual lado dessa troca fica o design discreto mascarado? Expected: discreto, com o teto do tokenizador, mas com decodificação paralela em poucas passadas; ele troca a fidelidade da difusão contínua por treino mais simples e amostragem rápida.

## Wrong answers

- "Escale o transformer e as imagens ficam mais nítidas." O transformer prevê códigos; nitidez além da reconstrução do tokenizador não existe nos códigos para ser prevista.
- "Um codebook maior já basta." A contagem de códigos define o detalhe espacial e o codebook define o detalhe de valor; o tokenizador mais novo elevou ambos, e o design do quantizador decide se um codebook grande é usado.
- "Patches contínuos são estritamente melhores, então códigos discretos são obsoletos." Patches contínuos custam duas losses para equilibrar e um loop de denoising por imagem; a família discreta mantém uma loss e um decodificador para toda modalidade, e é por isso que ambas sobrevivem.

## Taught in

A [lição de Chameleon](../../../phases/12-multimodal-ai/11-chameleon-early-fusion-tokens/) aponta o tokenizador como o teto de reconstrução, a [lição de Emu3](../../../phases/12-multimodal-ai/12-emu3-next-token-for-generation/) mostra como um tokenizador melhor o elevou, e a [lição de Transfusion](../../../phases/12-multimodal-ai/13-transfusion-autoregressive-diffusion/) apresenta o design contínuo e seus custos.
