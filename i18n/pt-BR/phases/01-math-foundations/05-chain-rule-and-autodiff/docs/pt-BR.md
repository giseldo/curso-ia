# Regra da Cadeia e Diferenciação Automática

> A regra da cadeia é o motor por trás de toda rede neural que aprende.

**Tipo:** Construir
**Linguagem:** Python
**Pré-requisitos:** Fase 1, Lição 04 (Derivadas e Gradientes)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Construir um motor mínimo de autograd (classe Value) que registra operações e calcula gradientes via autodiff em modo reverso
- Implementar forward pass e backward pass através de um grafo de computação usando ordenação topológica
- Construir e treinar um perceptron multicamadas (MLP) no problema XOR usando apenas o motor de autograd construído do zero
- Verificar a corretude do autodiff usando gradient checking contra diferenças finitas numéricas

## O problema

Você sabe calcular derivadas de funções simples. Mas uma rede neural não é uma função simples. Ela é composta por centenas de funções encadeadas: multiplicação de matrizes, soma de viés (bias), aplicação de ativação, outra multiplicação de matrizes, softmax, perda de entropia cruzada. A saída é uma função de uma função de uma função.

Para treinar a rede, você precisa do gradiente da perda em relação a cada peso individual. Fazer isso manualmente é impossível para milhões de parâmetros. Fazer numericamente (diferenças finitas) é lento demais.

A regra da cadeia fornece a matemática. A diferenciação automática fornece o algoritmo. Juntas, elas permitem calcular gradientes exatos através de composições arbitrárias de funções em tempo proporcional a um único forward pass.

É assim que PyTorch, TensorFlow e JAX funcionam. Você vai construir uma versão em miniatura do zero.

## O conceito

### A regra da cadeia

Se $y = f(g(x))$, a derivada de $y$ em relação a $x$ é:

```math
\frac{dy}{dx} = \frac{dy}{dg} \cdot \frac{dg}{dx} = f'(g(x)) \cdot g'(x)
```

Multiplique as derivadas ao longo da cadeia. Cada elo contribui com sua derivada local.

Exemplo: $y = \sin(x^2)$

```math
\begin{aligned}
g(x) &= x^2 \qquad & g'(x) &= 2x \\
f(g) &= \sin(g) \qquad & f'(g) &= \cos(g) \\[4pt]
\frac{dy}{dx} &= \cos(x^2) \cdot 2x
\end{aligned}
```

Para composições mais profundas, a cadeia se estende:

```math
\begin{aligned}
y &= f(g(h(x))) \\[4pt]
\frac{dy}{dx} &= f'(g(h(x))) \cdot g'(h(x)) \cdot h'(x)
\end{aligned}
```

Cada camada em uma rede neural é um elo nessa cadeia.

### Grafos de computação

Um grafo de computação torna a regra da cadeia visual. Cada operação se torna um nó. Os dados fluem para frente através do grafo. Os gradientes fluem para trás.

**Forward pass (calcular valores):**

```mermaid
graph TD
    x1["x1 = 2"] --> mul["* (multiplicar)"]
    x2["x2 = 3"] --> mul
    mul -->|"a = 6"| add["+ (somar)"]
    b["b = 1"] --> add
    add -->|"c = 7"| relu["relu"]
    relu -->|"y = 7"| y["saída y"]
```

**Backward pass (calcular gradientes):**

```mermaid
graph TD
    dy["dy/dy = 1"] -->|"relu'(c)=1 pois c>0"| dc["dy/dc = 1"]
    dc -->|"dc/da = 1"| da["dy/da = 1"]
    dc -->|"dc/db = 1"| db["dy/db = 1"]
    da -->|"da/dx1 = x2 = 3"| dx1["dy/dx1 = 3"]
    da -->|"da/dx2 = x1 = 2"| dx2["dy/dx2 = 2"]
```

O backward pass aplica a regra da cadeia em cada nó, propagando gradientes da saída para as entradas.

### Modo Forward vs. Modo Reverso

Existem duas maneiras de aplicar a regra da cadeia através de um grafo.

O **modo forward** começa nas entradas e empurra as derivadas para frente. Ele calcula $dx/dx = 1$ e propaga através de cada operação. Bom quando você tem poucas entradas e muitas saídas.

```
Modo forward: inicialize dx/dx = 1, propague para frente

  x = 2       (dx/dx = 1)
  a = x^2     (da/dx = 2x = 4)
  y = sin(a)  (dy/dx = cos(a) * da/dx = cos(4) * 4 = -2.615)
```

