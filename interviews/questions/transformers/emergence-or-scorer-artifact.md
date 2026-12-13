---
id: emergence-or-scorer-artifact
title: Um benchmark dá um salto entre dois tamanhos de modelo
card: transformers
kind: concept
level: 4
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, inference-engineer]
rounds: [ml-depth, design-review]
tags: [scaling-laws, emergence, metrics, cross-entropy, evaluation]
minutes: 12
lessons: [phases/07-transformers-deep-dive/13-scaling-laws, phases/07-transformers-deep-dive/07-gpt-causal-language-modeling]
manuals: []
practice: []
cheatsheet: [scaling-laws-pretraining]
related: [transformers/compute-split-params-tokens]
updated: 2026-11-03
---

Entre dois tamanhos de modelo a acurácia em um benchmark vai de quase zero para alta. A equipe chama isso de habilidade emergente e pede um orçamento maior para encontrar o próximo salto. Como você avalia a afirmação antes de aprovar?

## Short answer

Pergunte qual é o avaliador (scorer). Correspondência exata (exact match) e acurácia com limiar são descontínuas: um modelo que acerta a maioria dos dígitos pontua zero até acertar todos, então um ganho suave nas probabilidades subjacentes aparece como um degrau. Reavalie os mesmos checkpoints com uma métrica contínua, como a cross-entropy das respostas alvo; se essa curva for suave, o salto pertence ao avaliador e não ao modelo. Planeje o orçamento em função da curva contínua, que a lei de escala prevê de forma confiável.

## Full answer

### O argumento

A análise de 2023 sobre emergência mostrou que as habilidades geralmente citadas, entre elas aritmética e raciocínio em múltiplos passos, eram medidas com pontuação descontínua. Sob uma métrica contínua, os mesmos modelos melhoram suavemente com a escala. Em 2026 o consenso prático é: previsões a partir da loss contínua são confiáveis, e saltos em benchmarks costumam ser artefatos do avaliador.

### O que fazer com os checkpoints que você já tem

1. Mantenha os prompts e os alvos fixos.
2. Para cada checkpoint, registre a probabilidade por token da resposta correta e a cross-entropy sobre os tokens da resposta.
3. Plote ambos contra a contagem de parâmetros e contra o cômputo de treinamento.
4. Adicione um avaliador de crédito parcial, como a fração de dígitos corretos, para ver onde o degrau desaparece.

Se a curva de probabilidade for suave, o modelo estava chegando mais perto o tempo todo e o benchmark escondeu isso.

### O que isso significa para o orçamento

Ajuste a loss nos checkpoints e leia onde o próximo tamanho cai na curva contínua. Depois calibre o benchmark descontínuo contra essa curva: em qual loss a acurácia cruza o limiar do produto? Amostre mais tamanhos perto desse ponto em vez de apostar em uma surpresa. Um limiar de produto pode ser real para o usuário e ainda assim ser previsível para quem planeja.

### Onde mudanças reais de regime aparecem

O in-context learning, seguir alguns exemplos sem fine-tuning, costuma ser descrito como surgindo na faixa de 6B a 13B. A posição da lição continua sendo medi-lo com uma métrica contínua antes de chamá-lo de descontinuidade, porque o mesmo problema do avaliador se aplica.

## Follow-ups

- **Level 3:** Dê um exemplo de avaliador descontínuo e sua contraparte contínua. Expected: correspondência exata em uma resposta de vários dígitos contra a log-probabilidade ou a acurácia em nível de dígito da mesma resposta.
- **Level 4:** Como isso muda a forma como você planeja um orçamento de treinamento? Expected: preveja a loss pela lei, calibre o benchmark contra a loss e posicione execuções perto do limiar em vez de torcer por um salto.
- **Level 4:** O limiar do produto é realmente binário para o usuário. O argumento do artefato ainda importa? Expected: sim; o limiar é real para o produto, mas sua posição é previsível a partir da curva suave, que é o que você precisa para orçar.
- **Level 4:** O que convenceria você de que um salto não é um artefato do avaliador? Expected: a métrica contínua também mostra uma quebra na mesma escala, replicada entre seeds e ordenações de dados.

## Wrong answers

- "Acurácia é a verdade fundamental e a loss é apenas um proxy." Acurácia com limiar rígido descarta a informação que mostra a tendência; a loss é o que o modelo otimiza e o que a lei prevê.
- "Emergência significa que a lei de escala quebrou." A lei descreve a loss contínua, que mantém seu formato enquanto a pontuação com limiar salta.
- "Treine o modelo maior e veja." Esse é o experimento caro que a análise permite evitar; reavalie o que você já tem primeiro.

## Taught in

A [lição de leis de escala](../../../phases/07-transformers-deep-dive/13-scaling-laws/) cobre emergência contra loss suave, e a [lição de modelagem de linguagem causal](../../../phases/07-transformers-deep-dive/07-gpt-causal-language-modeling/) posiciona o aprendizado em contexto no eixo de escala.
