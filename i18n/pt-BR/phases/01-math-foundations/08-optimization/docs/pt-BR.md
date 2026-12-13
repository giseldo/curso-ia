# Otimização

> Treinar uma rede neural nada mais é do que encontrar o fundo de um vale.

**Tipo:** Construir
**Linguagem:** Python
**Pré-requisitos:** Fase 1, Lições 04-05 (Derivadas, Gradientes)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Implementar gradiente descendente padrão, SGD com momentum e Adam do zero
- Comparar a convergência dos otimizadores na função de Rosenbrock e explicar por que o Adam adapta taxas de aprendizado por peso
- Distinguir paisagens de perda convexas de não convexas e explicar o papel dos pontos de sela em altas dimensões
- Configurar agendas de taxa de aprendizado (step decay, cosine annealing, warmup) para estabilidade no treinamento

## O problema

Você tem uma função de perda. Ela diz o quão errado seu modelo está. Você tem gradientes. Eles dizem qual direção piora a perda. Agora você precisa de uma estratégia para caminhar morro abaixo.

A abordagem ingênua é simples: mover na direção oposta ao gradiente. Escalar o passo por um número chamado taxa de aprendizado (learning rate). Repetir. Isso é gradiente descendente, e funciona. Mas "funciona" tem ressalvas. Uma taxa de aprendizado grande demais faz você passar direto pelo vale, quicando entre as paredes. Pequena demais e você se arrasta até a resposta ao longo de milhares de passos desnecessários. Atingiu um ponto de sela e você para de se mover mesmo sem ter encontrado um mínimo.

Todo otimizador em deep learning é uma resposta à mesma pergunta: como chegar ao fundo do vale mais rápido e com mais confiabilidade?

## O conceito

### O que otimização significa

Otimização é encontrar os valores de entrada que minimizam (ou maximizam) uma função. Em machine learning, a função é a perda. As entradas são os pesos do modelo. Treinamento é otimização.

```
minimizar L(w) onde:
  L = função de perda
  w = pesos do modelo (podem ser milhões de parâmetros)
```

### Gradiente descendente (padrão / vanilla)

O otimizador mais simples. Calcule o gradiente da perda em relação a cada peso. Mova cada peso na direção oposta ao seu gradiente. Escale o passo pela taxa de aprendizado.

```math
w = w - \text{lr} \cdot \text{gradient}
```

Esse é o algoritmo inteiro. Uma linha.

```mermaid
graph TD
    A["* Ponto inicial (perda alta)"] --> B["Descendo o morro, contra o gradiente"]
    B --> C["Aproximando-se do mínimo"]
    C --> D["o Mínimo (perda baixa)"]
```

### Taxa de aprendizado: o hiperparâmetro mais importante

A taxa de aprendizado controla o tamanho do passo. Ela determina tudo sobre a convergência.

```mermaid
graph LR
    subgraph TooLarge["Grande demais (lr = 1.0)"]
        A1["Passo 1"] -->|passa do ponto| A2["Passo 2"]
        A2 -->|passa do ponto| A3["Passo 3"]
        A3 -->|divergindo| A4["..."]
    end
    subgraph TooSmall["Pequena demais (lr = 0.0001)"]
        B1["Passo 1"] -->|passo minúsculo| B2["Passo 2"]
        B2 -->|passo minúsculo| B3["Passo 3"]
        B3 -->|10.000 passos depois| B4["Mínimo"]
    end
    subgraph JustRight["Ideal (lr = 0.01)"]
        C1["Início"] --> C2["..."] --> C3["Convergiu em ~100 passos"]
    end
```

Não existe fórmula para a taxa de aprendizado certa. Você a encontra por experimentação. Pontos de partida comuns: 0.001 para Adam, 0.01 para SGD com momentum.

### SGD vs. batch vs. mini-batch

O gradiente descendente padrão calcula o gradiente sobre todo o conjunto de dados antes de dar um passo. Isso é chamado de batch gradient descent. É estável, mas lento.

O gradiente descendente estocástico (SGD) calcula o gradiente em uma única amostra aleatória e dá o passo imediatamente. É ruidoso, mas rápido.

O mini-batch gradient descent fica no meio-termo. Calcule o gradiente sobre um pequeno lote (32, 64, 128, 256 amostras) e dê o passo. É isso que todo mundo realmente usa.

