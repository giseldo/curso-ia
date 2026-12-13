# Backpropagation do Zero

> Backpropagation é o algoritmo que torna o aprendizado possível. Sem ele, redes neurais são apenas geradores caros de números aleatórios.

**Tipo:** Construção
**Linguagens:** Python, Julia, Rust
**Pré-requisitos:** Lição 03.02 (Redes Multicamadas)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Implementar um motor de autograd baseado em `Value` que constrói um grafo computacional e calcula gradientes via ordenação topológica
- Derivar o backward pass para adição, multiplicação e sigmoide usando a regra da cadeia
- Treinar uma rede multicamadas no XOR e na classificação de círculo usando apenas seu motor de backpropagation feito do zero
- Identificar o problema do gradiente que desaparece (*vanishing gradient*) em redes sigmoide profundas e explicar por que os gradientes encolhem exponencialmente

## O problema

Sua rede tem uma única camada oculta com 768 entradas e 3072 saídas. São 2.359.296 pesos. Ela fez uma previsão errada. Quais pesos causaram o erro? Testar cada peso individualmente significa 2,3 milhões de forward passes. O *backpropagation* calcula todos os 2,3 milhões de gradientes em um único backward pass. Isso não é uma otimização. É a diferença entre treinável e impossível.

A abordagem ingênua: pegue um peso, dê um pequeno empurrão nele, rode o forward pass novamente, meça se a perda subiu ou desceu. Isso dá o gradiente para aquele peso. Agora faça isso para cada peso na rede. Multiplique por milhares de passos de treinamento e milhões de pontos de dados. Você precisaria de tempo geológico para treinar qualquer coisa útil.

O backpropagation resolve isso. Um forward pass, um backward pass, todos os gradientes calculados. O truque é a regra da cadeia do cálculo, aplicada sistematicamente a um grafo computacional. Esse é o algoritmo que tornou o deep learning prático. Sem ele, ainda estaríamos presos a problemas de brinquedo.

## O conceito

### A regra da cadeia, aplicada a redes

Você viu a regra da cadeia na Fase 01, Lição 05. Recapitulação rápida: se $y = f(g(x))$, então $\frac{dy}{dx} = f'(g(x)) \cdot g'(x)$. Você multiplica derivadas ao longo da cadeia.

Em uma rede neural, a "cadeia" é a sequência de operações da entrada até a perda (*loss*). Cada camada aplica pesos, soma vieses e passa por uma ativação. A função de perda compara a saída final com o alvo (*target*). O backpropagation percorre essa cadeia para trás, calculando como cada operação contribuiu para o erro.

### Grafos computacionais

Cada forward pass constrói um grafo. Cada nó é uma operação (multiplicar, somar, sigmoide). Cada aresta carrega um valor para frente e um gradiente para trás.

```mermaid
graph LR
    x["x"] --> mul["*"]
    w["w"] --> mul
    mul -- "z1 = w*x" --> add["+"]
    b["b"] --> add
    add -- "z2 = z1 + b" --> sig["sigmoid"]
    sig -- "a = sigmoid(z2)" --> loss["Loss"]
    y["alvo"] --> loss
```

Forward pass: os valores fluem da esquerda para a direita. $x$ e $w$ produzem $z_1 = w x$. Soma-se $b$ para obter $z_2$. A sigmoide dá a ativação $a$. Compara-se $a$ com o alvo $y$ usando a função de perda.

Backward pass: os gradientes fluem da direita para a esquerda. Comece com $\partial L/\partial a$ (como a perda muda com a ativação). Multiplique por $\partial a/\partial z_2$ (derivada da sigmoide). Isso dá $\partial L/\partial z_2$. Divida em $\partial L/\partial b$ (que é igual a $\partial L/\partial z_2$, já que $z_2 = z_1 + b$) e $\partial L/\partial z_1$. Então $\partial L/\partial w = \partial L/\partial z_1 \cdot x$ e $\partial L/\partial x = \partial L/\partial z_1 \cdot w$.

