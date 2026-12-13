# Lição Capstone 38: Fine-Tuning de Classificador por Troca de Cabeça

> O primeiro capstone da Trilha B. Um modelo de linguagem pré-treinado é uma pilha de blocos de autoatenção terminando em uma cabeça de predição de tokens. Quando você quer classificar spam vs ham, a cabeça está errada, mas o corpo está quase todo certo. Esta lição arranca a cabeça, cola uma camada linear de duas classes sobre a representação agrupada (pooled) e treina o classificador de duas maneiras diferentes: apenas a camada final e fine-tuning completo. A avaliação usa precisão, revocação (recall) e F1 em uma divisão de teste (held-out). Você aprende o que cada estratégia entrega e o que ela custa.

**Tipo:** Build
**Linguagens:** Python (torch, numpy)
**Pré-requisitos:** Fase 19 lições 30-37 (Trilha NLP LLM: tokenizer, tabela de embeddings, bloco de atenção, corpo do transformer, loop de pré-treinamento, checkpointing, geração, perplexidade)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Substituir uma cabeça de modelo de linguagem por uma cabeça de classificação sem reinicializar o corpo.
- Implementar dois regimes de treinamento: corpo congelado (apenas cabeça) e fine-tuning completo, compartilhando um único loop de treinamento.
- Construir um pipeline de dados consciente do tokenizer que aplica padding, mascara o padding e agrupa (pool) a saída da atenção.
- Calcular precisão, revocação, F1 e uma matriz de confusão a partir dos logits brutos.
- Raciocinar sobre o trade-off entre contagem de parâmetros, tempo de treinamento e margem de melhoria.

## O problema

Você pré-treinou um pequeno transformer em um corpus genérico. A cabeça de saída projeta o último estado oculto para um vocabulário de 1000 tokens. Agora você tem 800 mensagens SMS rotuladas como spam ou ham e quer um classificador binário. Existem três opções.

A opção errada é treinar um classificador novo do zero com 800 exemplos. O corpo do modelo pré-treinado já codifica estrutura útil: identidade das palavras, posição, coocorrência simples. Jogá-lo fora desperdiça a computação que o construiu.

As duas opções certas são trocar a cabeça com o corpo congelado e trocar a cabeça com o corpo treinável. O treinamento apenas da cabeça é rápido, quase gratuito em memória e raramente sofre overfitting com tão poucos dados. O fine-tuning completo é mais lento, pode sofrer overfitting em dados pequenos, mas alcança maior acurácia quando o domínio final diverge do corpus de pré-treinamento.

Esta lição constrói ambos, para que você possa compará-los na mesma fixture.

## O conceito

```mermaid
flowchart LR
  T[Tokens] --> E[Token + position<br/>embeddings]
  E --> B[Transformer body<br/>N blocks]
  B --> H1[Old: LM head<br/>vocab projection]
  B --> H2[New: classifier head<br/>linear to 2 logits]
  H2 --> L[Cross-entropy loss<br/>vs label]
```

O modelo é uma função `f_theta(tokens) -> hidden_states`. A cabeça é uma função `g_phi(hidden) -> logits`. Trocar a cabeça significa manter `theta` e substituir `g_phi`. Os parâmetros do corpo são a parte cara. A cabeça é uma única camada linear.

Dois conjuntos de parâmetros treináveis importam:

- `theta` (o corpo): dezenas de milhares de pesos por bloco de atenção.
- `phi` (a cabeça): `hidden_dim * num_classes` pesos mais um viés (bias).

No treinamento apenas da cabeça, você calcula gradientes em relação a `phi` e os zera em relação a `theta`. O PyTorch permite fazer isso definindo `requires_grad=False` nos parâmetros do corpo. O otimizador então vê apenas a cabeça e o corpo permanece congelado.

No fine-tuning completo, você deixa os gradientes fluírem de volta por toda a pilha. Os pesos do corpo se ajustam para atender ao objetivo de classificação. O risco é o esquecimento catastrófico em dados pequenos: o pré-treinamento do corpo é lavado pelo overfitting em ruído.

## A questão do Pooling

Um classificador precisa de um vetor por sequência, não de um vetor por token. Três escolhas comuns:

- **Mean pool**: faz a média dos estados ocultos ao longo da sequência, ponderada pela máscara de atenção.
- **CLS pool**: adiciona um token especial no início e usa apenas a sua saída. É o que o BERT faz.
- **Last-token pool**: usa o último token que não é padding. É o que classificadores da classe GPT fazem.

Esta lição usa mean pooling com ponderação explícita pela máscara de atenção. É o mais simples, fornece um sinal estável entre diferentes comprimentos de sequência e não exige o pré-treinamento de um token CLS.

```mermaid
flowchart LR
  H[Hidden states<br/>B x T x D] --> M[Mask out pads]
  M --> S[Sum across T]
  S --> N[Divide by<br/>non-pad count]
  N --> P[Pooled<br/>B x D]
  P --> C[Classifier head<br/>D x 2]
```

## Os dados

