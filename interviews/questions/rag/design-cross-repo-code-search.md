---
id: design-cross-repo-code-search
title: Projete busca de código em dez repositórios atualizada
card: rag
kind: design
level: 4
roles: [applied-ai-engineer, ai-data-engineer, forward-deployed-ai-engineer]
rounds: [system-design]
tags: [code-search, ast-chunking, symbol-graph, incremental-index, citations]
minutes: 30
lessons: [phases/19-capstone-projects/02-rag-over-codebase, phases/11-llm-engineering/07-advanced-rag]
manuals: []
practice: []
cheatsheet: [rag-production]
related: [rag/design-rag-over-company-docs, rag/hyde-invents-a-symbol]
updated: 2026-11-03
---

Projete um serviço de busca de código que responda a perguntas como "como o orçamento de retentativas de upload é aplicado" em 10 repositórios com cerca de 2M de linhas de código, e que se mantenha atualizado a cada push. O que muda em relação à recuperação de documentos, e onde isso quebra?

## Short answer

Faça o chunking em nós da árvore sintática, funções e classes, não em janelas fixas, e dê a cada chunk três formas recuperáveis: um embedding denso de código, termos BM25 com o nome do símbolo com peso maior que o corpo, e um resumo de uma frase em linguagem natural. Recupere de forma híbrida, faça o rerank com um cross-encoder e sintetize com citações obrigatórias de arquivo e linha aplicadas por um pós-filtro. A atualização contínua é a parte difícil: um push dispara um diff em nível de símbolo para que apenas chunks alterados passem por re-embedding e apenas as arestas afetadas entre arquivos sejam recomputadas.

## Full answer

### Por que janelas fixas falham em código

Uma janela fixa corta um identificador ao meio e separa o corpo de uma função da sua assinatura. O capstone faz o parse de cada arquivo com um parser de árvore sintática, extrai nós de função e classe e emite um chunk por nó com seu repositório, caminho, linha inicial, linha final, símbolo e corpo. A fronteira do chunk é a unidade que o usuário quer ver citada.

### Três representações por chunk

| Forma | Captura |
|---|---|
| Embedding denso do código | perguntas parafraseadas sobre comportamento |
| BM25 com pesos por campo, nome do símbolo 4, resumo 2, corpo 1 | nomes literais de símbolos e "encontre a função chamada X" |
| Um resumo de uma frase de um modelo pequeno em cache | um usuário que diz "autorizado" quando o código diz `check_permission` |

Usuários perguntam em linguagem natural sobre código que usa outras palavras. O resumo adiciona a modalidade que nem o embedding de código nem o índice lexical cobrem.

### O grafo de símbolos

Registre arestas para imports, chamadas e herança entre arquivos e repositórios. No momento da query, expanda a recuperação ao longo das arestas para que uma pergunta que cruza quatro repositórios ainda encontre a cadeia desde quem chama até a configuração do orçamento.

### O caminho da query

Recupere denso e BM25 em paralelo, remova duplicatas por repositório, caminho e símbolo, faça o rerank dos top 50 e mantenha os top 10, sintetize com um prompt de sistema em cache e exija uma âncora de repositório, caminho e intervalo de linhas em cada afirmação. Uma afirmação sem âncora é sinalizada para nova geração ou descartada.

### Atualização incremental

Um push dispara um diff dos arquivos e símbolos alterados. Apenas chunks cujo texto mudou passam por re-embedding. As arestas entre arquivos dos chunks alterados são recomputadas, o que cobre imports, chamadas e herança, para que uma chamada ou classe base alterada não deixe uma aresta obsoleta. Um arquivo ou símbolo deletado remove seus chunks dos índices denso e lexical e suas arestas do grafo, para que a busca não possa retorná-lo após o push. A meta do capstone é um push de 50 arquivos pesquisável em menos de 60 segundos na frota de 2M de linhas.

### Avaliação

Rotule 100 perguntas entre repositórios com respostas gabarito de arquivo e linha. Meça MRR at 10, nDCG at 10, fidelidade de citação como a fração de afirmações com uma âncora verificável e latência p50 e p99. Rode o conjunto novamente toda semana e alerte em uma queda de MRR at 10 acima de 5 por cento.

### Onde quebra

- **Código gerado.** Boilerplate de geradores de código envenena a recuperação com quase-duplicatas; marque chunks gerados no payload e reduza seu peso. O capstone injeta 20 por cento de código gerado para mostrar o efeito.
- **Duplicação em monorepo.** Código utilitário repetido espalha o sinal lexical pelas cópias; remova duplicatas por símbolo.
- **A cauda longa.** Símbolos raramente importados têm embeddings fracos; o lado lexical e o resumo seguram o resultado.
- **Um push grande.** Um commit que mexe em metade dos arquivos é onde o caminho incremental é testado; meça o tempo do push até ficar pesquisável, não apenas a média.

## Follow-ups

- **Level 3:** Por que três formas por chunk em vez de um bom embedding? Expected: usuários perguntam como algo é autorizado enquanto o código diz `check_permission`; o resumo preenche uma lacuna de vocabulário que nem o embedding de código nem o BM25 cobrem.
- **Level 3:** O que o grafo de símbolos traz no momento da query? Expected: expansão através das fronteiras de repositórios, de uma função até quem a chama e seus imports, para que uma pergunta que cruza vários repositórios encontre toda a cadeia.
- **Level 4:** Boilerplate gerado entra no corpus. O que acontece e o que você faz? Expected: código quase duplicado envenena a recuperação; marque chunks gerados no payload e reduza o peso deles.
- **Level 4:** Qual é a meta de atualização e como você a mantém? Expected: um push de 50 arquivos pesquisável em menos de 60 segundos na frota de 2M de linhas, refazendo o embedding apenas dos chunks alterados e recomputando apenas as arestas afetadas.

## Wrong answers

- "Faça chunking de código a cada 512 tokens como prosa." Janelas fixas cortam identificadores ao meio e separam uma função da sua assinatura; corte nos nós da árvore sintática.
- "Reindexe toda a frota a cada push." Dois milhões de linhas por commit nunca acompanham o ritmo; faça o diff em nível de símbolo.
- "Citações são opcionais para respostas de código." O capstone rejeita qualquer afirmação sem âncora de arquivo e linha; o pós-filtro descarta ou pede novamente.

## Taught in

O capstone [RAG sobre base de código](../../../phases/19-capstone-projects/02-rag-over-codebase/) define os chunks cientes de sintaxe, as três formas, o grafo de símbolos, a reindexação incremental e a avaliação, e a lição [RAG avançado](../../../phases/11-llm-engineering/07-advanced-rag/) fornece a busca híbrida e o reranking.
