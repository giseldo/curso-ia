# Modelos Sequence-to-Sequence

> Duas RNNs fingindo ser um tradutor. O gargalo que elas encontram é o motivo pelo qual a atenção existe.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 5 · 08 (CNNs + RNNs para Texto), Fase 3 · 11 (Introdução ao PyTorch)
**Tempo:** ~75 minutos

## O problema

A classificação mapeia uma sequência de comprimento variável para um único rótulo. A tradução mapeia uma sequência de comprimento variável para outra sequência de comprimento variável. A entrada e a saída vivem em vocabulários diferentes, possivelmente idiomas diferentes, sem garantia de paridade de comprimento.

A arquitetura seq2seq (Sutskever, Vinyals, Le, 2014) resolveu isso com uma receita deliberadamente simples. Duas RNNs. Uma lê a frase de origem e produz um vetor de contexto de tamanho fixo. A outra lê esse vetor e gera a frase de destino token por token. O mesmo código que você escreveu na lição 08, colado de forma diferente.

Vale a pena estudar isso por dois motivos. Primeiro, o gargalo do vetor de contexto é a falha pedagogicamente mais útil em PLN. Ela motiva tudo aquilo em que a atenção e os transformers são bons. Segundo, a receita de treinamento (teacher forcing, scheduled sampling, beam search na inferência) ainda se aplica a todo sistema de geração moderno, incluindo LLMs.

## O conceito

**Encoder.** Uma RNN que lê a frase de origem. Seu estado oculto final é o **vetor de contexto** — um resumo de tamanho fixo de toda a entrada. Supostamente sem perder nada da origem.

**Decoder.** Outra RNN inicializada a partir do vetor de contexto. A cada passo, ela recebe o token gerado anteriormente como entrada e produz uma distribuição sobre o vocabulário de destino. Faça amostragem ou argmax para escolher o próximo token. Alimente-o de volta na entrada. Repita até que um token `<EOS>` seja produzido ou o comprimento máximo seja atingido.

**Treinamento:** Perda de entropia cruzada em cada passo do decoder, somada ao longo da sequência. Backpropagation through time padrão através de ambas as redes.

**Teacher forcing.** Durante o treinamento, a entrada do decoder no passo `t` é o token *verdadeiro* (ground-truth) na posição `t-1`, não a previsão anterior do próprio decoder. Isso estabiliza o treinamento; sem isso, erros iniciais se propagam em cascata e o modelo nunca aprende. Na inferência, você precisa usar as próprias previsões do modelo, então há sempre uma lacuna de distribuição entre treino e inferência. Essa lacuna é chamada de **viés de exposição (exposure bias)**.

**O gargalo.** Tudo o que o encoder aprendeu sobre a origem precisa ser espremido naquele único vetor de contexto. Frases longas perdem detalhes. Palavras raras ficam borradas. Reordenações (chat noir vs. black cat) precisam ser memorizadas, não computadas.

A atenção (lição 10) corrige isso permitindo que o decoder olhe para *todos* os estados ocultos do encoder, não apenas o último. Essa é toda a proposta.

```figure
lstm-gates
```

## Construa na prática

### Passo 1: um encoder

```python
import torch
import torch.nn as nn


class Encoder(nn.Module):
    def __init__(self, src_vocab_size, embed_dim, hidden_dim):
        super().__init__()
        self.embed = nn.Embedding(src_vocab_size, embed_dim, padding_idx=0)
        self.gru = nn.GRU(embed_dim, hidden_dim, batch_first=True)

    def forward(self, src):
        e = self.embed(src)
        outputs, hidden = self.gru(e)
        return outputs, hidden
```

`outputs` tem formato `[batch, seq_len, hidden_dim]` — um estado oculto por posição de entrada. `hidden` tem formato `[1, batch, hidden_dim]` — o passo final. A Lição 08 disse "faça pooling sobre `outputs` para classificação". Aqui mantemos o último estado oculto como o vetor de contexto e ignoramos as saídas por passo.

### Passo 2: um decoder

```python
class Decoder(nn.Module):
    def __init__(self, tgt_vocab_size, embed_dim, hidden_dim):
        super().__init__()
        self.embed = nn.Embedding(tgt_vocab_size, embed_dim, padding_idx=0)
        self.gru = nn.GRU(embed_dim, hidden_dim, batch_first=True)
        self.fc = nn.Linear(hidden_dim, tgt_vocab_size)

    def forward(self, token, hidden):
        e = self.embed(token)
        out, hidden = self.gru(e, hidden)
        logits = self.fc(out)
        return logits, hidden
```

