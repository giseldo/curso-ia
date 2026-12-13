# Regularização

> Seu modelo acerta 99% nos dados de treino e 60% nos dados de teste. Ele memorizou em vez de aprender. Regularização é o imposto que você cobra sobre a complexidade para forçar a generalização.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Lição 03.06 (Otimizadores)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Implementar dropout com escala invertida, weight decay L2, batch normalization, layer normalization e RMSNorm do zero
- Medir a lacuna de acurácia entre treino e teste e diagnosticar *overfitting* usando experimentos de regularização
- Explicar por que transformers usam LayerNorm em vez de BatchNorm e por que LLMs modernos preferem RMSNorm
- Aplicar a combinação correta de técnicas de regularização com base na gravidade do *overfitting*

## O problema

Uma rede neural com parâmetros suficientes consegue memorizar qualquer conjunto de dados. Isso não é hipotético -- Zhang et al. (2017) provaram isso treinando redes padrão no ImageNet com rótulos aleatórios. As redes atingiram perda de treino próxima de zero em atribuições de rótulos completamente aleatórias. Elas memorizaram um milhão de pares entrada-saída aleatórios sem nenhum padrão para aprender. A perda de treino foi perfeita. A acurácia de teste foi zero.

Esse é o problema do *overfitting*, e ele piora à medida que os modelos ficam maiores. O GPT-3 tem 175 bilhões de parâmetros. O conjunto de treinamento tem cerca de 500 bilhões de tokens. Com tantos parâmetros, o modelo tem capacidade suficiente para memorizar partes significativas dos dados de treinamento literalmente. Sem regularização, ele apenas regurgitaria exemplos de treinamento em vez de aprender padrões generalizáveis.

A lacuna entre o desempenho de treino e o desempenho de teste é a lacuna de *overfitting*. Cada técnica nesta lição ataca essa lacuna de um ângulo diferente. O dropout força a rede a não depender de nenhum neurônio isolado. O *weight decay* impede que qualquer peso isolado cresça demais. A *batch normalization* suaviza a paisagem de perda para que o otimizador encontre mínimos mais planos e generalizáveis. A *layer normalization* faz a mesma coisa, mas funciona onde a *batch normalization* falha (lotes pequenos, sequências de comprimento variável). O RMSNorm faz isso 10% mais rápido ao dispensar o cálculo da média. Cada técnica é simples. Juntas, elas são a diferença entre um modelo que memoriza e um que generaliza.

## O conceito

### O espectro do Overfitting

Todo modelo fica em algum lugar em um espectro que vai do *underfitting* (simples demais para capturar o padrão) ao *overfitting* (tão complexo que captura ruído). O ponto ideal fica no meio, e a regularização empurra os modelos em direção a ele a partir do lado do *overfit*.

```mermaid
graph LR
    Under["Underfitting<br/>Treino: 60%<br/>Teste: 58%<br/>Modelo simples demais"] --> Good["Bom Ajuste<br/>Treino: 95%<br/>Teste: 92%<br/>Generaliza bem"]
    Good --> Over["Overfitting<br/>Treino: 99.9%<br/>Teste: 65%<br/>Memorizou ruído"]

    Dropout["Dropout"] -->|"Empurra para esquerda"| Over
    WD["Weight Decay"] -->|"Empurra para esquerda"| Over
    BN["BatchNorm"] -->|"Empurra para esquerda"| Over
    Aug["Data Augmentation"] -->|"Empurra para esquerda"| Over
```

### Dropout

A técnica de regularização mais simples com a interpretação mais elegante. Durante o treinamento, zere aleatoriamente a saída de cada neurônio com probabilidade $p$.

```math
\text{output} = \text{activation}(z) \cdot \text{mask} \quad \text{where }\text{mask}[i] \sim \text{Bernoulli}(1 - p)
```

Com $p = 0.5$, metade dos neurônios é zerada em cada forward pass. A rede precisa aprender representações redundantes porque não consegue prever quais neurônios estarão disponíveis. Isso evita a coadaptação -- neurônios aprendendo a depender da presença de outros neurônios específicos.

