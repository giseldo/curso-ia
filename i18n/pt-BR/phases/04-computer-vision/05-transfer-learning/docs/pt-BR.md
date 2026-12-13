# Transfer Learning & Fine-Tuning

> Alguém já gastou um milhão de horas de GPU ensinando a uma rede como são bordas, texturas e partes de objetos. Você deveria pegar essas características emprestadas antes de treinar as suas próprias.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 03 (CNNs), Fase 4 Lição 04 (Classificação de Imagens)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Distinguir extração de características de fine-tuning e escolher o caminho certo com base no tamanho do dataset, distância de domínio e orçamento computacional
- Carregar um backbone pré-treinado, substituir sua cabeça classificadora e treinar apenas a cabeça até uma linha de base funcional em menos de 20 linhas
- Descongelar camadas progressivamente com taxas de aprendizado discriminativas para que características genéricas iniciais recebam atualizações menores do que as específicas da tarefa no final
- Diagnosticar as três falhas comuns: deriva de características por LR alto demais em blocos descongelados, colapso das estatísticas de BN em datasets minúsculos e esquecimento catastrófico

## O problema

Treinar uma ResNet-50 no ImageNet custa cerca de 2.000 horas de GPU. Pouquíssimas equipes têm esse orçamento para cada tarefa que colocam em produção. O que quase toda equipe realmente entrega é um backbone pré-treinado com uma nova cabeça treinada em algumas centenas ou alguns milhares de imagens específicas da tarefa.

Isso não é um atalho. O primeiro bloco convolucional de qualquer CNN treinada no ImageNet aprende bordas e filtros parecidos com Gabor. Os blocos seguintes aprendem texturas e motivos simples. Os blocos intermediários aprendem partes de objetos. Os blocos finais aprendem combinações que começam a se parecer com as 1.000 categorias do ImageNet. Os primeiros 90% dessa hierarquia se transferem quase sem alterações para imagens médicas, inspeção industrial, dados de satélite e qualquer outra tarefa de visão — porque a natureza tem um vocabulário limitado de bordas e texturas. Os últimos 10% são o que você realmente treina.

Acertar a transferência tem três bugs esperando por você: destruir características pré-treinadas com uma taxa de aprendizado alta demais, privar o modelo de informação congelando demais e deixar as estatísticas móveis do BatchNorm derivarem na direção de um dataset minúsculo que o resto da rede nunca aprendeu. Esta lição percorre cada um deles de propósito.

## O conceito

### Extração de características vs fine-tuning

Dois regimes, escolhidos pelo quanto você confia nas características pré-treinadas e por quantos dados você tem.

```mermaid
flowchart TB
    subgraph FE["Extração de características — backbone congelado"]
        FE1["Backbone pré-treinado<br/>(sem gradiente)"] --> FE2["Nova cabeça<br/>(treinada)"]
    end
    subgraph FT["Fine-tuning — ponta a ponta"]
        FT1["Backbone pré-treinado<br/>(LR minúsculo)"] --> FT2["Nova cabeça<br/>(LR normal)"]
    end

    style FE1 fill:#e5e7eb,stroke:#6b7280
    style FE2 fill:#dcfce7,stroke:#16a34a
    style FT1 fill:#fef3c7,stroke:#d97706
    style FT2 fill:#dcfce7,stroke:#16a34a
```

Regras práticas:

| Tamanho do dataset | Distância do domínio | Receita |
|--------------------|----------------------|---------|
| < 1 mil imagens | próximo ao ImageNet | Congele o backbone, treine apenas a cabeça |
| 1 mil–10 mil | próximo | Congele os 2–3 primeiros estágios, faça fine-tuning do resto |
| 10 mil–100 mil | qualquer | Faça fine-tuning ponta a ponta com LR discriminativo |
| 100 mil+ | distante | Faça fine-tuning de tudo; considere treinar do zero se o domínio for distante o suficiente |

