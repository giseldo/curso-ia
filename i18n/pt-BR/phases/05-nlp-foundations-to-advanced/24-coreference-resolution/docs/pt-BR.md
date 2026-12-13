# Resolução de Correferência

> "Ela ligou para ele. Ele não atendeu. O médico estava almoçando." Três referências a duas pessoas e ninguém é nomeado. A resolução de correferência descobre quem é quem.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 06 (NER), Fase 5 · 07 (POS e Parsing)
**Tempo:** ~60 minutos

## O problema

Extraia toda menção à Apple Inc. de um artigo de 300 palavras. Fácil quando o artigo diz "Apple". Difícil quando diz "a empresa", "eles", "a gigante de tecnologia de Cupertino" ou "a firma de Jobs". Sem resolver essas menções para a mesma entidade, seu pipeline de NER perde 60-80% das menções.

A resolução de correferência liga toda expressão que se refere à mesma entidade do mundo real em um único agrupamento (cluster). Ela é a cola entre o NLP de superfície (NER, parsing) e a semântica downstream (IE, QA, sumarização, KG).

Por que isso importa em 2026:

- Sumarização: "O CEO anunciou..." vs "Tim Cook anunciou..." — o resumo deve nomear o CEO.
- Question answering: "Para quem ela ligou?" exige resolver "ela".
- Extração de informação: um grafo de conhecimento com "PER1 fundou a Apple" e "Jobs fundou a Apple" como entradas separadas está errado.
- IE multi-documento: fundir menções entre artigos sobre o mesmo evento é correferência entre documentos.

## O conceito

![Agrupamento de correferência: menções → entidades](../assets/coref.svg)

**A tarefa.** Entrada: um documento. Saída: um agrupamento de menções (trechos) onde cada grupo se refere a uma entidade.

**Tipos de menção.**

- **Entidade nomeada.** "Tim Cook"
- **Nominal.** "o CEO", "a empresa"
- **Pronominal.** "ele", "ela", "eles", "isso"
- **Apositiva.** "Tim Cook, CEO da Apple,"

**Arquiteturas.**

1. **Baseada em regras (Hobbs, 1978).** Resolução de pronomes baseada em árvore sintática usando regras gramaticais. Boa baseline. Surpreendentemente difícil de superar em pronomes.
2. **Classificador de par de menções.** Para cada par de menções $(m_i, m_j)$, preveja se elas correferem. Agrupe por fecho transitivo. Padrão pré-2016.
3. **Ranqueamento de menções.** Para cada menção, ranqueie antecedentes candidatos (incluindo "sem antecedente"). Escolha o topo.
4. **Baseada em trechos ponta a ponta (Lee et al., 2017).** Encoder transformer. Enumere todos os trechos candidatos até um limite de comprimento. Preveja pontuações de menção. Preveja probabilidade de antecedente para cada trecho. Agrupe gulosamente. O padrão moderno.
5. **Generativa (2024+).** Envie um prompt a um LLM: "Liste cada pronome neste texto e seu antecedente." Funciona bem em casos fáceis, sofre em documentos longos e referentes raros.

**As métricas de avaliação.** Cinco métricas padrão (MUC, B³, CEAF, BLANC, LEA) porque nenhuma métrica única captura a qualidade do agrupamento. Relate a média das três primeiras como CoNLL F1. Estado da arte em 2026 no CoNLL-2012: ~83 F1.

**Casos difíceis conhecidos.**

- Descrições definidas referindo-se a entidades introduzidas páginas antes.
- Anáfora de ponte (bridging anaphora) ("as rodas" → um carro mencionado anteriormente).
- Anáfora zero em idiomas como chinês e japonês.
- Catáfora (pronome antes do referente): "Quando **ela** entrou, Mary sorriu."

```figure
coref-links
```

## Construa na prática

### Passo 1: correferência neural pré-treinada (AllenNLP / spaCy-experimental)

```python
import spacy
nlp = spacy.load("en_coreference_web_trf")   # modelo experimental
doc = nlp("Apple announced new products. The company said it would ship them soon.")
for cluster in doc._.coref_clusters:
    print(cluster, "->", [m.text for m in cluster])
```

Em um documento mais longo, você obtém algo como:
- Grupo 1: [Apple, The company, it]
- Grupo 2: [new products, them]

### Passo 2: resolvedor de pronomes baseado em regras (didático)

Veja `code/main.py` para uma implementação apenas com stdlib:

1. Extraia menções: entidades nomeadas (trechos capitalizados), pronomes (busca em dicionário), descrições definidas ("the X").
2. Para cada pronome, olhe as K menções anteriores e pontue-as por:
   - concordância de gênero/número (heurística)
   - recência (mais próximo vence)
   - papel sintático (sujeitos preferidos)
3. Ligue ao antecedente com maior pontuação.

Não compete com modelos neurais. Mas mostra o espaço de busca e as decisões que um modelo ponta a ponta precisa tomar.

### Passo 3: usando LLMs para correferência

```python
prompt = f"""Text: {text}

List every pronoun and noun phrase that refers to a person or company.
Cluster them by what they refer to. Output JSON:
[{{"entity": "Apple", "mentions": ["Apple", "the company", "it"]}}, ...]
"""
```

