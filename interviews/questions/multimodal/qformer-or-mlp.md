---
id: qformer-or-mlp
title: Ponte de queries ou MLP para o conector
card: multimodal
kind: tradeoff
level: 2
roles: [applied-ai-engineer, inference-engineer]
rounds: [system-design, ml-depth]
tags: [q-former, mlp-projector, token-budget, connector]
minutes: 12
lessons: [phases/12-multimodal-ai/03-blip2-qformer-bridge, phases/12-multimodal-ai/05-llava-visual-instruction-tuning, phases/12-multimodal-ai/07-open-weight-vlm-recipes]
manuals: []
practice: []
cheatsheet: [vlm-architectures, vlm-model-families]
related: [multimodal/image-tokens-per-image]
updated: 2026-11-03
---

Você está escolhendo a ponte entre um codificador de visão congelado e um modelo de linguagem que permanece congelado, para um novo produto. Um arquiteto quer um transformer baseado em queries que comprime cada imagem para um conjunto fixo de tokens. Outro quer um MLP simples que repassa todos os patches. Como você decide?

## Short answer

Decida pelo orçamento de tokens, não pela qualidade em abstrato. Em um número fixo de tokens visuais, os estudos de ablação mostram que a arquitetura do conector empata, dentro de cerca de um ponto entre um MLP sobre patches com pooling médio, uma ponte de queries e um resampler; um MLP de todos os patches gasta mais tokens, então fica em outro orçamento. A ponte de queries limita uma imagem a 32 tokens qualquer que seja a resolução e custa 188M parâmetros mais um pré-treino próprio em duas etapas; o MLP emite cada patch, 576 para uma imagem de 336 pixels, com cerca de 22M parâmetros e uma única loss de modelagem de linguagem. Escolha a ponte de compressão quando o contexto apertar, como em vídeo longo ou muitas imagens; escolha o MLP quando qualidade por token e simplicidade importarem e o contexto for longo o suficiente.

## Full answer

### As duas pontes

| | Ponte de queries | MLP |
|---|---|---|
| Tokens visuais por imagem | 32, fixo | 576 em 336 pixels, cerca de 2880 com recorte em grade |
| Parâmetros treináveis, modelo de linguagem congelado | 188M | cerca de 22M |
| Pré-treino | estágio de representação com losses contrastiva, de correspondência e de geração, depois estágio generativo | loss de modelagem de linguagem do início ao fim |
| Trocar o modelo de linguagem | retreinar a ponte | retreinar uma cabeça pequena |
| Muitas imagens e vídeo | trabalhoso, mas barato em tokens | concatenação natural, caro em tokens |

### O que as ablações dizem

Vários estudos controlados chegaram a um mesmo resultado. Para um número fixo de tokens visuais, o conector explica cerca de 5 por cento da variância nas pontuações de benchmark, a contagem de tokens por imagem cerca de 60 por cento, e o codificador cerca de 20. Um MLP sobre patches com pooling fica a menos de 1 ponto de uma ponte de 32 queries no mesmo orçamento. Logo, a questão é quantos tokens você consegue pagar e qual codificador usa.

### Por que a área se dividiu

A ponte de compressão vence onde o orçamento de tokens aperta: vídeo longo, muitas imagens em um prompt, contextos pequenos. O MLP venceu o caso de imagem única assim que os contextos cresceram para 32k e além, porque cada patch permanece visível ao modelo de linguagem e a receita não tem losses de primeiro estágio para ajustar. Orçamentos de tokens das ablações: 64 por imagem é pouco demais para ler texto, 576 a 1024 é o ponto ideal para a maioria das tarefas, e 2048 ou mais só compensa para documentos e gráficos.

### Custos ocultos da ponte de queries

Suas queries aprendem uma representação intermediária que o modelo de linguagem precisa então decodificar, então informação se perde no gargalo. Troque o modelo de linguagem ou o codificador, e você a retreina. Uma variante ciente da instrução alimenta a instrução nas queries para que se especializem por pergunta, o que recupera parte da perda.

### Uma regra de decisão

1. Conte os tokens por imagem na sua resolução e multiplique pelas imagens por prompt.
2. Se couber no contexto com folga para texto, use o MLP e gaste esforço no codificador e nos dados.
3. Se não couber, use uma ponte de compressão e aceite o custo de retreino quando as peças mudarem.

## Follow-ups

- **Level 2:** Por que a ponte de queries precisa de um estágio próprio de pré-treino? Expected: suas queries começam aleatórias e precisam aprender a puxar conteúdo relevante para texto dos patches antes que o modelo de linguagem consiga usá-las; o MLP parte de patches que já carregam a imagem.
- **Level 2:** O que fazem as três losses do primeiro estágio? Expected: alinhamento contrastivo das queries em pooling com texto, um classificador de correspondência com negativos difíceis e geração de texto ancorada na imagem que força as queries a codificar o que o texto precisa.
- **Level 3:** Uma equipe escolheu o MLP e agora serve vídeos de dez minutos. O que ela atinge primeiro? Expected: o contexto; tokens por quadro vezes quadros excede qualquer janela, então ela precisa de amostragem pesada de quadros ou de uma ponte de compressão afinal.
- **Level 3:** Se o conector quase não importa, de onde vem a qualidade? Expected: do codificador, da contagem de tokens, da mistura de dados e do agendamento de resolução; a decomposição da lição de receitas coloca o conector por último.

## Wrong answers

- "A ponte de queries é mais avançada, então dá respostas melhores." Na mesma contagem de tokens os dois ficam a cerca de um ponto; a vantagem dela é compressão, não qualidade.
- "O MLP é sempre melhor porque mantém todos os patches." Manter todos os patches custa tokens; com muitas imagens ou vídeo o contexto acaba antes da qualidade importar.
- "Escolha a ponte primeiro e o codificador depois." O codificador e a contagem de tokens explicam a maior parte da variância; a ponte é o último botão a girar.

## Taught in

A [lição de BLIP-2](../../../phases/12-multimodal-ai/03-blip2-qformer-bridge/) explica a ponte de queries e seu treino em dois estágios, a [lição de LLaVA](../../../phases/12-multimodal-ai/05-llava-visual-instruction-tuning/) tabela as duas pontes, e a [lição de receitas](../../../phases/12-multimodal-ai/07-open-weight-vlm-recipes/) traz os resultados das ablações.
