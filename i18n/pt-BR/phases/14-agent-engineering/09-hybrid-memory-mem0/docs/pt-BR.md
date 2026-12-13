# Memória Híbrida: Vetor + Grafo + KV

> A memória híbrida executa três armazenamentos em paralelo — vetorial para similaridade semântica, KV para busca rápida de fatos, grafo para raciocínio entidade-relacionamento — com uma camada de pontuação que os funde na recuperação. Esse é um padrão de produção amplamente usado para memória externa; o Mem0 (Chhikara et al., 2025) é uma implementação de referência.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 14 · 07 (MemGPT), Fase 14 · 08 (Blocos do Letta)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Explicar por que um único armazenamento (apenas vetor, apenas grafo, apenas KV) é insuficiente para memória de agentes.
- Nomear os três armazenamentos paralelos do Mem0 e para que cada um otimiza.
- Descrever a pontuação de fusão do Mem0 — relevância, importância, recência — e por que ela é uma soma ponderada, não uma hierarquia.
- Implementar uma memória de brinquedo de três armazenamentos em stdlib com um `add()` que escreve nos três e um `search()` que funde resultados.

## O problema

Cada armazenamento é certo para apenas uma de três classes de consulta:

- **Similaridade semântica** — "o que discutimos sobre deriva de agentes na semana passada?" Vetor vence; KV e grafo erram.
- **Busca de fatos** — "qual é o número de telefone do usuário?" KV vence; vetor é desperdício, grafo é exagero.
- **Raciocínio relacional** — "quais clientes compartilham a mesma entidade de cobrança?" Grafo vence; vetor e KV não conseguem responder.

Agentes em produção emitem todas as três em uma única sessão. Uma memória de armazenamento único está sempre errada para duas delas. A contribuição do Mem0 é conectar os três por trás de uma única superfície `add`/`search` com uma função de pontuação que os funde.

## O conceito

### Três armazenamentos em paralelo

Mem0 (arXiv:2504.19413, abril de 2025) em `add(text, user_id, metadata)`:

1. Extrair fatos candidatos do texto (uma etapa guiada por LLM).
2. Escrever cada fato no armazenamento vetorial (embedding) para busca semântica.
3. Escrever cada fato no armazenamento KV chaveado em `(user_id, fact_type, entity)` para busca em $O(1)$.
4. Escrever cada fato no armazenamento em grafo (Mem0g) como arestas tipadas para consultas relacionais.

Em `search(query, user_id)`:

1. O armazenamento vetorial retorna o top-k por cosseno de embedding.
2. O armazenamento KV retorna acertos diretos chaveados por `(user_id, type, entity)` derivados da consulta.
3. O armazenamento em grafo retorna o subgrafo alcançável a partir das entidades da consulta.
4. Uma camada de pontuação funde os três.

### Pontuação de fusão

```
score = w_relevance * relevance(q, record)
      + w_importance * importance(record)
      + w_recency * recency(record)
```

- **Relevância** — cosseno vetorial, correspondência exata no KV, peso de caminho no grafo.
- **Importância** — marcada no momento da escrita ou aprendida (alguns fatos importam mais: nomes, IDs, políticas).
- **Recência** — decaimento exponencial ao longo do tempo desde a última escrita ou leitura.

Os pesos são ajustados por produto. Maior `w_recency` para agentes de chat; maior `w_importance` para agentes de compliance; maior `w_relevance` para agentes de recuperação.

### Mem0g e raciocínio temporal

O Mem0g adiciona um detector de conflitos. Quando um novo fato contradiz uma aresta existente, a aresta existente é marcada como inválida, mas não deletada. Consultas temporais ("qual era a cidade do usuário em março?") percorrem o subgrafo válido naquele instante.

Esse é o comportamento de nível de compliance que o padrão de invalidação do Letta generaliza.

### Números de benchmark

O artigo do Mem0 reporta (2025):

- **LoCoMo** (memória de conversa longa): 91,6
- **LongMemEval** (memória episódica de longo horizonte): 93,4
- **BEAM 1M** (benchmark de memória de 1M de tokens): 64,1

Baselines de comparação (LLM de contexto completo 128k, armazenamento vetorial plano, KV plano) todos perdem por 10+ pontos. Benchmarks sozinhos não justificam a escolha — o formato operacional sim —, mas os números mostram que o design de fusão não é um erro de arredondamento.

### Taxonomia de escopo

O Mem0 divide a memória por escopo:

- **Memória de usuário** — persiste entre sessões, chaveada em `user_id`.
- **Memória de sessão** — persiste dentro de uma única thread.
- **Memória de agente** — estado por instância de agente.

