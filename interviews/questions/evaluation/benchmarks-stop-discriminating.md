---
id: benchmarks-stop-discriminating
title: Dois pontos em um benchmark saturado
card: evaluation
kind: concept
level: 1
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, forward-deployed-ai-engineer, ai-developer-relations-engineer]
rounds: [screen, ml-breadth, customer]
tags: [benchmarks, contamination, saturation, model-selection]
minutes: 6
lessons: [phases/10-llms-from-scratch/10-evaluation]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/benchmark-jump-capability-or-leak]
updated: 2026-11-03
---

Um fornecedor mostra que o novo modelo dele pontua 89 por cento em um benchmark público de múltipla escolha e o modelo que você usa hoje pontua 87. Ele afirma que a diferença prova que o modelo novo é mais inteligente. Por que você não está convencido e o que você pede no lugar?

## Short answer

Benchmarks públicos param de distinguir modelos quando todo modelo de fronteira fica em uma faixa estreita perto do topo. Três mecanismos causam isso: dados de treino que contêm o teste, misturas de treino ajustadas ao formato do teste e saturação, em que as perguntas restantes são ambíguas ou mal rotuladas. Uma diferença de dois pontos nessa faixa é ruído ou memorização. Peça uma execução na sua tarefa com os seus dados.

## Full answer

### A compressão

O benchmark da lição tem 15,908 perguntas em 57 disciplinas. Em três anos os modelos de fronteira se comprimiam em uma faixa de 3 pontos no topo. Um modelo que pontuou 88.7 por cento nele não conseguia contar as letras de uma palavra curta, uma tarefa que não exige conhecimento de mundo. A pontuação mede o benchmark, não o trabalho.

### Três mecanismos

1. **Contaminação de dados.** Corpora de treino raspam a web, e as perguntas vivem na web. Ninguém precisa trapacear para que as respostas acabem no treino.
2. **Ensinar para a prova.** Laboratórios ajustam a mistura de treino para o formato. Em uma prova de múltipla escolha com 4 alternativas, um modelo que aprende a distribuição das respostas ganha pontos sem saber as respostas.
3. **Saturação.** Quando todo modelo pontua de 85 a 90 por cento, os 10 a 15 por cento restantes de perguntas costumam ser ambíguos, mal rotulados ou obscuros. Subir de 87 para 89 pode significar mais duas perguntas memorizadas.

### O que pedir

- Uma eval customizada na sua tarefa: pelo menos 50 casos para um protótipo e 200 ou mais para uma decisão de produção, com casos extremos e entradas adversariais.
- Resultados por categoria, não um único agregado.
- Uma verificação de contaminação: buscar no corpus de treino as perguntas da eval e paráfrases próximas.

Benchmarks ainda ajudam na seleção inicial de modelos. A decisão final precisa da sua eval.

## Follow-ups

- **Level 1:** Cite as três categorias de avaliação. Expected: benchmarks públicos, evals customizadas nos seus próprios dados e avaliações humanas.
- **Level 2:** Um modelo não sabe uma resposta. Como o formato da prova ainda o ajuda? Expected: a prova tem quatro opções com uma distribuição de respostas quase uniforme, então conhecer o formato por si só aumenta a pontuação.
- **Level 2:** Para que os benchmarks ainda servem? Expected: seleção inicial aproximada de modelos antes de você construir uma eval customizada.
- **Level 3:** Como você testaria se um benchmark vazou para o treino? Expected: buscaria no corpus de treino as perguntas da eval e paráfrases próximas, e relataria a parcela que aparece.

## Wrong answers

- "Dois pontos em um benchmark padrão é uma diferença real." No topo de um benchmark saturado as perguntas restantes costumam ser ambíguas ou obscuras, então dois pontos podem ser duas perguntas memorizadas.
- "Laboratórios trapaceiam treinando no teste." A raspagem em escala web puxa as perguntas sem intenção; o efeito é o mesmo, e a correção é uma auditoria de contaminação, não uma acusação.
- "Use o benchmark de código no lugar." Um benchmark de completar funções com 164 problemas cobre geração isolada de funções e não diz nada sobre depuração ou refatoração entre arquivos.

## Taught in

A [lição de avaliação na fase de LLMs do zero](../../../phases/10-llms-from-scratch/10-evaluation/) explica contaminação, ensinar para a prova e saturação.
