---
id: exact-match-vs-token-f1
title: Correspondência exata dá zero a resposta certa
card: evaluation
kind: concept
level: 1
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, ai-data-engineer]
rounds: [screen, ml-breadth]
tags: [exact-match, token-f1, normalization, metrics]
minutes: 5
lessons: [phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks, phases/19-capstone-projects/41-eval-pipeline]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/tokenizer-is-the-benchmark]
updated: 2026-11-03
---

Seu sistema de perguntas e respostas retorna "June 29th, 2007." A referência diz "June 29, 2007." Um colega relata que esse caso recebe zero e pede para você trocar toda a eval por F1 de tokens. O que você responde a ele?

## Short answer

Ambas as métricas estão certas para formatos diferentes de resposta. O batimento exato compara a string inteira após normalização, então um caractere a mais zera a nota. O F1 de tokens compara os conjuntos de tokens, então esse par pontua cerca de 75 por cento. Primeiro adicione normalização ao batimento exato e depois escolha a métrica pelo formato das respostas avaliadas.

## Full answer

### O que cada métrica compara

O batimento exato normaliza os dois lados e então exige igualdade. A eval de batimento exato do capstone converte para minúsculas, remove espaços nas pontas, colapsa sequências de espaços e remove pontuação final quando os dois lados diferem apenas por ela. Depois disso, "Paris", "Paris." e "  paris  " contam como a mesma resposta. O sufixo em "29th" não é pontuação, então esse par ainda falha.

O F1 de tokens divide os dois lados em tokens, conta a interseção do multiconjunto e calcula a média harmônica de precisão e revocação. Ele perdoa ordem das palavras e paráfrase. Ele é enganado por sobreposição lexical: uma predição que compartilha quase todos os tokens com a referência, mas troca um fato, ainda pontua alto.

### Qual usar

| Formato da resposta | Métrica |
|---|---|
| Uma data, um número, uma letra, um rótulo | Batimento exato com normalização |
| Uma frase curta com várias formulações válidas | F1 de tokens, maior pontuação entre todas as referências |
| Uma frase ou um parágrafo | F1 de tokens como piso, um juiz calibrado para significado |

### Por que não trocar tudo

O F1 de tokens paga por palavras compartilhadas, não por correção. Uma resposta longa que repete a pergunta e depois dá a entidade errada pode pontuar mais que uma resposta curta correta. Mantenha o batimento exato onde a resposta for determinística. Use F1 de tokens onde paráfrase for normal. Use um juiz onde apenas o significado importar, e calibre-o antes.

## Follow-ups

- **Level 1:** O que significa um F1 de tokens igual a um? Expected: a predição e a referência têm o mesmo multiconjunto de tokens após a normalização, em qualquer ordem.
- **Level 2:** A referência é "Paris" e a predição é "Paris." Qual métrica falha sem normalização? Expected: batimento exato; com a regra de pontuação final ela passa.
- **Level 2:** Quando você pega a maior pontuação entre várias referências? Expected: quando uma pergunta tem mais de uma resposta válida; as métricas F1 e ROUGE-L pegam o alvo com maior pontuação.
- **Level 3:** O F1 de tokens está alto e a resposta está errada. Como isso aconteceu? Expected: sobreposição lexical com conteúdo errado, como uma entidade errada dentro de uma frase que compartilha quase todos os tokens com a referência; avalie a entidade com batimento exato ou use um juiz.

## Wrong answers

- "A correspondência exata está quebrada, então remova-a." A correspondência exata com normalização é a métrica certa para datas, números e letras de múltipla escolha; a etapa que falta é a normalização.
- "O F1 de tokens entende significado." Ele conta tokens compartilhados; duas respostas sem tokens em comum podem estar ambas certas, e uma resposta errada pode compartilhar quase todos os tokens.
- "Um humano daria 100 para isso, então use sempre um juiz." Um juiz custa dinheiro e exige calibração; para uma data, correspondência exata normalizada é gratuita e precisa.

## Taught in

A [lição de frameworks de avaliação de LLMs](../../../phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks/) abre com esse par, e o [capstone de pipeline de avaliação](../../../phases/19-capstone-projects/41-eval-pipeline/) define as regras de normalização para correspondência exata e F1 de tokens.
