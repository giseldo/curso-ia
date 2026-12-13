# Introdução ao PyTorch

> Você construiu o motor a partir de pistões e virabrequins. Agora aprenda aquele que todo mundo realmente dirige.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Lição 03.10 (Construa Seu Próprio Mini Framework)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Construir e treinar redes neurais usando `nn.Module`, `nn.Sequential` e autograd do PyTorch
- Usar tensores do PyTorch, aceleração em GPU e o loop de treinamento padrão (`zero_grad`, `forward`, `loss`, `backward`, `step`)
- Converter os componentes do seu mini framework feito do zero para seus equivalentes em PyTorch
- Perfilar e comparar a velocidade de treinamento entre seu framework em Python puro e o PyTorch na mesma tarefa

## O problema

Você tem um mini framework funcional. Camadas lineares, ReLU, dropout, batch norm, Adam, um DataLoader, um loop de treinamento. Ele treina uma rede de 4 camadas em um problema de classificação de círculo em Python puro.

Ele também é 500x mais lento que o PyTorch no mesmo problema.

Seu mini framework processa uma amostra por vez com loops Python aninhados. O PyTorch despacha as mesmas operações para kernels C++/CUDA otimizados que rodam em GPU. Em uma única NVIDIA A100, o PyTorch treina uma ResNet-50 (25,6M parâmetros) no ImageNet (1,28M imagens) em cerca de 6 horas. Seu framework levaria aproximadamente 3.000 horas na mesma tarefa -- se não ficasse sem memória antes.

Velocidade não é a única lacuna. Seu framework não tem suporte a GPU. Não tem diferenciação automática -- você escreveu `backward()` manualmente para cada módulo. Não tem serialização. Não tem treinamento distribuído. Não tem precisão mista. Não tem como depurar o fluxo de gradiente sem instruções `print`.

O PyTorch preenche cada uma dessas lacunas. E faz isso mantendo exatamente o mesmo modelo mental que você já construiu: `Module`, `forward()`, `parameters()`, `backward()`, `optimizer.step()`. Os conceitos são transferidos um para um. A sintaxe é quase idêntica. A diferença é que o PyTorch encapsula uma década de engenharia de sistemas por trás da mesma interface que você projetou do zero.

## O conceito

### Por que o PyTorch venceu

Em 2015, o TensorFlow exigia que você definisse um grafo de computação estático antes de rodar qualquer coisa. Você construía o grafo, compilava e depois alimentava dados através dele. Depurar significava encarar visualizações de grafos. Mudar a arquitetura significava reconstruir o grafo do zero.

O PyTorch foi lançado em 2017 com uma filosofia diferente: execução imediata (*eager execution*). Você escreve Python. Ele roda imediatamente. `y = model(x)` realmente calcula `y` agora mesmo, não "adiciona um nó a um grafo que calculará `y` depois". Isso significou que ferramentas padrão de depuração Python funcionavam. `print()` funcionava. `pdb` funcionava. `if/else` no seu forward pass funcionava.

Em 2020, o mercado havia falado. A participação do PyTorch em artigos de pesquisa de ML foi de 7% (2017) para mais de 75% (2022). Meta, Google DeepMind, OpenAI, Anthropic e Hugging Face usam o PyTorch como seu framework principal. O TensorFlow 2.x adotou execução imediata em resposta -- admissão tácita de que o design do PyTorch estava correto.

A lição: a experiência do desenvolvedor se acumula. Um framework que é 10% mais lento mas 50% mais rápido para depurar vence todas as vezes.

### Tensores

Um tensor é um array multidimensional com três propriedades críticas: formato (`shape`), tipo de dado (`dtype`) e dispositivo (`device`).

```python
import torch

x = torch.zeros(3, 4)           # shape: (3, 4), dtype: float32, device: cpu
x = torch.randn(2, 3, 224, 224) # batch of 2 RGB images, 224x224
x = torch.tensor([1, 2, 3])     # from a Python list
```

**Shape** é a dimensionalidade. Um escalar tem formato `()`, um vetor é `(n,)`, uma matriz é `(m, n)`, um lote de imagens é `(batch, channels, height, width)`.

**Dtype** controla precisão e memória.