Cada nó no grafo tem um trabalho durante o backward pass: pegar o gradiente que vem de cima, multiplicar pela sua derivada local e passar para baixo.

### Forward vs Backward

```mermaid
graph TB
    subgraph Forward["Forward Pass"]
        direction LR
        f1["Entrada x"] --> f2["z = Wx + b"]
        f2 --> f3["a = sigmoid(z)"]
        f3 --> f4["Loss = (a - y)^2"]
    end
    subgraph Backward["Backward Pass"]
        direction RL
        b4["dL/dL = 1"] --> b3["dL/da = 2(a-y)"]
        b3 --> b2["dL/dz = dL/da * a(1-a)"]
        b2 --> b1["dL/dW = dL/dz * x\ndL/db = dL/dz"]
    end
    Forward --> Backward
```

O forward pass armazena todo valor intermediário: `z`, `a`, as entradas de cada camada. O backward pass precisa desses valores armazenados para calcular gradientes. Esse é o compromisso entre memória e computação no coração do backprop. Você troca memória (armazenar ativações) por velocidade (uma passagem em vez de milhões).

### Fluxo de gradiente através de uma rede

Para uma rede de 3 camadas, os gradientes se encadeiam através de cada camada:

```mermaid
graph RL
    L["Loss"] -- "dL/da3" --> L3["Camada 3\na3 = sigmoid(z3)"]
    L3 -- "dL/dz3 = dL/da3 * sigmoid'(z3)" --> L2["Camada 2\na2 = sigmoid(z2)"]
    L2 -- "dL/dz2 = dL/da2 * sigmoid'(z2)" --> L1["Camada 1\na1 = sigmoid(z1)"]
    L1 -- "dL/dz1 = dL/da1 * sigmoid'(z1)" --> I["Entrada"]
```

Em cada camada, o gradiente é multiplicado pela derivada da sigmoide. A derivada da sigmoide é $a(1 - a)$, cujo valor máximo é 0.25 (quando $a = 0.5$). Com três camadas de profundidade, o gradiente foi multiplicado por no máximo $0.25^3 = 0.0156$. Com dez camadas de profundidade: $0.25^{10} = 0.000001$.

### Gradientes que desaparecem (Vanishing Gradients)

Esse é o problema do *vanishing gradient*. A sigmoide esmaga sua saída entre 0 e 1. Sua derivada é sempre menor que 0.25. Empilhe camadas sigmoide suficientes e os gradientes encolhem até quase zero. As camadas iniciais mal aprendem porque recebem gradientes próximos de zero.

```
sigmoid(z):     Intervalo de saída [0, 1]
sigmoid'(z):    Valor máximo 0.25 (em z = 0)

Após 5 camadas:   gradiente * 0.25^5 = 0.001x original
Após 10 camadas:  gradiente * 0.25^10 = 0.000001x original
```

É por isso que redes sigmoide profundas são quase impossíveis de treinar. A solução -- ReLU e suas variantes -- é o assunto da Lição 04. Por enquanto, entenda que o backprop funciona perfeitamente. O problema é aquilo através do qual ele está passando.

### Derivando gradientes para uma rede de 2 camadas

Matemática concreta para uma rede com entrada $x$, camada oculta com sigmoide, camada de saída com sigmoide e perda MSE.

Forward pass:

```math
\begin{aligned}
z_1 &= W_1 x + b_1 \\
a_1 &= \text{sigmoid}(z_1) \\
z_2 &= W_2 a_1 + b_2 \\
a_2 &= \text{sigmoid}(z_2) \\
L &= (a_2 - y)^2
\end{aligned}
```

Backward pass (aplicando a regra da cadeia passo a passo):

