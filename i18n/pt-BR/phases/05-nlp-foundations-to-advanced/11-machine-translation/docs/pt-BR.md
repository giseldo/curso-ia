# Tradução Automática

> A tradução é a tarefa que pagou pela pesquisa em PLN por trinta anos e continua pagando agora.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 10 (Mecanismo de Atenção), Fase 5 · 04 (GloVe, FastText, Subpalavras)
**Tempo:** ~75 minutos

## O problema

Um modelo lê uma frase em um idioma e produz uma frase em outro. O comprimento varia. A ordem das palavras varia. Algumas palavras da origem mapeiam para várias palavras no destino e vice-versa. Expressões idiomáticas recusam mapeamento um-para-um. "I miss you" em francês é "tu me manques" — literalmente "você está faltando para mim". Nenhum alinhamento em nível de palavra sobrevive a isso.

A tradução automática é a tarefa que forçou o PLN a inventar encoder-decoders, atenção, transformers e, por fim, todo o paradigma de LLMs. Cada avanço chegou porque a qualidade da tradução era mensurável e a lacuna entre humano e máquina era teimosa.

Esta lição pula a aula de história e ensina o pipeline funcional de 2026: encoder-decoder multilíngue pré-treinado (NLLB-200 ou mBART), tokenização de subpalavras, beam search, avaliação com BLEU e chrF, e o punhado de modos de falha que ainda vão para produção sem serem detectados.

## O conceito

![Pipeline de tradução automática: tokenizar → codificar → decodificar com atenção → destokenizar](../assets/mt-pipeline.svg)

A tradução automática (MT) moderna é um transformer encoder-decoder treinado em texto paralelo. O encoder lê a origem na tokenização do seu idioma. O decoder gera o destino, uma subpalavra por vez, usando a saída do encoder via atenção cruzada (cross-attention, lição 10). A decodificação usa beam search para evitar a armadilha da decodificação gulosa. A saída é destokenizada, tem a capitalização restaurada e é pontuada contra uma referência.

Três escolhas operacionais determinam a qualidade da MT no mundo real.

- **Tokenizador.** SentencePiece BPE treinado em um corpus com idiomas misturados. O vocabulário compartilhado entre idiomas é o que habilita pares zero-shot no NLLB.
- **Tamanho do modelo.** NLLB-200 distilled 600M cabe em um laptop. NLLB-200 3.3B é o padrão de produção publicado. 54.5B é o teto de pesquisa.
- **Decodificação.** Largura de feixe (beam width) 4-5 para conteúdo geral. Penalidade de comprimento para evitar saídas curtas demais. Decodificação restrita quando você precisa de consistência terminológica.

```figure
seq2seq-alignment
```

## Construa na prática

### Passo 1: uma chamada de MT pré-treinada

```python
from transformers import AutoTokenizer, AutoModelForSeq2SeqLM

model_id = "facebook/nllb-200-distilled-600M"
tok = AutoTokenizer.from_pretrained(model_id, src_lang="eng_Latn")
model = AutoModelForSeq2SeqLM.from_pretrained(model_id)

src = "The cats are running."
inputs = tok(src, return_tensors="pt")

out = model.generate(
    **inputs,
    forced_bos_token_id=tok.convert_tokens_to_ids("fra_Latn"),
    num_beams=5,
    length_penalty=1.0,
    max_new_tokens=64,
)
print(tok.batch_decode(out, skip_special_tokens=True)[0])
```

```text
Les chats courent.
```

Três coisas importam aqui. `src_lang` diz ao tokenizador qual escrita e segmentação aplicar. `forced_bos_token_id` diz ao decoder qual idioma gerar. Ambos são truques específicos do NLLB; mBART e M2M-100 usam suas próprias convenções e não são intercambiáveis.

### Passo 2: BLEU e chrF

O BLEU mede a sobreposição de n-gramas entre a saída e a referência. Quatro tamanhos de n-gramas de referência (1-4), média geométrica das precisões, penalidade de brevidade para saídas curtas demais. A pontuação fica em [0, 100]. Amplamente usado. Frustrante de interpretar: 30 de BLEU é "utilizável"; 40 é "bom"; 50 é "excepcional"; diferenças abaixo de 1 BLEU são ruído.

O chrF mede o F-score em nível de caractere. Mais sensível a idiomas morfologicamente ricos, onde o BLEU subconta correspondências. Frequentemente relatado junto com o BLEU.