| dtype | Bits | Intervalo | Caso de uso |
|-------|------|-----------|-------------|
| float32 | 32 | ~7 dígitos decimais | Treinamento padrão |
| float16 | 16 | ~3.3 dígitos decimais | Precisão mista |
| bfloat16 | 16 | Mesmo intervalo que float32, menos precisão | Treinamento de LLMs |
| int8 | 8 | -128 a 127 | Inferência quantizada |

**Device** determina onde a computação acontece.

```python
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
x = torch.randn(3, 4, device=device)
x = x.to("cuda")
x = x.cpu()
```

Toda operação exige que todos os tensores estejam no mesmo dispositivo. Esse é o erro #1 do PyTorch que iniciantes encontram: `RuntimeError: Expected all tensors to be on the same device`. Corrija movendo tudo para o mesmo dispositivo antes da computação.

**Redimensionar (Reshaping)** é tempo constante -- muda os metadados, não os dados.

```python
x = torch.randn(2, 3, 4)
x.view(2, 12)      # reshape to (2, 12) -- must be contiguous
x.reshape(6, 4)    # reshape to (6, 4) -- works always
x.permute(2, 0, 1) # reorder dimensions
x.unsqueeze(0)     # add dimension: (1, 2, 3, 4)
x.squeeze()        # remove size-1 dimensions
```

### Autograd

Seu mini framework exigia que você implementasse `backward()` para cada módulo. O PyTorch não exige. Ele registra cada operação em tensores em um grafo acíclico direcionado (o grafo computacional) e depois percorre esse grafo ao contrário para calcular gradientes automaticamente.

```mermaid
graph LR
    x["x (folha)"] --> mul["*"]
    w["w (folha, requires_grad)"] --> mul
    mul --> add["+"]
    b["b (folha, requires_grad)"] --> add
    add --> loss["loss"]
    loss --> |".backward()"| add
    add --> |"grad"| b
    add --> |"grad"| mul
    mul --> |"grad"| w
```

A diferença-chave em relação ao seu framework: o PyTorch usa autodiff baseada em fita (*tape-based*). Cada operação anexa a uma "fita" durante o forward pass. Chamar `.backward()` reproduz a fita ao contrário.

```python
x = torch.randn(3, requires_grad=True)
y = x ** 2 + 3 * x
z = y.sum()
z.backward()
print(x.grad)  # dz/dx = 2x + 3
```

Três regras do autograd:

1. Apenas tensores folha com `requires_grad=True` acumulam gradientes
2. Gradientes acumulam por padrão -- chame `optimizer.zero_grad()` antes de cada backward pass
3. `torch.no_grad()` desativa o rastreamento de gradientes (use durante a avaliação)

### nn.Module

`nn.Module` é a classe base para todo componente de rede neural no PyTorch. Você já construiu essa abstração na Lição 10. A versão do PyTorch adiciona registro automático de parâmetros, descoberta recursiva de módulos, gerenciamento de dispositivo e serialização de `state_dict`.

```python
import torch.nn as nn

class MLP(nn.Module):
    def __init__(self, input_dim, hidden_dim, output_dim):
        super().__init__()
        self.layer1 = nn.Linear(input_dim, hidden_dim)
        self.relu = nn.ReLU()
        self.layer2 = nn.Linear(hidden_dim, output_dim)

    def forward(self, x):
        x = self.layer1(x)
        x = self.relu(x)
        x = self.layer2(x)
        return x
```

Quando você atribui um `nn.Module` ou `nn.Parameter` como um atributo no `__init__`, o PyTorch o registra automaticamente. `model.parameters()` coleta recursivamente todo parâmetro registrado. É por isso que você nunca precisa reunir pesos manualmente como fazia no mini framework.

Principais blocos de construção:

| Módulo | O que faz | Parâmetros |
|--------|-----------|------------|
| nn.Linear(in, out) | $Wx + b$ | in*out + out |
| nn.Conv2d(in_ch, out_ch, k) | Convolução 2D | in_ch*out_ch*k*k + out_ch |
| nn.BatchNorm1d(features) | Normaliza ativações | 2 * features |
| nn.Dropout(p) | Zeramento aleatório | 0 |
| nn.ReLU() | $\max(0, x)$ | 0 |
| nn.GELU() | Erro linear gaussiano | 0 |
| nn.Embedding(vocab, dim) | Tabela de consulta (*lookup*) | vocab * dim |
| nn.LayerNorm(dim) | Normalização por amostra | 2 * dim |

### Funções de perda e otimizadores

O PyTorch traz versões prontas para produção de tudo o que você construiu.

