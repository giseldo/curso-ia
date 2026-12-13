# Recuperação de Literatura

> Uma hipótese é barata. Saber se alguém já a provou é a parte cara. Construa a camada de recuperação que responde a essa pergunta antes que o executor suba uma sandbox.

**Tipo:** Build
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 19 Trilha A lições 20-29
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Modelar um pequeno registro de artigo com os campos que o laço vai ler a jusante.
- Construir um índice BM25 sobre resumos usando apenas estruturas de dados da stdlib.
- Percorrer um grafo de citações para revelar artigos que a busca lexical deixou passar.
- Desduplicar resultados entre as passagens lexical e de grafo por identificador estável de artigo.
- Envolver duas APIs externas simuladas atrás de um único cliente para que o ponto de chamada a montante permaneça igual quando os endpoints reais chegarem.

## Por que duas passagens de recuperação

Uma busca por palavras-chave sobre resumos retorna artigos que compartilham vocabulário com a consulta. Isso cobre a maior parte da superfície. Ela falha em dois casos. O primeiro é quando o artigo fundacional usa vocabulário diferente; por exemplo, uma consulta por "sparse attention" perde um artigo intitulado "block selection in transformer routing". O segundo é quando o artigo relevante é um desdobramento que cita uma âncora conhecida; é mais eficiente encontrar a âncora e caminhar para frente do que fazer força bruta no conjunto de resumos.

A lição constrói ambas as passagens. O BM25 sobre resumos captura os acertos lexicais. Uma travessia no grafo de citações expande um conjunto semente para frente e para trás em um ou dois saltos. A união é desduplicada pelo id do artigo e ranqueada por uma pequena pontuação combinada.

## O formato do Paper

```text
Paper
  id          : str           (stable identifier, "p001" for the mock corpus)
  title       : str
  abstract    : str
  year        : int
  authors     : list[str]
  references  : list[str]     (paper ids this paper cites)
  citations   : list[str]     (paper ids that cite this paper)
  source      : str           (which mock api supplied it, "arxiv" or "s2")
```

Os campos `references` e `citations` formam o grafo direcionado de citações. As duas APIs mock retornam campos sobrepostos, mas não idênticos, então o carregador do corpus faz a união pelo `id`.

```figure
cg-citation-hops
```

## Arquitetura

```mermaid
flowchart TD
    Q[query string] --> A[arxiv mock client]
    Q --> S[semantic scholar mock client]
    A --> L[load corpus]
    S --> L
    L --> B[bm25 index]
    L --> G[citation graph]
    Q --> B
    B --> R1[lexical hits]
    R1 --> H[expand hops 1 to 2]
    G --> H
    H --> R2[graph hits]
    R1 --> M[merge and dedup]
    R2 --> M
    M --> O[ranked paper list]
```

O cliente de recuperação é dono de ambas as passagens e da mesclagem. O chamador entrega uma consulta e recebe uma lista ranqueada onde cada entrada carrega campos de pontuação por artigo (`bm25_score`, `graph_distance`, `recency_score`, `final_score`) que explicam o ranqueamento.

## BM25 do zero

A implementação é o Okapi BM25 padrão com parâmetros padrão `k1=1.5`, `b=0.75`. O índice consiste em dois dicionários: `term -> doc_frequency` e `term -> list of (doc_id, term_count)`. O comprimento do documento é a contagem de tokens do resumo. O comprimento médio dos documentos é calculado uma única vez na construção do índice. Pontuar uma consulta é uma soma sobre os termos da consulta de `idf * tf_norm`, onde `tf_norm` é a frequência do termo normalizada pelo comprimento no BM25 padrão.

O tokenizador aplica `lower` e depois divide em caracteres não alfanuméricos. Ele não faz radicalização (stemming). Um sistema em produção trocaria isso por um pequeno stemmer. A interface continua a mesma.

```math
\begin{aligned}
\text{idf}(t) &= \log\!\left(\frac{N - \text{df} + 0.5}{\text{df} + 0.5} + 1.0\right) \\
\text{tf\_norm}(t) &= \frac{f \cdot (k_1 + 1)}{f + k_1 \cdot \left(1 - b + b \cdot \text{dl} / \text{avgdl}\right)} \\
\text{score}(d, q) &= \sum_{t \in q} \text{idf}(t) \cdot \text{tf\_norm}(t)
\end{aligned}
```

