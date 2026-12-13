# Classificação de Imagens

> Um classificador é uma função de pixels para uma distribuição de probabilidade sobre classes. Todo o resto é encanamento.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 2 Lição 09 (Avaliação de Modelos), Fase 3 Lição 10 (Mini Framework), Fase 4 Lição 03 (CNNs)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Construir um pipeline completo de classificação de imagens no CIFAR-10: dataset, augmentation, modelo, laço de treinamento, avaliação
- Explicar o papel de cada componente (dataloader, função de perda, otimizador, scheduler, augmentation) e prever como quebrar qualquer um deles se manifesta na curva de perda
- Implementar mixup, cutout e label smoothing do zero e justificar quando cada um vale a pena
- Ler uma matriz de confusão e uma tabela de precisão/revocação por classe para diagnosticar falhas do dataset e do modelo além da acurácia agregada

## O problema

Toda tarefa de visão que vai para produção se reduz à classificação de imagens em algum nível. Detecção classifica regiões. Segmentação classifica pixels. Recuperação ranqueia por similaridade a centroides de classe. Acertar a classificação — o laço do dataset, a política de augmentation, a perda, a avaliação — é a habilidade que se transfere para todas as outras tarefas da fase.

A maioria dos bugs de classificação não está no modelo. Eles moram no pipeline: uma normalização quebrada, um conjunto de treino sem embaralhamento, augmentation que distorce rótulos, uma divisão de validação contaminada por dados de treino, uma taxa de aprendizado que diverge silenciosamente após a época 30. Uma CNN que bateria 93% no CIFAR-10 com uma configuração correta frequentemente marca 70-75% com uma quebrada, e a curva de perda parece plausível o tempo todo.

Esta lição conecta o pipeline inteiro à mão para que cada parte seja inspecionável. Você não vai usar nada de `torchvision.datasets` que possa esconder um bug.

## O conceito

### O pipeline de classificação

```mermaid
flowchart LR
    A["Dataset<br/>(imagens + rótulos)"] --> B["Augment<br/>(transformações aleatórias)"]
    B --> C["Normalizar<br/>(média/desvio)"]
    C --> D["DataLoader<br/>(batch + shuffle)"]
    D --> E["Modelo<br/>(CNN)"]
    E --> F["Logits<br/>(N, C)"]
    F --> G["Perda Cross-entropy"]
    F --> H["Argmax<br/>na avaliação"]
    G --> I["Backward"]
    I --> J["Passo do otimizador"]
    J --> K["Passo do scheduler"]
    K --> E

    style A fill:#dbeafe,stroke:#2563eb
    style E fill:#fef3c7,stroke:#d97706
    style G fill:#fecaca,stroke:#dc2626
    style H fill:#dcfce7,stroke:#16a34a
```

Cada linha neste laço é onde um bug pode morar. A cross-entropy recebe logits brutos, não saídas de softmax, então qualquer `model(x).softmax()` antes da perda calcula silenciosamente o gradiente errado. Augmentations se aplicam apenas às entradas, não aos rótulos — exceto o mixup, que mistura ambos. `optimizer.zero_grad()` deve acontecer uma vez por passo; pular isso acumula gradientes e parece uma taxa de aprendizado descontroladamente instável. Cada um desses bugs achata a curva de aprendizado sem lançar erro.

### Cross-entropy, logits e softmax

Um classificador produz `C` números por imagem chamados logits. Aplicar softmax os converte em uma distribuição de probabilidade:

```math
\mathop{\mathrm{softmax}}(z)_i = \frac{\exp(z_i)}{\sum_j \exp(z_j)}
```

A cross-entropy mede o log negativo da probabilidade da classe correta:

```math
\begin{aligned}
\mathrm{CE}(z, y) &= -\log\left( \mathop{\mathrm{softmax}}(z)_y \right) \\
&= -z_y + \log\left( \sum_j \exp(z_j) \right)
\end{aligned}
```

A forma da direita é a numericamente estável (log-sum-exp). O `nn.CrossEntropyLoss` do PyTorch funde softmax + NLL em uma única operação e recebe logits brutos diretamente. Aplicar softmax você mesmo antes é quase sempre um bug — você calcula $\log(\mathop{\mathrm{softmax}}(\mathop{\mathrm{softmax}}(z)))$, uma quantidade sem sentido.

### Por que augmentation funciona

Uma CNN tem viés indutivo para translação (pelo compartilhamento de pesos), mas nenhuma invariância embutida a recortes, espelhamentos, variação de cor ou oclusão. A única forma de ensinar essas invariâncias a ela é mostrar pixels que as exercitem. Toda transformação aleatória durante o treino é uma forma de dizer: "estas duas imagens têm o mesmo rótulo; aprenda as características que ignoram a diferença."