**Funções de perda** (de `torch.nn`):

| Perda | Tarefa | Entrada |
|-------|--------|---------|
| nn.MSELoss() | Regressão | Qualquer formato |
| nn.CrossEntropyLoss() | Classificação multiclasse | Logits (não softmax) |
| nn.BCEWithLogitsLoss() | Classificação binária | Logits (não sigmoide) |
| nn.L1Loss() | Regressão (robusta) | Qualquer formato |
| nn.CTCLoss() | Alinhamento de sequências | Probabilidades em log |

Nota: `CrossEntropyLoss` combina `LogSoftmax` + `NLLLoss` internamente. Passe logits brutos, não saídas softmax. Esse é um erro comum que produz gradientes errados silenciosamente.

**Otimizadores** (de `torch.optim`):

| Otimizador | Quando usar | LR típica |
|------------|-------------|-----------|
| SGD(params, lr, momentum) | CNNs, pipelines bem ajustados | 0.01--0.1 |
| Adam(params, lr) | Ponto de partida padrão | 1e-3 |
| AdamW(params, lr, weight_decay) | Transformers, *fine-tuning* | 1e-4--1e-3 |
| LBFGS(params) | Pequena escala, segunda ordem | 1.0 |

### O loop de treinamento

Todo loop de treinamento em PyTorch segue o mesmo padrão de 5 passos. Você já conhece isso da Lição 10.

```mermaid
sequenceDiagram
    participant D as DataLoader
    participant M as Model
    participant L as Loss fn
    participant O as Optimizer

    loop Cada Época
        D->>M: batch = next(dataloader)
        M->>L: predictions = model(batch)
        L->>L: loss = criterion(predictions, targets)
        L->>M: loss.backward()
        O->>M: optimizer.step()
        O->>O: optimizer.zero_grad()
    end
```

O padrão canônico:

```python
for epoch in range(num_epochs):
    model.train()
    for inputs, targets in train_loader:
        inputs, targets = inputs.to(device), targets.to(device)
        optimizer.zero_grad()
        outputs = model(inputs)
        loss = criterion(outputs, targets)
        loss.backward()
        optimizer.step()
```

Cinco linhas dentro do loop de lote. Cinco linhas que treinaram GPT-4, Stable Diffusion e LLaMA. A arquitetura muda. Os dados mudam. Essas cinco linhas não mudam.

### Dataset e DataLoader

O `Dataset` do PyTorch é uma classe abstrata com dois métodos: `__len__` e `__getitem__`. O `DataLoader` o encapsula com agrupamento em lotes, embaralhamento e carregamento de dados multiprocesso.

```python
from torch.utils.data import Dataset, DataLoader

class MNISTDataset(Dataset):
    def __init__(self, images, labels):
        self.images = images
        self.labels = labels

    def __len__(self):
        return len(self.labels)

    def __getitem__(self, idx):
        return self.images[idx], self.labels[idx]

loader = DataLoader(dataset, batch_size=64, shuffle=True, num_workers=4)
```

`num_workers=4` cria 4 processos para carregar dados em paralelo enquanto a GPU treina no lote atual. Em cargas limitadas por disco (imagens grandes, áudio), isso sozinho pode dobrar a velocidade de treinamento.

### Treinamento em GPU

Movendo um modelo para GPU:

```python
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
model = model.to(device)
```

Isso move recursivamente todos os parâmetros e buffers para a GPU. Em seguida, mova cada lote durante o treinamento:

```python
inputs, targets = inputs.to(device), targets.to(device)
```

**Precisão mista (Mixed precision)** reduz pela metade o uso de memória e dobra a taxa de transferência em GPUs modernas (A100, H100, RTX 4090) executando forward/backward em `float16` enquanto mantém os pesos mestres em `float32`:

```python
from torch.amp import autocast, GradScaler

scaler = GradScaler()
for inputs, targets in loader:
    with autocast(device_type="cuda"):
        outputs = model(inputs)
        loss = criterion(outputs, targets)
    scaler.scale(loss).backward()
    scaler.step(optimizer)
    scaler.update()
    optimizer.zero_grad()
```

### Comparação: Mini Framework vs PyTorch vs JAX

