---
id: sft-data-quality-wins
title: Um milhão de pares raspados ou um conjunto pequeno curado
card: post-training
kind: tradeoff
level: 1
roles: [applied-ai-engineer, ai-data-engineer]
rounds: [screen, ml-breadth]
tags: [sft, data-quality, instruction-data, catastrophic-forgetting]
minutes: 8
lessons: [phases/10-llms-from-scratch/06-instruction-tuning-sft]
manuals: []
practice: []
cheatsheet: [llm-pipeline-capstone]
related: [post-training/sft-loss-mask]
updated: 2026-11-03
---

Sua equipe tem orçamento para coletar dados de SFT para um novo assistente. Um plano compra um milhão de pares de pergunta e resposta raspados da web. O outro plano paga redatores qualificados por um conjunto muito menor. Qual plano você escolhe e como defende isso?

## Short answer

Escolha o conjunto menor feito por redatores qualificados. O SFT ensina um padrão de comportamento, não fatos novos, então alguns milhares a algumas dezenas de milhares de exemplos limpos bastam. Os pontos de referência da lição são cerca de 27,000 exemplos curados para o primeiro estágio SFT de um grande modelo aberto de chat, e 52,000 pares gerados que custaram cerca de 600 dólares e produziram um assistente utilizável. Ruído em pares raspados é aprendido como comportamento com o mesmo peso dos bons exemplos.

## Full answer

### Por que um conjunto pequeno basta

O modelo base já conhece linguagem e fatos do pré-treino. O SFT concentra uma habilidade latente: quando o marcador de assistente aparece, responda. Esse padrão precisa de muito menos exemplos do que aprender fatos. A lição dá de 20,000 a 100,000 pares elaborados como a faixa que transformou um modelo base em um assistente, e aponta para um estudo onde 1,000 exemplos cuidadosamente escolhidos igualaram conjuntos muito maiores.

### Por que o ruído prejudica mais do que ajuda

Cada exemplo é um alvo. Respostas vagas, erradas ou rudes em um conjunto raspado ensinam comportamento vago, errado ou rude, e o modelo não tem como saber em quais exemplos confiar. O SFT não tem noção de uma resposta melhor. Essa comparação é o que o ajuste por preferência adiciona depois.

### O que qualidade significa na prática

- Tarefas e formatos diversos, não muitas cópias de um único molde.
- Respostas que uma pessoa cuidadosa escreveria, no comprimento e tom que você quer em produção.
- Um chat template consistente, com os mesmos marcadores de papel em todo exemplo.
- Um filtro que descarta respostas minúsculas e baixa diversidade de vocabulário antes do treino.

### Quando o volume ajuda

Uma vez que o formato é aprendido, mais exemplos limpos ampliam a cobertura de tarefas. As 70,000 conversas compartilhadas que treinaram um dos primeiros chatbots abertos mostram que volume funciona quando a fonte já tem formato de assistente. Misture de 2 a 5 por cento de texto bruto de pré-treino nos batches, para que o modelo mantenha sua capacidade geral.

## Follow-ups

- **Level 1:** O que o SFT não ensina ao modelo? Expected: fatos novos; esses vêm do pré-treino, e o SFT ensina o padrão de resposta.
- **Level 2:** Como detectar que um dataset ensina mau comportamento antes de treinar? Expected: amostre e leia, pontue o comprimento da resposta e a diversidade de vocabulário, verifique a razão entre instrução e resposta e descarte a cauda.
- **Level 2:** Após o SFT o modelo responde bem mas perdeu alguma capacidade em código. O que no plano de dados trata disso? Expected: misture alguns pontos percentuais de texto bruto de pré-treino nos batches de SFT e mantenha a execução curta.
- **Level 3:** Os redatores produzem respostas longas e detalhadas para tudo. Qual é o risco? Expected: o modelo aprende que comprimento é o padrão, e o ajuste por preferência posterior pode amplificar isso em prolixidade; alinhe o comprimento da resposta ao produto.

## Wrong answers

- "Mais dados sempre vencem em aprendizado de máquina." O SFT aprende um formato em um modelo que já conhece o conteúdo; um milhão de alvos ruidosos ensinam ruído como comportamento.
- "Dados gerados não valem nada, só escrita humana conta." Os 52,000 pares gerados na lição produziram um assistente utilizável por cerca de 600 dólares; a questão é controle de qualidade, não a origem.
- "Treine por mais tempo no conjunto pequeno para compensar seu tamanho." Mais de três épocas em um conjunto pequeno leva à memorização, e o modelo repete exemplos de treino palavra por palavra.

## Taught in

A [lição de SFT](../../../phases/10-llms-from-scratch/06-instruction-tuning-sft/) compara os tamanhos de datasets reais de instrução e explica por que qualidade importa mais que quantidade.