```python
import sacrebleu

hypotheses = ["Les chats courent."]
references = [["Les chats courent."]]

bleu = sacrebleu.corpus_bleu(hypotheses, references)
chrf = sacrebleu.corpus_chrf(hypotheses, references)
print(f"BLEU: {bleu.score:.1f}  chrF: {chrf.score:.1f}")
```

Sempre use `sacrebleu`. Ele normaliza a tokenização para que as pontuações sejam comparáveis entre artigos. Implementar seu próprio cálculo de BLEU é como benchmarks enganosos acontecem.

### A hierarquia de avaliação em três níveis (2026)

A avaliação moderna de MT usa três famílias complementares de métricas. Entregue com pelo menos duas.

- **Heurística** (BLEU, chrF). Rápida, baseada em referência, interpretável, insensível a paráfrases. Use para comparação legada e detecção de regressões.
- **Aprendida** (COMET, BLEURT, BERTScore). Modelos neurais treinados em julgamento humano; comparam a similaridade semântica da tradução com a origem e a referência. O COMET tem a maior associação com a pesquisa de MT desde 2023 e é o padrão de produção em 2026 onde a qualidade importa.
- **LLM-as-judge** (sem referência). Peça a um modelo grande que pontue traduções em fluência, adequação, tom e adequação cultural. GPT-4 como juiz iguala a concordância humana em ~80% das vezes quando a rubrica é bem projetada. Use para conteúdo aberto onde não existe referência.

Stack prática de 2026: `sacrebleu` para BLEU e chrF, `unbabel-comet` para COMET, e um LLM com prompt para o sinal final voltado ao humano. Calibre cada métrica contra 50-100 exemplos rotulados por humanos antes de confiar nela em dados de produção.

Métricas sem referência (COMET-QE, BLEURT-QE, LLM-as-judge) permitem avaliar traduções sem uma referência, o que importa para pares de idiomas de cauda longa onde não existem traduções de referência.

### Passo 3: o que quebra em produção

O pipeline funcional acima traduzirá com fluência 80% das vezes e falhará silenciosamente nos 20% restantes. Modos de falha nomeados:

- **Alucinação.** O modelo inventa conteúdo que não estava na origem. Comum em vocabulário de domínio desconhecido. Sintoma: a saída é fluente, mas afirma fatos que a origem não declarou. Mitigação: decodificação restrita em termos do domínio, revisão humana em conteúdo regulado, monitoramento de saídas muito mais longas que a entrada.
- **Geração fora do idioma alvo (off-target).** O modelo traduz para o idioma errado. O NLLB é surpreendentemente propenso a isso em pares de idiomas raros. Mitigação: verifique `forced_bos_token_id` e sempre decodifique com uma verificação de modelo de identificação de idioma na saída.
- **Desvio de terminologia.** "Sign up" vira "s'inscrire" no doc 1 e "créer un compte" no doc 2. Para texto de interface e strings voltadas ao usuário, consistência importa mais do que qualidade bruta. Mitigação: decodificação restrita por glossário ou dicionário de pós-edição.
- **Incompatibilidade de formalidade.** "tu" vs. "vous" em francês, níveis de polidez em japonês. O modelo escolhe a forma que era mais comum no treinamento. Para conteúdo voltado ao cliente, isso geralmente está errado. Mitigação: prefixo no prompt com um token de formalidade se o modelo suportar, ou fine-tuning de um modelo pequeno em corpora apenas formais.
- **Explosão de comprimento em entradas curtas.** Frases de entrada muito curtas frequentemente produzem traduções longas demais porque a penalidade de comprimento despenca abaixo de ~5 tokens de origem. Mitigação: limite rígido de comprimento máximo proporcional ao comprimento da origem.

### Passo 4: fine-tuning para um domínio

Modelos pré-treinados são generalistas. Tradução jurídica, médica ou de diálogos de jogos se beneficia mensuravelmente do fine-tuning em dados paralelos do domínio. A receita não é exótica:

```python
from transformers import Trainer, TrainingArguments
from datasets import Dataset

pairs = [
    {"src": "The defendant pleaded guilty.", "tgt": "L'accusé a plaidé coupable."},
]

ds = Dataset.from_list(pairs)


def preprocess(ex):
    return tok(
        ex["src"],
        text_target=ex["tgt"],
        truncation=True,
        max_length=128,
        padding="max_length",
    )


ds = ds.map(preprocess, remove_columns=["src", "tgt"])

args = TrainingArguments(output_dir="out", per_device_train_batch_size=4, num_train_epochs=3, learning_rate=3e-5)
Trainer(model=model, args=args, train_dataset=ds).train()
```