A interpretação de *ensemble*: uma rede com $N$ neurônios e dropout cria $2^N$ sub-redes possíveis (cada combinação de quais neurônios estão ligados ou desligados). Treinar com dropout treina aproximadamente todas as $2^N$ sub-redes simultaneamente, cada uma em mini-lotes diferentes. Em tempo de teste, você usa todos os neurônios (sem dropout) e escala as saídas por $(1 - p)$ para corresponder ao valor esperado durante o treinamento. Isso equivale a tirar a média das previsões de $2^N$ sub-redes -- um *ensemble* massivo a partir de um único modelo.

Na prática, a escala é aplicada durante o treinamento em vez do teste (*inverted dropout*):

```math
\begin{aligned}
\text{During training:} \quad & \text{output} = \text{activation}(z) \cdot \text{mask} / (1 - p) \\
\text{During testing:} \quad & \text{output} = \text{activation}(z) \quad \text{(no change needed)}
\end{aligned}
```

Isso é mais limpo porque o código de teste não precisa saber nada sobre o dropout.

Taxas padrão: `p = 0.1` para transformers, `p = 0.5` para MLPs, `p = 0.2-0.3` para CNNs. Dropout mais alto = regularização mais forte = maior risco de *underfitting*.

### Weight Decay (Regularização L2)

Adicione a magnitude ao quadrado de todos os pesos à perda:

```math
\text{total\_loss} = \text{task\_loss} + \frac{\lambda}{2} \sum_i w_i^2
```

O gradiente do termo de regularização é $\lambda w$. Isso significa que, a cada passo, cada peso é encolhido em direção a zero por uma fração proporcional à sua magnitude. Pesos grandes são penalizados mais. O modelo é empurrado para soluções onde nenhum peso isolado domina.

Por que isso ajuda na generalização: modelos com *overfit* tendem a ter pesos grandes que amplificam o ruído nos dados de treinamento. O *weight decay* mantém os pesos pequenos, o que limita a capacidade efetiva do modelo e o força a depender de features robustas e generalizáveis em vez de peculiaridades memorizadas.

O hiperparâmetro $\lambda$ controla a força. Valores típicos:

- `0.01` para AdamW em transformers
- `1e-4` para SGD em CNNs
- `0.1` para modelos com *overfitting* severo

Como discutido na lição 06: *weight decay* e regularização L2 são equivalentes no SGD, mas não no Adam. Sempre use AdamW (*weight decay* desacoplado) ao treinar com Adam.

### Batch Normalization

Normalize a saída de cada camada ao longo do mini-lote antes de passá-la para a próxima camada.

Para um mini-lote de ativações em alguma camada:

```math
\begin{aligned}
\mu &= \frac{1}{B} \sum_i x_i && \text{(batch mean)} \\
\sigma^2 &= \frac{1}{B} \sum_i (x_i - \mu)^2 && \text{(batch variance)} \\
\hat{x} &= \frac{x_i - \mu}{\sqrt{\sigma^2 + \epsilon}} && \text{(normalize)} \\
y &= \gamma \hat{x} + \beta && \text{(scale and shift)}
\end{aligned}
```

Gamma e beta são parâmetros aprendíveis que permitem à rede desfazer a normalização se isso for ótimo. Sem eles, você estaria forçando a saída de cada camada a ter média zero e variância unitária, o que pode não ser o que a rede quer.

**Divisão treino vs inferência:** Durante o treinamento, $\mu$ e $\sigma$ vêm do mini-lote atual. Durante a inferência, você usa médias móveis acumuladas durante o treinamento (média móvel exponencial com `momentum = 0.1`, significando 90% antigo + 10% novo).