| Variante | Tamanho do batch | Qualidade do gradiente | Velocidade por passo | Ruído |
|----------|------------------|------------------------|----------------------|-------|
| Batch GD | Conjunto inteiro | Exato | Lenta | Nenhum |
| SGD | 1 amostra | Muito ruidoso | Rápida | Alto |
| Mini-batch | 32-256 | Boa estimativa | Equilibrada | Moderado |

O ruído no SGD e no mini-batch não é um bug. Ele ajuda a escapar de mínimos locais rasos e pontos de sela.

### Momentum: a bola rolando morro abaixo

O gradiente descendente padrão olha apenas para o gradiente atual. Se o gradiente ziguezagueia (comum em vales estreitos), o progresso é lento. O momentum resolve isso acumulando gradientes passados em um termo de velocidade.

```math
\begin{aligned}
v &= \beta \cdot v + \text{gradient} \\
w &= w - \text{lr} \cdot v
\end{aligned}
```

A analogia: uma bola rolando morro abaixo. Ela não para e recomeça a cada obstáculo. Ela ganha velocidade em direções consistentes e amortece oscilações.

```mermaid
graph TD
    subgraph Without["Sem Momentum (ziguezague, lento)"]
        W1["Início"] -->|esquerda| W2[" "]
        W2 -->|direita| W3[" "]
        W3 -->|esquerda| W4[" "]
        W4 -->|direita| W5[" "]
        W5 -->|esquerda| W6[" "]
        W6 --> W7["Mínimo"]
    end
    subgraph With["Com Momentum (suave, rápido)"]
        M1["Início"] --> M2[" "] --> M3[" "] --> M4["Mínimo"]
    end
```

`beta` (tipicamente 0.9) controla quanto histórico manter. Beta maior significa mais momentum, caminhos mais suaves, mas resposta mais lenta a mudanças de direção.

### Adam: taxas de aprendizado adaptativas

Pesos diferentes precisam de taxas de aprendizado diferentes. Um peso que raramente recebe gradientes grandes deve dar passos maiores quando finalmente os recebe. Um peso que recebe gradientes enormes constantemente deve dar passos menores.

O Adam (Adaptive Moment Estimation) rastreia duas coisas por peso:

1. Primeiro momento ($m$): média móvel dos gradientes (como o momentum)
2. Segundo momento ($v$): média móvel dos gradientes ao quadrado (magnitude do gradiente)

```math
\begin{aligned}
m &= \beta_1 \cdot m + (1 - \beta_1) \cdot \text{gradient} \\
v &= \beta_2 \cdot v + (1 - \beta_2) \cdot \text{gradient}^2 \\[4pt]
\hat{m} &= m / (1 - \beta_1^t) \quad \text{correção de viés} \\
\hat{v} &= v / (1 - \beta_2^t) \quad \text{correção de viés} \\[4pt]
w &= w - \text{lr} \cdot \hat{m} / (\sqrt{\hat{v}} + \epsilon)
\end{aligned}
```

A divisão por `sqrt(v_hat)` é a sacada principal. Pesos com gradientes grandes são divididos por um número grande (passo efetivo pequeno). Pesos com gradientes pequenos são divididos por um número pequeno (passo efetivo grande). Cada peso recebe sua própria taxa de aprendizado adaptativa.

Hiperparâmetros padrão: `lr=0.001, beta1=0.9, beta2=0.999, epsilon=1e-8`. Esses padrões funcionam bem para a maioria dos problemas.

### Agendas de taxa de aprendizado (Learning rate schedules)

Uma taxa de aprendizado fixa é um compromisso. No início do treinamento, você quer passos grandes para progredir rápido. No final do treinamento, você quer passos pequenos para ajustar fino perto do mínimo.

Agendas comuns:

| Agenda | Fórmula | Caso de uso |
|--------|---------|-------------|
| Step decay | $\text{lr} = \text{lr} \cdot \text{factor}$ a cada $N$ épocas | Simples, controle manual |
| Exponential decay | $\text{lr} = \text{lr}_0 \cdot \text{decay}^t$ | Redução suave |
| Cosine annealing | $\text{lr} = \text{lr} _{\min} + 0.5 \cdot (\text{lr} _{\max} - \text{lr} _{\min}) \cdot (1 + \cos(\pi t / T))$ | Transformers, treinamento moderno |
| Warmup + decay | Rampa linear para cima, depois decaimento | Modelos grandes, evita instabilidade inicial |

