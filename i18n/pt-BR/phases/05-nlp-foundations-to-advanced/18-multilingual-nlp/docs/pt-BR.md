# NLP Multilíngue

> Um modelo, mais de 100 idiomas, zero dados de treinamento para a maioria deles. A transferência cross-lingual é o milagre prático da década de 2020.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 04 (GloVe, FastText, Subword), Fase 5 · 11 (Tradução Automática)
**Tempo:** ~45 minutos

## O problema

O inglês tem bilhões de exemplos rotulados. O urdu tem milhares. O maithili quase não tem nenhum. Qualquer sistema prático de NLP que atenda a um público global precisa funcionar na cauda longa de idiomas onde dados de treinamento específicos da tarefa não existem.

Modelos multilíngues resolvem isso treinando um único modelo em muitos idiomas simultaneamente. A representação compartilhada permite que o modelo transfira habilidades aprendidas em idiomas com muitos recursos para idiomas com poucos recursos. Faça fine-tuning do modelo em análise de sentimento em inglês, e ele produz previsões de sentimento surpreendentemente boas em urdu logo de saída. Isso é transferência cross-lingual zero-shot, e ela remodelou a forma como o NLP chega ao mundo.

Esta lição nomeia os tradeoffs, os modelos canônicos e a decisão que derruba equipes novas em trabalho multilíngue: escolher um idioma de origem para a transferência.

## O conceito

![Transferência cross-lingual via espaço de embedding multilíngue compartilhado](../assets/multilingual.svg)

**Vocabulário compartilhado.** Modelos multilíngues usam um tokenizer SentencePiece ou WordPiece treinado em textos de todos os idiomas-alvo. O vocabulário é compartilhado: a mesma unidade de subpalavra representa o mesmo morfema entre idiomas relacionados. `anti-` em inglês e italiano recebe o mesmo token.

**Representação compartilhada.** Um transformer pré-treinado em modelagem de linguagem mascarada em muitos idiomas aprende que frases semanticamente semelhantes em idiomas diferentes produzem estados ocultos semelhantes. mBERT, XLM-R e NLLB exibem isso. Embeddings para "cat" em inglês se agrupam perto de "chat" em francês e "gato" em espanhol, assim como embeddings de frases inteiras.

**Transferência zero-shot.** Faça fine-tuning do modelo em dados rotulados em um idioma (geralmente inglês). Na inferência, execute-o em qualquer outro idioma que o modelo suporte. Nenhum rótulo no idioma-alvo é necessário. Os resultados são fortes para idiomas tipologicamente relacionados e mais fracos para idiomas distantes.

**Fine-tuning few-shot.** Adicione 100-500 exemplos rotulados no idioma-alvo. A acurácia salta para 95-98% da baseline em inglês em tarefas de classificação. Esta é a alavanca de melhor custo-benefício em NLP multilíngue.

## Os modelos

| Modelo | Ano | Cobertura | Notas |
|--------|-----|-----------|-------|
| mBERT | 2018 | 104 idiomas | Treinado na Wikipedia. Primeiro LM multilíngue prático. Fraco em poucos recursos. |
| XLM-R | 2019 | 100 idiomas | Treinado no CommonCrawl (muito maior que a Wikipedia). Define a baseline cross-lingual. Base 270M, Large 550M. |
| XLM-V | 2023 | 100 idiomas | XLM-R com vocabulário de 1M de tokens (vs 250k). Melhor em poucos recursos. |
| mT5 | 2020 | 101 idiomas | Arquitetura T5 para geração multilíngue. |
| NLLB-200 | 2022 | 200 idiomas | Modelo de tradução da Meta; inclui 55 idiomas com poucos recursos. |
| BLOOM | 2022 | 46 idiomas + 13 de programação | LLM aberto de 176B treinado multilinguisticamente. |
| Aya-23 | 2024 | 23 idiomas | LLM multilíngue da Cohere. Forte em árabe, hindi, suaíli. |

