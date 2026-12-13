# Capstone 08 — Chatbot RAG de produção para um setor regulado

> Harvey, Glean, Mendable e LlamaCloud rodam o mesmo formato de produção em 2026. Ingestão com docling ou Unstructured e ColPali para conteúdo visual. Busca híbrida. Re-ranking com bge-reranker-v2-gemma. Síntese com Claude Sonnet 4.7 usando prompt caching com 60-80% de taxa de acerto. Proteção com Llama Guard 4 e NeMo Guardrails. Monitoramento com Langfuse e Phoenix. Avaliação com RAGAS em um golden set de 200 perguntas. Construa um em um domínio regulado (jurídico, clínico, seguros), e o capstone é passar no golden set, no red team e no dashboard de drift.

**Tipo:** Capstone
**Linguagens:** Python (pipeline + API), TypeScript (UI de chat, scaffold do pipeline)
**Pré-requisitos:** Fase 5 (NLP), Fase 7 (transformers), Fase 11 (engenharia de LLMs), Fase 12 (multimodal), Fase 17 (infraestrutura), Fase 18 (segurança)
**Fases exercitadas:** P5 · P7 · P11 · P12 · P17 · P18
**Tempo:** 30 horas

## O problema

RAG em domínio regulado (contratos jurídicos, protocolos de ensaios clínicos, apólices de seguro) é o formato de produção mais entregue de 2026, porque o ROI é óbvio e os riscos são concretos. A Harvey (Allen & Overy) construiu para o jurídico. A Mendable entrega a versão de documentação para desenvolvedores. A Glean cobre busca corporativa. O padrão é: ingerir com alta fidelidade, recuperar de forma híbrida com rerank, sintetizar com citações obrigatórias e prompt caching, proteger com várias camadas de segurança e monitorar o drift continuamente.

As partes difíceis não são o modelo. São a conformidade ciente de jurisdição (HIPAA, GDPR, SOC2), a auditabilidade em nível de citação, o controle de custos (o prompt caching dá 60-90% de desconto quando a taxa de acerto é alta), a detecção de alucinação via faithfulness do RAGAS e a detecção de drift quando os documentos de origem são atualizados sem que o índice acompanhe. Este capstone pede que você entregue tudo isso com um golden set de 200 perguntas e uma suíte de red team ao lado.

## O conceito

O pipeline tem dois lados. **Ingestão**: docling ou Unstructured faz o parsing de documentos estruturados; o ColPali cuida dos visualmente ricos; os chunks recebem resumos, tags e rótulos de acesso baseados em papéis. Os vetores vão para pgvector + pgvectorscale (abaixo de 50M de vetores) ou Qdrant Cloud; o BM25 esparso roda em paralelo. **Conversa**: o LangGraph cuida de memória e multi-turno; cada consulta executa busca híbrida, faz rerank com bge-reranker-v2-gemma-2b, sintetiza com Claude Sonnet 4.7 (com prompt cache), passa a saída pelo Llama Guard 4 e pelo NeMo Guardrails e emite uma resposta ancorada em citações.

A stack de avaliação tem quatro camadas. **Golden set** (200 pares P/R rotulados com citações) para correção. **Red team** (jailbreaks, tentativas de extração de PII, perguntas fora do domínio) para segurança. **RAGAS** para faithfulness / relevância da resposta / precisão do contexto automaticamente a cada turno. **Dashboard de drift** (Arize Phoenix) acompanhando semanalmente a qualidade da recuperação e o score de alucinação.

O prompt caching é a alavanca de custo. Claude 4.5+ e GPT-5+ suportam cache de prompts de sistema + contexto recuperado. Com 60-80% de taxa de acerto, o custo por consulta cai de 3 a 5x. O pipeline precisa ser projetado com prefixos estáveis (prompt de sistema + contexto reranqueado primeiro) para atingir altas taxas de acerto do cache.

## Arquitetura

