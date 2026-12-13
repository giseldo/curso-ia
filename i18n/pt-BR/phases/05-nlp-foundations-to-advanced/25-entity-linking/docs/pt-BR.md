# Ligação e Desambiguação de Entidades

> O NER encontrou "Paris". A ligação de entidades decide: Paris, França? Paris Hilton? Paris, Texas? Páris (o príncipe troiano)? Sem ligação, seu grafo de conhecimento permanece ambíguo.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 06 (NER), Fase 5 · 24 (Resolução de Correferência)
**Tempo:** ~60 minutos

## O problema

Uma frase diz: "Jordan beat the press." Seu NER marca "Jordan" como PERSON. Bom. Mas *qual* Jordan?

- Michael Jordan (basquete)?
- Michael B. Jordan (ator)?
- Michael I. Jordan (professor de ML em Berkeley — sim, essa confusão é real em artigos de ML)?
- Jordânia (o país)?
- Jordan (o prenome hebraico)?

A ligação de entidades (EL) resolve cada menção para uma entrada única em uma base de conhecimento: Wikidata, Wikipedia, DBpedia ou sua KB de domínio. Duas subtarefas:

1. **Geração de candidatos.** Dado "Jordan", quais entradas da KB são plausíveis?
2. **Desambiguação.** Dado o contexto, qual candidato é o correto?

Ambos os passos são aprendíveis. Ambos têm benchmarks. O pipeline combinado tem sido estável por uma década — o que muda é a qualidade do desambiguador.

## O conceito

![Pipeline de ligação de entidades: menção → candidatos → entidade desambiguada](../assets/entity-linking.svg)

**Geração de candidatos.** Dada a forma de superfície da menção ("Jordan"), consulte candidatos em um índice de apelidos (alias index). Dicionários de apelidos da Wikipedia cobrem a maioria das entidades nomeadas: "JFK" → John F. Kennedy, Jacqueline Kennedy, aeroporto JFK, JFK (filme). Um índice típico retorna 10-30 candidatos por menção.

**Desambiguação: três abordagens.**

1. **Priori + contexto (Milne & Witten, 2008).** `P(entidade | menção) × similaridade-de-contexto(entidade, texto)`. Funciona bem, rápido, sem treinamento.
2. **Baseada em embedding (ESS / REL / Blink).** Codifique menção + contexto. Codifique a descrição de cada candidato. Escolha o cosseno máximo. O padrão de 2020-2024.
3. **Generativa (GENRE, 2021; baseada em LLM, 2023+).** Decodifique o nome canônico da entidade token por token. Restrita a uma trie de nomes de entidades válidos para que a saída seja garantidamente um id de KB válido.

**Ponta a ponta vs pipeline.** Modelos modernos (ELQ, BLINK, ExtEnD, GENRE) executam NER + geração de candidatos + desambiguação em uma passada. Sistemas em pipeline ainda dominam em produção porque você pode trocar componentes.

### As duas medições

- **Recall de menção (geração de candidatos).** Fração das menções padrão-ouro em que a entrada correta da KB aparece na lista de candidatos. Piso para todo o pipeline.
- **Acurácia / F1 de desambiguação.** Dados os candidatos corretos, com que frequência o top-1 está certo.

Sempre relate ambos. Um sistema com 99% de desambiguação sobre 80% de recall de candidatos é um pipeline de 80%.

```figure
gx-entity-linking
```

## Construa na prática

### Passo 1: construir um índice de apelidos a partir de redirecionamentos da Wikipedia

```python
alias_to_entities = {
    "jordan": ["Q41421 (Michael Jordan)", "Q810 (Jordan, country)", "Q254110 (Michael B. Jordan)"],
    "paris":  ["Q90 (Paris, France)", "Q663094 (Paris, Texas)", "Q55411 (Paris Hilton)"],
    "apple":  ["Q312 (Apple Inc.)", "Q89 (apple, fruit)"],
}
```