Alguns milhares de exemplos paralelos de alta qualidade superam algumas centenas de milhares de exemplos ruidosos coletados da web. A qualidade dos dados de treinamento é a maior alavanca isolada em produção.

## Use na prática

A stack de produção de 2026 para MT:

| Caso de uso | Ponto de partida recomendado |
|-------------|------------------------------|
| Qualquer-para-qualquer, 200 idiomas | `facebook/nllb-200-distilled-600M` (laptop) ou `nllb-200-3.3B` (produção) |
| Centrado no inglês, alta qualidade, 50 idiomas | `facebook/mbart-large-50-many-to-many-mmt` |
| Execuções curtas, inferência barata, Inglês-Francês/Alemão/Espanhol | Modelos Helsinki-NLP / Marian |
| Latência crítica no navegador | Marian quantizado em ONNX (~50 MB) |
| Qualidade máxima, disposto a pagar | GPT-4 / Claude / Gemini com prompts de tradução |

LLMs agora superam modelos especializados de MT em vários pares de idiomas em 2026, particularmente em conteúdo idiomático e contexto longo. O trade-off é o custo por token e a latência. Escolha um LLM quando o comprimento do contexto, a consistência estilística ou a adaptação ao domínio via prompting importarem mais do que a vazão (throughput).

## Entregue

Salve como `outputs/skill-mt-evaluator.md`:

```markdown
---
name: mt-evaluator
description: Evaluate a machine translation output for shipping.
version: 1.0.0
phase: 5
lesson: 11
tags: [nlp, translation, evaluation]
---

Given a source text and a candidate translation, output:

1. Automatic score estimate. BLEU and chrF ranges you would expect. State whether a reference is available.
2. Five-point human-verifiable check list: (a) content preservation (no hallucinations), (b) correct language, (c) register / formality match, (d) terminology consistency with glossary if provided, (e) no truncation or length explosion.
3. One domain-specific issue to probe. E.g., for legal: named entities and statute citations. For medical: drug names and dosages. For UI: placeholder variables `{name}`.
4. Confidence flag. "Ship" / "Ship with review" / "Do not ship". Tie to the severity of issues found in step 2.

Refuse to ship a translation without a language-ID check on output. Refuse to evaluate without a reference unless the user explicitly opts in to reference-free scoring (COMET-QE, BLEURT-QE). Flag any content over 1000 tokens as likely needing chunked translation.
```

## Exercícios

1. **Fácil.** Traduza um parágrafo de 5 frases em inglês para francês e de volta para inglês usando `nllb-200-distilled-600M`. Meça o quão próxima a ida e volta fica do original. Você deve ver preservação semântica com desvio na escolha de palavras.
2. **Médio.** Implemente uma verificação de identificação de idioma nas saídas de tradução usando `fasttext lid.176` ou `langdetect`. Integre à chamada de MT para que gerações fora do idioma alvo sejam capturadas antes de retornar.
3. **Difícil.** Faça fine-tuning de `nllb-200-distilled-600M` em um corpus de domínio de 5.000 pares à sua escolha. Meça o BLEU em um conjunto separado para teste antes e depois do fine-tuning. Relate quais tipos de frases melhoraram e quais regrediram.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| BLEU | Pontuação de tradução | Precisão de n-gramas com penalidade de brevidade. [0, 100]. |
| chrF | F-score de caracteres | F-score em nível de caractere. Mais sensível para idiomas morfologicamente ricos. |
| NMT | MT Neural | Transformer encoder-decoder treinado em texto paralelo. O padrão de 2017+. |
| NLLB | No Language Left Behind | Família de modelos de MT de 200 idiomas da Meta. |
| Decodificação restrita | Saída controlada | Força tokens ou n-gramas específicos a aparecerem / não aparecerem na saída. |
| Alucinação | Conteúdo inventado | Saída do modelo que não é suportada pela origem. |

## Leitura complementar

- [Costa-jussà et al. (2022). No Language Left Behind: Scaling Human-Centered Machine Translation](https://arxiv.org/abs/2207.04672) — o artigo do NLLB.
- [Post (2018). A Call for Clarity in Reporting BLEU Scores](https://aclanthology.org/W18-6319/) — por que `sacrebleu` é a única forma correta de relatar BLEU.
- [Popović (2015). chrF: character n-gram F-score for automatic MT evaluation](https://aclanthology.org/W15-3049/) — o artigo do chrF.
- [Hugging Face MT guide](https://huggingface.co/docs/transformers/tasks/translation) — guia prático de fine-tuning.
