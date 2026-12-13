# Embeddings de token e de posição

> Ids são inteiros. O modelo quer vetores. Duas tabelas de consulta ficam entre eles, e a escolha da posicional molda o que o modelo consegue aprender.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lições da Fase 04, lições de transformer da Fase 07, Lições 30 e 31 desta fase
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Construir uma tabela de consulta de embeddings de token que mapeia ids do vocabulário para vetores densos.
- Construir uma tabela de consulta de embeddings posicionais aprendidos, indexada pela posição.
- Construir um embedding posicional senoidal fixo, indexado pela posição e sem parâmetros.
- Compor os embeddings de token e de posição em uma única entrada para um bloco transformer.
- Contrastar embeddings aprendidos e senoidais quanto à generalização de comprimento e à contagem de parâmetros.

```figure
cc-embedding-lookup
```

## O contexto

O primeiro contato do modelo com um id de token é uma consulta de linha na matriz de embeddings de token. A matriz tem uma linha por id do vocabulário e uma coluna por dimensão do modelo. A consulta retorna um vetor que o restante do modelo trata como o significado do id. O backprop atualiza as linhas usadas no forward pass. Ao longo do treinamento, a geometria dessas linhas aprende a codificar similaridade em direções.

Ids de token sozinhos não têm ordem. O modelo precisa de um segundo sinal que diga que a posição um é diferente da posição dezessete. As duas escolhas dominantes para esse sinal são um embedding posicional aprendido (uma segunda tabela de consulta, uma linha por posição) e um embedding posicional senoidal fixo (uma fórmula matemática sem parâmetros). A escolha tem consequências. Uma tabela aprendida é um parâmetro e é limitada pelo comprimento máximo de contexto com que o modelo foi treinado. Uma tabela senoidal, em teoria, não tem parâmetros e a fórmula se estende a qualquer posição, mas o `SinusoidalPositionalEmbedding` desta lição pré-calcula uma tabela fixa em `max_context_length` e seu `forward` levanta erro além desse limite; portanto, ambos os módulos impõem um comprimento máximo de contexto aqui. O modelo ainda pode ter dificuldade além do seu comprimento de treinamento, mesmo quando a tabela é grande o bastante para indexar.

Esta lição constrói ambos e os compõe com o embedding de token em uma única entrada para o bloco de atenção da próxima lição.

## O contrato de formato

A entrada do estágio de embedding é um batch de ids de token de formato `(B, T)`. A saída é um tensor de formato `(B, T, D)`, onde `D` é a dimensão do modelo. Todo elemento do batch tem o mesmo comprimento de contexto `T`. Toda posição tem a mesma dimensão de vetor `D`.

```mermaid
flowchart LR
    A["(B, T) token ids"] --> B[token embedding lookup]
    B --> C["(B, T, D) token vectors"]
    A --> D[position broadcast 0..T-1]
    D --> E[positional embedding lookup]
    E --> F["(B, T, D) position vectors"]
    C --> G[elementwise sum]
    F --> G
    G --> H["(B, T, D) input to attention"]
```

A composição é uma soma, não uma concatenação. Somar mantém `D` constante ao longo da rede e deixa o modelo decidir, feature a feature, se o significado do token ou a posição domina em cada camada.

## A matriz de embeddings de token

O embedding de token é um tensor de parâmetros de formato `(V, D)`, onde `V` é o tamanho do vocabulário. O PyTorch o expõe como `nn.Embedding(V, D)`. Na inicialização, as entradas são sorteadas de uma gaussiana pequena, tradicionalmente com média zero e desvio padrão em torno de `0.02` para modelos em escala de transformer. A inicialização exata importa menos do que mantê-la consistente entre execuções.

O forward pass é uma única operação de indexação. O PyTorch mapeia ids int64 de `(B, T)` para floats de `(B, T, D)` coletando linhas. O backward pass acumula gradientes apenas nas linhas tocadas no forward pass. Duas linhas que nunca apareceram no batch recebem gradiente zero nesse passo.

Um detalhe sutil. O embedding de token e a projeção de saída no fim do modelo frequentemente compartilham pesos (weight tying). Quando isso acontece, todo backward pass toca todas as linhas do embedding pelo lado da saída. A lição aqui expõe ambos como módulos separados, mas a mesma matriz poderia desempenhar os dois papéis em um modelo completo.

## O embedding posicional aprendido

