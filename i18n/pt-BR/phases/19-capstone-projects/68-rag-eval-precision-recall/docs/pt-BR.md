# Avaliação de RAG: precisão, recall, MRR, nDCG, fidelidade e relevância da resposta

> Se você não consegue avaliar a recuperação e a resposta ao mesmo tempo, não consegue entregar o sistema. As duas não são a mesma métrica, e o mesmo prompt falha em eixos diferentes.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Phase 11 lições 06 (RAG), 10 (avaliação); fundamentos da Phase 19 Track B (lições 20-29); Phase 19 lições 64, 65, 66, 67
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Calcular quatro métricas de recuperação a partir de qrels de referência: precision@k, recall@k, MRR (mean reciprocal rank) e nDCG@k.
- Calcular duas métricas de qualidade da resposta: fidelidade (cada afirmação ancorada no contexto recuperado) e relevância da resposta (a resposta trata da pergunta).
- Construir um arquivo de qrels de fixture (consultas, ids de documentos de referência, texto da resposta de referência) que a avaliação lê de ponta a ponta.
- Ler os valores das métricas para diagnosticar onde um pipeline está falhando: recuperação, ranqueamento, geração ou ancoragem.

## O problema

Um sistema RAG tem pelo menos quatro partes móveis: chunker, recuperador, reranker, gerador. Qualquer uma pode ser a causa de uma resposta errada. Sem métricas por estágio, você voa às cegas.

Um usuário relata uma resposta errada. Foi porque o chunker cortou o trecho da resposta? Porque o recuperador não incluiu o chunk no top-k? Porque o reranker empurrou o chunk certo para além da posição um? Porque o gerador ignorou o chunk e inventou algo? Você não consegue saber só pela resposta. Você precisa de:

- Métricas de recuperação para avaliar o que saiu do recuperador.
- Métricas de ranqueamento para avaliar onde o chunk certo ficou na ordem.
- Fidelidade para avaliar se o gerador ficou dentro do contexto recuperado.
- Relevância da resposta para avaliar se a resposta trata da pergunta.

Esta lição constrói as seis sobre um arquivo de qrels de fixture. A avaliação é offline e determinística; em produção, você troca o LLM-as-judge simulado por um real.

## O conceito

```mermaid
flowchart LR
  Qrels[Qrels: query + gold docs + gold answer] --> Retriever[Retriever]
  Retriever --> Top[Top-K Docs]
  Top --> Retrieval[Precision/Recall/MRR/nDCG]
  Qrels --> Gen[Answer Generator]
  Top --> Gen
  Gen --> Answer[Generated Answer]
  Answer --> Faithful[Faithfulness]
  Top --> Faithful
  Answer --> Relevant[Answer Relevance]
  Qrels --> Relevant
```

### Precision@k

Dos top-k documentos que o recuperador retornou, que fração está no conjunto de referência? Se a referência tem três documentos e o top-3 retorna dois deles e um errado, a precision@3 é 2 / 3. Use a precisão quando o custo de um chunk recuperado irrelevante é alto (o gerador desperdiça tokens com ele, ou o chunk envenena a resposta).

### Recall@k

Dos documentos de referência, que fração está no top-k? Se a referência tem três documentos e o top-5 contém os três, o recall@5 é 1.0. Use o recall quando o custo de perder a resposta é alto (você prefere ver um chunk errado a mais a perder por completo o chunk da resposta).

No RAG de produção, a métrica que as pessoas costumam citar é o recall@k. A geração consegue descartar chunks irrelevantes com facilidade; não consegue inventar uma resposta a partir de um chunk que nunca viu.

### MRR (Mean Reciprocal Rank)

Para cada consulta, encontre a posição do primeiro documento relevante na lista ranqueada. O reciprocal rank é 1 / posição. Tire a média sobre o conjunto de consultas. O MRR é um resumo em um único número de quão bem o recuperador coloca a melhor resposta no topo.

O MRR pondera fortemente a posição 1. Uma consulta em que o documento de referência está no rank 1 contribui com 1.0. O rank 2 contribui com 0.5. O rank 10 contribui com 0.1. A métrica é dominada pelo topo da lista.

### nDCG@k

Normalized Discounted Cumulative Gain. A fórmula completa atribui um ganho a cada documento recuperado (geralmente 1 para relevante, 0 para não), desconta pelo log da posição, soma e divide pelo DCG ideal (o DCG que você teria se ranqueasse perfeitamente). Intervalo de 0 a 1.

