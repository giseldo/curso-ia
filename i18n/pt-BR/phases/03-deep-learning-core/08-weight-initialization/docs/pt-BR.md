# Inicialização de Pesos e Estabilidade de Treinamento

> Inicialize errado e o treinamento nunca começa. Inicialize certo e 50 camadas treinam tão suavemente quanto 3.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Lição 03.04 (Funções de Ativação), Lição 03.07 (Regularização)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar estratégias de inicialização zero, aleatória, Xavier/Glorot e Kaiming/He e medir seu efeito nas magnitudes de ativação através de 50 camadas
- Derivar por que a inicialização Xavier usa $\mathrm{Var}(w) = 2/(\text{fan}_{\text{in}} + \text{fan}_{\text{out}})$ e a Kaiming usa $\mathrm{Var}(w) = 2/\text{fan}_{\text{in}}$
- Demonstrar o problema da simetria com a inicialização zero e explicar por que apenas uma escala aleatória é insuficiente
- Combinar a estratégia de inicialização correta com a função de ativação: Xavier para sigmoide/tanh, Kaiming para ReLU/GELU

## O problema

Inicialize todos os pesos com zero. Nada aprende. Cada neurônio calcula a mesma função, recebe o mesmo gradiente e atualiza de forma idêntica. Após 10.000 épocas, sua camada oculta de 512 neurônios ainda é composta por 512 cópias do mesmo neurônio. Você pagou por 512 parâmetros e recebeu 1.

Inicialize-os muito grandes. As ativações explodem através da rede. Na camada 10, os valores atingem `1e15`. Na camada 20, eles transbordam para infinito. Os gradientes seguem a mesma trajetória ao contrário.

Inicialize-os aleatoriamente a partir de uma distribuição normal padrão. Funciona para 3 camadas. Com 50 camadas, o sinal colapsa para zero ou detona para o infinito dependendo de a escala aleatória ter sido ligeiramente pequena demais ou grande demais. A fronteira entre "funciona" e "quebrado" é fina como uma navalha.

A inicialização de pesos é a decisão mais subestimada em deep learning. Arquitetura ganha artigos. Otimizadores ganham posts de blog. Inicialização ganha uma nota de rodapé. Mas erre nela e nada mais importa -- sua rede está morta antes mesmo de o treinamento começar.

## O conceito

### O problema da simetria

Cada neurônio em uma camada tem a mesma estrutura: multiplica entradas por pesos, soma viés, aplica ativação. Se todos os pesos começam com o mesmo valor (zero é o caso extremo), cada neurônio calcula a mesma saída. Durante o backpropagation, cada neurônio recebe o mesmo gradiente. Durante o passo de atualização, cada neurônio muda pela mesma quantidade.

Você está preso. A rede tem centenas de parâmetros, mas todos se movem em sincronia. Isso se chama simetria, e a inicialização aleatória é a maneira de força bruta de quebrá-la. Cada neurônio começa em um ponto diferente no espaço de pesos, então cada um aprende uma feature diferente.

Mas "aleatório" não basta. A *escala* da aleatoriedade determina se a rede treina.

### Propagação de variância através das camadas

Considere uma única camada com `fan_in` entradas:

```math
z = w_1 x_1 + w_2 x_2 + \cdots + w_n x_n
```

Se cada peso $w_i$ for sorteado de uma distribuição com variância $\mathrm{Var}(w)$ e cada entrada $x_i$ tiver variância $\mathrm{Var}(x)$, a variância da saída é:

```math
\mathrm{Var}(z) = \text{fan}_{\text{in}} \cdot \mathrm{Var}(w) \cdot \mathrm{Var}(x)
```

Se $\mathrm{Var}(w) = 1$ e $\text{fan}_{\text{in}} = 512$, a variância da saída é 512x a variância da entrada. Após 10 camadas: $512^{10} = 1.2 \times 10^{27}$. Seu sinal explodiu.

