# Agendamentos de Taxa de Aprendizado e Warmup

> A taxa de aprendizado é o hiperparâmetro mais importante de todos. Não é a arquitetura. Não é o tamanho do dataset. Não é a função de ativação. É a taxa de aprendizado. Se você não ajustar mais nada, ajuste isso.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Lição 03.06 (Otimizadores), Lição 03.08 (Inicialização de Pesos)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar agendamentos de taxa de aprendizado constante, *step decay*, *cosine annealing*, *warmup + cosine* e *1cycle* do zero
- Demonstrar os três modos de falha na seleção da taxa de aprendizado: divergência (alta demais), estagnação (baixa demais) e oscilação (sem decaimento)
- Explicar por que o *warmup* é necessário para otimizadores baseados em Adam e como ele estabiliza o treinamento inicial
- Comparar a velocidade de convergência entre todos os cinco agendamentos na mesma tarefa e selecionar o apropriado para um dado orçamento de treinamento

## O problema

Defina a taxa de aprendizado como 0.1. O treinamento diverge -- a perda salta para o infinito em 3 passos. Defina como 0.0001. O treinamento rasteja -- após 100 épocas, o modelo mal saiu do lugar aleatório. Defina como 0.01. O treinamento funciona por 50 épocas, e então a perda oscila ao redor de um mínimo que nunca consegue alcançar porque os passos são grandes demais.

A taxa de aprendizado ótima não é uma constante. Ela muda durante o treinamento. No início, você quer passos grandes para cobrir terreno rapidamente. No final do treinamento, você quer passos minúsculos para se acomodar em um mínimo preciso. A diferença entre um modelo com 90% de acurácia e um com 95% de acurácia muitas vezes é apenas o agendamento (*schedule*).

Todo grande modelo publicado nos últimos três anos usa um agendamento de taxa de aprendizado. O Llama 3 usou pico `lr=3e-4` com 2000 passos de *warmup* e decaimento cosseno até `3e-5`. O GPT-3 usou `lr=6e-4` com *warmup* ao longo de 375 milhões de tokens. Essas não são escolhas arbitrárias. São o resultado de varreduras extensivas de hiperparâmetros que custaram milhões de dólares.

Você precisa entender agendamentos porque os padrões não funcionarão para o seu problema. Quando você faz *fine-tuning* em um modelo pré-treinado, o agendamento certo é diferente do treinamento do zero. Quando você aumenta o tamanho do lote, o período de *warmup* precisa mudar. Quando o treinamento quebra no passo 10.000, você precisa saber se é um problema de agendamento ou outra coisa.

## O conceito

### Taxa de aprendizado constante

A abordagem mais simples. Escolha um número e use-o em cada passo.

```math
\text{lr}(t) = \text{lr}_0
```

Raramente é ótima. Ou é alta demais para o final do treinamento (oscilação ao redor do mínimo) ou baixa demais para o início (computação desperdiçada em passos minúsculos). Funciona bem para modelos pequenos e depuração. Uma escolha terrível para qualquer coisa que treine por mais de uma hora.

### Step Decay

A abordagem clássica da era ResNet. Corte a taxa de aprendizado por um fator (geralmente 10x) em épocas fixas.

```math
\text{lr}(t) = \text{lr}_0 \cdot \gamma^{\lfloor \text{epoch} / \text{step\_size} \rfloor}
```

Onde $\gamma = 0.1$ e `step_size = 30` significa: `lr` cai 10x a cada 30 épocas. A ResNet-50 usou isso -- `lr=0.1`, caindo 10x nas épocas 30, 60 e 90.

O problema: os pontos ótimos de decaimento dependem do dataset e da arquitetura. Mude para um problema diferente e você precisa reajustar quando reduzir. As transições são abruptas -- a perda pode dar um pico quando a taxa muda repentinamente.

### Cosine Annealing

Decaimento suave da taxa de aprendizado máxima até um mínimo, seguindo uma curva cosseno:

```math
\text{lr}(t) = \text{lr}_{\min} + 0.5 \cdot (\text{lr}_{\max} - \text{lr}_{\min}) \cdot \left(1 + \cos\left(\frac{\pi t}{T}\right)\right)
```

Onde $t$ é o passo atual e $T$ é o número total de passos.

