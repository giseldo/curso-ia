# Cálculo para Machine Learning

> Derivadas dizem qual direção é morro abaixo. Isso é tudo que uma rede neural precisa para aprender.

**Tipo:** Aprender
**Linguagem:** Python
**Pré-requisitos:** Fase 1, Lições 01-03
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Calcular derivadas numéricas e analíticas para funções comuns de ML ($x^2$, sigmoid, entropia cruzada)
- Implementar gradiente descendente do zero para minimizar uma função de perda em 1D e 2D
- Derivar o gradiente de um modelo de regressão linear e treiná-lo via atualizações manuais de pesos
- Explicar a matriz Hessiana, aproximações por série de Taylor e sua conexão com métodos de otimização

## O problema

Você tem uma rede neural com milhões de pesos. Cada peso é um botão giratório. Você precisa descobrir em qual direção girar cada botão para tornar o modelo um pouco menos errado. O cálculo lhe dá essa direção.

Sem cálculo, treinar uma rede neural significaria tentar mudanças aleatórias e torcer pelo melhor. Com derivadas, você sabe exatamente como cada peso afeta o erro. Você gira cada botão para o lado certo, todas as vezes.

## O conceito

### O que é uma derivada?

Uma derivada mede a taxa de variação. Para uma função $y = f(x)$, a derivada $f'(x)$ diz: se você der um pequeno empurrão em $x$, o quanto $y$ muda?

Geometricamente, a derivada é a inclinação da reta tangente em um ponto.

**$f(x) = x^2$:**

| $x$ | $f(x)$ | $f'(x)$ (inclinação) |
|---|------|---------------|
| 0 | 0    | 0 (plano, no fundo) |
| 1 | 1    | 2 |
| 2 | 4    | 4 (inclinação da reta tangente neste ponto) |
| 3 | 9    | 6 |

Em $x=2$, a inclinação é 4. Se você mover $x$ um pouquinho para a direita, $y$ aumenta cerca de 4 vezes essa quantidade. Em $x=0$, a inclinação é 0. Você está no fundo da tigela.

A definição formal:

```math
f'(x) = \lim_{h \to 0} \frac{f(x + h) - f(x)}{h}
```

Em código, você pula o limite e apenas usa um $h$ bem pequeno. Essa é a derivada numérica.

### Derivadas parciais: uma variável por vez

Funções reais têm muitas entradas. A perda de uma rede neural depende de milhares de pesos. Uma derivada parcial mantém todas as variáveis constantes exceto uma, e então calcula a derivada em relação a essa única variável.

```math
\begin{aligned}
f(x, y) &= x^2 + 3xy + y^2 \\[4pt]
\frac{\partial f}{\partial x} &= 2x + 3y \quad \text{(trate } y \text{ como constante)} \\
\frac{\partial f}{\partial y} &= 3x + 2y \quad \text{(trate } x \text{ como constante)}
\end{aligned}
```

Cada derivada parcial responde: se eu mexer apenas neste peso, como a perda muda?

### O gradiente: vetor de todas as derivadas parciais

O gradiente reúne todas as derivadas parciais em um único vetor. Para uma função $f(x, y, z)$, o gradiente é:

```math
\nabla f = \left[ \frac{\partial f}{\partial x}, \frac{\partial f}{\partial y}, \frac{\partial f}{\partial z} \right]
```

O gradiente aponta na direção de subida mais íngreme. Para minimizar uma função, vá na direção oposta.

**Gráfico de contorno de $f(x,y) = x^2 + y^2$:**

A função forma uma tigela com círculos concêntricos como linhas de contorno. O mínimo está em (0, 0).

| Ponto | $\nabla f$ | $-\nabla f$ (direção de descida) |
|-------|--------|----------------------------|
| (1, 1) | [2, 2] (aponta morro acima, longe do mínimo) | [-2, -2] (aponta morro abaixo, em direção ao mínimo) |
| (0, 0) | [0, 0] (plano, no mínimo) | [0, 0] |