Dois modos de falha para observar. Primeiro, LLMs fundem demais ("him" e "her" referindo-se a duas pessoas distintas). Segundo, LLMs descartam menções silenciosamente em documentos longos. Sempre verifique com checagens de deslocamento de trecho (span-offset).

### Passo 4: avaliação

O script padrão conll-2012 calcula MUC, B³, CEAF-φ4 e relata a média. Para uma avaliação interna, comece com precisão e recall em nível de trecho no seu conjunto de teste anotado e depois adicione F1 de ligação de menções.

## Armadilhas

- **Explosão de singletons.** Alguns sistemas relatam cada menção como seu próprio grupo. B³ é tolerante. MUC pune isso. Sempre verifique todas as três métricas.
- **Pronomes em contexto longo.** O desempenho cai ~15 F1 em documentos com mais de 2.000 tokens. Faça chunking com cuidado.
- **Suposições de gênero.** Regras de gênero codificadas manualmente quebram em referentes não binários, organizações e animais. Use modelos aprendidos ou pontuação neutra.
- **Deriva de LLM em documentos longos.** Uma única chamada de API não consegue agrupar menções de forma confiável ao longo de 50+ parágrafos. Use janela deslizante + fusão.

## Use na prática

A stack de 2026:

| Situação | Escolha |
|----------|---------|
| Inglês, documento único | `en_coreference_web_trf` (spaCy-experimental) ou AllenNLP neural coref |
| Multilíngue | SpanBERT / XLM-R treinado no OntoNotes ou CoNLL Multilíngue |
| Correferência de eventos entre documentos | Modelos especializados ponta a ponta (SOTA 2025–26) |
| Baseline rápida com LLM | GPT-4o / Claude com prompt de correferência em saída estruturada |
| Sistemas de diálogo em produção | Fallback baseado em regras + primário neural + revisão manual para slots críticos |

O padrão de integração que vai para produção em 2026: execute NER primeiro, execute correferência, funda grupos de correferência em entidades NER. Tarefas downstream veem uma entidade por grupo, não uma entidade por menção.

## Entregue

Salve como `outputs/skill-coref-picker.md`:

```markdown
---
name: coref-picker
description: Pick a coreference approach, evaluation plan, and integration strategy.
version: 1.0.0
phase: 5
lesson: 24
tags: [nlp, coref, information-extraction]
---

Given a use case (single-doc / multi-doc, domain, language), output:

1. Approach. Rule-based / neural span-based / LLM-prompted / hybrid. One-sentence reason.
2. Model. Named checkpoint if neural.
3. Integration. Order of operations: tokenize → NER → coref → downstream task.
4. Evaluation. CoNLL F1 (MUC + B³ + CEAF-φ4 average) on held-out set + manual cluster review on 20 documents.

Refuse LLM-only coref for documents over 2,000 tokens without sliding-window merge. Refuse any pipeline that runs coref without a mention-level precision-recall report. Flag gender-heuristic systems deployed in demographically diverse text.
```

## Exercícios

1. **Fácil.** Execute o resolvedor baseado em regras em `code/main.py` em 5 parágrafos criados à mão. Meça a acurácia de ligação de menções contra a verdade de referência.
2. **Médio.** Use um modelo neural de correferência pré-treinado em um artigo de notícia. Compare os grupos contra sua própria anotação manual. Onde ele falhou?
3. **Difícil.** Construa um pipeline de NER aprimorado por correferência: NER primeiro, depois fusão via grupos de correferência. Meça a melhoria de cobertura de entidades vs apenas NER em 100 artigos.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Menção | Uma referência | Um trecho de texto que se refere a uma entidade (nome, pronome, sintagma nominal). |
| Antecedente | Ao que "it" se refere | A menção anterior com a qual uma posterior correfere. |
| Grupo (Cluster) | As menções da entidade | Conjunto de menções que se referem todas à mesma entidade do mundo real. |
| Anáfora | Referência para trás | Menção posterior refere-se à anterior ("ele" → "John"). |
| Catáfora | Referência para frente | Menção anterior refere-se à posterior ("Quando ele chegou, John..."). |
| Ponte (Bridging) | Referência implícita | "Comprei um carro. As rodas estavam ruins." (rodas DAQUELE carro.) |
| CoNLL F1 | O número nos rankings | Média das pontuações F1 de MUC, B³, CEAF-φ4. |

## Leitura adicional

- [Jurafsky & Martin, SLP3 Ch. 26 — Coreference Resolution and Entity Linking](https://web.stanford.edu/~jurafsky/slp3/26.pdf) — capítulo canônico de livro-texto.
- [Lee et al. (2017). End-to-end Neural Coreference Resolution](https://arxiv.org/abs/1707.07045) — ponta a ponta baseado em trechos.
- [Joshi et al. (2020). SpanBERT](https://arxiv.org/abs/1907.10529) — pré-treinamento que melhora a correferência.
- [Pradhan et al. (2012). CoNLL-2012 Shared Task](https://aclanthology.org/W12-4501/) — o benchmark.
- [Hobbs (1978). Resolving Pronoun References](https://www.sciencedirect.com/science/article/pii/0024384178900064) — o clássico baseado em regras.
