# Capstone 04 — QA Multimodal de Documentos (PDFs, Tabelas e Gráficos com Visão Primeiro)

> A fronteira de QA de documentos em 2026 se afastou do modelo OCR-depois-texto e foi para interação tardia com visão primeiro. ColPali, ColQwen2.5 e ColQwen3-omni tratam cada página de PDF como uma imagem, geram embeddings com interação tardia multi-vetor e deixam a consulta prestar atenção diretamente nos patches. Em relatórios financeiros 10-K, artigos científicos e anotações manuscritas, esse padrão supera o OCR-primeiro por uma grande margem. Construa o pipeline de ponta a ponta em 10 mil páginas e publique a comparação lado a lado contra OCR-depois-texto.

**Tipo:** Capstone
**Linguagens:** Python (pipeline), TypeScript (UI do visualizador, estrutura de recuperação)
**Pré-requisitos:** Fase 4 (visão computacional), Fase 5 (NLP), Fase 7 (transformers), Fase 11 (engenharia de LLMs), Fase 12 (multimodal), Fase 17 (infraestrutura)
**Fases exercitadas:** P4 · P5 · P7 · P11 · P12 · P17
**Tempo:** 30 horas

## O problema

Empresas acumulam PDFs que pipelines de OCR estragam: formulários 10-K escaneados com tabelas rotacionadas, artigos científicos densos em equações, gráficos que só fazem sentido como imagens e anotações manuscritas. Tratar esses documentos como texto primeiro significa perder metade do sinal. A resposta de 2026 é a recuperação multi-vetor de interação tardia em imagens brutas de páginas. O ColPali (Illuin Tech) introduziu a técnica; ColQwen2.5-v0.2 e ColQwen3-omni elevaram a acurácia. No ViDoRe v3, a recuperação com visão primeiro pontua acima de OCR-depois-texto por margens expressivas — e a diferença aumenta em gráficos, tabelas e escrita à mão.

O trade-off é armazenamento e latência. Um embedding ColQwen tem ~2048 vetores de patch por página, não um único vetor de 1024 dimensões. O armazenamento bruto explode. O DocPruner (2026) traz 50% de poda sem perda mensurável de acurácia. Você vai indexar 10 mil páginas, medir nDCG@5 no ViDoRe v3, servir respostas abaixo de 2s e comparar diretamente contra uma baseline de OCR-depois-texto.

## O conceito

Interação tardia significa que cada token da consulta é pontuado contra cada token de patch, e a pontuação máxima por token da consulta é somada. Você obtém correspondência refinada sem precisar de um único vetor agrupado (pooled). Um índice multi-vetor (Vespa, Qdrant multi-vector ou AstraDB) armazena os embeddings por patch e executa MaxSim no momento da recuperação.

O respondedor é um modelo visão-linguagem (VLM) que recebe a consulta mais as top-k páginas recuperadas como imagens e escreve uma resposta com regiões de evidência (caixas delimitadoras ou referências de página). Qwen3-VL-30B, Gemini 2.5 Pro e InternVL3 são as escolhas de fronteira em 2026. Para equações e notação científica, um fallback de OCR (Nougat, dots.ocr) é acoplado como um canal de texto opcional.

A avaliação é uma matriz bidimensional. Um eixo: tipo de conteúdo (parágrafos de texto simples, tabelas densas, gráficos de barra/linha, notas manuscritas, equações). Outro eixo: abordagem de recuperação (interação tardia com visão primeiro vs OCR-depois-texto vs híbrido). Cada célula recebe nDCG@5 e acurácia de resposta. O relatório é o entregável.

## Arquitetura