O decoder é chamado um passo por vez. Entrada: um batch de tokens únicos e o estado oculto atual. Saída: logits do vocabulário para o próximo token e o estado oculto atualizado.

### Passo 3: loop de treinamento com teacher forcing

```python
def train_batch(encoder, decoder, src, tgt, bos_id, optimizer, teacher_forcing_ratio=0.9):
    optimizer.zero_grad()
    _, hidden = encoder(src)
    batch_size, tgt_len = tgt.shape
    input_token = torch.full((batch_size, 1), bos_id, dtype=torch.long)
    loss = 0.0
    loss_fn = nn.CrossEntropyLoss(ignore_index=0)

    for t in range(tgt_len):
        logits, hidden = decoder(input_token, hidden)
        step_loss = loss_fn(logits.squeeze(1), tgt[:, t])
        loss += step_loss
        use_teacher = torch.rand(1).item() < teacher_forcing_ratio
        if use_teacher:
            input_token = tgt[:, t].unsqueeze(1)
        else:
            input_token = logits.argmax(dim=-1)

    loss.backward()
    optimizer.step()
    return loss.item() / tgt_len
```

Dois parâmetros que vale a pena nomear. `ignore_index=0` pula a perda em tokens de padding. `teacher_forcing_ratio` é a probabilidade de usar o token verdadeiro vs. a previsão do modelo em cada passo. Comece em 1.0 (teacher forcing total) e reduza gradualmente até ~0.5 ao longo do treinamento para fechar a lacuna do viés de exposição.

### Passo 4: loop de inferência (guloso)

```python
@torch.no_grad()
def greedy_decode(encoder, decoder, src, bos_id, eos_id, max_len=50):
    _, hidden = encoder(src)
    batch_size = src.shape[0]
    input_token = torch.full((batch_size, 1), bos_id, dtype=torch.long)
    output_ids = []
    for _ in range(max_len):
        logits, hidden = decoder(input_token, hidden)
        next_token = logits.argmax(dim=-1)
        output_ids.append(next_token)
        input_token = next_token
        if (next_token == eos_id).all():
            break
    return torch.cat(output_ids, dim=1)
```

A decodificação gulosa (greedy) escolhe o token de maior probabilidade em cada passo. Ela pode se perder: uma vez que você se compromete com um token, não pode desdizê-lo. A **busca em feixe (beam search)** mantém as `k` melhores sequências parciais vivas e escolhe a sequência completa de maior pontuação no final. Largura de feixe (beam width) de 3-5 é o padrão.

### Passo 5: o gargalo, demonstrado

Treine o modelo em uma tarefa simples de cópia: origem `[a, b, c, d, e]`, destino `[a, b, c, d, e]`. Aumente o comprimento da sequência. Observe a acurácia.

```
seq_len=5   copy accuracy: 98%
seq_len=10  copy accuracy: 91%
seq_len=20  copy accuracy: 62%
seq_len=40  copy accuracy: 23%
```

Um único estado oculto de GRU não consegue memorizar sem perdas uma entrada de 40 tokens. A informação está lá em cada passo do encoder, mas o decoder só vê o último estado. A atenção corrige isso diretamente.

## Use na prática

O PyTorch tem `nn.Transformer` e templates de seq2seq baseados em `nn.LSTM`. A biblioteca `transformers` do Hugging Face traz modelos encoder-decoder completos (BART, T5, mBART, NLLB) treinados em bilhões de tokens.

```python
from transformers import AutoTokenizer, AutoModelForSeq2SeqLM

tok = AutoTokenizer.from_pretrained("facebook/bart-base")
model = AutoModelForSeq2SeqLM.from_pretrained("facebook/bart-base")

src = tok("Translate this to French: Hello, how are you?", return_tensors="pt")
out = model.generate(**src, max_new_tokens=50, num_beams=4)
print(tok.decode(out[0], skip_special_tokens=True))
```

Encoder-decoders modernos trocaram RNNs por transformers. O formato em alto nível (encoder, decoder, gerar token por token) é idêntico ao artigo de seq2seq de 2014. O mecanismo dentro de cada bloco é diferente.

### Quando ainda recorrer a seq2seq baseado em RNN

Quase nunca, para novos projetos. Exceções específicas:

