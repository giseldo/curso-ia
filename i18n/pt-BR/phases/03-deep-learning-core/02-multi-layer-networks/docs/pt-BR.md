# Redes Multicamadas e Forward Pass

> Um neurônio traça uma linha. Empilhe-os, e você pode desenhar qualquer coisa.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 01 (Fundamentos Matemáticos), Lição 03.01 (O Perceptron)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Construir uma rede multicamadas do zero com classes Layer e Network que executam um forward pass completo
- Rastrear dimensões de matrizes através de cada camada de uma rede e identificar incompatibilidades de formato (*shape mismatches*)
- Explicar como empilhar ativações não lineares permite que uma rede aprenda fronteiras de decisão curvas
- Resolver o problema do XOR usando uma arquitetura 2-2-1 com pesos de sigmoide ajustados manualmente

## O problema

Um único neurônio é um desenhista de linhas. Só isso. Uma linha reta através dos seus dados. Todo problema real em IA -- reconhecimento de imagens, compreensão de linguagem, jogar Go -- exige curvas. Empilhar neurônios em camadas é como você obtém curvas.

Em 1969, Minsky e Papert provaram que essa limitação era fatal: uma rede de camada única não consegue aprender XOR. Não é "tem dificuldade para aprender" -- matematicamente não consegue. A tabela verdade do XOR coloca [0,1] e [1,0] de um lado, e [0,0] e [1,1] do outro. Nenhuma linha única os separa.

Isso matou o financiamento de redes neurais por mais de uma década. A solução era óbvia em retrospecto: pare de usar uma camada. Empilhe neurônios em camadas. Deixe a primeira camada esculpir o espaço de entrada em novas features, e deixe a segunda camada combinar essas features em decisões que nenhuma linha única poderia tomar.

Essa pilha é a rede multicamadas. É a base de todo modelo de deep learning em produção hoje. O *forward pass* -- dados fluindo da entrada através das camadas ocultas até a saída -- é a primeira coisa que você precisa construir antes que qualquer outra coisa funcione.

## O conceito

### Camadas: Entrada, Oculta, Saída

Uma rede multicamadas tem três tipos de camadas:

**Camada de entrada (Input layer)** -- não é exatamente uma camada. Ela guarda seus dados brutos. Duas features significam dois nós de entrada. Nenhuma computação acontece aqui.

**Camadas ocultas (Hidden layers)** -- onde o trabalho acontece. Cada neurônio recebe todas as saídas da camada anterior, aplica pesos e um viés, e depois passa o resultado por uma função de ativação. "Oculta" porque você nunca vê esses valores diretamente nos dados de treinamento.

**Camada de saída (Output layer)** -- a resposta final. Para classificação binária, um neurônio com sigmoide. Para multiclasse, um neurônio por classe.

```mermaid
graph LR
    subgraph Input["Camada de Entrada"]
        x1["x1"]
        x2["x2"]
    end
    subgraph Hidden["Camada Oculta (3 neurônios)"]
        h1["h1"]
        h2["h2"]
        h3["h3"]
    end
    subgraph Output["Camada de Saída"]
        y["y"]
    end
    x1 --> h1
    x1 --> h2
    x1 --> h3
    x2 --> h1
    x2 --> h2
    x2 --> h3
    h1 --> y
    h2 --> y
    h3 --> y
```

Esta é uma rede 2-3-1. Duas entradas, três neurônios ocultos, uma saída. Cada conexão carrega um peso. Cada neurônio (exceto o de entrada) carrega um viés.

Cada camada produz um vetor de números chamado *hidden state* (estado oculto). Para texto, os estados ocultos aumentam a dimensionalidade -- codificando uma palavra como 768 números para capturar significado semântico. Para imagens, eles reduzem a dimensionalidade -- comprimindo milhões de pixels em uma representação gerenciável. O estado oculto é onde o aprendizado vive.

### Neurônios e Ativações

Cada neurônio faz três coisas:

1. Multiplica cada entrada pelo seu peso correspondente
2. Soma todos os produtos e adiciona um viés
3. Passa a soma por uma função de ativação

Por enquanto, a ativação é a sigmoide:

```math
\text{sigmoid}(z) = \frac{1}{1 + e^{-z}}
```

A sigmoide esmaga qualquer número para o intervalo (0, 1). Entradas positivas grandes empurram para 1. Entradas negativas grandes empurram para 0. Zero mapeia para 0.5. Essa curva suave é o que torna o aprendizado possível -- ao contrário do degrau rígido do perceptron, a sigmoide tem um gradiente em toda parte.

### Forward Pass: Como os dados fluem