Escolha pelo caso de uso. Classificação funciona bem com XLM-R-base como padrão sensato. Tarefas de geração pedem mT5 ou NLLB dependendo de tradução vs geração aberta. Trabalhos estilo LLM combinam com Aya-23 ou Claude usando prompting multilíngue explícito.

## A decisão do idioma de origem (pesquisa de 2026)

A maioria das equipes adota o inglês por padrão como origem de fine-tuning. Pesquisas recentes (2026) mostram que isso frequentemente está errado.

A similaridade linguística prevê a qualidade da transferência melhor do que o tamanho bruto do corpus. Para alvos eslavos, alemão ou russo frequentemente superam o inglês. Para alvos índicos, hindi frequentemente supera o inglês. A métrica de similaridade **qWALS** (2026, baseada em características do World Atlas of Language Structures) quantifica isso. O **LANGRANK** (Lin et al., ACL 2019) é um método separado e anterior que ranqueia idiomas de origem candidatos a partir de uma combinação de similaridade linguística, tamanho do corpus e parentesco genético.

Regra prática: se seu idioma-alvo tiver um parente tipologicamente próximo com muitos recursos, tente fazer fine-tuning nele primeiro e depois compare com o fine-tuning em inglês.

```figure
n5-crosslingual-bridge
```

## Construa na prática

### Passo 1: classificação cross-lingual zero-shot

```python
from transformers import AutoTokenizer, AutoModelForSequenceClassification
import torch

tok = AutoTokenizer.from_pretrained("joeddav/xlm-roberta-large-xnli")
model = AutoModelForSequenceClassification.from_pretrained("joeddav/xlm-roberta-large-xnli")


def classify(text, candidate_labels, hypothesis_template="This text is about {}."):
    scores = {}
    for label in candidate_labels:
        hypothesis = hypothesis_template.format(label)
        inputs = tok(text, hypothesis, return_tensors="pt", truncation=True)
        with torch.no_grad():
            logits = model(**inputs).logits[0]
        entail_score = torch.softmax(logits, dim=-1)[2].item()
        scores[label] = entail_score
    return dict(sorted(scores.items(), key=lambda x: -x[1]))


print(classify("I love this product!", ["positive", "negative", "neutral"]))
print(classify("मुझे यह उत्पाद पसंद है!", ["positive", "negative", "neutral"]))
print(classify("J'adore ce produit !", ["positive", "negative", "neutral"]))
```

Um modelo, três idiomas, mesma API. O XLM-R treinado em dados de NLI transfere bem para classificação por meio do truque de implicação (entailment).

### Passo 2: espaço de embedding multilíngue

```python
from sentence_transformers import SentenceTransformer
import numpy as np

model = SentenceTransformer("sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2")

pairs = [
    ("The cat is sleeping.", "Le chat dort."),
    ("The cat is sleeping.", "El gato está durmiendo."),
    ("The cat is sleeping.", "Die Katze schläft."),
    ("The cat is sleeping.", "The dog is barking."),
]

for eng, other in pairs:
    emb_eng = model.encode([eng], normalize_embeddings=True)[0]
    emb_other = model.encode([other], normalize_embeddings=True)[0]
    sim = float(np.dot(emb_eng, emb_other))
    print(f"  {eng!r} <-> {other!r}: cos={sim:.3f}")
```

Traduções caem próximas no espaço de embedding. Uma frase em inglês diferente cai mais longe. É isso que faz a recuperação, o agrupamento e a similaridade cross-lingual funcionarem.

### Passo 3: estratégia de fine-tuning few-shot

```python
from transformers import TrainingArguments, Trainer
from datasets import Dataset


def few_shot_finetune(base_model, base_tokenizer, examples):
    ds = Dataset.from_list(examples)

    def tokenize_fn(ex):
        out = base_tokenizer(ex["text"], truncation=True, max_length=128)
        out["labels"] = ex["label"]
        return out

    ds = ds.map(tokenize_fn)
    args = TrainingArguments(
        output_dir="out",
        per_device_train_batch_size=8,
        num_train_epochs=5,
        learning_rate=2e-5,
        save_strategy="no",
    )
    trainer = Trainer(model=base_model, args=args, train_dataset=ds)
    trainer.train()
    return base_model
```

