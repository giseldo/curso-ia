# Self-Attention multi-head

> Uma projeção linear, três visões, H cabeças em paralelo, uma máscara. O bloco de atenção como o modelo realmente o usa.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lições da Fase 04, lições de transformer da Fase 07, Lições 30 a 32 desta fase
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Implementar uma projeção Query/Key/Value em batch como uma única camada linear dividida em H cabeças.
- Calcular a atenção por produto escalar escalonado com a normalização e o tratamento de dtype corretos.
- Aplicar uma máscara causal que impede uma posição de atender a posições futuras.
- Inspecionar os pesos de atenção por cabeça para uma entrada fixa e raciocinar sobre o que cada cabeça observa.
- Treinar um pequeno bloco de atenção em uma tarefa de brinquedo e ver a perda cair conforme as cabeças se especializam.

```figure
cap-multihead-attention
```

## O contexto

Atenção é a função que permite à representação de um token extrair informação de outros tokens da mesma sequência. Self-attention significa que queries, keys e values derivam todos da mesma entrada. Multi-head significa que a projeção é dividida em H problemas de atenção paralelos, cujas saídas são concatenadas e projetadas de volta.

O padrão de implementação eficiente é uma camada linear que projeta de `D` para `3 * D`, é fatiada em três visões e depois remodelada em H cabeças de tamanho `D // H` cada. O matmul, o softmax e a soma ponderada acontecem como operações de tensor em batch, de modo que as cabeças rodam em paralelo no acelerador.

Esta lição constrói esse bloco. Ela também adiciona a máscara causal, para que o mesmo código funcione como a camada de atenção de um modelo de linguagem decoder-only. A próxima lição empilha o bloco em um transformer completo e a seguinte o treina.

## O contrato de formato

A entrada é `(B, T, D)`. A saída é `(B, T, D)`. A máscara é `(T, T)` ou transmissível para esse formato. Dentro do bloco, os tensores intermediários têm formato `(B, H, T, d_head)`, onde `d_head = D // H`. A restrição é `D % H == 0`.

```mermaid
flowchart LR
    A["(B, T, D) input"] --> B[Linear D -> 3D]
    B --> C["split into Q, K, V"]
    C --> D["reshape to (B, H, T, d_head)"]
    D --> E["scores = Q @ K.T / sqrt(d_head)"]
    E --> F[apply causal mask]
    F --> G[softmax over keys]
    G --> H["context = weights @ V"]
    H --> I["reshape to (B, T, D)"]
    I --> J[output Linear D -> D]
    J --> K["(B, T, D) output"]
```

As duas camadas lineares (a projeção QKV e a projeção de saída) são os únicos parâmetros do bloco. A máscara, o softmax, os matmuls e os reshapes não têm parâmetros.

## A divisão QKV

A implementação ingênua tem três camadas lineares separadas, uma para Q, uma para K e uma para V. A eficiente tem uma única camada que produz `3 * D` features e divide o resultado. As duas são matematicamente equivalentes, porque três multiplicações de matrizes separadas por pesos `(D, D)` são exatamente uma multiplicação de matriz por um peso `(3D, D)` formado pelo empilhamento deles.

A versão eficiente é mais rápida porque o acelerador dispara um matmul em vez de três. Também é mais fácil de inicializar, porque as três submatrizes ficam no mesmo tensor de parâmetros e podem ser inicializadas juntas.

## O reshape das cabeças

Após a divisão, cada um de Q, K, V é `(B, T, D)`. Para transformar isso em H problemas de atenção paralelos, remodelamos para `(B, T, H, d_head)` e transpomos para `(B, H, T, d_head)`. A dimensão das cabeças agora fica ao lado da dimensão do batch, de modo que o PyTorch trata a atenção por cabeça como uma operação em batch sobre `B * H` instâncias independentes.

A dimensão d_head fica por último para que o matmul dos scores `Q @ K.transpose(-2, -1)` a contraia. O resultado são scores de atenção por cabeça de formato `(B, H, T, T)`.

## Escalonamento

Os scores são divididos por `sqrt(d_head)` antes do softmax. Sem esse escalonamento, os produtos escalares crescem à medida que `d_head` cresce e empurram o softmax para um regime em que uma entrada tem quase toda a massa e as outras são ínfimas. Os gradientes nesse regime são minúsculos e o aprendizado estagna. Dividir por `sqrt(d_head)` mantém a variância dos scores aproximadamente constante entre tamanhos de cabeça.

## A máscara causal

