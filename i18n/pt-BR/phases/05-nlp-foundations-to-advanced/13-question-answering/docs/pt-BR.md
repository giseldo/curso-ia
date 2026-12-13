# Sistemas de Resposta a Perguntas (Question Answering)

> Três sistemas moldaram o QA moderno. O extrativo encontrou spans. O aumentado por recuperação os ancorou em documentos. O generativo produziu respostas. Todo assistente de IA moderno é uma mistura dos três.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 11 (Tradução Automática), Fase 5 · 10 (Mecanismo de Atenção)
**Tempo:** ~75 minutos

## O problema

Um usuário digita "When did the first iPhone launch?" e espera "June 29, 2007." Não "Apple's history is long and varied." Não "2007" isolado sem uma frase. Uma resposta direta, ancorada e correta.

Três arquiteturas dominaram o QA na última década.

- **QA Extrativo.** Dada uma pergunta e uma passagem que sabidamente contém a resposta, encontre os índices de início e fim do span da resposta na passagem. O SQuAD é o benchmark canônico.
- **QA de Domínio Aberto.** A passagem não é fornecida. Recupere a passagem relevante primeiro, depois extraia ou gere uma resposta. Essa é a base de todo pipeline RAG hoje.
- **QA Generativo / Livro Fechado.** Um modelo de linguagem grande responde a partir de sua memória paramétrica. Sem recuperação. Mais rápido na inferência, menos confiável em fatos.

A tendência em 2026 é híbrida: recupere as melhores poucas passagens e, em seguida, peça a um modelo generativo que responda ancorado nessas passagens. Isso é RAG, e a lição 14 cobre a metade da recuperação em profundidade. Esta lição constrói a metade do QA.

## O conceito

![Arquiteturas de QA: extrativo, aumentado por recuperação, generativo](../assets/qa.svg)

**Extrativo.** Codifique pergunta e passagem juntas com um transformer (família BERT). Treine dois cabeçalhos que preveem os índices de token inicial e final da resposta. A perda é entropia cruzada sobre posições válidas. A saída é um span da passagem. Nunca alucina (por construção), nunca lida com perguntas que a passagem não pode responder (por construção).

**Aumentado por recuperação (RAG).** Duas etapas. Primeiro, um recuperador (retriever) encontra as `k` melhores passagens de um corpus. Segundo, um leitor (reader — extrativo ou generativo) produz a resposta usando essas passagens. A divisão retriever-reader permite que cada um seja treinado e avaliado independentemente. O RAG moderno frequentemente adiciona um reranker entre eles.

**Generativo.** Um LLM apenas decoder (GPT, Claude, Llama) responde a partir de pesos aprendidos. Sem etapa de recuperação. Excelente em conhecimento comum, catastrófico em fatos raros ou recentes. A taxa de alucinação é inversamente correlacionada à frequência do fato nos dados de pré-treinamento.

```figure
qa-span
```

## Construa na prática

### Passo 1: QA extrativo com um modelo pré-treinado

```python
from transformers import pipeline

qa = pipeline("question-answering", model="deepset/roberta-base-squad2")

passage = (
    "Apple Inc. released the first iPhone on June 29, 2007. "
    "The device was announced by Steve Jobs at Macworld in January 2007."
)
question = "When was the first iPhone released?"

answer = qa(question=question, context=passage)
print(answer)
```

```python
{'score': 0.98, 'start': 57, 'end': 70, 'answer': 'June 29, 2007'}
```

`deepset/roberta-base-squad2` é treinado no SQuAD 2.0, que inclui perguntas sem resposta. Por padrão, o pipeline `question-answering` retorna o span de maior pontuação mesmo quando a pontuação nula do modelo vence — ele *não* retorna automaticamente uma resposta vazia. Para obter o comportamento explícito de "sem resposta", passe `handle_impossible_answer=True` para a chamada do pipeline: o pipeline então retorna uma resposta vazia apenas quando a pontuação nula excede todas as pontuações de span. Sempre verifique o campo `score` de qualquer forma.

### Passo 2: um pipeline aumentado por recuperação (esboço)

