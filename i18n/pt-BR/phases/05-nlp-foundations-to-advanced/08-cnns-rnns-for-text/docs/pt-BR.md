# CNNs e RNNs para Texto

> Convoluções aprendem n-gramas. Recorrências lembram. Ambas foram superadas pela atenção. Ambas ainda importam em hardware restrito.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 3 · 11 (Introdução ao PyTorch), Fase 5 · 03 (Word Embeddings), Fase 4 · 02 (Convoluções do Zero)
**Tempo:** ~75 minutos

## O problema

TF-IDF e Word2Vec produziam vetores planos que ignoravam a ordem das palavras. Um classificador construído sobre eles não conseguia distinguir `dog bites man` de `man bites dog`. A ordem das palavras às vezes carrega o sinal.

Duas famílias de arquiteturas preencheram essa lacuna antes de os transformers chegarem.

**Redes convolucionais para texto (TextCNN).** Aplicam convoluções 1D sobre sequências de embeddings de palavras. Um filtro de largura 3 é um detector de trigramas aprendível: ele abrange três palavras e gera uma pontuação. Empilhe larguras diferentes (2, 3, 4, 5) para detectar padrões em múltiplas escalas. Aplique max-pool para uma representação de tamanho fixo. Plana, paralela, rápida.

**Redes recorrentes (RNN, LSTM, GRU).** Processam tokens um de cada vez, mantendo um estado oculto que carrega informação adiante. Sequencial, com memória, comprimentos de entrada flexíveis. Dominaram a modelagem de sequências de 2014 a 2017, até que a atenção aconteceu.

Esta lição constrói ambas e, em seguida, nomeia a falha que motivou a atenção.

## O conceito

**TextCNN** (Kim, 2014). Tokens recebem embeddings. Uma convolução 1D de largura `k` desliza um filtro sobre `k`-gramas consecutivos de embeddings, produzindo um mapa de features. O max-pooling global sobre esse mapa escolhe a ativação mais forte. Concatene as saídas de max-pool de várias larguras de filtro. Alimente um cabeçalho classificador.

Por que funciona: um filtro é um n-grama aprendível. O max-pooling é invariante à posição, então "not good" dispara a mesma feature no início ou no meio de uma avaliação. Três larguras de filtro com 100 filtros cada dão a você 300 detectores de n-gramas aprendidos. O treinamento é paralelo; sem dependência sequencial.

**RNN.** Em cada passo de tempo `t`, o estado oculto `h_t = f(W * x_t + U * h_{t-1} + b)`. Compartilhe `W`, `U`, `b` ao longo do tempo. O estado oculto no tempo `T` é um resumo de todo o prefixo. Para classificação, faça pooling sobre `h_1 ... h_T` (máximo, média ou último).

RNNs simples sofrem com gradientes que desaparecem (vanishing gradients). A **LSTM** adiciona portas (gates) que decidem o que esquecer, o que armazenar e o que emitir, estabilizando os gradientes através de sequências longas. A **GRU** simplifica a LSTM para duas portas; tem desempenho semelhante com menos parâmetros.

**RNNs bidirecionais** executam uma RNN para frente e outra para trás, concatenando os estados ocultos. A representação de cada token vê tanto o contexto à esquerda quanto à direita. Essencial para tarefas de etiquetagem.

```figure
rnn-unroll
```

## Construa na prática

### Passo 1: TextCNN em PyTorch

```python
import torch
import torch.nn as nn
import torch.nn.functional as F


class TextCNN(nn.Module):
    def __init__(self, vocab_size, embed_dim, n_classes, filter_widths=(2, 3, 4), n_filters=64, dropout=0.3):
        super().__init__()
        self.embed = nn.Embedding(vocab_size, embed_dim, padding_idx=0)
        self.convs = nn.ModuleList([
            nn.Conv1d(embed_dim, n_filters, kernel_size=k)
            for k in filter_widths
        ])
        self.dropout = nn.Dropout(dropout)
        self.fc = nn.Linear(n_filters * len(filter_widths), n_classes)

    def forward(self, token_ids):
        x = self.embed(token_ids).transpose(1, 2)
        pooled = []
        for conv in self.convs:
            c = F.relu(conv(x))
            p = F.max_pool1d(c, c.size(2)).squeeze(2)
            pooled.append(p)
        h = torch.cat(pooled, dim=1)
        return self.fc(self.dropout(h))
```

