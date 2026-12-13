---
id: classifier-head-swap-choice
title: Classificador de spam com 800 mensagens e modelo base
card: system-design
kind: tradeoff
level: 2
roles: [applied-ai-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, ml-breadth]
tags: [fine-tuning, head-swap, frozen-body, precision-recall]
minutes: 12
lessons: [phases/19-capstone-projects/38-classifier-finetuning]
manuals: []
practice: []
cheatsheet: [lora-fine-tuning, ml-evaluation-metrics]
related: [system-design/finetune-pipeline-design, system-design/when-not-ml]
updated: 2026-11-03
---

Você tem um pequeno modelo de linguagem pré-treinado e 800 mensagens de texto rotuladas, metade spam e metade não. Projete o classificador: o que você mantém, o que substitui, qual dos dois regimes de treino escolhe, como divide e avalia, e quando o outro regime venceria.

## Short answer

Mantenha o corpo pré-treinado e substitua a cabeça de vocabulário por uma camada linear para duas classes sobre um vetor de sequência com mean pooling ponderado pela máscara. Com 800 exemplos, treine apenas a cabeça com o corpo congelado: é rápido, leve em memória e quase nunca sofre overfitting, e neste conjunto atinge cerca de 0.9 de precisão e 0.85 de recall após vinte épocas. O fine-tuning completo leva cerca de três vezes mais tempo e cai dentro de alguns pontos para cima ou para baixo; ele começa a compensar na escala de 80,000 exemplos ou quando o domínio se afasta bastante do texto de pré-treino.

## Full answer

### O que manter e substituir

O corpo já codifica identidade de palavras, posição e coocorrência. Treinar um classificador novo do zero com 800 exemplos joga isso fora. A cabeça é a parte errada: ela projeta para o vocabulário. Substitua-a por uma camada linear da largura oculta para dois logits sobre um vetor agregado, e treine com entropia cruzada contra o rótulo.

### Pooling

Um classificador precisa de um vetor por mensagem. Mean pooling ponderado pela máscara de atenção é a escolha estável mais simples entre comprimentos e não exige token especial. As alternativas são um token de classe inicial, com o qual o corpo precisaria ter sido pré-treinado, e o último token sem padding, que classificadores estilo decoder usam.

### Dois regimes, um loop

| Regime | Conjunto treinável | Custo | Risco |
|---|---|---|---|
| Apenas cabeça | A cabeça linear | Rápido, quase sem custo de memória | Sofre underfitting quando o domínio está longe do pré-treino |
| Fine-tuning completo | Cabeça e corpo | Cerca de três vezes mais longo | Sofre overfitting e esquece em dados pequenos |

Ambos passam pela mesma função de treino; a chave alterna `requires_grad` nos parâmetros do corpo, então o otimizador enxerga apenas a cabeça no primeiro regime.

### Dados e avaliação

Divida em 80/20, estratificado para que o conjunto de teste mantenha o equilíbrio 50/50: 640 de treino, 160 de teste. Reporte precisão, recall e F1 para a classe spam com a matriz de confusão, para que os números sejam lidos como estimativas honestas. O conjunto de teste da lição é balanceado e gerado, então dados reais serão mais ruidosos.

### A decisão

Com 800 exemplos e um corpo pequeno, apenas cabeça é a decisão certa. Com 80,000 exemplos e um corpo maior, o fine-tuning completo começa a vencer. Um caminho intermediário descongela apenas o último bloco, o que custa menos que o ajuste completo e aprende mais que apenas a cabeça. O contrato é a API, não o vencedor: uma função de treino, uma chave.

## Follow-ups

- **Level 2:** Por que o corpo congelado raramente sofre overfitting aqui? Expected: apenas os poucos parâmetros da cabeça se movem, então o modelo não consegue memorizar 640 exemplos através do corpo.
- **Level 2:** Por que estratificar a divisão? Expected: para que o conjunto de teste mantenha o equilíbrio de classes e precisão e recall signifiquem o que dizem.
- **Level 3:** Precisão importa mais que recall para este produto. O que muda no design? Expected: o limiar de decisão no logit de spam, escolhido em um split de validação separado das 640 mensagens de treino para trocar recall por precisão, mantendo as 160 mensagens de teste intactas para os números finais; o regime de treino continua o mesmo.
- **Level 3:** As mensagens estão em um domínio que o corpo nunca viu. Qual regime e por quê? Expected: fine-tuning completo ou parcial, porque as features congeladas não carregam o domínio e apenas a cabeça sofre underfitting.

## Wrong answers

- "Treine um classificador pequeno do zero; o modelo já é minúsculo." Isso desperdiça o pré-treino e 800 exemplos são poucos demais para aprender a língua do zero.
- "Sempre faça fine-tuning de tudo para obter a melhor acurácia." Em dados pequenos o ajuste completo sofre overfitting e esquece, por um resultado dentro de poucos pontos da cabeça isolada ao triplo do custo.
- "Use o estado oculto do último token sem máscara." Sequências com padding acabam agregando uma posição de padding; a máscara precisa selecionar o último token real ou ponderar a média.

## Taught in

A [lição de fine-tuning de classificador](../../../phases/19-capstone-projects/38-classifier-finetuning/) constrói ambos os regimes no conjunto de 800 mensagens e compara precisão, recall e custo.