| Recurso | Mini Framework (L10) | PyTorch | JAX |
|---------|---------------------|---------|-----|
| Autodiff | `backward()` manual | Autograd baseado em fita | Transformações funcionais |
| Execução | Imediata (loops Python) | Imediata (kernels C++) | Rastreada + compilada JIT |
| Suporte a GPU | Não | Sim (CUDA, ROCm, MPS) | Sim (CUDA, TPU) |
| Velocidade (MNIST MLP) | ~300s/época | ~0.5s/época | ~0.3s/época |
| Sistema de módulos | Classe Module customizada | `nn.Module` | Funções sem estado (Flax/Equinox) |
| Depuração | `print()` | `print()`, `pdb`, `breakpoint()` | Mais difícil (rastreamento JIT quebra `print`) |
| Ecossistema | Nenhum | Hugging Face, Lightning, timm | Flax, Optax, Orbax |
| Curva de aprendizado | Você construiu | Moderada | Íngreme (paradigma funcional) |
| Uso em produção | Problemas de brinquedo | Meta, OpenAI, Anthropic, HF | Google DeepMind, Midjourney |

```figure
dropout-mask
```

## Construa na prática

Uma MLP de 3 camadas treinada no MNIST usando apenas primitivos do PyTorch. Sem wrappers de alto nível. Sem `torchvision.datasets`. Nós mesmos baixamos e analisamos os dados brutos.

### Passo 1: Carregar o MNIST a partir de arquivos brutos

O MNIST vem em 4 arquivos gzip: imagens de treino (60.000 x 28 x 28), rótulos de treino, imagens de teste (10.000 x 28 x 28), rótulos de teste. Nós os baixamos e analisamos o formato binário.

```python
import torch
import torch.nn as nn
import struct
import gzip
import urllib.request
import os

def download_mnist(path="./mnist_data"):
    base_url = "https://storage.googleapis.com/cvdf-datasets/mnist/"
    files = [
        "train-images-idx3-ubyte.gz",
        "train-labels-idx1-ubyte.gz",
        "t10k-images-idx3-ubyte.gz",
        "t10k-labels-idx1-ubyte.gz",
    ]
    os.makedirs(path, exist_ok=True)
    for f in files:
        filepath = os.path.join(path, f)
        if not os.path.exists(filepath):
            urllib.request.urlretrieve(base_url + f, filepath)

def load_images(filepath):
    with gzip.open(filepath, "rb") as f:
        magic, num, rows, cols = struct.unpack(">IIII", f.read(16))
        data = f.read()
        images = torch.frombuffer(bytearray(data), dtype=torch.uint8)
        images = images.reshape(num, rows * cols).float() / 255.0
    return images

def load_labels(filepath):
    with gzip.open(filepath, "rb") as f:
        magic, num = struct.unpack(">II", f.read(8))
        data = f.read()
        labels = torch.frombuffer(bytearray(data), dtype=torch.uint8).long()
    return labels
```

### Passo 2: Definir o modelo

Uma MLP de 3 camadas: 784 -> 256 -> 128 -> 10. Ativações ReLU. Dropout para regularização. Sem *batch norm* para manter simples.

```python
class MNISTModel(nn.Module):
    def __init__(self):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(784, 256),
            nn.ReLU(),
            nn.Dropout(0.2),
            nn.Linear(256, 128),
            nn.ReLU(),
            nn.Dropout(0.2),
            nn.Linear(128, 10),
        )

    def forward(self, x):
        return self.net(x)
```

A camada de saída produz 10 logits brutos (um por dígito). Sem softmax -- `CrossEntropyLoss` cuida disso internamente.

Contagem de parâmetros: $784 \cdot 256 + 256 + 256 \cdot 128 + 128 + 128 \cdot 10 + 10 = 235{,}146$. Minúsculo pelos padrões modernos. O GPT-2 small tem 124M. Este treina em segundos.

### Passo 3: Loop de treinamento

O padrão canônico forward-loss-backward-step.

```python
def train_one_epoch(model, loader, criterion, optimizer, device):
    model.train()
    total_loss = 0
    correct = 0
    total = 0
    for images, labels in loader:
        images, labels = images.to(device), labels.to(device)
        optimizer.zero_grad()
        outputs = model(images)
        loss = criterion(outputs, labels)
        loss.backward()
        optimizer.step()
        total_loss += loss.item() * images.size(0)
        _, predicted = outputs.max(1)
        correct += predicted.eq(labels).sum().item()
        total += labels.size(0)
    return total_loss / total, correct / total


def evaluate(model, loader, criterion, device):
    model.eval()
    total_loss = 0
    correct = 0
    total = 0
    with torch.no_grad():
        for images, labels in loader:
            images, labels = images.to(device), labels.to(device)
            outputs = model(images)
            loss = criterion(outputs, labels)
            total_loss += loss.item() * images.size(0)
            _, predicted = outputs.max(1)
            correct += predicted.eq(labels).sum().item()
            total += labels.size(0)
    return total_loss / total, correct / total
```