## Travessia no grafo de citações

O grafo é construído uma única vez a partir do corpus. Arestas diretas vão de um artigo para suas referências. Arestas reversas vão de um artigo para suas citações. A travessia é uma busca em largura (BFS) semeada pelos melhores acertos do BM25, limitada a dois saltos.

Dois saltos é um teto deliberado. Um salto é raso demais; o agente frequentemente precisa do ancestral ou descendente imediato. Três saltos explode o tamanho do resultado em um grafo conectado e tende a sair do tópico. A lição expõe o limite de saltos como um ajuste de configuração para que um laço a jusante possa apertá-lo.

## Desduplicação e ranqueamento

As duas passagens retornam conjuntos sobrepostos. A mesclagem usa o id do artigo como chave. Para cada artigo, a pontuação final é uma combinação ponderada.

```text
final_score = w_bm25 * bm25_score_norm
            + w_graph * graph_score
            + w_recency * recency_score
```

`bm25_score_norm` é a pontuação BM25 dividida pela pontuação BM25 máxima no conjunto mesclado (para que o campo fique entre zero e um). `graph_score` vale um para acertos lexicais diretos, `0.6` para um salto, `0.3` para dois saltos e zero caso contrário. `recency_score` é uma rampa linear de zero no ano mínimo do corpus até um no ano máximo.

Os pesos padrão são `0.5`, `0.3`, `0.2`. Os pesos ficam na configuração; um tópico estável pode reduzir a recência, enquanto um tópico que muda rápido a aumenta.

## Corpus simulado

O corpus tem cem artigos, gerados por `build_corpus()`. Cada artigo tem um título e um resumo escritos à mão sobre um de cinco tópicos: esparsidade em atenção, aumento por recuperação (RAG), adaptadores de baixo posto (LoRA), destilação de datasets e harnesses de avaliação. Referências e citações são conectadas para que cada tópico forme um subgrafo conexo com algumas arestas entre tópicos.

Os dois clientes de API simulados (`ArxivMockClient`, `SemanticScholarMockClient`) leem do mesmo corpus, mas expõem campos diferentes. Arxiv retorna título, resumo, ano e autores. Semantic Scholar adiciona referências e citações. O cliente de recuperação faz a união por id; o tratamento de divergência de campos entre clientes fica para uma lição posterior.

## O que as lições 52 e 53 leem

O executor na lição cinquenta e dois lê `paper.id`, `paper.title` e as três primeiras sentenças do resumo como contexto para o experimento. O avaliador na lição cinquenta e três lê `paper.year` e `paper.references` para atribuir uma linha de base a um artigo específico.

O cliente de recuperação retorna um `RetrievalResult` com a lista ranqueada e as métricas por consulta: contagem de acertos, pontuação média, pontuação máxima e tempo total de relógio. O executor registra tudo isso para que uma passagem de observabilidade a jusante possa plotar a qualidade ao longo do tempo.

## Como ler o código

`code/main.py` define `Paper`, `ArxivMockClient`, `SemanticScholarMockClient`, `BM25Index`, `CitationGraph`, `RetrievalClient` e uma demonstração determinística. Os clientes mock e o corpus ficam no mesmo arquivo para manter a lição portável. A implementação do BM25 é uma classe de sessenta linhas. A travessia do grafo é um método.

`code/tests/test_retrieval.py` cobre o caminho lexical, o caminho do grafo, a mesclagem, a desduplicação e a consulta vazia.

## Onde isso se encaixa

A lição cinquenta produz uma hipótese. A lição cinquenta e um busca na literatura para ver se essa hipótese já está resolvida. A lição cinquenta e dois executa o experimento se ela ainda não estiver. A lição cinquenta e três lê tanto o resultado da recuperação quanto as métricas do experimento para escrever o veredito. O cliente de recuperação é o mais barato dos quatro estágios e roda primeiro no orquestrador.
