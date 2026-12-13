# O Perceptron

> O perceptron é o átomo das redes neurais. Abra-o e você encontrará pesos, um viés e uma decisão.

**Tipo:** Construção
**Linguagens:** Python, Julia, Rust
**Pré-requisitos:** Fase 1 (Intuição de Álgebra Linear)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Implementar um perceptron do zero em Python, incluindo a regra de atualização de pesos e a função de ativação degrau
- Explicar por que um único perceptron só consegue resolver problemas linearmente separáveis e demonstrar o caso de falha do XOR
- Construir um perceptron multicamadas compondo portas OR, NAND e AND para resolver o XOR
- Treinar uma rede de duas camadas com ativação sigmoide e backpropagation para aprender XOR automaticamente

## O problema

Você conhece vetores e produtos escalares. Você sabe que uma matriz transforma entradas em saídas. Mas como uma máquina *aprende* qual transformação usar?

O perceptron responde a isso. É a máquina de aprendizado mais simples possível: pega algumas entradas, multiplica por pesos, soma um viés e toma uma decisão binária. Depois ajusta. Só isso. Cada rede neural já construída é feita de camadas dessa ideia empilhadas juntas.

Entender o perceptron significa entender o que "aprender" realmente significa em código: ajustar números até que a saída corresponda à realidade.

## O conceito

### Um neurônio, uma decisão

Um perceptron recebe $n$ entradas, multiplica cada uma por um peso, soma tudo, adiciona um viés e passa o resultado por uma função de ativação.

```mermaid
graph LR
    x1["x1"] -- "w1" --> sum["Σ(wi*xi) + b"]
    x2["x2"] -- "w2" --> sum
    x3["x3"] -- "w3" --> sum
    bias["viés"] --> sum
    sum --> step["step(z)"]
    step --> out["saída (0 ou 1)"]
```

A função degrau é brutal: se a soma ponderada mais o viés for $\ge 0$, a saída é 1. Caso contrário, a saída é 0.

```math
\text{step}(z) = \begin{cases} 1 & \text{if } z \ge 0 \\ 0 & \text{if } z < 0 \end{cases}
```

Isso é um classificador linear. Os pesos e o viés definem uma reta (ou hiperplano em dimensões maiores) que divide o espaço de entrada em duas regiões.

### A fronteira de decisão

Para duas entradas, o perceptron traça uma reta no espaço 2D:

```
  x2
  ┤
  │  Classe 1       /
  │    (0)          /
  │                /
  │               / w1·x1 + w2·x2 + b = 0
  │              /
  │             /     Classe 2
  │            /        (1)
  ┼───────────/──────────── x1
```

Tudo de um lado da reta gera saída 0. Tudo do outro lado gera saída 1. O treinamento move essa reta até que ela separe corretamente as classes.

### A regra de aprendizado

A regra de aprendizado do perceptron é simples:

```
Para cada exemplo de treinamento (x, y_true):
    y_pred = predict(x)
    error = y_true - y_pred

    Para cada peso:
        w_i = w_i + learning_rate * error * x_i
    bias = bias + learning_rate * error
```

Se a previsão estiver correta, $\text{error} = 0$, nada muda. Se ele prevê 0 mas deveria ser 1, os pesos aumentam. Se prevê 1 mas deveria ser 0, os pesos diminuem. A taxa de aprendizado (*learning rate*) controla o tamanho de cada ajuste.

### O problema do XOR

É aqui que ele falha. Veja estas portas lógicas:

```
Porta AND:          Porta OR:           Porta XOR:
x1  x2  out         x1  x2  out         x1  x2  out
0   0   0           0   0   0           0   0   0
0   1   0           0   1   1           0   1   1
1   0   0           1   0   1           1   0   1
1   1   1           1   1   1           1   1   0
```

AND e OR são linearmente separáveis: você pode traçar uma única reta para separar os 0s dos 1s. XOR não é. Nenhuma reta única consegue separar [0,1] e [1,0] de [0,0] e [1,1].

