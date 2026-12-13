---
id: self-consistency-at-temperature-zero
title: Cinco votos, um caminho, cinco vezes a conta
card: prompting-structured-output
kind: debug
level: 2
roles: [applied-ai-engineer, agentic-ai-engineer]
rounds: [debugging, ml-depth]
tags: [self-consistency, temperature, chain-of-thought, cost]
minutes: 8
lessons: [phases/11-llm-engineering/02-few-shot-cot]
manuals: []
practice: []
cheatsheet: [prompt-engineering]
related: [prompting-structured-output/cot-when-it-hurts, prompting-structured-output/escalation-pipeline-cost]
updated: 2026-11-03
---

Um assistente de matemática amostra cinco caminhos de raciocínio por pergunta e faz uma votação por maioria. A acurácia não se moveu em comparação a um único caminho, e a fatura ficou cinco vezes maior. A equipe definiu a temperatura em zero por reprodutibilidade. O que aconteceu, e o que mais você verifica antes de manter a votação?

## Short answer

Em temperatura zero as amostras deveriam ser idênticas, e apenas uma pilha de serving não determinística as faz diferir um pouco, então os cinco caminhos ficam próximos de um caminho contado cinco vezes e o voto quase não muda nada. A lição amostra em 0.7 para que os caminhos difiram o bastante para seus erros se cancelarem. Depois verifique se a resposta final sai em formato fixo, porque sem uma linha como "The answer is" seguida do número os votos não podem ser comparados, e verifique se a acurácia de caminho único fica na faixa em que a votação ajuda, cerca de 60 a 85 por cento.

## Full answer

### Do que a votação precisa

A autoconsistência funciona porque uma única cadeia pode conter um erro de raciocínio enquanto cadeias independentes raramente cometem o mesmo. A independência vem da amostragem. O solver da lição roda o mesmo prompt N vezes na temperatura 0.7, extrai o número final de cada uma e pega o mais comum. A parcela de votos é a confiança.

### Onde está o ganho

Nos experimentos originais em um modelo de 540B, a votação elevou a pontuação de matemática escolar de 56.5 por cento com uma cadeia para 74.4 por cento com 40 amostras. Em um modelo que já pontua 97 por cento, a votação soma cerca de um ponto. A técnica compensa mais quando a acurácia de cadeia única está entre 60 e 85 por cento: erros são frequentes, mas não sistemáticos.

### Quantas amostras

Cinco amostras capturam a maior parte do benefício. Três é o mínimo para uma votação significativa. Além de dez os retornos diminuem, e cada amostra é uma chamada completa. Modelos de raciocínio fazem sua própria amostragem interna, então a votação acrescenta pouco ali.

### A restrição de formato

O prompt de sistema pede a resposta final na última linha em um formato fixo. Sem ele o extrator não tem o que comparar, e uma votação sobre texto livre é ruído.

## Follow-ups

- **Level 2:** Por que 0.7 e não algo bem mais alto? Expected: aleatoriedade suficiente para caminhos diversos e não tanta que o modelo produza texto sem sentido.
- **Level 2:** Como as cinco respostas são comparadas? Expected: o prompt força uma linha final em formato fixo e o código extrai o número dela; sem isso, a votação não tem o que contar.
- **Level 3:** Quando a votação vale cinco vezes o custo? Expected: quando a acurácia de cadeia única está na faixa de 60 a 85 por cento; em um modelo com 97 por cento o ganho é de cerca de um ponto.
- **Level 3:** Como a lição transforma a votação em uma decisão? Expected: a parcela de votos é uma confiança; com 4 de 5 em acordo, uma confiança de 0.8, e correspondência com a resposta determinística, aceita, caso contrário escala para uma busca em árvore.

## Wrong answers

- "Temperatura zero torna a votação mais confiável." Ela deixa as amostras iguais ou quase iguais, então não há votação real.
- "Use quarenta amostras como no artigo." Cinco capturam a maior parte do benefício e mais de dez mostra retornos decrescentes; quarenta multiplica o custo por pouco ganho.
- "A votação corrige um erro sistemático." Se a maioria dos caminhos comete o mesmo erro, a maioria erra com alta confiança; a votação cancela apenas erros independentes.

## Taught in

A lição [few-shot e chain-of-thought](../../../phases/11-llm-engineering/02-few-shot-cot/) constrói o solver de autoconsistência, define a temperatura e a restrição de formato, e traz as contagens de amostras.
