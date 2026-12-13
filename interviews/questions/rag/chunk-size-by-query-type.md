---
id: chunk-size-by-query-type
title: Revise uma escolha de chunking antes do primeiro índice
card: rag
kind: tradeoff
level: 2
roles: [applied-ai-engineer, ai-data-engineer, forward-deployed-ai-engineer]
rounds: [design-review, ml-depth]
tags: [chunking, chunk-size, overlap, recall]
minutes: 10
lessons: [phases/05-nlp-foundations-to-advanced/23-chunking-strategies-rag, phases/11-llm-engineering/06-rag, phases/19-capstone-projects/64-chunking-strategies-advanced]
manuals: []
practice: []
cheatsheet: [rag]
related: [rag/overlap-measure-first, rag/take-home-stratified-eval]
updated: 2026-11-03
---

Uma equipe está prestes a indexar um novo corpus de documentos e pede para você revisar o chunker. Eles escolheram divisão semântica (semantic splitting), 1000 tokens por chunk e 20 por cento de overlap, porque um post de blog recomendou. O que você diz a eles?

## Short answer

Comece pelo tipo de pergunta, não por um post. Perguntas factuais pedem de 256 a 512 tokens, perguntas analíticas ou multi-hop de 512 a 1024, e perguntas de seção inteira de 1024 a 2048. Comece com divisão recursiva em 512 tokens e sem overlap, depois meça o recall at 5 em um conjunto de 50 queries antes de mexer em qualquer ajuste.

## Full answer

### Por que o tamanho segue a pergunta

Um chunk precisa ser grande o bastante para conter a resposta mais o seu contexto local, e pequeno o bastante para que o top k retorne a resposta e não ruído. Pequeno demais, de 64 a 128 tokens, e um chunk diz "aumentou 15% no último trimestre" sem sujeito. Grande demais, com 2048 tokens ou mais, e um chunk fala 10% sobre receita e 90% sobre quadro de funcionários, então o embedding dele aponta para lugar nenhum.

| Tipo de query | Tamanho do chunk |
|---|---|
| Factual | 256 a 512 tokens |
| Analítica ou multi-hop | 512 a 1024 tokens |
| Compreensão de seção inteira | 1024 a 2048 tokens |

### O que as medições mostram

- A divisão recursiva em 512 tokens venceu a divisão semântica por 69% a 54% no estudo de chunking.
- O overlap deu zero benefício mensurável no estudo de recuperação esparsa, e todo token sobreposto passa por embedding e armazenamento novamente, então o custo do índice cresce junto com o overlap.
- A qualidade da resposta cai bruscamente por volta de 2,500 tokens de contexto, então chunks maiores batem em um precipício.
- A divisão semântica sem um tamanho mínimo produz fragmentos de 40 tokens que prejudicam a recuperação.

### Escolha um padrão sem um benchmark

Três propriedades decidem o primeiro chunker: o tipo de documento, o comprimento dos parágrafos e se o formato carrega estrutura. Prosa sem estrutura recebe divisão recursiva. Markdown e docs de API recebem o divisor por cabeçalhos (header splitter). Código recebe um divisor ciente de sintaxe. Na dúvida, a divisão recursiva é a baseline única mais forte.

### Depois meça

Monte um conjunto de eval com 50 queries, estratificado por tipo de pergunta, e leia o recall at 5 para cada candidato. Limite todo chunker com um tamanho mínimo e um máximo. Nunca deixe um chunk cruzar dois documentos.

## Follow-ups

- **Level 2:** Por que o tamanho do chunk depende do tipo de pergunta? Expected: o chunk precisa conter a resposta com seu contexto e ainda ser pequeno o bastante para que o top k seja sobre a resposta e não sobre o ruído ao redor.
- **Level 2:** O corpus é documentação de API em markdown. O que você testa primeiro? Expected: o divisor estrutural por cabeçalhos, porque o formato carrega estrutura explícita; descarte ou mescle chunks que só têm cabeçalho.
- **Level 3:** Quais duas travas todo chunker precisa, seja qual for a estratégia? Expected: um tamanho mínimo e um máximo, porque chunks de 5 tokens ou de 5000 tokens quebram a recuperação.
- **Level 3:** Você troca o modelo de embedding depois. O que você roda novamente? Expected: a avaliação de chunking, porque o vencedor depende do corpus e do modelo, e a divisão semântica muda suas fronteiras quando o modelo muda.

## Wrong answers

- "Divisão semântica é melhor porque segue o significado." Ela perdeu para a divisão recursiva em 512 tokens no estudo medido, e cria fragmentos minúsculos a menos que você defina um piso.
- "Overlap é uma margem de segurança, mantenha-o." Os estudos mostraram que o overlap frequentemente não acrescenta nada, e adiciona custo de índice proporcional ao seu tamanho; justifique qualquer overlap com uma ablação.
- "Chunks maiores dão mais contexto ao modelo." A qualidade cai por volta de 2,500 tokens de contexto, e um chunk que cobre muitos tópicos dilui seu próprio embedding.

## Taught in

A lição [estratégias de chunking](../../../phases/05-nlp-foundations-to-advanced/23-chunking-strategies-rag/) traz a tabela de tamanhos e as medições, a lição [RAG](../../../phases/11-llm-engineering/06-rag/) explica as falhas de tamanho pequeno ou grande demais, e a lição [comparação de chunking](../../../phases/19-capstone-projects/64-chunking-strategies-advanced/) escolhe um padrão a partir de três propriedades.
