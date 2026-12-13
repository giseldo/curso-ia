# Dataset tokenizado com janela deslizante

> Uma execução de pré-treinamento é uma função de ids de tokens para gradientes. Esta lição constrói a esteira que alimenta os ids.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lições da Fase 04, lições de transformer da Fase 07, Lição 30 desta fase
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Converter um corpus bruto em um fluxo de ids de tokens chamando o tokenizer uma única vez.
- Fatiar o fluxo de ids em janelas de comprimento fixo com um stride de sobreposição configurável.
- Construir um Dataset do PyTorch que retorna tensores de entrada e alvo para predição do próximo token.
- Envolver o dataset em um DataLoader com embaralhamento determinístico, semeado por época.
- Argumentar sobre o trade-off entre stride, redundância e tamanho efetivo do dataset.

```figure
cap-sliding-window
```

## O contexto

Uma execução de pré-treinamento lê um batch de ids de tokens por vez e atualiza o modelo. O formato de cada batch é fixado pelo contrato de treinamento. Para um modelo de linguagem causal, o batch contém `(B, T)` ids de entrada e `(B, T)` ids alvo, onde o alvo é a entrada deslocada uma posição à esquerda. O trabalho do pipeline de dados é produzir esse contrato sob demanda, de forma determinística e reproduzível, a partir de um corpus que pode ter vários gigabytes de texto bruto.

Esta lição constrói o pipeline. O tokenizer da lição anterior transforma texto em uma longa lista plana de ids. Uma janela deslizante fatia essa lista em exemplos de treinamento. Um Dataset customizado expõe os exemplos como tensores. Um DataLoader os agrupa em batches e os embaralha com uma seed conhecida.

## O contrato de formato

Um LM causal consome ids de formato `(B, T)`, onde `B` é o tamanho do batch e `T` é o comprimento do contexto. O alvo na posição `t` é a entrada na posição `t+1`. Isso significa que cada exemplo de treinamento cobre `T+1` ids brutos. O stride da janela controla quanta sobreposição existe entre exemplos consecutivos.

```mermaid
flowchart LR
    A[raw corpus text] --> B[tokenizer.encode]
    B --> C[flat list of ids]
    C --> D[sliding window slicer]
    D --> E[(id_window_0)]
    D --> F[(id_window_1)]
    D --> G[(id_window_n)]
    E --> H[PyTorch Dataset]
    F --> H
    G --> H
    H --> I[DataLoader with seeded shuffle]
    I --> J[batches of B x T+1 ids]
    J --> K[split into input and target]
```

O fatiador nunca ultrapassa a fronteira do corpus. Se a última janela não tiver ids suficientes para preencher `T+1` posições, o fatiador a descarta. Preencher a cauda com `<|pad|>` também é uma escolha válida, mas complica a máscara de perda. Nesta lição, descartamos.

## Por que uma janela deslizante

Um corpus de pré-treinamento é um longo fluxo de ids. Se o modelo visse apenas janelas sem sobreposição, todo exemplo de treinamento lhe ensinaria as mesmas fronteiras de `T`. Ajustar o stride desloca essas fronteiras, de modo que o modelo vê tarefas de predição do próximo token mais diversas.

Um stride de `T` produz janelas sem sobreposição. Um stride de `T // 2` produz cinquenta por cento de sobreposição e dobra o dataset efetivo. Um stride de `1` produz a sobreposição máxima e aumenta o dataset por um fator de `T`. O custo é mais computação por época. O benefício é mais diversidade de fronteiras. A maioria das execuções de pré-treinamento usa um stride igual ao comprimento do contexto, porque o corpus já é muito maior do que o modelo consegue percorrer em uma época, então o argumento da diversidade de fronteiras é mais fraco.

## A classe Dataset

Um Dataset do PyTorch tem dois métodos obrigatórios. `__len__` retorna o número de exemplos. `__getitem__` retorna um exemplo como um par de tensores. Nosso Dataset guarda o fluxo de ids codificado e o stride. Indexá-lo calcula o início da janela na hora, de modo que o custo de memória é uma cópia do fluxo de ids, não importa quantos exemplos o stride produza.

