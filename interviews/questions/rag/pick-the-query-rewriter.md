---
id: pick-the-query-rewriter
title: Qual reescritor de query serve para pergunta de dois temas
card: rag
kind: tradeoff
level: 2
roles: [applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [ml-depth, system-design]
tags: [query-rewriting, hyde, multi-query, decomposition]
minutes: 9
lessons: [phases/19-capstone-projects/67-query-rewriting-hyde, phases/11-llm-engineering/07-advanced-rag]
manuals: []
practice: []
cheatsheet: [rag-production]
related: [rag/hyde-invents-a-symbol]
updated: 2026-11-03
---

Seu pipeline oferece três reescritores de query: gerar um trecho hipotético e buscar com ele, escrever várias paráfrases e mesclar, ou decompor em subperguntas e mesclar. Um usuário pergunta "o que nosso time faz quando uploads falham e o orçamento acabou?" Qual reescritor serve, e quando cada um dos outros dois seria a escolha certa?

## Short answer

Divida a pergunta, porque ela une dois tópicos com uma conjunção, uma falha de upload e um orçamento esgotado, e nenhum chunk único guarda ambos. A resposta hipotética serve para uma pergunta cheia de jargão cujas palavras não batem com o vocabulário do corpus. Paráfrases servem para uma pergunta curta que poderia ser feita de muitas maneiras igualmente boas.

## Full answer

### Os três, lado a lado

| Reescritor | O que faz | Vence quando | Perde quando |
|---|---|---|---|
| Resposta hipotética | o modelo escreve uma passagem na voz do corpus; seu embedding substitui o vetor da query | a query e o corpus usam palavras diferentes | o modelo inventa um identificador que não está no índice |
| Paráfrases | o modelo escreve N reescritas; recupera cada uma; mescla as listas por fusão de rank | qualquer um de vários fraseados teria perguntado melhor | as reescritas todas convergem, então a mesclagem equivale a uma busca |
| Subperguntas | o modelo divide a pergunta; recupera cada parte; mescla | a pergunta tem conjunções ou dois tópicos não relacionados | a pergunta é atômica e é dividida mesmo assim |

### Custos

Cada reescritor adiciona uma chamada de modelo antes da recuperação, e a lição de RAG avançado coloca a resposta hipotética entre 500 e 2000 ms extras. As recuperações após a chamada rodam em paralelo, então a chamada do modelo é o piso. Faça cache da saída do reescritor por um hash da query, porque muitas queries se repetem.

### Travas de segurança

- Limite a passagem hipotética a duas ou três frases; passagens mais longas juntam ruído, mais curtas perdem o sinal lexical.
- Adicione uma instrução explícita de diversidade ao prompt de paráfrases e descarte quase-duplicatas por sobreposição de Jaccard.
- Verifique se as subperguntas são distintas antes do fan-out, para que uma pergunta atômica retorne inalterada.

### Escolhendo por query

A lição ponta a ponta escolhe uma estratégia a partir de heurísticas de comprimento da query, conjunções e proporção de jargão. A outra opção é rodar os três em paralelo e fundir os três conjuntos de resultados; o custo é de três chamadas de modelo e uma fusão.

## Follow-ups

- **Level 2:** Quanto um reescritor custa em latência? Expected: uma chamada de modelo antes da recuperação, de 500 a 2000 ms para uma resposta hipotética na lição de RAG avançado, com as recuperações depois dela em paralelo.
- **Level 2:** As paráfrases voltam quase idênticas. O que acontece e o que você muda? Expected: a lista mesclada equivale a uma única recuperação; adicione uma instrução de diversidade e descarte quase-duplicatas por sobreposição de Jaccard.
- **Level 3:** O divisor transforma uma pergunta atômica em três partes. Qual é o dano e qual é a trava? Expected: o mesmo documento volta três vezes em um rank pior e a mesclagem piora; teste se as partes são distintas antes do fan-out.
- **Level 3:** Como o sistema ponta a ponta escolhe sem um humano? Expected: heurísticas sobre comprimento, conjunções e proporção de jargão, ou rodar todos os três e fundir.

## Wrong answers

- "Sempre escreva a resposta hipotética, ela é a mais forte." Ela preenche uma lacuna de vocabulário e não faz nada para uma pergunta de dois tópicos; um identificador inventado também pode prejudicar o lado lexical.
- "Um reescritor conserta um retriever fraco." Ele apenas move a query para mais perto da voz do corpus; um chunker que cortou a resposta continua perdendo.
- "Divida toda query em subperguntas." Perguntas atômicas são divididas em excesso e voltam piores que a original.

## Taught in

A lição [reescrita de queries](../../../phases/19-capstone-projects/67-query-rewriting-hyde/) constrói os três reescritores e seus modos de falha, e a lição [RAG avançado](../../../phases/11-llm-engineering/07-advanced-rag/) traz o custo de latência.
