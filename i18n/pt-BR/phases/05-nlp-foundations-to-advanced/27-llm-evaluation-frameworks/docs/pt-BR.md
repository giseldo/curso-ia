# Avaliação de LLMs — RAGAS, DeepEval, G-Eval

> Correspondência exata e F1 perdem a equivalência semântica. Revisão humana não escala. LLM-as-judge é a resposta em produção — com calibração suficiente para confiar no número.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 13 (Question Answering), Fase 5 · 14 (Recuperação de Informação)
**Tempo:** ~75 minutos

## O problema

Seu sistema RAG responde: "June 29th, 2007."
A referência padrão-ouro é: "June 29, 2007."
Exact Match pontua 0. F1 pontua ~75%. Um humano pontuaria 100%.

Agora multiplique por 10.000 casos de teste. Multiplique novamente por cada mudança no recuperador, chunking, prompt ou modelo. Você precisa de um avaliador que entenda significado, rode barato em escala, não minta sobre regressões e traga à tona os modos de falha certos.

Em 2026, três frameworks dominam esse problema.

- **RAGAS.** Retrieval-Augmented Generation ASsessment. Quatro métricas de RAG (fidelidade, relevância da resposta, precisão do contexto, recall do contexto) com backends de NLI + juiz LLM. Baseado em pesquisa, leve.
- **DeepEval.** Pytest para LLMs. Métricas G-Eval, conclusão de tarefa, alucinação e viés. Nativo para CI/CD.
- **G-Eval.** Um método (e uma métrica do DeepEval): LLM-as-judge com chain-of-thought, critérios customizados, pontuação 0-1.

Todos os três se apoiam em LLM-as-judge. Esta lição constrói intuição para o método e a camada de confiança ao redor dele.

## O conceito

![Quatro dimensões de avaliação, arquitetura LLM-as-judge](../assets/llm-evaluation.svg)

**LLM-as-judge.** Substitua uma métrica estática por um LLM que pontua saídas dada uma rubrica. Dado `(consulta, contexto, resposta)`, envie um prompt a um LLM juiz: "Pontue de 0-1 em fidelidade." Retorne a pontuação.

Por que funciona: LLMs aproximam o julgamento humano por uma fração minúscula do custo. GPT-4o-mini a ~$0,003 por caso avaliado permite rodadas de avaliação de regressão com 1.000 amostras por menos de $5.

Por que falha silenciosamente:

1. **Viés do juiz.** Juízes preferem respostas mais longas, respostas da sua própria família de modelos e respostas que combinam com o estilo do prompt.
2. **Falhas de parse de JSON.** JSON inválido → pontuação NaN → excluída silenciosamente do agregado. Usuários de RAGAS conhecem essa dor. Proteja com try/except + modo de falha explícito.
3. **Deriva entre versões de modelo.** Atualizar o juiz altera todas as métricas. Congele o modelo + versão do juiz.

**As quatro do RAG.**

| Métrica | Pergunta | Backend |
|---------|----------|---------|
| Fidelidade (Faithfulness) | Cada afirmação na resposta vem do contexto recuperado? | Implicação baseada em NLI |
| Relevância da resposta | A resposta endereça a pergunta? | Gerar perguntas hipotéticas a partir da resposta; comparar com a pergunta real |
| Precisão do contexto | Dos chunks recuperados, qual fração era relevante? | LLM-judge |
| Recall do contexto | A recuperação retornou tudo o que era necessário? | LLM-judge contra a resposta padrão-ouro |

**G-Eval.** Defina um critério customizado: "A resposta citou a fonte correta?" O framework expande automaticamente em passos de avaliação chain-of-thought e então pontua de 0-1. Bom para dimensões de qualidade específicas do domínio que o RAGAS não cobre.

**Calibração.** Nunca confie na pontuação bruta do juiz até ter uma correlação contra rótulos humanos. Execute 100 exemplos rotulados à mão. Plote juiz vs humano. Calcule o rho de Spearman. Se rho < 0,7, sua rubrica de juiz precisa de trabalho.

```figure
n5-judge-gauge
```

## Construa na prática

### Passo 1: fidelidade com NLI (estilo RAGAS)

