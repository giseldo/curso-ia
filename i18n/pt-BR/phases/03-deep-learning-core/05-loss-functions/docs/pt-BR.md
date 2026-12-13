# Funções de Perda

> Sua rede faz uma previsão. O gabarito diz o contrário. O quão errada ela está? Esse número é a perda. Escolha a função de perda errada e seu modelo otimiza para a coisa errada.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lição 03.04 (Funções de Ativação)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Implementar MSE, entropia cruzada binária, entropia cruzada categórica e perda contrastiva (InfoNCE) do zero com seus gradientes
- Explicar por que o MSE falha para classificação demonstrando o modo de falha "prever 0.5 para tudo"
- Aplicar *label smoothing* à entropia cruzada e descrever como ele evita previsões superconfiantes
- Escolher a função de perda correta para regressão, classificação binária, classificação multiclasse e aprendizado de embeddings

## O problema

Um modelo minimizando MSE em um problema de classificação preverá com confiança 0.5 para tudo. Ele está minimizando a perda. Ele também é inútil.

A função de perda (*loss function*) é a única coisa que seu modelo realmente otimiza. Não é a acurácia. Não é o F1 score. Não é qualquer métrica que você reporta ao seu gerente. O otimizador pega o gradiente da função de perda e ajusta os pesos para tornar esse número menor. Se a função de perda não captura o que você valoriza, o modelo encontrará a maneira matematicamente mais barata de satisfazê-la, e essa maneira quase nunca é o que você queria.

Aqui está um exemplo concreto. Você tem uma tarefa de classificação binária. Duas classes, divisão 50/50. Você usa MSE como sua perda. O modelo prevê 0.5 para cada entrada. O MSE médio é 0.25, que é o mínimo possível sem realmente aprender nada. O modelo tem zero capacidade discriminativa, mas tecnicamente minimizou sua função de perda. Mude para entropia cruzada e o mesmo modelo é forçado a empurrar as previsões para 0 ou 1, porque `-log(0.5) = 0.693` é uma perda terrível, enquanto `-log(0.99) = 0.01` recompensa previsões corretas e confiantes. A escolha da função de perda é a diferença entre um modelo que aprende e um modelo que burla a métrica.

Fica pior. No aprendizado autossupervisionado, você nem sequer tem rótulos. A perda contrastiva define o sinal de aprendizado inteiramente: o que conta como semelhante, o que conta como diferente e o quão forte o modelo deve empurrá-los para longe. Erre na perda contrastiva e seus embeddings colapsam para um único ponto -- toda entrada mapeia para o mesmo vetor. Tecnicamente perda zero. Completamente sem valor.

## O conceito

### Erro Quadrático Médio (MSE)

O padrão para regressão. Calcule a diferença ao quadrado entre a previsão e o alvo, e faça a média sobre todas as amostras.

```math
\text{MSE} = \frac{1}{n} \sum (y_{\text{pred}} - y_{\text{true}})^2
```

Por que elevar ao quadrado importa: penaliza erros grandes quadraticamente. Um erro de 2 custa 4x mais que um erro de 1. Um erro de 10 custa 100x. Isso torna o MSE sensível a *outliers* -- uma única previsão absurdamente errada domina a perda.

Números reais: se seu modelo prevê preços de casas e erra por $10.000 na maioria das casas, mas erra por $200.000 em uma mansão, o MSE tentará agressivamente corrigir aquela única mansão, potencialmente prejudicando o desempenho nas outras 99 casas.

O gradiente do MSE em relação a uma previsão é:

```math
\frac{\partial \text{MSE}}{\partial y_{\text{pred}}} = \frac{2}{n} (y_{\text{pred}} - y_{\text{true}})
```

Linear no erro. Erros maiores recebem gradientes maiores. Isso é um recurso para regressão (erros grandes precisam de correções grandes) e um bug para classificação (você quer penalizar respostas erradas e confiantes exponencialmente, não linearmente).

### Perda de Entropia Cruzada (Cross-Entropy Loss)

A função de perda para classificação. Enraizada na teoria da informação -- ela mede a divergência entre a distribuição de probabilidade prevista e a distribuição verdadeira.

**Entropia Cruzada Binária (BCE):**