```
Recorte original:  "cachorro olhando para a esquerda"
Flip:              "cachorro olhando para a direita"  <- mesmo rótulo, pixels diferentes
Rotate(+15):       "cachorro, leve inclinação"
Colour jitter:     "cachorro sob luz mais quente"
RandomErasing:     "cachorro com um pedaço faltando"
```

A regra: augmentation deve preservar o rótulo. Cutout e rotação em um dígito podem transformar "6" em "9"; para esse dataset você usa faixas de rotação menores e escolhe augmentations que respeitem as invariâncias específicas de dígitos.

### Mixup e cutmix

Augmentation comum transforma pixels, mas mantém os rótulos one-hot. **Mixup** e **cutmix** quebram isso interpolando ambos.

```
Mixup:
  lambda ~ Beta(a, a)
  x = lambda * x_i + (1 - lambda) * x_j
  y = lambda * y_i + (1 - lambda) * y_j

Cutmix:
  cola um retângulo aleatório de x_j em x_i
  y = mistura ponderada pela área de y_i e y_j
```

Por que ajuda: o modelo para de memorizar alvos one-hot pontiagudos e aprende a interpolar entre classes. A perda de treino sobe, a acurácia de teste sobe. É a melhoria de robustez mais barata para qualquer classificador.

### Label smoothing

Um primo do mixup. Em vez de treinar contra `[0, 0, 1, 0, 0]`, treine contra `[eps/C, eps/C, 1-eps+eps/C, eps/C, eps/C]` para um `eps` pequeno como 0.1 (o alvo one-hot misturado com uma distribuição uniforme, então ainda soma 1). Impede o modelo de produzir logits arbitrariamente agudos e melhora a calibração quase sem custo. Embutido em `nn.CrossEntropyLoss(label_smoothing=0.1)` desde o PyTorch 1.10.

### Avaliação além da acurácia

Acurácia agregada esconde desbalanceamento. Um classificador binário 90-10 que sempre prevê a classe majoritária marca 90%. As ferramentas que realmente dizem o que está acontecendo:

- **Acurácia por classe** — um número por classe; expõe imediatamente categorias com baixo desempenho.
- **Matriz de confusão** — grade $C \times C$ com linha $i$ coluna $j$ = contagem da classe verdadeira $i$ prevista como classe $j$; a diagonal está certa, fora da diagonal é onde seu modelo tropeça.
- **Top-1 / Top-5** — se a classe correta está entre a 1ª ou as 5 primeiras previsões; Top-5 importa para o ImageNet porque classes como "Norwich terrier" vs "Norfolk terrier" são genuinamente ambíguas.
- **Calibração (ECE)** — uma previsão com confiança 0.8 acerta 80% das vezes? Redes modernas são sistematicamente superconfiantes; corrija com temperature scaling ou label smoothing.

```figure
receptive-field
```

## Construa na prática

### Passo 1: Um dataset sintético determinístico

O CIFAR-10 mora em disco. Para tornar esta lição reprodutível e rápida, construímos um dataset sintético que se parece com o CIFAR — imagens RGB 32x32 com estrutura específica por classe que o modelo precisa aprender. Exatamente o mesmo pipeline funciona sem alterações no CIFAR-10 real.

```python
import numpy as np
import torch
from torch.utils.data import Dataset


def synthetic_cifar(num_per_class=1000, num_classes=10, seed=0):
    rng = np.random.default_rng(seed)
    X = []
    Y = []
    for c in range(num_classes):
        centre = rng.uniform(0, 1, (3,))
        freq = 2 + c
        for _ in range(num_per_class):
            yy, xx = np.meshgrid(np.linspace(0, 1, 32), np.linspace(0, 1, 32), indexing="ij")
            r = np.sin(xx * freq) * 0.5 + centre[0]
            g = np.cos(yy * freq) * 0.5 + centre[1]
            b = (xx + yy) * 0.5 * centre[2]
            img = np.stack([r, g, b], axis=-1)
            img += rng.normal(0, 0.08, img.shape)
            img = np.clip(img, 0, 1)
            X.append(img.astype(np.float32))
            Y.append(c)
    X = np.stack(X)
    Y = np.array(Y)
    idx = rng.permutation(len(X))
    return X[idx], Y[idx]


class ArrayDataset(Dataset):
    def __init__(self, X, Y, transform=None):
        self.X = X
        self.Y = Y
        self.transform = transform

    def __len__(self):
        return len(self.X)

    def __getitem__(self, i):
        img = self.X[i]
        if self.transform is not None:
            img = self.transform(img)
        img = torch.from_numpy(img).permute(2, 0, 1)
        return img, int(self.Y[i])
```