```
PDFs -> page renderer (PyMuPDF, 180 DPI)
           |
           v
  ColQwen2.5-v0.2 embed (multi-vector per page, ~2048 patches)
           |
           +------> DocPruner 50% compression
           |
           v
   multi-vector index (Vespa or Qdrant multi-vector)
           |
query ----+----> retrieve top-k pages (MaxSim)
           |
           v
  VLM answerer: Qwen3-VL-30B | Gemini 2.5 Pro | InternVL3
    inputs: query + top-k page images + optional OCR text
           |
           v
  answer with cited page numbers + evidence regions
           |
           v
  Streamlit / Next.js viewer: highlighted boxes on source page
```

## Stack

- Renderização de páginas: PyMuPDF (fitz) a 180 DPI, normalizado para retrato
- Modelo de interação tardia: ColQwen2.5-v0.2 ou ColQwen3-omni (time vidore no Hugging Face)
- Índice: Vespa com campo multi-vetor, ou Qdrant multi-vector, ou AstraDB com MaxSim
- Poda: política DocPruner 2026 (mantém patches de alta variância, 50% de compressão com < 0,5% de perda de acurácia)
- Fallback de OCR (equações / tabelas densas): dots.ocr ou Nougat
- VLM respondedor: Qwen3-VL-30B auto-hospedado ou Gemini 2.5 Pro hospedado; InternVL3 como fallback
- Avaliação: benchmark ViDoRe v3, M3DocVQA para raciocínio multi-página
- UI do visualizador: Next.js 15 com sobreposição em canvas para regiões de evidência

```figure
ce-late-interaction
```

## Construa na prática

1. **Ingestão.** Percorra um corpus de 10 mil páginas PDF entre 10-Ks, artigos científicos e documentos escaneados. Renderize cada página para um PNG de 1536x2048. Persista `{doc_id, page_num, image_path}`.

2. **Geração de embeddings.** Execute ColQwen2.5-v0.2 em cada imagem de página. Formato de saída: ~2048 embeddings de patch com dimensão 128. Aplique o DocPruner para manter a metade de maior sinal. Grave no campo multi-vetor do Vespa ou no Qdrant multi-vector.

3. **Consulta.** Para cada consulta recebida, gere embeddings com a torre de consulta (embeddings em nível de token). Execute MaxSim contra o índice: para cada token da consulta, pegue o produto escalar máximo sobre os embeddings de patch da página e some. Retorne as top-k páginas.

4. **Síntese.** Chame Qwen3-VL-30B com a consulta e as top-5 imagens de página. Prompt: "Responda usando apenas as páginas fornecidas. Cite cada afirmação por (doc_id, page) e nomeie a região (figura, tabela, parágrafo)."

5. **Regiões de evidência.** Pós-processe a resposta para extrair as regiões citadas. Se o VLM emitir caixas delimitadoras (o Qwen3-VL emite), renderize-as como sobreposições no visualizador.

6. **Fallback de OCR.** Para páginas identificadas como densas em equações (heurística baseada na variância da imagem), execute Nougat ou dots.ocr e passe o texto do OCR como um canal extra junto à imagem.

7. **Avaliação.** Execute ViDoRe v3 (nDCG@5 de recuperação) e M3DocVQA (acurácia de QA multi-página). Execute também o pipeline OCR-depois-texto no mesmo corpus com o mesmo sintetizador. Produza uma matriz tipo de conteúdo × abordagem.

8. **UI.** Protótipo em Streamlit primeiro; visualizador de produção em Next.js 15 com sobreposição de região de evidência página a página.

## Use na prática

```
$ doc-qa ask "what was the 2024 operating margin change for segment EMEA?"
[retrieve]   top-5 pages in 320ms (ColQwen2.5, MaxSim, Vespa)
[synth]      qwen3-vl-30b, 1.4s, cited (form-10k-2024, p. 88) + (..., p. 92)
answer:
  EMEA operating margin moved from 18.2% to 16.8%, a 140bp decline.
  cited: 10-K-2024.pdf p.88 (Table 4, Segment Operating Margin)
         10-K-2024.pdf p.92 (MD&A, Operating Performance)
[viewer]     open with highlighted bounding boxes overlaid on p.88 Table 4
```

