---
id: escalation-pipeline-cost
title: Faça cada estágio de raciocínio justificar seu custo
card: prompting-structured-output
kind: tradeoff
level: 4
roles: [applied-ai-engineer, agentic-ai-engineer]
rounds: [system-design, ml-depth]
tags: [self-consistency, tree-of-thought, cost, latency, escalation]
minutes: 15
lessons: [phases/11-llm-engineering/02-few-shot-cot]
manuals: []
practice: []
cheatsheet: [prompt-engineering]
related: [prompting-structured-output/self-consistency-at-temperature-zero, prompting-structured-output/cot-when-it-hurts]
updated: 2026-11-03
---

Uma equipe passa toda pergunta pelo pipeline completo de escalonamento da lição: uma cadeia determinística, depois cinco cadeias amostradas com votação, depois uma busca em árvore quando a votação é fraca. Latência e custo agora são a principal reclamação. Como engenheiro staff, como você reestrutura o pipeline e o que mede para defender o novo formato?

## Short answer

Faça o pipeline justificar cada estágio. A maioria das perguntas deve terminar no estágio barato, então comece a votação no mínimo de três amostras e amplie apenas em caso de discordância, e reserve a busca em árvore, que custa até 39 chamadas com fator de ramificação 3 e profundidade 3, para as perguntas em que a votação falha. Meça acurácia contra custo por pergunta para cada estágio em um conjunto retido, e reporte a parcela de perguntas que cada estágio resolve.

## Full answer

### O que o pipeline da lição faz

A cadeia determinística roda uma vez. A votação roda cinco amostras na temperatura 0.7 e aceita quando 4 de 5 concordam, uma confiança de 0.8, e a maioria bate com a resposta determinística. Qualquer outra coisa vai para a busca em árvore, onde cada nó é uma chamada de modelo.

### Para onde vai o dinheiro

| Estágio | Chamadas | Overhead de tokens |
|---|---|---|
| Uma cadeia few-shot | 1 | 300 a 600 tokens |
| Votação em cinco cadeias | 5 | cinco vezes os tokens |
| Busca em árvore | 10 a 40 ou mais | 10 a 40 vezes os tokens |
| Um modelo de raciocínio | 1 | oculto, 2 a 10 vezes interno |

Rodada em toda pergunta, a votação sozinha multiplica a conta por cinco, e a busca em árvore é ilimitada na cauda.

### A reestruturação

1. **Roteie por tarefa primeiro.** Recuperação simples e classificação de passo único recebem uma única chamada zero-shot; a cadeia e a votação são para problemas multi-etapas.
2. **Vote pequeno, amplie na dúvida.** Três amostras é o mínimo para uma votação significativa e cinco capturam a maior parte do benefício; comece em três e adicione amostras apenas quando as três discordarem.
3. **Limite a árvore.** Mantenha-a para problemas com espaço de busca grande mas avaliável, defina um orçamento de chamadas por pergunta e reporte com que frequência o orçamento é atingido.
4. **Teste um modelo de raciocínio como substituto.** Ele roda a cadeia internamente e absorve a votação em muitas tarefas; seu custo oculto pertence à mesma curva dos outros estágios.

### O que a defende

- A curva de acurácia contra total de tokens a partir de uma varredura de N em 1, 3, 5, 7 e 10 em um conjunto retido, com o joelho marcado.
- A parcela de perguntas resolvidas em cada estágio, e a acurácia de cada estágio nas perguntas que ele resolveu.
- A parcela de perguntas que apenas a busca em árvore acerta, contra a parcela dela na fatura.

## Follow-ups

- **Level 3:** Quanto custa a busca em árvore nos padrões da lição? Expected: cada nó é uma chamada de modelo, então fator de ramificação 3 e profundidade 3 significam até 39 chamadas.
- **Level 4:** Onde um modelo reasoning se encaixa no novo formato? Expected: como substituto para a cadeia e a votação em muitas tarefas, uma chamada com raciocínio interno oculto de 2 a 10 vezes os tokens, comparado na mesma curva de acurácia contra custo.
- **Level 4:** Como você escolhe o tamanho da votação? Expected: faça uma varredura de N em 1, 3, 5, 7 e 10 em um conjunto retido e trace acurácia contra total de tokens; a lição coloca o joelho perto de 5 e a votação mínima significativa em 3.
- **Level 4:** Qual número único justifica manter a busca em árvore? Expected: a parcela de perguntas que apenas a busca em árvore acerta, contra sua parcela na fatura; se essa parcela for perto de zero, corte o estágio.

## Wrong answers

- "Rode a busca em árvore em tudo para ter a melhor acurácia." Ela custa de 10 a 40 ou mais chamadas por pergunta, e a lição a restringe a espaços de busca grandes e avaliáveis.
- "Descarte a votação e mantenha uma cadeia em temperatura zero." Uma cadeia é barata mas não carrega sinal de confiança; a fração da votação é o que diz quando parar ou escalar.
- "Defina o gate de confiança em 1.0 por segurança." Aí qualquer discordância única dispara a busca em árvore; a lição aceita 4 de 5.

## Taught in

A lição [few-shot e chain-of-thought](../../../phases/11-llm-engineering/02-few-shot-cot/) constrói o pipeline de escalonamento e traz o custo de cada técnica.