```math
\begin{aligned}
\frac{\partial L}{\partial a_2} &= 2(a_2 - y) \\
\frac{\partial a_2}{\partial z_2} &= a_2 (1 - a_2) \\
\frac{\partial L}{\partial z_2} &= \frac{\partial L}{\partial a_2} \cdot \frac{\partial a_2}{\partial z_2} = 2(a_2 - y) \cdot a_2 (1 - a_2) \\[6pt]
\frac{\partial L}{\partial W_2} &= \frac{\partial L}{\partial z_2} \cdot a_1 \\
\frac{\partial L}{\partial b_2} &= \frac{\partial L}{\partial z_2} \\[6pt]
\frac{\partial L}{\partial a_1} &= \frac{\partial L}{\partial z_2} \cdot W_2 \\
\frac{\partial a_1}{\partial z_1} &= a_1 (1 - a_1) \\
\frac{\partial L}{\partial z_1} &= \frac{\partial L}{\partial a_1} \cdot \frac{\partial a_1}{\partial z_1} \\[6pt]
\frac{\partial L}{\partial W_1} &= \frac{\partial L}{\partial z_1} \cdot x \\
\frac{\partial L}{\partial b_1} &= \frac{\partial L}{\partial z_1}
\end{aligned}
```

Cada gradiente é um produto de derivadas locais rastreadas de volta a partir da perda. Isso é tudo o que o backpropagation é.

```figure
backprop-vanishing
```

## Construa na prática

### Passo 1: O nó Value

Cada número em nossa computação se torna um `Value`. Ele armazena seu dado, seu gradiente e como foi criado (para saber como calcular gradientes para trás).

```python
class Value:
    def __init__(self, data, children=(), op=''):
        self.data = data
        self.grad = 0.0
        self._backward = lambda: None
        self._children = set(children)
        self._op = op

    def __repr__(self):
        return f"Value(data={self.data:.4f}, grad={self.grad:.4f})"
```

Nenhum gradiente ainda (0.0). Nenhuma função backward ainda (no-op). O `_children` rastreia quais `Value`s produziram este, para que possamos fazer a ordenação topológica do grafo depois.

### Passo 2: Operações com funções Backward

Cada operação cria um novo `Value` e define como os gradientes fluem para trás através dela.

```python
def __add__(self, other):
    other = other if isinstance(other, Value) else Value(other)
    out = Value(self.data + other.data, (self, other), '+')

    def _backward():
        self.grad += out.grad
        other.grad += out.grad

    out._backward = _backward
    return out

def __mul__(self, other):
    other = other if isinstance(other, Value) else Value(other)
    out = Value(self.data * other.data, (self, other), '*')

    def _backward():
        self.grad += other.data * out.grad
        other.grad += self.data * out.grad

    out._backward = _backward
    return out
```

Para adição: $\partial(a+b)/\partial a = 1$, $\partial(a+b)/\partial b = 1$. Então ambas as entradas recebem diretamente o gradiente da saída.

Para multiplicação: $\partial(ab)/\partial a = b$, $\partial(ab)/\partial b = a$. Cada entrada recebe o valor da outra vezes o gradiente da saída.

O `+=` é crítico. Um `Value` pode ser usado em múltiplas operações. Seu gradiente é a soma dos gradientes de todos os caminhos.

### Passo 3: Sigmoide e Perda

```python
import math

def sigmoid(self):
    x = self.data
    x = max(-500, min(500, x))
    s = 1.0 / (1.0 + math.exp(-x))
    out = Value(s, (self,), 'sigmoid')

    def _backward():
        self.grad += (s * (1 - s)) * out.grad

    out._backward = _backward
    return out
```

Derivada da sigmoide: $\text{sigmoid}(x) \cdot (1 - \text{sigmoid}(x))$. Calculamos $\text{sigmoid}(x) = s$ durante o forward pass. Reutilize-o. Sem trabalho extra.

```python
def mse_loss(predicted, target):
    diff = predicted + Value(-target)
    return diff * diff
```

MSE para uma única saída: $(\text{predicted} - \text{target})^2$. Expressamos a subtração como adição com um `Value` negativado.