## Entregue

`outputs/skill-doc-qa.md` descreve o entregável: um sistema de QA multimodal de documentos com visão primeiro, ajustado a um corpus específico e avaliado contra uma baseline OCR-depois-texto no ViDoRe v3.

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | Acurácia no ViDoRe v3 / M3DocVQA | Números de benchmark vs baseline OCR-texto e leaderboard publicado |
| 20 | Fundamentação das regiões de evidência | Fração das regiões citadas que realmente contêm o trecho da resposta |
| 20 | Engenharia de armazenamento e latência | Taxa de compressão do DocPruner, p95 do índice, p95 de resposta |
| 20 | Raciocínio multi-página | Acurácia em um conjunto rotulado manualmente de 100 perguntas multi-página |
| 15 | UX de inspeção da fonte | Clareza do visualizador, fidelidade da sobreposição, ferramentas de comparação lado a lado |
| **100** | | |

## Exercícios

1. Compare ColQwen2.5-v0.2 vs ColQwen3-omni no mesmo corpus. Quais páginas um acerta e o outro erra? Adicione uma tag de "classe de conteúdo" ao índice para rotear por tipo.

2. Pode embeddings agressivamente (75%, 90%). Encontre o precipício de compressão: o ponto em que o nDCG@5 no ViDoRe cai abaixo da baseline de OCR.

3. Construa um híbrido: execute OCR-depois-texto e ColQwen em paralelo, funda com RRF e re-ranqueie com um cross-encoder. O híbrido supera ambos isolados? Onde ele ajuda mais?

4. Troque Qwen3-VL-30B por um VLM menor (Qwen2.5-VL-7B). Meça a curva de acurácia por dólar.

5. Adicione suporte a anotações manuscritas. Renderize o corpus manuscrito, gere embeddings com ColQwen e meça a recuperação. Compare contra um pipeline de OCR de manuscritos.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Late interaction | "Recuperação estilo ColPali" | Tokens da consulta pontuam contra patches da página independentemente; MaxSim agrega |
| Multi-vector | "Embedding por patch" | Cada documento tem muitos vetores, não um único vetor agrupado |
| MaxSim | "Pontuação de interação tardia" | Para cada token da consulta, pega a similaridade máxima sobre os vetores do documento e soma |
| DocPruner | "Compressão de patches" | Poda de 2026 que mantém 50% dos patches com perda de acurácia desprezível |
| ViDoRe v3 | "Benchmark de recuperação de documentos" | O padrão de 2026 para medir recuperação visual de documentos |
| Evidence region | "Caixa delimitadora citada" | Uma bbox na página fonte que localiza o trecho da resposta |
| OCR fallback | "Canal de equações" | Pipeline de texto usado junto à visão para páginas densas em equações ou tabelas |

## Leitura adicional

- [Repositório ColPali (Illuin Tech)](https://github.com/illuin-tech/colpali) — referência de recuperação de documentos por interação tardia
- [Artigo ColPali (arXiv:2407.01449)](https://arxiv.org/abs/2407.01449) — o artigo metodológico fundamental
- [Família ColQwen no Hugging Face](https://huggingface.co/vidore) — checkpoints prontos para produção
- [M3DocRAG (Adobe)](https://arxiv.org/abs/2411.04952) — baseline de RAG multimodal multi-página
- [Tutorial multi-vetor do Vespa](https://docs.vespa.ai/en/colpali.html) — stack de serviço de referência
- [Suporte multi-vetor do Qdrant](https://qdrant.tech/documentation/concepts/vectors/#multivectors) — índice alternativo
- [AstraDB multi-vetor](https://docs.datastax.com/en/astra-db-serverless/databases/vector-search.html) — índice gerenciado alternativo
- [Nougat OCR](https://github.com/facebookresearch/nougat) — fallback de OCR capaz de ler equações