```math
\text{BCE} = -\left(y \log(p) + (1 - y) \log(1 - p)\right)
```

Onde $y$ é o rótulo verdadeiro (0 ou 1) e $p$ é a probabilidade prevista.

Por que $-\log(p)$ funciona: quando o rótulo verdadeiro é 1 e você prevê $p = 0.99$, a perda é $-\log(0.99) = 0.01$. Quando você prevê $p = 0.01$, a perda é $-\log(0.01) = 4.6$. Essa diferença de 460x é o motivo pelo qual a entropia cruzada funciona. Ela pune brutalmente previsões erradas e confiantes, enquanto mal penaliza previsões corretas e confiantes.

O gradiente conta a mesma história:

```math
\frac{\partial \text{BCE}}{\partial p} = -\frac{y}{p} + \frac{1-y}{1-p}
```

Quando $y = 1$ e $p$ está próximo de zero, o gradiente é $-1/p$, o que se aproxima de infinito negativo. O modelo recebe um sinal enorme para corrigir seu erro. Quando $p$ está próximo de 1, o gradiente é minúsculo. Já está correto, nada para corrigir.

**Entropia Cruzada Categórica (CCE):**

Para classificação multiclasse com alvos codificados em *one-hot*.

```math
\text{CCE} = -\sum_i y_i \log(p_i)
```

Apenas a classe verdadeira contribui para a perda (porque todos os outros $y_i$ são zero). Se houver 10 classes e a classe correta receber probabilidade 0.1 (chute aleatório), a perda é $-\log(0.1) = 2.3$. Se a classe correta receber probabilidade 0.9, a perda é $-\log(0.9) = 0.105$. O modelo aprende a concentrar massa de probabilidade na resposta certa.

### Por que o MSE falha para classificação

```mermaid
graph TD
    subgraph "MSE na Classificação"
        P1["Prever 0.5 para classe 1<br/>MSE = 0.25"]
        P2["Prever 0.9 para classe 1<br/>MSE = 0.01"]
        P3["Prever 0.1 para classe 1<br/>MSE = 0.81"]
    end
    subgraph "Cross-Entropy na Classificação"
        C1["Prever 0.5 para classe 1<br/>CE = 0.693"]
        C2["Prever 0.9 para classe 1<br/>CE = 0.105"]
        C3["Prever 0.1 para classe 1<br/>CE = 2.303"]
    end
    P3 -->|"Gradiente do MSE<br/>achata perto da<br/>saturação"| Slow["Correção lenta"]
    C3 -->|"Gradiente da CE<br/>explode perto da<br/>resposta errada"| Fast["Correção rápida"]
```

Os gradientes do MSE achatam quando as previsões estão próximas de 0 ou 1 (devido à saturação da sigmoide). Os gradientes da entropia cruzada compensam isso -- o $-\log$ cancela as regiões planas da sigmoide, fornecendo gradientes fortes exatamente onde são mais necessários.

### Label Smoothing

Rótulos *one-hot* padrão dizem "isto é 100% classe 3 e 0% todo o resto." Essa é uma afirmação forte. O *label smoothing* suaviza isso:

```math
\text{smooth\_label} = (1 - \alpha) \cdot \text{one\_hot} + \frac{\alpha}{\text{num\_classes}}
```

Com $\alpha = 0.1$ e 10 classes: em vez de [0, 0, 1, 0, ...], o alvo se torna [0.01, 0.01, 0.91, 0.01, ...]. O modelo mira em 0.91 em vez de 1.0.

Por que isso funciona: um modelo tentando gerar exatamente 1.0 através de uma softmax precisa empurrar os logits para o infinito. Isso causa superconfiança, prejudica a generalização e torna o modelo frágil a mudanças de distribuição (*distribution shift*). O *label smoothing* limita o alvo a 0.9 (com $\alpha = 0.1$), mantendo os logits em um intervalo razoável. GPT e a maioria dos modelos modernos usam *label smoothing* ou seu equivalente.

### Perda Contrastiva (Contrastive Loss)

Sem rótulos. Sem classes. Apenas pares de entradas e a pergunta: estes são semelhantes ou diferentes?

**Perda contrastiva estilo SimCLR (NT-Xent / InfoNCE):**