O *forward pass* empurra os dados de entrada através da rede, camada por camada, até chegar à saída. Nenhum aprendizado acontece durante o forward pass. É computação pura: multiplicar, somar, ativar, repetir.

```mermaid
graph TD
    X["Entrada: [x1, x2]"] --> WH["Multiplicar pela Matriz de Pesos W1 (2x3)"]
    WH --> BH["Somar Vetor de Viés b1 (3,)"]
    BH --> AH["Aplicar sigmoide em cada elemento"]
    AH --> H["Saída Oculta: [h1, h2, h3]"]
    H --> WO["Multiplicar pela Matriz de Pesos W2 (3x1)"]
    WO --> BO["Somar Vetor de Viés b2 (1,)"]
    BO --> AO["Aplicar sigmoide"]
    AO --> Y["Saída: y"]
```

Em cada camada, três operações acontecem em sequência:

```math
\begin{aligned}
z &= W \cdot \text{input} + b \quad \text{(linear transformation)} \\
a &= \text{sigmoid}(z) \quad \text{(activation)}
\end{aligned}
```

A saída de uma camada se torna a entrada da próxima. Esse é o forward pass inteiro.

### Dimensões de matrizes

Rastrear dimensões é a habilidade de depuração mais importante em deep learning. Aqui está a rede 2-3-1:

| Passo | Operação | Dimensões | Formato Resultante |
|-------|----------|-----------|-------------------|
| Entrada | $x$ | -- | (2,) |
| Linear oculta | $W_1 x + b_1$ | $W_1$: (3, 2), $b_1$: (3,) | (3,) |
| Ativação oculta | $\text{sigmoid}(z_1)$ | -- | (3,) |
| Linear de saída | $W_2 h + b_2$ | $W_2$: (1, 3), $b_2$: (1,) | (1,) |
| Ativação de saída | $\text{sigmoid}(z_2)$ | -- | (1,) |

A regra: a matriz de pesos $W$ na camada $k$ tem formato `(neurons_in_layer_k, neurons_in_layer_k_minus_1)`. As linhas correspondem à camada atual. As colunas correspondem à camada anterior. Se os formatos não se alinharem, você tem um bug.

### Teorema da Aproximação Universal

Em 1989, George Cybenko provou algo notável: uma rede neural com uma única camada oculta e neurônios suficientes pode aproximar qualquer função contínua com qualquer precisão desejada.

Isso não significa que uma camada oculta seja sempre a melhor opção. Significa que a arquitetura é teoricamente capaz. Na prática, redes mais profundas (mais camadas, menos neurônios por camada) aprendem as mesmas funções com muito menos parâmetros totais do que redes rasas e largas. É por isso que o deep learning funciona.

A intuição: cada neurônio na camada oculta aprende uma "saliência" ou feature. Saliências suficientes posicionadas nos lugares certos podem aproximar qualquer curva suave. Mais neurônios, mais saliências, melhor aproximação.

```mermaid
graph LR
    subgraph FewNeurons["4 Neurônios Ocultos"]
        A["Aproximação grosseira"]
    end
    subgraph MoreNeurons["16 Neurônios Ocultos"]
        B["Aproximação próxima"]
    end
    subgraph ManyNeurons["64 Neurônios Ocultos"]
        C["Ajuste quase perfeito"]
    end
    FewNeurons --> MoreNeurons --> ManyNeurons
```

### Composabilidade

Redes neurais são composáveis. Você pode empilhá-las, encadeá-las, executá-las em paralelo. Um modelo Whisper usa uma rede codificadora (*encoder*) para processar áudio e uma rede decodificadora (*decoder*) separada para gerar texto. LLMs modernos são *decoder-only*. BERT é *encoder-only*. T5 é *encoder-decoder*. A escolha da arquitetura define o que o modelo pode fazer.

```figure
mlp-forward
```

## Construa na prática

Python puro. Sem numpy. Toda operação matricial escrita do zero.

### Passo 1: Ativação Sigmoide

```python
import math

def sigmoid(x):
    x = max(-500.0, min(500.0, x))
    return 1.0 / (1.0 + math.exp(-x))
```

O corte (*clamp*) para [-500, 500] evita *overflow*. `math.exp(500)` é grande, mas finito. `math.exp(1000)` é infinito.

### Passo 2: Classe Layer

A operação mais importante em todo o deep learning é a multiplicação de matrizes. Cada camada, cada cabeça de atenção, cada forward pass -- é multiplicação de matrizes (*matmul*) do início ao fim. Uma camada linear pega um vetor de entrada, multiplica por uma matriz de pesos e soma um vetor de viés: $y = Wx + b$. Essa única equação é 90% da computação em uma rede neural.