O motivo pelo qual o BatchNorm funciona ainda é debatido. O artigo original afirmava que ele reduz o "deslocamento interno de covariável" (*internal covariate shift* - a distribuição das entradas da camada mudando conforme camadas anteriores atualizam). Santurkar et al. (2018) mostraram que essa explicação está errada. A razão real: o BatchNorm torna a paisagem de perda mais suave. Os gradientes são mais previsíveis, as constantes de Lipschitz são menores e o otimizador pode dar passos maiores com segurança. É por isso que o BatchNorm permite usar taxas de aprendizado mais altas e convergir mais rápido.

O BatchNorm tem uma limitação fundamental: ele depende das estatísticas do lote. Com tamanho de lote 1, a média e a variância não fazem sentido. Com lotes pequenos (< 32), as estatísticas são ruidosas e prejudicam o desempenho. Isso importa para tarefas como detecção de objetos (onde a memória limita o tamanho do lote) e modelagem de linguagem (onde os comprimentos das sequências variam).

### Layer Normalization

Normalize através das features em vez de através do lote. Para uma única amostra:

```math
\begin{aligned}
\mu &= \frac{1}{D} \sum_j x_j && \text{(feature mean)} \\
\sigma^2 &= \frac{1}{D} \sum_j (x_j - \mu)^2 && \text{(feature variance)} \\
\hat{x} &= \frac{x_j - \mu}{\sqrt{\sigma^2 + \epsilon}} \\
y &= \gamma \hat{x} + \beta
\end{aligned}
```

$D$ é a dimensão das features. Cada amostra é normalizada independentemente -- sem dependência do tamanho do lote. É por isso que transformers usam LayerNorm em vez de BatchNorm. Sequências têm comprimentos variáveis, tamanhos de lote são frequentemente pequenos (ou 1 durante a geração) e a computação é idêntica entre treinamento e inferência.

O LayerNorm em transformers é aplicado após cada bloco de *self-attention* e cada bloco *feed-forward* (Post-LN), ou antes deles (Pre-LN, que é mais estável para treinamento).

### RMSNorm

LayerNorm sem a subtração da média. Proposto por Zhang & Sennrich (2019).

```math
\begin{aligned}
\text{rms} &= \sqrt{\frac{1}{D} \sum_j x_j^2} \\
y &= \gamma \cdot \frac{x}{\text{rms}}
\end{aligned}
```

Só isso. Sem cálculo de média, sem parâmetro beta. A observação: a centralização (subtração da média) no LayerNorm contribui muito pouco para o desempenho do modelo, mas custa computação. Removê-la dá a mesma acurácia com cerca de 10% menos sobrecarga.

LLaMA, LLaMA 2, LLaMA 3, Mistral e a maioria dos LLMs modernos usam RMSNorm em vez de LayerNorm. Na escala de bilhões de parâmetros e trilhões de tokens, essa economia de 10% é significativa.

### Comparação de normalizações

```mermaid
graph TD
    subgraph "Batch Normalization"
        BN_D["Normaliza através do LOTE<br/>para cada feature"]
        BN_S["Lote: [x1, x2, x3, x4]<br/>Feature 1: normaliza [x1f1, x2f1, x3f1, x4f1]"]
        BN_P["Precisa de lote > 32<br/>Diferente treino vs eval<br/>Usado em CNNs"]
    end
    subgraph "Layer Normalization"
        LN_D["Normaliza através das FEATURES<br/>para cada amostra"]
        LN_S["Amostra x1: normaliza [f1, f2, f3, f4]"]
        LN_P["Independente do lote<br/>Mesmo treino vs eval<br/>Usado em Transformers"]
    end
    subgraph "RMS Normalization"
        RN_D["Como LayerNorm<br/>mas pula subtração da média"]
        RN_S["Apenas divide pelo RMS<br/>Sem centralização"]
        RN_P["10% mais rápido que LayerNorm<br/>Mesma acurácia<br/>Usado em LLaMA, Mistral"]
    end
```

### Data Augmentation como regularização

Não é uma modificação do modelo, mas uma modificação dos dados. Transforme as entradas de treinamento preservando os rótulos:

- Imagens: recorte aleatório, espelhamento, rotação, variação de cor, *cutout*
- Texto: substituição por sinônimos, retrotradução (*back-translation*), exclusão aleatória
- Áudio: alongamento temporal, mudança de tom, adição de ruído

O efeito é idêntico à regularização: aumenta o tamanho efetivo do conjunto de treinamento, tornando mais difícil para o modelo memorizar exemplos específicos. Um modelo que só vê cada imagem uma vez em sua forma original pode memorizá-la. Um modelo que vê 50 versões aumentadas de cada imagem é forçado a aprender a estrutura invariante.

### Early Stopping

O regularizador mais simples: pare o treinamento quando a perda de validação começar a aumentar. O modelo ainda não sofreu *overfitting* nesse ponto. Na prática, você acompanha a perda de validação a cada época, salva o melhor modelo e continua treinando por uma janela de "paciência" (tipicamente 5-20 épocas). Se a perda de validação não melhorar dentro da janela de paciência, você para e carrega o melhor modelo salvo.

### Quando aplicar o quê

```mermaid
flowchart TD
    Gap{"Lacuna de acurácia<br/>treino-teste?"} -->|"> 10%"| Heavy["Regularização pesada"]
    Gap -->|"5-10%"| Medium["Regularização moderada"]
    Gap -->|"< 5%"| Light["Regularização leve"]

    Heavy --> D5["Dropout p=0.3-0.5"]
    Heavy --> WD2["Weight decay 0.01-0.1"]
    Heavy --> Aug["Data augmentation agressivo"]
    Heavy --> ES["Early stopping"]

    Medium --> D3["Dropout p=0.1-0.2"]
    Medium --> WD1["Weight decay 0.001-0.01"]
    Medium --> Norm["BatchNorm ou LayerNorm"]

    Light --> D1["Dropout p=0.05-0.1"]
    Light --> WD0["Weight decay 1e-4"]
```

```figure
l2-regularization
```

## Construa na prática

### Passo 1: Dropout (Modos Train e Eval)

```python
import random
import math


class Dropout:
    def __init__(self, p=0.5):
        self.p = p
        self.training = True
        self.mask = None

    def forward(self, x):
        if not self.training:
            return list(x)
        self.mask = []
        output = []
        for val in x:
            if random.random() < self.p:
                self.mask.append(0)
                output.append(0.0)
            else:
                self.mask.append(1)
                output.append(val / (1 - self.p))
        return output

    def backward(self, grad_output):
        grads = []
        for g, m in zip(grad_output, self.mask):
            if m == 0:
                grads.append(0.0)
            else:
                grads.append(g / (1 - self.p))
        return grads
```

### Passo 2: Weight Decay L2

```python
def l2_regularization(weights, lambda_reg):
    penalty = 0.0
    for w in weights:
        penalty += w * w
    return lambda_reg * 0.5 * penalty

def l2_gradient(weights, lambda_reg):
    return [lambda_reg * w for w in weights]
```

### Passo 3: Batch Normalization

```python
class BatchNorm:
    def __init__(self, num_features, momentum=0.1, eps=1e-5):
        self.gamma = [1.0] * num_features
        self.beta = [0.0] * num_features
        self.eps = eps
        self.momentum = momentum
        self.running_mean = [0.0] * num_features
        self.running_var = [1.0] * num_features
        self.training = True
        self.num_features = num_features

    def forward(self, batch):
        batch_size = len(batch)
        if self.training:
            mean = [0.0] * self.num_features
            for sample in batch:
                for j in range(self.num_features):
                    mean[j] += sample[j]
            mean = [m / batch_size for m in mean]

            var = [0.0] * self.num_features
            for sample in batch:
                for j in range(self.num_features):
                    var[j] += (sample[j] - mean[j]) ** 2
            var = [v / batch_size for v in var]

            for j in range(self.num_features):
                self.running_mean[j] = (1 - self.momentum) * self.running_mean[j] + self.momentum * mean[j]
                self.running_var[j] = (1 - self.momentum) * self.running_var[j] + self.momentum * var[j]
        else:
            mean = list(self.running_mean)
            var = list(self.running_var)

        self.x_hat = []
        output = []
        for sample in batch:
            normalized = []
            out_sample = []
            for j in range(self.num_features):
                x_h = (sample[j] - mean[j]) / math.sqrt(var[j] + self.eps)
                normalized.append(x_h)
                out_sample.append(self.gamma[j] * x_h + self.beta[j])
            self.x_hat.append(normalized)
            output.append(out_sample)
        return output
```

