---
id: refuse-when-confidence-is-low
title: Deixe o assistente dizer que não sabe
card: rag
kind: design
level: 3
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [refusal, hallucination, citations, threshold]
minutes: 10
lessons: [phases/19-capstone-projects/69-end-to-end-rag-system, phases/05-nlp-foundations-to-advanced/13-question-answering, phases/19-capstone-projects/08-production-rag-chatbot, phases/19-capstone-projects/66-reranker-cross-encoder]
manuals: []
practice: []
cheatsheet: [rag-production]
related: [rag/design-rag-over-company-docs, rag/faithfulness-vs-relevance]
updated: 2026-11-03
---

Seu assistente de documentos responde a toda pergunta, incluindo as que o corpus não cobre, e as respostas inventadas são as que os usuários lembram. Projete o caminho que permite ao sistema dizer que não sabe, e diga como você mede se esse caminho funciona.

## Short answer

Registre o score de rank-1 do reranker para toda query e recuse quando ele cair abaixo de um limiar específico do corpus, em vez de entregar chunks fracos ao gerador. Instrua o gerador a responder apenas a partir dos trechos, citar cada afirmação e dizer que não sabe quando os trechos não responderem. Meça a calibração de recusa: em perguntas cuja resposta não está no repositório, conte com que frequência o sistema recusa e acompanhe a taxa de falsa confiança.

## Full answer

### Gate 1: antes da geração

A lição do reranker acompanha a pontuação do primeiro colocado do cross-encoder. Uma query cujo score máximo fica abaixo de um limiar específico do corpus é um acerto fora do domínio, e a lição ponta a ponta recusa nela: o gerador retorna o texto de recusa sem citação. O capstone de produção chama isso de modo incerto e mede a queda na falsa confiança. A lição de question answering começa mais simples, com um limiar na similaridade máxima da recuperação, e o ajusta em um conjunto retido (held-out).

### Gate 2: dentro da geração

O prompt diz ao modelo para usar apenas os trechos, citar cada afirmação com sua âncora e dizer que não sabe quando os trechos não respondem. A lição de question answering mediu que a instrução explícita de ancoragem e recusa reduz alucinação de 40 a 60 por cento frente a um prompt ingênuo.

### Gate 3: após a geração

Faça o parse da resposta e verifique cada afirmação contra a passagem que sua âncora cita. Uma afirmação sem âncora, ou com uma âncora cuja passagem não declara a afirmação, é descartada ou enviada de volta para nova geração. Uma resposta que passou pelo gate de score não consegue então entregar uma afirmação que a passagem citada não sustenta.

### Como medir

- **Calibração de recusa.** Em um conjunto de perguntas sem resposta no repositório, a fatia que o sistema recusa.
- **Taxa de falsa confiança.** A fatia dessas perguntas que recebeu uma resposta mesmo assim.
- **Taxa de recusa errada.** Em perguntas dentro do corpus, a fatia recusada. Um limiar alto demais falha aqui.

Ajuste o limiar no conjunto retido, nunca com base em casos isolados de produção, e recalibre quando o embedder, o reranker ou o corpus mudar.

## Follow-ups

- **Level 3:** De onde vem o limiar? Expected: da distribuição de scores de rank-1 em um conjunto retido com perguntas conhecidas de dentro e de fora do corpus; ele é específico do corpus.
- **Level 3:** O que o prompt do gerador precisa além de "use apenas o contexto"? Expected: citar cada afirmação com sua âncora e dizer que não sabe quando os trechos não respondem; a instrução explícita cortou alucinação de 40 a 60 por cento na lição de question answering.
- **Level 4:** Recusas em excesso também são uma falha. Como você equilibra? Expected: acompanhe a taxa de falsa confiança em perguntas fora do corpus ao lado da taxa de recusa errada em perguntas dentro do corpus, e mova o limiar no conjunto retido.
- **Level 4:** Como o pós-filtro de citação trabalha junto com o gate de recusa? Expected: cada afirmação é verificada contra a passagem que sua âncora cita, e uma afirmação sem âncora ou com passagem que não a declara é descartada ou reperguntada, para que uma resposta fraca que passou no gate de score não entregue uma afirmação sem suporte.

## Wrong answers

- "Diga ao modelo para ter cuidado." Uma instrução não consegue ver os scores de recuperação; o primeiro gate pertence a antes da geração.
- "Recuse quando a recuperação retornar menos de k chunks." Uma contagem não é confiança; chunks fracos ainda preenchem k vagas.
- "Defina o limiar uma única vez a partir do fixture." Ele é específico do corpus e muda quando o embedder, o reranker ou o corpus muda.

## Taught in

A lição [RAG ponta a ponta](../../../phases/19-capstone-projects/69-end-to-end-rag-system/) constrói o caminho de recusa e o gerador citado, a lição [question answering](../../../phases/05-nlp-foundations-to-advanced/13-question-answering/) define calibração de recusa, o capstone [RAG em produção](../../../phases/19-capstone-projects/08-production-rag-chatbot/) adiciona o modo incerto, e a lição [cross-encoder](../../../phases/19-capstone-projects/66-reranker-cross-encoder/) registra o score de rank-1.
