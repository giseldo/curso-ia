# Estratégias de Chunking, Comparadas

> O chunking decide o que seu recuperador poderá encontrar. Erre os limites e nenhum modelo de embedding, nenhum reranker, nenhum LLM conseguirá reparar o dano downstream.

**Tipo:** Build
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 11 lições 04 (embeddings), 06 (RAG), 07 (RAG avançado); Fase 19 fundamentos da Trilha B (lições 20-29)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Implementar cinco estratégias de chunking do zero: janela fixa, sentença, divisão recursiva, agrupamento semântico e cabeçalhos estruturais de markdown.
- Medir recall@k em um corpus de fixture com trechos de resposta rotulados como referência (gold-labeled) e explicar por que uma estratégia vence em prosa e outra vence em documentos técnicos.
- Ler uma distribuição de comprimento de chunks e reconhecer os modos de falha que cada estratégia injeta: sentenças órfãs, cortes no meio de símbolos, chunks apenas de cabeçalho, deriva semântica.
- Escolher um padrão para um novo corpus sem executar o benchmark, inspecionando três propriedades: tipo de documento, comprimento médio de parágrafo e se o formato carrega estrutura explícita.

## O problema

Todo pipeline de RAG começa cortando documentos de origem em pedaços pequenos o suficiente para que um modelo de embedding os comporte e grandes o suficiente para que cada pedaço carregue uma ideia autocontida. A escolha de onde cortar não é um hiperparâmetro. É o limite superior do que o recuperador poderá retornar.

Uma consulta que pergunta "como é o limiar de abortamento de orçamento" só pode ter sucesso se o chunk que contém o limiar de abortamento for alcançável. Se o divisor de janela fixa cortou o valor do limiar do contexto ao redor, o embedding se move para um cluster diferente, a pontuação BM25 cai, os rerankers veem ruído e a resposta que o LLM gera está errada. O artigo de 2024 "LongRAG: Enhancing Retrieval-Augmented Generation with Long-context LLMs" mediu uma variação absoluta de 35% no recall de recuperação puramente pela escolha do chunking. O trabalho subsequente em 2025 sobre cabeçalhos contextuais de chunks diminuiu a lacuna, mas não a fechou.

Esta lição constrói cinco estratégias lado a lado, executa-as contra um corpus de fixture com trechos de resposta gold-labeled e permite que você leia os números de recall por conta própria.

## O conceito

```mermaid
flowchart LR
  Doc[Documento de origem] --> S1[Janela Fixa]
  Doc --> S2[Sentença]
  Doc --> S3[Divisão Recursiva]
  Doc --> S4[Cluster Semântico]
  Doc --> S5[Markdown Estrutural]
  S1 --> Chunks1[Chunks]
  S2 --> Chunks2[Chunks]
  S3 --> Chunks3[Chunks]
  S4 --> Chunks4[Chunks]
  S5 --> Chunks5[Chunks]
  Chunks1 --> Index[Índice de Embedding]
  Chunks2 --> Index
  Chunks3 --> Index
  Chunks4 --> Index
  Chunks5 --> Index
  Index --> Eval[Recall@k vs Trechos Gold]
```

### Janela fixa

A linha de base por força bruta. Corta a cada N caracteres. Opcionalmente sobrepõe (overlap) para que uma sentença cortada na posição N apareça inteira dentro do chunk que começa na posição N - overlap. Rápido, determinístico, terrível nos limites. Use-o como controle, não como padrão.

### Sentença

Divide nos limites de sentença com uma regex ou uma máquina de estados simples. Empacota uma ou mais sentenças em um chunk até um orçamento alvo de caracteres. Para de cortar no meio das palavras. Ainda corta no meio de parágrafos e no meio de seções. O padrão em muitos pipelines de RAG iniciais e uma escolha razoável para prosa sem outra estrutura.

### Divisão recursiva

A estratégia hierárquica popularizada pelas bibliotecas da era de 2023. Tenta dividir primeiro pelo separador mais forte (quebra de linha dupla, parágrafo), recorre ao próximo (quebra de linha simples), depois a sentenças e, por fim, a caracteres. A recursão termina quando o chunk cabe no orçamento. Forte em documentos que têm estrutura inconsistente porque se adapta por região.

### Agrupamento semântico

Faz o embedding de cada sentença. Agrupa sentenças contíguas que compartilham um centroide de tópico. Corta sempre que a similaridade contínua com o centroide cai abaixo de um limiar. Os limites refletem o significado, não caracteres. Mais lento para construir e dependente do modelo de embedding, mas resiliente contra documentos que mudam de assunto dentro de um parágrafo.

### Cabeçalhos estruturais de markdown

Para documentos que carregam estrutura explícita (markdown, reStructuredText, seções numeradas estilo RFC), corta nos limites de cabeçalho. Cada chunk se torna o cabeçalho mais tudo abaixo dele até o próximo cabeçalho do mesmo nível ou superior. Menores chunks por tópico, mas disponível apenas quando o corpus é bem-formado.

### Como o recall@k mede a escolha de limite

Uma consulta gold-labeled carrega os deslocamentos exatos de caracteres do trecho de resposta dentro do documento de origem. Após o chunking, você pergunta: algum dos top-k chunks que o recuperador retornou se sobrepõe ao trecho gold? Se sim, recall@k para essa consulta é 1. Se não, é 0. Faça a média no conjunto de consultas. Execute a mesma avaliação para cada estratégia e a dispersão mostra qual política de limites sobrevive ao corpus que você tem.

```figure
ci-chunk-boundaries
```

## Construa na prática

`code/main.py` implementa:

- `fixed_window(text, size, overlap)` - a linha de base.
- `sentence_chunks(text, target)` - empacotador simples de sentenças.
- `recursive_split(text, separators, target)` - recursão hierárquica.
- `semantic_chunks(text, similarity_threshold)` - agrupamento baseado em centroide em cima de um embedding simulado determinístico.
- `structural_markdown(text)` - divisor ciente de cabeçalhos.
- `mock_embed(text, dim)` - um embedding baseado em hash para que o loop execute offline.
- `DenseIndex` - o mesmo formato usado na lição de recuperação híbrida da Trilha B da Fase 19.
- `eval_recall(strategy, corpus, queries, k)` - o loop de comparação.
- Um `main()` que executa cada estratégia no corpus de fixture e imprime uma tabela de recall@k.

Execute:

```bash
python3 code/main.py
npx tsx code/main.ts
```

A saída é uma pequena tabela com uma linha por estratégia e uma coluna por k. Sentença perde no fixture estruturado. Markdown estrutural vence no fixture markdown. Recursiva se sustenta no fixture misto porque a recursão se adapta. Agrupamento semântico vence no fixture de prosa onde não há pistas estruturais úteis.

## Modos de falha que a tabela não esconderá

**Sentenças órfãs.** O empacotamento de sentenças produz chunks que perdem a sentença de tópico. O embedding então aponta para o cluster errado.

**Cortes no meio de símbolos.** Janela fixa dentro de código ou YAML dividirá um identificador ao meio. As duas metades geram embeddings de ruído.

**Chunks apenas de cabeçalho.** Markdown estrutural emite um chunk contendo apenas `## Title`. Filtre esses ou anexe o primeiro parágrafo do próximo chunk.

**Deriva semântica.** O agrupamento semântico corta de menos quando o corpus está uniformemente no mesmo tópico. Um chunk de 5000 caracteres empacota muitas respostas específicas em um embedding difuso. Combine o semântico com um limite rígido de caracteres.

**Embeddings obsoletos.** O agrupamento semântico usa um modelo de embedding. Se você mudar o modelo, também muda os chunks. Fixe o modelo de chunk separadamente do modelo de recuperação ou reconstrua o índice em conjunto.

## Escolhendo um padrão sem executar o benchmark

Três propriedades decidem o chunker padrão para um novo corpus.

| Propriedade | Valor | Padrão |
|-------------|-------|--------|
| Tipo de documento | Prosa sem estrutura | Divisão recursiva, alvo 800 |
| Tipo de documento | Markdown / RFC / Docs de API | Markdown estrutural |
| Tipo de documento | Código | Ciente de AST (fora de escopo; veja Fase 19 lição 02) |
| Comprimento do parágrafo | Longo, tópico único | Sentença, alvo 500 |
| Comprimento do parágrafo | Curto, tópicos mistos | Semântico, limiar 0.6 |

Na dúvida, escolha divisão recursiva. É a linha de base de estratégia única mais forte.

## Use na prática

Padrões de produção:

- Execute a avaliação antes de enviar um novo pipeline; não confie na estratégia padrão da sua biblioteca.
- Reexecute a avaliação sempre que mudar o modelo de embedding ou a mistura do corpus; o vencedor depende do corpus.
- Persista o nome da estratégia nos metadados de cada chunk para que você possa atribuir regressões mais tarde.

## Entregue

O sistema RAG ponta a ponta da Trilha F na lição 69 usa o chunker selecionado aqui como seu primeiro estágio. O harness de avaliação na lição 68 lê recall@k do mesmo formato que `eval_recall` retorna nesta lição. Escolha a estratégia que vence no seu corpus e passe-a adiante.

## Exercícios

1. Adicione uma sexta estratégia: janela de tokens usando `tiktoken` em vez de contagem de caracteres. Compare contra janela fixa no mesmo fixture.
2. Injete uma fração de 30% de blocos de código no fixture de prosa. Execute a tabela novamente. Explique por que todas as estratégias, exceto markdown estrutural, perdem recall.
3. Substitua o embedding determinístico pelo do provedor real do seu projeto. Meça o delta de recall do agrupamento semântico. Reporte se a diferença entre as estratégias aumenta ou diminui.
4. Adicione um campo `summary` por chunk: uma descrição de centroide de uma sentença. Execute a avaliação novamente com o resumo anexado ao corpo do chunk. Meça o ganho de recall.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Recall@k | "Pegamos o chunk certo?" | Fração de consultas em que qualquer um dos top-k chunks se sobrepõe ao trecho de resposta gold |
| Sobreposição de chunk | "Janela deslizante" | Reincluir os últimos N caracteres do chunk anterior no próximo chunk |
| Divisor estrutural | "Chunks cientes de cabeçalho" | Cortar nos limites H1/H2/H3; o texto do cabeçalho faz parte do chunk |
| Chunker semântico | "Chunks cientes de tópico" | Fazer embedding de sentenças, agrupar por similaridade de centroide, cortar na deriva |
| Deriva de centroide | "Mudança de tópico" | Similaridade de cosseno entre a média móvel e a próxima sentença cai abaixo de um limiar |

## Leitura complementar

- [LongRAG: Enhancing Retrieval-Augmented Generation with Long-context LLMs (arXiv 2406.15319)](https://arxiv.org/abs/2406.15319)
- [Anthropic, Contextual Retrieval](https://www.anthropic.com/news/contextual-retrieval)
- [LlamaIndex, Chunking strategies for production RAG](https://docs.llamaindex.ai/en/stable/optimizing/production_rag/)
- Fase 11 lição 06 - fundamentos de RAG
- Fase 11 lição 07 - RAG avançado
- Fase 19 lição 65 - recuperação híbrida que ranqueia os chunks produzidos aqui
- Fase 19 lição 68 - o harness de avaliação que pontua a escolha de estratégia em produção
