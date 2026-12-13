# Extração de Relações e Construção de Grafo de Conhecimento

> O NER encontrou as entidades. A ligação de entidades as ancorou. A extração de relações encontra as arestas entre elas. Um grafo de conhecimento é a soma de nós, arestas e sua proveniência.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 06 (NER), Fase 5 · 25 (Ligação de Entidades)
**Tempo:** ~60 minutos

## O problema

Um analista lê: "Tim Cook became CEO of Apple in 2011." Quatro fatos:

- `(Tim Cook, role, CEO)`
- `(Tim Cook, employer, Apple)`
- `(Tim Cook, start_date, 2011)`
- `(Apple, type, Organization)`

A Extração de Relações (RE) transforma texto livre em triplas estruturadas `(sujeito, relação, objeto)`. Agregue em um corpus e você terá um grafo de conhecimento. Agregue e consulte e você terá um substrato de raciocínio para RAG, analytics ou auditorias de conformidade.

O problema de 2026: LLMs extraem relações com entusiasmo. Entusiasmo demais. Eles alucinam triplas que o texto de origem não sustenta. Sem proveniência, você não consegue distinguir triplas reais de ficção plausível. A resposta de 2026 são pipelines de ancoragem e verificação no estilo AEVS.

## O conceito

![Texto → triplas → grafo de conhecimento](../assets/relation-extraction.svg)

**Forma de tripla.** `(entidade_sujeito, tipo_relação, entidade_objeto)`. As relações vêm de uma ontologia fechada (propriedades da Wikidata, FIBO, UMLS) ou de um conjunto aberto (estilo OpenIE, vale tudo).

**Três abordagens de extração.**

1. **Baseada em regras / padrões.** Padrões de Hearst: "X such as Y" → `(Y, isA, X)`. Mais regex criada manualmente. Frágil, precisa, explicável.
2. **Classificador supervisionado.** Dadas duas menções de entidade em uma frase, preveja a relação a partir de um conjunto fixo. Treinado no TACRED, ACE, KBP. Padrão de 2015–2022.
3. **LLM generativo.** Envie um prompt para o modelo emitir triplas. Funciona pronto para uso. Precisa de proveniência, ou alucina lixo que parece plausível.

**AEVS (Anchor-Extraction-Verification-Supplement, 2026).** O framework atual de mitigação de alucinações:

- **Anchor (Ancorar).** Identificar cada trecho de entidade e trecho de frase de relação com posições exatas.
- **Extract (Extrair).** Gerar triplas ligadas aos trechos ancorados.
- **Verify (Verificar).** Corresponder cada elemento da tripla de volta ao texto de origem; rejeitar qualquer coisa não sustentada.
- **Supplement (Suplementar).** Uma passada de cobertura garante que nenhum trecho ancorado seja descartado.

As alucinações caem drasticamente. Requer mais computação, mas é auditável.

**O tradeoff aberto-vs-fechado.**

- **Ontologia fechada.** Lista fixa de propriedades (ex.: as 11.000+ propriedades da Wikidata). Previsível. Consultável. Difícil de inventar.
- **Open IE.** Qualquer sintagma verbal se torna uma relação. Alto recall. Baixa precisão. Confuso para consultar.

KGs de produção geralmente misturam: open IE para descoberta e depois canonizam as relações em uma ontologia fechada antes de fundir no grafo principal.

```figure
relation-triples
```

## Construa na prática

### Passo 1: extração baseada em padrões

```python
PATTERNS = [
    (r"(?P<s>[A-Z]\w+) (?:is|was) (?:a|an|the) (?P<o>[A-Z]?\w+)", "isA"),
    (r"(?P<s>[A-Z]\w+) (?:is|was) born in (?P<o>\w+)", "bornIn"),
    (r"(?P<s>[A-Z]\w+) works? (?:at|for) (?P<o>[A-Z]\w+)", "worksAt"),
    (r"(?P<s>[A-Z]\w+) founded (?P<o>[A-Z]\w+)", "founded"),
]
```

Veja `code/main.py` para o extrator didático completo. Padrões de Hearst ainda vão para produção em pipelines específicos de domínio porque são depuráveis.

