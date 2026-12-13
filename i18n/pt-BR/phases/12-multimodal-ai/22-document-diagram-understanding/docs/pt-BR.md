# Compreensão de Documentos e Diagramas

> Documentos não são fotos. Um PDF, artigo científico, fatura ou formulário manuscrito tem layout, tabelas, diagramas, notas de rodapé, cabeçalhos e estrutura semântica que a compreensão simples de imagens não consegue capturar. A pilha pré-VLM era um pipeline: Tesseract OCR + LayoutLMv3 + heurísticas de extração de tabelas. A onda de VLMs substituiu isso por modelos sem OCR — Donut (2022), Nougat (2023), DocLLM (2023) — que emitem marcação estruturada diretamente. Em 2026, a fronteira é simplesmente "fornecer a imagem da página ao Claude Opus 4.7 a 2576px nativo", e a saída em marcação estruturada vem de graça. Esta lição percorre o arco das três eras da IA para documentos.

**Tipo:** Construir
**Linguagens:** Python (stdlib, esqueleto de parser de documentos sensível ao layout), TypeScript
**Pré-requisitos:** Phase 12 · 05 (LLaVA), Phase 5 (NLP)
**Tempo:** ~180 minutos

## Objetivos de aprendizagem

- Explicar as três eras da IA para documentos: pipeline de OCR, sem OCR (OCR-free) e VLM nativo.
- Descrever os três fluxos de entrada do LayoutLMv3: texto, layout (bbox) e patches de imagem, com mascaramento unificado.
- Comparar Donut (sem OCR, imagem → marcação), Nougat (artigo científico → LaTeX), DocLLM (generativo sensível ao layout) e PaliGemma 2 (VLM nativo).
- Escolher um modelo de documentos para uma nova tarefa (faturas, artigos científicos, formulários manuscritos, recibos em chinês).

## O problema

"Entenda este PDF" é enganosamente difícil. A informação está distribuída em:

- Conteúdo textual (90% do sinal).
- Layout (cabeçalhos, notas de rodapé, barras laterais, formato em duas colunas).
- Tabelas (linhas, colunas, células mescladas).
- Figuras e diagramas.
- Anotações manuscritas.
- Fontes e tipografia (título vs corpo).

O OCR bruto despeja o texto e perde o resto. Um sistema que lida com faturas precisa saber que "Total: $1,245" veio do canto inferior direito, não de uma nota de rodapé.

## O conceito

### Era 1 — Pipeline de OCR (pré-2021)

A pilha clássica:

1. PDF → imagem por página.
2. Tesseract (ou OCR comercial) extrai texto com caixas delimitadoras (bounding boxes) por palavra.
3. Analisador de layout identifica blocos (cabeçalho, tabela, parágrafo).
4. Reconhecedor de estrutura de tabela analisa tabelas.
5. Regras de domínio + regex extraem campos.

Funciona para texto impresso limpo. Quebra em caligrafia, digitalizações inclinadas, tabelas complexas e escritas não latinas. Cada modo de falha exige um caminho de exceção customizado.

### TrOCR (2021)

O TrOCR (Li et al., arXiv:2109.10282) substituiu a CNN-CTC clássica do Tesseract por um transformer encoder-decoder treinado em imagens de texto sintéticas + reais. Vitória clara em texto manuscrito e multilíngue. Ainda é um pipeline (detector, depois TrOCR, depois layout), mas a etapa de OCR melhorou drasticamente.

### Era 2 — Sem OCR (2022–2023)

Os primeiros modelos sem OCR (OCR-free) disseram: pule a detecção completamente e mapeie pixels de imagem diretamente para saída estruturada.

Donut (Kim et al., arXiv:2111.15664):
- Transformer encoder-decoder, o encoder é Swin-B.
- A saída é JSON para compreensão de formulários, markdown para sumarização ou qualquer schema específico da tarefa.
- Sem OCR, sem layout, sem detecção.

Nougat (Blecher et al., arXiv:2308.13418):
- Treinado especificamente em artigos científicos.
- A saída é LaTeX / markdown.
- Lida com equações, layout de múltiplas colunas e figuras.
- O modelo que todo parser de arXiv chama.

Esses são especialistas, não generalistas. O Donut falha em um artigo científico; o Nougat falha em uma fatura.

### LayoutLMv3 (2022)

Uma trilha diferente. O LayoutLMv3 (Huang et al., arXiv:2204.08387) mantém o OCR, mas adiciona compreensão de layout:

- Três fluxos de entrada: tokens de texto do OCR, caixas delimitadoras 2D por token e patches de imagem.
- Objetivo de treinamento mascarado nas três modalidades (texto mascarado, patches mascarados, layout mascarado).
- A jusante: classificação, extração de entidades, QA de tabelas.

O LayoutLMv3 é o ápice da compreensão de documentos baseada em OCR. Forte em formulários e faturas. Exige OCR a montante. Melhor acurácia pré-VLM em benchmarks padronizados de documentos.

### DocLLM (2023)

O DocLLM (Wang et al., arXiv:2401.00908, submetido em 31 de dezembro de 2023, razão pela qual o ID carrega prefixo de janeiro de 2024) é o irmão generativo do LayoutLM. Gera respostas livres condicionadas em tokens de layout. Melhor para QA em documentos; ainda depende de entrada de OCR.

### Era 3 — VLM nativo (2024+)

Os VLMs de 2024 ficaram bons o suficiente para substituir o pipeline inteiro. Forneça a imagem completa da página em alta resolução para um VLM, faça a pergunta e obtenha a resposta.