### Passo 4: Layer Normalization

```python
class LayerNorm:
    def __init__(self, num_features, eps=1e-5):
        self.gamma = [1.0] * num_features
        self.beta = [0.0] * num_features
        self.eps = eps
        self.num_features = num_features

    def forward(self, x):
        mean = sum(x) / len(x)
        var = sum((xi - mean) ** 2 for xi in x) / len(x)

        self.x_hat = []
        output = []
        for j in range(self.num_features):
            x_h = (x[j] - mean) / math.sqrt(var + self.eps)
            self.x_hat.append(x_h)
            output.append(self.gamma[j] * x_h + self.beta[j])
        return output
```

### Passo 5: RMSNorm

```python
class RMSNorm:
    def __init__(self, num_features, eps=1e-6):
        self.gamma = [1.0] * num_features
        self.eps = eps
        self.num_features = num_features

    def forward(self, x):
        rms = math.sqrt(sum(xi * xi for xi in x) / len(x) + self.eps)
        output = []
        for j in range(self.num_features):
            output.append(self.gamma[j] * x[j] / rms)
        return output
```

### Passo 6: Treinamento com e sem regularização

```python
def sigmoid(x):
    x = max(-500, min(500, x))
    return 1.0 / (1.0 + math.exp(-x))


def make_circle_data(n=200, seed=42):
    random.seed(seed)
    data = []
    for _ in range(n):
        x = random.uniform(-2, 2)
        y = random.uniform(-2, 2)
        label = 1.0 if x * x + y * y < 1.5 else 0.0
        data.append(([x, y], label))
    return data


class RegularizedNetwork:
    def __init__(self, hidden_size=16, lr=0.05, dropout_p=0.0, weight_decay=0.0):
        random.seed(0)
        self.hidden_size = hidden_size
        self.lr = lr
        self.dropout_p = dropout_p
        self.weight_decay = weight_decay
        self.dropout = Dropout(p=dropout_p) if dropout_p > 0 else None

        self.w1 = [[random.gauss(0, 0.5) for _ in range(2)] for _ in range(hidden_size)]
        self.b1 = [0.0] * hidden_size
        self.w2 = [random.gauss(0, 0.5) for _ in range(hidden_size)]
        self.b2 = 0.0

    def forward(self, x, training=True):
        self.x = x
        self.z1 = []
        self.h = []
        for i in range(self.hidden_size):
            z = self.w1[i][0] * x[0] + self.w1[i][1] * x[1] + self.b1[i]
            self.z1.append(z)
            self.h.append(max(0.0, z))

        if self.dropout and training:
            self.dropout.training = True
            self.h = self.dropout.forward(self.h)
        elif self.dropout:
            self.dropout.training = False
            self.h = self.dropout.forward(self.h)

        self.z2 = sum(self.w2[i] * self.h[i] for i in range(self.hidden_size)) + self.b2
        self.out = sigmoid(self.z2)
        return self.out

    def backward(self, target):
        eps = 1e-15
        p = max(eps, min(1 - eps, self.out))
        d_loss = -(target / p) + (1 - target) / (1 - p)
        d_sigmoid = self.out * (1 - self.out)
        d_out = d_loss * d_sigmoid

        for i in range(self.hidden_size):
            d_relu = 1.0 if self.z1[i] > 0 else 0.0
            d_h = d_out * self.w2[i] * d_relu
            self.w2[i] -= self.lr * (d_out * self.h[i] + self.weight_decay * self.w2[i])
            for j in range(2):
                self.w1[i][j] -= self.lr * (d_h * self.x[j] + self.weight_decay * self.w1[i][j])
            self.b1[i] -= self.lr * d_h
        self.b2 -= self.lr * d_out

    def evaluate(self, data):
        correct = 0
        total_loss = 0.0
        for x, y in data:
            pred = self.forward(x, training=False)
            eps = 1e-15
            p = max(eps, min(1 - eps, pred))
            total_loss += -(y * math.log(p) + (1 - y) * math.log(1 - p))
            if (pred >= 0.5) == (y >= 0.5):
                correct += 1
        return total_loss / len(data), correct / len(data) * 100

    def train_model(self, train_data, test_data, epochs=300):
        history = []
        for epoch in range(epochs):
            total_loss = 0.0
            correct = 0
            for x, y in train_data:
                pred = self.forward(x, training=True)
                self.backward(y)
                eps = 1e-15
                p = max(eps, min(1 - eps, pred))
                total_loss += -(y * math.log(p) + (1 - y) * math.log(1 - p))
                if (pred >= 0.5) == (y >= 0.5):
                    correct += 1
            train_loss = total_loss / len(train_data)
            train_acc = correct / len(train_data) * 100
            test_loss, test_acc = self.evaluate(test_data)
            history.append((train_loss, train_acc, test_loss, test_acc))
            if epoch % 75 == 0 or epoch == epochs - 1:
                gap = train_acc - test_acc
                print(f"    Epoch {epoch:3d}: train_acc={train_acc:.1f}%, test_acc={test_acc:.1f}%, gap={gap:.1f}%")
        return history
```