Se $\mathrm{Var}(w) = 0.001$, a variância da saída encolhe por $0.001 \cdot 512 = 0.512$ por camada. Após 10 camadas: $0.512^{10} = 0.00013$. Seu sinal desapareceu.

O objetivo: escolher $\mathrm{Var}(w)$ de modo que $\mathrm{Var}(z) = \mathrm{Var}(x)$. A magnitude do sinal permanece constante através das camadas.

### Inicialização Xavier/Glorot

Glorot e Bengio (2010) derivaram a solução para ativações sigmoide e tanh. Para manter a variância constante tanto no forward quanto no backward pass:

```math
\mathrm{Var}(w) = \frac{2}{\text{fan}_{\text{in}} + \text{fan}_{\text{out}}}
```

Na prática, os pesos são sorteados de:

```math
w \sim \text{Uniform}(-\text{limit}, \text{limit}) \quad \text{where } \text{limit} = \sqrt{\frac{6}{\text{fan}_{\text{in}} + \text{fan}_{\text{out}}}}
```

ou:

```math
w \sim \text{Normal}\left(0, \sqrt{\frac{2}{\text{fan}_{\text{in}} + \text{fan}_{\text{out}}}}\right)
```

Isso funciona porque sigmoide e tanh são aproximadamente lineares perto de zero, onde ativações devidamente inicializadas vivem. A variância permanece estável através de dezenas de camadas.

### Inicialização Kaiming/He

O ReLU mata metade das saídas (tudo que é negativo vira zero). O `fan_in` efetivo cai pela metade porque, em média, metade das entradas é zerada. A inicialização Xavier não leva isso em conta -- ela subestima a variância necessária.

He et al. (2015) ajustaram a fórmula:

```math
\mathrm{Var}(w) = \frac{2}{\text{fan}_{\text{in}}}
```

Os pesos são sorteados de:

```math
w \sim \text{Normal}\left(0, \sqrt{\frac{2}{\text{fan}_{\text{in}}}}\right)
```

O fator de 2 compensa o ReLU zerar metade das ativações. Sem ele, o sinal encolhe ~0.5x por camada. Com 50 camadas: $0.5^{50} = 8.8 \times 10^{-16}$. A inicialização Kaiming evita isso.

### Inicialização de Transformers

O GPT-2 introduziu um padrão diferente. Conexões residuais somam a saída de cada subcamada à sua entrada:

```math
x = x + \text{sublayer}(x)
```

Cada adição aumenta a variância. Com $N$ camadas residuais, a variância cresce proporcionalmente a $N$. O GPT-2 escala os pesos das camadas residuais por $1/\sqrt{2N}$, onde $N$ é o número de camadas. Isso mantém a magnitude do sinal acumulado estável.

O Llama 3 (405B parâmetros, 126 camadas) usa um esquema semelhante. Sem essa escala, o fluxo residual cresceria sem limites através das 126 camadas de blocos de atenção e *feedforward*.

```mermaid
flowchart TD
    subgraph "Zero Init"
        Z1["Camada 1<br/>Todos pesos = 0"] --> Z2["Camada 2<br/>Todos neurônios idênticos"]
        Z2 --> Z3["Camada 3<br/>Ainda idênticos"]
        Z3 --> ZR["Resultado: 1 neurônio efetivo<br/>independente da largura"]
    end

    subgraph "Xavier Init"
        X1["Camada 1<br/>Var = 2/(fan_in+fan_out)"] --> X2["Camada 2<br/>Sinal estável"]
        X2 --> X3["Camada 50<br/>Sinal estável"]
        X3 --> XR["Resultado: Treina com<br/>sigmoid/tanh"]
    end

    subgraph "Kaiming Init"
        K1["Camada 1<br/>Var = 2/fan_in"] --> K2["Camada 2<br/>Sinal estável"]
        K2 --> K3["Camada 50<br/>Sinal estável"]
        K3 --> KR["Resultado: Treina com<br/>ReLU/GELU"]
    end
```