Oitocentas mensagens SMS, balanceadas entre 400 spam e 400 ham, são geradas deterministicamente em `code/main.py`. O gerador usa uma semente fixa, escolhe templates e substitui preenchimentos de lacunas, emitindo mensagens entre 5 e 25 tokens de comprimento. Datasets reais têm ruído que esta fixture não tem. O objetivo da fixture é a reprodutibilidade.

Os dados são divididos em 80/20: 640 para treino, 160 para teste. As divisões são estratificadas para que o conjunto de teste mantenha o equilíbrio 50/50. Um conjunto de validação com equilíbrio conhecido permite que precisão e revocação sejam lidas como números honestos.

## As métricas

Classificação binária com a classe 1 como a classe positiva (spam). As contagens são:

- `TP`: predito como spam, era spam.
- `FP`: predito como spam, era ham.
- `FN`: predito como ham, era spam.
- `TN`: predito como ham, era ham.

As três métricas principais:

- `precision = TP / (TP + FP)`. Das mensagens marcadas como spam, qual fração realmente é?
- `recall = TP / (TP + FN)`. Do spam real, qual fração o modelo marcou?
- `F1 = 2 * P * R / (P + R)`. A média harmônica das duas.

Uma matriz de confusão imprime as quatro contagens como uma grade 2x2. A demonstração escreve isso na saída padrão (`stdout`) para ambos os regimes de treinamento.

```figure
cap-classifier-head-swap
```

## Arquitetura

```mermaid
flowchart TD
  Toks[(SMS fixture<br/>800 labelled)] --> Tok[ByteTokenizer<br/>vocab 260]
  Tok --> DS[ClassificationDataset<br/>pad + mask]
  DS --> DL[DataLoader<br/>batched]
  DL --> M[Classifier<br/>body + mean-pool + head]
  M --> L[Cross-entropy loss]
  L --> O[Adam optimiser]
  O -->|head-only| M
  O -->|full FT| M
  M --> E[Evaluator<br/>P / R / F1]
```

O corpo é um transformer propositalmente minúsculo: vocabulário 260, dimensão oculta 64, 4 cabeças, 2 blocos, sequência máxima 32. Ele é pequeno o suficiente para treinar ambos os regimes até a convergência em menos de noventa segundos na CPU. Ele não vem pré-treinado na lição; em vez disso, o auxiliar `pretrain_quick` faz cinco épocas de treinamento de LM no texto da própria fixture para dar ao corpo um ponto de partida não trivial. Isso mantém a lição autocontida.

## O que você vai construir

A implementação consiste em um `main.py` mais um módulo de testes (`code/tests/test_main.py`).

1. `ByteTokenizer`: mapeia bytes para ids, reserva um id de pad.
2. `Block`: um bloco transformer com atenção multi-cabeça e uma camada feed-forward. Pre-norm.
3. `LMBody`: embeddings de token + posição mais uma pilha de blocos. Retorna estados ocultos.
4. `MeanPool`: média ponderada pela máscara sobre o eixo da sequência.
5. `Classifier`: corpo, pool, cabeça linear. O corpo é a mesma instância entre os regimes.
6. `freeze_body` e `unfreeze_body`: alternam `requires_grad` nos parâmetros do corpo.
7. `train_classifier`: um loop compartilhado. Aceita o modelo e um otimizador configurado para qualquer grupo de parâmetros treináveis.
8. `evaluate`: executa o conjunto de teste e retorna `Metrics(precision, recall, f1, confusion)`.
9. `run_demo`: pré-treina o corpo brevemente, depois treina e avalia apenas a cabeça, depois o modelo completo, imprime ambos os relatórios e sai com código zero.

## Por que a comparação importa

O regime apenas de cabeça geralmente treina mais rápido e sofre underfitting de forma mais suave. Nesta fixture você normalmente vê precisão perto de 0.9 e revocação perto de 0.85 após vinte épocas de treinamento apenas da cabeça. O fine-tuning completo leva cerca de três vezes mais tempo e chega a alguns pontos percentuais para cima ou para baixo, dependendo da semente aleatória.

A lição não escolhe um vencedor. Ela ensina você a ler os números e o custo. Com 800 exemplos e um corpo minúsculo, treinar apenas a cabeça é a escolha certa. Com 80.000 exemplos e um corpo maior, o fine-tuning completo começa a compensar. O contrato que você leva desta lição é a API: a mesma função `train_classifier` lida com ambos, e a alternância é uma única chamada.

## Metas extras

- Adicione um terceiro regime que descongele apenas o último bloco. Isso às vezes é chamado de fine-tuning parcial. Custa menos que o FT completo e aprende mais que apenas a cabeça.
- Adicione um agendador de taxa de aprendizado (learning-rate scheduler). Um agendamento cosseno na cabeça mais uma taxa constante menor no corpo é uma configuração comum em produção.
- Substitua o mean pooling por um pooling de atenção aprendido: uma pequena camada de atenção com uma query aprendida. Isso frequentemente supera o mean pool em sequências mais longas.

A implementação dá a você os ganchos. Os testes fixam o contrato. Os números estão em suas mãos para melhorar.