Isso é o gradiente descendente em uma imagem. Calcule o gradiente, negue-o, dê um passo.

### A conexão com a otimização

Treinar uma rede neural é otimização. Você tem uma função de perda $L(w_1, w_2, \ldots, w_n)$ que mede o quão errado o modelo está. Você quer minimizá-la.

```
Regra de atualização do gradiente descendente:

  w_new = w_old - learning_rate * dL/dw

Para cada peso:
  1. Calcule a derivada parcial da perda em relação a esse peso
  2. Subtraia um pequeno múltiplo dela do peso
  3. Repita
```

A taxa de aprendizado (learning rate) controla o tamanho do passo. Grande demais e você passa do ponto. Pequena demais e você se arrasta.

**Paisagem da perda (corte 1D):**

A função de perda $L(w)$ forma uma curva com picos e vales conforme o peso $w$ varia.

| Característica | Descrição |
|----------------|-----------|
| Mínimo global | O ponto mais baixo de toda a curva — a melhor solução |
| Mínimo local | Um vale mais baixo que seus vizinhos, mas não o mais baixo no geral |
| Inclinação | O gradiente descendente segue a inclinação morro abaixo a partir de qualquer ponto inicial |

O gradiente descendente segue a inclinação morro abaixo. Ele pode ficar preso em mínimos locais, mas em espaços de alta dimensão (milhões de pesos) isso raramente é um problema prático.

### Derivadas numéricas vs. analíticas

Existem duas maneiras de calcular uma derivada.

Analítica: aplicar regras de cálculo manualmente. Para $f(x) = x^2$, a derivada é $f'(x) = 2x$. Exata. Rápida.

Numérica: aproximar usando a definição. Calcule $f(x+h)$ e $f(x-h)$ para um $h$ minúsculo e use a diferença.

```
Numérica (diferença central):

f'(x) ~= f(x + h) - f(x - h)
          -----------------------
                  2h

h = 0.0001 funciona bem na prática
```

Derivadas numéricas são mais lentas, mas funcionam para qualquer função. Derivadas analíticas são rápidas, mas exigem que você derive a fórmula. Frameworks de redes neurais usam uma terceira abordagem: diferenciação automática (autodiff), que calcula derivadas exatas mecanicamente. Você verá isso na Fase 3.

### Derivadas manuais para funções simples

Estas são as derivadas que você verá repetidamente em ML.

```
Função             Derivada              Usada em
--------           ----------            --------
f(x) = x^2         f'(x) = 2x            Funções de perda (MSE)
f(x) = wx + b      f'(w) = x             Camada linear (gradiente em relação ao peso)
                   f'(b) = 1             Camada linear (gradiente em relação ao viés)
                   f'(x) = w             Camada linear (gradiente em relação à entrada)
f(x) = e^x         f'(x) = e^x           Softmax, atenção
f(x) = ln(x)       f'(x) = 1/x           Perda de entropia cruzada
f(x) = 1/(1+e^-x)  f'(x) = f(x)(1-f(x))  Ativação Sigmoid
```

Para $f(x) = x^2$:

```
f(x) = x^2    f'(x) = 2x

  x    f(x)   f'(x)   significado
  -2    4      -4      inclinação cai para a esquerda (decrescente)
  -1    1      -2      inclinação cai para a esquerda (decrescente)
   0    0       0      plano (mínimo!)
   1    1       2      inclinação sobe para a direita (crescente)
   2    4       4      inclinação sobe para a direita (crescente)
```

Para $f(w) = wx + b$ com $x=3$, $b=1$:

```
f(w) = 3w + 1    f'(w) = 3

A derivada em relação a w é apenas x.
Se x for grande, uma pequena mudança em w causa uma grande mudança na saída.
```

### A regra da cadeia

Quando funções são compostas, a regra da cadeia diz como diferenciar.