### Magnitude de ativação através de 50 camadas

```mermaid
graph LR
    subgraph "Magnitude Média de Ativação"
        direction LR
        L1["Camada 1"] --> L10["Camada 10"] --> L25["Camada 25"] --> L50["Camada 50"]
    end

    subgraph "Resultados"
        R1["Aleatória N(0,1): EXPLODE na camada 5"]
        R2["Aleatória N(0,0.01): Desaparece na camada 10"]
        R3["Xavier + Sigmoid: ~1.0 na camada 50"]
        R4["Kaiming + ReLU: ~1.0 na camada 50"]
    end
```

### Escolhendo a inicialização certa

```mermaid
flowchart TD
    Start["Qual ativação?"] --> Act{"Tipo de ativação?"}

    Act -->|"Sigmoid / Tanh"| Xavier["Xavier/Glorot<br/>Var = 2/(fan_in + fan_out)"]
    Act -->|"ReLU / Leaky ReLU"| Kaiming["Kaiming/He<br/>Var = 2/fan_in"]
    Act -->|"GELU / Swish"| Kaiming2["Kaiming/He<br/>(mesmo que ReLU)"]
    Act -->|"Residual de Transformer"| GPT["Escalar por 1/sqrt(2N)<br/>N = núm camadas"]

    Xavier --> Check["Verificar: magnitudes de ativação<br/>ficam entre 0.5 e 2.0<br/>em todas as camadas"]
    Kaiming --> Check
    Kaiming2 --> Check
    GPT --> Check
```

```figure
weight-init-variance
```

## Construa na prática

### Passo 1: Estratégias de inicialização

Quatro maneiras de inicializar uma matriz de pesos. Cada uma retorna uma lista de listas (uma matriz 2D) com `fan_in` colunas e `fan_out` linhas.

```python
import math
import random


def zero_init(fan_in, fan_out):
    return [[0.0 for _ in range(fan_in)] for _ in range(fan_out)]


def random_init(fan_in, fan_out, scale=1.0):
    return [[random.gauss(0, scale) for _ in range(fan_in)] for _ in range(fan_out)]


def xavier_init(fan_in, fan_out):
    std = math.sqrt(2.0 / (fan_in + fan_out))
    return [[random.gauss(0, std) for _ in range(fan_in)] for _ in range(fan_out)]


def kaiming_init(fan_in, fan_out):
    std = math.sqrt(2.0 / fan_in)
    return [[random.gauss(0, std) for _ in range(fan_in)] for _ in range(fan_out)]
```

### Passo 2: Funções de ativação

Precisamos de sigmoide, tanh e ReLU para testar cada estratégia de inicialização com sua ativação pretendida.

```python
def sigmoid(x):
    x = max(-500, min(500, x))
    return 1.0 / (1.0 + math.exp(-x))


def tanh_act(x):
    return math.tanh(x)


def relu(x):
    return max(0.0, x)
```

### Passo 3: Forward Pass através de 50 camadas

Passe dados aleatórios através de uma rede profunda e meça a magnitude média de ativação em cada camada.

```python
def forward_deep(init_fn, activation_fn, n_layers=50, width=64, n_samples=100):
    random.seed(42)
    layer_magnitudes = []

    inputs = [[random.gauss(0, 1) for _ in range(width)] for _ in range(n_samples)]

    for layer_idx in range(n_layers):
        weights = init_fn(width, width)
        biases = [0.0] * width

        new_inputs = []
        for sample in inputs:
            output = []
            for neuron_idx in range(width):
                z = sum(weights[neuron_idx][j] * sample[j] for j in range(width)) + biases[neuron_idx]
                output.append(activation_fn(z))
            new_inputs.append(output)
        inputs = new_inputs

        magnitudes = []
        for sample in inputs:
            magnitudes.append(sum(abs(v) for v in sample) / width)
        mean_mag = sum(magnitudes) / len(magnitudes)
        layer_magnitudes.append(mean_mag)

    return layer_magnitudes
```

