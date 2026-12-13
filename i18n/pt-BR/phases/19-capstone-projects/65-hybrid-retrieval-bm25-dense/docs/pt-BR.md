# Recuperação Híbrida com BM25 e Embeddings Densos

> A recuperação lexical e a semântica falham em distribuições de consulta opostas. A recuperação híbrida com reciprocal rank fusion não interpola, ela vota — e o voto vence em todas as classes de consulta.

**Tipo:** Build
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 11 lições 04 (embeddings), 06 (RAG); Fase 19 fundamentos da Trilha B (lições 20-29); Fase 19 lição 64 (estratégias de chunking)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Implementar BM25 do zero a partir da formulação de Robertson e Sparck Jones, com ponderação de campos, normalização de comprimento de documento e k1 e b ajustáveis.
- Construir um recuperador denso em cima de um embedding simulado determinístico para que o loop execute offline.
- Implementar reciprocal rank fusion exatamente como Cormack, Clarke e Buettcher publicaram em 2009, e explicar por que ele domina a interpolação ponderada por pontuação.
- Ajustar a constante k de RRF e os pesos por modalidade e ler os trade-offs em um pequeno corpus de fixture.

## O problema

A busca lexical vence quando a consulta carrega um identificador literal que o corpus contém literalmente. Uma consulta por `AbortMultipartOnFail` retorna a função Go certa via BM25 em microssegundos. A mesma consulta, após embedding, fica na fronteira de três clusters de similaridade e um recuperador denso ranqueia o arquivo errado em primeiro lugar.

A busca densa vence quando a consulta é parafraseada para longe dos tokens literais do corpus. Um usuário perguntando "como lidamos com uploads cancelados" nunca digitou a palavra abort ou multipart. O BM25 retorna o chunk de documentação sobre "uploading large files" porque essa página contém a palavra uploads. A recuperação densa encontra a função abort cujo resumo menciona cancelamento.

A escolha entre os dois não é estática. A distribuição de consultas é a variável. Um sistema RAG em produção lida com ambas as classes no mesmo endpoint, então a recuperação precisa lidar com ambas ao mesmo tempo. Isso é recuperação híbrida. O passo de mesclagem é a parte que precisa estar certa.

## O conceito

```mermaid
flowchart LR
  Query[Consulta] --> BM25[Índice BM25]
  Query --> Dense[Índice Denso]
  BM25 --> RanksA[Lista Ranqueada A]
  Dense --> RanksB[Lista Ranqueada B]
  RanksA --> RRF[Reciprocal Rank Fusion]
  RanksB --> RRF
  RRF --> Top[Top-k Chunks]
```

### BM25 em um parágrafo

O BM25 pontua um par consulta-documento somando, sobre os termos da consulta, um fator de frequência inversa de documento multiplicado por um fator de frequência de termo saturante que inclui uma correção de normalização de comprimento. Dois botões de ajuste. `k1` controla a saturação de frequência de termo; o padrão 1.5 é a recomendação publicada e você não deve movê-lo sem um benchmark. `b` controla o quanto o comprimento do documento importa; o padrão 0.75 diz que documentos mais longos são penalizados, mas não linearmente.

A fórmula de IDF usa a definição suavizada de Robertson e Sparck Jones, que é `log((N - df + 0.5) / (df + 0.5) + 1)`. O mais-um dentro do log mantém o IDF positivo quando um termo aparece em mais da metade do corpus. Isso importa para stopwords, que aparecem na maioria dos documentos, e em corpora pequenos onde um termo comum pode cruzar a linha de metade do corpus.

A ponderação de campos permite dizer ao BM25 que uma correspondência no nome do símbolo conta mais do que uma correspondência no corpo. A implementação é um multiplicador nas contagens de termos durante a indexação, não no momento da pontuação. Isso mantém a matemática idêntica e evita uma pontuação separada por campo.

### Recuperação densa em um parágrafo

Faça o embedding de cada chunk em um vetor de dimensão fixa com um modelo de embedding. No momento da consulta, faça o embedding da consulta, ranqueie por cosseno cada chunk por similaridade e retorne o top-k. O modelo é a variável que decide a qualidade. O algoritmo de recuperação em si tem duas linhas: produto escalar e ordenação.

