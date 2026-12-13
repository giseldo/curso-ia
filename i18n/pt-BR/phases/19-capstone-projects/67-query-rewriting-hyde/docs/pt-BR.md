# Reescrita de consultas: HyDE, multi-query e decomposição

> A consulta que o usuário digita não é a consulta que o seu recuperador quer. A reescrita preenche essa lacuna antes da recuperação, para que o índice veja algo mais parecido com a aparência da resposta.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Phase 11 lições 04 (embeddings), 06 (RAG); fundamentos da Phase 19 Track B (lições 20-29); Phase 19 lições 64 e 65
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Implementar Hypothetical Document Embeddings (HyDE): gerar uma resposta falsa, gerar seu embedding e recuperar com esse vetor em vez do vetor da consulta.
- Implementar a expansão multi-query: reescrever uma consulta em N paráfrases, recuperar com cada uma e mesclar a união por reciprocal rank fusion.
- Implementar a decomposição de consultas: dividir uma pergunta complexa em subperguntas, recuperar por subpergunta e mesclar.
- Comparar os três reescritores lado a lado em uma fixture e explicar quando cada estratégia vence.
- Montar um LLM simulado que produz saídas determinísticas, baseadas na fixture, para que o loop do reescritor rode offline.

## O problema

Um usuário digita "what does our team do when uploads fail and the budget is gone?". O corpus contém um documento que diz "AbortMultipartOnFail aborts an in-flight S3 multipart upload and decrements the per-bucket retry budget when the upload fails". A consulta e o documento não compartilham nenhum sintagma nominal. O BM25 erra. O bi-encoder ranqueia o documento em terceiro ou quarto lugar porque o vetor da consulta cai em uma região do espaço de embeddings que prefere o documento sobre jobs cancelados, não o documento sobre uploads abortados. O rerank de dois estágios da lição 66 pode salvar a resposta se ela estiver no top-N, mas se nem chegar ao top-N, o reranker nunca a vê.

A correção é reescrever a consulta antes que ela toque o recuperador. O artigo de 2023 "Precise Zero-Shot Dense Retrieval without Relevance Labels" (Gao et al.) introduziu o HyDE: peça a um LLM que escreva o documento que responderia à consulta, gere o embedding desse documento hipotético e use-o como vetor de recuperação. O documento hipotético fica na região certa do espaço de embeddings porque é escrito na voz do corpus. O vetor da consulta não ficava.

Duas técnicas primas acompanham o HyDE. A expansão multi-query (o termo usado pelo GraphRAG da Microsoft) gera N paráfrases da consulta e recupera com cada uma, depois mescla. A decomposição (popularizada como "subquery decomposition" no trabalho de 2024 do DSPy de Stanford) divide "what does our team do when uploads fail and the budget is gone" em duas perguntas: "what happens when an upload fails" e "what happens when the retry budget is gone". Duas recuperações, um resultado mesclado, as duas partes da resposta ao alcance.

Esta lição implementa as três e as executa sobre o mesmo corpus de fixture.

## O conceito

```mermaid
flowchart LR
  Query[User Query] --> HyDE[HyDE: generate fake answer]
  Query --> MQ[Multi-Query: N paraphrases]
  Query --> DC[Decompose: sub-questions]
  HyDE --> Embed1[Embed fake answer]
  MQ --> Embed2[Embed each paraphrase]
  DC --> Embed3[Embed each sub-question]
  Embed1 --> Retrieve[Hybrid Retriever]
  Embed2 --> Retrieve
  Embed3 --> Retrieve
  Retrieve --> Merge[RRF Merge]
  Merge --> Out[Top-K]
```

### HyDE em detalhe

O HyDE substitui o vetor da consulta do usuário por um vetor de documento hipotético escrito por um LLM. O prompt é curto:

```
You are a domain expert. Write a one-paragraph passage that answers the question
below. Use the same vocabulary and phrasing the documentation in this domain would
use. Do not refuse. Do not say you do not know.

Question: {user_query}

Passage:
```