O **modo reverso** começa na saída e puxa os gradientes para trás. Ele calcula $dy/dy = 1$ e propaga através de cada operação na ordem inversa. Bom quando você tem muitas entradas e poucas saídas.

```
Modo reverso: inicialize dy/dy = 1, propague para trás

  y = sin(a)  (dy/dy = 1)
  a = x^2     (dy/da = cos(a) = cos(4) = -0.654)
  x = 2       (dy/dx = dy/da * da/dx = -0.654 * 4 = -2.615)
```

Redes neurais têm milhões de entradas (pesos) e uma saída (perda). O modo reverso calcula todos os gradientes em um único backward pass. É por isso que o backpropagation usa o modo reverso.

| Modo | Semente | Direção | Melhor quando |
|------|---------|---------|---------------|
| Forward | $dx_i/dx_i = 1$ | Entrada para saída | Poucas entradas, muitas saídas |
| Reverso | $dy/dy = 1$ | Saída para entrada | Muitas entradas, poucas saídas (redes neurais) |

### Números duais para o modo Forward

O modo forward pode ser implementado de forma elegante com números duais. Um número dual tem a forma $a + b\epsilon$ onde $\epsilon^2 = 0$.

```
Número dual: (valor, derivada)

(2, 1) significa: valor é 2, derivada em relação a x é 1

Regras aritméticas:
  (a, a') + (b, b') = (a+b, a'+b')
  (a, a') * (b, b') = (a*b, a'*b + a*b')
  sin(a, a')         = (sin(a), cos(a)*a')
```

Inicialize a variável de entrada com derivada 1. A derivada se propaga automaticamente através de cada operação.

### Construindo um motor de Autograd

Um motor de autograd precisa de três coisas:

1. **Encapsulamento de valor.** Envolver cada número em um objeto que armazena seu valor e gradiente.
2. **Registro do grafo.** Cada operação registra suas entradas e a função de gradiente local.
3. **Backward pass.** Ordenar topologicamente o grafo e percorrê-lo em ordem reversa, aplicando a regra da cadeia em cada nó.

Isso é exatamente o que o `autograd` do PyTorch faz. A classe `torch.Tensor` encapsula valores, registra operações quando `requires_grad=True` e calcula gradientes quando você chama `.backward()`.

### Como o Autograd do PyTorch funciona por baixo dos panos

Quando você escreve código PyTorch:

```python
x = torch.tensor(2.0, requires_grad=True)
y = x ** 2 + 3 * x + 1
y.backward()
print(x.grad)  # 7.0 = 2*x + 3 = 2*2 + 3
```

Internamente, o PyTorch:

1. Cria um nó `Tensor` para `x` com `requires_grad=True`
2. Cada operação (`**`, `*`, `+`) cria um novo nó e registra a função backward
3. `y.backward()` dispara o autodiff em modo reverso através do grafo registrado
4. A `grad_fn` de cada nó calcula gradientes locais e os passa para os nós pais
5. Os gradientes acumulam nos atributos `.grad` por meio de adição (não substituição)

O grafo é dinâmico (define-by-run). Um novo grafo é construído a cada forward pass. É por isso que o PyTorch suporta fluxo de controle (if/else, loops) dentro dos modelos.

```figure
chain-rule
```

## Construa na prática

### Passo 1: A classe Value

```python
class Value:
    def __init__(self, data, children=(), op=''):
        self.data = data
        self.grad = 0.0
        self._backward = lambda: None
        self._prev = set(children)
        self._op = op

    def __repr__(self):
        return f"Value(data={self.data:.4f}, grad={self.grad:.4f})"
```

Cada `Value` armazena seu dado numérico, seu gradiente (inicialmente zero), uma função backward e ponteiros para os nós filhos que o produziram.

### Passo 2: Operações aritméticas com rastreamento de gradiente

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

    def relu(self):
        out = Value(max(0, self.data), (self,), 'relu')
        def _backward():
            self.grad += (1.0 if out.data > 0 else 0.0) * out.grad
        out._backward = _backward
        return out
```

Cada operação cria uma closure que sabe como calcular gradientes locais e multiplicar pelo gradiente vindo de cima (`out.grad`). O `+=` lida com o caso em que um valor é usado em múltiplas operações.

### Passo 3: O backward pass

```python
    def backward(self):
        topo = []
        visited = set()
        def build_topo(v):
            if v not in visited:
                visited.add(v)
                for child in v._prev:
                    build_topo(child)
                topo.append(v)
        build_topo(self)

        self.grad = 1.0
        for v in reversed(topo):
            v._backward()
