---
id: parent-child-dedupe
title: Leia a função de recuperação de documento pai
card: rag
kind: code-reading
level: 2
roles: [applied-ai-engineer, ai-data-engineer]
rounds: [coding, ml-depth]
tags: [chunking, parent-child, code-reading, context-budget]
minutes: 8
lessons: [phases/05-nlp-foundations-to-advanced/23-chunking-strategies-rag, phases/11-llm-engineering/07-advanced-rag]
manuals: []
practice: []
cheatsheet: [rag]
related: [rag/chunk-size-by-query-type, rag/cosine-is-the-default]
updated: 2026-11-03
---

Leia esta função de recuperação da lição de chunking. Qual problema essa estrutura em dois níveis resolve, o que o conjunto `seen` faz e quantos pais a função pode retornar?

```python
def retrieve_parent(child_query, mapping, encoder, top_k=3):
    child_embs = encoder.encode([m["child"] for m in mapping], normalize_embeddings=True)
    q_emb = encoder.encode([child_query], normalize_embeddings=True)[0]
    scores = child_embs @ q_emb
    top = np.argsort(-scores)[:top_k]
    seen, parents = set(), []
    for i in top:
        if mapping[i]["parent_idx"] not in seen:
            parents.append(mapping[i]["parent"])
            seen.add(mapping[i]["parent_idx"])
    return parents
```

## Short answer

Chunks filhos pequenos são indexados para uma correspondência precisa e o pai maior é retornado para dar contexto, o que elimina o trade-off entre um acerto preciso e texto suficiente ao redor. O conjunto `seen` descarta um pai para o qual vários filhos no topo mapeiam, evitando que o prompt receba o mesmo texto duas vezes. Para um mapeamento não vazio e um `top_k` positivo, a função retorna entre um e `top_k` pais, menos quando filhos compartilham um pai; um mapeamento vazio ou `top_k` igual a zero retorna nenhum.

## Full answer

### O layout

O chunking padrão força uma escolha: chunks pequenos casam com precisão mas carecem de contexto, chunks grandes carregam contexto mas cobrem muitos tópicos. O layout em dois níveis indexa filhos pequenos e armazena o pai de onde cada filho veio. A lição de chunking divide pais em 2048 e filhos em 256 por padrão, e a lição de RAG avançado desenha um pai de 512 tokens com quatro filhos de 128 tokens. Uma query sobre um detalhe casa precisamente com um filho, e o prompt recebe o pai inteiro, incluindo as linhas ao redor do detalhe.

### Passo a passo da função

1. Codifique cada filho e a query com normalização ligada, para que o produto de matrizes seja igual ao cosseno.
2. Ordene os filhos por score e mantenha os top k índices.
3. Para cada filho no topo, busque seu índice de pai; se esse pai ainda não foi visto, adicione o texto do pai e marque-o.
4. Retorne os pais na ordem do seu melhor filho.

### Por que remover duplicatas

Vários filhos de um mesmo pai frequentemente casam com a mesma query, porque ficam na mesma seção. Sem o conjunto, o prompt receberia o mesmo pai duas ou três vezes e desperdiçaria seu orçamento de contexto. A lição chama isso de insight principal do padrão.

### O que muda em produção

A função recodifica todos os filhos em cada chamada. Um índice real armazena os vetores dos filhos uma única vez e só gera o embedding da query. O layout em dois níveis também degrada com elegância: uma correspondência fraca de filho ainda retorna um pai razoável.

## Follow-ups

- **Level 2:** Por que indexar o filho e não o pai? Expected: um chunk pequeno casa precisamente com uma pergunta específica, enquanto um chunk grande cobre muitos tópicos e seu embedding não aponta para lugar nenhum em particular.
- **Level 2:** Por que um produto de matrizes simples e sem cosseno? Expected: os vetores são normalizados na codificação, então o produto escalar é igual ao cosseno.
- **Level 3:** O que esta função faz em toda chamada que código de produção não deve fazer? Expected: ela recodifica todos os filhos; armazene os vetores dos filhos uma única vez na indexação e gere o embedding apenas da query.
- **Level 3:** Dois pais têm um filho correspondente cada, e um terceiro pai tem três filhos correspondentes abaixo do corte. O que a função deixa passar? Expected: ela ranqueia apenas pelo melhor filho; um pai com vários bons filhos não ganha crédito extra a menos que você agregue os scores dos filhos por pai.

## Wrong answers

- "Retorne o pai de cada filho no topo, incluindo duplicatas." Vários filhos mapeiam para um único pai, e o texto repetido desperdiça o orçamento de contexto.
- "Deixe o filho tão grande quanto o pai." Aí não há ganho de precisão; a ideia é uma unidade pequena de correspondência e uma unidade grande de contexto.
- "A função sempre retorna exatamente top_k pais." Ela retorna menos quando filhos compartilham um pai.

## Taught in

A lição [estratégias de chunking](../../../phases/05-nlp-foundations-to-advanced/23-chunking-strategies-rag/) traz esta função e o insight de deduplicação, e a lição [RAG avançado](../../../phases/11-llm-engineering/07-advanced-rag/) desenha o layout de pai e filho.