Para 100-500 exemplos no idioma-alvo, `num_train_epochs=5` e `learning_rate=2e-5` são os padrões seguros. Taxas de aprendizado mais altas fazem o alinhamento multilíngue colapsar e você obtém um modelo apenas em inglês.

## Avaliação que realmente funciona

- **Acurácia por idioma em conjuntos de validação (held-out).** Não agregada. O agregado esconde a cauda longa.
- **Benchmark contra baseline monolíngue.** Para idiomas com dados suficientes, um modelo monolíngue treinado do zero às vezes supera o multilíngue. Teste.
- **Testes em nível de entidade.** Entidades nomeadas no idioma-alvo. Modelos multilíngues frequentemente têm tokenização fraca para sistemas de escrita distantes do latino.
- **Consistência cross-lingual.** O mesmo significado em dois idiomas deve produzir a mesma previsão. Meça a diferença.

## Use na prática

A stack de 2026:

| Tarefa | Recomendado |
|--------|-------------|
| Classificação, 100 idiomas | XLM-R-base (~270M) com fine-tuning |
| Classificação de texto zero-shot | `joeddav/xlm-roberta-large-xnli` |
| Embeddings multilíngues de frases | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` |
| Tradução, 200 idiomas | `facebook/nllb-200-distilled-600M` (veja lição 11) |
| Multilíngue generativo | Claude, GPT-4, Aya-23, mT5-XXL |
| NLP para idioma com poucos recursos | XLM-V ou fine-tune específico de domínio em idioma relacionado com muitos recursos |

Sempre reserve orçamento para fine-tuning no idioma-alvo se o desempenho importar. Zero-shot é um ponto de partida, não uma resposta final.

### O imposto da tokenização (o que dá errado em idiomas com poucos recursos)

Modelos multilíngues compartilham um tokenizer entre todos os seus idiomas. Esse vocabulário é treinado em um corpus dominado por inglês, francês, espanhol, chinês e alemão. Para qualquer idioma fora do conjunto dominante, três impostos se acumulam silenciosamente:

- **Imposto de fertilidade.** Texto em idioma com poucos recursos é tokenizado em muito mais tokens por palavra do que o inglês. Uma frase em hindi pode precisar de 3-5x os tokens de uma frase equivalente em inglês. Esse fator de 3-5x consome sua janela de contexto, eficiência de treinamento e latência.
- **Imposto de recuperação de variantes.** Cada erro de digitação, variante diacrítica, incompatibilidade de normalização Unicode ou variação de maiúsculas/minúsculas torna-se uma sequência não relacionada e fria no espaço de embedding. O modelo não consegue aprender correspondências ortográficas que um falante nativo considera óbvias.
- **Imposto de transbordamento de capacidade.** Os impostos 1 e 2 consomem posições de contexto, profundidade de camadas e dimensões de embedding. O que resta para o raciocínio real é sistematicamente menor do que o que um idioma com muitos recursos obtém do mesmo modelo.

O sintoma prático: seu modelo treina normalmente em hindi, a curva de perda parece certa, a perplexidade de avaliação parece razoável e as saídas em produção estão sutilmente erradas. A morfologia colapsa no meio da frase. Flexões raras permanecem irrecuperáveis. **Você não consegue resolver um tokenizer quebrado apenas escalando dados.**

Mitigações: escolha um tokenizer com boa cobertura para seu idioma-alvo (o vocabulário de 1M de tokens do XLM-V é uma correção direta); verifique a fertilidade de tokenização em texto de validação do idioma-alvo antes do treinamento; use fallback em nível de byte (SentencePiece `byte_fallback=True`, BPE em nível de byte estilo GPT-2) para sistemas de escrita realmente de cauda longa para que nada seja OOV.

## Entregue

Salve como `outputs/skill-multilingual-picker.md`:

```markdown
---
name: multilingual-picker
description: Pick source language, target model, and evaluation plan for a multilingual NLP task.
version: 1.0.0
phase: 5
lesson: 18
tags: [nlp, multilingual, cross-lingual]
---