Toda escrita escolhe um escopo. A recuperação pode consultar entre escopos com pesos por escopo. Misturar escopos sem cuidado é como acontecem incidentes de "o assistente contou para a Alice sobre o projeto do Bob".

### Onde esse padrão dá errado

- **Deriva de embeddings.** Resultados vetoriais que parecem certos nas primeiras cem consultas degradam conforme o corpus cresce. Adicione re-embedding periódico dos top-N registros mais usados.
- **Inchaço de schema KV.** `(user_id, type, entity)` parece simples até que cada equipe adicione seu próprio `type`. Audite o conjunto de tipos trimestralmente.
- **Explosão do grafo.** Um extrator ruidoso adiciona 50 arestas por mensagem. Limite escritas no grafo por chamada `add`; descarte arestas de baixa confiança.

```figure
ae-memory-fusion
```

## Construa na prática

`code/main.py` implementa o padrão de três armazenamentos em stdlib:

- `VectorStore` — similaridade ingênua por sobreposição de tokens como substituto de embedding.
- `KVStore` — dicionário chaveado em `(user_id, fact_type, entity)`.
- `GraphStore` — arestas tipadas `(subject, relation, object, valid)`.
- `Mem0` — fachada de alto nível com `add()`, `search()`, pontuação de fusão e recuperação ciente de escopo.
- Um rastro trabalhado em uma conversa multiusuário e multi-sessão.

Execute:

```
python3 code/main.py
npx tsx code/main.ts
```

A saída mostra três caminhos de recuperação separados mais o top-k fundido. Inverta os pesos de pontuação no topo de `main()` e veja o ranking mudar.

## Use na prática

- **Mem0 (Apache 2.0)** — pronto para produção. Auto-hospede com Postgres + Qdrant + Neo4j, ou use a nuvem gerenciada.
- **Letta** — três camadas core/recall/archival; traga seus próprios backends vetorial e de grafo.
- **Zep** — alternativa comercial com KG temporal e extração de fatos.
- **Construções customizadas** — quando você precisa de controle exato sobre o extrator (compliance) ou pesos de fusão (agentes de voz onde recência domina).

## Entregue

`outputs/skill-hybrid-memory.md` gera um esqueleto de memória de três armazenamentos com pontuador de fusão, taxonomia de escopo e invalidação temporal conectados.

## Exercícios

1. Substitua a similaridade vetorial de brinquedo por um modelo real de embeddings (sentence-transformers, Ollama, OpenAI embeddings). Meça recall@10 em uma conversa longa sintética. O ranking deriva ao longo de 1000 escritas?
2. Adicione uma consulta temporal: `search(query, as_of=timestamp)`. Retorne apenas registros válidos naquele momento ou antes. Qual armazenamento precisa de mais trabalho?
3. Implemente um detector de conflitos: se um fato entrante contradiz uma aresta do grafo, invalide a aresta antiga e registre ambas. Teste em "usuário mora em Berlim" -> "usuário mora em Lisboa".
4. Estenda o pontuador de fusão para incluir uma dimensão `user_feedback` (joinha positivo em registros recuperados). Como você evita manipulação (o agente só retorna registros de que já gostou)?
5. Leia a documentação do Mem0 (`docs.mem0.ai`). Porte o exemplo de brinquedo para chamadas do cliente `mem0`. Compare a qualidade de recuperação nas mesmas 20 consultas de teste.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Memória híbrida | "Vetor mais grafo mais KV" | Três armazenamentos escritos em paralelo, fundidos na recuperação |
| Extração de fatos | "Ingestão de memória" | Etapa de LLM que quebra texto em tuplas (entidade, relação, fato) |
| Pontuação de fusão | "Ranking de relevância" | Soma ponderada de relevância, importância, recência |
| Escopo | "Namespace de memória" | user / session / agent — determina quem vê o quê |
| Mem0g | "Grafo de memória" | Arestas tipadas com validade temporal para consultas relacionais |
| Invalidação temporal | "Soft delete" | Marcar arestas contraditas como inválidas; nunca deletar |
| Deriva de embedding | "Apodrecimento da recuperação" | Qualidade vetorial degrada conforme o corpus cresce; re-embedar periodicamente |

## Leitura adicional

- [Chhikara et al., Mem0 (arXiv:2504.19413)](https://arxiv.org/abs/2504.19413) — o artigo original
- [Mem0 docs](https://docs.mem0.ai/platform/overview) — API de produção, SDKs, nuvem gerenciada
- [Packer et al., MemGPT (arXiv:2310.08560)](https://arxiv.org/abs/2310.08560) — o predecessor de contexto virtual
- [Letta, Memory Blocks blog](https://www.letta.com/blog/memory-blocks) — o design irmão em três camadas