O embedding posicional aprendido é um segundo `nn.Embedding` de formato `(max_context_length, D)`. A consulta é indexada pelo id de posição `0, 1, 2, ..., T-1`. O forward pass faz o broadcast desse vetor de posição ao longo da dimensão do batch.

A desvantagem da tabela aprendida é que ela não pode ser consultada na posição `T` se o modelo só foi treinado até a posição `T-1`. A linha não existe. Modelos decoder-only de produção que usam esse esquema embutem o comprimento máximo de contexto na arquitetura e se recusam a processar entradas mais longas.

## O embedding posicional senoidal

O embedding posicional senoidal é uma função de posição para vetor. A posição `p` e a feature `i` produzem

```python
angle = p / (10000 ** (2 * (i // 2) / D))
emb[p, 2k]     = sin(angle)
emb[p, 2k + 1] = cos(angle)
```

A função não tem parâmetros. Toda posição tem um vetor único. O comprimento de onda varia geometricamente entre as dimensões de feature. As dimensões mais baixas têm os menores comprimentos de onda e codificam a posição fina. As dimensões mais altas têm os maiores comprimentos de onda e codificam a posição grosseira.

A propriedade que decorre de usar `sin` e `cos` juntos é que o vetor na posição `p + k` é uma função linear do vetor na posição `p`. Isso dá à camada de atenção um caminho fácil para aprender deslocamentos de posição relativa. O modelo não precisa de um parâmetro separado para expressar "olhe cinco tokens para trás".

A lição calcula a tabela senoidal completa uma vez na construção e a indexa no momento do forward.

## A composição

O pipeline de entrada faz três coisas, em ordem. Lê os ids de token. Consulta os vetores de token. Soma os vetores posicionais. Retorna a soma.

```mermaid
sequenceDiagram
    participant Caller
    participant Layer
    participant TokEmb
    participant PosEmb
    Caller->>Layer: forward(ids of shape (B, T))
    Layer->>TokEmb: ids -> (B, T, D)
    Layer->>PosEmb: 0..T-1 -> (T, D)
    Layer->>Layer: tok + pos (broadcast across B)
    Layer->>Caller: (B, T, D)
```

O broadcasting no passo da soma replica o tensor posicional `(T, D)` ao longo da dimensão do batch. O PyTorch faz isso automaticamente porque o tensor posicional tem formato `(1, T, D)` após o unsqueeze.

## Análise contrastiva

A lição executa ambas as variantes nas mesmas entradas e imprime dois diagnósticos.

O primeiro é a contagem de parâmetros. A variante aprendida adiciona `max_context_length * D` parâmetros sobre o embedding de token. A variante senoidal adiciona zero.

O segundo é a similaridade de cosseno entre embeddings de posições vizinhas. A variante senoidal tem um decaimento suave e previsível, porque a função é contínua. A variante aprendida, na inicialização, tem similaridade quase aleatória, porque as linhas são sorteadas de forma independente. Após o treinamento, a variante aprendida tipicamente desenvolve uma estrutura suave semelhante, mas precisa descobri-la a partir dos dados.

## O que esta lição não faz

Ela não constrói a codificação posicional rotativa (RoPE) nem a AliBi. Essas são as escolhas modernas em transformers de produção. Ambas seguem o mesmo contrato de formato dos embeddings aqui (aplicar uma transformação dependente da posição a vetores de formato `(B, T, D)`), mas atuam no passo de projeção da atenção, e não na entrada. A próxima lição constrói o bloco de atenção, e uma das extensões opcionais é incorporar o rotary às projeções de query e key ali.

Ela não treina o embedding. Treinar exige uma perda, que exige uma saída do modelo, que exige atenção e uma cabeça de LM. Isso é a próxima lição e a seguinte.

## Como ler o código

`main.py` define três módulos. `TokenEmbedding` envolve `nn.Embedding(V, D)`. `LearnedPositionalEmbedding` envolve `nn.Embedding(L, D)`. `SinusoidalPositionalEmbedding` pré-calcula a tabela e a expõe como um buffer. `EmbeddingComposer` une um embedding de token e um embedding posicional. A demo no final imprime os formatos, as contagens de parâmetros e o diagnóstico de similaridade entre posições vizinhas. Os testes em `code/tests/test_embeddings.py` fixam o formato, o comportamento do broadcast, a contagem de parâmetros e a fórmula senoidal.

Execute a demo. Depois mude a dimensão do modelo `D` de 64 para 32 e observe como as faixas de comprimento de onda senoidais mudam.