- Tradução em streaming onde você consome a entrada um token por vez com memória limitada.
- Geração de texto no dispositivo onde o custo de memória de um transformer é proibitivo.
- Pedagogia. Entender o gargalo encoder-decoder é o caminho mais rápido para entender por que os transformers venceram.

### Viés de exposição e suas mitigações

- **Scheduled sampling.** Reduza gradualmente a taxa de teacher forcing durante o treinamento para que o modelo aprenda a se recuperar de seus próprios erros.
- **Minimum risk training.** Treine na pontuação BLEU em nível de frase em vez da entropia cruzada em nível de token. Mais próximo do que você realmente quer.
- **Fine-tuning por aprendizado por reforço.** Recompense o gerador de sequências com uma métrica. Usado no RLHF moderno de LLMs.

Todos os três ainda se aplicam à geração baseada em transformers.

## Entregue

Salve como `outputs/prompt-seq2seq-design.md`:

```markdown
---
name: seq2seq-design
description: Design a sequence-to-sequence pipeline for a given task.
phase: 5
lesson: 09
---

Given a task (translation, summarization, paraphrase, question rewrite), output:

1. Architecture. Pretrained transformer encoder-decoder (BART, T5, mBART, NLLB) is the default. RNN-based seq2seq only for specific constraints.
2. Starting checkpoint. Name it (`facebook/bart-base`, `google/flan-t5-base`, `facebook/nllb-200-distilled-600M`). Match the checkpoint to task and language coverage.
3. Decoding strategy. Greedy for deterministic output, beam search (width 4-5) for quality, sampling with temperature for diversity. One sentence justification.
4. One failure mode to verify before shipping. Exposure bias manifests as generation drift on longer outputs; sample 20 outputs at the 90th-percentile length and eyeball.

Refuse to recommend training a seq2seq from scratch for under a million parallel examples. Flag any pipeline that uses greedy decoding for user-facing content as fragile (greedy repeats and loops).
```

## Exercícios

1. **Fácil.** Implemente a tarefa simples de cópia. Treine um seq2seq com GRU em pares entrada-saída onde o destino é igual à origem. Meça a acurácia nos comprimentos 5, 10, 20. Reproduza o gargalo.
2. **Médio.** Adicione decodificação por beam search com largura de feixe 3. Meça o BLEU em um pequeno corpus paralelo contra a busca gulosa. Documente onde o beam search vence (geralmente nos últimos tokens) e onde não faz diferença.
3. **Difícil.** Faça fine-tuning de `facebook/bart-base` em um dataset de paráfrases de 10 mil pares. Compare a saída com beam-4 do modelo com fine-tuning com a do modelo base em entradas de teste. Relate o BLEU e escolha 10 exemplos qualitativos.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Encoder | RNN de entrada | Lê a origem. Produz estados ocultos por passo e um vetor de contexto final. |
| Decoder | RNN de saída | Inicializado a partir do vetor de contexto. Gera tokens de destino um por vez. |
| Vetor de contexto | O resumo | Estado oculto final do encoder. Tamanho fixo. O gargalo que a atenção resolve. |
| Teacher forcing | Usar tokens verdadeiros | Alimenta o token anterior verdadeiro no momento do treinamento. Estabiliza o aprendizado. |
| Viés de exposição | Lacuna treino/teste | O modelo treinado com tokens verdadeiros nunca praticou se recuperar de seus próprios erros. |
| Beam search | Decodificação melhor | Mantém as k melhores sequências parciais vivas a cada passo em vez de se comprometer de forma gulosa. |

## Leitura complementar

- [Sutskever, Vinyals, Le (2014). Sequence to Sequence Learning with Neural Networks](https://arxiv.org/abs/1409.3215) — o artigo original de seq2seq. Quatro páginas.
- [Cho et al. (2014). Learning Phrase Representations using RNN Encoder-Decoder for Statistical Machine Translation](https://arxiv.org/abs/1406.1078) — introduziu a GRU e o enquadramento encoder-decoder.
- [Bahdanau, Cho, Bengio (2014). Neural Machine Translation by Jointly Learning to Align and Translate](https://arxiv.org/abs/1409.0473) — o artigo da atenção. Leia imediatamente após esta lição.
- [PyTorch NLP from Scratch tutorial](https://pytorch.org/tutorials/intermediate/seq2seq_translation_tutorial.html) — código executável de seq2seq + atenção.