Pegue uma imagem. Crie duas visões aumentadas dela (recorte, rotação, variação de cor). Esse é o "par positivo" -- eles devem ter embeddings semelhantes. Todas as outras imagens no lote formam um "par negativo" -- elas devem ter embeddings diferentes.

```math
L = -\log \frac{\exp(\text{sim}(z_i, z_j) / \tau)}{\sum_k \exp(\text{sim}(z_i, z_k) / \tau)}
```

Onde $\text{sim}()$ é a similaridade de cosseno, $z_i$ e $z_j$ são o par positivo, a soma é sobre todos os negativos e $\tau$ (temperatura) controla o quão nítida é a distribuição. Temperatura mais baixa = negativos mais difíceis = separação mais agressiva.

Números reais: tamanho de lote 256 significa 255 negativos por par positivo. Temperatura $\tau = 0.07$ (padrão do SimCLR). A perda parece uma softmax sobre similaridades -- ela quer que a similaridade do par positivo seja a mais alta entre todas as 256 opções.

**Perda Triplet (Triplet Loss):**

Recebe três entradas: âncora, positivo (mesma classe), negativo (classe diferente).

```math
L = \max\left(0, d(\text{anchor}, \text{positive}) - d(\text{anchor}, \text{negative}) + \text{margin}\right)
```

A margem (tipicamente 0.2-1.0) impõe uma distância mínima entre as distâncias positiva e negativa. Se o negativo já estiver longe o suficiente, a perda é zero -- sem gradiente, sem atualização. Isso torna o treinamento eficiente, mas exige *triplet mining* cuidadoso (escolher negativos difíceis que estão próximos da âncora).

### Focal Loss

Para conjuntos de dados desbalanceados. A entropia cruzada padrão trata todos os exemplos classificados corretamente de forma igual. A *focal loss* reduz o peso dos exemplos fáceis:

```math
\text{FL} = -\alpha (1 - p_t)^\gamma \log(p_t)
```

Onde $p_t$ é a probabilidade prevista da classe verdadeira e $\gamma$ controla o foco. Com $\gamma = 0$, isso é a entropia cruzada padrão. Com $\gamma = 2$ (o padrão):

- Exemplo fácil ($p_t = 0.9$): peso $= (0.1)^2 = 0.01$. Efetivamente ignorado.
- Exemplo difícil ($p_t = 0.1$): peso $= (0.9)^2 = 0.81$. Sinal de gradiente completo.

A *focal loss* foi introduzida por Lin et al. para detecção de objetos, onde 99% das regiões candidatas são fundo (negativos fáceis). Sem *focal loss*, o modelo se afoga em exemplos fáceis de fundo e nunca aprende a detectar objetos. Com ela, o modelo foca sua capacidade nos casos difíceis e ambíguos que importam.

### Árvore de decisão de função de perda

```mermaid
flowchart TD
    Start["Qual é a sua tarefa?"] --> Reg{"Regressão?"}
    Start --> Cls{"Classificação?"}
    Start --> Emb{"Aprendendo embeddings?"}

    Reg -->|"Sim"| Outliers{"Sensível a outliers?"}
    Outliers -->|"Sim, penalizar outliers"| MSE["Use MSE"]
    Outliers -->|"Não, robusto a outliers"| MAE["Use MAE / Huber"]

    Cls -->|"Binária"| BCE["Use Binary CE"]
    Cls -->|"Multiclasse"| CCE["Use Categorical CE"]
    Cls -->|"Desbalanceada"| FL["Use Focal Loss"]
    CCE -->|"Superconfiante?"| LS["Adicione Label Smoothing"]

    Emb -->|"Dados pareados"| CL["Use Contrastive Loss"]
    Emb -->|"Tripletas disponíveis"| TL["Use Triplet Loss"]
    Emb -->|"Lote grande autossupervisionado"| NCE["Use InfoNCE"]
```

### Paisagem de perda