Observe `torch.no_grad()` durante a avaliação. Isso desabilita o autograd, reduzindo o uso de memória e acelerando a inferência. Sem ele, o PyTorch constrói um grafo computacional que você nunca usa.

### Passo 4: Conectar tudo

```python
def main():
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    download_mnist()
    train_images = load_images("./mnist_data/train-images-idx3-ubyte.gz")
    train_labels = load_labels("./mnist_data/train-labels-idx1-ubyte.gz")
    test_images = load_images("./mnist_data/t10k-images-idx3-ubyte.gz")
    test_labels = load_labels("./mnist_data/t10k-labels-idx1-ubyte.gz")

    train_dataset = torch.utils.data.TensorDataset(train_images, train_labels)
    test_dataset = torch.utils.data.TensorDataset(test_images, test_labels)
    train_loader = torch.utils.data.DataLoader(
        train_dataset, batch_size=64, shuffle=True
    )
    test_loader = torch.utils.data.DataLoader(
        test_dataset, batch_size=256, shuffle=False
    )

    model = MNISTModel().to(device)
    criterion = nn.CrossEntropyLoss()
    optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)

    num_params = sum(p.numel() for p in model.parameters())
    print(f"Device: {device}")
    print(f"Parameters: {num_params:,}")
    print(f"Train samples: {len(train_dataset):,}")
    print(f"Test samples: {len(test_dataset):,}")
    print()

    for epoch in range(10):
        train_loss, train_acc = train_one_epoch(
            model, train_loader, criterion, optimizer, device
        )
        test_loss, test_acc = evaluate(
            model, test_loader, criterion, device
        )
        print(
            f"Epoch {epoch+1:2d} | "
            f"Train Loss: {train_loss:.4f} | Train Acc: {train_acc:.4f} | "
            f"Test Loss: {test_loss:.4f} | Test Acc: {test_acc:.4f}"
        )

    torch.save(model.state_dict(), "mnist_mlp.pt")
    print(f"\nModel saved to mnist_mlp.pt")
    print(f"Final test accuracy: {test_acc:.4f}")
```

Saída esperada após 10 épocas: ~97,8% de acurácia de teste. Tempo de treinamento na CPU: ~30 segundos. Na GPU: ~5 segundos. No seu mini framework com a mesma arquitetura: ~45 minutos.

## Use na prática

### Comparação rápida: Mini Framework vs PyTorch

| Mini Framework (Lição 10) | PyTorch |
|---------------------------|---------|
| `model = Sequential(Linear(784, 256), ReLU(), ...)` | `model = nn.Sequential(nn.Linear(784, 256), nn.ReLU(), ...)` |
| `pred = model.forward(x)` | `pred = model(x)` |
| `optimizer.zero_grad()` | `optimizer.zero_grad()` |
| `grad = criterion.backward()` depois `model.backward(grad)` | `loss.backward()` |
| `optimizer.step()` | `optimizer.step()` |
| Sem GPU | `model.to("cuda")` |
| Backward manual para cada módulo | Autograd cuida de tudo |

A interface é quase idêntica. A diferença é tudo o que está por baixo do capô.

### Salvando e carregando modelos

```python
torch.save(model.state_dict(), "model.pt")

model = MNISTModel()
model.load_state_dict(torch.load("model.pt", weights_only=True))
model.eval()
```

Sempre salve `state_dict()` (o dicionário de parâmetros), não o objeto do modelo. Salvar o objeto do modelo usa `pickle`, o que quebra quando você refatora o código. `state_dict`s são portáveis.

### Agendamento de taxa de aprendizado

```python
scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(
    optimizer, T_max=10
)
for epoch in range(10):
    train_one_epoch(model, train_loader, criterion, optimizer, device)
    scheduler.step()
```

O PyTorch traz 15+ agendadores: `StepLR`, `ExponentialLR`, `CosineAnnealingLR`, `OneCycleLR`, `ReduceLROnPlateau`. Todos se conectam à mesma interface de otimizador.