Em $t=0$, o termo cosseno é 1, então $\text{lr} = \text{lr}_{\max}$. Em $t=T$, o termo cosseno é -1, então $\text{lr} = \text{lr}_{\min}$. O decaimento é suave no início, acelera no meio e se torna suave novamente perto do fim.

Esse é o padrão para a maioria das execuções de treinamento modernas. Nenhum hiperparâmetro para ajustar além de $\text{lr}_{\max}$ e $\text{lr}_{\min}$. O formato cosseno corresponde à observação empírica de que a maior parte do aprendizado acontece no meio do treinamento -- você quer tamanhos de passo razoáveis durante esse período crítico.

### Warmup: Por que começar pequeno

O Adam e outros otimizadores adaptativos mantêm estimativas móveis da média e da variância do gradiente. No passo 0, essas estimativas são inicializadas com zero. As primeiras atualizações de gradiente são baseadas em estatísticas ruins. Se sua taxa de aprendizado for grande durante esse período, o modelo dá passos enormes e mal direcionados.

O *warmup* corrige isso. Comece com uma taxa de aprendizado minúscula (frequentemente `lr_max / warmup_steps` ou até zero) e suba linearmente até $\text{lr}_{\max}$ ao longo dos primeiros $N$ passos. Quando você atingir a taxa de aprendizado total, as estatísticas do Adam já estarão estabilizadas.

```math
\text{lr}(t) = \text{lr}_{\max} \cdot \frac{t}{\text{warmup\_steps}} \quad \text{for } t < \text{warmup\_steps}
```

*Warmup* típico: 1-5% do total de passos de treinamento. O Llama 3 treinou por ~1,8 trilhão de tokens e fez *warmup* por 2000 passos. O GPT-3 fez *warmup* ao longo de 375 milhões de tokens.

### Warmup Linear + Decaimento Cosseno

O padrão moderno. Suba linearmente, depois decaia com cosseno:

```
if t < warmup_steps:
    lr(t) = lr_max * (t / warmup_steps)
else:
    progress = (t - warmup_steps) / (total_steps - warmup_steps)
    lr(t) = lr_min + 0.5 * (lr_max - lr_min) * (1 + cos(pi * progress))
```

É isso que Llama, GPT, PaLM e a maioria dos transformers modernos usam. O *warmup* previne a instabilidade inicial. O decaimento cosseno acomoda o modelo em um bom mínimo.

### Política 1cycle

A descoberta de Leslie Smith (2018): suba a taxa de aprendizado de um valor baixo até um valor alto na primeira metade do treinamento, e depois reduza-a novamente na segunda metade. Contraintuitivo -- por que você *aumentaria* a taxa de aprendizado no meio do caminho?

A teoria: uma taxa de aprendizado alta atua como regularização ao adicionar ruído à trajetória de otimização. O modelo explora mais a paisagem de perda durante a fase de subida, encontrando bacias melhores. A fase de descida então refina dentro da melhor bacia encontrada.

```
Fase 1 (0 a T/2):    lr sobe de lr_max/25 até lr_max
Fase 2 (T/2 a T):    lr desce de lr_max até lr_max/10000
```

O *1cycle* frequentemente treina mais rápido que o *cosine annealing* para um orçamento de computação fixo. A contrapartida: você precisa saber o número total de passos com antecedência.

### Formatos dos agendamentos

```mermaid
graph LR
    subgraph "Constante"
        C1["lr"] --- C2["lr"] --- C3["lr"]
    end

    subgraph "Step Decay"
        S1["0.1"] --- S2["0.1"] --- S3["0.01"] --- S4["0.001"]
    end

    subgraph "Cosine Annealing"
        CS1["lr_max"] --> CS2["gradual"] --> CS3["íngreme"] --> CS4["lr_min"]
    end

    subgraph "Warmup + Cosine"
        WC1["0"] --> WC2["lr_max"] --> WC3["cosseno"] --> WC4["lr_min"]
    end
```

### Fluxograma de decisão

```mermaid
flowchart TD
    Start["Escolhendo um agendamento de LR"] --> Know{"Sabe o total de<br/>passos de treino?"}

    Know -->|"Sim"| Budget{"Orçamento de computação?"}
    Know -->|"Não"| Constant["Use LR constante<br/>com decaimento manual"]

    Budget -->|"Grande (dias/semanas)"| WarmCos["Warmup + Cosine Decay<br/>(padrão Llama/GPT)"]
    Budget -->|"Pequeno (horas)"| OneCycle["Política 1cycle<br/>(convergência mais rápida)"]
    Budget -->|"Moderado"| Cosine["Cosine Annealing<br/>(padrão seguro)"]

    WarmCos --> Warmup["Warmup = 1-5% dos passos"]
    OneCycle --> FindLR["Encontre lr_max com LR range test"]
    Cosine --> MinLR["Defina lr_min = lr_max / 10"]
```