```mermaid
sequenceDiagram
    participant Trainer
    participant DataLoader
    participant Dataset
    participant Tokenizer
    Trainer->>DataLoader: iter(dataloader)
    DataLoader->>Dataset: __len__
    DataLoader->>Dataset: __getitem__(i)
    Dataset->>Dataset: window = ids[start:start+T+1]
    Dataset->>DataLoader: (input_ids, target_ids)
    DataLoader->>Trainer: batch (B,T) input, (B,T) target
    Note over Tokenizer,Dataset: tokenizer.encode runs once at build time
```

O deslocamento de uma posição acontece dentro de `__getitem__`. O Dataset retorna `(input, target)`, onde `input = window[:-1]` e `target = window[1:]`. Ambos são tensores long do PyTorch. O loop de treinamento os trata como verdade de referência.

## Embaralhamento determinístico

Um DataLoader com `shuffle=True` lê de um gerador aleatório do PyTorch. Ao passar um `torch.Generator` explícito, semeado por época, obtemos o mesmo embaralhamento sempre que a execução é reiniciada. Essa propriedade importa quando você quer comparar duas execuções que diferem apenas em um único hiperparâmetro. Sem seed, duas execuções veem os dados em ordens diferentes e as curvas de perda divergem por razões não relacionadas à mudança.

O contrato de seed nesta lição é simples. `epoch_seed = base_seed + epoch_index`. A seed base é passada na construção. O índice da época é incrementado pelo trainer no início de cada época. Uma nova execução com a mesma seed base sempre vê a mesma ordem em cada época.

## Batch sampler

O sampler padrão do PyTorch escolhe índices uniformemente ao acaso, sem reposição. É isso que queremos para o pré-treinamento. Para fine-tuning em um dataset pequeno, o contrato é o mesmo. O DataLoader monta um batch chamando `__getitem__` `B` vezes e empilhando os resultados. Como todo exemplo tem o mesmo comprimento por construção, não é necessária nenhuma lógica de padding.

A lição mantém `num_workers=0` por simplicidade. Em uma execução de produção, os workers paralelizam as chamadas a `__getitem__`. No nosso pipeline isso é quase irrelevante, porque o trabalho é só uma fatia de um tensor em memória, mas a mesma API de Dataset suporta workers sem problemas.

## Contando exemplos

Para um fluxo de ids de comprimento `N`, um comprimento de contexto `T` e um stride `S`, o número de exemplos é `max(0, 1 + (N - (T + 1)) // S)`. A lição expõe esse cálculo como um método estático do Dataset, para que o trainer possa calcular o total de passos por época sem iterar.

## O que esta lição não faz

Ela não faz streaming a partir do disco. O corpus é codificado inteiramente em memória e mantido como um único tensor. Para um corpus de alguns milhões de ids, isso fica bem abaixo de cem megabytes e é o formato certo para a lição. O streaming do disco é uma preocupação separada, que se encaixa trocando o armazenamento, mas mantendo o contrato do Dataset.

Ela não lida com múltiplos documentos. O corpus é tratado como um único fluxo contínuo de ids. A fronteira entre documentos é codificada inserindo ids de `<|endoftext|>` quando o corpus é montado a partir de vários documentos. O modelo aprende a prever em torno da fronteira.

## Como ler o código

`main.py` define duas classes e um helper. `SlidingWindowDataset` é o Dataset do PyTorch. `make_dataloader` retorna um DataLoader configurado com um gerador semeado. `_encode_corpus_to_ids` é a chamada única ao tokenizer. A demo no final constrói um tokenizer pequeno no próprio processo, codifica um corpus embutido, constrói o dataset e o dataloader, imprime um batch e verifica com asserts o contrato de formato. Os testes em `code/tests/test_dataset.py` fixam a fórmula de contagem de janelas, a propriedade do deslocamento de uma posição, o embaralhamento determinístico e o trade-off do stride.

Execute a demo. Depois mude o comprimento do contexto de 16 para 32 e observe como o número de exemplos por época cai. Esse número é o seu orçamento de passos por época.