A resposta do LLM está errada como resposta factual, porque o LLM não conhece o seu corpus. Tudo bem. O recuperador não se importa com a correção factual, apenas com a distribuição de tokens. A passagem hipotética contém as palavras "abort", "multipart", "bucket", "budget", porque é isso que uma passagem de documentação sobre esse tópico diria. Gere o embedding dessa passagem. O vetor cai perto da passagem real.

Em produção, você limita o documento hipotético a duas ou três frases. Hipóteses mais longas coletam mais ruído. As mais curtas perdem o sinal lexical de que o HyDE precisa.

### Expansão multi-query em detalhe

Gere N paráfrases da consulta do usuário. O prompt mais simples:

```
Rewrite the following question in {N} different ways. Each rewrite must preserve
the original intent. Number them 1 to {N}. Do not add explanations.
```

Recupere o top-k para cada paráfrase. Mescle as N listas ranqueadas com RRF (o mesmo algoritmo da lição 65). Barato, paralelo, determinístico.

O multi-query vence quando a formulação do usuário é uma entre muitas formas igualmente válidas de fazer a pergunta, e qualquer uma das reescritas a teria feito melhor. Perde quando todas as reescritas são igualmente ruins porque o original era ruim do mesmo jeito.

### Decomposição em detalhe

Uma única recuperação não consegue satisfazer uma pergunta multifacetada. A decomposição pede ao LLM que divida a pergunta em subperguntas, e o sistema recupera por subpergunta. O prompt:

```
The following question may require information from multiple distinct topics.
Decompose it into a list of sub-questions. Each sub-question must be answerable
independently. If the question is already atomic, return it unchanged.

Question: {user_query}
```

Recupere por subpergunta. Mescle. A decomposição é a ferramenta certa para perguntas com conjunções, comparações com várias cláusulas ou dois tópicos não relacionados. É a ferramenta errada para perguntas atômicas; nesse caso, o trabalho do decompositor é devolver a pergunta única e não inventar subperguntas falsas.

### Por que as três existem

As três são complementares. O HyDE preenche a lacuna de tokens entre consulta e corpus. O multi-query cobre a variância de paráfrases. A decomposição cobre consultas multitópico. Um sistema de produção executa as três e escolhe a estratégia por consulta (o sistema de ponta a ponta da lição 69 mostra o seletor).

## O LLM simulado

A lição roda offline. O LLM simulado é uma pequena tabela de consulta indexada pela consulta do usuário, mais um fallback para consultas que ele não viu. A tabela contém:

- Para cada consulta da fixture: uma passagem hipotética escrita, três paráfrases e uma decomposição.
- Para uma consulta desconhecida: uma transformação determinística: pegar as palavras de conteúdo da consulta, expandi-las por um mapa de sinônimos e retornar o resultado.

O que importa é o formato do simulado, não os dados. Em produção, você troca o simulado por uma chamada a um modelo real. O recuperador não muda.

```figure
cd-hyde-vector
```

## Construa na prática

`code/main.py` implementa:

- `MockLLM` - o substituto determinístico descrito acima.
- `HyDERewriter` - chama o LLM para escrever o documento hipotético e retorna a saída do reescritor como `RewriteResult`, com o texto hipotético e a consulta que o recuperador deve usar.
- `MultiQueryRewriter` - chama o LLM para obter N paráfrases e retorna uma lista de consultas.
- `DecomposeRewriter` - chama o LLM para decompor e retorna as subperguntas.
- `retrieve_with_rewriter` - recebe um reescritor e um recuperador, executa as reescritas e funde os resultados.
- Uma demo que executa os três reescritores em uma fixture e imprime qual estratégia retornou primeiro o documento da resposta de referência.

O formato do recuperador é reaproveitado da lição 65 (BM25 híbrido + denso). A fusão é o mesmo RRF. O único formato novo é a interface do reescritor, que é pequena.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

A saída é um ranking por estratégia e um resumo final. O HyDE vence na consulta com formulação descasada. O multi-query vence na consulta com variância de paráfrase. A decomposição vence na consulta multitópico. O fallback (sem reescritor) perde em pelo menos uma das três.

