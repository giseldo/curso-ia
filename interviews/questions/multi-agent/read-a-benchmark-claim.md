---
id: read-a-benchmark-claim
title: Analise um resultado de benchmark multiagente
card: multi-agent
kind: concept
level: 2
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer, ai-developer-relations-engineer]
rounds: [ml-breadth, screen]
tags: [benchmarks, contamination, baseline, cost-disclosure, topology]
minutes: 8
lessons: [phases/16-multi-agent-and-swarms/24-evaluation-coordination-benchmarks]
manuals: []
practice: []
cheatsheet: [agent-benchmarks, multi-agent]
related: [multi-agent/five-agents-and-a-vote]
updated: 2026-11-03
---

Um artigo relata que seu sistema multiagente de programação supera agentes únicos por uma margem ampla em um benchmark conhecido de engenharia de software. Sua equipe quer adotar a arquitetura. O que você pergunta antes de acreditar no número?

## Short answer

Pergunte qual benchmark e qual split, se o benchmark foi lançado depois da data de corte de treinamento do modelo, qual foi a linha de base de comparação, quantas execuções foram rodadas, quantos tipos de tarefa foram cobertos e quanto o resultado custou em tokens e tempo de relógio. O split é o que mais importa: modelos de fronteira pontuam cerca de 23 por cento no split não contaminado desse benchmark contra mais de 70 por cento no split antigo, então um número sem o seu split não diz nada.

## Full answer

### O checklist

| Pergunta | Por que importa |
|---|---|
| Qual benchmark, qual split | O split mais novo foi construído para resistir a contaminação, e as pontuações diferem por um fator de três entre splits |
| Contaminação | Um benchmark lançado antes da data de corte do modelo pode ter vazado para o treinamento, então a pontuação pode estar inflada |
| Linha de base | Contra uma linha de base de agente único, aleatório e trabalhos multiagente anteriores, não contra uma versão não ajustada do mesmo sistema |
| Significância | Número de execuções e intervalo de confiança, porque modelos de fronteira têm alta variância e execuções únicas enganam |
| Diversidade de tarefas | Uma tarefa ou várias, porque produção exige generalização |
| Divulgação de custo | Tokens por tarefa e tempo de relógio, porque um resultado forte a 20 vezes o custo é uma decisão de negócio |

### O que os outros benchmarks ensinam

A referência examina cinco categorias de benchmarks, e duas delas são alertas. Em um benchmark de coordenação multimodal com informação assimétrica, modelos de fronteira têm dificuldade para bater uma linha de base aleatória. Em um benchmark médico com quatro categorias de tarefas, sistemas multiagente não dominaram um único modelo na maioria das categorias; a decomposição ajudou onde subtarefas eram separáveis e prejudicou onde o custo de coordenação superou o ganho de especialização. Um benchmark de topologia descobriu que grafo é melhor para pesquisa, cadeia para programação passo a passo, estrela para trabalho factual rápido e uma taxa de coordenação acima de cerca de 4 agentes; planejamento cognitivo adicionou cerca de 3 por cento de conclusão de marcos.

### O que o número do enunciado pode significar

Se estiver no split não contaminado, o scaffolding de equipe de agentes produziu um delta mensurável lá, na faixa de 30 a 40 pontos, e esse é um dos argumentos empíricos mais fortes para coordenação. Se estiver no split mais antigo, o resultado não é mais evidência de capacidade.

### O que nenhum benchmark mede bem

Coordenação de longo horizonte ao longo de dias, resiliência a um agente malicioso, deriva em produção e desempenho normalizado pelo custo. Para o eixo que importa para você, construa um benchmark interno a partir da sua distribuição de produção, inclua uma linha de base aleatória em toda comparação, reporte custo ao lado de acurácia e reconstrua-o trimestralmente.

## Follow-ups

- **Level 2:** Por que comparar um sistema de coordenação contra chute aleatório? Expected: se o sistema não consegue bater o aleatório por uma margem ampla, a tarefa pode estar mal formulada, como mostraram os resultados de coordenação multimodal.
- **Level 2:** O que a conclusão de marcos mede que o sucesso final não mede? Expected: progresso parcial, para que um sistema que chega quase lá seja distinguido de um que falha logo no início.
- **Level 3:** Como você verifica contaminação por conta própria? Expected: compare a data de lançamento do benchmark com a data de corte de treinamento do modelo e reserve uma fatia de tarefas fora de qualquer conjunto de ajuste nas suas próprias avaliações.
- **Level 3:** A pontuação do artigo é reportada sem uma fonte primária do fornecedor do modelo. Como você a trata? Expected: como preliminar, e você não toma uma decisão de produção com base nela até que uma execução independente a reproduza.

## Wrong answers

- "Uma margem ampla em um benchmark conhecido já basta para adotar." Sem o split, a linha de base, as execuções e o custo, a margem é uma manchete, não uma evidência.
- "Multiagente sempre ajuda em tarefas de programação." Os resultados médicos e multimodais mostram domínios em que não ajudou, e o ganho em programação depende do split e do scaffolding.
- "Nosso benchmark interno é menos rigoroso que um público." Um benchmark público informa, e apenas um interno reflete a sua distribuição de produção e as suas restrições de custo.

## Taught in

A [lição de avaliação e benchmarks de coordenação](../../../phases/16-multi-agent-and-swarms/24-evaluation-coordination-benchmarks/) lista as cinco famílias de benchmarks e o checklist de análise crítica.
