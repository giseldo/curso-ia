---
id: overlap-measure-first
title: Resolva uma discussão sobre overlap de chunks com ablação
card: rag
kind: tradeoff
level: 2
roles: [applied-ai-engineer, ai-data-engineer]
rounds: [design-review, ml-depth]
tags: [chunking, overlap, index-cost, ablation]
minutes: 8
lessons: [phases/05-nlp-foundations-to-advanced/23-chunking-strategies-rag, phases/11-llm-engineering/06-rag]
manuals: []
practice: []
cheatsheet: [rag]
related: [rag/chunk-size-by-query-type]
updated: 2026-11-03
---

Seu chunker mantém um overlap de 100 tokens entre chunks vizinhos. Após a última atualização do corpus, o tamanho do índice e a conta de embeddings subiram, e um colega diz que o overlap precisa ficar porque protege frases que uma fronteira cortaria ao meio. Como você resolve isso?

## Short answer

Resolva com uma ablação, não com uma opinião. Rode a mesma avaliação de recall at 5 com o overlap em zero e no valor atual em um conjunto estratificado de queries, e mantenha o overlap apenas se o número se mover. Os estudos recentes descobriram que o overlap frequentemente não traz nenhum benefício mensurável, enquanto adiciona custo de índice proporcional ao seu tamanho.

## Full answer

### De onde veio o overlap

A baseline de janela fixa corta a cada N tokens sem respeitar frases. A lição de RAG mostra o layout clássico: chunks de 512 tokens com um overlap de 50 tokens, então o chunk 1 guarda os tokens 0 a 511 e o chunk 2 guarda os tokens 462 a 973. A cauda repetida garante que uma frase cortada em um ponto infeliz apareça inteira em algum lugar.

### Por que importa menos agora

Um splitter recursivo tenta a quebra de parágrafo primeiro, depois a quebra de linha, depois o fim de frase, depois o espaço. Suas fronteiras caem em quebras naturais, então o problema que o overlap resolvia quase desaparece. A lição de chunking lista o overlap como cargo cult: os estudos de 2026 encontraram zero benefício mensurável no caso medido, e cada token sobreposto passa por embedding e armazenamento duas vezes.

### O teste

1. Mantenha o chunker, o embedder e o conjunto de queries fixos.
2. Rode divisão recursiva em 512 tokens com overlap zero e com o overlap atual.
3. Compare recall at 5 por fatia de query, e compare a contagem de chunks.
4. Mantenha o overlap apenas onde uma fatia mostrar ganho real, e registre a ablação ao lado da configuração.

A skill de chunker na lição define o overlap como zero por padrão e recusa qualquer overlap acima de 20 por cento sem uma ablação que mostre que ele ajuda.

## Follow-ups

- **Level 2:** Por que o splitter de janela fixa precisava de overlap? Expected: ele corta em uma contagem fixa seja qual for o texto, então uma fronteira pode dividir uma frase; a cauda repetida coloca essa frase inteira no próximo chunk.
- **Level 2:** O que um splitter recursivo faz no lugar? Expected: ele divide nos separadores de parágrafo, linha e frase em sequência, para que as fronteiras caiam em quebras naturais.
- **Level 3:** Qual regra a skill de chunker aplica ao overlap? Expected: padrão zero, e recusar qualquer overlap acima de 20 por cento sem uma ablação.
- **Level 3:** A ablação mostra ganho em apenas um tipo de documento. O que você coloca em produção? Expected: overlap apenas para esse tipo, com a ablação registrada, e uma nova execução quando o corpus ou o embedder mudar.

## Wrong answers

- "Overlap é de graça, embeddings são baratos." Todo token sobreposto passa por embedding e armazenamento duas vezes, então o custo do índice cresce na proporção do overlap.
- "Um post de blog recomenda 20 por cento de overlap." Os estudos não encontraram benefício mensurável no caso medido; a resposta depende do seu corpus, então meça nele.
- "Remova em tudo, sem precisar testar." A ablação é barata e o resultado depende do corpus; uma fatia com perdas reais de fronteira apareceria nela.

## Taught in

A lição [estratégias de chunking](../../../phases/05-nlp-foundations-to-advanced/23-chunking-strategies-rag/) relata os estudos sobre overlap e define a regra da skill, e a lição [RAG](../../../phases/11-llm-engineering/06-rag/) mostra o layout de janela fixa para o qual o overlap foi criado.