```python
from typing import Callable
from transformers import pipeline

nli = pipeline("text-classification",
               model="MoritzLaurer/DeBERTa-v3-large-mnli-fever-anli-ling-wanli",
               top_k=None)

# `llm` é qualquer callable: prompt str -> str gerada.
# Exemplo: llm = lambda p: client.messages.create(model="claude-haiku-4-5", ...).content[0].text
LLM = Callable[[str], str]


def atomic_claims(answer: str, llm: LLM) -> list[str]:
    prompt = f"""Break this answer into simple factual claims (one per line):
{answer}
"""
    return llm(prompt).splitlines()


def faithfulness(answer: str, context: str, llm: LLM) -> float:
    claims = atomic_claims(answer, llm)
    if not claims:
        return 0.0
    supported = 0
    for claim in claims:
        result = nli({"text": context, "text_pair": claim})[0]
        entail = next((s for s in result if s["label"] == "entailment"), None)
        if entail and entail["score"] > 0.5:
            supported += 1
    return supported / len(claims)
```

Decomponha a resposta em afirmações atômicas. Verifique por NLI cada afirmação contra o contexto recuperado. Fidelidade = fração sustentada.

### Passo 2: relevância da resposta

```python
import numpy as np
from sentence_transformers import SentenceTransformer

# encoder: qualquer modelo que implemente .encode(texts, normalize_embeddings=True) -> ndarray
# ex.: encoder = SentenceTransformer("BAAI/bge-small-en-v1.5")

def answer_relevance(question: str, answer: str, encoder, llm: LLM, n: int = 3) -> float:
    prompt = f"Write {n} questions this answer could be the answer to:\n{answer}"
    generated = [line for line in llm(prompt).splitlines() if line.strip()][:n]
    if not generated:
        return 0.0
    q_emb = np.asarray(encoder.encode([question], normalize_embeddings=True)[0])
    g_embs = np.asarray(encoder.encode(generated, normalize_embeddings=True))
    sims = [float(q_emb @ g_emb) for g_emb in g_embs]
    return sum(sims) / len(sims)
```

Se a resposta implica perguntas diferentes da que foi feita, a relevância cai.

### Passo 3: métrica customizada G-Eval

```python
from deepeval.metrics import GEval
from deepeval.test_case import LLMTestCaseParams, LLMTestCase

metric = GEval(
    name="Correctness",
    criteria="The answer should be factually accurate and match the expected output.",
    evaluation_steps=[
        "Read the expected output.",
        "Read the actual output.",
        "List factual claims in the actual output.",
        "For each claim, mark supported or unsupported by the expected output.",
        "Return score = fraction supported.",
    ],
    evaluation_params=[LLMTestCaseParams.INPUT, LLMTestCaseParams.ACTUAL_OUTPUT, LLMTestCaseParams.EXPECTED_OUTPUT],
)

test = LLMTestCase(input="When was the first iPhone released?",
                   actual_output="June 29th, 2007.",
                   expected_output="June 29, 2007.")
metric.measure(test)
print(metric.score, metric.reason)
```

Os passos de avaliação são a rubrica. Passos explícitos são mais estáveis do que prompts implícitos de "pontue de 0-1".

### Passo 4: portão de CI

```python
import deepeval
from deepeval.metrics import FaithfulnessMetric, ContextualRelevancyMetric


def test_rag_system():
    cases = load_regression_cases()
    faith = FaithfulnessMetric(threshold=0.85)
    rel = ContextualRelevancyMetric(threshold=0.7)
    for case in cases:
        faith.measure(case)
        assert faith.score >= 0.85, f"faithfulness regression on {case.id}"
        rel.measure(case)
        assert rel.score >= 0.7, f"relevancy regression on {case.id}"
```

Entregue como um arquivo pytest. Execute em todo PR. Bloqueie merges em caso de regressões.

### Passo 5: avaliação didática do zero

Veja `code/main.py`. Aproximações apenas com stdlib de fidelidade (sobreposição de afirmações da resposta com o contexto) e relevância (sobreposição de tokens da resposta com os tokens da pergunta). Não é para produção. Mostra o formato.

## Armadilhas

- **Sem calibração.** Um juiz com 0,3 de correlação com rótulos humanos é ruído. Exija uma rodada de calibração antes de colocar em produção.
- **Autoavaliação.** Usar o mesmo LLM para gerar e julgar infla as pontuações em 10-20%. Use uma família de modelos diferente para o juiz.
- **Viés posicional em julgamento par a par.** Juízes preferem a primeira opção apresentada. Sempre randomize a ordem e execute ambas.
- **Agregado bruto esconde falhas.** Uma pontuação média de 0,85 frequentemente esconde 5% de falhas catastróficas. Sempre inspecione o quantil inferior.
- **Apodrecimento do dataset padrão-ouro.** Conjuntos de avaliação sem versionamento que mudam ao longo do tempo quebram a comparação longitudinal. Marque (tag) o dataset a cada mudança.
- **Custo de LLM.** Em escala, chamadas de juiz dominam o custo. Use o modelo mais barato que atinja o limiar de calibração. GPT-4o-mini, Claude Haiku, Mistral-small.