### Números reais de modelos publicados

```mermaid
graph TD
    subgraph "Configs de LR Publicadas"
        L3["Llama 3 (405B)<br/>Pico: 3e-4<br/>Warmup: 2000 passos<br/>Agendamento: Cosseno até 3e-5"]
        G3["GPT-3 (175B)<br/>Pico: 6e-4<br/>Warmup: 375M tokens<br/>Agendamento: Cosseno até 0"]
        R50["ResNet-50<br/>Pico: 0.1<br/>Warmup: nenhum<br/>Agendamento: Step decay x0.1 em 30,60,90"]
        B["BERT (340M)<br/>Pico: 1e-4<br/>Warmup: 10K passos<br/>Agendamento: Decaimento linear"]
    end
```

```figure
lr-schedule
```

## Construa na prática

### Passo 1: Funções de agendamento

Cada função recebe o passo atual e retorna a taxa de aprendizado naquele passo.

```python
import math


def constant_schedule(step, lr=0.01, **kwargs):
    return lr


def step_decay_schedule(step, lr=0.1, step_size=100, gamma=0.1, **kwargs):
    return lr * (gamma ** (step // step_size))


def cosine_schedule(step, lr=0.01, total_steps=1000, lr_min=1e-5, **kwargs):
    if step >= total_steps:
        return lr_min
    return lr_min + 0.5 * (lr - lr_min) * (1 + math.cos(math.pi * step / total_steps))


def warmup_cosine_schedule(step, lr=0.01, total_steps=1000, warmup_steps=100, lr_min=1e-5, **kwargs):
    if total_steps <= warmup_steps:
        return lr * (step / max(warmup_steps, 1))
    if step < warmup_steps:
        return lr * step / warmup_steps
    progress = (step - warmup_steps) / (total_steps - warmup_steps)
    return lr_min + 0.5 * (lr - lr_min) * (1 + math.cos(math.pi * progress))


def one_cycle_schedule(step, lr=0.01, total_steps=1000, **kwargs):
    mid = max(total_steps // 2, 1)
    if step < mid:
        return (lr / 25) + (lr - lr / 25) * step / mid
    else:
        progress = (step - mid) / max(total_steps - mid, 1)
        return lr * (1 - progress) + (lr / 10000) * progress
```

### Passo 2: Visualizar todos os agendamentos

Imprima um gráfico baseado em texto mostrando como cada agendamento evolui ao longo do treinamento.

```python
def visualize_schedule(name, schedule_fn, total_steps=500, **kwargs):
    steps = list(range(0, total_steps, total_steps // 20))
    if total_steps - 1 not in steps:
        steps.append(total_steps - 1)

    lrs = [schedule_fn(s, total_steps=total_steps, **kwargs) for s in steps]
    max_lr = max(lrs) if max(lrs) > 0 else 1.0

    print(f"\n{name}:")
    for s, lr_val in zip(steps, lrs):
        bar_len = int(lr_val / max_lr * 40)
        bar = "#" * bar_len
        print(f"  Step {s:4d}: lr={lr_val:.6f} {bar}")
```

### Passo 3: Rede de treinamento

Uma rede simples de duas camadas no conjunto de dados do círculo, igual às lições anteriores, mas agora variamos o agendamento.

