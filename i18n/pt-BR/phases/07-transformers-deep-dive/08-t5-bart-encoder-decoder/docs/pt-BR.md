# T5, BART — Modelos Encoder-Decoder

> Encoders entendem. Decoders geram. Junte os dois novamente e você obtém um modelo construído para tarefas de entrada → saída: traduzir, resumir, reescrever, transcrever.

**Tipo:** Aprender
**Linguagens:** Python, Rust
**Pré-requisitos:** Fase 7 · 05 (Transformer Completo), Fase 7 · 06 (BERT), Fase 7 · 07 (GPT)
**Tempo:** ~45 minutos

## O problema

O GPT decoder-only e o BERT encoder-only reduzem a arquitetura de 2017 para objetivos diferentes. Mas muitas tarefas são naturalmente entrada-saída:

- Tradução: Inglês → Francês.
- Sumarização: artigo de 5.000 tokens → resumo de 200 tokens.
- Reconhecimento de fala: tokens de áudio → tokens de texto.
- Extração estruturada: prosa → JSON.

Para essas tarefas, encoder-decoder faz o encaixe mais limpo. O encoder produz uma representação densa da origem. O decoder gera a saída, fazendo atenção cruzada com essa representação a cada passo. O treinamento é deslocado por um no lado da saída. Mesma perda do GPT, apenas condicionada na saída do encoder.

Dois artigos definiram o manual moderno:

1. **T5** (Raffel et al. 2019). "Text-to-Text Transfer Transformer." Toda tarefa de NLP reformulada como texto-entrada, texto-saída. Arquitetura única, vocabulário único, perda única. Pré-treinado em predição de trechos mascarados (corromper trechos na entrada, decodificá-los na saída).
2. **BART** (Lewis et al. 2019). "Bidirectional and Auto-Regressive Transformer." Autoencoder de remoção de ruído: corromper a entrada de várias maneiras (embaralhar, mascarar, deletar, rotacionar), pedir ao decoder para reconstruir o original.

Em 2026, o formato encoder-decoder sobrevive onde a estrutura da entrada importa:

- Whisper (fala → texto).
- O stack de tradução do Google.
- Alguns modelos de completamento / reparo de código que têm estruturas distintas de contexto e edição.
- Flan-T5 e variantes para tarefas de raciocínio estruturado.

Decoder-only ganhou os holofotes, mas encoder-decoder nunca foi embora.

## O conceito

![Encoder-decoder com atenção cruzada](../assets/encoder-decoder.svg)

### O laço forward

```
source tokens ─▶ encoder ─▶ (N_src, d_model)  ──┐
                                                 │
target tokens ─▶ decoder block                   │
                 ├─▶ masked self-attention       │
                 ├─▶ cross-attention ◀───────────┘
                 └─▶ FFN
                ↓
              next-token logits
```

Crucialmente, o encoder roda uma vez por entrada. O decoder roda de forma autorregressiva, mas faz atenção cruzada com a *mesma* saída do encoder a cada passo. Armazenar em cache a saída do encoder é um ganho de velocidade gratuito para entradas longas.

### Pré-treinamento do T5 — corrupção de trechos

Escolha trechos aleatórios da entrada (comprimento médio de 3 tokens, 15% do total). Substitua cada trecho por um sentinela único: `<extra_id_0>`, `<extra_id_1>`, etc. O decoder gera apenas os trechos corrompidos com seu prefixo sentinela:

```
source: The quick <extra_id_0> fox jumps <extra_id_1> dog
target: <extra_id_0> brown <extra_id_1> over the lazy
```

Sinal mais barato do que prever a sequência inteira. Competitivo com MLM (BERT) e prefix-LM (UniLM) na ablação do artigo do T5.

### Pré-treinamento do BART — remoção de múltiplos ruídos

O BART testa cinco funções de ruído:

1. Mascaramento de tokens (token masking).
2. Deleção de tokens (token deletion).
3. Preenchimento de texto (text infilling — mascarar um trecho, o decoder insere o comprimento certo).
4. Permutação de frases (sentence permutation).
5. Rotação de documento (document rotation).

Combinar text infilling + sentence permutation produziu os melhores números finais. O decoder sempre reconstrói o original. A saída do BART é a sequência completa, não apenas os trechos corrompidos — portanto a computação de pré-treinamento é maior que a do T5.

### Inferência

Mesma geração autorregressiva do GPT. Amostragem greedy / beam / top-p se aplicam. Beam search (largura 4–5) é padrão para tradução e sumarização porque a distribuição de saída é mais estreita do que em chat.

### Quando escolher cada variante em 2026

| Tarefa | Encoder-decoder? | Por quê |
|--------|------------------|---------|
| Tradução | Sim, geralmente | Sequência de origem clara; distribuição de saída fixa; beam search funciona |
| Fala para texto | Sim (Whisper) | Modalidade de entrada difere da saída; encoder molda features de áudio |
| Chat / raciocínio | Não, decoder-only | Nenhuma "entrada" persistente — a conversa é a sequência |
| Completamento de código | Geralmente não | Decoder-only com contexto longo vence; modelos de código como Qwen 2.5 Coder são decoder-only |
| Sumarização | Qualquer um funciona | BART, PEGASUS venciam baselines decoder-only antigos; LLMs decoder-only modernos os igualam |
| Extração estruturada | Qualquer um | T5 é limpo porque "texto → texto" absorve qualquer formato de saída |