Um modelo de linguagem decoder-only só pode se condicionar ao passado ao prever o próximo token. A máscara impõe isso. Concretamente, antes do softmax, toda entrada acima da diagonal da matriz de scores `(T, T)` é substituída por menos infinito. Depois do softmax, essas posições recebem peso zero.

```mermaid
sequenceDiagram
    participant Q
    participant K
    participant Scores
    participant Mask
    participant Softmax
    participant V
    Q->>Scores: Q @ K.T (B, H, T, T)
    Scores->>Scores: divide by sqrt(d_head)
    Mask->>Scores: set upper triangle to -inf
    Scores->>Softmax: row-wise softmax over keys
    Softmax->>V: weights @ V -> (B, H, T, d_head)
```

Registramos a máscara como um buffer na construção, para que ela fique no mesmo dispositivo do modelo e não faça parte do grafo de gradientes. A máscara cobre o comprimento máximo de contexto que o bloco verá. No momento do forward, fatiamos o canto superior esquerdo `(T, T)`.

## A projeção de saída

Após os vetores de contexto por cabeça `(B, H, T, d_head)`, transpomos de volta para `(B, T, H, d_head)`, remodelamos para `(B, T, D)` e aplicamos uma projeção linear final `(D, D)`. A projeção de saída permite ao modelo misturar as cabeças. Sem ela, as H cabeças só se recombinariam nas camadas seguintes e o bloco seria artificialmente restringido.

## Inspeção dos pesos de atenção

A lição expõe uma flag `return_weights=True` no forward pass. Quando ativada, o bloco retorna os pesos de atenção por cabeça, de formato `(B, H, T, T)`, junto com a saída. A demo imprime um mapa de calor dos pesos de uma cabeça em uma entrada curta, para que você veja a estrutura de triângulo causal e o foco de cada posição.

Em um modelo treinado, cabeças diferentes aprendem padrões diferentes. Algumas atendem ao token imediatamente anterior. Algumas atendem ao início da sequência. Algumas espalham a atenção quase uniformemente. O hook de inspeção é o ponto de entrada para esse trabalho de interpretabilidade.

## A demo de treinamento

A demo no final de `main.py` conecta o bloco de atenção a uma pequena cabeça de LM e treina tudo em uma tarefa de repetição. Cada linha da entrada é um único id aleatório replicado ao longo do contexto. O alvo é a entrada deslocada em uma posição, então o modelo deve aprender que o próximo token é igual ao anterior. A perda é a entropia cruzada. Com H=4, D=32, T=12 e um vocabulário de 64, a perda cai do nível aleatório (cerca de `log(64) ~ 4.16`) para bem abaixo de `1.0` em três épocas na CPU.

O objetivo da demo não é treinar um modelo útil. É confirmar que os gradientes fluem por cada peça do bloco e que as cabeças aprendem algo em um problema cuja resposta é óbvia.

## O que esta lição não faz

Ela não adiciona um bloco feed-forward. A camada transformer em um modelo real é atenção seguida de um MLP de duas camadas, com uma conexão residual e layer norm em torno de cada um. A próxima lição os adiciona.

Ela não implementa a codificação posicional rotary nem a AliBi. Ambas se aplicam no passo de projeção QKV do mesmo bloco, mas são uma unidade de ensino separada. O bloco como construído aqui é compatível com qualquer uma delas, bastando transformar Q e K antes do matmul.

Ela não implementa o KV cache para inferência. Fazer cache de keys e values entre forward passes é a otimização que torna rápida a decodificação autorregressiva. Ela muda o contrato de formato dos tensores K e V, mas não o de Q. Pertence à lição de inferência.

## Como ler o código

`main.py` define `MultiHeadSelfAttention`. A classe guarda duas camadas lineares e um buffer de máscara registrado. O forward pass projeta, remodela, calcula os scores, aplica a máscara, faz o softmax, pondera, remodela e projeta de novo. A demo no final constrói um modelo pequeno que envolve a atenção com embeddings de token e posicionais e uma cabeça de LM, treina-o em uma tarefa de cópia por três épocas e imprime a curva de perda e um mapa de calor de atenção por cabeça. Os testes em `code/tests/test_attention.py` fixam o contrato de formato, a propriedade de causalidade, a propriedade do softmax, a propriedade da divisão em cabeças e o fluxo de gradientes.

Execute a demo. Depois aumente `n_heads` de 4 para 8 (mantendo `d_model=32`, de modo que `d_head=4`) e observe o mapa de calor mudar.