Cada classe recebe sua própria paleta de cores e padrão de frequência, além de ruído gaussiano para forçar o modelo a aprender o sinal em vez de memorizar pixels. Dez classes, mil imagens cada, permutadas.

### Passo 2: Normalização e augmentation

As duas transformações que todo pipeline de visão tem.

```python
def standardize(mean, std):
    mean = np.array(mean, dtype=np.float32)
    std = np.array(std, dtype=np.float32)
    def _fn(img):
        return (img - mean) / std
    return _fn


def random_hflip(p=0.5):
    def _fn(img):
        if np.random.random() < p:
            return img[:, ::-1, :].copy()
        return img
    return _fn


def random_crop(pad=4):
    def _fn(img):
        h, w = img.shape[:2]
        padded = np.pad(img, ((pad, pad), (pad, pad), (0, 0)), mode="reflect")
        y = np.random.randint(0, 2 * pad)
        x = np.random.randint(0, 2 * pad)
        return padded[y:y + h, x:x + w, :]
    return _fn


def compose(*fns):
    def _fn(img):
        for fn in fns:
            img = fn(img)
        return img
    return _fn
```

Faça reflect-pad antes do recorte, não zero-pad, porque bordas pretas são um sinal que o modelo aprenderia a ignorar de forma não útil.

### Passo 3: Mixup

Mistura duas imagens e dois rótulos dentro do passo de treinamento. Implementado como uma transformação de lote (batch) para que viva ao lado do forward pass em vez de dentro do dataset.

```python
def mixup_batch(x, y, num_classes, alpha=0.2):
    if alpha <= 0:
        return x, torch.nn.functional.one_hot(y, num_classes).float()
    lam = float(np.random.beta(alpha, alpha))
    idx = torch.randperm(x.size(0), device=x.device)
    x_mixed = lam * x + (1 - lam) * x[idx]
    y_onehot = torch.nn.functional.one_hot(y, num_classes).float()
    y_mixed = lam * y_onehot + (1 - lam) * y_onehot[idx]
    return x_mixed, y_mixed


def soft_cross_entropy(logits, soft_targets):
    log_probs = torch.log_softmax(logits, dim=-1)
    return -(soft_targets * log_probs).sum(dim=-1).mean()
```

`soft_cross_entropy` é a cross-entropy contra uma distribuição de rótulos suaves. Ela se reduz ao caso one-hot usual quando o alvo é exatamente one-hot.

### Passo 4: O laço de treinamento

A receita completa: uma passada pelos dados, gradientes uma vez por lote, scheduler avançado uma vez por época.

```python
import torch
import torch.nn as nn
from torch.utils.data import DataLoader
from torch.optim import SGD
from torch.optim.lr_scheduler import CosineAnnealingLR

def train_one_epoch(model, loader, optimizer, device, num_classes, use_mixup=True):
    model.train()
    total, correct, loss_sum = 0, 0, 0.0
    for x, y in loader:
        x, y = x.to(device), y.to(device)
        if use_mixup:
            x_m, y_soft = mixup_batch(x, y, num_classes)
            logits = model(x_m)
            loss = soft_cross_entropy(logits, y_soft)
        else:
            logits = model(x)
            loss = nn.functional.cross_entropy(logits, y, label_smoothing=0.1)
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
        loss_sum += loss.item() * x.size(0)
        total += x.size(0)
        # Acurácia de treino vs os rótulos não misturados `y` é apenas uma aproximação
        # quando mixup está ligado (o modelo viu alvos suaves, não y). Trate como um
        # sinal grosseiro de progresso; confie na acurácia de validação para desempenho real.
        with torch.no_grad():
            pred = logits.argmax(dim=-1)
            correct += (pred == y).sum().item()
    return loss_sum / total, correct / total


@torch.no_grad()
def evaluate(model, loader, device, num_classes):
    model.eval()
    total, correct = 0, 0
    loss_sum = 0.0
    cm = torch.zeros(num_classes, num_classes, dtype=torch.long)
    for x, y in loader:
        x, y = x.to(device), y.to(device)
        logits = model(x)
        loss = nn.functional.cross_entropy(logits, y)
        pred = logits.argmax(dim=-1)
        for t, p in zip(y.cpu(), pred.cpu()):
            cm[t, p] += 1
        loss_sum += loss.item() * x.size(0)
        total += x.size(0)
        correct += (pred == y).sum().item()
    return loss_sum / total, correct / total, cm
```