### Convexo vs. não convexo

Uma função convexa não tem mínimos locais ruins: todo mínimo local é um mínimo global. Para uma função convexa suave que possui um mínimo, o gradiente descendente com uma taxa de aprendizado pequena o suficiente converge para ele. Uma quadrática como $f(x) = x^2$ é convexa e seu mínimo é único.

Funções de perda de redes neurais são não convexas. Elas têm muitos mínimos locais, pontos de sela e regiões planas.

```mermaid
graph LR
    subgraph Convex["Convexo: Um vale, uma resposta"]
        direction TB
        CV1["Perda alta"] --> CV2["Mínimo global"]
    end
    subgraph NonConvex["Não convexo: Múltiplos vales, pontos de sela"]
        direction TB
        NC1["Início"] --> NC2["Mínimo local"]
        NC1 --> NC3["Ponto de sela"]
        NC1 --> NC4["Mínimo global"]
    end
```

Na prática, mínimos locais em redes neurais de alta dimensão raramente são um problema. A maioria dos mínimos locais tem valores de perda próximos ao mínimo global. Pontos de sela (planos em algumas direções, curvados em outras) são o verdadeiro obstáculo. Momentum e ruído dos mini-batches ajudam a escapar deles.

### Visualização da paisagem de perda

A perda é uma função de todos os pesos. Para um modelo com 1 milhão de pesos, a paisagem de perda vive em um espaço de 1.000.001 dimensões. Nós a visualizamos escolhendo duas direções aleatórias no espaço de pesos e plotando a perda ao longo dessas direções, produzindo uma superfície 2D.

```mermaid
graph TD
    HL["Região de perda alta"] --> SP["Ponto de sela"]
    HL --> LM["Mínimo local"]
    SP --> LM
    SP --> GM["Mínimo global"]
    LM -.->|"barreira rasa"| GM
    style HL fill:#ff6666,color:#000
    style SP fill:#ffcc66,color:#000
    style LM fill:#66ccff,color:#000
    style GM fill:#66ff66,color:#000
```

Mínimos agudos generalizam mal. Mínimos planos generalizam bem. Essa é uma das razões pelas quais o SGD com momentum frequentemente supera o Adam na acurácia final de teste: seu ruído evita que o modelo se acomode em mínimos agudos.

```figure
gradient-descent
```

## Construa na prática

### Passo 1: Definir uma função de teste

A função de Rosenbrock é um benchmark clássico de otimização. Seu mínimo fica em (1, 1) dentro de um vale estreito e curvado que é fácil de encontrar, mas difícil de seguir.

```math
f(x, y) = (1 - x)^2 + 100 \cdot (y - x^2)^2
```

```python
def rosenbrock(params):
    x, y = params
    return (1 - x) ** 2 + 100 * (y - x ** 2) ** 2

def rosenbrock_gradient(params):
    x, y = params
    df_dx = -2 * (1 - x) + 200 * (y - x ** 2) * (-2 * x)
    df_dy = 200 * (y - x ** 2)
    return [df_dx, df_dy]
```

### Passo 2: Gradiente descendente padrão

```python
class GradientDescent:
    def __init__(self, lr=0.001):
        self.lr = lr

    def step(self, params, grads):
        return [p - self.lr * g for p, g in zip(params, grads)]
```

### Passo 3: SGD com momentum

```python
class SGDMomentum:
    def __init__(self, lr=0.001, momentum=0.9):
        self.lr = lr
        self.momentum = momentum
        self.velocity = None

    def step(self, params, grads):
        if self.velocity is None:
            self.velocity = [0.0] * len(params)
        self.velocity = [
            self.momentum * v + g
            for v, g in zip(self.velocity, grads)
        ]
        return [p - self.lr * v for p, v in zip(params, self.velocity)]
```

### Passo 4: Adam