```python
from sentence_transformers import SentenceTransformer
import numpy as np

encoder = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")

corpus = [
    "Apple Inc. released the first iPhone on June 29, 2007.",
    "Macworld 2007 featured the iPhone announcement by Steve Jobs.",
    "Android launched in 2008 as Google's mobile operating system.",
    "The first iPod was released in 2001.",
]
corpus_embeddings = encoder.encode(corpus, normalize_embeddings=True)


def retrieve(question, top_k=2):
    q_emb = encoder.encode([question], normalize_embeddings=True)
    sims = (corpus_embeddings @ q_emb.T).squeeze()
    order = np.argsort(-sims)[:top_k]
    return [corpus[i] for i in order]


def answer(question):
    passages = retrieve(question, top_k=2)
    combined = " ".join(passages)
    return qa(question=question, context=combined)


print(answer("When was the first iPhone released?"))
```

Pipeline de duas etapas. O recuperador denso (Sentence-BERT) encontra passagens relevantes por similaridade semântica. O leitor extrativo (RoBERTa-SQuAD) extrai o span da resposta das melhores passagens combinadas. Funciona em corpora pequenos. Para um corpus de um milhão de documentos, use FAISS ou um banco de dados vetorial.

### Passo 3: generativo com RAG

```python
def rag_generate(question, llm):
    passages = retrieve(question, top_k=3)
    prompt = f"""Context:
{chr(10).join('- ' + p for p in passages)}

Question: {question}

Answer using only the context above. If the context does not contain the answer, say "I don't know."
"""
    return llm(prompt)
```

O padrão de prompt importa. Dizer explicitamente ao modelo para se ancorar no contexto e retornar "I don't know" quando o contexto for insuficiente reduz as taxas de alucinação em 40-60% em comparação ao prompting ingênuo. Padrões mais elaborados adicionam citações, pontuações de confiança e extração estruturada.

### Passo 4: avaliação que reflete o mundo real

O SQuAD usa **Exact Match (EM)** e **F1 em nível de token**. EM é uma correspondência estrita após normalização (minúsculas, remover pontuação, remover artigos) — ou a previsão corresponde exatamente ou pontua 0. O F1 é calculado sobre a sobreposição de tokens entre previsão e referência e dá crédito parcial. Ambos subestimam paráfrases: "June 29, 2007" vs. "June 29th, 2007" tipicamente recebe 0 de EM (o ordinal quebra a normalização), mas ainda ganha F1 substancial dos tokens sobrepostos.

Para QA em produção:

- **Acurácia da resposta** (julgada por LLM ou por humanos, já que métricas não capturam equivalência semântica).
- **Acurácia de citação.** A passagem citada realmente sustenta a resposta? Trivial de verificar automaticamente com correspondência de strings entre citações geradas e passagens recuperadas.
- **Calibração de recusa.** Quando a resposta não está nas passagens recuperadas, o sistema diz corretamente "I don't know"? Meça a taxa de falsa confiança.
- **Revocação da recuperação (retrieval recall).** Antes de avaliar o leitor, meça se o recuperador coloca a passagem certa entre as `k` melhores. Um leitor não consegue corrigir uma passagem ausente.

### RAGAS: o framework de avaliação em produção de 2026

O `RAGAS` foi construído especificamente para sistemas RAG e é o padrão de entrega em 2026. Ele pontua quatro dimensões sem exigir referências ouro:

- **Fidelidade (Faithfulness).** Cada afirmação na resposta vem do contexto recuperado? Medido por implicação lógica baseada em NLI. Sua métrica primária de alucinação.
- **Relevância da resposta (Answer relevance).** A resposta aborda a pergunta? Medido gerando perguntas hipotéticas a partir da resposta e comparando com a pergunta real.
- **Precisão do contexto (Context precision).** Dos trechos recuperados, qual fração era realmente relevante? Baixa precisão = ruído no prompt.
- **Revocação do contexto (Context recall).** O conjunto recuperado continha toda a informação necessária? Baixa revocação = o leitor não consegue ter sucesso.

A pontuação sem referência permite avaliar no tráfego real de produção sem respostas ouro curadas. Adicione LLM-as-judge por cima para perguntas abertas onde métricas de correspondência exata são inúteis.

`pip install ragas`. Conecte seu recuperador + leitor. Obtenha quatro escalares por consulta. Dispare alertas em regressões.

## Use na prática

A stack de 2026.