```

A ordenação topológica garante que o gradiente de cada nó esteja totalmente calculado antes de propagar para seus filhos. O gradiente inicial (semente) é 1.0 ($dy/dy = 1$).

### Passo 4: Mais operações para um motor completo

A classe Value básica lida com adição, multiplicação e relu. Um motor de autograd real precisa de mais. Aqui estão as operações necessárias para construir redes neurais:

```python
    def __neg__(self):
        return self * -1

    def __sub__(self, other):
        return self + (-other)

    def __radd__(self, other):
        return self + other

    def __rmul__(self, other):
        return self * other

    def __rsub__(self, other):
        return other + (-self)

    def __pow__(self, n):
        out = Value(self.data ** n, (self,), f'**{n}')
        def _backward():
            self.grad += n * (self.data ** (n - 1)) * out.grad
        out._backward = _backward
        return out

    def __truediv__(self, other):
        return self * (other ** -1) if isinstance(other, Value) else self * (Value(other) ** -1)

    def exp(self):
        import math
        e = math.exp(self.data)
        out = Value(e, (self,), 'exp')
        def _backward():
            self.grad += e * out.grad
        out._backward = _backward
        return out

    def log(self):
        import math
        out = Value(math.log(self.data), (self,), 'log')
        def _backward():
            self.grad += (1.0 / self.data) * out.grad
        out._backward = _backward
        return out

    def tanh(self):
        import math
        t = math.tanh(self.data)
        out = Value(t, (self,), 'tanh')
        def _backward():
            self.grad += (1 - t ** 2) * out.grad
        out._backward = _backward
        return out
```

**Por que cada operação importa:**

| Operação | Regra backward | Usada em |
|----------|----------------|----------|
| `__sub__` | Reutiliza add + neg | Cálculo da perda (pred - target) |
| `__pow__` | $n \cdot x^{n-1}$ | Ativações polinomiais, MSE ($\text{error}^2$) |
| `__truediv__` | Reutiliza mul + pow(-1) | Normalização, escala da taxa de aprendizado |
| `exp` | $\exp(x) \cdot \text{upstream}$ | Softmax, log-verossimilhança |
| `log` | $(1/x) \cdot \text{upstream}$ | Perda de entropia cruzada, log-probabilidades |
| `tanh` | $(1 - \tanh^2) \cdot \text{upstream}$ | Função de ativação clássica |

A parte inteligente: `__sub__` e `__truediv__` são definidas em termos de operações existentes. Elas recebem gradientes corretos de graça porque a regra da cadeia se compõe através das operações subjacentes de add/mul/pow.

### Passo 5: Mini MLP do zero

Com uma classe Value completa, você pode construir uma rede neural. Sem PyTorch. Sem NumPy. Apenas Values e a regra da cadeia.

```python
import random

class Neuron:
    def __init__(self, n_inputs):
        self.w = [Value(random.uniform(-1, 1)) for _ in range(n_inputs)]
        self.b = Value(0.0)

    def __call__(self, x):
        act = sum((wi * xi for wi, xi in zip(self.w, x)), self.b)
        return act.tanh()

    def parameters(self):
        return self.w + [self.b]

class Layer:
    def __init__(self, n_inputs, n_outputs):
        self.neurons = [Neuron(n_inputs) for _ in range(n_outputs)]

    def __call__(self, x):
        return [n(x) for n in self.neurons]

    def parameters(self):
        return [p for n in self.neurons for p in n.parameters()]

class MLP:
    def __init__(self, sizes):
        self.layers = [Layer(sizes[i], sizes[i+1]) for i in range(len(sizes)-1)]

    def __call__(self, x):
        for layer in self.layers:
            x = layer(x)
        return x[0] if len(x) == 1 else x

    def parameters(self):
        return [p for layer in self.layers for p in layer.parameters()]
```

Um `Neuron` calcula `tanh(w1*x1 + w2*x2 + ... + b)`. Uma `Layer` é uma lista de neurônios. Um `MLP` empilha camadas. Cada peso é um `Value`, portanto chamar `loss.backward()` propaga gradientes para cada parâmetro.

**Treinando no XOR:**

```python
random.seed(42)
model = MLP([2, 4, 1])  # 2 entradas, 4 neurônios ocultos, 1 saída