```
Se y = f(g(x)), então dy/dx = f'(g(x)) * g'(x)

Exemplo: y = (3x + 1)^2
  externa: f(u) = u^2       f'(u) = 2u
  interna: g(x) = 3x + 1    g'(x) = 3
  dy/dx = 2(3x + 1) * 3 = 6(3x + 1)
```

Redes neurais são cadeias de funções: entrada -> linear -> ativação -> linear -> ativação -> perda. O backpropagation é a regra da cadeia aplicada repetidamente da saída para a entrada. Esse é o algoritmo inteiro.

### A Matriz Hessiana

O gradiente diz a inclinação. A Hessiana diz a curvatura.

A Hessiana é a matriz das derivadas parciais de segunda ordem. Para uma função $f(x_1, x_2, \ldots, x_n)$, a entrada $(i, j)$ da Hessiana é:

```math
H_{ij} = \frac{\partial^2 f}{\partial x_i \, \partial x_j}
```

Para uma função de 2 variáveis $f(x, y)$:

```math
H = \begin{bmatrix} \dfrac{\partial^2 f}{\partial x^2} & \dfrac{\partial^2 f}{\partial x \, \partial y} \\[8pt] \dfrac{\partial^2 f}{\partial y \, \partial x} & \dfrac{\partial^2 f}{\partial y^2} \end{bmatrix}
```

**O que a Hessiana diz em um ponto crítico (onde gradiente = 0):**

| Propriedade da Hessiana | Significado | Superfície de exemplo |
|-------------------------|-------------|-----------------------|
| Definida positiva (todos os autovalores > 0) | Mínimo local | Tigela apontando para cima |
| Definida negativa (todos os autovalores < 0) | Máximo local | Tigela apontando para baixo |
| Indefinida (autovalores mistos) | Ponto de sela | Formato de sela de cavalo |

**Exemplo:** $f(x, y) = x^2 - y^2$ (uma função sela)

```
df/dx = 2x       df/dy = -2y
d^2f/dx^2 = 2    d^2f/dy^2 = -2    d^2f/dxdy = 0

H = | 2   0 |
    | 0  -2 |

Autovalores: 2 e -2 (um positivo, um negativo)
--> Ponto de sela em (0, 0)
```

Compare com $f(x, y) = x^2 + y^2$ (uma tigela):

```
H = | 2  0 |
    | 0  2 |

Autovalores: 2 e 2 (ambos positivos)
--> Mínimo local em (0, 0)
```

**Por que a Hessiana importa em ML:**

O método de Newton usa a Hessiana para dar passos de otimização melhores do que o gradiente descendente. Em vez de apenas seguir a inclinação, ele leva a curvatura em conta:

```math
\begin{aligned}
\text{Atualização de Newton:} \quad & w_{\text{new}} = w_{\text{old}} - H^{-1} \cdot \text{gradiente} \\
\text{Gradiente descendente:} \quad & w_{\text{new}} = w_{\text{old}} - \text{lr} \cdot \text{gradiente}
\end{aligned}
```

O método de Newton converge mais rápido porque a Hessiana "reescala" o gradiente — direções íngremes recebem passos menores, direções planas recebem passos maiores.

O problema: para uma rede neural com $N$ parâmetros, a Hessiana é $N \times N$. Um modelo com 1 milhão de parâmetros precisaria de uma matriz de 1 trilhão de entradas. É por isso que usamos aproximações.

| Método | O que usa | Custo | Convergência |
|--------|-----------|-------|--------------|
| Gradiente descendente | Apenas primeiras derivadas | $O(N)$ por passo | Lenta (linear) |
| Método de Newton | Hessiana completa | $O(N^3)$ por passo | Rápida (quadrática) |
| L-BFGS | Hessiana aproximada a partir do histórico de gradientes | $O(N)$ por passo | Média (superlinear) |
| Adam | Taxas adaptativas por parâmetro (aproximação diagonal da Hessiana) | $O(N)$ por passo | Média |
| Gradiente natural | Matriz de informação de Fisher (Hessiana estatística) | $O(N^2)$ por passo | Rápida |

