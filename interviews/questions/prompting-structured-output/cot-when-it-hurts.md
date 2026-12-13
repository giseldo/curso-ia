---
id: cot-when-it-hurts
title: Onde prompting passo a passo ajuda e onde ele custa
card: prompting-structured-output
kind: concept
level: 1
roles: [applied-ai-engineer, agentic-ai-engineer, ai-developer-relations-engineer]
rounds: [screen, ml-breadth]
tags: [chain-of-thought, reasoning, latency, cost]
minutes: 7
lessons: [phases/11-llm-engineering/02-few-shot-cot]
manuals: []
practice: []
cheatsheet: [prompt-engineering]
related: [prompting-structured-output/self-consistency-at-temperature-zero, prompting-structured-output/few-shot-example-count]
updated: 2026-11-03
---

Sua equipe adiciona "pense passo a passo" em todos os prompts do produto, incluindo um classificador de alto volume e as chamadas para um modelo de raciocínio. Onde isso ajuda, onde atrapalha e por quê?

## Short answer

Ajuda em problemas multi-etapas, onde cada token de raciocínio vira contexto para o próximo e o modelo computa o caminho até a resposta. Atrapalha em recuperação simples e classificação de passo único, onde adiciona de 50 a 200 tokens de raciocínio por query sem ganho, e em modelos de raciocínio, que já rodam uma cadeia de pensamento internamente e podem piorar com a instrução extra. Escolha a técnica por tarefa a partir do requisito de acurácia, do orçamento de latência e do custo.

## Full answer

### Por que funciona

Um transformer sem uma cadeia visível precisa comprimir todo o raciocínio no estado oculto de um único forward pass. Com a cadeia, os passos intermediários são tokens, e cada token estende o contexto para o próximo. No benchmark de matemática escolar, a lição mostra um modelo subindo de 78 por cento zero-shot para 91 por cento só com a frase e para 95 por cento com exemplos resolvidos.

### Onde não se paga

- **Recuperação factual simples e classificação de passo único.** Não há nada para raciocinar, e a cadeia é puro overhead.
- **Tarefas de alto throughput e baixa complexidade.** Os 50 a 200 tokens extras em cada chamada viram custo e latência.
- **Modelos de raciocínio.** Eles rodam a cadeia internamente antes de responder; a instrução é redundante e às vezes contraproducente.
- **Problemas de busca ampla.** No quebra-cabeça aritmético da lição, prompting padrão resolveu 7.3 por cento dos casos, uma cadeia única resolveu 4.0 por cento e uma busca em árvore sobre ramificações resolveu 74 por cento.

### Escolha por tarefa

| Técnica | Chamadas | Overhead de tokens | Serve para |
|---|---|---|---|
| Zero-shot | 1 | nenhum | tarefas simples |
| Few-shot | 1 | 200 a 500 tokens | correspondência de formato |
| Cadeia zero-shot | 1 | 50 a 200 tokens | um ganho rápido de raciocínio |
| Cadeia few-shot | 1 | 300 a 600 tokens | a melhor chamada única |
| Autoconsistência com 5 amostras | 5 | cinco vezes os tokens | raciocínio de alto risco |

## Follow-ups

- **Level 1:** Por que escrever os passos aumenta a acurácia? Expected: cada token de raciocínio vira contexto para o próximo token, então o modelo computa a resposta em etapas em vez de um único passe.
- **Level 2:** O que o classificador paga pela frase extra? Expected: de 50 a 200 tokens de raciocínio por query, o que em volume é custo e latência sem ganho de acurácia.
- **Level 2:** Por que deixar a frase de fora para um modelo de raciocínio? Expected: ele já roda sua cadeia internamente antes da resposta, então a instrução é redundante e às vezes contraproducente.
- **Level 3:** Existe alguma tarefa em que uma cadeia única é pior do que uma resposta direta? Expected: sim, o quebra-cabeça de busca da lição, em que a cadeia resolveu menos casos do que o prompting padrão e uma busca em árvore resolveu a maioria.

## Wrong answers

- "Nunca atrapalha, no pior caso é neutro." Custa tokens em toda chamada, e reduziu a acurácia no quebra-cabeça de busca ampla e em modelos de raciocínio.
- "Few-shot e chain of thought são a mesma coisa." Few-shot mostra exemplos; chain of thought mostra raciocínio; os dois se combinam em few-shot chain of thought.
- "Sempre rode em temperatura zero." Uma cadeia única em zero funciona, mas amostrar várias cadeias para votação precisa de temperatura acima de zero, ou toda amostra sai idêntica.

## Taught in

A lição [few-shot e chain-of-thought](../../../phases/11-llm-engineering/02-few-shot-cot/) traz o mecanismo, a tabela de benchmarks, os casos em que a cadeia atrapalha e a comparação de técnicas.