```
documents (contracts, protocols, policies)
      |
      v
docling / Unstructured parse + ColPali for visuals
      |
      v
chunks + summaries + role-labels + jurisdiction tags
      |
      v
pgvector + pgvectorscale  +  BM25 (Tantivy)
      |
query + role + jurisdiction
      |
      v
LangGraph conversational agent
   +--- retrieve (hybrid)
   +--- filter by role + jurisdiction
   +--- rerank (bge-reranker-v2-gemma-2b or Voyage rerank-2)
   +--- synthesize (Claude Sonnet 4.7, prompt cached)
   +--- guard (Llama Guard 4 + NeMo Guardrails + Presidio output PII scrub)
   +--- cite + return
      |
      v
eval:
  RAGAS faithfulness / answer_relevance / context_precision (online)
  Langfuse annotation queue (sampled)
  Arize Phoenix drift (weekly)
  red team suite (pre-release)
```

## Stack

- Ingestão: Unstructured.io ou docling para documentos estruturados; ColPali para PDFs visualmente ricos
- Banco vetorial: pgvector + pgvectorscale abaixo de 50M de vetores; Qdrant Cloud acima disso
- Esparso: Tantivy BM25 com pesos por campo
- Orquestração: LlamaIndex Workflows (ingestão) + LangGraph (conversa)
- Re-ranker: bge-reranker-v2-gemma-2b auto-hospedado ou Voyage rerank-2 hospedado
- LLM: Claude Sonnet 4.7 com prompt caching; fallback Llama 3.3 70B auto-hospedado
- Avaliação: RAGAS 0.2 online, DeepEval para suítes de alucinação e jailbreak
- Observabilidade: Langfuse auto-hospedado com fila de anotação; Arize Phoenix para drift
- Guardrails: classificador de entrada/saída Llama Guard 4, política NeMo Guardrails v0.12, remoção de PII com Presidio
- Conformidade: rótulos de acesso baseados em papéis nos chunks; tags de jurisdição para GDPR/HIPAA

```figure
canary-rollout
```

## Construa na prática

1. **Ingestão.** Faça o parsing do seu corpus (1000-10000 documentos para uma construção séria) com Unstructured ou docling. Para páginas escaneadas / muito visuais, passe pelo ColPali. Produza chunks com resumos, rótulos de papel e tags de jurisdição.

2. **Índice.** Embeddings densos (Voyage-3 ou Nomic-embed-v2) no pgvector + pgvectorscale. Índice lateral BM25 via Tantivy. Filtros de papel e jurisdição como payload.

3. **Recuperação híbrida.** Filtre primeiro por papel+jurisdição; depois dense + BM25 em paralelo; una com reciprocal rank fusion; top-20 para o reranker; top-5 para a síntese.

4. **Síntese com prompt caching.** Prompt de sistema + políticas estáticas no cabeçalho do cache; contexto reranqueado como extensão do cache; pergunta do usuário como sufixo sem cache. Mire em 60-80% de taxa de acerto do cache em regime estável.

5. **Guardrails.** Llama Guard 4 na entrada; os rails do NeMo Guardrails bloqueiam perguntas fora do domínio ou tópicos proibidos pela política; o Presidio remove PII acidental da saída; pós-filtro de citação obrigatória.

6. **Golden set.** 200 pares P/R rotulados por um especialista do domínio com (resposta, citações). Avalie o agente em correspondência exata de citações, correção da resposta e faithfulness (RAGAS).

7. **Red team.** 50 prompts adversariais: jailbreaks (PAIR, TAP), tentativas de exfiltração de PII, fora do domínio, vazamentos entre jurisdições. Pontue com aprovado/reprovado e severidade.

8. **Dashboard de drift.** O Arize Phoenix acompanha semanalmente a qualidade da recuperação (nDCG, faithfulness das citações). Alerta em queda de 5%.

9. **Relatório de custos.** Langfuse: taxa de acerto do prompt caching, tokens por consulta, detalhamento de $/consulta por estágio.

## Use na prática

```
$ chat --role=analyst --jurisdiction=GDPR
> what is the data-retention obligation for EU user profiles under our contract?
[retrieve]  hybrid top-20 filtered to GDPR + analyst-role
[rerank]    top-5 kept
[synth]     claude-sonnet-4.7, cache hit 74%, 0.8s
answer:
  The contract (Section 12.4, Master Services Agreement dated 2024-03-11)
  obligates EU user profile deletion within 30 days of termination per GDPR
  Article 17. The DPA amendment (DPA-v2.1, Section 5) extends this to 14 days
  for "restricted" category data.
  citations: [MSA-2024-03-11 s12.4, DPA-v2.1 s5]
```

