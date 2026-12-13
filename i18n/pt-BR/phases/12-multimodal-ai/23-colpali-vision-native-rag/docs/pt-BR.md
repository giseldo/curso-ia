# ColPali e RAG de Documentos Nativo em Visão

> O RAG tradicional converte PDFs em texto, divide em blocos (chunks), gera embeddings dos blocos e armazena vetores. Cada etapa perde sinal: o OCR descarta dados de gráficos, o chunking quebra linhas de tabelas e embeddings de texto ignoram figuras. O ColPali (Faysse et al., julho de 2024) fez a pergunta mais simples: por que extrair texto afinal? Gere embeddings diretamente da imagem da página via PaliGemma, use interação tardia (late interaction) no estilo ColBERT para recuperação e preserve todo o sinal de layout, figuras, fontes e formatação que o documento carrega. Benchmarks publicados: 20–40% melhor acurácia ponta a ponta do que text-RAG em documentos visualmente ricos. ColQwen2, ColSmol e VisRAG estenderam o padrão. Esta lição percorre a tese do RAG nativo em visão e constrói um pequeno indexador estilo ColPali.

**Tipo:** Construir
**Linguagens:** Python (stdlib, indexador multi-vetor + pontuador MaxSim), TypeScript
**Pré-requisitos:** Phase 11 (LLM Engineering — RAG basics), Phase 12 · 05 (LLaVA)
**Tempo:** ~180 minutos

## Objetivos de aprendizagem

- Explicar a diferença entre recuperação por bi-encoder (um vetor por documento) e recuperação por interação tardia (muitos vetores por documento).
- Descrever a operação MaxSim do ColBERT e como o ColPali a generaliza de tokens de texto para patches de imagem.
- Construir um pequeno indexador estilo ColPali: página → embeddings de patch → MaxSim sobre embeddings de termos da consulta → páginas top-k.
- Comparar ColPali + gerador Qwen2.5-VL vs text-RAG + GPT-4 em um caso de uso de faturas / relatórios financeiros.

## O problema

O text-RAG em PDFs joga fora a maior parte do documento. O crescimento de receita do 3º trimestre de um relatório financeiro geralmente está em um gráfico; os achados de um laudo médico estão em imagens anotadas; o bloco de assinaturas de um contrato jurídico é um fato de layout, não um fato de texto.

O pipeline de text-RAG:

1. PDF → texto via OCR / pdftotext.
2. Texto → blocos de 300–500 tokens.
3. Bloco → embedding bi-encoder (um vetor).
4. Consulta do usuário → embedding → similaridade do cosseno → blocos top-k.
5. Blocos + consulta → LLM.

Cinco etapas com perda. Gráficos não são capturados. Tabelas quebram entre blocos. Layout em múltiplas colunas é achatado. Anotações de figuras desaparecem.

A solução do ColPali: pule o OCR, gere embeddings diretamente da imagem da página. Use interação tardia no estilo ColBERT para recuperação, de modo que o modelo possa atender a patches finos no momento da consulta.

## O conceito

### ColBERT (2020)

O ColBERT (Khattab & Zaharia, arXiv:2004.12832) é um método de recuperação textual. Em vez de um vetor por documento, ele produz um vetor por token. No momento da consulta:

- Tokens da consulta recebem seus próprios embeddings ($N_q$ vetores).
- Tokens do documento recebem embeddings ($N_d$ vetores, tipicamente em cache).
- Pontuação = soma sobre os tokens da consulta do máximo sobre os tokens do documento da similaridade do cosseno: $\sum_i \max_j \cos(q_i, d_j)$.

Essa é a operação MaxSim. Cada token da consulta "escolhe" o token do documento que melhor combina com ele. A pontuação final é a soma.

Prós: recall forte, lida com semântica em nível de termo. Contras: $N_d$ vetores por documento, armazenamento caro.

### ColPali

O ColPali (Faysse et al., arXiv:2407.01449) aplica o padrão ColBERT a imagens.

- Cada página é codificada pelo PaliGemma (ViT + linguagem) em embeddings de patch: $N_p$ vetores por página.
- Cada consulta do usuário (texto) é codificada em embeddings de token de consulta: $N_q$ vetores.
- Pontuação = $\sum_i \max_j \cos(q_i, p_j)$, isto é, MaxSim sobre tokens de texto da consulta e patches da imagem da página.
- Recupera as páginas top-k pela pontuação total.

Na ingestão de documentos: gere embeddings de cada página com o PaliGemma e armazene todos os embeddings de patch. No momento da consulta: gere embeddings dos tokens da consulta, calcule MaxSim contra todos os embeddings de páginas armazenados e retorne as páginas top-k.

Prós: ponta a ponta supera o text-RAG em 20–40% em documentos visualmente ricos. Cada vetor de patch captura layout e conteúdo locais.

Contras: $N_p$ patches × floats de 4 bytes × vetores de $D$ dimensões por página = armazenamento cresce rápido. Mitigado por quantização PQ / OPQ.

### ColQwen2 e ColSmol

O ColQwen2 (illuin-tech, 2024–2025) troca o PaliGemma pelo Qwen2-VL. Encoder base melhor, recuperação melhor.

O ColSmol é a variante em menor escala para uso local / edge. Um recuperador ColSmol com ~1B de parâmetros roda em GPU de consumidor.

### VisRAG

O VisRAG (Yu et al., arXiv:2410.10594) é uma variante diferente: em vez de MaxSim sobre patches, faz pooling de cada página em um único vetor com um VLM e depois recupera via bi-encoder. Indexação mais rápida + menor armazenamento, recall mais fraco.