- LLaVA-NeXT 336-tile AnyRes funciona para documentos pequenos.
- A resolução dinâmica do Qwen2.5-VL lida nativamente com 2048+ pixels.
- O Claude Opus 4.7 suporta documentos de 2576px.
- O PaliGemma 2 (dezembro de 2024) treina especificamente para documentos + caligrafia.

A lacuna entre VLM nativo e pipeline de OCR fechou rapidamente. Em 2026, o VLM nativo vence em:

- Texto em cena (manuscrito + impresso, escritas mistas).
- Tabelas complexas com células mescladas.
- Equações matemáticas embutidas no texto.
- Figuras com anotações de texto.

Pipelines de OCR ainda vencem em:

- Cargas de trabalho de digitalização pura em escala massiva, onde a latência por página importa.
- Confiabilidade de pipeline (falhas determinísticas vs alucinações de VLM).
- Ambientes regulados que exigem saída de OCR auditável.

### A fronteira Claude 4.7 / GPT-5

Com entrada nativa de 2576 pixels, VLMs de fronteira fazem compreensão de documentos com acurácia próxima à humana. Os números de benchmark do início de 2026:

- DocVQA: Claude 4.7 ~95,1, PaliGemma 2 ~88,4, Nougat ~77,3, LayoutLMv3 em pipeline ~83.
- ChartQA: Claude 4.7 ~92,2, GPT-4V ~78.
- VisualMRC: Claude 4.7 ~94.

A lacuna para modelos fechados é principalmente resolução e escala do LLM base. Modelos abertos de 7B ficam alguns pontos atrás, mas estão alcançando.

### Equações matemáticas e saída em LaTeX

Artigos científicos precisam de saída exata em LaTeX para equações. O Nougat foi treinado para isso. VLMs treinados com alvos em LaTeX (Qwen2.5-VL-Math, derivados do Nougat) produzem LaTeX utilizável. Sem treinamento explícito em LaTeX, VLMs produzem transcrições legíveis, porém imprecisas.

Para pipelines de artigos científicos em 2026: encadeie o Nougat no PDF e depois um VLM nas páginas complicadas.

### Caligrafia

Ainda é a subtarefa mais difícil. Impresso + manuscrito misturados (anotações médicas, formulários preenchidos) é onde pipelines de OCR ainda superam VLMs em custo. VLMs apenas para manuscritos estão melhorando (Claude 4.7, PaliGemma 2).

### Receita de 2026

Para um novo projeto de IA para documentos:

- Faturas puramente impressas em escala: LayoutLMv3 + regras, custo-eficiente.
- Documentos mistos (científico + manuscrito + formulários): VLM nativo (PaliGemma 2 ou Qwen2.5-VL).
- Ingestão completa do arXiv: Nougat para matemática, VLM para figuras.
- Regulatório: pipeline de OCR + validador VLM para verificação cruzada.

```figure
mm-doc-layout
```

## Use na prática

`code/main.py`:

- Um tokenizer simples sensível ao layout: dados pares (texto, bbox), produz a entrada no estilo LayoutLMv3.
- Um gerador de schema de tarefa estilo Donut: template JSON para formulários.
- Uma comparação de orçamentos de tokens por página entre pipeline de OCR, Donut, Nougat e VLM nativo.

## Entregue

Esta lição produz `outputs/skill-document-ai-stack-picker.md`. Dado um projeto de IA para documentos (domínio, escala, qualidade, regulatório), escolhe entre pipeline de OCR, especialista sem OCR e VLM nativo.

## Exercícios

1. Seu projeto tem 10M de faturas por dia. Qual pilha minimiza o custo por página sem perder acurácia?

2. Por que o LayoutLMv3 supera VLMs puramente CLIP em QA de formulários, mas tem desempenho inferior em texto em cena? Do que o fluxo de bbox abre mão?

3. O Nougat gera LaTeX. Proponha um caso de teste em que a saída VLM nativa supere o Nougat em fidelidade de LaTeX e um caso em que o Nougat vença.

4. Leia o artigo do PaliGemma 2 (Google, 2024). Qual foi a adição-chave de dados de treinamento que elevou a acurácia em documentos em relação ao PaliGemma 1?

5. Projete um híbrido seguro para ambiente regulatório: pipeline de OCR como primário, VLM como verificação cruzada secundária. Como você resolve discordâncias?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Pipeline de OCR | "Estilo Tesseract" | Pilha em estágios: detectar -> OCR -> layout -> regras; determinística, frágil |
| Sem OCR (OCR-free) | "Estilo Donut" | Transformer imagem-para-saída que pula OCR explícito; modelo único |
| Sensível ao layout | "LayoutLM" | Entrada inclui coordenadas bbox por token; mascaramento unificado entre modalidades |
| VLM nativo | "VLM de fronteira" | Fornecer imagem da página diretamente ao VLM Claude/GPT/Qwen em alta resolução; sem pipeline |
| DocVQA | "Benchmark de documentos" | Padrão de VQA para documentos; pontuação mais citada |
| Saída em marcação | "LaTeX / MD" | Formato de saída estruturado em vez de texto livre; habilita automação a jusante |

## Leitura complementar

- [Li et al. — TrOCR (arXiv:2109.10282)](https://arxiv.org/abs/2109.10282)
- [Blecher et al. — Nougat (arXiv:2308.13418)](https://arxiv.org/abs/2308.13418)
- [Huang et al. — LayoutLMv3 (arXiv:2204.08387)](https://arxiv.org/abs/2204.08387)
- [Kim et al. — Donut (arXiv:2111.15664)](https://arxiv.org/abs/2111.15664)
- [Wang et al. — DocLLM (arXiv:2401.00908)](https://arxiv.org/abs/2401.00908)