### Passo 4: Backward Pass

A ordenação topológica garante que processemos os nós na ordem certa -- o gradiente de um nó é totalmente acumulado antes de propagarmos através dele.

```python
def backward(self):
    topo = []
    visited = set()

    def build_topo(v):
        if v not in visited:
            visited.add(v)
            for child in v._children:
                build_topo(child)
            topo.append(v)

    build_topo(self)
    self.grad = 1.0
    for v in reversed(topo):
        v._backward()
```

Comece na perda (gradiente = 1.0, já que $dL/dL = 1$). Caminhe para trás através do grafo ordenado. O `_backward` de cada nó empurra os gradientes para seus filhos.

### Passo 5: Layer e Network

```python
import random

class Neuron:
    def __init__(self, n_inputs):
        scale = (2.0 / n_inputs) ** 0.5
        self.weights = [Value(random.uniform(-scale, scale)) for _ in range(n_inputs)]
        self.bias = Value(0.0)

    def __call__(self, x):
        act = sum((wi * xi for wi, xi in zip(self.weights, x)), self.bias)
        return act.sigmoid()

    def parameters(self):
        return self.weights + [self.bias]


class Layer:
    def __init__(self, n_inputs, n_outputs):
        self.neurons = [Neuron(n_inputs) for _ in range(n_outputs)]

    def __call__(self, x):
        out = [n(x) for n in self.neurons]
        return out[0] if len(out) == 1 else out

    def parameters(self):
        params = []
        for n in self.neurons:
            params.extend(n.parameters())
        return params


class Network:
    def __init__(self, sizes):
        self.layers = []
        for i in range(len(sizes) - 1):
            self.layers.append(Layer(sizes[i], sizes[i + 1]))

    def __call__(self, x):
        for layer in self.layers:
            x = layer(x)
            if not isinstance(x, list):
                x = [x]
        return x[0] if len(x) == 1 else x

    def parameters(self):
        params = []
        for layer in self.layers:
            params.extend(layer.parameters())
        return params

    def zero_grad(self):
        for p in self.parameters():
            p.grad = 0.0
```

Um `Neuron` recebe entradas, calcula a soma ponderada + viés e aplica a sigmoide. A inicialização de pesos escala por $\sqrt{2/n_{\text{inputs}}}$ para evitar saturação da sigmoide em redes mais profundas. Uma `Layer` é uma lista de `Neuron`s. Uma `Network` é uma lista de `Layer`s. O método `parameters()` coleta todos os `Value`s aprendíveis para que possamos atualizá-los.

### Passo 6: Treinar no XOR

```python
random.seed(42)
net = Network([2, 4, 1])

xor_data = [
    ([0.0, 0.0], 0.0),
    ([0.0, 1.0], 1.0),
    ([1.0, 0.0], 1.0),
    ([1.0, 1.0], 0.0),
]

learning_rate = 1.0

for epoch in range(1000):
    total_loss = Value(0.0)
    for inputs, target in xor_data:
        x = [Value(i) for i in inputs]
        pred = net(x)
        loss = mse_loss(pred, target)
        total_loss = total_loss + loss

    net.zero_grad()
    total_loss.backward()

    for p in net.parameters():
        p.data -= learning_rate * p.grad

    if epoch % 100 == 0:
        print(f"Epoch {epoch:4d} | Loss: {total_loss.data:.6f}")

print("\nXOR Results:")
for inputs, target in xor_data:
    x = [Value(i) for i in inputs]
    pred = net(x)
    print(f"  {inputs} -> {pred.data:.4f} (expected {target})")
```

Observe a perda diminuir. De previsões aleatórias para saídas corretas do XOR, impulsionadas inteiramente pelo backpropagation calculando gradientes e empurrando os pesos na direção certa.

### Passo 7: Classificação de Círculo

Na Lição 02, você ajustou pesos manualmente para a classificação de círculo. Agora deixe a rede aprendê-los.