Na prática, o Adam é o otimizador padrão para deep learning. Ele aproxima informações de segunda ordem de forma barata rastreando a média móvel e a variância dos gradientes por parâmetro.

### Aproximação por Série de Taylor

Qualquer função suave pode ser aproximada localmente por um polinômio:

```math
f(x + h) = f(x) + f'(x)\,h + \frac{1}{2} f''(x)\,h^2 + \frac{1}{6} f'''(x)\,h^3 + \cdots
```

Quanto mais termos você inclui, melhor a aproximação — mas apenas perto do ponto $x$.

**Por que séries de Taylor importam para ML:**

- **Taylor de primeira ordem = gradiente descendente.** Quando você usa $f(x + h) \approx f(x) + f'(x) h$, está fazendo uma aproximação linear. O gradiente descendente minimiza esse modelo linear para escolher $h = -\text{lr} \cdot f'(x)$.

- **Taylor de segunda ordem = método de Newton.** Usando $f(x + h) \approx f(x) + f'(x) h + \frac{1}{2} f''(x) h^2$, você obtém um modelo quadrático. Minimizá-lo dá $h = -f'(x)/f''(x)$ — o passo de Newton.

- **Design de funções de perda.** MSE e entropia cruzada são suaves, o que significa que suas expansões de Taylor são bem-comportadas. Isso não é acidente. Perdas suaves tornam a otimização previsível.

```
Ordem da aproximação      O que captura      Método de otimização
-----------------------   ----------------   --------------------
0ª ordem (constante)      Apenas o valor     Busca aleatória
1ª ordem (linear)         Inclinação         Gradiente descendente
2ª ordem (quadrática)     Curvatura          Método de Newton
Ordens superiores         Estrutura fina     Raramente usado em ML
```

A sacada principal: toda otimização baseada em gradiente trata, na verdade, de aproximar a função de perda localmente e dar um passo até o mínimo dessa aproximação.

### Integrais em ML

Derivadas dizem taxas de variação. Integrais calculam acumulações — área sob uma curva.

Em ML, você raramente calcula integrais à mão, mas o conceito está por toda parte:

**Probabilidade.** Para uma variável aleatória contínua com densidade $p(x)$:

```math
P(a < X < b) = \int_a^b p(x) \, dx
```

A área sob a curva de densidade de probabilidade entre $a$ e $b$ é a probabilidade de cair nesse intervalo.

**Valor esperado.** O resultado médio ponderado pela probabilidade:

```math
\mathbb{E}[f(X)] = \int f(x) \, p(x) \, dx
```

A perda esperada sobre uma distribuição de dados é uma integral. O treinamento minimiza uma aproximação empírica disso.

**Divergência KL.** Mede o quão diferentes duas distribuições são:

```math
\mathrm{KL}(p \,\|\, q) = \int p(x) \log \frac{p(x)}{q(x)} \, dx
```

Usada em VAEs, destilação de conhecimento e inferência bayesiana.

**Constantes de normalização.** Na inferência bayesiana:

```math
p(w \mid \text{data}) = \frac{p(\text{data} \mid w) \, p(w)}{\int p(\text{data} \mid w) \, p(w) \, dw}
```

O denominador é uma integral sobre todos os possíveis valores de parâmetros. Muitas vezes é intratável, razão pela qual usamos aproximações como MCMC e inferência variacional.

| Conceito de integral | Onde aparece em ML |
|----------------------|--------------------|
| Área sob a curva | Probabilidade a partir de funções de densidade |
| Valor esperado | Funções de perda, minimização de risco |
| Divergência KL | VAEs, otimização de políticas, destilação |
| Normalização | Posteriores bayesianos, denominador do softmax |
| Verossimilhança marginal | Comparação de modelos, evidence lower bound (ELBO) |

