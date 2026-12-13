---
id: sft-learning-rate-gap
title: Reutilizar a taxa de aprendizado do pré-treino no SFT
card: post-training
kind: concept
level: 2
roles: [applied-ai-engineer, ai-data-engineer]
rounds: [ml-depth, debugging]
tags: [sft, learning-rate, catastrophic-forgetting, epochs]
minutes: 8
lessons: [phases/10-llms-from-scratch/06-instruction-tuning-sft]
manuals: []
practice: []
cheatsheet: [llm-pipeline-capstone]
related: [post-training/sft-data-quality-wins]
updated: 2026-11-03
---

Um colega copia a configuração do pré-treino para uma execução de SFT: a mesma taxa de aprendizado de pico, o mesmo warmup, três épocas sobre 27,000 exemplos. A loss no conjunto de SFT cai rápido e todos ficam felizes. O que você espera ver quando testar o modelo e o que você muda?

## Short answer

Espere esquecimento catastrófico: o modelo responde no formato de treino, mas sua loss em texto bruto sobe e ele piora em código, matemática e qualquer coisa fora do conjunto. O pré-treino usou uma taxa de pico cerca de quinze vezes maior que o valor de SFT na lição, 3e-4 contra 2e-5. Reduza a taxa para a faixa de 1e-5 a 5e-5, mantenha de uma a três épocas e acompanhe a loss em texto bruto ao lado da loss de SFT.

## Full answer

### Dois regimes muito diferentes

| Setting | Pretraining | SFT |
|---|---|---|
| Peak learning rate | 3e-4 | 2e-5 |
| Epochs | 1 | 2 |
| Warmup steps | 2,000 | 0 to 100 |
| Data | 2T tokens | 27,000 examples |

A execução de SFT ajusta um modelo que já funciona. Um passo grande sobrescreve features pré-treinadas com os padrões de um conjunto pequeno.

### Como ver o dano

Reserve uma fatia de texto bruto e meça sua loss de próximo token antes e depois do SFT. A regra da lição: um aumento de mais de 10 a 15 por cento significa que a execução é agressiva demais. Reduza a taxa ou as épocas. Rode também uma pequena avaliação em tarefas fora do conjunto de SFT.

### Três mitigações

1. Uma taxa de aprendizado baixa, de 1e-5 a 5e-5.
2. Treino curto, de 1 a 3 épocas. Mais de 3 épocas em um conjunto pequeno leva à memorização, e o modelo repete exemplos de treino palavra por palavra.
3. Uma mistura de 2 a 5 por cento de texto bruto de pré-treino nos batches de SFT, sem máscara, para que o modelo mantenha sua capacidade geral.

### Por que a curva de loss engana

Uma queda rápida na loss de SFT com taxa alta é overfitting ao conjunto, não aprendizado. O exercício da lição compara 1e-4, 2e-5 e 1e-6: a taxa alta cai rápido e termina mais alta, a taxa baixa mal se move e o valor do meio é o ponto ideal.

## Follow-ups

- **Level 2:** Por que uma taxa que funciona no pré-treino destrói uma execução de SFT? Expected: o pré-treino parte do ruído e faz a média sobre trilhões de tokens; o SFT parte de um modelo que funciona e de um conjunto pequeno, então cada passo grande sobrescreve features que o conjunto não cobre.
- **Level 2:** Quantas épocas, e como você decide? Expected: uma a três; pare quando a loss de instrução reservada parar de melhorar e a loss em texto bruto não tiver subido além do orçamento.
- **Level 3:** A loss em texto bruto subiu um quarto, mas a equipe de produto gostou das respostas. Publicar? Expected: não como está; o modelo perdeu capacidade geral que os usuários vão atingir; execute novamente com taxa menor ou mistura de pré-treino e compare em uma avaliação fora do conjunto.
- **Level 3:** Como o LoRA muda esse cenário? Expected: os pesos da base permanecem congelados, então o dano fica limitado ao adaptador e um merge é reversível; o adaptador também tolera uma taxa maior que uma atualização completa.

## Wrong answers

- "A loss de SFT caiu, então a execução funcionou." A loss no conjunto não diz nada sobre o que o modelo esqueceu; meça a loss em texto bruto e uma avaliação fora do conjunto.
- "Faça warmup por 2,000 passos, como no pré-treino." O conjunto de SFT gera poucos passos no total; a lição usa de 0 a 100 passos de warmup.
- "Use uma taxa maior para terminar mais rápido, os dados são pequenos." Uma taxa alta em um conjunto pequeno sofre overfitting e sobrescreve conhecimento pré-treinado; dados pequenos precisam de passos menores, não maiores.

## Taught in

A [lição de SFT](../../../phases/10-llms-from-scratch/06-instruction-tuning-sft/) compara os hiperparâmetros de pré-treino e SFT e mede o esquecimento com uma loss em texto bruto.