O trade-off qualidade vs custo: ColPali para qualidade, VisRAG para escala.

### M3DocRAG

O M3DocRAG (Cho et al., arXiv:2411.04952) estende a recuperação multimodal para raciocínio multi-página e multi-documento. Recupera páginas entre documentos e compõe um contexto multi-página para o VLM.

### ViDoRe — o benchmark

O benchmark companheiro do ColPali. Visual Document Retrieval Evaluation. As tarefas incluem relatórios financeiros, artigos científicos, documentos administrativos, prontuários médicos e manuais. Métrica: nDCG@5.

O ColPali-v1 atinge ~80% nDCG@5 no ViDoRe; text-RAG nos mesmos documentos atinge ~50–60%.

### O pipeline de RAG ponta a ponta

Para um RAG nativo em visão:

1. Ingestão: PDF → imagens de página → codificação PaliGemma → armazenar todos os embeddings de patch.
2. Consulta: texto do usuário → embeddings de token da consulta → MaxSim contra todas as páginas indexadas → páginas top-k.
3. Geração: imagens das páginas top-k + consulta → VLM (Qwen2.5-VL ou Claude) → resposta.

Sem OCR em lugar nenhum. Figuras, gráficos, fontes e layout fluem diretamente para a resposta.

### Matemática de armazenamento

Um relatório financeiro de 50 páginas com 729 patches por página e embeddings de 128 dimensões:

- ColPali: 50 * 729 * 128 * 4 bytes = ~18 MB brutos, ~2,3 MB após PQ 8x.
- Text-RAG: 50 blocos * 768-dim * 4 bytes = ~150 kB.

O ColPali usa ~120x mais armazenamento bruto por documento. Em escala, OPQ / PQ 8x reduz para ~15x, geralmente tolerável.

### Quando o text-RAG ainda vence

- Documentos puramente textuais sem sinal de layout (artigos de wiki, logs de chat). Text-RAG é mais simples e mais barato em armazenamento.
- Arquivos de muitos milhões de páginas onde o armazenamento domina o custo.
- Requisitos regulatórios estritos que exigem texto de OCR extraível junto com a recuperação.

Para todo o resto em 2026 — relatórios financeiros, artigos científicos, contratos jurídicos, prontuários médicos, documentação de UX — o RAG nativo em visão vence.

```figure
mm-maxsim
```

## Use na prática

`code/main.py`:

- Encoder de patches simples: mapeia uma "página" (pequena grade de vetores de características) para um array de embeddings de patch.
- Pontuador MaxSim: calcula a pontuação no estilo ColBERT entre um conjunto de embeddings de tokens da consulta e um conjunto de patches da página.
- Indexa 5 páginas de exemplo, executa 3 consultas e retorna o top-k com pontuações.

## Entregue

Esta lição produz `outputs/skill-vision-rag-designer.md`. Dado um projeto de RAG para documentos, escolhe ColPali / ColQwen2 / VisRAG / text-RAG e dimensiona o armazenamento.

## Exercícios

1. Um relatório anual de 200 páginas a 729 patches por página, embeddings de 128 dimensões, floats de 4 bytes. Calcule o armazenamento bruto e o armazenamento comprimido com PQ (8x).

2. MaxSim é $\sum_i \max_j \cos(q_i, p_j)$. O que essa soma captura que uma simples similaridade média não captura?

3. O ColPali indexa páginas como conjuntos de patches. O que muda se indexarmos no nível de palavra (como o ColBERT faz)? Quais os trade-offs?

4. Projete o pipeline ponta a ponta para um corpus de 1M de páginas com orçamento de latência de 500ms por consulta. Escolha ColQwen2 / VisRAG e justifique.

5. Leia o M3DocRAG (arXiv:2411.04952). Descreva o padrão de atenção multi-página e como ele difere da recuperação de página única do ColPali.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Interação tardia (Late interaction) | "Estilo ColBERT" | Recuperação usando embeddings por token ou por patch + MaxSim, não um único vetor por doc |
| MaxSim | "Máximo sobre patches" | Para cada token da consulta, escolhe o token do documento de maior similaridade; soma pela consulta |
| Bi-encoder | "Vetor único" | Um vetor por documento; mais rápido, mas perde granularidade |
| Multi-vetor | "Muitos vetores por doc" | Armazena $N_p$ vetores por documento / página; custo de armazenamento cresce, mas recall melhora |
| Embedding de patch | "Característica de página" | Um vetor por patch de imagem vindo de um encoder VLM, armazenado em cache por página |
| ViDoRe | "Benchmark de docs visuais" | Suíte de benchmark do ColPali para recuperação visual de documentos |
| Quantização PQ | "Product quantization" | Compressão que mantém a similaridade vetorial enquanto reduz o armazenamento ~8x |

## Leitura complementar

- [Faysse et al. — ColPali (arXiv:2407.01449)](https://arxiv.org/abs/2407.01449)
- [Khattab & Zaharia — ColBERT (arXiv:2004.12832)](https://arxiv.org/abs/2004.12832)
- [Yu et al. — VisRAG (arXiv:2410.10594)](https://arxiv.org/abs/2410.10594)
- [Cho et al. — M3DocRAG (arXiv:2411.04952)](https://arxiv.org/abs/2411.04952)
- [illuin-tech/colpali GitHub](https://github.com/illuin-tech/colpali)