"Próximo ao ImageNet" significa aproximadamente fotos RGB naturais com conteúdo semelhante a objetos. Tomografias médicas, imagens aéreas de satélite e microscopia são domínios distantes — as características ainda ajudam, mas você precisará deixar mais camadas se adaptarem.

### Por que congelar funciona

As características do ImageNet que uma CNN aprende não são especializadas nas 1.000 categorias. Elas são especializadas nas estatísticas de imagens naturais: bordas em orientações específicas, texturas, padrões de contraste, primitivas de forma. Essas estatísticas são estáveis em quase todo domínio visual que um humano possa nomear. É por isso que um modelo treinado no ImageNet e avaliado zero-shot no CIFAR-10 apenas com uma nova cabeça linear (sem fine-tuning do backbone) atinge 80%+ de acurácia. A cabeça está aprendendo quais das características já aprendidas ponderar para esta tarefa.

### Taxas de aprendizado discriminativas

Quando você descongela, camadas iniciais devem treinar mais devagar que camadas finais. Camadas iniciais codificam características genéricas que você quer preservar; camadas finais codificam estrutura específica da tarefa que você precisa mover bastante.

```
Receita típica:

  estágio 0 (stem + primeiro grupo): lr = base_lr / 100    (quase fixo)
  estágio 1:                         lr = base_lr / 10
  estágio 2:                         lr = base_lr / 3
  estágio 3 (último grupo backbone): lr = base_lr
  cabeça:                            lr = base_lr  (ou ligeiramente maior)
```

No PyTorch, isso é apenas uma lista de grupos de parâmetros passada ao otimizador. Um modelo, cinco taxas de aprendizado, zero código extra.

### O problema do BatchNorm

Camadas BN guardam buffers `running_mean` e `running_var` que foram computados no ImageNet. Se a sua tarefa tem uma distribuição de pixels diferente — iluminação diferente, sensor diferente, espaço de cor diferente — esses buffers estão errados. Três opções em ordem de preferência:

1. **Fazer fine-tuning com BN em modo train.** Deixar o BN atualizar suas estatísticas móveis junto com todo o resto. Escolha padrão quando o dataset da tarefa tem tamanho médio (>= 5 mil exemplos).
2. **Congelar o BN em modo eval.** Manter as estatísticas do ImageNet e treinar apenas os pesos. Correto quando seu dataset é pequeno o suficiente para que a média móvel do BN fique ruidosa.
3. **Substituir BN por GroupNorm.** Remove completamente o problema da média móvel. Usado em backbones de detecção e segmentação onde o tamanho do lote por GPU é minúsculo.

Errar nisso derruba silenciosamente a acurácia em 5-15%.

### Projeto da cabeça

A cabeça classificadora tem 1-3 camadas lineares mais um dropout opcional. Todo backbone do torchvision vem com uma cabeça padrão que você substitui:

```
backbone.fc = nn.Linear(backbone.fc.in_features, num_classes)          # ResNet
backbone.classifier[1] = nn.Linear(..., num_classes)                    # EfficientNet, MobileNet
backbone.heads.head = nn.Linear(..., num_classes)                       # torchvision ViT
```

Para datasets pequenos, uma única camada linear geralmente basta. Adicionar uma camada oculta (Linear -> ReLU -> Dropout -> Linear) ajuda quando a distribuição da tarefa está mais distante da distribuição de treino do backbone.

### Decaimento de LR por camada

Uma versão mais suave de LR discriminativo usada em fine-tuning moderno (BEiT, DINOv2, fine-tunes de ViT-B). Em vez de agrupar camadas em estágios, dê a cada camada um LR ligeiramente menor do que a camada acima dela:

```math
\text{lr\_layer}_k = \text{base\_lr} \cdot \text{decay}^{L - k}
```