Uma camada guarda uma matriz de pesos e um vetor de viés. Seu método `forward` recebe um vetor de entrada e retorna a saída ativada.

```python
class Layer:
    def __init__(self, n_inputs, n_neurons, weights=None, biases=None):
        if weights is not None:
            self.weights = weights
        else:
            import random
            self.weights = [
                [random.uniform(-1, 1) for _ in range(n_inputs)]
                for _ in range(n_neurons)
            ]
        if biases is not None:
            self.biases = biases
        else:
            self.biases = [0.0] * n_neurons

    def forward(self, inputs):
        self.last_input = inputs
        self.last_output = []
        for neuron_idx in range(len(self.weights)):
            z = sum(
                w * x for w, x in zip(self.weights[neuron_idx], inputs)
            )
            z += self.biases[neuron_idx]
            self.last_output.append(sigmoid(z))
        return self.last_output
```

A matriz de pesos tem formato `(n_neurons, n_inputs)`. Cada linha representa os pesos de um neurônio para todas as entradas. O método `forward` percorre os neurônios, calcula a soma ponderada mais o viés, aplica a sigmoide e coleta os resultados.

### Passo 3: Classe Network

Uma rede é uma lista de camadas. O forward pass as encadeia: a saída da camada $k$ alimenta a camada $k+1$.

```python
class Network:
    def __init__(self, layers):
        self.layers = layers

    def forward(self, inputs):
        current = inputs
        for layer in self.layers:
            current = layer.forward(current)
        return current
```

Esse é o forward pass inteiro. Quatro linhas de lógica. Dados entram, fluem por todas as camadas e saem do outro lado.

### Passo 4: XOR com pesos ajustados manualmente

Na Lição 01, resolvemos o XOR combinando perceptrons OR, NAND e AND. Agora faça a mesma coisa com nossas classes `Layer` e `Network`. A arquitetura 2-2-1: duas entradas, dois neurônios ocultos, uma saída.

```python
hidden = Layer(
    n_inputs=2,
    n_neurons=2,
    weights=[[20.0, 20.0], [-20.0, -20.0]],
    biases=[-10.0, 30.0],
)

output = Layer(
    n_inputs=2,
    n_neurons=1,
    weights=[[20.0, 20.0]],
    biases=[-30.0],
)

xor_net = Network([hidden, output])

xor_data = [
    ([0, 0], 0),
    ([0, 1], 1),
    ([1, 0], 1),
    ([1, 1], 0),
]

for inputs, expected in xor_data:
    result = xor_net.forward(inputs)
    predicted = 1 if result[0] >= 0.5 else 0
    print(f"  {inputs} -> {result[0]:.6f} (rounded: {predicted}, expected: {expected})")
```

Os pesos grandes (20, -20) fazem a sigmoide agir como uma função degrau. O primeiro neurônio oculto aproxima OR. O segundo aproxima NAND. O neurônio de saída os combina em AND, o que resulta em XOR.

### Passo 5: Classificação de Círculo

Um problema mais difícil: classificar pontos 2D como dentro ou fora de um círculo de raio 0.5 centrado na origem. Isso exige uma fronteira de decisão curva -- impossível para um único perceptron.

```python
import random
import math

random.seed(42)

data = []
for _ in range(200):
    x = random.uniform(-1, 1)
    y = random.uniform(-1, 1)
    label = 1 if (x * x + y * y) < 0.25 else 0
    data.append(([x, y], label))

circle_net = Network([
    Layer(n_inputs=2, n_neurons=8),
    Layer(n_inputs=8, n_neurons=1),
])
```

Com pesos aleatórios, a rede não classificará bem. Mas o forward pass ainda funciona. Esse é o ponto -- o forward pass é apenas computação. Aprender os pesos certos é backpropagation, que vem na Lição 03.

```python
correct = 0
for inputs, expected in data:
    result = circle_net.forward(inputs)
    predicted = 1 if result[0] >= 0.5 else 0
    if predicted == expected:
        correct += 1

print(f"Accuracy with random weights: {correct}/{len(data)} ({100*correct/len(data):.1f}%)")
```

Pesos aleatórios dão uma acurácia baixa -- frequentemente pior do que chutar a classe majoritária. Após o treinamento (Lição 03), essa mesma arquitetura com 8 neurônios ocultos desenhará uma fronteira curva que separa o interior do exterior.

## Use na prática

O PyTorch faz tudo acima em quatro linhas:

```python
import torch
import torch.nn as nn

model = nn.Sequential(
    nn.Linear(2, 8),
    nn.Sigmoid(),
    nn.Linear(8, 1),
    nn.Sigmoid(),
)

x = torch.tensor([[0.0, 0.0], [0.0, 1.0], [1.0, 0.0], [1.0, 1.0]])
output = model(x)
print(output)
```