O nDCG acomoda relevância graduada: a referência pode dizer "o doc A vale 3, o doc B vale 2, o doc C vale 1". O MRR e o recall@k achatam tudo para binário. Use o nDCG quando o corpus tem vários documentos parcialmente relevantes por consulta.

### Fidelidade

Para cada afirmação na resposta gerada, verifique se a afirmação é sustentada pelo contexto recuperado. A implementação padrão usa um prompt de LLM-as-judge que recebe (afirmação, contexto) e retorna sim ou não. A métrica é a fração de afirmações que passam.

A fidelidade captura o modo de falha do gerador em que o modelo inventa conteúdo. Mesmo que o recuperador tenha retornado os chunks certos, um gerador que alucina está quebrado. A fidelidade também é chamada de groundedness, suporte, atribuição.

Esta lição implementa a fidelidade com um juiz simulado determinístico que verifica se os tokens de cada afirmação se sobrepõem ao contexto recuperado acima de um limiar. Em produção, você troca por uma chamada a um modelo real. O formato da métrica é o mesmo.

### Relevância da resposta

A resposta de fato trata da pergunta? A fidelidade pergunta "a resposta está ancorada no contexto?". A relevância da resposta pergunta "a resposta está ancorada na pergunta?". Uma resposta fiel, mas fora do tópico, pontua alto em fidelidade e baixo em relevância. Uma resposta curta e no tópico que ignora o contexto pontua alto em relevância e baixo em fidelidade.

A implementação padrão também usa LLM-as-judge: recebe (pergunta, resposta) e pergunta se a resposta trata da pergunta. Esta lição implementa um substituto com sobreposição de tokens mais juiz.

## Os qrels de fixture

```python
{
  "qid": "q1",
  "query": "what is the abort threshold for multipart uploads",
  "gold_doc_ids": ["d1", "d3"],
  "gold_answer_substring": "three failed parts",
  "graded_relevance": {"d1": 3, "d3": 2},
}
```

Cada consulta traz:
- a string da consulta,
- um conjunto de ids de documentos de referência (para precision / recall / MRR),
- um dicionário de relevância graduada (para o nDCG),
- a substring da resposta de referência (mantida como metadado de referência em cada qrel; nesta lição a fidelidade é calculada julgando afirmações extraídas contra o contexto recuperado, não contra essa substring).

Em produção, você rotula isso. Esta lição traz uma fixture montada à mão para que a avaliação rode de imediato.

```figure
ci-rag-metric-ladder
```

## Construa na prática

`code/main.py` implementa:

- `precision_at_k(retrieved, gold, k)` - a definição literal.
- `recall_at_k(retrieved, gold, k)` - a definição literal.
- `mean_reciprocal_rank(retrieved_list_of_lists, gold_list)` - a média sobre as consultas.
- `ndcg_at_k(retrieved, graded_relevance, k)` - DCG / IDCG com ganhos binários ou graduados.
- `extract_claims(answer)` - divide uma resposta em afirmações no formato de frases.
- `faithfulness(claims, context_texts, judge)` - fração de afirmações julgadas como sustentadas.
- `answer_relevance(question, answer, judge)` - o juiz decide se a resposta trata da pergunta.
- `MockJudge` - juiz determinístico por sobreposição de tokens, para que a avaliação rode offline.
- `evaluate_pipeline(pipeline_fn, qrels, ks)` - o orquestrador que executa todas as métricas.
- Uma demo que executa três variantes de pipeline (baseline do chunker, recuperação híbrida, híbrida + rerank) contra os qrels e imprime uma tabela de métricas.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

A saída mostra precision@k, recall@k, MRR, nDCG@k, fidelidade e relevância da resposta para cada variante em uma única tabela de métricas. A linha da recuperação híbrida supera a baseline do chunker em recall; a linha do rerank supera a híbrida em MRR.

## Lendo as métricas para diagnosticar falhas