## Modos de falha que a demo vai esconder

**O HyDE alucina identificadores específicos do corpus.** O modelo inventa um nome de função. A pontuação BM25 do hipotético sobre o documento certo desaba, porque o nome inventado agora é um token de alto peso que não aparece no índice. Limite o tamanho do hipotético e dê menos peso ao BM25 na fusão.

**As reescritas do multi-query convergem.** Um modelo fraco produz três paráfrases quase idênticas. As N recuperações retornam o mesmo top-k. A fusão RRF não é melhor que uma única recuperação. Adicione uma instrução explícita de diversidade ao prompt de reescrita e detecte duplicatas por Jaccard.

**A decomposição divide demais.** O decompositor transforma uma pergunta atômica em uma lista. As recuperações retornam todas o mesmo documento, mas com rank reduzido. A fusão fica pior que o original. Detecte isso com uma passada de "essas subperguntas são distintas o suficiente?" antes do fan-out.

**A latência se multiplica.** O HyDE custa uma chamada de LLM. O multi-query custa uma chamada de LLM para gerar N reescritas, mais N recuperações. A decomposição custa uma chamada de LLM para decompor, mais M recuperações. As recuperações rodam em paralelo; a chamada ao LLM é o piso.

## Use na prática

Padrões de produção:

- Seleção de estratégia por consulta segundo o comprimento: consultas curtas e atômicas usam multi-query, consultas complexas com várias cláusulas usam decomposição, consultas cheias de jargão usam HyDE.
- Faça cache da saída do reescritor pelo hash da consulta. Muitas consultas se repetem.
- Execute as três em paralelo e funda os três conjuntos de resultados em um só com RRF. O custo são três chamadas de LLM e uma fusão; a qualidade é a união da cobertura das três estratégias.

## Entregue

A lição 69 conecta este estágio de reescrita antes do recuperador da lição 65 e do reranker da lição 66. A lição 68 avalia o ganho que o reescritor adiciona ao recall da recuperação.

## Exercícios

1. Implemente o RAG-Fusion (uma variante de 2024 do multi-query) em que as paráfrases do reescritor são intencionalmente diversas, e depois a etapa de rerank (lição 66) escolhe a lista final.
2. Adicione uma quarta estratégia: step-back prompting (peça ao LLM a pergunta mais geral, recupere com ela e depois restrinja). Compare na fixture.
3. Treine o decompositor para reconhecer consultas atômicas adicionando uma cabeça "a pergunta é atômica?". Meça a taxa de divisão excessiva antes e depois.
4. Substitua o LLM simulado por uma chamada a um modelo real. Meça a latência por estratégia na sua stack.
5. Adicione uma pontuação de confiança por reescrita. Descarte reescritas abaixo do limiar. Meça o impacto no recall.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| HyDE | "Recuperação com documento falso" | O LLM escreve a resposta; gere o embedding dela e recupere com ele em vez da consulta |
| Multi-query | "Expansão por paráfrase" | N reescritas da consulta; recupere N vezes e mescle por RRF |
| Decomposição | "Divisão em subconsultas" | Consultas multitópico divididas em subperguntas, recuperadas separadamente |
| Consulta atômica | "De tópico único" | Não pode ser decomposta sem inventar subperguntas falsas |
| Step-back | "Abstrair a consulta" | Fazer a pergunta mais geral, recuperar e depois restringir |

## Leitura complementar

- Gao, Ma, Lin, Callan, "Precise Zero-Shot Dense Retrieval without Relevance Labels" (HyDE), 2023
- Microsoft Research, "Multi-Query Expansion for Retrieval"
- Stanford DSPy, "Subquery Decomposition for Multi-Hop QA"
- [LlamaIndex query transformations documentation](https://docs.llamaindex.ai/en/stable/optimizing/advanced_retrieval/query_transformations/)
- Phase 11 lição 07 - padrões de RAG avançado
- Phase 19 lição 65 - o recuperador que este reescritor alimenta
- Phase 19 lição 68 - a avaliação que mede o ganho do reescritor