```mermaid
graph LR
    subgraph "Formato da Superfície de Perda"
        MSE_S["MSE<br/>Parábola suave<br/>Mínimo único<br/>Fácil de otimizar"]
        CE_S["Cross-Entropy<br/>Íngreme perto de respostas erradas<br/>Plana perto de respostas certas<br/>Gradientes fortes onde necessário"]
        CL_S["Contrastive<br/>Muitos mínimos locais<br/>Depende da composição do lote<br/>Temperatura controla nitidez"]
    end
    MSE_S -->|"Melhor para"| Reg2["Regressão"]
    CE_S -->|"Melhor para"| Cls2["Classificação"]
    CL_S -->|"Melhor para"| Emb2["Aprendizado de representações"]
```

```figure
cross-entropy-loss
```

## Construa na prática

### Passo 1: MSE e seu gradiente

```python
def mse(predictions, targets):
    n = len(predictions)
    total = 0.0
    for p, t in zip(predictions, targets):
        total += (p - t) ** 2
    return total / n

def mse_gradient(predictions, targets):
    n = len(predictions)
    grads = []
    for p, t in zip(predictions, targets):
        grads.append(2.0 * (p - t) / n)
    return grads
```

### Passo 2: Entropia Cruzada Binária

O problema do `log(0)` é real. Se o modelo prevê exatamente 0 para um exemplo positivo, $\log(0) = -\infty$. O corte (*clipping*) evita isso.

```python
import math

def binary_cross_entropy(predictions, targets, eps=1e-15):
    n = len(predictions)
    total = 0.0
    for p, t in zip(predictions, targets):
        p_clipped = max(eps, min(1 - eps, p))
        total += -(t * math.log(p_clipped) + (1 - t) * math.log(1 - p_clipped))
    return total / n

def bce_gradient(predictions, targets, eps=1e-15):
    grads = []
    for p, t in zip(predictions, targets):
        p_clipped = max(eps, min(1 - eps, p))
        grads.append(-(t / p_clipped) + (1 - t) / (1 - p_clipped))
    return grads
```

### Passo 3: Entropia Cruzada Categórica com Softmax

A Softmax converte logits brutos em probabilidades. Em seguida, calculamos a entropia cruzada em relação aos alvos *one-hot*.

```python
def softmax(logits):
    max_val = max(logits)
    exps = [math.exp(x - max_val) for x in logits]
    total = sum(exps)
    return [e / total for e in exps]

def categorical_cross_entropy(logits, target_index, eps=1e-15):
    probs = softmax(logits)
    p = max(eps, probs[target_index])
    return -math.log(p)

def cce_gradient(logits, target_index):
    probs = softmax(logits)
    grads = list(probs)
    grads[target_index] -= 1.0
    return grads
```

O gradiente de softmax + entropia cruzada simplifica lindamente: é apenas `(probabilidade prevista - 1)` para a classe verdadeira, e `(probabilidade prevista)` para todas as outras classes. Essa simplificação elegante não é coincidência -- é por isso que softmax e entropia cruzada formam um par.

### Passo 4: Label Smoothing

```python
def label_smoothed_cce(logits, target_index, num_classes, alpha=0.1, eps=1e-15):
    probs = softmax(logits)
    loss = 0.0
    for i in range(num_classes):
        if i == target_index:
            smooth_target = 1.0 - alpha + alpha / num_classes
        else:
            smooth_target = alpha / num_classes
        p = max(eps, probs[i])
        loss += -smooth_target * math.log(p)
    return loss
```

### Passo 5: Perda Contrastiva (InfoNCE Simplificada)

```python
def cosine_similarity(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(x * x for x in b))
    if norm_a < 1e-10 or norm_b < 1e-10:
        return 0.0
    return dot / (norm_a * norm_b)

def contrastive_loss(anchor, positive, negatives, temperature=0.07):
    sim_pos = cosine_similarity(anchor, positive) / temperature
    sim_negs = [cosine_similarity(anchor, neg) / temperature for neg in negatives]

    max_sim = max(sim_pos, max(sim_negs)) if sim_negs else sim_pos
    exp_pos = math.exp(sim_pos - max_sim)
    exp_negs = [math.exp(s - max_sim) for s in sim_negs]
    total_exp = exp_pos + sum(exp_negs)

    return -math.log(max(1e-15, exp_pos / total_exp))
```

### Passo 6: MSE vs Entropia Cruzada na Classificação