### Regra da cadeia multivariável em um grafo de computação

A regra da cadeia não se aplica apenas a funções escalares em linha reta. Em uma rede neural, variáveis se ramificam e se fundem. Veja como os derivativos fluem por um forward pass simples:

```mermaid
graph LR
    x["x (entrada)"] -->|"*w"| z1["z1 = w*x"]
    z1 -->|"+b"| z2["z2 = w*x + b"]
    z2 -->|"sigmoid"| a["a = sigmoid(z2)"]
    a -->|"função de perda"| L["L = -(y*log(a) + (1-y)*log(1-a))"]
```

O backward pass calcula gradientes da direita para a esquerda:

```mermaid
graph RL
    dL["dL/dL = 1"] -->|"dL/da"| da["dL/da = -y/a + (1-y)/(1-a)"]
    da -->|"da/dz2 = a(1-a)"| dz2["dL/dz2 = dL/da * a(1-a)"]
    dz2 -->|"dz2/dw = x"| dw["dL/dw = dL/dz2 * x"]
    dz2 -->|"dz2/db = 1"| db["dL/db = dL/dz2 * 1"]
```

Cada seta multiplica pela derivada local. O gradiente para qualquer parâmetro é o produto de todas as derivadas locais ao longo do caminho da perda até aquele parâmetro. Quando caminhos se ramificam e se fundem, você soma as contribuições (regra da cadeia multivariável).

Isso é tudo que o backpropagation é: a regra da cadeia aplicada sistematicamente através de um grafo de computação, da saída até as entradas.

### A matriz Jacobiana

Quando uma função mapeia um vetor para um vetor (como uma camada de rede neural), sua derivada é uma matriz. A Jacobiana contém cada derivada parcial de cada saída em relação a cada entrada.

Para $f: \mathbb{R}^n \to \mathbb{R}^m$, a Jacobiana $J$ é uma matriz $m \times n$:

| | $x_1$ | $x_2$ | ... | $x_n$ |
|---|---|---|---|---|
| $f_1$ | $\partial f_1/\partial x_1$ | $\partial f_1/\partial x_2$ | ... | $\partial f_1/\partial x_n$ |
| $f_2$ | $\partial f_2/\partial x_1$ | $\partial f_2/\partial x_2$ | ... | $\partial f_2/\partial x_n$ |
| ... | ... | ... | ... | ... |
| $f_m$ | $\partial f_m/\partial x_1$ | $\partial f_m/\partial x_2$ | ... | $\partial f_m/\partial x_n$ |

Você não calculará Jacobianas manualmente para redes neurais. O PyTorch cuida disso. Mas saber que ela existe ajuda você a entender os shapes no backpropagation: se uma camada mapeia $\mathbb{R}^n$ para $\mathbb{R}^m$, sua Jacobiana é $m \times n$. O gradiente flui para trás através da transposta dessa matriz.

### Por que isso importa para redes neurais

Cada peso em uma rede neural recebe um gradiente. O gradiente diz como ajustar esse peso para reduzir a perda.

```mermaid
graph LR
    subgraph Forward["Forward Pass"]
        I["entrada"] --> W1["W1"] --> R["relu"] --> W2["W2"] --> S["softmax"] --> L["perda"]
    end
```

```mermaid
graph RL
    subgraph Backward["Backward Pass"]
        dL["dL/dloss"] --> dW2["dL/dW2"] --> d2["..."] --> dW1["dL/dW1"]
    end
```

Cada atualização de peso:
- `W1 = W1 - lr * dL/dW1`
- `W2 = W2 - lr * dL/dW2`

O forward pass calcula a previsão e a perda. O backward pass calcula o gradiente da perda em relação a cada peso. Então cada peso dá um pequeno passo morro abaixo. Repita por milhões de passos. Isso é deep learning.

