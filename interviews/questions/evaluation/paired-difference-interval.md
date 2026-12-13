---
id: paired-difference-interval
title: Três modelos, cinquenta tarefas, um leaderboard
card: evaluation
kind: design
level: 3
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [system-design, design-review]
tags: [leaderboard, bootstrap, win-rate, paired-comparison]
minutes: 10
lessons: [phases/19-capstone-projects/74-leaderboard-aggregation, phases/11-llm-engineering/10-evaluation]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/wilson-or-bootstrap]
updated: 2026-11-03
---

Você roda três modelos candidatos nas mesmas cinquenta tarefas e precisa publicar um leaderboard com um vencedor. As médias são 0.78, 0.75 e 0.10. A segunda equipe diz que o modelo dela está empatado com o primeiro. Desenhe a agregação e as estatísticas que resolvem a questão.

## Short answer

Relate uma média com intervalo de bootstrap, uma taxa de vitória e um intervalo pareado na diferença para cada par de modelos. Reamostre as tarefas com reposição para obter o intervalo de cada média. Para a alegação de empate, faça bootstrap da diferença por tarefa entre os dois primeiros modelos; se esse intervalo incluir zero, o leaderboard os mostra como empatados.

## Full answer

### A entrada

Um registro por modelo e tarefa: id do modelo, id da tarefa, nome da métrica, uma pontuação no intervalo unitário e uma categoria. O agregador recusa qualquer pontuação fora do intervalo unitário, porque uma tarefa que relata de 0 a 100 dominaria silenciosamente a média. A normalização pertence à métrica, a montante.

### Dois rankings

- **Pontuação média** é o número principal. Ela é sensível a outliers e a desbalanceamento de tarefas.
- **Taxa de vitória** conta as tarefas em que o modelo tem a melhor pontuação; um empate dá a cada modelo empatado uma vitória inteira. Ela é menos sensível a outliers e a escala, mas perde a informação de magnitude.

Relate ambos. Ordene pela média por padrão e mantenha a coluna de taxa de vitória.

### Os intervalos

Faça bootstrap sobre os ids das tarefas: reamostre as cinquenta tarefas com reposição, calcule a média, repita e pegue o intervalo percentil no nível 0.05. Os helpers de baixo nível usam 1000 reamostragens por padrão e os agregadores públicos usam 500. Para um par de modelos, faça bootstrap da diferença por tarefa e verifique se o intervalo exclui zero. Esse é o teste para a alegação de empate, e ele é pareado porque ambos os modelos rodaram as mesmas tarefas.

### Categorias e renderização

Se cada tarefa carrega uma categoria, relate uma média por categoria. Um modelo bom no geral e fraco em código aparece ali e em nenhum outro lugar. Renderize uma tabela ordenada pela média com posição, modelo, média, intervalo com duas casas decimais, taxa de vitória e contagem de tarefas.

### O que isso deixa de fora

Ponderação de tarefas; toda tarefa conta igual. E independência: dez itens de aritmética que compartilham um mesmo padrão de erro não são cinquenta amostras independentes. Um bootstrap hierárquico que reamostra famílias de tarefas e depois tarefas é o próximo passo.

## Follow-ups

- **Level 3:** Por que fazer bootstrap sobre tarefas e não sobre predições dentro de uma tarefa? Expected: a unidade de replicação é a tarefa; reamostrar dentro de uma tarefa subestima a variância entre tarefas.
- **Level 3:** Quando a taxa de vitória ranqueia diferente da média? Expected: quando um modelo vence muitas tarefas por pouco e perde algumas por muito; a média pune as derrotas grandes, a taxa de vitória conta as vitórias.
- **Level 4:** Tarefas vêm em famílias que compartilham padrões de erro. O que quebra? Expected: as tarefas não são independentes, então o intervalo fica estreito demais; reamostre famílias primeiro e depois tarefas.
- **Level 4:** A métrica de uma tarefa retorna de 0 a 100 em vez de 0 a 1. O que o agregador deve fazer? Expected: recusar a execução; um reescalonamento silencioso esconderia o bug, e a métrica precisa retornar uma fração.

## Wrong answers

- "Duas médias com intervalos sobrepostos estão empatadas." A diferença pareada é o teste; intervalos separados podem se sobrepor enquanto a diferença exclui zero.
- "Ordene pela taxa de vitória, ela é robusta." Ela perde magnitude; um modelo que vence quase toda tarefa por um fio e perde uma feio parece perfeito. Relate ambos.
- "Pondere as tarefas por importância agora." O capstone conta cada tarefa igual; adicione pesos apenas com motivo documentado e mantenha a tabela sem pesos.

## Taught in

O [capstone de agregação de leaderboard](../../../phases/19-capstone-projects/74-leaderboard-aggregation/) constrói a média, a taxa de vitória e os intervalos de bootstrap, e a [lição de avaliação e testes](../../../phases/11-llm-engineering/10-evaluation/) explica por que uma comparação pareada decide.
