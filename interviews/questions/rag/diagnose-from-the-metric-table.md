---
id: diagnose-from-the-metric-table
title: Recall se mantém, MRR cai e ninguém mexeu no retriever
card: rag
kind: debug
level: 3
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [rag-eval, mrr, recall, reranking, regression]
minutes: 10
lessons: [phases/19-capstone-projects/68-rag-eval-precision-recall]
manuals: []
practice: []
cheatsheet: [llm-evaluation, rag-production]
related: [rag/recall-at-k-first, rag/judge-grades-its-own-work]
updated: 2026-11-03
---

Após um release, a avaliação noturna de RAG mostra recall at 5 inalterado e ainda alto, MRR mais baixo que na semana passada e fidelidade inalterada. Ninguém mexeu no retriever. De qual estágio você suspeita, como confirma e o que outros padrões teriam indicado?

## Short answer

O reranker. Na média o chunk gabarito ainda chega no top 5, então o recall se mantém, mas ele fica mais abaixo na lista, então o MRR cai, e o gerador continua ancorado no que recebe. Confirme pelo trace por query: compare o rank do chunk gabarito antes e depois do release, depois olhe o que mudou no reranker, como seus pesos, o tamanho do pool de candidatos ou a ordem da query e do documento no par.

## Full answer

### Por que o padrão aponta para um estágio

MRR é a média sobre as queries de um dividido pelo rank do primeiro documento relevante. O rank 1 contribui com 1.0, o rank 2 contribui com 0.5, o rank 10 contribui com 0.1, então a métrica é dominada pelo topo da lista. O recall at 5 é cego para a posição dentro do top 5. Uma queda no MRR com o recall estável sugere que o chunk certo desceu dentro da janela, e o estágio que define a ordem dentro da janela é o reranker. Uma média estável não prova isso: uma query pode perder seu chunk gabarito do top 5 enquanto outra ganha um. O trace de rank por query abaixo separa movimentação do reranker de perda da recuperação.

### A tabela completa

| Sintoma | Causa provável | O que corrigir |
|---|---|---|
| Recall at k baixo, precision at k baixa | o chunker cortou a resposta, ou o retriever não consegue encontrá-la | fronteiras de chunk, ou a modalidade de recuperação |
| Recall at k decente, MRR baixo | o chunk certo está no top k, mas não na posição 1 | o reranker |
| MRR alto, fidelidade baixa | o gerador inventa conteúdo mesmo com o contexto certo à frente | o prompt de geração, force citar ou recusar |
| Fidelidade alta, relevância baixa | a resposta é ancorada, mas fora do tópico | o reescritor de query, ou o prompt |
| Todos os quatro altos, usuários ainda reclamam | o conjunto de eval não é representativo | adicione queries reais de usuários aos qrels |

### Confirme, não adivinhe

Persista o trace de métricas por query em toda execução de CI. Assim a pergunta não é "qual número caiu", mas "quais queries caíram, e para qual rank". Fatie por classe de query. Uma queda confinada a uma classe, como queries que carregam um símbolo literal, aponta para uma mudança diferente de uma queda em todas as classes.

## Follow-ups

- **Level 3:** O trace mostra o chunk gabarito no rank 3 apenas para queries de identificadores literais. O que essa fatia sugere? Expected: uma mudança que prejudicou o sinal lexical dentro do pool para essas queries; fatie por classe para encontrá-la em vez de diluir na média.
- **Level 3:** Quais mudanças de release podem mover o MRR enquanto o recall at 5 fica fixo? Expected: qualquer coisa dentro do reranker: novos pesos, um pool de candidatos menor, ou a query e o documento trocados de posição no par.
- **Level 4:** A fidelidade também caiu enquanto recall e MRR estão bons. Onde você olha? Expected: o prompt de geração e o próprio juiz, porque um juiz da mesma família de modelos avalia a própria saída com benevolência demais; avalie uma amostra manualmente.
- **Level 4:** Por que guardar o trace por query em vez de apenas as médias? Expected: uma média de 90 por cento esconde uma classe que sempre erra, e quando um usuário reclama você pode encontrar o qrel correspondente e ver se a avaliação teria pegado.

## Wrong answers

- "O retriever regrediu." Ninguém mexeu no retriever e o recall at 5 não se moveu; uma média estável ainda pode esconder uma query que perdeu seu chunk gabarito, então verifique o trace de rank por query antes de culpar a recuperação.
- "O modelo começou a alucinar." A fidelidade não se moveu; o gerador continua ancorado no que recebe.
- "Rode de novo, é ruído." A avaliação é offline e determinística no fixture; uma métrica caindo com as outras estáveis aponta para um estágio.

## Taught in

A lição [avaliação de RAG](../../../phases/19-capstone-projects/68-rag-eval-precision-recall/) define o MRR e traz a tabela de sintomas.
