---
id: aggregate-hides-tradeoffs
title: O vencedor do leaderboard é o pior em código
card: evaluation
kind: tradeoff
level: 4
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [design-review, system-design]
tags: [aggregation, weights, per-category, leaderboard]
minutes: 10
lessons: [phases/19-capstone-projects/41-eval-pipeline, phases/19-capstone-projects/74-leaderboard-aggregation, phases/05-nlp-foundations-to-advanced/28-long-context-evaluation]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/paired-difference-interval, evaluation/eval-pipeline-take-home]
updated: 2026-11-03
---

Um leaderboard classifica seus modelos candidatos por uma pontuação agregada única, e o primeiro colocado vence por uma margem pequena. Um colega da equipe de código diz que esse líder é o pior dos três no trabalho dele. Ambos leram o mesmo relatório. Como isso é possível, o que o agregado esconde e como publicar o relatório para atender aos dois leitores?

## Short answer

O agregado é uma média ponderada, então um modelo pode vencer no geral e perder em uma categoria, e uma margem pequena pode ficar dentro do intervalo da média. Publique as médias por categoria ao lado do agregado, com os intervalos, e exiba os pesos. Se o leaderboard também misturar escalas, uma tarefa com intervalo maior domina a média sem que ninguém perceba.

## Full answer

### De onde vem o agregado

O pipeline de avaliação normaliza cada eval para o intervalo unitário e calcula uma média ponderada; a combinação padrão é 0.2 para perplexidade, 0.3 para correspondência exata, 0.3 para F1 de tokens e 0.2 para o juiz. O agregador na lição de leaderboard calcula a média simples entre as tarefas. Em ambos os casos, o número principal é uma ponderação de vários resultados, e uma ponderação diferente gera um vencedor diferente.

### O que ele esconde

- **Fraqueza por categoria.** A coluna por categoria, como matemática, raciocínio, código e segurança, é o único lugar onde um modelo forte no geral e fraco em código aparece.
- **Desbalanceamento de tarefas e outliers.** A média é sensível a ambos; a taxa de vitória é menos sensível, mas perde a magnitude.
- **Vazamento de escala.** Uma tarefa que pontua de 0 a 100 ao lado de tarefas no intervalo unitário domina a média, por isso o agregador recusa pontuações fora do intervalo unitário.
- **A margem.** Uma diferença pequena entre os dois primeiros não significa nada até que o bootstrap pareado da diferença por tarefa exclua o zero.

A lição de contexto longo traz a mesma regra sob outro ângulo: relate a acurácia por categoria, porque pontuações agregadas escondem grandes diferenças no nível das tarefas.

### Como publicar

Três camadas em uma mesma página. O agregado no topo com seus pesos impressos. Abaixo dele, cada resultado por eval ou por categoria com intervalos e a taxa de vitória. Abaixo disso, os registros por exemplo de que um revisor precisa para investigar uma regressão. Adicione o intervalo da diferença pareada para os dois primeiros modelos e, se uma categoria for crítica para o produto, uma regra de bloqueio nessa categoria.

## Follow-ups

- **Level 3:** A equipe de código quer que a categoria de código conte em dobro. Você muda o número principal? Expected: não; mantenha a tabela sem pesos e, se houver acordo, adicione uma segunda visão ponderada com seus pesos impressos, já que o capstone deixa a ponderação como um gancho explícito.
- **Level 3:** Os dois primeiros colocados diferem por menos que seus intervalos. O que o leaderboard deve mostrar? Expected: o bootstrap pareado da diferença por tarefa; se ele incluir o zero, os dois estão empatados e a ordem no ranking é cara ou coroa.
- **Level 4:** Qual mudança única no relatório teria evitado essa discussão? Expected: médias por categoria com intervalos logo abaixo do número principal, para que a fraqueza em código ficasse visível na mesma página.

## Wrong answers

- "O agregado é a resposta objetiva." Ele é a resposta para uma ponderação; uma ponderação diferente gera um vencedor diferente.
- "Remova o agregado e mostre apenas as categorias." O número principal existe para apoiar decisões; mantenha-o, rotule seus pesos e coloque as categorias abaixo dele.
- "Ordene pela taxa de vitória." A taxa de vitória esconde a magnitude; publique ambos e o intervalo pareado.

## Taught in

O [capstone de pipeline de avaliação](../../../phases/19-capstone-projects/41-eval-pipeline/) mostra as três camadas de um relatório e o agregado ponderado, o [capstone de agregação de leaderboard](../../../phases/19-capstone-projects/74-leaderboard-aggregation/) adiciona categorias e intervalos, e a [lição de avaliação de contexto longo](../../../phases/05-nlp-foundations-to-advanced/28-long-context-evaluation/) alerta que um agregado esconde o comportamento de cada tipo de tarefa.
