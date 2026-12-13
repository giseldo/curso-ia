---
id: recall-at-k-first
title: A primeira métrica a ler após uma resposta errada
card: rag
kind: concept
level: 1
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, ai-data-engineer]
rounds: [screen, ml-breadth]
tags: [rag-eval, recall, precision, qrels]
minutes: 6
lessons: [phases/19-capstone-projects/68-rag-eval-precision-recall, phases/05-nlp-foundations-to-advanced/13-question-answering]
manuals: []
practice: []
cheatsheet: [llm-evaluation, rag-production]
related: [rag/diagnose-from-the-metric-table, rag/rag-or-fine-tune]
updated: 2026-11-03
---

Um usuário relata que o assistente de documentos deu uma resposta errada. O pipeline tem um chunker, um retriever, um reranker e um gerador. Você tem direito a olhar uma única métrica antes de qualquer outra coisa. Qual delas, e por que essa?

## Short answer

Recall at k no estágio de recuperação. Se o chunk gabarito não está no top k, nenhum reranker consegue trazê-lo de volta e o gerador normalmente fica sem a evidência para a resposta certa, a menos que outro chunk por acaso a contenha, tornando as métricas seguintes difíceis de interpretar. O recall vem primeiro na ordem, mas não é um gate: quando o recall se mantém, ou quando outro chunk recuperado guarda a evidência, avance para a posição de rank e depois para o texto gerado, porque uma falha ali fica oculta de outro modo.

## Full answer

### As duas métricas de recuperação

Precision at k pergunta qual fatia do top k é gabarito. Se o conjunto gabarito tem três documentos e o top 3 retorna dois deles mais um errado, a precision at 3 é 2 / 3. Recall at k pergunta qual fatia do conjunto gabarito está no top k. Se o top 5 guarda todos os três documentos gabarito, o recall at 5 é 1.0.

Equipes em produção citam recall. O gerador consegue ignorar um chunk extra com facilidade. Ele não consegue inventar uma resposta a partir de um chunk que nunca viu.

### A ordem das checagens

| Sintoma | Causa provável | O que corrigir |
|---|---|---|
| Recall baixo e precision baixa | o chunker cortou a resposta ou o retriever não consegue encontrá-la | fronteiras de chunk ou a modalidade de recuperação |
| Recall decente, MRR baixo | o chunk certo está no top k, mas não na posição 1 | o reranker |
| MRR alto, fidelidade baixa | o gerador inventa conteúdo apesar do contexto certo | o prompt de geração, cite ou recuse |
| Fidelidade alta, relevância baixa | a resposta é ancorada, mas fora do tópico | o reescritor de query ou o prompt |
| Todos os quatro altos, usuários ainda reclamam | o conjunto de eval não representa queries reais | adicione queries reais de usuários aos qrels |

### Mantenha a avaliação barata

Divida os qrels em camadas: um conjunto smoke de 20 queries que roda no CI, um conjunto de regressão de 200 que roda toda noite e um conjunto profundo de 2000 que roda semanalmente. Trate uma regressão de recall como um teste falhando.

## Follow-ups

- **Level 1:** O que a precision at k acrescenta quando o recall está bom? Expected: ela mostra quanto da lista retornada é ruído, o que importa quando um chunk errado envenena a resposta ou desperdiça tokens.
- **Level 2:** O recall at 5 está bom, mas o chunk gabarito fica no rank 4 ou 5. Qual métrica mostra isso, e qual estágio você corrige? Expected: MRR, e o reranker.
- **Level 3:** O recall tem média de 90 por cento e uma equipe ainda reclama todo dia. O que está escondido? Expected: uma classe de query que sempre erra; fatie os qrels por classe, como literal, parafraseada e multi-tópico, e reporte cada fatia.
- **Level 3:** Como você mantém a avaliação rápida o suficiente para rodar a cada mudança? Expected: camadas, com um conjunto smoke de 20 queries no CI, 200 toda noite e 2000 semanalmente.

## Wrong answers

- "Leia a resposta e julgue-a." A resposta sozinha não consegue dizer qual dos quatro estágios falhou.
- "Precision at k, porque o ruído causou a resposta errada." A precision importa quando o chunk certo está presente; um chunk ausente é a primeira coisa a descartar.
- "Fidelidade, porque o modelo alucinou." Uma resposta fiel aos chunks errados continua errada; a fidelidade só avalia o gerador contra o que ele viu.

## Taught in

A lição [avaliação de RAG](../../../phases/19-capstone-projects/68-rag-eval-precision-recall/) define as métricas e a tabela de diagnóstico, e a lição [question answering](../../../phases/05-nlp-foundations-to-advanced/13-question-answering/) diz para medir o retriever antes do leitor.
