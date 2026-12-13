---
id: take-home-stratified-eval
title: Monte a avaliação que escolhe a configuração de busca
card: rag
kind: take-home
level: 3
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, ai-data-engineer]
rounds: [take-home]
tags: [rag-eval, qrels, recall, stratified, take-home]
minutes: 60
lessons: [phases/05-nlp-foundations-to-advanced/23-chunking-strategies-rag, phases/19-capstone-projects/68-rag-eval-precision-recall, phases/19-capstone-projects/64-chunking-strategies-advanced]
manuals: []
practice: []
cheatsheet: [llm-evaluation, rag]
related: [rag/chunk-size-by-query-type, rag/recall-at-k-first]
updated: 2026-11-03
---

Take-home. Você recebe um corpus de algumas centenas de documentos internos e um pipeline de recuperação com dois chunkers e dois retrievers atrás de flags. Construa a avaliação que diz à equipe qual configuração colocar em produção, e escreva o que os números significam. Você tem uma noite.

## Short answer

Monte primeiro um conjunto de queries rotulado, estratificado por tipo de pergunta, com ids dos documentos gabarito e o texto da resposta gabarito para cada query. Rode todas as configurações contra o mesmo conjunto e reporte recall at 5 para cada fatia, além de MRR e da parcela de queries cujo top 5 contém um chunk com o texto da resposta gabarito, e leia a diferença entre configurações. Rotule em nível de documento para que os mesmos rótulos avaliem todo chunker; se rotular em nível de chunk, registre o chunker nos qrels e rerotule após qualquer troca de chunker.

## Full answer

### O entregável

1. **Um arquivo de qrels.** Um registro por query com o texto da query, os ids dos documentos gabarito, um mapa de relevância graduada e a substring da resposta gabarito. Rotule em nível de documento, não em nível de chunk, para que os rótulos sobrevivam a uma troca de chunker.
2. **Um conjunto estratificado.** A lição de chunking usa um conjunto de 50 queries dividido entre perguntas factuais, analíticas e multi-hop. Queries multi-hop revelam vencedores diferentes das queries factuais, e uma média única esconde a classe perdedora.
3. **A matriz de execução.** Dois chunkers vezes dois retrievers, cada célula contra os mesmos qrels, mesmos valores de k.
4. **As métricas.** Recall at 5 como número principal, precision at k ao lado, MRR para a posição do primeiro acerto, nDCG se os rótulos forem graduados, e um acerto de resposta at 5 que conta uma query apenas quando um chunk do top cinco contém a substring da resposta gabarito. Recall em nível de documento não consegue diferenciar dois chunkers quando ambos retornam chunks do documento gabarito e apenas um deles retorna o chunk com a resposta. O acerto de resposta mede apenas cobertura de trecho exato: uma resposta multi-hop espalhada por vários chunks pode errá-lo enquanto o top cinco ainda sustenta a resposta, então leia-o ao lado do recall e não como um score completo de recuperação.
5. **O relatório.** Uma tabela com uma linha por configuração e uma coluna por fatia, depois uma recomendação e o motivo, depois o que você mediria em seguida.

### O que esperar

Os testes comparando métodos de divisão de texto mostram o padrão: o divisor estrutural por cabeçalhos vence em markdown, clustering semântico vence em prosa simples, e divisão recursiva se sustenta em um corpus misto. O retriever híbrido supera a baseline lexical em recall. O seu corpus decide o que se confirma.

### Travas que avaliadores procuram

- O nível de rotulagem é registrado no cabeçalho dos qrels, e ids gabarito em nível de chunk nomeiam o chunker contra o qual foram produzidos.
- Quaisquer pares de treino para um reranker são disjuntos das queries de eval.
- Os resultados por query são persistidos, não apenas as médias.
- O texto nomeia o que esta avaliação não consegue dizer: qualidade da resposta, que exige métricas de ancoragem e pertinência julgadas por um modelo de outra família ou manualmente.

## Follow-ups

- **Level 3:** Por que dividir as queries por tipo? Expected: perguntas factuais e multi-hop revelam vencedores diferentes, e uma média única esconde a classe que perde.
- **Level 3:** Os rótulos foram produzidos com o chunker A. Você pode reutilizá-los para o chunker B? Expected: apenas se os rótulos estiverem em nível de documento ou de trecho; ids de chunk mudam com as fronteiras, então registre o chunker nos qrels e rerotule caso contrário.
- **Level 4:** Como você justifica a contagem de queries no relatório? Expected: uma amostra estratificada de 50 queries para a primeira decisão, depois camadas de 20 queries no CI, 200 toda noite e 2000 semanalmente, com uma nota sobre o que cada camada consegue ou não detectar.
- **Level 4:** O que você se recusa a concluir após uma noite? Expected: qualquer coisa sobre qualidade da resposta, porque a avaliação mede recuperação; ancoragem e pertinência precisam de um juiz, e um juiz da própria família do gerador é enviesado.

## Wrong answers

- "Eu mesmo escrevi dez perguntas e rodei cada configuração." Dez perguntas de um tipo não conseguem separar quatro configurações nem expor uma classe que sempre erra.
- "Aqui está o recall médio de cada configuração." Uma média única esconde vencedores por fatia e a classe que falha.
- "Troquei o chunker e reutilizei os rótulos em nível de chunk." Os ids de chunk não alinham mais com os novos chunks; rotule em nível de documento, ou rerotule e registre o chunker no cabeçalho dos qrels.

## Taught in

A lição [estratégias de chunking](../../../phases/05-nlp-foundations-to-advanced/23-chunking-strategies-rag/) define o conjunto estratificado de 50 queries, a lição [avaliação de RAG](../../../phases/19-capstone-projects/68-rag-eval-precision-recall/) define os qrels e as camadas, e a lição [comparação de chunking](../../../phases/19-capstone-projects/64-chunking-strategies-advanced/) mostra qual splitter vence em qual corpus.