```python
import random


def sigmoid(x):
    x = max(-500, min(500, x))
    return 1.0 / (1.0 + math.exp(-x))


def relu(x):
    return max(0.0, x)


def relu_deriv(x):
    return 1.0 if x > 0 else 0.0


def make_circle_data(n=200, seed=42):
    random.seed(seed)
    data = []
    for _ in range(n):
        x = random.uniform(-2, 2)
        y = random.uniform(-2, 2)
        label = 1.0 if x * x + y * y < 1.5 else 0.0
        data.append(([x, y], label))
    return data


def train_with_schedule(schedule_fn, schedule_name, data, epochs=300, base_lr=0.05, **kwargs):
    random.seed(0)
    hidden_size = 8
    total_steps = epochs * len(data)

    std = math.sqrt(2.0 / 2)
    w1 = [[random.gauss(0, std) for _ in range(2)] for _ in range(hidden_size)]
    b1 = [0.0] * hidden_size
    w2 = [random.gauss(0, std) for _ in range(hidden_size)]
    b2 = 0.0

    step = 0
    epoch_losses = []

    for epoch in range(epochs):
        total_loss = 0
        correct = 0

        for x, target in data:
            lr = schedule_fn(step, lr=base_lr, total_steps=total_steps, **kwargs)

            z1 = []
            h = []
            for i in range(hidden_size):
                z = w1[i][0] * x[0] + w1[i][1] * x[1] + b1[i]
                z1.append(z)
                h.append(relu(z))

            z2 = sum(w2[i] * h[i] for i in range(hidden_size)) + b2
            out = sigmoid(z2)

            error = out - target
            d_out = error * out * (1 - out)

            for i in range(hidden_size):
                d_h = d_out * w2[i] * relu_deriv(z1[i])
                w2[i] -= lr * d_out * h[i]
                for j in range(2):
                    w1[i][j] -= lr * d_h * x[j]
                b1[i] -= lr * d_h
            b2 -= lr * d_out

            total_loss += (out - target) ** 2
            if (out >= 0.5) == (target >= 0.5):
                correct += 1
            step += 1

        avg_loss = total_loss / len(data)
        accuracy = correct / len(data) * 100
        epoch_losses.append(avg_loss)

    return epoch_losses
```

### Passo 4: Comparar todos os agendamentos

Treine a mesma rede com cada agendamento e compare a perda final e o comportamento de convergência.

```python
def compare_schedules(data):
    configs = [
        ("Constant", constant_schedule, {}),
        ("Step Decay", step_decay_schedule, {"step_size": 15000, "gamma": 0.1}),
        ("Cosine", cosine_schedule, {"lr_min": 1e-5}),
        ("Warmup+Cosine", warmup_cosine_schedule, {"warmup_steps": 3000, "lr_min": 1e-5}),
        ("1cycle", one_cycle_schedule, {}),
    ]

    print(f"\n{'Schedule':<20} {'Start Loss':>12} {'Mid Loss':>12} {'End Loss':>12} {'Best Loss':>12}")
    print("-" * 70)

    for name, schedule_fn, extra_kwargs in configs:
        losses = train_with_schedule(schedule_fn, name, data, epochs=300, base_lr=0.05, **extra_kwargs)
        mid_idx = len(losses) // 2
        best = min(losses)
        print(f"{name:<20} {losses[0]:>12.6f} {losses[mid_idx]:>12.6f} {losses[-1]:>12.6f} {best:>12.6f}")
```

### Passo 5: LR alta demais vs baixa demais

Demonstre os três modos de falha: alta demais (divergência), baixa demais (rastejamento) e na medida certa.

```python
def lr_sensitivity(data):
    learning_rates = [1.0, 0.1, 0.01, 0.001, 0.0001]

    print("\nLR Sensitivity (constant schedule, 100 epochs):")
    print(f"  {'LR':>10} {'Start Loss':>12} {'End Loss':>12} {'Status':>15}")
    print("  " + "-" * 52)

    for lr in learning_rates:
        losses = train_with_schedule(constant_schedule, f"lr={lr}", data, epochs=100, base_lr=lr)
        start = losses[0]
        end = losses[-1]

        if end > start or math.isnan(end) or end > 1.0:
            status = "DIVERGED"
        elif end > start * 0.9:
            status = "BARELY MOVED"
        elif end < 0.15:
            status = "CONVERGED"
        else:
            status = "LEARNING"

        end_str = f"{end:.6f}" if not math.isnan(end) else "NaN"
        print(f"  {lr:>10.4f} {start:>12.6f} {end_str:>12} {status:>15}")
```

## Use na prática

O PyTorch fornece agendadores em `torch.optim.lr_scheduler`:

```python
import torch
import torch.optim as optim
from torch.optim.lr_scheduler import CosineAnnealingLR, OneCycleLR, StepLR

model = nn.Sequential(nn.Linear(10, 64), nn.ReLU(), nn.Linear(64, 1))
optimizer = optim.Adam(model.parameters(), lr=3e-4)

scheduler = CosineAnnealingLR(optimizer, T_max=1000, eta_min=1e-5)

for step in range(1000):
    loss = train_step(model, optimizer)
    scheduler.step()
```