| Caso de uso | Recomendado |
|-------------|-------------|
| Dada a passagem, encontrar o span da resposta | `deepset/roberta-base-squad2` |
| Sobre um corpus fixo, livro fechado não aceitável | RAG: recuperador denso + leitor LLM |
| Tempo real sobre um repositório de documentos | RAG com recuperador híbrido (BM25 + denso) + reranker (lição 14) |
| QA conversacional (perguntas de acompanhamento) | LLM com histórico de conversa + RAG em cada turno |
| Domínios altamente factuais e regulados | Extrativo sobre um corpus autoritativo; nunca generativo sozinho |

O QA extrativo está fora de moda em 2026 porque RAG com LLMs lida com mais casos. Ele ainda é entregue em contextos onde citação literal é exigida: pesquisa jurídica, conformidade regulatória, ferramentas de auditoria.

## Entregue

Salve como `outputs/skill-qa-architect.md`:

```markdown
---
name: qa-architect
description: Choose QA architecture, retrieval strategy, and evaluation plan.
version: 1.0.0
phase: 5
lesson: 13
tags: [nlp, qa, rag]
---

Given requirements (corpus size, question type, factuality constraint, latency budget), output:

1. Architecture. Extractive, RAG with extractive reader, RAG with generative reader, or closed-book LLM. One-sentence reason.
2. Retriever. None, BM25, dense (name the encoder), or hybrid.
3. Reader. SQuAD-tuned model, LLM by name, or "domain-fine-tuned DistilBERT."
4. Evaluation. EM + F1 for extractive benchmarks; answer accuracy + citation accuracy + refusal calibration for production. Name what you are measuring and how you are measuring it.

Refuse closed-book LLM answers for regulatory or compliance-sensitive questions. Refuse any QA system without a retrieval-recall baseline (you cannot evaluate the reader without knowing the retriever surfaced the right passage). Flag questions that require multi-hop reasoning as needing specialized multi-hop retrievers like HotpotQA-trained systems.
```

## Exercícios

1. **Fácil.** Configure o pipeline extrativo SQuAD acima em 10 passagens da Wikipedia. Crie manualmente 10 perguntas. Meça com que frequência a resposta está correta. Você deve ver 7-9 corretas se as passagens e perguntas estiverem limpas.
2. **Médio.** Adicione um classificador de recusa. Quando a maior pontuação de recuperação estiver abaixo de um limiar (digamos, 0.3 de cosseno), retorne "I don't know" em vez de chamar o leitor. Ajuste o limiar em um conjunto separado para teste.
3. **Difícil.** Construa um pipeline RAG sobre um corpus de 10.000 documentos à sua escolha. Implemente recuperação híbrida (BM25 + denso) com fusão RRF (veja lição 14). Meça a acurácia das respostas com e sem a etapa híbrida. Documente quais tipos de perguntas mais se beneficiam.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| QA Extrativo | Encontrar o span da resposta | Prever índices de início e fim da resposta dentro de uma passagem dada. |
| QA de domínio aberto | QA sobre um corpus | Nenhuma passagem dada; precisa recuperar e depois responder. |
| RAG | Recuperar e depois gerar | Geração aumentada por recuperação. Pipeline recuperador + leitor. |
| SQuAD | Benchmark canônico | Stanford Question Answering Dataset. Métricas EM + F1. |
| Alucinação | Resposta inventada | Saída do leitor não suportada pelo contexto recuperado. |
| Calibração de recusa | Saber quando ficar quieto | O sistema diz corretamente "I don't know" quando não consegue responder. |

## Leitura complementar

- [Rajpurkar et al. (2016). SQuAD: 100,000+ Questions for Machine Comprehension of Text](https://arxiv.org/abs/1606.05250) — o artigo do benchmark.
- [Karpukhin et al. (2020). Dense Passage Retrieval for Open-Domain QA](https://arxiv.org/abs/2004.04906) — DPR, o recuperador denso canônico para QA.
- [Lewis et al. (2020). Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks](https://arxiv.org/abs/2005.11401) — o artigo que batizou o RAG.
- [Gao et al. (2023). Retrieval-Augmented Generation for Large Language Models: A Survey](https://arxiv.org/abs/2312.10997) — levantamento abrangente de RAG.