Treine a mesma rede da lição 04 (conjunto de dados do círculo) com ambas as funções de perda. Veja a entropia cruzada convergir mais rápido.

```python
import random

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


class LossComparisonNetwork:
    def __init__(self, loss_type="bce", hidden_size=8, lr=0.1):
        random.seed(0)
        self.loss_type = loss_type
        self.lr = lr
        self.hidden_size = hidden_size

        self.w1 = [[random.gauss(0, 0.5) for _ in range(2)] for _ in range(hidden_size)]
        self.b1 = [0.0] * hidden_size
        self.w2 = [random.gauss(0, 0.5) for _ in range(hidden_size)]
        self.b2 = 0.0

    def forward(self, x):
        self.x = x
        self.z1 = []
        self.h = []
        for i in range(self.hidden_size):
            z = self.w1[i][0] * x[0] + self.w1[i][1] * x[1] + self.b1[i]
            self.z1.append(z)
            self.h.append(max(0.0, z))

        self.z2 = sum(self.w2[i] * self.h[i] for i in range(self.hidden_size)) + self.b2
        self.out = sigmoid(self.z2)
        return self.out

    def backward(self, target):
        if self.loss_type == "mse":
            d_loss = 2.0 * (self.out - target)
        else:
            eps = 1e-15
            p = max(eps, min(1 - eps, self.out))
            d_loss = -(target / p) + (1 - target) / (1 - p)

        d_sigmoid = self.out * (1 - self.out)
        d_out = d_loss * d_sigmoid

        for i in range(self.hidden_size):
            d_relu = 1.0 if self.z1[i] > 0 else 0.0
            d_h = d_out * self.w2[i] * d_relu
            self.w2[i] -= self.lr * d_out * self.h[i]
            for j in range(2):
                self.w1[i][j] -= self.lr * d_h * self.x[j]
            self.b1[i] -= self.lr * d_h
        self.b2 -= self.lr * d_out

    def compute_loss(self, pred, target):
        if self.loss_type == "mse":
            return (pred - target) ** 2
        else:
            eps = 1e-15
            p = max(eps, min(1 - eps, pred))
            return -(target * math.log(p) + (1 - target) * math.log(1 - p))

    def train(self, data, epochs=200):
        losses = []
        for epoch in range(epochs):
            total_loss = 0.0
            correct = 0
            for x, y in data:
                pred = self.forward(x)
                self.backward(y)
                total_loss += self.compute_loss(pred, y)
                if (pred >= 0.5) == (y >= 0.5):
                    correct += 1
            avg_loss = total_loss / len(data)
            accuracy = correct / len(data) * 100
            losses.append((avg_loss, accuracy))
            if epoch % 50 == 0 or epoch == epochs - 1:
                print(f"    Epoch {epoch:3d}: loss={avg_loss:.4f}, accuracy={accuracy:.1f}%")
        return losses
```

## Use na prática

O PyTorch fornece todas as funções de perda padrão com estabilidade numérica integrada:

```python
import torch
import torch.nn as nn
import torch.nn.functional as F

predictions = torch.tensor([0.9, 0.1, 0.7], requires_grad=True)
targets = torch.tensor([1.0, 0.0, 1.0])

mse_loss = F.mse_loss(predictions, targets)
bce_loss = F.binary_cross_entropy(predictions, targets)

logits = torch.randn(4, 10)
labels = torch.tensor([3, 7, 1, 9])
ce_loss = F.cross_entropy(logits, labels)
ce_smooth = F.cross_entropy(logits, labels, label_smoothing=0.1)
```

Use `F.cross_entropy` (não `F.nll_loss` mais softmax manual). Ele combina log-softmax e verossimilhança negativa em log em uma única operação numericamente estável. Aplicar softmax separadamente e depois tirar o log é menos estável -- você perde precisão na subtração de exponenciais grandes.

Para aprendizado contrastivo, a maioria das equipes usa implementações customizadas ou bibliotecas como `lightly` ou `pytorch-metric-learning`. O loop central é sempre o mesmo: calcular similaridades entre pares, criar a softmax sobre positivos e negativos, fazer backpropagation.

## Entregue

Esta lição produz:
- `outputs/prompt-loss-function-selector.md` -- um prompt reutilizável para escolher a função de perda certa
- `outputs/prompt-loss-debugger.md` -- um prompt de diagnóstico para quando sua curva de perda parece errada