A tendência desde ~2022: decoder-only assume tarefas que encoder-decoder costumava dominar porque (a) LLMs decoder-only ajustados para instruções generalizam para qualquer coisa via prompting, (b) uma arquitetura escala mais fácil que duas, (c) RLHF assume um decoder. Encoder-decoder resiste onde a modalidade de entrada difere (fala, imagens) ou onde a qualidade do beam search importa.

```figure
encoder-decoder
```

## Construa na prática

Veja `code/main.py`. Implementamos corrupção de trechos no estilo T5 para um corpus simples — a peça isolada mais útil desta lição porque aparece em toda receita de pré-treinamento encoder-decoder desde então.

### Passo 1: corrupção de trechos

```python
def corrupt_spans(tokens, mask_rate=0.15, mean_span=3.0, rng=None):
    """Escolhe trechos somando ~mask_rate dos tokens. Retorna (corrupted_input, target)."""
    n = len(tokens)
    n_mask = max(1, int(n * mask_rate))
    n_spans = max(1, int(round(n_mask / mean_span)))
    ...
```

O formato alvo é a convenção do T5: `<sent0> span0 <sent1> span1 ...`. A entrada corrompida intercala tokens inalterados com os tokens sentinela nos locais dos trechos.

### Passo 2: verificar ida e volta (round-trip)

Dadas a entrada corrompida e o alvo, reconstrua a frase original. Se a sua corrupção é reversível, o forward pass está bem definido. Esta é uma verificação de sanidade — o treinamento real nunca faz isso, mas o teste é barato e pega erros de off-by-one na contabilidade dos trechos.

### Passo 3: ruído do BART

Cinco funções: `token_mask`, `token_delete`, `text_infill`, `sentence_permute`, `document_rotate`. Componha duas delas e mostre o resultado.

## Use na prática

Referência HuggingFace:

```python
from transformers import T5ForConditionalGeneration, T5Tokenizer
tok = T5Tokenizer.from_pretrained("google/flan-t5-base")
model = T5ForConditionalGeneration.from_pretrained("google/flan-t5-base")

inputs = tok("translate English to French: Attention is all you need.", return_tensors="pt")
out = model.generate(**inputs, max_new_tokens=32)
print(tok.decode(out[0], skip_special_tokens=True))
```

O truque do T5: o nome da tarefa vai no texto de entrada. O mesmo modelo lida com dezenas de tarefas porque cada tarefa é texto-entrada, texto-saída. Em 2026 esse padrão foi generalizado por modelos decoder-only ajustados para instruções, mas o T5 o codificou primeiro.

## Entregue

Veja `outputs/skill-seq2seq-picker.md`. A skill escolhe entre encoder-decoder e decoder-only para uma nova tarefa dada a estrutura de entrada-saída, latência e metas de qualidade.

## Exercícios

1. **Fácil.** Execute `code/main.py`, aplique corrupção de trechos a uma frase de 30 tokens e verifique que concatenar os tokens não-sentinela da origem com os trechos decodificados do alvo reproduz o original.
2. **Médio.** Implemente o ruído `text_infill` do BART: substitua trechos aleatórios por um único token `<mask>`, e o decoder deve inferir o comprimento correto do trecho mais o conteúdo. Mostre um exemplo.
3. **Difícil.** Faça fine-tuning de `flan-t5-small` em um pequeno corpus Inglês → pig-Latin (200 pares). Meça o BLEU em um conjunto separado de 50 pares. Compare contra o fine-tuning de `Llama-3.2-1B` nos mesmos dados com a mesma computação.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Encoder-decoder | "Transformer seq2seq" | Duas pilhas: encoder bidirecional para entrada, decoder causal com atenção cruzada para saída. |
| Atenção cruzada (Cross-attention) | "Onde a origem fala com o alvo" | Q do decoder × K/V do encoder. O único lugar onde informação do encoder entra no decoder. |
| Corrupção de trechos | "O truque de pré-treinamento do T5" | Substitui trechos aleatórios por tokens sentinela; o decoder gera os trechos. |
| Objetivo de remoção de ruído | "O jogo do BART" | Aplica uma função de ruído à entrada, treina o decoder para reconstruir a sequência limpa. |
| Token sentinela | "O marcador `<extra_id_N>`" | Tokens especiais que marcam trechos corrompidos na origem e os remarcam no alvo. |
| Flan | "T5 ajustado para instruções" | T5 com fine-tuning em >1.800 tarefas; tornou encoder-decoder competitivo em seguir instruções. |
| Beam search | "Estratégia de decodificação" | Mantém as top-k sequências parciais a cada passo; padrão para tradução/sumarização. |
| Teacher forcing | "Entrada em tempo de treinamento" | Durante o treinamento, alimenta o token de saída anterior verdadeiro ao decoder, não o amostrado. |

## Leitura complementar

- [Raffel et al. (2019). Exploring the Limits of Transfer Learning with a Unified Text-to-Text Transformer](https://arxiv.org/abs/1910.10683) — T5.
- [Lewis et al. (2019). BART: Denoising Sequence-to-Sequence Pre-training for Natural Language Generation, Translation, and Comprehension](https://arxiv.org/abs/1910.13461) — BART.
- [Chung et al. (2022). Scaling Instruction-Finetuned Language Models](https://arxiv.org/abs/2210.11416) — Flan-T5.
- [Radford et al. (2022). Robust Speech Recognition via Large-Scale Weak Supervision](https://arxiv.org/abs/2212.04356) — Whisper, o encoder-decoder canônico de 2026.
- [HuggingFace `modeling_t5.py`](https://github.com/huggingface/transformers/blob/main/src/transformers/models/t5/modeling_t5.py) — implementação de referência.