`nn.Linear(2, 8)` é a sua classe `Layer`: matriz de pesos de formato `(8, 2)`, vetor de viés de formato `(8,)`. `nn.Sigmoid()` é a sua função sigmoide aplicada elemento a elemento. `nn.Sequential` é a sua classe `Network`: encadeia camadas em ordem.

A diferença é velocidade e escala. O PyTorch roda em GPUs, lida com lotes (*batches*) de milhões de amostras e calcula gradientes automaticamente para backpropagation. Mas a lógica do forward pass é idêntica ao que você acabou de construir do zero.

## Entregue

Esta lição produz um prompt reutilizável para projetar arquiteturas de redes:

- `outputs/prompt-network-architect.md`

Use-o quando precisar decidir quantas camadas, quantos neurônios por camada e quais funções de ativação usar para um determinado problema.

## Exercícios

1. Construa uma rede 2-4-2-1 (duas camadas ocultas) e execute o forward pass nos dados do XOR com pesos aleatórios. Imprima as saídas intermediárias das camadas ocultas para ver como a representação se transforma em cada camada.

2. Altere o tamanho da camada oculta no classificador de círculo de 8 para 2, e depois para 32. Execute o forward pass com pesos aleatórios de cada vez. O número de neurônios ocultos muda o intervalo ou a distribuição das saídas? Por quê?

3. Implemente um método `count_parameters` na classe `Network` que retorna o número total de pesos e vieses treináveis. Teste-o em uma rede 784-256-128-10 (a arquitetura clássica do MNIST). Quantos parâmetros ela tem?

4. Construa um forward pass para uma rede 3-4-4-2. Alimente-a com valores de cores RGB (normalizados entre 0 e 1) e observe as duas saídas. Essa é a arquitetura para um classificador simples de cores com duas classes.

5. Substitua a sigmoide por uma função "degrau com vazamento" (*leaky step*): retorne `0.01 * z` se `z < 0`, senão `1.0`. Execute o forward pass no XOR com os mesmos pesos ajustados manualmente do Passo 4. Ainda funciona? Por que a sigmoide suave é preferida em vez de cortes rígidos?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Forward pass | "Rodar o modelo" | Empurrar a entrada através de cada camada -- multiplicar por pesos, somar viés, ativar -- para produzir uma saída |
| Camada oculta (Hidden layer) | "A parte do meio" | Qualquer camada entre a entrada e a saída cujos valores não são diretamente observados nos dados |
| Rede multicamadas | "Uma rede neural profunda" | Camadas de neurônios empilhadas sequencialmente, onde a saída de cada camada alimenta a entrada da próxima |
| Função de ativação | "A não linearidade" | Uma função aplicada após a transformação linear que introduz curvas na fronteira de decisão |
| Sigmoide | "A curva em S" | $\sigma(z) = 1/(1+e^{-z})$, esmaga qualquer número real para (0,1), suave e diferenciável em toda parte |
| Matriz de pesos | "Os parâmetros" | Uma matriz $W$ de formato `(neurônios_camada_atual, neurônios_camada_anterior)` contendo forças de conexão aprendíveis |
| Vetor de viés (Bias vector) | "O deslocamento" | Um vetor somado após a multiplicação matricial que permite aos neurônios ativarem mesmo quando todas as entradas são zero |
| Aproximação universal | "Redes neurais podem aprender qualquer coisa" | Uma única camada oculta com neurônios suficientes pode aproximar qualquer função contínua -- mas "suficientes" pode significar bilhões |
| Transformação linear | "O passo de multiplicação matricial" | $z = W x + b$, a computação antes da ativação, que mapeia entradas para um novo espaço |
| Fronteira de decisão | "Onde o classificador muda" | A superfície no espaço de entrada onde a saída da rede cruza o limiar de classificação |

## Leitura adicional

- Michael Nielsen, "Neural Networks and Deep Learning", Capítulos 1-2 (http://neuralnetworksanddeeplearning.com/) -- a explicação gratuita mais clara sobre forward passes e estrutura de redes, com visualizações interativas
- Cybenko, "Approximation by Superpositions of a Sigmoidal Function" (1989) -- o artigo original do teorema da aproximação universal, surpreendentemente legível
- 3Blue1Brown, "But what is a neural network?" (https://www.youtube.com/watch?v=aircAruvnKk) -- guia visual de 20 minutos sobre camadas, pesos e forward passes que constrói o modelo mental correto
- Goodfellow, Bengio, Courville, "Deep Learning", Capítulo 6 (https://www.deeplearningbook.org/) -- a referência padrão para redes multicamadas, gratuita online
