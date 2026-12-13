---
id: llm-size-sets-ceiling
title: Qual botão move a nota de raciocínio multimodal
card: multimodal
kind: concept
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [ml-depth, design-review]
tags: [vlm-recipes, ablation, llm-size, encoder]
minutes: 10
lessons: [phases/12-multimodal-ai/07-open-weight-vlm-recipes, phases/04-computer-vision/25-vision-language-models]
manuals: []
practice: []
cheatsheet: [vlm-model-families, vlm-architectures]
related: [multimodal/qformer-or-mlp]
updated: 2026-11-03
---

Seu modelo visão-linguagem de 7B fica atrás de um concorrente em uma avaliação de raciocínio multimodal por vários pontos. O plano da equipe é um novo design de conector. Argumente a favor ou contra, usando o que a literatura de ablação diz sobre de onde vem a pontuação.

## Short answer

Contra. Nos estudos controlados, trocar o conector moveu um benchmark de raciocínio em menos de um ponto com contagem fixa de tokens, enquanto trocar o codificador moveu em três ou mais, e dobrar o modelo de linguagem de 7B para 13B adicionou de dois a quatro pontos. O teto de raciocínio de um modelo desses é o teto de raciocínio em texto do seu modelo de linguagem; o lado visual só consegue alimentá-lo. Gaste esforço no tamanho do modelo de linguagem, no codificador, na contagem de tokens e nos dados antes do conector.

## Full answer

### A decomposição

O único estudo que manteve todos os eixos fixos exceto um descobriu que a contagem de tokens visuais por imagem explicava cerca de 60 por cento da variância nas pontuações, o codificador cerca de 20 por cento, o conector cerca de 5 por cento e todo o restante cerca de 15 por cento.

### O modelo de linguagem define o teto

Ir de um modelo de linguagem de 7B para 13B adicionou consistentemente de 2 a 4 pontos no principal benchmark de raciocínio entre os artigos da lição, e em 70B a maioria dos benchmarks satura. O motivo é estrutural: o codificador produz features e o conector as traduz, mas o raciocínio acontece no modelo de linguagem. Um modelo de 7B não substitui um modelo de 70B por meio de um conector mais esperto.

### O codificador é a segunda alavanca

Trocar o codificador contrastivo comum por um mais forte adicionou 3 ou mais pontos no benchmark de raciocínio em um estudo, e codificadores autossupervisionados lideraram um benchmark centrado em visão por cerca de 5 a 7 pontos sobre o contrastivo comum. O padrão de 2026 combina um codificador contrastivo forte com um autossupervisionado para features densas quando ancoragem importa.

### O conector empata

Em uma contagem fixa de tokens, um MLP, uma ponte de queries e um resampler ficaram dentro de cerca de 1 ponto um do outro em vários estudos independentes. O conector é uma questão de custo sobre tokens, não uma questão de qualidade.

### O que fazer no lugar

1. Verifique a contagem de tokens por imagem; mais tokens visuais até o ponto ideal ajuda mais do que qualquer conector.
2. Verifique o codificador e o agendamento de resolução.
3. Verifique os dados: legendas humanas detalhadas vencem legendas sintéticas destiladas na mesma contagem de tokens.
4. Se a lacuna estiver no raciocínio, a correção honesta é um modelo de linguagem maior, e a questão de orçamento vem em seguida.

## Follow-ups

- **Level 2:** Por que aumentar o LLM ajuda uma tarefa visual? Expected: o benchmark pede raciocínio sobre o que o codificador viu, e o raciocínio acontece no modelo de linguagem; o lado visual define o que ele sabe, não o quão bem ele pensa.
- **Level 2:** Quando uma troca de conector ainda seria a jogada certa? Expected: quando o orçamento de tokens aperta, porque então o conector decide quantos tokens você consegue pagar, que é o eixo que mais importa.
- **Level 3:** Quais benchmarks se movem com o codificador e quais não? Expected: benchmarks centrados em visão, contagem e ancoragem, se movem com um codificador autossupervisionado, em cerca de 5 a 7 pontos em um estudo; o benchmark de raciocínio também se move, em 3 ou mais pontos para um codificador contrastivo mais forte, então o codificador importa para os dois tipos.
- **Level 3:** Desenhe a menor ablação que resolve isso para o seu modelo. Expected: mantenha os dados, o codificador, a contagem de tokens, o agendamento de resolução e o agendamento de treino fixos, troque o tamanho do modelo de linguagem em uma execução e o conector em outra, e compare ambos com a baseline na mesma eval.

## Wrong answers

- "O conector é onde as modalidades se encontram, então ele deve importar mais." A parcela medida dele é cerca de 5 por cento da variância; a contagem de tokens e o codificador dominam.
- "Um conector melhor permite que um modelo de linguagem pequeno raciocine como um grande." O teto de raciocínio é do modelo de linguagem; nenhuma ponte adiciona raciocínio que o modelo de linguagem não tem.
- "Mais tokens visuais sempre ajudam." Eles ajudam até o ponto ideal e depois dão retornos decrescentes a um custo crescente de computação; o ganho está na contagem de tokens, não na arquitetura que os emite.

## Taught in

A [lição de receitas open-weight](../../../phases/12-multimodal-ai/07-open-weight-vlm-recipes/) decompõe a variância pelos cinco eixos de design, e a [lição de modelos visão-linguagem](../../../phases/04-computer-vision/25-vision-language-models/) apresenta o padrão ao qual os eixos pertencem.