O `transpose(1, 2)` remodela `[batch, seq_len, embed_dim]` para `[batch, embed_dim, seq_len]` porque `nn.Conv1d` trata o eixo do meio como canais. A saída após o pooling tem tamanho fixo independentemente do comprimento da entrada.

### Passo 2: classificador LSTM

```python
class LSTMClassifier(nn.Module):
    def __init__(self, vocab_size, embed_dim, hidden_dim, n_classes, bidirectional=True, dropout=0.3):
        super().__init__()
        self.embed = nn.Embedding(vocab_size, embed_dim, padding_idx=0)
        self.lstm = nn.LSTM(embed_dim, hidden_dim, batch_first=True, bidirectional=bidirectional)
        factor = 2 if bidirectional else 1
        self.dropout = nn.Dropout(dropout)
        self.fc = nn.Linear(hidden_dim * factor, n_classes)

    def forward(self, token_ids):
        x = self.embed(token_ids)
        out, _ = self.lstm(x)
        pooled = out.max(dim=1).values
        return self.fc(self.dropout(pooled))
```

Faça max-pool sobre a sequência, não pooling do último estado. Para classificação, o max-pooling geralmente supera pegar o último estado oculto porque a informação no final de uma sequência longa tende a dominar o último estado.

### Passo 3: a demonstração do gradiente que desaparece (intuição)

Uma RNN simples sem portas não consegue aprender dependências de longo alcance. Considere uma tarefa simples: prever se o token `A` apareceu em qualquer lugar de uma sequência. Se `A` está na posição 1 e a sequência tem 100 tokens de comprimento, o gradiente da perda precisa fluir de volta através de 99 multiplicações do peso recorrente. Se o peso for menor que 1, o gradiente desaparece. Se for maior que 1, ele explode.

```python
def vanishing_gradient_sim(seq_len, recurrent_weight=0.9):
    import math
    return math.pow(recurrent_weight, seq_len)


# Com weight=0.9 ao longo de 100 passos:
#   0.9 ^ 100 ≈ 2.7e-5
# O gradiente do passo 100 para o passo 1 é efetivamente zero.
```

LSTMs corrigem isso com um **estado de célula (cell state)** que percorre a rede apenas com interações aditivas (a porta de esquecimento o escala multiplicativamente, mas os gradientes ainda fluem pela "rodovia"). GRUs fazem algo semelhante com menos parâmetros. Ambas proporcionam treinamento estável em sequências de 100+ passos.

### Passo 4: por que isso ainda não era suficiente

Três problemas persistiram mesmo com LSTMs.

1. **Gargalo sequencial.** Treinar uma RNN em uma sequência de comprimento 1000 requer 1000 passos seriais de ida/volta. Não é possível paralelizar ao longo do tempo.
2. **Vetor de contexto de tamanho fixo em configurações encoder-decoder.** O decoder vê apenas o estado oculto final do encoder, comprimido sobre toda a entrada. Entradas longas perdem detalhes. A Lição 09 cobre isso diretamente.
3. **Teto de acurácia em dependências distantes.** LSTMs superam RNNs simples, mas ainda têm dificuldade para propagar informações específicas através de 200+ passos.

A atenção resolveu todos os três. Transformers abandonaram a recorrência completamente. A Lição 10 é a virada.

## Use na prática

`nn.LSTM`, `nn.GRU` e `nn.Conv1d` do PyTorch são prontos para produção. O código de treinamento é padrão.

O Hugging Face disponibiliza embeddings pré-treinados que você conecta como camada de entrada:

```python
from transformers import AutoModel

encoder = AutoModel.from_pretrained("bert-base-uncased")
for param in encoder.parameters():
    param.requires_grad = False


class BertCNN(nn.Module):
    def __init__(self, n_classes, filter_widths=(2, 3, 4), n_filters=64):
        super().__init__()
        self.encoder = encoder
        self.convs = nn.ModuleList([nn.Conv1d(768, n_filters, kernel_size=k) for k in filter_widths])
        self.fc = nn.Linear(n_filters * len(filter_widths), n_classes)

    def forward(self, input_ids, attention_mask):
        with torch.no_grad():
            out = self.encoder(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state
        x = out.transpose(1, 2)
        pooled = [F.max_pool1d(F.relu(conv(x)), kernel_size=conv(x).size(2)).squeeze(2) for conv in self.convs]
        return self.fc(torch.cat(pooled, dim=1))
```

