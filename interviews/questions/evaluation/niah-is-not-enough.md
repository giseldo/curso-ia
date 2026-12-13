---
id: niah-is-not-enough
title: Teste perfeito da agulha em um contrato longo
card: evaluation
kind: concept
level: 2
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, forward-deployed-ai-engineer]
rounds: [ml-breadth, system-design]
tags: [long-context, niah, ruler, effective-context]
minutes: 8
lessons: [phases/05-nlp-foundations-to-advanced/28-long-context-evaluation]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/effective-context-spec-sheet]
updated: 2026-11-03
---

Um model card anuncia uma janela de contexto de um milhão de tokens e pontuação perfeita em um teste de agulha no palheiro nesse comprimento. Seu produto pede ao modelo que concilie valores que aparecem em vários pontos de um contrato longo. O card responde à sua pergunta, e o que você mede no lugar?

## Short answer

Não. Um teste de agulha única mede a recuperação de um fato plantado, e modelos de fronteira saturam esse teste. Sua tarefa é agregação multi-hop, que degrada fortemente após cerca de 128k tokens na maioria dos modelos. Rode um teste multi-hop no seu comprimento alvo e relate dois números: o comprimento efetivo de recuperação e o comprimento efetivo de raciocínio.

## Full answer

### O que o teste da agulha mede

Coloque um fato em uma profundidade controlada dentro de texto de preenchimento e pergunte por ele. Varra profundidade e comprimento. É a linha de base, e é necessária, mas não suficiente. Sucesso com uma única agulha não prevê sucesso com múltiplas agulhas, e nenhum dos dois prevê raciocínio sobre fatos dispersos, que é a primeira tarefa a falhar.

### O que os benchmarks mais difíceis adicionam

- Uma suíte multitarefa com 13 tipos de tarefa entre recuperação, rastreamento multi-hop, agregação e perguntas e respostas. Em sua primeira versão, apenas metade de 17 modelos que afirmavam 32k de contexto manteve a qualidade em 32k.
- Um teste de correferência em múltiplas rodadas com 8, 24 ou 100 agulhas, que mostra quantos fatos um modelo consegue segurar ao mesmo tempo. Em um modelo anunciado com 10M de tokens, a variante de 8 agulhas caiu para 26.3 por cento em 1M de tokens.
- Agulhas não lexicais que não compartilham palavras com a consulta, de modo que a recuperação exija um passo de raciocínio.

### Os dois números para a sua ficha técnica

1. **Comprimento efetivo de recuperação**: o maior contexto em que o teste da agulha ainda passa em um limiar como 90 por cento.
2. **Comprimento efetivo de raciocínio**: o maior contexto em que uma tarefa multi-hop ou de agregação passa em um limiar como 70 por cento. Ele costuma ser de 25 a 50 por cento da janela anunciada.

### Monte o teste para o seu contrato

Plante três atribuições encadeadas no preenchimento, como um valor, um segundo valor definido a partir do primeiro e um terceiro definido a partir do segundo, e peça o último. Teste profundidades 0, 0.25, 0.5, 0.75 e 1.0 em cada comprimento. Use agulhas que não compartilhem palavras-chave com o preenchimento. Registre o tempo até o primeiro token em toda execução; um prompt de um milhão de tokens pode levar de 30 a 120 segundos no prefill.

## Follow-ups

- **Level 2:** Por que passar com uma agulha não prevê passar com três agulhas? Expected: vários fatos exigem atenção em várias posições ao mesmo tempo; o teste de múltiplas agulhas mede malabarismo, não recuperação.
- **Level 2:** Quais profundidades você testa? Expected: 0, 0.25, 0.5, 0.75 e 1.0, porque modelos dão menos atenção ao meio da entrada.
- **Level 3:** O fato plantado usa as mesmas palavras que o texto ao redor. O que dá errado? Expected: a recuperação vira correspondência lexical trivial; use uma agulha sem sobreposição literal.
- **Level 3:** O que você mede junto com a acurácia no comprimento alvo? Expected: tempo até o primeiro token e custo por consulta; um prompt de um milhão de tokens pode levar de 30 a 120 segundos no prefill.

## Wrong answers

- "A pontuação do fornecedor é evidência independente." Fornecedores publicam as próprias pontuações; rode novamente na sua tarefa e no seu comprimento.
- "Passar em um milhão significa passar em qualquer comprimento menor e em qualquer tarefa." Relate a curva por tipo de tarefa; um agregado esconde grandes diferenças no nível das tarefas.
- "Teste apenas a profundidade do meio." Muitas implementações fazem isso; o meio é onde os modelos dão menos atenção, então teste cinco profundidades.

## Taught in

A [lição de avaliação de contexto longo](../../../phases/05-nlp-foundations-to-advanced/28-long-context-evaluation/) nomeia os benchmarks e os dois números para uma ficha técnica.