Com decay = 0.75 e L = 12 blocos transformer, o primeiro bloco treina a `0.75^11 ≈ 0.04x` do LR da cabeça. Importa mais para fine-tunes de transformers do que para CNNs, onde LRs agrupados por estágio costumam bastar.

### O que avaliar

Execuções de transfer learning precisam de dois números que você não acompanharia em um treino do zero:

- **Acurácia apenas do pré-treinado** — a acurácia da cabeça com o backbone congelado. Este é o seu piso.
- **Acurácia após fine-tuning** — o mesmo modelo após treinamento ponta a ponta. Este é o seu teto.

Se o fine-tuned for menor que o apenas pré-treinado, você tem um bug de taxa de aprendizado ou de BN. Sempre imprima ambos.

```figure
transfer-learning
```

## Construa na prática

### Passo 1: Carregar um backbone pré-treinado e inspecioná-lo

```python
import torch
import torch.nn as nn
from torchvision.models import resnet18, ResNet18_Weights

backbone = resnet18(weights=ResNet18_Weights.IMAGENET1K_V1)
print(backbone)
print()
print("classifier head:", backbone.fc)
print("feature dim:", backbone.fc.in_features)
```

`ResNet18` tem quatro estágios (`layer1..layer4`) mais um stem e uma cabeça `fc`. Todo backbone de classificação do torchvision tem uma estrutura análoga.

### Passo 2: Extração de características — congelar tudo, substituir a cabeça

```python
def make_feature_extractor(num_classes=10):
    model = resnet18(weights=ResNet18_Weights.IMAGENET1K_V1)
    for p in model.parameters():
        p.requires_grad = False
    model.fc = nn.Linear(model.fc.in_features, num_classes)
    return model

model = make_feature_extractor(num_classes=10)
trainable = sum(p.numel() for p in model.parameters() if p.requires_grad)
frozen = sum(p.numel() for p in model.parameters() if not p.requires_grad)
print(f"trainable: {trainable:>10,}")
print(f"frozen:    {frozen:>10,}")
```

Apenas `model.fc` é treinável. O backbone é um extrator de características congelado.

### Passo 3: Fine-tuning discriminativo

Um utilitário que constrói grupos de parâmetros com taxas de aprendizado específicas por estágio.

```python
def discriminative_param_groups(model, base_lr=1e-3, decay=0.3):
    stages = [
        ["conv1", "bn1"],
        ["layer1"],
        ["layer2"],
        ["layer3"],
        ["layer4"],
        ["fc"],
    ]
    groups = []
    for i, names in enumerate(stages):
        lr = base_lr * (decay ** (len(stages) - 1 - i))
        params = [p for n, p in model.named_parameters()
                  if any(n.startswith(k) for k in names)]
        if params:
            groups.append({"params": params, "lr": lr, "name": "_".join(names)})
    return groups

model = resnet18(weights=ResNet18_Weights.IMAGENET1K_V1)
model.fc = nn.Linear(model.fc.in_features, 10)
for p in model.parameters():
    p.requires_grad = True

groups = discriminative_param_groups(model)
for g in groups:
    print(f"{g['name']:>10s}  lr={g['lr']:.2e}  params={sum(p.numel() for p in g['params']):>8,}")
```

`decay=0.3` significa que cada estágio treina a 30% da taxa do próximo. `fc` recebe `base_lr`, `layer4` recebe `0.3 * base_lr`, `conv1` recebe `0.3^5 * base_lr ≈ 0.00243 * base_lr`. Parece extremo; empiricamente funciona.

### Passo 4: Tratamento do BatchNorm

Auxiliar para congelar as estatísticas móveis do BN sem congelar seus pesos (ou congelando tudo do BN).

```python
def freeze_bn_stats(model):
    for m in model.modules():
        if isinstance(m, (nn.BatchNorm1d, nn.BatchNorm2d, nn.BatchNorm3d)):
            m.eval()
            for p in m.parameters():
                p.requires_grad = False
    return model
```