```
AND (separável):        XOR (não separável):

  x2                      x2
  1 ┤  0     1            1 ┤  1     0
    │     /                 │
  0 ┤  0 / 0              0 ┤  0     1
    ┼──/──────── x1         ┼──────────── x1
     a reta funciona!      nenhuma reta única funciona!
```

Esse é um limite fundamental. Um único perceptron só consegue resolver problemas linearmente separáveis. Minsky e Papert provaram isso em 1969 e quase mataram a pesquisa em redes neurais por uma década.

A solução: empilhar perceptrons em camadas. Um perceptron multicamadas consegue resolver o XOR combinando duas decisões lineares em uma decisão não linear.

```figure
perceptron-boundary
```

## Construa na prática

### Passo 1: A classe Perceptron

```python
class Perceptron:
    def __init__(self, n_inputs, learning_rate=0.1):
        self.weights = [0.0] * n_inputs
        self.bias = 0.0
        self.lr = learning_rate

    def predict(self, inputs):
        total = sum(w * x for w, x in zip(self.weights, inputs))
        total += self.bias
        return 1 if total >= 0 else 0

    def train(self, training_data, epochs=100):
        for epoch in range(epochs):
            errors = 0
            for inputs, target in training_data:
                prediction = self.predict(inputs)
                error = target - prediction
                if error != 0:
                    errors += 1
                    for i in range(len(self.weights)):
                        self.weights[i] += self.lr * error * inputs[i]
                    self.bias += self.lr * error
            if errors == 0:
                print(f"Converged at epoch {epoch + 1}")
                return
        print(f"Did not converge after {epochs} epochs")
```

### Passo 2: Treinar nas portas lógicas

```python
and_data = [
    ([0, 0], 0),
    ([0, 1], 0),
    ([1, 0], 0),
    ([1, 1], 1),
]

or_data = [
    ([0, 0], 0),
    ([0, 1], 1),
    ([1, 0], 1),
    ([1, 1], 1),
]

not_data = [
    ([0], 1),
    ([1], 0),
]

print("=== AND Gate ===")
p_and = Perceptron(2)
p_and.train(and_data)
for inputs, _ in and_data:
    print(f"  {inputs} -> {p_and.predict(inputs)}")

print("\n=== OR Gate ===")
p_or = Perceptron(2)
p_or.train(or_data)
for inputs, _ in or_data:
    print(f"  {inputs} -> {p_or.predict(inputs)}")

print("\n=== NOT Gate ===")
p_not = Perceptron(1)
p_not.train(not_data)
for inputs, _ in not_data:
    print(f"  {inputs} -> {p_not.predict(inputs)}")
```

### Passo 3: Ver o XOR falhar

```python
xor_data = [
    ([0, 0], 0),
    ([0, 1], 1),
    ([1, 0], 1),
    ([1, 1], 0),
]

print("\n=== XOR Gate (single perceptron) ===")
p_xor = Perceptron(2)
p_xor.train(xor_data, epochs=1000)
for inputs, expected in xor_data:
    result = p_xor.predict(inputs)
    status = "OK" if result == expected else "WRONG"
    print(f"  {inputs} -> {result} (expected {expected}) {status}")
```

Ele nunca vai convergir. Essa é a prova concreta de que um único perceptron não consegue aprender XOR.

### Passo 4: Resolver XOR com duas camadas

O truque: $\text{XOR} = (x_1 \text{ OR } x_2) \text{ AND NOT } (x_1 \text{ AND } x_2)$. Combine três perceptrons:

```mermaid
graph LR
    x1["x1"] --> OR["Neurônio OR"]
    x1 --> NAND["Neurônio NAND"]
    x2["x2"] --> OR
    x2 --> NAND
    OR --> AND["Neurônio AND"]
    NAND --> AND
    AND --> out["saída"]
```