Dados de apelidos da Wikipedia: ~18M pares (apelido, entidade). Baixe dos dumps da Wikidata. Armazene como índice invertido.

### Passo 2: desambiguação baseada em contexto

```python
def disambiguate(mention, context, alias_index, entity_desc):
    candidates = alias_index.get(mention.lower(), [])
    if not candidates:
        return None, 0.0
    context_words = set(tokenize(context))
    best, best_score = None, -1
    for entity_id in candidates:
        desc_words = set(tokenize(entity_desc[entity_id]))
        union = len(context_words | desc_words)
        score = len(context_words & desc_words) / union if union else 0.0
        if score > best_score:
            best, best_score = entity_id, score
    return best, best_score
```

A sobreposição de Jaccard é um exemplo didático. Substitua por similaridade do cosseno em embeddings (veja o passo 2 de `code/main.py` para a versão com transformer).

### Passo 3: baseada em embedding (estilo BLINK)

```python
from sentence_transformers import SentenceTransformer
encoder = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")

def embed_mention(text, mention_span):
    start, end = mention_span
    marked = f"{text[:start]} [MENTION] {text[start:end]} [/MENTION] {text[end:]}"
    return encoder.encode([marked], normalize_embeddings=True)[0]

def embed_entity(entity_id, description):
    return encoder.encode([f"{entity_id}: {description}"], normalize_embeddings=True)[0]
```

Em tempo de indexação, gere o embedding de cada entidade da KB uma vez. Em tempo de consulta, gere o embedding da menção + contexto uma vez, faça produto escalar contra o conjunto de candidatos e escolha o máximo.

### Passo 4: ligação de entidades generativa (conceito)

O GENRE decodifica o título da Wikipedia da entidade caractere por caractere. A decodificação restrita (veja lição 20) garante que apenas títulos válidos possam ser emitidos. Integração forte com uma trie apoiada pela KB. O descendente moderno é o REL-GEN e EL via prompt de LLM com saída estruturada.

```python
prompt = f"""Text: {text}
Mention: {mention}
List the best Wikipedia title for this mention.
Respond with JSON: {{"title": "..."}}"""
```

Combinado com uma whitelist (`choice` do Outlines), este é o pipeline de EL mais simples de colocar em produção em 2026.

### Passo 5: avaliar no AIDA-CoNLL

AIDA-CoNLL é o benchmark padrão de EL: 1.393 artigos da Reuters, 34k menções, entidades da Wikipedia. Relate acurácia na KB (`P@1`) e taxa de detecção de NIL fora da KB.

## Armadilhas

- **Tratamento de NIL.** Algumas menções não estão na KB (entidades emergentes, pessoas obscuras). Sistemas devem prever NIL em vez de chutar a entidade errada. Medido separadamente.
- **Erros de fronteira de menção.** O NER upstream perde trechos parciais ("Bank of America" marcado apenas como "Bank"). O recall de EL cai.
- **Viés de popularidade.** Sistemas treinados preveem em excesso entidades frequentes. Uma menção a "Michael I. Jordan" em um artigo de ML frequentemente liga ao Jordan do basquete.
- **EL cross-lingual.** Mapear menções em texto chinês para entidades da Wikipedia em inglês. Requer um encoder multilíngue ou um passo de tradução.
- **Desatualização da KB.** Novas empresas, eventos e pessoas não estão no dump da Wikipedia do ano passado. Pipelines em produção precisam de um loop de atualização.

## Use na prática

A stack de 2026:

| Situação | Escolha |
|----------|---------|
| Inglês de uso geral + Wikipedia | BLINK ou REL |
| Cross-lingual, KB = Wikipedia | mGENRE |
| Amigável a LLM, poucas menções/dia | Prompt Claude/GPT-4 com lista de candidatos + JSON restrito |
| KB específica de domínio (médico, jurídico) | BERT customizado com recuperação consciente da KB + fine-tune em conjunto estilo AIDA do domínio |
| Latência extremamente baixa | Apenas priori de correspondência exata (baseline Milne-Witten) |
| SOTA de pesquisa | GENRE / ExtEnD / LLM-EL generativo |