Cinco invariantes que você verifica toda vez que escreve um laço de treinamento:

1. `model.train()` antes do treino, `model.eval()` antes da avaliação — alterna o comportamento de dropout e batchnorm.
2. `.zero_grad()` antes de `.backward()`.
3. `.item()` ao acumular métricas para que nada mantenha o grafo de computação vivo.
4. `@torch.no_grad()` durante a avaliação — economiza memória e tempo, previne acidentes sutis.
5. Argmax sobre logits brutos, não softmax — mesmo resultado, uma operação a menos.

### Passo 5: Juntar tudo

Use a `TinyResNet` da lição anterior, treine por algumas épocas e avalie.

```python
from main import synthetic_cifar, ArrayDataset
from main import standardize, random_hflip, random_crop, compose
from main import mixup_batch, soft_cross_entropy
from main import train_one_epoch, evaluate
# TinyResNet vem da lição anterior (03-cnns-lenet-to-resnet).
# Ajuste o caminho de importação para onde você salvou o código da lição anterior.
from cnns_lenet_to_resnet import TinyResNet  # placeholder de exemplo

X, Y = synthetic_cifar(num_per_class=500)
split = int(0.9 * len(X))
X_train, Y_train = X[:split], Y[:split]
X_val, Y_val = X[split:], Y[split:]

mean = [0.5, 0.5, 0.5]
std = [0.25, 0.25, 0.25]
train_tf = compose(random_hflip(), random_crop(pad=4), standardize(mean, std))
eval_tf = standardize(mean, std)

train_ds = ArrayDataset(X_train, Y_train, transform=train_tf)
val_ds = ArrayDataset(X_val, Y_val, transform=eval_tf)

train_loader = DataLoader(train_ds, batch_size=128, shuffle=True, num_workers=0)
val_loader = DataLoader(val_ds, batch_size=256, shuffle=False, num_workers=0)

device = "cuda" if torch.cuda.is_available() else "cpu"
model = TinyResNet(num_classes=10).to(device)
optimizer = SGD(model.parameters(), lr=0.1, momentum=0.9, weight_decay=5e-4, nesterov=True)
scheduler = CosineAnnealingLR(optimizer, T_max=10)

for epoch in range(10):
    tr_loss, tr_acc = train_one_epoch(model, train_loader, optimizer, device, 10, use_mixup=True)
    va_loss, va_acc, _ = evaluate(model, val_loader, device, 10)
    scheduler.step()
    print(f"epoch {epoch:2d}  lr {scheduler.get_last_lr()[0]:.4f}  "
          f"train {tr_loss:.3f}/{tr_acc:.3f}  val {va_loss:.3f}/{va_acc:.3f}")
```

No dataset sintético, isso chega a acurácia de validação quase perfeita em cinco épocas, que é o objetivo: o pipeline está correto, o modelo consegue aprender o que é aprendível. Troque o dataset pelo CIFAR-10 real e o mesmo laço treina até ~90% sem alterações.

### Passo 6: Ler a matriz de confusão

Acurácia sozinha nunca diz onde o modelo está falhando. A matriz de confusão diz.

```python
def print_confusion(cm, labels=None):
    c = cm.shape[0]
    labels = labels or [str(i) for i in range(c)]
    print(f"{'':>6}" + "".join(f"{l:>5}" for l in labels))
    for i in range(c):
        row = cm[i].tolist()
        print(f"{labels[i]:>6}" + "".join(f"{v:>5}" for v in row))
    print()
    tp = cm.diag().float()
    fp = cm.sum(dim=0).float() - tp
    fn = cm.sum(dim=1).float() - tp
    prec = tp / (tp + fp).clamp_min(1)
    rec = tp / (tp + fn).clamp_min(1)
    f1 = 2 * prec * rec / (prec + rec).clamp_min(1e-9)
    for i in range(c):
        print(f"{labels[i]:>6}  prec {prec[i]:.3f}  rec {rec[i]:.3f}  f1 {f1[i]:.3f}")

_, _, cm = evaluate(model, val_loader, device, 10)
print_confusion(cm)
```

Linhas são classes verdadeiras, colunas são previsões. Um agrupamento de contagens fora da diagonal entre as classes 3 e 5 significa que o modelo confunde essas duas e dá a você um ponto de partida para coleta direcionada de dados ou uma augmentation específica de classe.

## Use na prática

`torchvision` encapsula tudo acima em componentes idiomáticos. Para o CIFAR-10 real, o pipeline completo são quatro linhas mais um laço de treinamento.

