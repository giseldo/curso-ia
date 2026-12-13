---
id: pick-the-eval-method
title: Métrica de sobreposição, modelo juiz ou revisão humana
card: evaluation
kind: tradeoff
level: 1
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, forward-deployed-ai-engineer]
rounds: [screen, ml-breadth]
tags: [llm-as-judge, rouge, human-eval, cost]
minutes: 6
lessons: [phases/11-llm-engineering/10-evaluation]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/judge-calibration-before-trust]
updated: 2026-11-03
---

Você pode pontuar um recurso de resumo de três formas: sobreposição de n-gramas contra uma referência, um modelo forte que avalia com uma rubrica ou especialistas humanos. A equipe tem uma tarde e um orçamento pequeno. Como decidir qual usar e para quê?

## Short answer

Use os três, cada um para um trabalho diferente. Métricas de sobreposição são gratuitas e instantâneas, mas concordam com pessoas apenas 40 a 60 por cento do tempo, então servem como baseline e teste de fumaça. Um modelo juiz custa alguns dólares por mil casos e concorda 82 a 88 por cento com pessoas em uma rubrica bem ancorada, então é o avaliador padrão. Pessoas são a verdade de base, então gaste-as calibrando o juiz e em casos extremos, não em cada commit.

## Full answer

### A troca

| Método | Velocidade | Custo por mil | Acordo com avaliadores | Uso |
|---|---|---|---|---|
| BLEU ou ROUGE | menos de um segundo | nada | 40 a 60 por cento | baselines, testes de fumaça |
| Similaridade de embeddings | cerca de 30 segundos | nada | 55 a 70 por cento | triagem |
| Modelo juiz, nível pequeno | cerca de 3 minutos | cerca de 8 dólares | 82 a 86 por cento | juiz padrão de CI |
| Modelo juiz, nível grande | cerca de 5 minutos | cerca de 25 dólares | 85 a 88 por cento | alto risco, segurança |
| Especialista humano | cerca de 2 horas | cerca de 500 dólares | verdade de base | calibração, política |

### Por que cada um permanece

Métricas de sobreposição perdem o significado. Duas respostas sem palavras em comum podem estar ambas certas, e uma resposta com ROUGE alto pode estar errada no contexto. Elas permanecem porque não custam nada, rodam em segundos e não sofrem drift quando um modelo juiz muda.

O juiz captura relevância, correção, utilidade e segurança. Ele permanece como o motor principal porque escala. Ele precisa de uma rubrica com níveis ancorados e uma execução de calibração contra rótulos humanos antes que seu número signifique algo.

A revisão humana é lenta e cara. Ela permanece porque é a única verdade de base. Reserve-a para calibrar as pontuações automatizadas e para os casos que o juiz não consegue resolver.

### Para a tarde

Rode a métrica lexical em tudo para pegar quebras grosseiras. Rode o juiz no conjunto ouro com os quatro critérios. Peça a duas pessoas que rotulem uma fatia pequena e compare com o juiz antes que alguém leia a média.

## Follow-ups

- **Level 1:** O que o ROUGE mede? Expected: revocação de n-gramas da referência, criado para resumo.
- **Level 2:** Por que manter a sobreposição de n-gramas depois que você tem um juiz? Expected: ela é gratuita e rápida, pega regressões grosseiras em segundos e não se move quando o modelo juiz muda.
- **Level 2:** Quando um juiz não é suficiente? Expected: decisões de alto risco ou de política, e sempre que o juiz não tiver sido calibrado contra rótulos humanos nesta tarefa.
- **Level 3:** A lição diz que o juiz precisa ser pelo menos tão capaz quanto o modelo que ele avalia. Por quê? Expected: um juiz fraco dá notas ruidosas e inconsistentes e não consegue enxergar os erros que um modelo mais forte comete.

## Wrong answers

- "Pessoas são o padrão ouro, então avalie tudo à mão." A revisão humana leva horas e custa cerca de 500 dólares por mil casos, então não pode rodar em toda mudança.
- "Métricas de sobreposição são inúteis para geração." Elas pegam regressões grosseiras e não custam nada; elas apenas não enxergam significado.
- "Escolha uma métrica e otimize-a." Otimizar apenas correção gera respostas secas que ninguém consegue usar; pontue vários critérios.

## Taught in

A [lição de avaliação e testes](../../../phases/11-llm-engineering/10-evaluation/) compara os três métodos por velocidade, custo e concordância com pessoas.
