# Sumarização de Texto

> Sistemas extrativos dizem o que o documento disse. Sistemas abstrativos dizem o que o autor quis dizer. Tarefas diferentes, armadilhas diferentes.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 02 (BoW + TF-IDF), Fase 5 · 11 (Tradução Automática)
**Tempo:** ~75 minutos

## O problema

Um artigo de notícias de 2.000 palavras aparece no seu feed. Você precisa de 120 palavras que o capturem. Você pode escolher as três frases mais importantes do artigo (extrativo) ou reescrever o conteúdo com suas próprias palavras (abstrativo). Ambos são chamados de sumarização. Eles são problemas completamente diferentes.

A sumarização extrativa é um problema de ranqueamento. Pontue cada frase, retorne as `k` melhores. A saída é sempre gramatical porque é copiada literalmente. O risco é perder conteúdo que está distribuído ao longo do artigo.

A sumarização abstrativa é um problema de geração. Um transformer produz texto novo condicionado à entrada. A saída é fluente e compressiva, mas pode alucinar fatos que não estavam na origem. O risco é a fabricação confiante.

Esta lição constrói ambos, com o modo de falha que cada um possui.

## O conceito

![TextRank extrativo vs transformer abstrativo](../assets/summarization.svg)

**Extrativo.** Trate o artigo como um grafo onde nós são frases e arestas são similaridades. Execute PageRank (ou algo semelhante) sobre o grafo para pontuar frases pelo quão conectadas estão a todo o resto. As frases de maior pontuação são o resumo. A implementação canônica é o **TextRank** (Mihalcea e Tarau, 2004).

**Abstrativo.** Faça fine-tuning de um transformer encoder-decoder (BART, T5, Pegasus) em pares documento-resumo. Na inferência, o modelo lê o documento e gera o resumo token por token via atenção cruzada. O Pegasus em particular usa um objetivo de pré-treinamento de frases omitidas (gap-sentence) que o torna excelente em sumarização sem muito fine-tuning.

Avaliação com **ROUGE** (Recall-Oriented Understudy for Gisting Evaluation). ROUGE-1 e ROUGE-2 pontuam sobreposição de unigramas e bigramas. ROUGE-L pontua a maior subsequência comum. Quanto maior, melhor, mas 40 de ROUGE-L é "bom" e 50 é "excepcional". Todo artigo relata os três. Use o pacote `rouge-score`.

```figure
summarize-collapse
```

## Construa na prática

### Passo 1: TextRank (extrativo)

```python
import math
import re
from collections import Counter


def sentence_split(text):
    return re.split(r"(?<=[.!?])\s+", text.strip())


def similarity(s1, s2):
    w1 = Counter(s1.lower().split())
    w2 = Counter(s2.lower().split())
    intersection = sum((w1 & w2).values())
    denom = math.log(len(w1) + 1) + math.log(len(w2) + 1)
    if denom == 0:
        return 0.0
    return intersection / denom


def textrank(text, top_k=3, damping=0.85, iterations=50, epsilon=1e-4):
    sentences = sentence_split(text)
    n = len(sentences)
    if n <= top_k:
        return sentences

    sim = [[0.0] * n for _ in range(n)]
    for i in range(n):
        for j in range(n):
            if i != j:
                sim[i][j] = similarity(sentences[i], sentences[j])

    scores = [1.0] * n
    for _ in range(iterations):
        new_scores = [1 - damping] * n
        for i in range(n):
            total_out = sum(sim[i]) or 1e-9
            for j in range(n):
                if sim[i][j] > 0:
                    new_scores[j] += damping * sim[i][j] / total_out * scores[i]
        if max(abs(s - ns) for s, ns in zip(scores, new_scores)) < epsilon:
            scores = new_scores
            break
        scores = new_scores

    ranked = sorted(range(n), key=lambda k: scores[k], reverse=True)[:top_k]
    ranked.sort()
    return [sentences[i] for i in ranked]
```

Duas coisas que vale a pena nomear. A função de similaridade usa sobreposição de palavras normalizada por log, que é a variante original do TextRank. Cosseno de vetores TF-IDF também funciona. O fator de amortecimento 0.85 e a contagem de iterações são os padrões do PageRank.