## Use na prática

O PyTorch fornece toda normalização e regularização como módulos:

```python
import torch
import torch.nn as nn

model = nn.Sequential(
    nn.Linear(784, 256),
    nn.BatchNorm1d(256),
    nn.ReLU(),
    nn.Dropout(0.3),
    nn.Linear(256, 128),
    nn.BatchNorm1d(128),
    nn.ReLU(),
    nn.Dropout(0.3),
    nn.Linear(128, 10),
)

model.train()
out_train = model(torch.randn(32, 784))

model.eval()
out_test = model(torch.randn(1, 784))
```

A alternância `model.train()` / `model.eval()` é crítica. Ela liga/desliga o dropout e diz ao BatchNorm para usar estatísticas do lote vs estatísticas móveis acumuladas. Esquecer `model.eval()` antes da inferência é um dos bugs mais comuns em deep learning. Sua acurácia de teste flutuará aleatoriamente porque o dropout ainda está ativo e o BatchNorm está usando estatísticas de mini-lote.

Para transformers, o padrão é diferente:

```python
class TransformerBlock(nn.Module):
    def __init__(self, d_model=512, nhead=8, dropout=0.1):
        super().__init__()
        self.attention = nn.MultiheadAttention(d_model, nhead, dropout=dropout)
        self.norm1 = nn.LayerNorm(d_model)
        self.ff = nn.Sequential(
            nn.Linear(d_model, d_model * 4),
            nn.GELU(),
            nn.Linear(d_model * 4, d_model),
            nn.Dropout(dropout),
        )
        self.norm2 = nn.LayerNorm(d_model)
        self.dropout = nn.Dropout(dropout)

    def forward(self, x):
        attended, _ = self.attention(x, x, x)
        x = self.norm1(x + self.dropout(attended))
        x = self.norm2(x + self.ff(x))
        return x
```

LayerNorm, não BatchNorm. Dropout `p=0.1`, não `p=0.5`. Esses são os padrões de transformers.

## Entregue

Esta lição produz:
- `outputs/prompt-regularization-advisor.md` -- um prompt que diagnostica *overfitting* e recomenda a estratégia de regularização certa

## Exercícios

1. Implemente *spatial dropout* para dados 2D: em vez de descartar neurônios individuais, descarte canais de features inteiros. Simule isso tratando grupos de features consecutivas como canais e descartando grupos inteiros. Compare a lacuna treino-teste com o dropout padrão no conjunto de dados do círculo com `hidden_size=32`.

