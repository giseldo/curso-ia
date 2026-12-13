---
id: perplexity-health-check
title: O que uma perplexidade de 10 indica
card: evaluation
kind: concept
level: 1
roles: [ai-evaluation-reliability-engineer, ai-data-engineer, applied-ai-engineer]
rounds: [screen, ml-breadth]
tags: [perplexity, language-modeling, sanity-check]
minutes: 5
lessons: [phases/10-llms-from-scratch/10-evaluation, phases/19-capstone-projects/73-perplexity-calibration]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/perplexity-padding-and-shift]
updated: 2026-11-03
---

Um colega relata que o novo checkpoint atinge uma perplexidade de 10 no texto reservado, melhor que na semana passada, e quer lançá-lo como o modelo mais forte. O que esse número significa e o que ele não diz a você?

## Short answer

Perplexidade é a exponencial da média da log-verossimilhança negativa por token. Um valor de 10 significa que em cada posição o modelo está tão incerto quanto uma escolha uniforme entre 10 opções. Menor é melhor apenas enquanto o conjunto de teste e o tokenizador permanecerem fixos. Ela não diz nada sobre seguir instruções, raciocínio ou precisão factual, então trate-a como uma verificação de sanidade e rode as evals de tarefa antes de lançar.

## Full answer

### A definição

```text
PPL = exp( -(1/N) * sum_i log P(token_i | context) )
```

Uma perplexidade de um significa que o modelo atribui probabilidade um a cada token real. Uma perplexidade igual ao tamanho do vocabulário significa que o modelo é uniforme e não aprendeu nada. Um modelo base forte em um corpus padrão fica em torno de oito a doze; um ruim no mesmo texto fica em cinquenta ou mais.

### O que ela deixa passar

Um modelo pode atingir perplexidade baixa prevendo bem padrões comuns enquanto é ruim em padrões raros, mas importantes. O número também ignora tudo para o que um modelo de chat serve: seguir instruções, raciocinar e estar certo. Use-a para detectar um checkpoint quebrado ou uma incompatibilidade de tokenizador, não para escolher um vencedor.

### Duas verificações antes de confiar nela

1. **Mesmo texto, mesmo tokenizador.** O número depende de ambos. Dois modelos medidos em conjuntos reservados diferentes não podem ser comparados.
2. **Contagem honesta.** Some a loss nas posições reais de token e divida uma única vez no final. Posições de padding não podem entrar no denominador, e os logits em uma posição preveem o próximo token. Um valor abaixo de um é impossível. Significa que a soma da log-verossimilhança negativa deu negativa, e a causa habitual é um adaptador que retornou log p em vez de menos log p.

## Follow-ups

- **Level 1:** Qual valor de perplexidade significa que o modelo nunca se surpreende? Expected: um, porque cada token real tem então probabilidade um.
- **Level 2:** Dois modelos foram medidos em conjuntos de teste diferentes. Você pode comparar suas perplexidades? Expected: não; o número depende do texto e do tokenizador, então meça ambos no mesmo conjunto.
- **Level 2:** O adaptador relata uma perplexidade de 0.8. O que aconteceu? Expected: a loss somada é negativa, provavelmente porque o adaptador retornou log p em vez de menos log p; uma perplexidade abaixo de um é impossível, então o contrato foi violado.
- **Level 3:** Por que a eval soma a loss sobre posições sem padding e divide no final em vez de tirar a média das perplexidades por lote? Expected: tirar a média por lote dá a cada token de um lote curto mais peso do que a cada token de um lote longo, e posições de padding diminuem a loss; a soma sobre tokens reais corresponde à definição.

## Wrong answers

- "Perplexidade menor significa um assistente melhor." Ela mede ajuste à distribuição de texto, não seguimento de instruções ou correção.
- "Perplexidades de dois artigos são comparáveis." Elas dependem do conjunto de teste e do tokenizador, então apenas comparações no mesmo conjunto são válidas.
- "Busque uma perplexidade perto de um." O texto reservado não é a própria saída do modelo; um valor perto de um sugeriria que o texto de teste estava nos dados de treino.

## Taught in

A [lição de avaliação](../../../phases/10-llms-from-scratch/10-evaluation/) apresenta a perplexidade como uma verificação rápida de saúde, e o [capstone de perplexidade e calibração](../../../phases/19-capstone-projects/73-perplexity-calibration/) traz o cálculo no nível do corpus e seu contrato.