Chame-o depois de definir `model.train()` no início de cada época. `model.train()` coloca tudo em modo de treino; isso reverte apenas para camadas BN.

### Passo 5: Um laço mínimo de fine-tuning ponta a ponta

```python
from torch.optim import SGD
from torch.utils.data import DataLoader
from torch.optim.lr_scheduler import CosineAnnealingLR
import torch.nn.functional as F

def fine_tune(model, train_loader, val_loader, device, epochs=5, base_lr=1e-3, freeze_bn=False):
    model = model.to(device)
    groups = discriminative_param_groups(model, base_lr=base_lr)
    optimizer = SGD(groups, momentum=0.9, weight_decay=1e-4, nesterov=True)
    scheduler = CosineAnnealingLR(optimizer, T_max=epochs)

    for epoch in range(epochs):
        model.train()
        if freeze_bn:
            freeze_bn_stats(model)
        tr_loss, tr_correct, tr_total = 0.0, 0, 0
        for x, y in train_loader:
            x, y = x.to(device), y.to(device)
            logits = model(x)
            loss = F.cross_entropy(logits, y, label_smoothing=0.1)
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
            tr_loss += loss.item() * x.size(0)
            tr_total += x.size(0)
            tr_correct += (logits.argmax(-1) == y).sum().item()
        scheduler.step()

        model.eval()
        va_total, va_correct = 0, 0
        with torch.no_grad():
            for x, y in val_loader:
                x, y = x.to(device), y.to(device)
                pred = model(x).argmax(-1)
                va_total += x.size(0)
                va_correct += (pred == y).sum().item()
        print(f"epoch {epoch}  train {tr_loss/tr_total:.3f}/{tr_correct/tr_total:.3f}  "
              f"val {va_correct/va_total:.3f}")
    return model
```

Cinco épocas com a receita acima no CIFAR-10 levam o `ResNet18-IMAGENET1K_V1` de ~70% de acurácia zero-shot (linear probe) para ~93% de acurácia após fine-tuning. A cabeça sozinha estabilizaria em torno de 86% sem nunca tocar no backbone.

### Passo 6: Descongelamento progressivo

Um cronograma que descongela um estágio por época do fim para o começo. Mitiga a deriva de características ao custo de algumas épocas extras.

```python
def progressive_unfreeze_schedule(model):
    stages = ["layer4", "layer3", "layer2", "layer1"]
    yielded = set()

    def start():
        for p in model.parameters():
            p.requires_grad = False
        for p in model.fc.parameters():
            p.requires_grad = True

    def unfreeze(epoch):
        if epoch < len(stages):
            name = stages[epoch]
            yielded.add(name)
            for n, p in model.named_parameters():
                if n.startswith(name):
                    p.requires_grad = True
            return name
        return None

    return start, unfreeze
```

Chame `start()` uma vez antes da primeira época. Chame `unfreeze(epoch)` no início de cada época. Reconstrua o otimizador sempre que o conjunto de parâmetros treináveis mudar, caso contrário os parâmetros congelados ainda mantêm momentos em cache que o confundem.

## Use na prática

Para a maioria das tarefas reais, `torchvision.models` + três linhas bastam. O maquinário mais pesado acima importa quando você esbarra nos problemas que os padrões da biblioteca não conseguem resolver.

```python
from torchvision.models import resnet50, ResNet50_Weights

model = resnet50(weights=ResNet50_Weights.IMAGENET1K_V2)
model.fc = nn.Linear(model.fc.in_features, num_classes)
optimizer = torch.optim.AdamW(model.parameters(), lr=1e-4, weight_decay=1e-4)
```

Outros dois padrões de nível de produção:

- `timm` traz ~800 backbones de visão pré-treinados com uma API consistente (`timm.create_model("resnet50", pretrained=True, num_classes=10)`). Para qualquer fine-tune além do zoológico do torchvision, é o padrão.
- Para transformers, `transformers.AutoModelForImageClassification.from_pretrained(name, num_labels=N)` entrega ViT / BEiT / DeiT com a mesma semântica de carregamento dos modelos de texto.