### Passo 2: extração de relações supervisionada seq2seq

```python
from transformers import AutoTokenizer, AutoModelForSeq2SeqLM

tok = AutoTokenizer.from_pretrained("Babelscape/rebel-large")
model = AutoModelForSeq2SeqLM.from_pretrained("Babelscape/rebel-large")

text = "Tim Cook was born in Alabama. He later became CEO of Apple."
encoded = tok(text, return_tensors="pt", truncation=True)
output = model.generate(**encoded, max_length=200)
decoded = tok.batch_decode(output, skip_special_tokens=False)
```

REBEL é um extrator de relações seq2seq baseado em BART: ele gera triplas em vez de classificar pares de entidades. Texto na entrada, triplas na saída, com nomes de relações retirados das propriedades da Wikidata. As strings decodificadas ainda carregam os marcadores `<triplet>`, `<subj>` e `<obj>` do REBEL, então divida neles (como faz o parser do model card) para obter registros `(subject, relation, object)`. Ajustado em dados de supervisão distante. Baseline padrão de pesos abertos.

### Passo 3: extração via prompt de LLM com ancoragem

```python
prompt = f"""Extract (subject, relation, object) triples from the text.
For each triple, include the exact character span in the source text.

Text: {text}

Output JSON:
[{{"subject": {{"text": "...", "span": [start, end]}},
   "relation": "...",
   "object": {{"text": "...", "span": [start, end]}}}}, ...]

Only include triples fully supported by the text. No inference beyond what is stated.
"""
```

Verifique cada trecho retornado contra a origem. Rejeite qualquer coisa em que `text[start:end] != triple_entity`. Este é o passo "verify" do AEVS em sua forma mínima.

### Passo 4: canonizar em uma ontologia fechada

```python
RELATION_MAP = {
    "is the CEO of": "P169",       # "chief executive officer"
    "was born in":   "P19",         # "place of birth"
    "founded":        "P112",       # "founded by" (sujeito/objeto invertidos)
    "works at":       "P108",       # "employer"
}


def canonicalize(relation):
    rel_low = relation.lower().strip()
    if rel_low in RELATION_MAP:
        return RELATION_MAP[rel_low]
    return None   # descarta relações abertas não mapeadas ou envia para revisão manual
```

A canonização costuma representar 60-80% do trabalho de engenharia. Reserve orçamento para ela.

### Passo 5: construir um pequeno grafo e consultar

```python
triples = extract(text)
graph = {}
for s, r, o in triples:
    graph.setdefault(s, []).append((r, o))


def neighbors(node, relation=None):
    return [(r, o) for r, o in graph.get(node, []) if relation is None or r == relation]


print(neighbors("Tim Cook", relation="P108"))    # -> [(P108, Apple)]
```

Este é o átomo de todo sistema RAG-sobre-KG. Escale com bancos de triplas RDF (Blazegraph, Virtuoso), bancos de grafos de propriedades (Neo4j) ou bancos de grafos aumentados por vetores.

## Armadilhas

- **Correferência antes de RE.** "He founded Apple" — o RE precisa saber quem é "he". Execute correferência primeiro (lição 24).
- **Canonização de entidades.** "Apple Inc" e "Apple" precisam resolver para o mesmo nó. Ligação de entidades primeiro (lição 25).
- **Triplas alucinadas.** LLMs emitem triplas que o texto não sustenta. Imponha verificação de trechos.
- **Deriva de canonização de relações.** Relações de Open IE são inconsistentes ("was born in", "came from", "is a native of"). Colapse para ids canônicos ou o grafo fica inconsultável.
- **Erros temporais.** "Tim Cook is CEO of Apple" — verdadeiro agora, falso em 2005. Muitas relações são limitadas no tempo. Use qualificadores (`P580` data de início, `P582` data de término na Wikidata).
- **Descasamento de domínio.** O REBEL foi treinado na Wikipedia. Textos jurídicos, médicos e científicos frequentemente precisam de modelos de RE com fine-tuning no domínio.

## Use na prática

A stack de 2026:

| Situação | Escolha |
|----------|---------|
| Produção rápida, domínio geral | REBEL ou LlamaPred com canonização Wikidata |
| Específico de domínio (biomédico, jurídico) | Fine-tune no domínio estilo SciREX + ontologia customizada |
| Via prompt de LLM, saída auditada | Pipeline AEVS: ancorar → extrair → verificar → suplementar |
| IE de notícias em alto volume | Híbrido baseado em padrões + supervisionado |
| Construindo um KG do zero | Open IE + passada de canonização manual |
| KG temporal | Extrair com qualificadores (tempo de início/fim, ponto no tempo) |

O padrão de integração: NER → correferência → ligação de entidades → extração de relações → mapeamento de ontologia → carga no grafo. Cada estágio é um potencial portão de qualidade.

## Entregue

Salve como `outputs/skill-re-designer.md`:

```markdown
---
name: re-designer
description: Design a relation extraction pipeline with provenance and canonicalization.
version: 1.0.0
phase: 5
lesson: 26
tags: [nlp, relation-extraction, knowledge-graph]
---

Given a corpus (domain, language, volume) and downstream use (KG-RAG, analytics, compliance), output:

1. Extractor. Pattern-based / supervised / LLM / AEVS hybrid. Reason tied to precision vs recall target.
2. Ontology. Closed property list (Wikidata / domain) or open IE with canonicalization pass.
3. Provenance. Every triple carries source char-span + doc id. Non-negotiable for audit.
4. Merge strategy. Canonical entity id + relation id + temporal qualifiers; dedup policy.
5. Evaluation. Precision / recall on 200 hand-labelled triples + hallucination-rate on LLM-extracted sample.

Refuse any LLM-based RE pipeline without span verification (source provenance). Refuse open-IE output flowing into a production graph without canonicalization. Flag pipelines with no temporal qualifier on time-bounded relations (employer, spouse, position).
```

## Exercícios

1. **Fácil.** Execute o extrator baseado em padrões em `code/main.py` em 5 frases de artigos de notícias. Verifique a precisão manualmente.
2. **Médio.** Use o REBEL (ou um LLM pequeno) nas mesmas frases. Compare as triplas. Qual extrator tem maior precisão? Maior recall?
3. **Difícil.** Construa o pipeline AEVS: extraia com LLM + verifique trechos contra a origem. Meça a taxa de alucinação antes vs depois do passo de verificação em 50 frases estilo Wikipedia.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Tripla | Sujeito-relação-objeto | Tupla `(s, r, o)` que é a unidade atômica de um KG. |
| Open IE | Extrair qualquer coisa | Frases de relação de vocabulário aberto; alto recall, baixa precisão. |
| Ontologia fechada | Schema fixo | Conjunto limitado de tipos de relação (Wikidata, UMLS, FIBO). |
| Canonização | Normalizar tudo | Mapear nomes de superfície / relações para ids canônicos. |
| AEVS | Extração fundamentada | Pipeline Anchor-Extraction-Verification-Supplement (2026). |
| Proveniência | Link para a fonte da verdade | Cada tripla carrega um id de doc + char-span para sua origem. |
| Supervisão distante | Rótulos baratos | Alinhar texto com um KG existente para criar dados de treinamento. |

## Leitura adicional

- [Mintz et al. (2009). Distant supervision for relation extraction without labeled data](https://www.aclweb.org/anthology/P09-1113.pdf) — o artigo de supervisão distante.
- [Huguet Cabot, Navigli (2021). REBEL: Relation Extraction By End-to-end Language generation](https://aclanthology.org/2021.findings-emnlp.204.pdf) — cavalo de batalha seq2seq para RE.
- [Wadden et al. (2019). Entity, Relation, and Event Extraction with Contextualized Span Representations (DyGIE++)](https://arxiv.org/abs/1909.03546) — IE conjunta.
- [AEVS — Anchor-Extraction-Verification-Supplement framework](https://www.mdpi.com/2073-431X/15/3/178) — design de mitigação de alucinações de 2026.
- [Wikidata SPARQL tutorial](https://www.wikidata.org/wiki/Wikidata:SPARQL_tutorial) — consultas canônicas em grafos.