### Passo 4: O experimento

Execute todas as combinações: zero init, random N(0,1), random N(0,0.01), Xavier com sigmoide, Xavier com tanh, Kaiming com ReLU. Imprima a magnitude nas camadas-chave.

```python
def run_experiment():
    configs = [
        ("Zero init + Sigmoid", lambda fi, fo: zero_init(fi, fo), sigmoid),
        ("Random N(0,1) + ReLU", lambda fi, fo: random_init(fi, fo, 1.0), relu),
        ("Random N(0,0.01) + ReLU", lambda fi, fo: random_init(fi, fo, 0.01), relu),
        ("Xavier + Sigmoid", xavier_init, sigmoid),
        ("Xavier + Tanh", xavier_init, tanh_act),
        ("Kaiming + ReLU", kaiming_init, relu),
    ]

    print(f"{'Strategy':<30} {'L1':>10} {'L5':>10} {'L10':>10} {'L25':>10} {'L50':>10}")
    print("-" * 80)

    for name, init_fn, act_fn in configs:
        mags = forward_deep(init_fn, act_fn)
        row = f"{name:<30}"
        for idx in [0, 4, 9, 24, 49]:
            val = mags[idx]
            if val > 1e6:
                row += f" {'EXPLODED':>10}"
            elif val < 1e-6:
                row += f" {'VANISHED':>10}"
            else:
                row += f" {val:>10.4f}"
        print(row)
```

### Passo 5: Demonstração de simetria

Mostre que a inicialização zero produz neurônios idênticos.

```python
def symmetry_demo():
    random.seed(42)
    weights = zero_init(2, 4)
    biases = [0.0] * 4

    inputs = [0.5, -0.3]
    outputs = []
    for neuron_idx in range(4):
        z = sum(weights[neuron_idx][j] * inputs[j] for j in range(2)) + biases[neuron_idx]
        outputs.append(sigmoid(z))

    print("\nSymmetry Demo (4 neurons, zero init):")
    for i, out in enumerate(outputs):
        print(f"  Neuron {i}: output = {out:.6f}")
    all_same = all(abs(outputs[i] - outputs[0]) < 1e-10 for i in range(len(outputs)))
    print(f"  All identical: {all_same}")
    print(f"  Effective parameters: 1 (not {len(weights) * len(weights[0])})")
```

### Passo 6: Relatório de magnitude camada por camada

Imprima um gráfico de barras visual das magnitudes de ativação através das 50 camadas.

```python
def magnitude_report(name, magnitudes):
    print(f"\n{name}:")
    for i, mag in enumerate(magnitudes):
        if i % 5 == 0 or i == len(magnitudes) - 1:
            if mag > 1e6:
                bar = "X" * 50 + " EXPLODED"
            elif mag < 1e-6:
                bar = "." + " VANISHED"
            else:
                bar_len = min(50, max(1, int(mag * 10)))
                bar = "#" * bar_len
            print(f"  Layer {i+1:3d}: {bar} ({mag:.6f})")
```

## Use na prática

O PyTorch fornece essas funções integradas:

```python
import torch
import torch.nn as nn

layer = nn.Linear(512, 256)

nn.init.xavier_uniform_(layer.weight)
nn.init.xavier_normal_(layer.weight)

nn.init.kaiming_uniform_(layer.weight, nonlinearity='relu')
nn.init.kaiming_normal_(layer.weight, nonlinearity='relu')

nn.init.zeros_(layer.bias)
```

Quando você chama `nn.Linear(512, 256)`, o PyTorch usa por padrão a inicialização uniforme de Kaiming. É por isso que a maioria das redes simples "simplesmente funciona" -- o PyTorch já fez a escolha certa. Mas quando você constrói arquiteturas customizadas ou vai além de 20 camadas, você precisa entender o que está acontecendo e potencialmente sobrescrever o padrão.