Para *warmup* + cosseno, use um agendador lambda ou o `get_cosine_schedule_with_warmup` do HuggingFace:

```python
from transformers import get_cosine_schedule_with_warmup

scheduler = get_cosine_schedule_with_warmup(
    optimizer,
    num_warmup_steps=2000,
    num_training_steps=100000,
)
```

A função do HuggingFace é o que a maioria dos scripts de *fine-tuning* de Llama e GPT usa. Na dúvida, use *warmup* + cosseno com *warmup* = 3-5% do total de passos. Funciona para quase tudo.

## Entregue

Esta lição produz:
- `outputs/prompt-lr-schedule-advisor.md` -- um prompt que recomenda o agendamento de taxa de aprendizado e os hiperparâmetros certos para sua configuração de treinamento

## Exercícios

1. Implemente o decaimento exponencial: $\text{lr}(t) = \text{lr}_0 \cdot \gamma^t$ onde $\gamma = 0.999$. Compare com *cosine annealing* no conjunto de dados do círculo.

2. Implemente o teste de intervalo de taxa de aprendizado (Leslie Smith): treine por algumas centenas de passos enquanto aumenta exponencialmente a LR de `1e-7` até `1`. Plote perda vs LR. A LR máxima ótima fica logo antes de a perda começar a subir.

3. Treine com *warmup* + cosseno, mas varie o comprimento do *warmup*: 0%, 1%, 5%, 10%, 20% do total de passos. Encontre o ponto ideal onde o treinamento é mais estável.

4. Implemente *cosine annealing* com reinícios quentes (SGDR): redefina a taxa de aprendizado para $\text{lr}_{\max}$ a cada $T$ passos e decaia novamente. Compare com o cosseno padrão em uma execução de treinamento mais longa.

5. Construa um "cirurgião de agendamento" que monitora a perda de treinamento e muda automaticamente de *warmup* para cosseno quando a perda se estabiliza, e reduz a `lr` se a perda estagnar por tempo demais.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Taxa de aprendizado (Learning rate) | "Quão rápido o modelo aprende" | O escalar que multiplica o gradiente para determinar o tamanho da atualização dos parâmetros |
| Agendamento (Schedule) | "Mudar a LR ao longo do tempo" | Uma função que mapeia o passo de treinamento para a taxa de aprendizado, projetada para otimizar a convergência |
| Warmup | "Começar com uma LR pequena" | Aumentar linearmente a LR de quase zero até o valor alvo nos primeiros $N$ passos para estabilizar as estatísticas do otimizador |
| Cosine annealing | "Decaimento suave de LR" | Reduzir a LR seguindo uma curva cosseno de $\text{lr}_{\max}$ até $\text{lr}_{\min}$ ao longo do treinamento |
| Step decay | "Derrubar a LR em marcos" | Multiplicar a LR por um fator (geralmente 0.1) em intervalos fixos de épocas |
| Política 1cycle | "Sobe e depois desce" | Método de Leslie Smith de subir a LR e depois descer em um único ciclo para convergência mais rápida |
| Teste de intervalo de LR | "Achar a melhor taxa de aprendizado" | Treinar brevemente enquanto aumenta a LR para encontrar o valor onde a perda começa a divergir |
| Cosseno com reinícios quentes | "Resetar e repetir" | Redefinir periodicamente a LR para $\text{lr}_{\max}$ e decair novamente (SGDR) |
| Eta min | "O piso para a LR" | A taxa de aprendizado mínima para a qual o agendamento decai |
| Taxa de aprendizado de pico | "A LR máxima" | A maior LR atingida durante o treinamento, tipicamente após o *warmup* |

## Leitura adicional

- Loshchilov & Hutter, "SGDR: Stochastic Gradient Descent with Warm Restarts" (2017) -- introduziu o *cosine annealing* e reinícios quentes
- Smith, "Super-Convergence: Very Fast Training of Neural Networks Using Large Learning Rates" (2018) -- o artigo da política *1cycle*
- Touvron et al., "Llama 2: Open Foundation and Fine-Tuned Chat Models" (2023) -- documenta o agendamento *warmup* + cosseno usado em escala
- Goyal et al., "Accurate, Large Minibatch SGD: Training ImageNet in 1 Hour" (2017) -- regra de escala linear e *warmup* para treinamento com lotes grandes