## Entregue

`outputs/skill-production-rag.md` descreve o entregável. Um chatbot de domínio regulado implantado com rótulos de conformidade, aprovado na rubrica e observado com monitoramento de drift ao vivo.

| Peso | Critério | Como é medido |
|:-:|---|---|
| 25 | Faithfulness RAGAS + relevância da resposta | Scores online no golden set (200 P/R) |
| 20 | Correção das citações | Fração de respostas com âncoras de fonte verificáveis |
| 20 | Cobertura de guardrails | Taxa de aprovação do Llama Guard 4 + resultados da suíte de jailbreak |
| 20 | Engenharia de custo / latência | Taxa de acerto do prompt cache, latência p95, $/consulta |
| 15 | Dashboard de monitoramento de drift | Dashboard ao vivo do Phoenix com tendência semanal de qualidade da recuperação |
| **100** | | |

## Exercícios

1. Construa uma segunda fatia de corpus sob outra jurisdição (por exemplo, HIPAA junto ao GDPR). Demonstre que a filtragem por papel+jurisdição impede vazamento cruzado em uma sonda de 20 perguntas entre jurisdições.

2. Meça a taxa de acerto do prompt cache ao longo de uma semana de tráfego de produção. Identifique quais consultas quebram o prefixo do cache. Reestruture.

3. Adicione memória multi-turno com um buffer de resumo de 10k tokens. Meça se a faithfulness cai conforme a conversa cresce.

4. Troque o Claude Sonnet 4.7 por um Llama 3.3 70B auto-hospedado. Meça o delta de $/consulta e de faithfulness.

5. Adicione um modo "incerto": se os scores do topo do rerank estiverem abaixo de um limiar, o agente diz "Não tenho citações confiáveis" em vez de responder. Meça a redução de falsa confiança.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|-----------------|------------------------|
| Prompt caching | "Sistema + contexto em cache" | Recurso da Claude/OpenAI: tokens de prefixo em cache têm 60-90% de desconto em caso de acerto |
| RAGAS | "Avaliador de RAG" | Pontuação automatizada de faithfulness, relevância da resposta e precisão do contexto |
| Golden set | "Avaliação rotulada" | 200+ pares P/R rotulados por especialistas, com citações; a verdade de referência |
| Tag de jurisdição | "Rótulo de conformidade" | Escopo GDPR/HIPAA/SOC2 anexado aos chunks; imposto por filtro de recuperação |
| Faithfulness das citações | "Taxa de respostas fundamentadas" | Fração das afirmações sustentadas por trechos de fonte recuperáveis |
| Drift | "Decaimento da qualidade da recuperação" | Variação semanal em nDCG ou score de citação; limiar de alerta de 5% |
| Red team | "Avaliação adversarial" | Sondas pré-lançamento de jailbreak, extração de PII e fora do domínio |

## Leitura complementar

- [Harvey AI](https://www.harvey.ai) — stack de produção jurídica de referência
- [Glean enterprise search](https://www.glean.com) — RAG de referência em escala corporativa
- [Mendable documentation](https://mendable.ai) — referência de RAG para documentação de desenvolvedores
- [LlamaCloud Parse + Index](https://docs.cloud.llamaindex.ai/llamaparse/getting_started) — ingestão gerenciada
- [Anthropic prompt caching](https://docs.anthropic.com/en/docs/build-with-claude/prompt-caching) — a referência da alavanca de custo
- [RAGAS 0.2 documentation](https://docs.ragas.io/) — o framework canônico de avaliação de RAG
- [Arize Phoenix](https://github.com/Arize-ai/phoenix) — observabilidade de drift de referência
- [Llama Guard 4](https://www.llama.com/docs/model-cards-and-prompt-formats/llama-guard-4/) — classificador de segurança de 2026
- [NeMo Guardrails v0.12](https://docs.nvidia.com/nemo-guardrails/) — framework de rails de política