Padrão de produção que vai ao ar em 2026: NER → correferência → EL em cada menção → colapsar grupos em uma entidade canônica por grupo. Saída: um id da KB por entidade no documento, não um por menção.

## Entregue

Salve como `outputs/skill-entity-linker.md`:

```markdown
---
name: entity-linker
description: Design an entity linking pipeline — KB, candidate generator, disambiguator, evaluation.
version: 1.0.0
phase: 5
lesson: 25
tags: [nlp, entity-linking, knowledge-graph]
---

Given a use case (domain KB, language, volume, latency budget), output:

1. Knowledge base. Wikidata / Wikipedia / custom KB. Version date. Refresh cadence.
2. Candidate generator. Alias-index, embedding, or hybrid. Target mention recall @ K.
3. Disambiguator. Prior + context, embedding-based, generative, or LLM-prompted.
4. NIL strategy. Threshold on top score, classifier, or explicit NIL candidate.
5. Evaluation. Mention recall @ 30, top-1 accuracy, NIL-detection F1 on held-out set.

Refuse any EL pipeline without a mention-recall baseline (you cannot evaluate a disambiguator without knowing candidate gen surfaced the right entity). Refuse any pipeline using LLM-prompted EL without constrained output to valid KB ids. Flag systems where popularity bias affects minority entities (e.g. name-clashes) without domain fine-tuning.
```

## Exercícios

1. **Fácil.** Implemente o desambiguador priori+contexto em `code/main.py` em 10 menções ambíguas (Paris, Jordan, Apple). Rotule manualmente a entidade correta. Meça a acurácia.
2. **Médio.** Codifique 50 menções ambíguas com um sentence transformer. Gere embedding da descrição de cada candidato. Compare a desambiguação baseada em embedding com a sobreposição de contexto por Jaccard.
3. **Difícil.** Construa uma KB de domínio com 1k entidades (ex.: funcionários + produtos da sua empresa). Implemente NER + EL ponta a ponta. Meça precisão e recall em 100 frases de validação.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Ligação de entidades (EL) | Ligar à Wikipedia | Mapear uma menção para uma entrada única da KB. |
| Geração de candidatos | Quem poderia ser? | Retornar uma lista curta de entradas plausíveis da KB para uma menção. |
| Desambiguação | Escolher o certo | Pontuar candidatos usando o contexto e escolher o vencedor. |
| Índice de apelidos (Alias index) | A tabela de busca | Mapa de forma de superfície → entidades candidatas. |
| NIL | Não está na KB | Previsão explícita de que nenhuma entrada da KB corresponde. |
| KB | Base de conhecimento | Wikidata, Wikipedia, DBpedia ou sua KB de domínio. |
| AIDA-CoNLL | O benchmark | 1.393 artigos da Reuters com ligações de entidades padrão-ouro. |

## Leitura adicional

- [Milne, Witten (2008). Learning to Link with Wikipedia](https://researchcommons.waikato.ac.nz/entities/publication/b9a0b520-abc5-47c5-a86a-da6c579893ab) — a abordagem fundamental de priori+contexto.
- [Wu et al. (2020). Zero-shot Entity Linking with Dense Entity Retrieval (BLINK)](https://arxiv.org/abs/1911.03814) — o cavalo de batalha baseado em embedding.
- [De Cao et al. (2021). Autoregressive Entity Retrieval (GENRE)](https://arxiv.org/abs/2010.00904) — EL generativo com decodificação restrita.
- [Hoffart et al. (2011). Robust Disambiguation of Named Entities in Text (AIDA)](https://www.aclweb.org/anthology/D11-1072.pdf) — o artigo do benchmark.
- [REL: An Entity Linker Standing on the Shoulders of Giants (2020)](https://arxiv.org/abs/2006.01969) — a stack aberta de produção.