Para transformers, modelos do HuggingFace tipicamente lidam com a inicialização no método `_init_weights`. A implementação do GPT-2 escala projeções residuais por $1/\sqrt{N}$. Se você está construindo um transformer do zero, precisa adicionar isso por conta própria.

## Entregue

Esta lição produz:
- `outputs/prompt-init-strategy.md` -- um prompt que diagnostica problemas de inicialização de pesos e recomenda a estratégia certa

## Exercícios

1. Adicione a inicialização LeCun ($\mathrm{Var} = 1/\text{fan}_{\text{in}}$, projetada para a ativação SELU). Execute o experimento de 50 camadas com LeCun init + tanh e compare com Xavier + tanh.

2. Implemente a escala residual do GPT-2: multiplique a saída de cada camada por $1/\sqrt{2N}$ antes de somar ao fluxo residual. Execute 50 camadas com e sem escala, e meça o quão rápido a magnitude residual cresce.

3. Crie uma função de "verificação de saúde de init" que recebe as dimensões das camadas e o tipo de ativação de uma rede, e então recomenda a inicialização correta e avisa se a inicialização atual causará problemas.

4. Execute o experimento com $\text{fan}_{\text{in}} = 16$ vs $\text{fan}_{\text{in}} = 1024$. Xavier e Kaiming se adaptam ao `fan_in`, mas a inicialização aleatória não. Mostre como a lacuna entre "funciona" e "quebra" aumenta com camadas maiores.

5. Implemente a inicialização ortogonal (gere uma matriz aleatória, calcule sua SVD, use a matriz ortogonal U). Compare com Kaiming para redes ReLU em 50 camadas.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Inicialização de pesos | "Definir pesos iniciais aleatoriamente" | A estratégia para escolher valores iniciais de pesos que determina se uma rede pode sequer treinar |
| Quebra de simetria | "Tornar os neurônios diferentes" | Usar inicialização aleatória para garantir que neurônios aprendam features distintas em vez de calcular funções idênticas |
| Fan-in | "Número de entradas de um neurônio" | O número de conexões de entrada, que determina como a variância de entrada se acumula na soma ponderada |
| Fan-out | "Número de saídas de um neurônio" | O número de conexões de saída, relevante para manter a variância do gradiente durante o backpropagation |
| Xavier/Glorot init | "A inicialização da sigmoide" | $\mathrm{Var}(w) = 2/(\text{fan}_{\text{in}} + \text{fan}_{\text{out}})$, projetada para preservar a variância através das ativações sigmoide e tanh |
| Kaiming/He init | "A inicialização do ReLU" | $\mathrm{Var}(w) = 2/\text{fan}_{\text{in}}$, leva em conta o ReLU zerar metade das ativações |
| Propagação de variância | "Como sinais crescem ou encolhem nas camadas" | A análise matemática de como a variância da ativação muda camada por camada com base na escala dos pesos |
| Escala residual | "O truque de init do GPT-2" | Escalar pesos de conexões residuais por $1/\sqrt{2N}$ para evitar crescimento de variância através de $N$ camadas transformer |
| Rede morta | "Nada treina" | Uma rede onde uma inicialização ruim faz com que todos os gradientes sejam zero ou todas as ativações saturem |
| Ativações explosivas | "Valores vão para o infinito" | Quando a variância dos pesos é muito alta, fazendo as magnitudes de ativação crescerem exponencialmente através das camadas |

## Leitura adicional

- Glorot & Bengio, "Understanding the difficulty of training deep feedforward neural networks" (2010) -- o artigo original da inicialização Xavier com análise de variância
- He et al., "Delving Deep into Rectifiers" (2015) -- introduziu a inicialização Kaiming para redes ReLU
- Radford et al., "Language Models are Unsupervised Multitask Learners" (2019) -- artigo do GPT-2 com inicialização de escala residual
- Mishkin & Matas, "All You Need is a Good Init" (2016) -- inicialização sequencial por camada com variância unitária, uma alternativa empírica às fórmulas analíticas