Esta lição usa um embedding determinístico baseado em hash para que você possa ler a matemática da fusão sem uma chamada de rede. O hash soma deslocamentos chaveados por token em um vetor de 96 dimensões e normaliza. Os rankings de cosseno são determinísticos entre execuções, que é o que a suíte de testes exige.

### Reciprocal rank fusion, a fórmula publicada

Duas listas ranqueadas. Para cada candidato que aparece em qualquer lista, some suas contribuições de posto recíproco. O artigo de 2009 usou `1 / (k + rank)` com k igual a 60 como padrão. Ordene pela pontuação total. Esse é todo o algoritmo.

A constante publicada k = 60 não é arbitrária. Com k = 60, a contribuição do posto 1 é 1 / 61 e a contribuição do posto 10 é 1 / 70. A contribuição decai lentamente para que candidatos mais profundos ainda votem. Um k menor faz os resultados do topo dominarem. Um k maior achata a curva de contribuição.

Dois botões ajustáveis na nossa implementação. A constante `k`. Um par de pesos por modalidade para que você possa impulsionar BM25 ou denso quando tiver evidência prévia de que um é melhor no seu corpus. Multiplicar a contribuição do posto pelo peso é a implementação com princípio mais simples; ela preserva o formato de decaimento de posto e permanece livre de escala.

### Por que a fusão vence a interpolação ponderada por pontuação

Pontuações BM25 são ilimitadas e dependentes do corpus. Similaridades de cosseno são limitadas entre -1 e 1. Uma combinação linear `alpha * bm25 + (1 - alpha) * cosine` requer ajuste de alpha por corpus e quebra toda vez que você reindexa. A fusão baseada em posto não. Dois postos (ranks) são comparáveis entre modalidades. A linha de base publicada do RRF vence a interpolação de pontuações em todas as trilhas públicas do TREC desde 2010.

Esse é o mesmo argumento que você ouve sobre RankFusion vs RRF na documentação do Vespa e do Weaviate. Eles chegaram à mesma conclusão: permaneça baseado em posto a menos que tenha evidência muito forte para interpolar pontuações.

```figure
rrf-fusion
```

## Construa na prática

`code/main.py` implementa:

- `tokenize(text)` - um tokenizador rápido por regex.
- `BM25Index` - ponderado por campo, com `add` e `search` e k1, b ajustáveis.
- `mock_embed`, `DenseIndex` - o mesmo embedding determinístico da lição 64 para que os chunks sejam comparáveis.
- `rrf(rankings, k, weights)` - a fusão publicada com pesos multimodais.
- `HybridRetriever` - combina BM25 e denso.
- Uma demonstração `main()` que carrega um pequeno corpus de fixture, executa três consultas que visam a força e a fraqueza de cada recuperador e imprime os rankings que cada modalidade produziu mais a lista fundida.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

Leia a saída da demonstração lado a lado. A consulta de identificador literal cai no posto 1 do BM25, posto 4 do denso, posto 1 do RRF. A consulta parafraseada cai no posto 6 do BM25, posto 1 do denso, posto 1 do RRF. A consulta ambígua cai no posto 3 do BM25, posto 3 do denso, posto 1 do RRF. A fusão não é um desempate; é o sistema que vence em todas as classes de consulta.

## Ajustando os controles

| Controle | Padrão | Aumente quando | Diminua quando |
|----------|--------|----------------|----------------|
| BM25 k1 | 1.5 | Termos se repetem em documentos e você quer que a frequência importe mais | Documentos são curtos e repetição de termo é ruído |
| BM25 b | 0.75 | Documentos longos realmente dizem menos por palavra | Comprimento do documento não é correlacionado com o tópico |
| RRF k | 60 | Candidatos profundos devem continuar votando | O top-1 deve dominar |
| Peso BM25 | 1.0 | Seu corpus contém identificadores literais e consultas correspondem a eles | Suas consultas são parafraseadas pelo usuário |
| Peso Denso | 1.0 | Consultas são parafraseadas | Consultas são literais |