```python
random.seed(7)

def generate_circle_data(n=100):
    data = []
    for _ in range(n):
        x1 = random.uniform(-1.5, 1.5)
        x2 = random.uniform(-1.5, 1.5)
        label = 1.0 if x1 * x1 + x2 * x2 < 1.0 else 0.0
        data.append(([x1, x2], label))
    return data

circle_data = generate_circle_data(80)

circle_net = Network([2, 8, 1])
learning_rate = 0.5

for epoch in range(2000):
    random.shuffle(circle_data)
    total_loss_val = 0.0
    for inputs, target in circle_data:
        x = [Value(i) for i in inputs]
        pred = circle_net(x)
        loss = mse_loss(pred, target)
        circle_net.zero_grad()
        loss.backward()
        for p in circle_net.parameters():
            p.data -= learning_rate * p.grad
        total_loss_val += loss.data

    if epoch % 200 == 0:
        correct = 0
        for inputs, target in circle_data:
            x = [Value(i) for i in inputs]
            pred = circle_net(x)
            predicted_class = 1.0 if pred.data > 0.5 else 0.0
            if predicted_class == target:
                correct += 1
        accuracy = correct / len(circle_data) * 100
        print(f"Epoch {epoch:4d} | Loss: {total_loss_val:.4f} | Accuracy: {accuracy:.1f}%")
```

Usamos SGD online aqui -- atualizamos os pesos após cada amostra em vez de acumular o lote inteiro. Isso quebra a simetria mais rápido e evita a saturação da sigmoide na paisagem de perda completa. Embaralhar os dados a cada época impede que a rede memorize a ordem.

Sem ajuste manual. A rede descobre a fronteira de decisão circular por conta própria. Esse é o poder do backpropagation: você define a arquitetura, a função de perda e os dados. O algoritmo descobre os pesos.

## Use na prática

O PyTorch faz tudo acima em poucas linhas. A ideia central é idêntica -- o autograd constrói um grafo computacional durante o forward pass e o percorre para trás para calcular gradientes.

```python
import torch
import torch.nn as nn

model = nn.Sequential(
    nn.Linear(2, 4),
    nn.Sigmoid(),
    nn.Linear(4, 1),
    nn.Sigmoid(),
)
optimizer = torch.optim.SGD(model.parameters(), lr=1.0)
criterion = nn.MSELoss()

X = torch.tensor([[0,0],[0,1],[1,0],[1,1]], dtype=torch.float32)
y = torch.tensor([[0],[1],[1],[0]], dtype=torch.float32)

for epoch in range(1000):
    pred = model(X)
    loss = criterion(pred, y)
    optimizer.zero_grad()
    loss.backward()
    optimizer.step()

print("PyTorch XOR Results:")
with torch.no_grad():
    for i in range(4):
        pred = model(X[i])
        print(f"  {X[i].tolist()} -> {pred.item():.4f} (expected {y[i].item()})")
```

`loss.backward()` é o seu `total_loss.backward()`. `optimizer.step()` é o seu `p.data -= lr * p.grad` manual. `optimizer.zero_grad()` é o seu `net.zero_grad()`. Mesmo algoritmo, implementação de nível industrial. O PyTorch lida com aceleração em GPU, precisão mista, *gradient checkpointing* e centenas de tipos de camadas. Mas o backward pass é a mesma regra da cadeia aplicada ao mesmo grafo computacional.

O treinamento executa o forward pass, depois o backward pass e depois atualiza os pesos. A inferência executa apenas o forward pass. Sem gradientes, sem atualizações. Essa distinção importa porque inferência é o que acontece em produção. Quando você chama uma API como Claude ou GPT, você está rodando inferência -- seu prompt flui para frente através da rede, e tokens saem do outro lado. Nenhum peso muda. Entender o backprop importa porque foi ele que moldou cada peso naquela rede.

## Entregue