xs = [[0, 0], [0, 1], [1, 0], [1, 1]]
ys = [-1, 1, 1, -1]  # padrão XOR (usando -1/1 para tanh)

for step in range(100):
    preds = [model(x) for x in xs]
    loss = sum((p - y) ** 2 for p, y in zip(preds, ys))

    for p in model.parameters():
        p.grad = 0.0
    loss.backward()

    lr = 0.05
    for p in model.parameters():
        p.data -= lr * p.grad

    if step % 20 == 0:
        print(f"step {step:3d}  loss = {loss.data:.4f}")

print("\nPredictions after training:")
for x, y in zip(xs, ys):
    print(f"  input={x}  target={y:2d}  pred={model(x).data:6.3f}")
```

Isto é o micrograd. Um loop completo de treinamento de rede neural em Python puro com diferenciação automática. Todo framework comercial de deep learning faz a mesma coisa em escala massiva.

### Passo 6: Gradient checking

Como você sabe que seu autodiff está correto? Compare-o com derivadas numéricas. Isso é gradient checking.

```python
def gradient_check(build_expr, x_val, h=1e-7):
    x = Value(x_val)
    y = build_expr(x)
    y.backward()
    autodiff_grad = x.grad

    y_plus = build_expr(Value(x_val + h)).data
    y_minus = build_expr(Value(x_val - h)).data
    numerical_grad = (y_plus - y_minus) / (2 * h)

    diff = abs(autodiff_grad - numerical_grad)
    return autodiff_grad, numerical_grad, diff
```

Teste em uma expressão complexa:

```python
def expr(x):
    return (x ** 3 + x * 2 + 1).tanh()

ad, num, diff = gradient_check(expr, 0.5)
print(f"Autodiff:  {ad:.8f}")
print(f"Numerical: {num:.8f}")
print(f"Difference: {diff:.2e}")
# A diferença deve ser < 1e-5
```

O gradient checking é essencial ao implementar novas operações. Se o seu backward pass tiver um bug, a verificação numérica o detecta. Toda implementação séria de deep learning executa gradient checks durante o desenvolvimento.

**Quando usar gradient checking:**

| Situação | Fazer gradient check? |
|----------|-----------------------|
| Adicionando uma nova operação ao seu autograd | Sim, sempre |
| Depurando um loop de treinamento que não converge | Sim, verifique os gradientes primeiro |
| Treinamento em produção | Não, lento demais (2x forward passes por parâmetro) |
| Testes unitários para código de autograd | Sim, automatize |

### Passo 7: Verificar contra cálculo manual

```python
x1 = Value(2.0)
x2 = Value(3.0)
a = x1 * x2          # a = 6.0
b = a + Value(1.0)    # b = 7.0
y = b.relu()          # y = 7.0

y.backward()

print(f"y = {y.data}")          # 7.0
print(f"dy/dx1 = {x1.grad}")   # 3.0 (= x2)
print(f"dy/dx2 = {x2.grad}")   # 2.0 (= x1)
```

Verificação manual: `y = relu(x1*x2 + 1)`. Como `x1*x2 + 1 = 7 > 0`, relu é identidade.
`dy/dx1 = x2 = 3`. `dy/dx2 = x1 = 2`. O motor confere.

## Use na prática

### Verificar contra o PyTorch

```python
import torch

x1 = torch.tensor(2.0, requires_grad=True)
x2 = torch.tensor(3.0, requires_grad=True)
a = x1 * x2
b = a + 1.0
y = torch.relu(b)
y.backward()

print(f"PyTorch dy/dx1 = {x1.grad.item()}")  # 3.0
print(f"PyTorch dy/dx2 = {x2.grad.item()}")  # 2.0
```

Mesmos gradientes. Seu motor calcula o mesmo resultado que o PyTorch porque a matemática é a mesma: autodiff em modo reverso via regra da cadeia.

### Uma expressão mais complexa

```python
a = Value(2.0)
b = Value(-3.0)
c = Value(10.0)
f = (a * b + c).relu()  # relu(2*(-3) + 10) = relu(4) = 4