Given requirements (target languages, task type, available labeled data per language), output:

1. Source language for fine-tuning. Default English; check LANGRANK or qWALS if target language has a typologically close high-resource language.
2. Base model. XLM-R (classification), mT5 (generation), NLLB (translation), Aya-23 (generative LLM).
3. Few-shot budget. Start with 100-500 target-language examples if available. Zero-shot only if labeling is infeasible.
4. Evaluation plan. Per-language accuracy (not aggregate), cross-lingual consistency, entity-level F1 on non-Latin scripts.

Refuse to ship a multilingual model without per-language evaluation — aggregate metrics hide long-tail failures. Flag scripts with low tokenization coverage (Amharic, Tigrinya, many African languages) as needing a model with byte-fallback (SentencePiece with byte_fallback=True, or byte-level tokenizer like GPT-2).
```

## Exercícios

1. **Fácil.** Execute o pipeline de classificação zero-shot em 10 frases por idioma entre inglês, francês, hindi e árabe. Relate a acurácia em cada um. Você deve ver francês forte, hindi decente e árabe variável.
2. **Médio.** Use `paraphrase-multilingual-MiniLM-L12-v2` para construir um recuperador cross-lingual sobre um pequeno corpus multilíngue misto. Consulte em inglês e recupere documentos em qualquer idioma. Meça o recall@5.
3. **Difícil.** Compare fine-tuning com origem em inglês e origem em hindi para uma tarefa de classificação em hindi. Use 500 exemplos no idioma-alvo para fine-tuning few-shot em ambos os regimes. Relate qual origem produz melhor acurácia em hindi e por quanto. Esta é a tese do LANGRANK em miniatura.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Modelo multilíngue | Um modelo, muitos idiomas | Vocabulário e parâmetros compartilhados entre idiomas. |
| Transferência cross-lingual | Treinar em um idioma, rodar em outro | Fazer fine-tuning na origem e avaliar no alvo sem rótulos no idioma-alvo. |
| Zero-shot | Sem rótulos no idioma-alvo | Transferência sem fine-tuning no idioma-alvo. |
| Few-shot | Poucos rótulos no alvo | 100-500 exemplos no idioma-alvo usados para fine-tuning. |
| mBERT | Primeiro LM multilíngue | BERT de 104 idiomas pré-treinado na Wikipedia. |
| XLM-R | Baseline cross-lingual padrão | RoBERTa de 100 idiomas pré-treinado no CommonCrawl. |
| NLLB | MT de 200 idiomas da Meta | No Language Left Behind. Inclui 55 idiomas com poucos recursos. |

## Leitura adicional

- [Conneau et al. (2019). Unsupervised Cross-lingual Representation Learning at Scale](https://arxiv.org/abs/1911.02116) — o artigo do XLM-R.
- [Pires, Schlinger, Garrette (2019). How Multilingual is Multilingual BERT?](https://arxiv.org/abs/1906.01502) — o artigo de análise que iniciou a linha de pesquisa de transferência cross-lingual.
- [Costa-jussà et al. (2022). No Language Left Behind](https://arxiv.org/abs/2207.04672) — artigo do NLLB-200.
- [Üstün et al. (2024). Aya Model: An Instruction Finetuned Open-Access Multilingual Language Model](https://arxiv.org/abs/2402.07827) — Aya, o LLM multilíngue da Cohere.
- [Language Similarity Predicts Cross-Lingual Transfer Learning Performance (2026)](https://www.mdpi.com/2504-4990/8/3/65) — o artigo sobre qWALS / LANGRANK para escolha de idioma de origem.