Esta lição produz:
- `outputs/prompt-gradient-debugger.md` -- um prompt reutilizável para diagnosticar problemas de gradiente (desaparecimento, explosão, NaN) em qualquer rede neural

## Exercícios

1. Adicione um método `__sub__` à classe `Value` $(a - b = a + (-1 \cdot b))$. Em seguida, implemente um método `__neg__`. Verifique se os gradientes estão corretos comparando com o cálculo manual para uma expressão simples como $(a - b)^2$.

2. Adicione um método `relu` ao `Value` (saída $\max(0, x)$, derivada é 1 se $x \gt 0$, senão 0). Substitua sigmoide por relu nas camadas ocultas e treine no XOR novamente. Compare a velocidade de convergência. Você deve ver um treinamento mais rápido -- isso antecipa a Lição 04.

3. Implemente um método `__pow__` no `Value` para potências inteiras. Use-o para substituir `mse_loss` por uma expressão adequada `(predicted - target) ** 2`. Verifique se os gradientes correspondem à implementação original.

4. Adicione *gradient clipping* ao loop de treinamento: após chamar `backward()`, corte todos os gradientes para [-1, 1]. Treine uma rede mais profunda (4+ camadas com sigmoide) e compare as curvas de perda com e sem *clipping*. Essa é sua primeira defesa contra gradientes explosivos.

5. Construa uma visualização: após treinar no XOR, imprima o gradiente de cada parâmetro na rede. Identifique qual camada tem os menores gradientes. Isso demonstra o problema do gradiente que desaparece que você leu na seção O conceito.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Backpropagation | "A rede aprende" | Um algoritmo que calcula $\partial L/\partial w$ para cada peso aplicando a regra da cadeia para trás através do grafo computacional |
| Grafo computacional | "A estrutura da rede" | Um grafo acíclico direcionado onde nós são operações e arestas carregam valores (para frente) e gradientes (para trás) |
| Regra da cadeia | "Multiplique as derivadas" | Se $y = f(g(x))$, então $\frac{dy}{dx} = f'(g(x)) \cdot g'(x)$ -- a base matemática do backpropagation |
| Gradiente | "A direção de subida mais íngreme" | A derivada parcial da perda em relação a um parâmetro -- diz como mudar esse parâmetro para reduzir a perda |
| Gradiente que desaparece (Vanishing gradient) | "Redes profundas não aprendem" | Gradientes encolhem exponencialmente à medida que se propagam por camadas com ativações saturantes como a sigmoide |
| Forward pass | "Rodar a rede" | Calcular a saída a partir das entradas aplicando sequencialmente as operações de cada camada e armazenando valores intermediários |
| Backward pass | "Calcular gradientes" | Percorrer o grafo computacional em ordem reversa, acumulando gradientes em cada nó usando a regra da cadeia |
| Taxa de aprendizado (Learning rate) | "Quão rápido ela aprende" | Um escalar que controla o tamanho do passo ao atualizar pesos: $w_{\text{new}} = w_{\text{old}} - \text{lr} \cdot \text{gradient}$ |
| Ordenação topológica | "A ordem certa" | Uma ordenação dos nós do grafo onde cada nó aparece depois de todos os nós dos quais depende -- garante que os gradientes sejam totalmente acumulados antes da propagação |
| Autograd | "Diferenciação automática" | Um sistema que constrói grafos computacionais durante a computação forward e calcula gradientes automaticamente -- o que o motor do PyTorch faz |

## Leitura adicional

- Rumelhart, Hinton & Williams, "Learning representations by back-propagating errors" (1986) -- o artigo que popularizou o backpropagation e desbloqueou o treinamento de redes multicamadas
- 3Blue1Brown, série "Neural Networks" (https://www.youtube.com/playlist?list=PLZHQObOWTQDNU6R1_67000Dx_ZCJB-3pi) -- a melhor explicação visual de backpropagation e fluxo de gradiente através de redes