## Exercícios

1. Implemente a perda de Huber (*smooth L1 loss*), que é MSE para erros pequenos e MAE para erros grandes. Treine uma rede de regressão prevendo $y = \sin(x)$ com MSE vs Huber quando 5% dos alvos de treinamento têm ruído aleatório adicionado (*outliers*). Compare o erro final de teste.

2. Adicione *focal loss* ao loop de treinamento de classificação binária. Crie um conjunto de dados desbalanceado (90% classe 0, 10% classe 1). Compare BCE padrão vs *focal loss* ($\gamma = 2$) no *recall* da classe minoritária após 200 épocas.

3. Implemente *triplet loss* com mineração de negativos semidifíceis (*semi-hard negative mining*). Gere dados de embedding 2D para 5 classes. Para cada âncora, encontre o negativo mais difícil que ainda esteja mais distante que o positivo (semidifícil). Compare a convergência com a seleção aleatória de tripletas.

4. Execute a comparação de MSE vs entropia cruzada, mas rastreie as magnitudes de gradiente em cada camada durante o treinamento. Plote a norma média do gradiente por época. Verifique se a entropia cruzada produz gradientes maiores nas épocas iniciais quando o modelo está mais incerto.

5. Implemente a perda de divergência KL e verifique que minimizar $\mathrm{KL}(\text{true} \Vert \text{predicted})$ dá os mesmos gradientes que a entropia cruzada quando a distribuição verdadeira é *one-hot*. Em seguida, tente alvos suaves (como *knowledge distillation*) onde a distribuição "verdadeira" vem da saída softmax de um modelo professor.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Função de perda (Loss function) | "O quão errado o modelo está" | Uma função diferenciável que mapeia previsões e alvos para um escalar que o otimizador minimiza |
| MSE | "Erro quadrático médio" | Média das diferenças ao quadrado entre previsões e alvos; penaliza erros grandes quadraticamente |
| Entropia cruzada (Cross-entropy) | "A perda de classificação" | Mede a divergência entre a distribuição de probabilidade prevista e a distribuição verdadeira usando $-\log(p)$ |
| Entropia cruzada binária | "BCE" | Entropia cruzada para duas classes: $-(y \log(p) + (1-y) \log(1-p))$ |
| Label smoothing | "Suavizar os alvos" | Substituir alvos rígidos 0/1 por valores suaves (ex: 0.1/0.9) para evitar superconfiança e melhorar a generalização |
| Perda contrastiva | "Puxar junto, empurrar separado" | Uma perda que aprende representações tornando pares semelhantes próximos e pares diferentes distantes no espaço de embeddings |
| InfoNCE | "A perda do CLIP/SimCLR" | Entropia cruzada normalizada e escalada por temperatura sobre pontuações de similaridade; trata o aprendizado contrastivo como classificação |
| Focal loss | "A correção para dados desbalanceados" | Entropia cruzada ponderada por $(1-p_t)^\gamma$ para reduzir o peso de exemplos fáceis e focar nos difíceis |
| Triplet loss | "Âncora-positivo-negativo" | Empurra a âncora mais perto do positivo do que do negativo por pelo menos uma margem no espaço de embeddings |
| Temperatura | "Botão de nitidez" | Um divisor escalar nos logits/similaridades que controla o quão concentrada é a distribuição resultante; menor = mais nítida |

## Leitura adicional

- Lin et al., "Focal Loss for Dense Object Detection" (2017) -- introduziu a *focal loss* para lidar com desbalanceamento extremo de classes na detecção de objetos (RetinaNet)
- Chen et al., "A Simple Framework for Contrastive Learning of Visual Representations" (SimCLR, 2020) -- definiu o pipeline moderno de aprendizado contrastivo com perda NT-Xent
- Szegedy et al., "Rethinking the Inception Architecture" (2016) -- introduziu o *label smoothing* como técnica de regularização, agora padrão na maioria dos grandes modelos
- Hinton et al., "Distilling the Knowledge in a Neural Network" (2015) -- *knowledge distillation* usando alvos suaves e divergência KL, fundamental para compressão de modelos