```python
class Adam:
    def __init__(self, lr=0.001, beta1=0.9, beta2=0.999, epsilon=1e-8):
        self.lr = lr
        self.beta1 = beta1
        self.beta2 = beta2
        self.epsilon = epsilon
        self.m = None
        self.v = None
        self.t = 0

    def step(self, params, grads):
        if self.m is None:
            self.m = [0.0] * len(params)
            self.v = [0.0] * len(params)

        self.t += 1

        self.m = [
            self.beta1 * m + (1 - self.beta1) * g
            for m, g in zip(self.m, grads)
        ]
        self.v = [
            self.beta2 * v + (1 - self.beta2) * g ** 2
            for v, g in zip(self.v, grads)
        ]

        m_hat = [m / (1 - self.beta1 ** self.t) for m in self.m]
        v_hat = [v / (1 - self.beta2 ** self.t) for v in self.v]

        return [
            p - self.lr * mh / (vh ** 0.5 + self.epsilon)
            for p, mh, vh in zip(params, m_hat, v_hat)
        ]
```

### Passo 5: Executar e comparar

```python
def optimize(optimizer, func, grad_func, start, steps=5000):
    params = list(start)
    history = [params[:]]
    for _ in range(steps):
        grads = grad_func(params)
        params = optimizer.step(params, grads)
        history.append(params[:])
    return history

start = [-1.0, 1.0]

gd_history = optimize(GradientDescent(lr=0.0005), rosenbrock, rosenbrock_gradient, start)
sgd_history = optimize(SGDMomentum(lr=0.0001, momentum=0.9), rosenbrock, rosenbrock_gradient, start)
adam_history = optimize(Adam(lr=0.01), rosenbrock, rosenbrock_gradient, start)

for name, history in [("GD", gd_history), ("SGD+M", sgd_history), ("Adam", adam_history)]:
    final = history[-1]
    loss = rosenbrock(final)
    print(f"{name:6s} -> x={final[0]:.6f}, y={final[1]:.6f}, loss={loss:.8f}")
```

Saída esperada: o Adam converge mais rápido. O SGD com momentum segue um caminho mais suave. O GD padrão faz progresso lento ao longo do vale estreito.

## Use na prática

Na prática, use otimizadores do PyTorch ou JAX. Eles lidam com grupos de parâmetros, weight decay, gradient clipping e aceleração em GPU.

```python
import torch

model = torch.nn.Linear(784, 10)

sgd = torch.optim.SGD(model.parameters(), lr=0.01, momentum=0.9)
adam = torch.optim.Adam(model.parameters(), lr=0.001)
adamw = torch.optim.AdamW(model.parameters(), lr=0.001, weight_decay=0.01)

scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(adam, T_max=100)
```

Regras práticas:

- Comece com Adam (lr=0.001). Funciona para a maioria dos problemas sem ajustes.
- Troque para SGD com momentum (lr=0.01, momentum=0.9) quando precisar da melhor acurácia final e puder investir em ajustes.
- Use AdamW (Adam com weight decay desacoplado) para transformers.
- Sempre use uma agenda de taxa de aprendizado para treinamentos mais longos que algumas épocas.
- Se o treinamento estiver instável, reduza a taxa de aprendizado. Se estiver lento demais, aumente-a.

## Entregue

Esta lição produz um prompt para escolher o otimizador certo. Veja `outputs/prompt-optimizer-guide.md`.

As classes de otimizadores construídas aqui reaparecem na Fase 3 quando treinamos uma rede neural do zero.

## Exercícios

1. **Varredura de taxa de aprendizado.** Execute o gradiente descendente padrão na função de Rosenbrock com taxas de aprendizado [0.0001, 0.0005, 0.001, 0.005, 0.01]. Plote ou imprima a perda final após 5000 passos para cada uma. Encontre a maior taxa de aprendizado que ainda converge.

2. **Comparação de momentum.** Execute o SGD com valores de momentum [0.0, 0.5, 0.9, 0.99] na função de Rosenbrock. Registre a perda a cada passo. Qual valor de momentum converge mais rápido? Qual passa do ponto (overshoots)?

3. **Fuga de ponto de sela.** Defina a função $f(x, y) = x^2 - y^2$ (um ponto de sela na origem). Comece em (0.01, 0.01). Compare como GD padrão, SGD com momentum e Adam se comportam. Qual escapa do ponto de sela?

