---
id: pick-encoder-or-decoder
title: Encoder, decoder ou ambos para três produtos
card: transformers
kind: tradeoff
level: 2
roles: [applied-ai-engineer, forward-deployed-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [system-design, ml-breadth]
tags: [encoder-only, decoder-only, encoder-decoder, cross-attention, pretraining-loss]
minutes: 8
lessons: [phases/07-transformers-deep-dive/05-full-transformer, phases/07-transformers-deep-dive/07-gpt-causal-language-modeling]
manuals: []
practice: []
cheatsheet: [bert-gpt-t5]
related: [transformers/causal-mask-minus-infinity]
updated: 2026-11-03
---

Três produtos chegam à sua mesa: um modelo de ranqueamento de busca sobre documentos, um assistente de código que escreve código e um sistema de fala para texto (speech-to-text). Qual formato de transformer você escolhe para cada um e o que a loss de pré-treinamento tem a ver com a escolha?

## Short answer

Encoder-only para ranqueamento e embeddings, decoder-only para geração e encoder-decoder quando a entrada é uma sequência fonte clara, como áudio para transcrever. Um encoder lê ambos os lados de cada posição e treina em previsão mascarada, o que gera representações fortes e nenhuma forma de gerar texto. Um decoder treina na previsão do próximo token atrás de uma máscara causal, então consegue gerar, e escala da forma mais limpa, razão pela qual venceu na linguagem. A loss decide se o modelo consegue sequer produzir texto.

## Full answer

### Os três esqueletos

| Necessidade | Formato | Por quê |
|---|---|---|
| Classificação, embeddings, resposta a perguntas sobre texto | Encoder-only | A atenção bidirecional enxerga toda a entrada de uma vez |
| Geração de texto, chat, código, raciocínio | Decoder-only | Máscara causal mais loss de próximo token; um passo de atenção e FFN por camada |
| Entrada estruturada para saída estruturada, tradução, reconhecimento de fala | Encoder-decoder | O encoder é dono da fonte; o decoder gera e a lê por cross-attention |

### A linha única que os separa

Um decoder prevê a probabilidade de cada token dados os tokens antes dele. Um encoder prevê um token mascarado dados os não mascarados. Mesmo bloco, mesma atenção, máscara diferente e alvo diferente. Apenas a primeira loss produz um modelo que consegue continuar uma sequência.

### Cross-attention

Um bloco decoder em um modelo encoder-decoder tem três subcamadas: self-attention mascarada, cross-attention e a FFN. Na cross-attention as queries vêm do decoder e as keys e os values vêm da saída do encoder. É o único lugar onde a informação flui da fonte para a saída. Um decoder puro a descarta.

### Por que decoder-only venceu na linguagem

Ele lida com compreensão e geração com uma única arquitetura, escala de forma limpa e o aprendizado em contexto permitiu que um modelo seguisse exemplos sem um head novo por tarefa. Encoder-decoder ainda é a melhor opção quando a entrada tem uma identidade fonte forte: uma forma de onda, uma frase em outro idioma, uma tabela para resumir.

### As três respostas

1. Ranqueamento: um encoder, ou um modelo de embedding construído sobre um, porque você precisa de uma representação do documento inteiro e de nenhuma geração.
2. Assistente de código: um decoder, porque o produto é geração e a loss causal é o que torna a geração possível.
3. Fala para texto: um encoder-decoder, porque o áudio é uma sequência fonte de um tipo próprio e o texto é uma sequência diferente.

## Follow-ups

- **Level 2:** Qual subcamada existe apenas no formato encoder-decoder? Expected: cross-attention, com queries do decoder e keys e values do encoder.
- **Level 3:** Por que um modelo decoder-only também consegue fazer tarefas de compreensão? Expected: o mesmo modelo de próximo token responde a uma pergunta continuando um prompt, e o aprendizado em contexto permite seguir exemplos sem um head específico da tarefa.
- **Level 3:** Quando você ainda escolheria encoder-decoder para uma tarefa de texto? Expected: quando a entrada é uma sequência fonte clara que a saída transforma, como tradução ou resumo de um documento fixo.
- **Level 4:** O time de ranqueamento quer reaproveitar o decoder que já serve em produção. Como? Expected: faça um prompt e leia os logits de um token de rótulo, ou anexe um head e faça fine-tuning; pese o custo contra um encoder que pontua documentos em um único passo.

## Wrong answers

- "Um modelo decoder-only não consegue classificar." Ele consegue, via prompt ou adicionando um head; a questão é que um encoder costuma ser mais barato para esse trabalho.
- "Um encoder gera texto um token por vez." Ele não tem loss causal e prevê posições mascaradas; não foi treinado para continuar uma sequência.
- "Todo bloco transformer tem cross-attention." Apenas os blocos decoder de um modelo encoder-decoder a possuem.

## Taught in

A [lição de transformer completo](../../../phases/07-transformers-deep-dive/05-full-transformer/) traz os três formatos e a tabela de escolha, e a [lição de modelagem de linguagem causal](../../../phases/07-transformers-deep-dive/07-gpt-causal-language-modeling/) contrasta as duas losses.
