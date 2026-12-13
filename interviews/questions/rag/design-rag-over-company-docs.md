---
id: design-rag-over-company-docs
title: Projete um serviço de perguntas sobre docs da empresa
card: rag
kind: design
level: 3
roles: [applied-ai-engineer, forward-deployed-ai-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design]
tags: [rag, system-design, hybrid-search, access-control, evaluation]
minutes: 30
lessons: [phases/11-llm-engineering/06-rag, phases/11-llm-engineering/07-advanced-rag, phases/19-capstone-projects/69-end-to-end-rag-system, phases/19-capstone-projects/08-production-rag-chatbot, phases/19-capstone-projects/68-rag-eval-precision-recall]
manuals: []
practice: []
cheatsheet: [rag, rag-production]
related: [rag/filter-before-search, rag/refuse-when-confidence-is-low, rag/take-home-stratified-eval]
updated: 2026-11-03
---

Projete um serviço de perguntas e respostas sobre os documentos internos de uma empresa: wikis, políticas, contratos e artigos de suporte, um acervo de grande porte, com atualizações semanais. Os usuários são funcionários com diferentes direitos de acesso. Percorra o pipeline, a avaliação e as três primeiras coisas que você mediria em produção.

## Short answer

Construa dois lados. O lado de ingestão faz o parse de cada documento, divide em chunks por documento com um splitter ciente de estrutura, gera os embeddings dos chunks e indexa vetores densos e um índice BM25 com metadados e rótulos de acesso em cada chunk. O lado de consulta filtra por acesso primeiro, roda recuperação híbrida com fusão por rank, faz o rerank de um pool de candidatos com um cross-encoder e gera uma resposta citada com um caminho de recusa. Comprove com um conjunto gabarito rotulado por especialistas do domínio e uma avaliação de recuperação que reporte recall at k por classe de query, depois meça qualidade da recuperação semanalmente, fidelidade e correção de citação por turno e custo por query em produção.

## Full answer

### Requisitos primeiro

- **Atualização.** Atualizações semanais significam reindexar documentos alterados, não retreinar um modelo.
- **Acesso.** Direitos diferentes significam rótulos por chunk e um filtro antes da recuperação.
- **Auditoria.** As respostas devem apontar para as passagens de onde vieram.
- **Escala.** Várias centenas de milhares de páginas não cabem em nenhum prompt; a recuperação decide o que o modelo vê.

### Ingestão

1. Faça o parse de cada documento em texto e estrutura.
2. Faça o chunking por documento. Comece com divisão recursiva em 512 tokens e sem overlap; use o divisor por cabeçalhos para markdown; limite cada chunk com um mínimo e um máximo; nunca deixe um chunk cruzar dois documentos.
3. Anexe metadados: fonte, data, versão, categoria, autor, rótulo de papel, tag de jurisdição ou unidade de negócio.
4. Gere o embedding de cada chunk e grave o vetor com seu payload. Construa um índice BM25 ao lado com pesos por campo para que uma correspondência no título ou código conte mais do que no corpo.

### Consulta

1. Filtre o espaço de candidatos pelos rótulos de papel de quem chama antes de qualquer busca.
2. Rode recuperação densa e BM25 em paralelo e faça a fusão por rank.
3. Envie os top 20 para um cross-encoder e mantenha os top 5, o funil que o capstone de produção usa.
4. Monte o prompt com as partes estáveis primeiro: o prompt de sistema e as políticas estáticas, depois o contexto pós-rerank, depois a pergunta. O capstone mira uma taxa de cache hit de 60 a 80 por cento nesse prefixo, o que derruba o custo por query de 3 a 5 vezes.
5. Gere com instruções para citar cada afirmação e recusar quando os trechos não responderem; aplique um gate no score de rank-1 do reranker antes da geração e descarte afirmações sem citação depois dela.

### Avaliação antes do lançamento

- Um conjunto gabarito de 200 pares de pergunta e resposta com citações, rotulado por um especialista do domínio, como o capstone exige.
- Qrels em camadas: um conjunto smoke de 20 queries no CI, um conjunto de regressão de 200 toda noite, um conjunto profundo de 2000 semanalmente.
- Métricas de recuperação por classe de query: recall at k primeiro, depois MRR, depois nDCG se a relevância for graduada.
- Métricas de resposta: fidelidade e relevância, julgadas por um modelo de outra família.
- Um red team de 50 prompts adversariais: jailbreaks, tentativas de extração de dados, perguntas fora do domínio e vazamentos entre unidades.

### As três primeiras medições em produção

1. **Qualidade da recuperação no conjunto gabarito, semanalmente.** O capstone alerta em uma queda de 5 por cento. Fatie por tipo de documento e unidade de negócio.
2. **Fidelidade e correção de citação por turno.** Elas pegam o gerador inventando ou citando errado enquanto a recuperação está boa.
3. **Custo e latência por query por estágio.** Taxa de cache hit, tokens por query e a divisão entre recuperação, na faixa da lição de 50 a 200 ms, e geração, na faixa de 500 a 3000 ms.

## Follow-ups

- **Level 3:** Onde mora o controle de acesso? Expected: no filtro de recuperação, como rótulos de papel nos chunks aplicados antes da busca por similaridade, e nunca no texto do prompt.
- **Level 3:** Um documento muda na terça-feira. O que fica obsoleto e por quanto tempo? Expected: os chunks dele, até a próxima reindexação; refaça o embedding apenas dos documentos alterados, carregue a versão nos metadados e monitore a defasagem entre atualizações da fonte e do índice.
- **Level 4:** Como você mantém o custo do modelo baixo nesse volume? Expected: um prompt amigável a cache com o prompt de sistema e políticas primeiro, o contexto pós-rerank em seguida e a pergunta por último; o capstone mira uma taxa de hit de 60 a 80 por cento e um custo por query de 3 a 5 vezes menor.
- **Level 4:** O conjunto gabarito passa e um departamento ainda relata respostas ruins. O que você faz? Expected: fatie a avaliação por tipo de documento e classe de query, adicione as queries reais daquele departamento aos qrels e verifique se os documentos deles passam por um splitter adequado ao formato.

## Wrong answers

- "Coloque todos os documentos em um prompt longo." Centenas de milhares de páginas não cabem, e a lição orça de 2,500 a 5,000 tokens de texto recuperado por query por um motivo.
- "Ajuste o modelo nos documentos toda semana." Ele não consegue citar, fica obsoleto entre execuções e não consegue aplicar direitos de acesso.
- "Busca vetorial sozinha basta." Identificadores exatos, códigos e nomes precisam do lado lexical; rode ambos e faça a fusão.
- "Lance sem um conjunto rotulado, a demo funciona." Uma demo em dez documentos não diz nada sobre centenas de milhares de páginas; rotule o conjunto gabarito primeiro.

## Taught in

A lição [RAG](../../../phases/11-llm-engineering/06-rag/) constrói as duas fases, a lição [RAG avançado](../../../phases/11-llm-engineering/07-advanced-rag/) adiciona busca híbrida, reranking e filtros de metadados, a lição [RAG ponta a ponta](../../../phases/19-capstone-projects/69-end-to-end-rag-system/) compõe os estágios com um gerador citado, o capstone [RAG em produção](../../../phases/19-capstone-projects/08-production-rag-chatbot/) define o conjunto gabarito, o red team e as metas de cache, e a lição [avaliação de RAG](../../../phases/19-capstone-projects/68-rag-eval-precision-recall/) divide os qrels em camadas.