### Passo 2: abstrativo com BART

```python
from transformers import pipeline

summarizer = pipeline("summarization", model="facebook/bart-large-cnn")

article = """(long news article text)"""

summary = summarizer(article, max_length=120, min_length=60, do_sample=False)
print(summary[0]["summary_text"])
```

O BART-large-CNN passou por fine-tuning no corpus CNN/DailyMail. Ele produz resumos no estilo jornalístico pronto para uso. Para outros domínios (artigos científicos, diálogos, jurídico), use o checkpoint Pegasus correspondente ou faça fine-tuning nos seus dados-alvo.

### Passo 3: avaliação com ROUGE

```python
from rouge_score import rouge_scorer

scorer = rouge_scorer.RougeScorer(["rouge1", "rouge2", "rougeL"], use_stemmer=True)
scores = scorer.score(reference_summary, generated_summary)
print({k: round(v.fmeasure, 3) for k, v in scores.items()})
```

Sempre use stemming. Sem ele, "running" e "run" contam como palavras diferentes e o ROUGE subconta.

### Além do ROUGE (avaliação de sumarização em 2026)

O ROUGE tem sido a métrica dominante de sumarização por vinte anos e é insuficiente sozinho em 2026. Uma meta-análise em larga escala de artigos de NLG mostrou:

- **BERTScore** (similaridade de embeddings contextuais) ganhou terreno até 2023 e agora é relatado junto com o ROUGE na maioria dos artigos de sumarização.
- **BARTScore** trata a avaliação como geração: pontua o resumo pela probabilidade que um BART pré-treinado atribui a ele dada a origem.
- **MoverScore** (Earth Mover's Distance sobre embeddings contextuais) alcançou o primeiro lugar nos benchmarks de sumarização de 2025 porque captura sobreposição semântica melhor que o ROUGE.
- **FactCC** e **fidelidade baseada em QA** eram comuns em 2021-2023, agora frequentemente substituídos por **G-Eval** (uma cadeia de prompts GPT-4 que pontua coerência, consistência, fluência e relevância com raciocínio em cadeia — chain-of-thought).
- **G-Eval** e abordagens semelhantes de LLM como juiz igualam o julgamento humano em ~80% das vezes quando as rubricas são bem projetadas.

Recomendação de produção: relate ROUGE-L para comparação legada, BERTScore para sobreposição semântica, G-Eval para coerência e factualidade. Calibre contra 50-100 resumos rotulados por humanos.

### Passo 4: o problema da factualidade

Resumos abstrativos são propensos a alucinações. Resumos extrativos carregam um risco de alucinação muito menor porque a saída é copiada literalmente da origem, embora ainda possam induzir ao erro se frases da origem forem descontextualizadas, desatualizadas ou citadas fora de ordem. Esse é o maior motivo isolado pelo qual sistemas de produção ainda preferem métodos extrativos para conteúdo ligado à conformidade.

Tipos de alucinação para nomear:

- **Troca de entidade.** A origem diz "John Smith". O resumo diz "John Brown".
- **Desvio numérico.** A origem diz "25,000". O resumo diz "25 million".
- **Inversão de polaridade.** A origem diz "rejected the offer". O resumo diz "accepted the offer".
- **Invenção de fato.** A origem não menciona o CEO. O resumo diz que o CEO aprovou.

Abordagens de avaliação que funcionam:

- **FactCC.** Um classificador binário treinado em implicação lógica (entailment) entre frase de origem e frase de resumo. Prevê factual/não-factual.
- **Factualidade baseada em QA.** Faça a um modelo de QA perguntas cujas respostas estão na origem. Se o resumo sustentar respostas diferentes, sinalize.
- **F1 em nível de entidade.** Compare entidades nomeadas na origem vs. resumo. Entidades presentes apenas no resumo são suspeitas.

Para qualquer coisa voltada ao usuário onde a factualidade importa (notícias, médico, jurídico, financeiro), extrativo é o padrão mais seguro. Abstrativo precisa de uma verificação de factualidade no fluxo.

## Use na prática

A stack de 2026:

| Caso de uso | Recomendado |
|-------------|-------------|
| Notícias, resumo de 3-5 frases, inglês | `facebook/bart-large-cnn` |
| Artigos científicos | `google/pegasus-pubmed` ou um T5 ajustado |
| Múltiplos documentos, formato longo | Qualquer LLM com contexto de 32k+, com prompt |
| Sumarização de diálogos | `philschmid/bart-large-cnn-samsum` |
| Extrativo, baixo risco de alucinação por construção | TextRank ou LSA / LexRank do `sumy` |

LLMs com contexto longo frequentemente superam modelos especializados em 2026 quando computação não é uma restrição. O trade-off é custo e reprodutibilidade; modelos especializados dão saídas mais consistentes.

## Entregue

Salve como `outputs/skill-summary-picker.md`:

```markdown
---
name: summary-picker
description: Pick extractive or abstractive, named library, factuality check.
version: 1.0.0
phase: 5
lesson: 12
tags: [nlp, summarization]
---

Given a task (document type, compliance requirement, length, compute budget), output:

1. Approach. Extractive or abstractive. Explain in one sentence why.
2. Starting model / library. Name it. `sumy.TextRankSummarizer`, `facebook/bart-large-cnn`, `google/pegasus-pubmed`, or an LLM prompt.
3. Evaluation plan. ROUGE-1, ROUGE-2, ROUGE-L (use rouge-score with stemming). Plus factuality check if abstractive.
4. One failure mode to probe. Entity swap is the most common in abstractive news summarization; flag samples where source entities do not appear in summary.

Refuse abstractive summarization for medical, legal, financial, or regulated content without a factuality gate. Flag input over the model's context window as needing chunked map-reduce summarization (not just truncation).
```

## Exercícios

1. **Fácil.** Execute o TextRank em 5 artigos de notícias. Compare as 3 melhores frases com um resumo de referência. Meça o ROUGE-L. Você deve ver 30-45 de ROUGE-L em artigos no estilo CNN/DailyMail.
2. **Médio.** Implemente factualidade em nível de entidade: extraia entidades nomeadas da origem e do resumo (spaCy), calcule a revocação das entidades da origem no resumo e a precisão das entidades do resumo contra a origem. Alta precisão e baixa revocação significam seguro, porém conciso; baixa precisão significa entidades alucinadas.
3. **Difícil.** Compare o BART-large-CNN contra um LLM (Claude ou GPT-4) em 50 artigos do CNN/DailyMail. Relate ROUGE-L, factualidade (por F1 de entidades) e custo por resumo. Documente onde cada um vence.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Extrativo | Escolher frases | Retornar frases literalmente da origem. Nunca alucina. |
| Abstrativo | Reescrever | Gerar texto novo condicionado à origem. Pode alucinar. |
| ROUGE | Métrica de resumo | Sobreposição de n-gramas / LCS entre a saída do sistema e a referência. |
| TextRank | Extrativo baseado em grafo | PageRank sobre o grafo de similaridade entre frases. |
| Factualidade | Está certo | Se as afirmações do resumo são suportadas pela origem. |
| Alucinação | Conteúdo inventado | Conteúdo no resumo que a origem não suporta. |

## Leitura complementar

- [Mihalcea and Tarau (2004). TextRank: Bringing Order into Texts](https://aclanthology.org/W04-3252/) — o artigo canônico de sumarização extrativa.
- [Lewis et al. (2019). BART: Denoising Sequence-to-Sequence Pre-training](https://arxiv.org/abs/1910.13461) — o artigo do BART.
- [Zhang et al. (2019). PEGASUS: Pre-training with Extracted Gap-sentences](https://arxiv.org/abs/1912.08777) — Pegasus e o objetivo de frases omitidas.
- [Lin (2004). ROUGE: A Package for Automatic Evaluation of Summaries](https://aclanthology.org/W04-1013/) — artigo do ROUGE.
- [Maynez et al. (2020). On Faithfulness and Factuality in Abstractive Summarization](https://arxiv.org/abs/2005.00661) — o artigo sobre o panorama da factualidade.