```figure
derivative-tangent
```

## Construa na prática

### Passo 1: Derivada numérica do zero

```python
def numerical_derivative(f, x, h=1e-7):
    return (f(x + h) - f(x - h)) / (2 * h)

def f(x):
    return x ** 2

for x in [-2, -1, 0, 1, 2]:
    numerical = numerical_derivative(f, x)
    analytical = 2 * x
    print(f"x={x:2d}  f'(x) numerical={numerical:.6f}  analytical={analytical:.1f}")
```

A derivada numérica corresponde à analítica em muitas casas decimais.

### Passo 2: Derivadas parciais e gradientes

```python
def numerical_gradient(f, point, h=1e-7):
    gradient = []
    for i in range(len(point)):
        point_plus = list(point)
        point_minus = list(point)
        point_plus[i] += h
        point_minus[i] -= h
        partial = (f(point_plus) - f(point_minus)) / (2 * h)
        gradient.append(partial)
    return gradient

def f_multi(point):
    x, y = point
    return x**2 + 3*x*y + y**2

grad = numerical_gradient(f_multi, [1.0, 2.0])
print(f"Numerical gradient at (1,2): {[f'{g:.4f}' for g in grad]}")
print(f"Analytical gradient at (1,2): [2*1+3*2, 3*1+2*2] = [{2*1+3*2}, {3*1+2*2}]")
```

### Passo 3: Gradiente descendente para encontrar o mínimo de f(x) = x^2

```python
x = 5.0
lr = 0.1
for step in range(20):
    grad = 2 * x
    x = x - lr * grad
    print(f"step {step:2d}  x={x:8.4f}  f(x)={x**2:10.6f}")
```

Começando em $x=5$, cada passo se aproxima de $x=0$ (o mínimo).

### Passo 4: Gradiente descendente em uma função 2D

```python
def f_2d(point):
    x, y = point
    return x**2 + y**2

point = [4.0, 3.0]
lr = 0.1
for step in range(30):
    grad = numerical_gradient(f_2d, point)
    point = [p - lr * g for p, g in zip(point, grad)]
    loss = f_2d(point)
    if step % 5 == 0 or step == 29:
        print(f"step {step:2d}  point=({point[0]:7.4f}, {point[1]:7.4f})  f={loss:.6f}")
```

### Passo 5: Comparando derivadas numéricas e analíticas

```python
import math

test_functions = [
    ("x^2",      lambda x: x**2,          lambda x: 2*x),
    ("x^3",      lambda x: x**3,          lambda x: 3*x**2),
    ("sin(x)",   lambda x: math.sin(x),   lambda x: math.cos(x)),
    ("e^x",      lambda x: math.exp(x),   lambda x: math.exp(x)),
    ("1/x",      lambda x: 1/x,           lambda x: -1/x**2),
]

x = 2.0
print(f"{'Function':<12} {'Numerical':>12} {'Analytical':>12} {'Error':>12}")
print("-" * 50)
for name, f, df in test_functions:
    num = numerical_derivative(f, x)
    ana = df(x)
    err = abs(num - ana)
    print(f"{name:<12} {num:12.6f} {ana:12.6f} {err:12.2e}")
```

### Passo 6: Calculando a Hessiana numericamente

```python
def hessian_2d(f, x, y, h=1e-5):
    fxx = (f(x + h, y) - 2 * f(x, y) + f(x - h, y)) / (h ** 2)
    fyy = (f(x, y + h) - 2 * f(x, y) + f(x, y - h)) / (h ** 2)
    fxy = (f(x + h, y + h) - f(x + h, y - h) - f(x - h, y + h) + f(x - h, y - h)) / (4 * h ** 2)
    return [[fxx, fxy], [fxy, fyy]]

def saddle(x, y):
    return x ** 2 - y ** 2

def bowl(x, y):
    return x ** 2 + y ** 2

H_saddle = hessian_2d(saddle, 0.0, 0.0)
H_bowl = hessian_2d(bowl, 0.0, 0.0)
print(f"Saddle Hessian: {H_saddle}")  # [[2, 0], [0, -2]] -- sinais mistos
print(f"Bowl Hessian:   {H_bowl}")    # [[2, 0], [0, 2]]  -- ambos positivos
```

