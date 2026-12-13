---
id: train-only-the-projector
title: Por que o primeiro estágio de VLM treina só a ponte
card: multimodal
kind: concept
level: 1
roles: [applied-ai-engineer]
rounds: [screen, ml-depth]
tags: [projector, frozen-backbone, alignment, vlm]
minutes: 8
lessons: [phases/19-capstone-projects/60-projection-layer-modality-align, phases/12-multimodal-ai/05-llava-visual-instruction-tuning, phases/12-multimodal-ai/03-blip2-qformer-bridge]
manuals: []
practice: []
cheatsheet: [vlm-from-scratch, vlm-architectures]
related: [multimodal/vlm-three-parts]
updated: 2026-11-03
---

No primeiro estágio de treino da maioria dos modelos visão-linguagem abertos, tanto o codificador de visão quanto o decodificador ficam congelados, e apenas o pequeno projetor aprende. Um engenheiro júnior pergunta por que alguém treinaria a menor parte primeiro em vez das partes que importam. Responda a ele.

## Short answer

As duas partes grandes já funcionam: o codificador representa imagens e o modelo de linguagem escreve texto. O que falta é uma tradução entre seus dois espaços vetoriais, e essa tradução é pequena. Treinar apenas a ponte custa algumas centenas de passos em uma GPU, não pode danificar nenhuma das partes pré-treinadas e entrega ao modelo de linguagem entradas que ele consegue ler antes que alguém o descongele. Descongelar o modelo de linguagem vem no segundo estágio, depois que a ponte produz tokens que parecem linguagem.

## Full answer

### O que é o projetor

Um MLP de duas camadas: linear, GELU, linear. A cabeça do capstone mapeia 768 para 1024 para 512 e tem cerca de 1.3M parâmetros ao lado de um codificador de 86M. A cabeça da receita aberta de referência mapeia 1024 para 4096 para 4096, cerca de 22M parâmetros ao lado de um codificador de 303M e um modelo de linguagem de 7B.

### Por que manter as partes grandes congeladas é o ponto central

- Estabilidade. Gradientes de alguns milhares de pares ruidosos sobrescreveriam features que o codificador aprendeu em centenas de milhões de imagens.
- Custo. O estágio de alinhamento da receita de referência treina em 558k pares de legendas em poucas horas com lote de 128. A versão do capstone leva sua loss de cerca de 1.07 para cerca de 0.80 em 200 passos.
- Sinal limpo. Com ambas as partes grandes fixas, a loss se move apenas pela ponte, então você consegue ler se os dois espaços se alinham.
- Trocabilidade. Troque o modelo de linguagem e retreine a ponte; o codificador permanece.

### Qual é a loss

A receita de referência usa a loss de modelagem de linguagem na legenda, condicionada aos tokens de imagem projetados. O capstone usa uma loss de alinhamento por cosseno por par, um menos o cosseno entre um vetor de imagem em pooling e um embedding médio da legenda, para que a dinâmica permaneça visível; uma versão contrastiva em lote é a lição seguinte.

### O que vem depois

O estágio dois descongela o modelo de linguagem, totalmente ou por adaptadores, mantém a ponte treinável e treina em dados de instrução. Uma ponte que nunca foi alinhada antes entrega ruído ao modelo de linguagem no início desse estágio.

### O outro tipo de ponte

Uma ponte baseada em queries com um conjunto fixo de vetores aprendidos comprime a imagem para uma contagem fixa de tokens. Ela é maior, 188M parâmetros no original, e ainda treina com os backbones congelados; o princípio é o mesmo.

## Follow-ups

- **Level 1:** O que significa um parâmetro congelado em código? Expected: `requires_grad=False`, então o otimizador nunca o vê, e nenhuma memória vai para seu gradiente ou estado do otimizador.
- **Level 2:** Por que fazer pooling dos tokens de imagem antes da loss de cosseno no capstone? Expected: o lado da legenda é um vetor, então o lado da imagem também precisa de um vetor; o primeiro token ou a média sobre todos os tokens são as escolhas habituais.
- **Level 2:** Uma única camada linear seria ainda menor. Por que duas? Expected: um mapa linear único consegue rotacionar e reescalar, mas não consegue dobrar; a GELU entre duas camadas dá a dobra não linear que alinha features contrastivas de visão a embeddings de linguagem.
- **Level 3:** O que quebra se você pular a etapa inicial de alinhamento e começar com ajuste de instruções com tudo descongelado? Expected: o modelo de linguagem recebe entradas desalinhadas, e seus gradientes em um conjunto pequeno danificam sua capacidade textual; os dois estágios existem para dar a ele entradas legíveis primeiro.

## Wrong answers

- "Treine o codificador; ele é a parte que enxerga." Ele já enxerga, e um dataset pequeno não consegue ensinar mais do que ele perde ao sobrescrever features; a parte que falta é a tradução.
- "O projetor é pequeno demais para carregar uma imagem." Ele não carrega a imagem; ele mapeia tokens que já codificam a imagem para o espaço que o modelo de linguagem lê.
- "Congelar é só um truque de memória." Memória é um ganho; os ganhos maiores são estabilidade, sinal de treino limpo e a capacidade de trocar o modelo de linguagem.

## Taught in

O [capstone de projeção](../../../phases/19-capstone-projects/60-projection-layer-modality-align/) treina apenas a ponte com loss de cosseno, a [lição de LLaVA](../../../phases/12-multimodal-ai/05-llava-visual-instruction-tuning/) traz a receita em dois estágios e suas contagens de parâmetros, e a [lição de BLIP-2](../../../phases/12-multimodal-ai/03-blip2-qformer-bridge/) explica a economia do backbone congelado.