## Entregue

Esta lição produz dois artefatos:

- `outputs/prompt-pytorch-debugger.md` -- um prompt para diagnosticar falhas comuns de treinamento em PyTorch
- `outputs/skill-pytorch-patterns.md` -- uma skill de referência para padrões de treinamento em PyTorch

## Exercícios

1. **Adicione batch normalization.** Insira `nn.BatchNorm1d` após cada camada linear (antes da ativação). Compare a acurácia de teste e a velocidade de treinamento vs a versão apenas com dropout. A *batch norm* deve atingir 98%+ em menos épocas.

2. **Implemente um buscador de taxa de aprendizado.** Treine por uma época com taxa de aprendizado crescendo exponencialmente (de `1e-7` até `1.0`). Plote perda vs LR. A LR ótima fica logo antes de a perda começar a subir. Use isso para escolher uma LR melhor para o modelo MNIST.

3. **Porte para GPU com precisão mista.** Adicione `torch.amp.autocast` e `GradScaler` ao loop de treinamento. Meça a taxa de transferência (amostras/segundo) com e sem precisão mista na GPU. Em uma A100, espere ~2x de aceleração.

4. **Construa um Dataset customizado.** Baixe o Fashion-MNIST (mesmo formato que o MNIST, mas com peças de roupa). Implemente uma classe `FashionMNISTDataset(Dataset)` com `__getitem__` e `__len__`. Treine a mesma MLP e compare a acurácia. O Fashion-MNIST é mais difícil -- espere ~88% vs ~98%.

5. **Substitua Adam por SGD + momentum.** Treine com `SGD(params, lr=0.01, momentum=0.9)`. Compare as curvas de convergência. Em seguida, adicione um agendador `CosineAnnealingLR` e veja se o SGD alcança o Adam até a época 10.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Tensor | "Um array multidimensional" | Um array tipado e ciente de dispositivo com suporte a diferenciação automática embutido em cada operação |
| Autograd | "Backprop automático" | Um sistema baseado em fita que registra operações durante o forward pass e depois as reproduz ao contrário para calcular gradientes exatos |
| nn.Module | "Uma camada" | A classe base para qualquer bloco de computação diferenciável -- registra parâmetros, suporta aninhamento, gerencia modos train/eval |
| state_dict | "Os pesos do modelo" | Um OrderedDict mapeando nomes de parâmetros para tensores -- a representação portável e serializável de um modelo treinado |
| .backward() | "Calcular gradientes" | Percorrer o grafo computacional ao contrário, calculando e acumulando gradientes para cada tensor folha com `requires_grad=True` |
| .to(device) | "Mover para GPU" | Transferir recursivamente todos os parâmetros e buffers para o dispositivo especificado (CPU, CUDA, MPS) |
| DataLoader | "O pipeline de dados" | Um iterador que agrupa em lotes, embaralha e opcionalmente paraleliza o carregamento de dados de um Dataset |
| Precisão mista (Mixed precision) | "Usar float16" | Treinar com forward/backward em float16 para velocidade enquanto mantém pesos mestres em float32 para estabilidade numérica |
| Execução imediata (Eager execution) | "Rodar agora" | Operações executam imediatamente quando chamadas, não adiadas para uma etapa posterior de compilação -- a escolha central de design que diferencia o PyTorch do TF 1.x |
| zero_grad | "Resetar gradientes" | Definir todos os gradientes de parâmetros para zero antes do próximo backward pass, já que o PyTorch acumula gradientes por padrão |

## Leitura adicional

- Paszke et al., "PyTorch: An Imperative Style, High-Performance Deep Learning Library" (2019) -- o artigo original explicando os compromissos de design do PyTorch
- Tutoriais do PyTorch: "Learning PyTorch with Examples" (https://pytorch.org/tutorials/beginner/pytorch_with_examples.html) -- o caminho oficial de tensores até `nn.Module`
- Guia de Ajuste de Performance do PyTorch (https://pytorch.org/tutorials/recipes/recipes/tuning_guide.html) -- precisão mista, workers do DataLoader, *pinned memory* e outras otimizações de produção
- Horace He, "Making Deep Learning Go Brrrr" (https://horace.io/brrr_intro.html) -- por que o treinamento em GPU é rápido, com estratégias de otimização específicas do PyTorch