Checklist de quando usar conforme a restrição:

- **Inferência em edge / no dispositivo.** TextCNN com embeddings GloVe é 10-100x menor que um transformer. Se seu alvo de deploy é um celular, esta é a stack.
- **Classificação em streaming / online.** A RNN processa um token por vez; transformers precisam da sequência completa. Para texto chegando em tempo real, LSTMs ainda vencem.
- **Modelos minúsculos para baselines.** Iteração rápida em uma nova tarefa. Treine uma TextCNN em 5 minutos em uma CPU.
- **Rotulagem de sequências com dados limitados.** BiLSTM-CRF (lição 06) ainda é uma arquitetura de NER de nível de produção para 1k-10k frases rotuladas.

Todo o resto vai para um transformer.

## Entregue

Salve como `outputs/prompt-text-encoder-picker.md`:

```markdown
---
name: text-encoder-picker
description: Pick a text encoder architecture for a given constraint set.
phase: 5
lesson: 08
---

Given constraints (task, data volume, latency budget, deploy target, compute budget), output:

1. Encoder architecture: TextCNN, BiLSTM, BiLSTM-CRF, transformer fine-tune, or "use a pretrained transformer as a frozen encoder + small head".
2. Embedding input: random init, GloVe / fastText frozen, or contextualized transformer embeddings.
3. Training recipe in 5 lines: optimizer, learning rate, batch size, epochs, regularization.
4. One monitoring signal. For RNN/CNN models: attention mechanism absence means they miss long-range deps; check per-length accuracy. For transformers: fine-tuning collapse if LR too high; check train loss.

Refuse to recommend fine-tuning a transformer when data is under ~500 labeled examples without showing that a TextCNN / BiLSTM baseline has plateaued. Flag edge deployment as needing architecture-before-everything.
```

## Exercícios

1. **Fácil.** Treine uma TextCNN em um dataset simples de 3 classes (invente os dados). Verifique que larguras de filtro (2, 3, 4) superam uma única largura (3) na média de F1.
2. **Médio.** Implemente max-pool, mean-pool e pooling do último estado para o classificador LSTM. Compare em um pequeno dataset; documente qual pooling vence e formule uma hipótese do porquê.
3. **Difícil.** Construa um etiquetador NER BiLSTM-CRF (combine a lição 06 e esta). Treine no CoNLL-2003. Compare com o baseline apenas de CRF da lição 06 e com um fine-tuning de BERT. Relate tempo de treinamento, memória e F1.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| TextCNN | CNN para texto | Pilha de convoluções 1D sobre embeddings de palavras com max-pool global. Kim (2014). |
| RNN | Rede recorrente | Estado oculto atualizado a cada passo de tempo: `h_t = f(W x_t + U h_{t-1})`. |
| LSTM | RNN com portas | Adiciona portas de entrada / esquecimento / saída + estado de célula. Treina de forma estável em sequências longas. |
| GRU | LSTM mais simples | Duas portas em vez de três. Acurácia similar, menos parâmetros. |
| Bidirecional | Ambas as direções | RNN para frente + para trás concatenadas. Cada token vê os dois lados de seu contexto. |
| Gradiente que desaparece | Sinal de treino morre | Multiplicação repetida por pesos < 1 em RNNs simples torna os gradientes dos passos iniciais efetivamente zero. |

## Leitura complementar

- [Kim, Y. (2014). Convolutional Neural Networks for Sentence Classification](https://arxiv.org/abs/1408.5882) — o artigo da TextCNN. Oito páginas. Legível.
- [Hochreiter, S. and Schmidhuber, J. (1997). Long Short-Term Memory](https://www.bioinf.jku.at/publications/older/2604.pdf) — o artigo da LSTM. Inesperadamente lúcido.
- [Olah, C. (2015). Understanding LSTM Networks](https://colah.github.io/posts/2015-08-Understanding-LSTMs/) — os diagramas que tornaram as LSTMs acessíveis a todos.