A Hessiana da função sela tem autovalores 2 e -2 (sinais mistos, confirmando um ponto de sela). A tigela tem autovalores 2 e 2 (ambos positivos, confirmando um mínimo).

### Passo 7: Aproximação de Taylor em ação

```python
import math

def taylor_approx(f, f_prime, f_double_prime, x0, h, order=2):
    result = f(x0)
    if order >= 1:
        result += f_prime(x0) * h
    if order >= 2:
        result += 0.5 * f_double_prime(x0) * h ** 2
    return result

x0 = 0.0
for h in [0.1, 0.5, 1.0, 2.0]:
    true_val = math.sin(h)
    t1 = taylor_approx(math.sin, math.cos, lambda x: -math.sin(x), x0, h, order=1)
    t2 = taylor_approx(math.sin, math.cos, lambda x: -math.sin(x), x0, h, order=2)
    print(f"h={h:.1f}  sin(h)={true_val:.4f}  order1={t1:.4f}  order2={t2:.4f}")
```

Perto de $x_0=0$, $\sin(x) \approx x$ (Taylor de primeira ordem). A aproximação é excelente para $h$ pequeno, mas falha para $h$ grande. É por isso que o gradiente descendente funciona melhor com taxas de aprendizado pequenas — cada passo assume que a aproximação linear é precisa.

### Passo 8: Por que isso importa para uma rede neural

```python
import random

random.seed(42)

w = random.gauss(0, 1)
b = random.gauss(0, 1)
lr = 0.01

xs = [1.0, 2.0, 3.0, 4.0, 5.0]
ys = [3.0, 5.0, 7.0, 9.0, 11.0]

for epoch in range(200):
    total_loss = 0
    dw = 0
    db = 0
    for x, y in zip(xs, ys):
        pred = w * x + b
        error = pred - y
        total_loss += error ** 2
        dw += 2 * error * x
        db += 2 * error
    dw /= len(xs)
    db /= len(xs)
    total_loss /= len(xs)
    w -= lr * dw
    b -= lr * db
    if epoch % 40 == 0 or epoch == 199:
        print(f"epoch {epoch:3d}  w={w:.4f}  b={b:.4f}  loss={total_loss:.6f}")

print(f"\nLearned: y = {w:.2f}x + {b:.2f}")
print(f"Actual:  y = 2x + 1")
```

Todo loop de treinamento baseado em gradiente segue esse padrão: prever, calcular a perda, calcular os gradientes, atualizar os pesos.

## Use na prática

Com NumPy, as mesmas operações são mais rápidas e mais concisas:

```python
import numpy as np

x = np.array([1, 2, 3, 4, 5], dtype=float)
y = np.array([3, 5, 7, 9, 11], dtype=float)

w, b = np.random.randn(), np.random.randn()
lr = 0.01

for epoch in range(200):
    pred = w * x + b
    error = pred - y
    loss = np.mean(error ** 2)
    dw = np.mean(2 * error * x)
    db = np.mean(2 * error)
    w -= lr * dw
    b -= lr * db

print(f"Learned: y = {w:.2f}x + {b:.2f}")
```

Você acabou de construir o gradiente descendente do zero. O PyTorch automatiza o cálculo do gradiente, mas o loop de atualização é idêntico.

## Exercícios