Ajuste reexecutando o harness de avaliação da lição 68 no seu conjunto de consultas retido (held-out), não por intuição.

## Modos de falha que a demonstração esconderá

**Tokens fora do vocabulário.** O IDF do BM25 é calculado a partir do corpus, então termos apenas na consulta contribuem com zero. Embeddings densos alucinam um vetor para o mesmo termo. Em identificadores fora do corpus, a modalidade densa retorna vizinhos plausíveis na aparência, mas errados. A fusão absorve isso porque o BM25 não retorna nada e a contribuição de posto cai fora, mas apenas se você deduplicar por documento, não por chunk.

**Dominação de stop-tokens.** BM25 contra a palavra "the" produz um ranking uniforme sobre o corpus. Filtre tokens de parada no indexador ou aceite que termos de alto IDF dominam naturalmente.

**Conteúdo idêntico entre modalidades.** Se seu corpus for pequeno o suficiente para que o top-1 do BM25 também seja o top-1 do denso, o RRF lhe dá o mesmo top-1 com os mesmos vizinhos. Esse é o comportamento correto, não uma falha, mas faz a fusão parecer invisível. Adicione um par de consultas adversariais na sua avaliação para verificar se a fusão está realmente funcionando.

## Use na prática

Padrões de produção:

- Indexe o BM25 em processo; o gargalo é o dicionário de frequência de termos, não os vetores.
- Indexe vetores densos em um armazenamento separado (nesta lição usamos uma lista plana; em produção você usaria HNSW).
- Execute ambas as consultas em paralelo; a fusão é uma mesclagem de tempo constante sobre a união.
- Persista a modalidade de cada acerto recuperado para que um reranker downstream possa ver qual modalidade votou nele.

## Entregue

A lição 66 pega o top-k fundido desta lição e faz o reranking com um cross-encoder. A lição 68 avalia todo o pipeline com precisão, recall, MRR e nDCG. O recuperador híbrido desta lição é o primeiro estágio do sistema ponta a ponta na lição 69.

## Exercícios

1. Substitua `mock_embed` por um modelo real do seu provedor. Reexecute a demonstração e reporte como o ranking apenas denso muda na consulta parafraseada.
2. Adicione uma terceira modalidade: resumos de chunks indexados separadamente e fundidos como uma terceira lista ranqueada. Meça o ganho.
3. Faça uma varredura de RRF k por 10, 30, 60, 100, 200. Trace a curva de recall@k da lição 68. Reporte o valor de k onde a curva atinge o pico no seu corpus.
4. Implemente BM25F propriamente (normalização de comprimento por campo em vez do truque do multiplicador) e compare em um corpus onde correspondências de símbolos importam mais.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| BM25 | "Busca lexical" | Ranqueamento probabilístico com idf x tf saturante x normalização de comprimento |
| RRF | "Fusão de posto" | Soma de 1 / (k + rank) entre listas ranqueadas; k = 60 padrão |
| k1 | "Saturação de TF" | Controla quão rápido um termo repetido para de adicionar mais pontuação |
| b | "Penalidade de comprimento" | 0 significa ignorar o comprimento do documento, 1 significa normalização completa |
| Ponderação de campos | "Impulso de símbolo" | Repetir tokens durante a indexação para impulsionar correspondências naquele campo |
| Fusão baseada em posto vs pontuação | "Por que RRF vence linear" | Postos são comparáveis entre modalidades; pontuações não |

## Leitura complementar

- Cormack, Clarke, Buettcher, "Reciprocal Rank Fusion outperforms Condorcet and individual rank learning methods", SIGIR 2009
- Robertson, Walker, Beaulieu, Gatford, Payne, "Okapi at TREC-3" (o artigo original do BM25)
- [Vespa: Hybrid Retrieval with BM25 and Embeddings](https://docs.vespa.ai/en/tutorials/hybrid-search.html)
- [Weaviate: Hybrid Search](https://weaviate.io/developers/weaviate/search/hybrid)
- Fase 11 lição 06 - fundamentos de RAG
- Fase 19 lição 64 - chunkers cuja saída é indexada aqui
- Fase 19 lição 66 - reranker cross-encoder que consome o top-k fundido