4. **Implemente decaimento de taxa de aprendizado.** Adicione uma agenda de decaimento exponencial à classe GradientDescent: `lr = lr_0 * 0.999^step`. Compare a convergência com e sem decaimento na função de Rosenbrock.

### Dicas

**Exercício 1.** Faça um loop sobre as taxas de aprendizado, crie um `GradientDescent(lr=...)` para cada uma e passe para `optimize` com `rosenbrock` e `rosenbrock_gradient`. Uma execução que diverge mostra uma perda que cresce ou vira `nan`; o mínimo está em $(1, 1)$ com perda 0.

**Exercício 2.** Crie `SGDMomentum(momentum=m)` para cada valor e registre a perda após cada passo. Use `find_convergence_step` para comparar a velocidade e procure perdas que sobem e descem para identificar overshoot.

**Exercício 3.** Escreva o gradiente $(2x, -2y)$ e execute os três otimizadores a partir de (0.01, 0.01). Imprima $y$ a cada 100 passos: o otimizador que escapa é aquele onde $\lvert y \rvert$ cresce bastante.

**Exercício 4.** Armazene `lr_0` e um contador de passos em `GradientDescent`, e calcule `lr = lr_0 * 0.999 ** step` dentro de `step`. Imprima a taxa de aprendizado no passo 0 e no passo 1000; ela deve cair de `lr_0` para cerca de $0.37 \times \text{lr}_0$.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Gradiente descendente | "Ir morro abaixo" | Atualizar pesos subtraindo o gradiente escalado pela taxa de aprendizado. O otimizador mais básico. |
| Taxa de aprendizado | "Tamanho do passo" | Um escalar que controla o quanto cada atualização move os pesos. Grande demais causa divergência. Pequena demais desperdiça computação. |
| Momentum | "Continuar rolando" | Acumular gradientes passados em um vetor de velocidade. Amortece oscilações e acelera o movimento em direções consistentes. |
| SGD | "Amostragem aleatória" | Gradiente descendente estocástico. Calcular o gradiente em um subconjunto aleatório em vez do conjunto completo. Quase sempre significa mini-batch SGD na prática. |
| Mini-batch | "Um pedaço dos dados" | Um pequeno subconjunto dos dados de treinamento (32-256 amostras) usado para estimar o gradiente. Equilibra velocidade e precisão do gradiente. |
| Adam | "O otimizador padrão" | Adaptive Moment Estimation. Rastreia médias móveis por peso dos gradientes e dos gradientes ao quadrado para dar a cada peso sua própria taxa de aprendizado. |
| Correção de viés | "Corrigir a partida fria" | O primeiro e o segundo momentos do Adam são inicializados em zero. A correção de viés divide por $(1 - \beta^t)$ para compensar nos passos iniciais. |
| Agenda de taxa de aprendizado | "Mudar lr ao longo do tempo" | Uma função que ajusta a taxa de aprendizado durante o treinamento. Passos grandes no início, passos pequenos no final. |
| Função convexa | "Um único vale" | Uma função onde qualquer mínimo local é o mínimo global. O gradiente descendente sempre o encontra. Perdas de redes neurais não são convexas. |
| Ponto de sela | "Plano, mas não é um mínimo" | Um ponto onde o gradiente é zero, mas é um mínimo em algumas direções e um máximo em outras. Comum em altas dimensões. |
| Paisagem de perda | "O terreno" | A função de perda plotada sobre o espaço de pesos. Visualizada fatiando ao longo de duas direções aleatórias. |
| Convergência | "Chegar lá" | O otimizador atingiu um ponto onde passos adicionais não reduzem significativamente a perda. |

## Leitura complementar

- [Sebastian Ruder: An overview of gradient descent optimization algorithms](https://ruder.io/optimizing-gradient-descent/) - levantamento abrangente de todos os principais otimizadores
- [Why Momentum Really Works (Distill)](https://distill.pub/2017/momentum/) - visualização interativa da dinâmica do momentum
- [Adam: A Method for Stochastic Optimization (Kingma & Ba, 2014)](https://arxiv.org/abs/1412.6980) - o artigo original do Adam, legível e curto
- [Visualizing the Loss Landscape of Neural Nets (Li et al., 2018)](https://arxiv.org/abs/1712.09913) - o artigo que mostrou mínimos agudos vs. planos
