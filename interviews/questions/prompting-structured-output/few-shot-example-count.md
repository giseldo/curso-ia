---
id: few-shot-example-count
title: Quantos exemplos vão no prompt e quais escolher
card: prompting-structured-output
kind: tradeoff
level: 2
roles: [applied-ai-engineer, ai-developer-relations-engineer, forward-deployed-ai-engineer]
rounds: [screen, ml-depth]
tags: [few-shot, example-selection, context-budget, classification]
minutes: 7
lessons: [phases/11-llm-engineering/02-few-shot-cot, phases/11-llm-engineering/01-prompt-engineering, phases/11-llm-engineering/15-prompt-caching]
manuals: []
practice: []
cheatsheet: [prompt-engineering]
related: [prompting-structured-output/cot-when-it-hurts]
updated: 2026-11-03
---

Um prompt de classificação tem oito rótulos de saída. Um engenheiro quer vinte exemplos no prompt por segurança, outro quer nenhum e uma instrução mais longa. Quantos exemplos você inclui, quais deles e o que decide isso?

## Short answer

Três a cinco para a maioria das tarefas, e para um classificador com muitos rótulos um exemplo por rótulo, logo oito aqui. Escolha exemplos semanticamente próximos da entrada e que cubram todos os rótulos, porque exemplos similares superam exemplos aleatórios em 5 a 15 por cento na classificação. Abaixo de três o modelo tem sinal insuficiente para extrair o padrão; acima de cinco você paga tokens de contexto em toda chamada para retornos decrescentes.

## Full answer

### Exemplos são instruções comprimidas

Em vez de descrever o formato, você o mostra. Em vez de explicar o raciocínio, você o demonstra. O modelo reproduz um padrão de forma mais confiável do que interpreta uma regra abstrata. Em tarefas simples de sentimento zero-shot e few-shot ficam a menos de 2 por cento um do outro; em aritmética multi-etapas e raciocínio simbólico os exemplos somam de 10 a 25 por cento.

### Quais exemplos

1. **Similaridade semântica.** Escolha os exemplos mais próximos da entrada no espaço de embeddings. No momento da requisição isso significa um pool de exemplos rotulados e uma seleção de vizinhos mais próximos por query.
2. **Diversidade de rótulos.** Cubra toda categoria de saída, ou o modelo nunca vê que um rótulo existe.
3. **Correspondência de dificuldade.** Combine a complexidade do problema alvo.

### O lado do custo

Few-shot adiciona de 200 a 500 tokens a toda chamada. Duas coisas mantêm isso barato. Segure a contagem no joelho, de três a cinco. E se os exemplos forem um conjunto fixo, coloque-os na parte estável do prompt, depois da mensagem de sistema e das especificações das ferramentas e antes de qualquer coisa que mude por requisição, para que um cache de prefixo os sirva com desconto. Exemplos escolhidos por query via vizinho mais próximo mudam entre requisições, e um cache de prefixo para no primeiro token diferente. Coloque esses abaixo do breakpoint do cache: a mensagem de sistema e as especificações das ferramentas acima ainda dão hit, e os exemplos pagam a tarifa cheia.

### Quando zero-shot vence

Perguntas factuais simples, tarefas criativas em que exemplos restringem a saída, e tarefas em que encontrar bons exemplos é mais difícil do que escrever uma boa instrução. A lição de engenharia de prompts ainda recomenda dois ou três exemplos para um prompt que precisa se comportar igual entre provedores, porque exemplos transferem melhor do que instruções sozinhas.

## Follow-ups

- **Level 2:** Quando o zero-shot vence? Expected: perguntas factuais simples, tarefas criativas em que exemplos restringem, e tarefas em que bons exemplos são mais difíceis de achar do que uma boa instrução.
- **Level 2:** O que os exemplos fazem que uma instrução não consegue? Expected: eles mostram o formato e o raciocínio em vez de descrevê-los, e o modelo reproduz um padrão mostrado de forma mais confiável do que interpreta uma regra.
- **Level 3:** Como você escolhe os exemplos em tempo de requisição? Expected: gere embeddings de um pool rotulado e selecione os exemplos mais próximos da entrada mantendo cobertura de rótulos; a lição mediu um ganho de 5 a 15 por cento sobre seleção aleatória.
- **Level 3:** Os exemplos custam de 200 a 500 tokens em toda chamada. Como você contém isso? Expected: mantenha a contagem de três a cinco; coloque um conjunto fixo de exemplos no prefixo estável para que o cache de prompt os sirva com desconto, e coloque exemplos escolhidos por query abaixo do breakpoint, porque mudam a cada requisição.

## Wrong answers

- "Mais exemplos é sempre mais seguro." Acima de cinco os retornos diminuem e cada exemplo custa contexto em toda chamada.
- "Exemplos aleatórios servem, o modelo generaliza." Exemplos similares superam aleatórios em 5 a 15 por cento na classificação.
- "Descreva os rótulos em detalhe e pule os exemplos." Para uma tarefa sensível a formato com muitos rótulos, exemplos transferem o padrão melhor que uma descrição, e entre provedores também.

## Taught in

A lição [few-shot e chain-of-thought](../../../phases/11-llm-engineering/02-few-shot-cot/) traz as contagens e os princípios de seleção, a lição [engenharia de prompts](../../../phases/11-llm-engineering/01-prompt-engineering/) recomenda exemplos para prompts entre provedores, e a lição [prompt caching](../../../phases/11-llm-engineering/15-prompt-caching/) os posiciona no prefixo cacheável.