## Entregue

Esta lição produz:

- `outputs/prompt-fine-tune-planner.md` — um prompt que escolhe entre extração de características vs descongelamento progressivo vs fine-tuning ponta a ponta com base no tamanho do dataset, distância de domínio e orçamento computacional.
- `outputs/skill-freeze-inspector.md` — uma skill que, dado um modelo PyTorch, relata quais parâmetros são treináveis, quais camadas BatchNorm estão em modo eval e se o otimizador está realmente recebendo os parâmetros treináveis.

## Exercícios

1. **(Fácil)** Treine uma `ResNet18` como linear probe (backbone congelado) e como fine-tune completo no mesmo dataset sintético estilo CIFAR. Relate ambas as acurácias lado a lado. Explique qual lacuna diz que as características transferem bem e qual diz que não.
2. **(Médio)** Introduza um bug de propósito: defina `base_lr = 1e-1` no estágio do backbone em vez da cabeça. Mostre a perda de treino explodir e depois recupere aplicando o auxiliar `discriminative_param_groups`. Registre o LR em que cada estágio começa a divergir.
3. **(Difícil)** Pegue um dataset de imagens médicas (ex.: CheXpert-small, PatchCamelyon ou HAM10000) e compare três regimes: (a) backbone pré-treinado no ImageNet congelado + cabeça linear; (b) pré-treinado no ImageNet com fine-tuning ponta a ponta; (c) treinamento do zero. Relate acurácia e custo computacional para cada um. Em que tamanho de dataset o treinamento do zero se torna competitivo?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Extração de características | "Congelar e treinar a cabeça" | Parâmetros do backbone congelados, apenas a nova cabeça classificadora recebe gradiente |
| Fine-tuning | "Retreinar ponta a ponta" | Todos os parâmetros treináveis, geralmente com LR bem menor do que no treino do zero |
| LR discriminativo | "LR menor para camadas iniciais" | Grupos de parâmetros no otimizador em que o LR dos estágios iniciais é uma fração do LR dos estágios finais |
| Decaimento de LR por camada | "Gradiente suave de LR" | LR por camada multiplicado por decay^(L - k); comum em fine-tunes de transformers |
| Esquecimento catastrófico | "O modelo perdeu o ImageNet" | Um LR alto demais sobrescreve características pré-treinadas antes que o sinal da nova tarefa seja aprendido |
| Deriva de estatísticas de BN | "A média móvel está errada" | `running_mean/var` do BatchNorm computados em uma distribuição diferente da tarefa atual, prejudicando silenciosamente a acurácia |
| Linear probe | "Backbone congelado + cabeça linear" | Avaliação de características pré-treinadas — acurácia do melhor classificador linear sobre a representação congelada |
| Colapso catastrófico | "Tudo prevê uma única classe" | Acontece ao fazer fine-tuning com um LR alto o bastante para destruir características antes que os gradientes da cabeça estabilizem |

## Leitura complementar

- [How transferable are features in deep neural networks? (Yosinski et al., 2014)](https://arxiv.org/abs/1411.1792) — o artigo que quantificou a transferibilidade de características entre camadas
- [Universal Language Model Fine-tuning (ULMFiT, Howard & Ruder, 2018)](https://arxiv.org/abs/1801.06146) — a receita original de LR discriminativo / descongelamento progressivo; as ideias se transferem diretamente para visão
- [timm documentation](https://huggingface.co/docs/timm) — a referência para backbones modernos de visão e os padrões exatos de fine-tune com os quais foram treinados
- [A Simple Framework for Linear-Probe Evaluation (Kornblith et al., 2019)](https://arxiv.org/abs/1805.08974) — por que a acurácia de linear-probe importa e como relatá-la corretamente