| Sintoma | Causa provável | O que corrigir |
|---------|-------------|-------------|
| recall@k baixo, precision@k baixa | O chunker cortou a resposta ou o recuperador não consegue encontrá-la | Fronteiras do chunker (lição 64) ou modalidade do recuperador (lição 65) |
| recall@k razoável, MRR baixo | O chunk certo está no top-k, mas não na posição 1 | Reranker (lição 66) |
| MRR alto, fidelidade baixa | O gerador inventa conteúdo apesar do contexto certo | Prompt de geração; forçar citar-ou-recusar |
| Fidelidade alta, relevância baixa | A resposta está ancorada, mas fora do tópico | Reescritor de consultas (lição 67) ou prompt de geração |
| Todas as quatro altas, usuários ainda reclamam | O conjunto de avaliação não é representativo | Expandir os qrels com consultas reais de usuários |

## Modos de falha que a demo vai esconder

**Viés do LLM-as-judge.** Um modelo julga suas próprias saídas como mais fiéis do que são. Use uma família de modelos diferente para o juiz e para o gerador, ou avalie à mão uma amostra.

**Apodrecimento dos qrels.** As respostas de referência se desviam à medida que o corpus muda. Um documento que era referência para q1 em janeiro de 2024 deixa de ser a resposta certa em outubro de 2024 porque a equipe renomeou a função. Agende uma revisão trimestral dos qrels.

**Microverificações de fidelidade deixam passar macroafirmações.** A fidelidade por frase pode passar enquanto a estrutura geral da resposta induz ao erro. Adicione uma revisão qualitativa por amostragem sobre a métrica automatizada.

**O recall@k mascara falhas por consulta.** Um recall médio de 90% pode esconder que uma classe de consultas sempre falha. Fatie os qrels por classe de consulta (literal, parafraseada, multitópico) e reporte por fatia.

## Use na prática

Padrões de produção:

- Execute a avaliação a cada mudança de recuperador ou gerador. Trate uma regressão de recall@k como uma falha de teste.
- Persista o rastro de métricas por consulta. Quando um usuário reclamar, procure a entrada de qrels correspondente e veja se teria sido capturada.
- Organize os qrels em camadas: um conjunto smoke de 20 consultas que roda no CI; um conjunto de regressão de 200 que roda toda noite; um conjunto profundo de 2000 que roda toda semana.

## Entregue

A lição 69 conecta o pipeline inteiro (chunker, recuperador, reranker, gerador) e executa esta avaliação sobre o sistema de ponta a ponta.

## Exercícios

1. Adicione uma quinta métrica de recuperação: hit-rate@k. Compare-a com o recall@k. Explique quando diferem.
2. Implemente uma fidelidade graduada: 0 (não sustentada), 1 (parcialmente sustentada), 2 (totalmente sustentada). Atualize a métrica de acordo.
3. Substitua o juiz simulado por uma chamada a um modelo real. Meça a discordância entre o juiz simulado e o real na fixture.
4. Adicione uma fatia por classe de consulta ("literal", "parafraseada", "multitópico"). Reporte as métricas por fatia.
5. Adicione uma métrica de "tamanho da resposta" e correlacione-a com a fidelidade. Plote a curva.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Precision@k | "Taxa de acerto sobre o recuperado" | Fração do top-k que é referência |
| Recall@k | "Taxa de acerto sobre a referência" | Fração da referência que está no top-k |
| MRR | "Posição do primeiro acerto" | Média de 1 / rank do primeiro documento relevante |
| nDCG@k | "Qualidade de ranqueamento graduada" | DCG sobre o top-k dividido pelo DCG ideal |
| Fidelidade | "Groundedness" | Fração das afirmações da resposta sustentadas pelo contexto recuperado |
| Relevância da resposta | "Tratou da pergunta?" | Se a resposta corresponde à intenção da pergunta |
| Qrels | "Rótulos de referência" | O conjunto rotulado de consultas com seus documentos e respostas de referência |

## Leitura complementar

- Buckley, Voorhees, "Evaluating Evaluation Measure Stability", SIGIR 2000 - o artigo canônico sobre métricas de ranqueamento
- Jarvelin, Kekalainen, "Cumulated Gain-based Evaluation of IR Techniques" - o artigo do nDCG
- [Ragas: Automated Evaluation of RAG Pipelines](https://docs.ragas.io)
- [Anthropic, Introducing Contextual Retrieval](https://www.anthropic.com/engineering/contextual-retrieval) - pontua a recuperação com 1 menos recall@20
- Phase 11 lição 10 - fundamentos do framework de avaliação
- Phase 19 lições 64-67 - componentes avaliados aqui
- Phase 19 lição 69 - o pipeline de ponta a ponta que esta avaliação julga
