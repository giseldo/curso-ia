# Inferência em Linguagem Natural — Implicação Textual

> "t implica h" significa que um humano lendo t concluiria que h é verdadeiro. NLI é a tarefa de prever implicação / contradição / neutro. Entediante na superfície, estrutural em produção.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 05 (Análise de Sentimento), Fase 5 · 13 (Question Answering)
**Tempo:** ~60 minutos

## O problema

Você construiu um sumarizador. Ele produziu um resumo. Como saber se o resumo não contém uma alucinação?

Você construiu um chatbot. Ele respondeu "sim". Como saber se a resposta é sustentada pela passagem recuperada?

Você precisa classificar 10.000 artigos de notícias por tópico. Não tem rótulos de treinamento. Consegue reutilizar um modelo?

Todos os três problemas se reduzem à Inferência em Linguagem Natural (NLI). A NLI pergunta: dada uma premissa `t` e uma hipótese `h`, `h` é implicado por `t`, contradito ou neutro (não relacionado)?

- **Verificação de alucinação:** `t` = documento de origem, `h` = afirmação do resumo. Não implicação = alucinação.
- **QA fundamentado:** `t` = passagem recuperada, `h` = resposta gerada. Não implicação = fabricação.
- **Classificação zero-shot:** `t` = documento, `h` = rótulo verbalizado ("Isto é sobre esportes"). Implicação = rótulo previsto.

Uma tarefa, três usos em produção. É por isso que todo framework de avaliação de RAG traz um modelo de NLI por baixo dos panos.

## O conceito

![NLI: classificação em três vias, premissa vs hipótese](../assets/nli.svg)

**Os três rótulos.**

- **Implicação (Entailment).** `t` → `h`. "O gato está no tapete" implica "Há um gato".
- **Contradição (Contradiction).** `t` → ¬`h`. "O gato está no tapete" contradiz "Não há gato".
- **Neutro (Neutral).** Nenhuma inferência em qualquer direção. "O gato está no tapete" é neutro em relação a "O gato está com fome".

**Não é implicação lógica.** NLI é inferência em linguagem *natural* — o que um leitor humano típico inferiria, não lógica estrita. "John passeou com seu cachorro" implica "John tem um cachorro" em NLI, mas a lógica de primeira ordem estrita só admitiria isso se você axiomatizasse posse.

**Datasets.**

- **SNLI** (2015). 570k pares anotados por humanos, legendas de imagens como premissas. Domínio estreito.
- **MultiNLI** (2017). 433k pares em 10 gêneros. O corpus padrão de treinamento em 2026.
- **ANLI** (2019). NLI adversarial. Humanos escreveram exemplos projetados especificamente para quebrar modelos existentes. Mais difícil.
- **DocNLI, ConTRoL** (2020–21). Premissas com tamanho de documento. Testa inferência multi-hop e de longo alcance.

**A arquitetura.** Um encoder transformer (BERT, RoBERTa, DeBERTa) lê `[CLS] premissa [SEP] hipótese [SEP]`. A representação de `[CLS]` alimenta um softmax de 3 vias. Treine no MNLI, avalie em benchmarks de validação e obtenha 90%+ de acurácia em pares dentro da distribuição.

**Zero-shot via NLI.** Dado um documento e rótulos candidatos, transforme cada rótulo em uma hipótese ("Este texto é sobre esportes"). Calcule a probabilidade de implicação para cada um. Escolha o máximo. Esse é o mecanismo por trás do pipeline `zero-shot-classification` da Hugging Face.

```figure
nli-router
```

## Construa na prática

### Passo 1: rodar um modelo de NLI pré-treinado

```python
from transformers import pipeline

nli = pipeline("text-classification",
               model="facebook/bart-large-mnli",
               top_k=None)  # retorna todos os rótulos; substitui o obsoleto return_all_scores=True

premise = "The cat is sleeping on the couch."
hypothesis = "There is a cat in the room."

result = nli({"text": premise, "text_pair": hypothesis})[0]
print(result)
# [{'label': 'entailment', 'score': 0.97},
#  {'label': 'neutral', 'score': 0.02},
#  {'label': 'contradiction', 'score': 0.01}]
```

Para NLI em produção, `facebook/bart-large-mnli` e `MoritzLaurer/DeBERTa-v3-large-mnli-fever-anli-ling-wanli` são os padrões abertos. O DeBERTa-v3 lidera os rankings.

### Passo 2: classificação zero-shot

```python
zs = pipeline("zero-shot-classification", model="facebook/bart-large-mnli")

text = "The stock market rallied after the central bank cut interest rates."
labels = ["finance", "sports", "politics", "technology"]

result = zs(text, candidate_labels=labels)
print(result)
# {'labels': ['finance', 'politics', 'technology', 'sports'],
#  'scores': [0.92, 0.05, 0.02, 0.01]}
```

O template é "This example is about {label}." por padrão. Personalize com `hypothesis_template`. Nenhum dado de treinamento necessário. Sem fine-tuning. Funciona pronto para uso.

### Passo 3: verificação de fidelidade para RAG

```python
def is_faithful(answer, context, threshold=0.5):
    result = nli({"text": context, "text_pair": answer})[0]
    entail = next(s for s in result if s["label"] == "entailment")
    return entail["score"] > threshold
```

Este é o núcleo da fidelidade (faithfulness) do RAGAS. Divida a resposta gerada em afirmações atômicas. Verifique cada afirmação contra o contexto recuperado. Relate a fração que implica.

### Passo 4: classificador NLI artesanal (conceitual)