```python
def xor_network(x1, x2):
    or_neuron = Perceptron(2)
    or_neuron.weights = [1.0, 1.0]
    or_neuron.bias = -0.5

    nand_neuron = Perceptron(2)
    nand_neuron.weights = [-1.0, -1.0]
    nand_neuron.bias = 1.5

    and_neuron = Perceptron(2)
    and_neuron.weights = [1.0, 1.0]
    and_neuron.bias = -1.5

    hidden1 = or_neuron.predict([x1, x2])
    hidden2 = nand_neuron.predict([x1, x2])
    output = and_neuron.predict([hidden1, hidden2])
    return output


print("\n=== XOR Gate (multi-layer network) ===")
for inputs, expected in xor_data:
    result = xor_network(inputs[0], inputs[1])
    print(f"  {inputs} -> {result} (expected {expected})")
```

Todos os quatro casos corretos. Empilhar perceptrons em camadas cria fronteiras de decisão que nenhum perceptron isolado consegue produzir.

### Passo 5: Treinar uma rede de duas camadas

O Passo 4 definiu os pesos manualmente. Isso funciona para o XOR, mas não para problemas reais onde você não sabe os pesos corretos de antemão. A solução: substituir a função degrau pela sigmoide e aprender os pesos automaticamente via backpropagation.

```python
class TwoLayerNetwork:
    def __init__(self, learning_rate=0.5):
        import random
        random.seed(0)
        self.w_hidden = [[random.uniform(-1, 1), random.uniform(-1, 1)] for _ in range(2)]
        self.b_hidden = [random.uniform(-1, 1), random.uniform(-1, 1)]
        self.w_output = [random.uniform(-1, 1), random.uniform(-1, 1)]
        self.b_output = random.uniform(-1, 1)
        self.lr = learning_rate

    def sigmoid(self, x):
        import math
        x = max(-500, min(500, x))
        return 1.0 / (1.0 + math.exp(-x))

    def forward(self, inputs):
        self.inputs = inputs
        self.hidden_outputs = []
        for i in range(2):
            z = sum(w * x for w, x in zip(self.w_hidden[i], inputs)) + self.b_hidden[i]
            self.hidden_outputs.append(self.sigmoid(z))
        z_out = sum(w * h for w, h in zip(self.w_output, self.hidden_outputs)) + self.b_output
        self.output = self.sigmoid(z_out)
        return self.output

    def train(self, training_data, epochs=10000):
        for epoch in range(epochs):
            total_error = 0
            for inputs, target in training_data:
                output = self.forward(inputs)
                error = target - output
                total_error += error ** 2

                d_output = error * output * (1 - output)

                saved_w_output = self.w_output[:]
                hidden_deltas = []
                for i in range(2):
                    h = self.hidden_outputs[i]
                    hd = d_output * saved_w_output[i] * h * (1 - h)
                    hidden_deltas.append(hd)

                for i in range(2):
                    self.w_output[i] += self.lr * d_output * self.hidden_outputs[i]
                self.b_output += self.lr * d_output

                for i in range(2):
                    for j in range(len(inputs)):
                        self.w_hidden[i][j] += self.lr * hidden_deltas[i] * inputs[j]
                    self.b_hidden[i] += self.lr * hidden_deltas[i]
```

```python
net = TwoLayerNetwork(learning_rate=2.0)
net.train(xor_data, epochs=10000)
for inputs, expected in xor_data:
    result = net.forward(inputs)
    predicted = 1 if result >= 0.5 else 0
    print(f"  {inputs} -> {result:.4f} (rounded: {predicted}, expected {expected})")
```

Duas diferenças principais em relação ao Passo 4. Primeiro, a sigmoide substitui a função degrau -- ela é suave, então existem gradientes. Segundo, o método `train` propaga o erro para trás da saída até a camada oculta, ajustando cada peso proporcionalmente à sua contribuição para o erro. Isso é backpropagation em 20 linhas.