## Use na prática

A stack de 2026:

| Caso de uso | Framework |
|-------------|-----------|
| Monitoramento de qualidade de RAG | RAGAS (4 métricas) |
| Portões de regressão em CI/CD | DeepEval + pytest |
| Critérios customizados de domínio | G-Eval dentro do DeepEval |
| Monitoramento online em tráfego ao vivo | RAGAS em modo sem referência |
| Verificações pontuais com humano no circuito | LangSmith ou Phoenix com UI de anotação |
| Red-teaming / avaliação de segurança | Promptfoo + DeepEval |

Stack típica: RAGAS para monitoramento, DeepEval para CI, G-Eval para novas dimensões. Execute os três; eles discordam de forma útil.

## Entregue

Salve como `outputs/skill-eval-architect.md`:

```markdown
---
name: eval-architect
description: Design an LLM evaluation plan with calibrated judge and CI gates.
version: 1.0.0
phase: 5
lesson: 27
tags: [nlp, evaluation, rag]
---

Given a use case (RAG / agent / generative task), output:

1. Metrics. Faithfulness / relevance / context-precision / context-recall + any custom G-Eval metrics with criteria.
2. Judge model. Named model + version, rationale for cost vs accuracy.
3. Calibration. Hand-labeled set size, target Spearman rho vs human > 0.7.
4. Dataset versioning. Tag strategy, change log, stratification.
5. CI gate. Thresholds per metric, regression-window logic, bottom-quantile alert.

Refuse to rely on a judge untested against ≥50 human-labeled examples. Refuse self-evaluation (same model generates + judges). Refuse aggregate-only reporting without bottom-10% surfacing. Flag any pipeline where judge upgrade lands without parallel baseline eval.
```

## Exercícios

1. **Fácil.** Use o RAGAS em 10 exemplos de RAG com alucinações conhecidas. Verifique se a métrica de fidelidade pega cada uma.
2. **Médio.** Rotule manualmente 50 respostas de QA de 0-1 para corretude. Pontue com G-Eval. Meça o rho de Spearman entre juiz e humano.
3. **Difícil.** Construa um portão de CI em pytest com DeepEval. Regrida intencionalmente o recuperador. Verifique se o portão falha. Adicione alerta de quantil inferior via verificação de limiar nos 10% piores.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| LLM-as-judge | Pontuar com um LLM | Enviar um prompt a um modelo juiz para pontuar saídas de 0-1 dada uma rubrica. |
| RAGAS | A biblioteca de métricas de RAG | Framework de avaliação open-source com 4 métricas de RAG sem referência. |
| Fidelidade (Faithfulness) | A resposta é fundamentada? | Fração das afirmações da resposta implicadas pelo contexto recuperado. |
| Precisão do contexto | Os chunks recuperados eram relevantes? | Fração dos chunks top-K que realmente importaram. |
| Recall do contexto | A recuperação encontrou tudo? | Fração das afirmações da resposta padrão-ouro sustentadas pelos chunks recuperados. |
| G-Eval | Juiz LLM customizado | Rubrica + passos de avaliação chain-of-thought + pontuação 0-1. |
| Calibração | Confiar mas verificar | Correlação de Spearman entre a pontuação do juiz e a pontuação humana. |

## Leitura adicional

- [Es et al. (2023). RAGAS: Automated Evaluation of Retrieval Augmented Generation](https://arxiv.org/abs/2309.15217) — o artigo do RAGAS.
- [Liu et al. (2023). G-Eval: NLG Evaluation using GPT-4 with Better Human Alignment](https://arxiv.org/abs/2303.16634) — o artigo do G-Eval.
- [DeepEval docs](https://deepeval.com/docs/metrics-introduction) — stack aberta de produção.
- [Zheng et al. (2023). Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena](https://arxiv.org/abs/2306.05685) — vieses, calibração, limites.
- [MLflow GenAI Scorer](https://mlflow.org/blog/third-party-scorers) — framework unificador que integra RAGAS, DeepEval, Phoenix.