f.backward()
print(f"df/da = {a.grad}")  # -3.0 (= b)
print(f"df/db = {b.grad}")  #  2.0 (= a)
print(f"df/dc = {c.grad}")  #  1.0
```

## Entregue

Esta lição produz:
- `outputs/skill-autodiff.md` — uma skill para construir e depurar sistemas de autograd
- `code/autodiff.py` — um motor mínimo de autograd que você pode estender

A classe Value construída aqui é a base para o loop de treinamento de redes neurais na Fase 3.

## Exercícios

1. Adicione `__pow__` à classe Value para poder calcular `x ** n`. Verifique que $\frac{d}{dx}(x^3)$ em $x=2$ é igual a `12.0`.

2. Adicione `tanh` como função de ativação. Verifique que $\tanh'(0) = 1$ e $\tanh'(2) = 0.0707$ (aprox.).

3. Construa um grafo de computação para um único neurônio: `y = relu(w1*x1 + w2*x2 + b)`. Calcule todos os cinco gradientes e verifique contra o PyTorch.

4. Implemente autodiff em modo forward usando números duais. Crie uma classe `Dual` e verifique se ela dá as mesmas derivadas que seu motor em modo reverso.

### Dicas

**Exercício 1.** `Value` já define `__pow__`. Leia o `_backward` dele e confirme que aplica $n x^{n-1}$ ao gradiente recebido. Execute `x = Value(2.0)`, `y = x ** 3`, `y.backward()`; `x.grad` deve ser 12.0.

**Exercício 2.** Use $\tanh'(x) = 1 - \tanh(x)^2$ em `_backward`. Confira contra sua própria diferença finita: $\frac{\tanh(x + h) - \tanh(x - h)}{2h}$ deve concordar em $x = 0$ e $x = 2$.

**Exercício 3.** Construa `w1*x1 + w2*x2 + b` a partir de objetos `Value`, aplique `relu` e chame `backward`. Antes de comparar com o PyTorch, confira manualmente: se a entrada do `relu` for positiva, o gradiente de `w1` é igual a `x1`; se for negativa, todos os cinco gradientes são 0.

**Exercício 4.** Armazene um valor e uma derivada em cada `Dual` e use a regra do produto $(a, a')(b, b') = (ab, a'b + ab')$ para multiplicação. Inicialize a entrada com derivada 1 e compare o resultado com `x.grad` do motor em modo reverso para a mesma função.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Regra da cadeia | "Multiplicar as derivadas" | A derivada de funções compostas é igual ao produto da derivada local de cada função, avaliada no ponto correto |
| Grafo de computação | "O diagrama da rede" | Um grafo acíclico direcionado onde nós são operações e arestas carregam valores (forward) ou gradientes (backward) |
| Modo forward | "Empurrar derivadas para frente" | Autodiff que propaga derivadas das entradas para as saídas. Uma passagem por variável de entrada. |
| Modo reverso | "Backpropagation" | Autodiff que propaga gradientes das saídas para as entradas. Uma passagem por variável de saída. |
| Autograd | "Gradientes automáticos" | Um sistema que registra operações em valores, constrói um grafo e calcula gradientes exatos via regra da cadeia |
| Números duais | "Valor mais derivada" | Números da forma $a + b\epsilon$ ($\epsilon^2 = 0$) que carregam informação de derivada através da aritmética |
| Ordenação topológica | "Ordem de dependência" | Ordenar os nós do grafo para que cada nó venha após todas as suas dependências. Necessário para propagação correta de gradientes. |
| Acumulação de gradiente | "Somar, não substituir" | Quando um valor alimenta múltiplas operações, seu gradiente é a soma de todas as contribuições de gradiente recebidas |
| Grafo dinâmico | "Define by run" | Um grafo de computação reconstruído a cada forward pass, permitindo fluxo de controle Python dentro dos modelos (estilo PyTorch) |
| Gradient checking | "Verificação numérica" | Comparar gradientes do autodiff com gradientes numéricos por diferenças finitas para verificar corretude. Essencial para depuração. |
| MLP | "Perceptron multicamadas" | Uma rede neural com uma ou mais camadas ocultas de neurônios. Cada neurônio calcula uma soma ponderada mais viés e aplica uma função de ativação. |
| Neurônio | "Soma ponderada + ativação" | A unidade básica: $\text{output} = \text{activation}(w_1 x_1 + w_2 x_2 + \cdots + b)$. Os pesos e o viés são parâmetros aprendíveis. |

## Leitura complementar

- [3Blue1Brown: Backpropagation calculus](https://www.youtube.com/watch?v=tIeHLnjs5U8) -- explicação visual da regra da cadeia em redes neurais
- [PyTorch Autograd mechanics](https://pytorch.org/docs/stable/notes/autograd.html) -- como o sistema real funciona
- [Baydin et al., Automatic Differentiation in Machine Learning: a Survey](https://arxiv.org/abs/1502.05767) -- referência abrangente