Essa é a ponte para a Lição 03. A matemática por trás de `d_output` e `hidden_deltas` é a regra da cadeia aplicada ao grafo da rede. Vamos derivá-la formalmente lá.

## Use na prática

Tudo o que você acabou de construir do zero existe em uma única importação:

```python
from sklearn.linear_model import Perceptron as SkPerceptron
import numpy as np

X = np.array([[0,0],[0,1],[1,0],[1,1]])
y = np.array([0, 0, 0, 1])

clf = SkPerceptron(max_iter=100, tol=1e-3)
clf.fit(X, y)
print([clf.predict([x])[0] for x in X])
```

Cinco linhas. Sua classe `Perceptron` de 30 linhas faz a mesma coisa. A versão do sklearn adiciona verificações de convergência, múltiplas funções de perda e suporte a entradas esparsas -- mas o loop central é idêntico: soma ponderada, função degrau, atualização de pesos no erro.

A diferença real aparece em escala. O que muda em redes de produção:

- A função degrau vira sigmoide, ReLU ou outras ativações suaves
- Os pesos são aprendidos automaticamente via backpropagation (Lição 03)
- As camadas ficam mais profundas: 3, 10, 100+ camadas
- O mesmo princípio vale: cada camada cria novas features a partir das saídas da camada anterior

Um único perceptron só consegue traçar linhas retas. Empilhe-os, e você poderá desenhar qualquer forma.

## Entregue

Esta lição produz:
- `outputs/skill-perceptron.md` - uma skill cobrindo quando arquiteturas de camada única vs. multicamadas são necessárias

## Exercícios

1. Treine um perceptron em uma porta NAND (a porta universal - qualquer circuito lógico pode ser construído a partir de NAND). Verifique se seus pesos e viés formam uma fronteira de decisão válida.
2. Modifique a classe Perceptron para rastrear a fronteira de decisão ($w_1 x_1 + w_2 x_2 + b = 0$) a cada época. Imprima como a reta se desloca durante o treinamento na porta AND.
3. Construa um perceptron de 3 entradas que gera saída 1 apenas quando pelo menos 2 das 3 entradas são 1 (uma função de voto da maioria). Isso é linearmente separável? Por quê?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|------|------------------------|---------------------------|
| Perceptron | "Um neurônio falso" | Um classificador linear: produto escalar de entradas e pesos, mais viés, passando por uma função degrau |
| Peso (Weight) | "O quão importante uma entrada é" | Um multiplicador que escala a contribuição de cada entrada para a decisão |
| Viés (Bias) | "O limiar" | Uma constante que desloca a fronteira de decisão, permitindo que o perceptron dispare mesmo com entradas zero |
| Função de ativação | "A coisa que esmaga valores" | Uma função aplicada após a soma ponderada - função degrau para perceptrons, sigmoide/ReLU para redes modernas |
| Linearmente separável | "Dá para traçar uma linha entre eles" | Um conjunto de dados onde um único hiperplano consegue separar perfeitamente as classes |
| Problema do XOR | "O que perceptrons não conseguem fazer" | Prova de que redes de camada única não conseguem aprender funções não linearmente separáveis |
| Fronteira de decisão | "Onde o classificador muda" | O hiperplano $w \cdot x + b = 0$ que divide o espaço de entrada em duas classes |
| Perceptron multicamadas | "Uma rede neural de verdade" | Perceptrons empilhados em camadas, onde a saída de cada camada alimenta a entrada da próxima |

## Leitura adicional

- Frank Rosenblatt, "The Perceptron: A Probabilistic Model for Information Storage and Organization in the Brain" (1958) -- o artigo original que começou tudo
- Minsky & Papert, "Perceptrons" (1969) -- o livro que provou que o XOR era insolúvel por redes de camada única e matou a pesquisa em perceptrons por uma década
- Michael Nielsen, "Neural Networks and Deep Learning", Capítulo 1 (http://neuralnetworksanddeeplearning.com/) -- gratuito online, melhor explicação visual de como perceptrons se compõem em redes