2. Implemente *label smoothing* da lição 05 combinado com dropout desta lição. Treine com quatro configurações: nenhum, apenas dropout, apenas *label smoothing*, ambos. Meça a lacuna final de acurácia treino-teste para cada um. Qual combinação dá a menor lacuna?

3. Adicione uma camada BatchNorm entre a camada oculta e a ativação na sua rede do conjunto de dados do círculo. Treine com e sem BatchNorm nas taxas de aprendizado 0.01, 0.05 e 0.1. O BatchNorm deve permitir treinamento estável em taxas de aprendizado mais altas onde a rede pura diverge.

4. Implemente *early stopping*: acompanhe a perda de teste a cada época, salve os melhores pesos e pare se a perda de teste não melhorar por 20 épocas. Execute a rede regularizada por 1000 épocas. Informe qual época teve a melhor acurácia de teste e quantas épocas de computação você economizou.

5. Compare LayerNorm vs RMSNorm em uma rede de 4 camadas (não apenas 2). Inicialize ambas com os mesmos pesos. Treine por 200 épocas e compare a acurácia final, a velocidade de treinamento (tempo por época) e as magnitudes de gradiente na primeira camada. Verifique que o RMSNorm é mais rápido com a mesma acurácia.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Overfitting | "O modelo memorizou os dados" | Quando o desempenho de treino de um modelo excede significativamente o de teste, indicando que aprendeu ruído em vez de sinal |
| Regularização | "Evitar overfitting" | Qualquer técnica que restringe a complexidade do modelo para melhorar a generalização: dropout, weight decay, normalização, augmentation |
| Dropout | "Exclusão aleatória de neurônios" | Zerar neurônios aleatoriamente durante o treinamento com probabilidade $p$, forçando representações redundantes; equivalente a treinar um *ensemble* |
| Weight decay | "Penalidade L2" | Encolher todos os pesos em direção a zero subtraindo $\lambda w$ a cada passo; penaliza a complexidade pela magnitude dos pesos |
| Batch normalization | "Normalizar por lote" | Normalizar saídas da camada através da dimensão do lote usando estatísticas do lote no treino e médias móveis na inferência |
| Layer normalization | "Normalizar por amostra" | Normalizar através das features dentro de cada amostra; independente do lote, usada em transformers onde o tamanho do lote varia |
| RMSNorm | "LayerNorm sem a média" | Normalização por raiz quadrada média (*root mean square*); dispensa a subtração da média do LayerNorm para ganho de 10% de velocidade com mesma acurácia |
| Early stopping | "Parar antes de dar overfit" | Interromper o treinamento quando a perda de validação para de melhorar; o regularizador mais simples, frequentemente usado junto com outros |
| Data augmentation | "Mais dados a partir de menos" | Transformar entradas de treinamento (espelhar, recortar, ruído) para aumentar o tamanho efetivo do dataset e forçar o aprendizado de invariâncias |
| Lacuna de generalização | "Diferença treino-teste" | A diferença entre o desempenho de treinamento e o de teste; a regularização visa minimizar essa lacuna |

## Leitura adicional

- Srivastava et al., "Dropout: A Simple Way to Prevent Neural Networks from Overfitting" (2014) -- o artigo original do dropout com a interpretação de *ensemble* e experimentos extensivos
- Ioffe & Szegedy, "Batch Normalization: Accelerating Deep Network Training by Reducing Internal Covariate Shift" (2015) -- introduziu o BatchNorm e seu procedimento de treinamento, um dos artigos mais citados de deep learning
- Zhang & Sennrich, "Root Mean Square Layer Normalization" (2019) -- mostrou que o RMSNorm iguala a acurácia do LayerNorm com computação reduzida; adotado pelo LLaMA e Mistral
- Zhang et al., "Understanding Deep Learning Requires Rethinking Generalization" (2017) -- o artigo marco que mostrou que redes neurais conseguem memorizar rótulos aleatórios, desafiando visões tradicionais de generalização