Veja `code/main.py` para um exemplo didático apenas com stdlib: premissa e hipótese são comparadas via sobreposição lexical + detecção de negação. Não compete com modelos transformer — mas mostra o formato da tarefa: dois textos na entrada, rótulo de 3 vias na saída, perda = entropia cruzada sobre `{entail, contradict, neutral}`.

## Armadilhas

- **Atalhos apenas pela hipótese.** Modelos conseguem prever o rótulo apenas pela hipótese em ~60% no SNLI porque "not", "nobody", "never" se correlacionam com contradição. Baseline forte para detectar vazamento de rótulo.
- **Heurística de sobreposição lexical.** A heurística de subsequência ("toda subsequência é implicada") passa no SNLI mas falha no HANS/ANLI. Use benchmarks adversariais.
- **Degradação pelo comprimento do documento.** Modelos NLI de frase única caem 20+ F1 em premissas do tamanho de documentos. Use modelos treinados no DocNLI para contexto longo.
- **Sensibilidade ao template zero-shot.** "This example is about {label}" vs "{label}" vs "The topic is {label}" pode variar a acurácia em 10+ pontos. Ajuste o template.
- **Descasamento de domínio.** O MNLI treina em inglês geral. Texto jurídico, médico e científico precisa de modelos NLI específicos do domínio (ex.: SciNLI, MedNLI).

## Use na prática

A stack de 2026:

| Caso de uso | Modelo |
|-------------|--------|
| NLI de uso geral | `MoritzLaurer/DeBERTa-v3-large-mnli-fever-anli-ling-wanli` |
| Rápido / borda | `cross-encoder/nli-deberta-v3-base` |
| Classificação zero-shot (leve) | `facebook/bart-large-mnli` |
| NLI em nível de documento | `MoritzLaurer/DeBERTa-v3-large-mnli-fever-anli-ling-wanli` |
| Multilíngue | `MoritzLaurer/multilingual-MiniLMv2-L6-mnli-xnli` |
| Detecção de alucinação em RAG | Camada NLI dentro do RAGAS / DeepEval |

O metapadrão de 2026: NLI é a fita adesiva da compreensão de texto. Sempre que precisar saber "A sustenta B?" ou "A contradiz B?" — recorra ao NLI antes de recorrer a outra chamada de LLM.

## Entregue

Salve como `outputs/skill-nli-picker.md`:

```markdown
---
name: nli-picker
description: Pick an NLI model, label template, and evaluation setup for a classification / faithfulness / zero-shot task.
version: 1.0.0
phase: 5
lesson: 21
tags: [nlp, nli, zero-shot]
---

Given a use case (faithfulness check, zero-shot classification, document-level inference), output:

1. Model. Named NLI checkpoint. Reason tied to domain, length, language.
2. Template (if zero-shot). Verbalization pattern. Example.
3. Threshold. Entailment cutoff for the decision rule. Reason based on calibration.
4. Evaluation. Accuracy on held-out labeled set, hypothesis-only baseline, adversarial subset.

Refuse to ship zero-shot classification without a 100-example labeled sanity check. Refuse to use a sentence-level NLI model on document-length premises. Flag any claim that NLI solves hallucination — it reduces it; it does not eliminate it.
```

## Exercícios

1. **Fácil.** Execute `facebook/bart-large-mnli` em 20 triplas (premissa, hipótese, rótulo) criadas à mão cobrindo todas as três classes. Meça a acurácia. Adicione armadilhas adversariais de "heurística de subsequência" ("I did not eat the cake" vs "I ate the cake") e veja se quebra.
2. **Médio.** Compare o template zero-shot `"This text is about {label}"` contra `"The topic is {label}"` e `"{label}"` em 100 manchetes do AG News. Relate a variação de acurácia.
3. **Difícil.** Construa um verificador de fidelidade para RAG: decomposição em afirmações atômicas + NLI por afirmação. Avalie em 50 respostas geradas por RAG com contexto padrão-ouro. Meça taxas de falso positivo e falso negativo contra rótulos manuais.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| NLI | Inferência em Linguagem Natural | Classificação em 3 vias da relação premissa-hipótese. |
| RTE | Reconhecimento de Implicação Textual | Nome mais antigo para NLI; mesma tarefa. |
| Implicação (Entailment) | "t implica h" | Um leitor típico concluiria que h é verdadeiro dado t. |
| Contradição | "t descarta h" | Um leitor típico concluiria que h é falso dado t. |
| Neutro | "indeciso" | Nenhuma inferência de t para h em qualquer direção. |
| Classificação zero-shot | NLI como classificador | Verbalizar rótulos como hipóteses e escolher a maior implicação. |
| Fidelidade (Faithfulness) | A resposta é sustentada? | NLI sobre (contexto recuperado, resposta gerada). |

## Leitura adicional

- [Bowman et al. (2015). A large annotated corpus for learning natural language inference](https://arxiv.org/abs/1508.05326) — SNLI.
- [Williams, Nangia, Bowman (2017). A Broad-Coverage Challenge Corpus for Sentence Understanding through Inference](https://arxiv.org/abs/1704.05426) — MultiNLI.
- [Nie et al. (2019). Adversarial NLI](https://arxiv.org/abs/1910.14599) — o benchmark ANLI.
- [Yin, Hay, Roth (2019). Benchmarking Zero-shot Text Classification](https://arxiv.org/abs/1909.00161) — NLI como classificador.
- [He et al. (2021). DeBERTa: Decoding-enhanced BERT with Disentangled Attention](https://arxiv.org/abs/2006.03654) — o cavalo de batalha da NLI em 2026.