```python
from torchvision.datasets import CIFAR10
from torchvision.transforms import Compose, RandomCrop, RandomHorizontalFlip, ToTensor, Normalize

mean = (0.4914, 0.4822, 0.4465)
std = (0.2470, 0.2435, 0.2616)
train_tf = Compose([
    RandomCrop(32, padding=4, padding_mode="reflect"),
    RandomHorizontalFlip(),
    ToTensor(),
    Normalize(mean, std),
])
eval_tf = Compose([ToTensor(), Normalize(mean, std)])

train_ds = CIFAR10(root="./data", train=True,  download=True, transform=train_tf)
val_ds   = CIFAR10(root="./data", train=False, download=True, transform=eval_tf)
```

Duas coisas a notar: a média/desvio são **específicos do dataset** — computados no conjunto de treino do CIFAR-10, não do ImageNet — e o reflect pad é a política de recorte padrão da comunidade. Copiar e colar estatísticas do ImageNet aqui é um vazamento de ~1% de acurácia que ninguém percebe até alguém fazer profiling do modelo.

## Entregue

Esta lição produz:

- `outputs/prompt-classifier-pipeline-auditor.md` — um prompt que audita um script de treinamento para os cinco invariantes acima e expõe a primeira violação.
- `outputs/skill-classification-diagnostics.md` — uma skill que, dada uma matriz de confusão e uma lista de nomes de classes, resume falhas por classe e propõe a correção única de maior impacto.

## Exercícios

1. **(Fácil)** Treine o mesmo modelo com e sem mixup por cinco épocas no dataset sintético. Plote a perda de treino e validação para ambos. Explique por que a perda de treino com mixup é maior enquanto a acurácia de validação é similar ou melhor.
2. **(Médio)** Implemente Cutout — zere um quadrado aleatório de 8x8 em cada imagem de treino — e rode uma ablação vs sem augmentation, hflip+crop, hflip+crop+cutout, hflip+crop+mixup. Relate a acurácia de validação de cada um.
3. **(Difícil)** Construa um pipeline para CIFAR-100 (100 classes, mesmo tamanho de entrada) e reproduza uma execução de treino de ResNet-34 dentro de 1% da acurácia publicada. Extras: faça uma varredura de três taxas de aprendizado e dois weight decays, registre em um CSV local e produza a tabela final de maiores confusões da matriz de confusão.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Logits | "Saídas brutas" | O vetor pré-softmax de C números por imagem; a cross-entropy espera estes, não valores após softmax |
| Cross-entropy | "A perda" | Log-probabilidade negativa da classe correta; combina log-softmax e NLL em uma operação estável |
| DataLoader | "O gerador de lotes" | Encapsula um dataset com embaralhamento, agrupamento em lotes (batching) e carregamento (opcional) com múltiplos workers; leva a culpa por metade dos bugs de treino |
| Augmentation | "Transformações aleatórias" | Qualquer transformação em nível de pixel no momento do treino que preserva o rótulo; ensina invariâncias que a CNN não possui nativamente |
| Mixup / Cutmix | "Misturar duas imagens" | Mistura tanto entradas quanto rótulos para que o classificador aprenda interpolações suaves em vez de fronteiras rígidas |
| Label smoothing | "Alvos mais suaves" | Substitui one-hot por (1-eps+eps/C, eps/C, ...); melhora a calibração e aumenta levemente a acurácia |
| Acurácia Top-k | "Top-5" | A classe correta está entre as k previsões de maior probabilidade; usada em datasets com classes genuinamente ambíguas |
| Matriz de confusão | "Onde moram os erros" | Tabela C x C onde a entrada (i, j) conta imagens da classe verdadeira i previstas como j; a diagonal é acerto, fora da diagonal diz o que corrigir |

## Leitura complementar

- [CS231n: Training Neural Networks](https://cs231n.github.io/neural-networks-3/) — ainda o tour mais claro do pipeline de treinamento em uma única página
- [Bag of Tricks for Image Classification (He et al., 2019)](https://arxiv.org/abs/1812.01187) — cada pequeno truque que juntos somam 3-4% à acurácia do ResNet no ImageNet
- [mixup: Beyond Empirical Risk Minimization (Zhang et al., 2017)](https://arxiv.org/abs/1710.09412) — o artigo original do mixup; três páginas de teoria mais experimentos convincentes
- [Why temperature scaling matters (Guo et al., 2017)](https://arxiv.org/abs/1706.04599) — o artigo que provou que redes modernas são descalibradas e resolveu isso com um parâmetro escalar