1. Implemente `numerical_second_derivative(f, x)` usando `numerical_derivative` chamado duas vezes. Verifique que a segunda derivada de $x^3$ em $x=2$ é 12.
2. Use gradiente descendente para encontrar o mínimo de $f(x, y) = (x - 3)^2 + (y + 1)^2$. Comece de $(0, 0)$. A resposta deve convergir para $(3, -1)$.
3. Adicione momentum ao loop de gradiente descendente: mantenha um vetor de velocidade que acumula gradientes passados. Compare a velocidade de convergência com e sem momentum em $f(x) = x^4 - 3x^2$.

### Dicas

**Exercício 1.** Defina uma função auxiliar que retorne `numerical_derivative(f, x)` e passe essa auxiliar para `numerical_derivative` novamente. Se o resultado ficar ruidoso, use um passo maior como `h=1e-4` para ambas as chamadas; o valor em $x=2$ deve ficar próximo de 12.

**Exercício 2.** Escreva o gradiente $(2(x - 3), 2(y + 1))$ ou use `numerical_gradient` e chame `gradient_descent_nd` a partir de $(0, 0)$. Imprima o ponto a cada 10 passos; ele deve se mover em direção a $(3, -1)$ e a perda deve cair para perto de 0.

**Exercício 3.** Mantenha uma velocidade `v`, atualize-a como `v = momentum * v - lr * grad` e depois some `v` a `x`. Conte quantos passos cada método precisa para chegar a um gradiente próximo de 0; o mínimo está em $x = \pm\sqrt{1.5} \approx \pm 1.225$.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Derivada | "A inclinação" | A taxa de variação de uma função em um ponto. Diz o quanto a saída muda por unidade de mudança na entrada. |
| Derivada parcial | "Derivada de uma variável" | A derivada em relação a uma variável enquanto todas as outras são mantidas constantes. |
| Gradiente | "Direção de subida mais íngreme" | Um vetor de todas as derivadas parciais. Aponta na direção que aumenta a função mais rápido. |
| Gradiente descendente | "Ir morro abaixo" | Subtrair o gradiente (vezes uma taxa de aprendizado) dos parâmetros para reduzir a perda. O núcleo do treinamento de redes neurais. |
| Taxa de aprendizado | "Tamanho do passo" | Um escalar que controla o tamanho de cada passo do gradiente descendente. Grande demais: diverge. Pequena demais: converge lentamente. |
| Regra da cadeia | "Multiplicar as derivadas" | A regra para diferenciar funções compostas: $\frac{df}{dx} = \frac{df}{dg} \cdot \frac{dg}{dx}$. A base matemática do backpropagation. |
| Jacobiana | "Matriz de derivadas" | Quando uma função mapeia vetores para vetores, a Jacobiana é a matriz de todas as derivadas parciais das saídas em relação às entradas. |
| Derivada numérica | "Diferenças finitas" | Aproximar uma derivada avaliando a função em dois pontos próximos e calculando a inclinação entre eles. |
| Backpropagation | "Autodiff em modo reverso" | Calcular gradientes camada por camada da saída para a entrada usando a regra da cadeia. Como as redes neurais aprendem. |
| Hessiana | "Matriz de segundas derivadas" | A matriz de todas as derivadas parciais de segunda ordem. Descreve a curvatura de uma função. Hessiana definida positiva em um ponto crítico significa mínimo local. |
| Série de Taylor | "Aproximação polinomial" | Aproximar uma função perto de um ponto usando suas derivadas: $f(x+h) \approx f(x) + f'(x)h + \frac{1}{2}f''(x)h^2 + \cdots$ A base para entender por que o gradiente descendente e o método de Newton funcionam. |
| Integral | "Área sob a curva" | A acumulação de uma quantidade ao longo de um intervalo. Em ML, integrais definem probabilidades, valores esperados e divergência KL. |

## Leitura complementar

- [3Blue1Brown: Essence of Calculus](https://www.3blue1brown.com/topics/calculus) - intuição visual para derivadas, integrais e regra da cadeia
- [Stanford CS231n: Backpropagation](https://cs231n.github.io/optimization-2/) - como os gradientes fluem pelas camadas de redes neurais
