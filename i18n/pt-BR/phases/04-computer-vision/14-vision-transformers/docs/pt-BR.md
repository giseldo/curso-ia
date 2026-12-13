# Vision Transformers (ViT)

> Corte a imagem em patches, trate cada patch como uma palavra, rode um transformer padrão. Não olhe para trás.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 7 Lição 02 (Self-Attention), Fase 4 Lição 04 (Classificação de Imagens)
**Tempo:** ~45 minutos

## Objetivos de aprendizagem

- Implementar patch embedding, embedding posicional aprendido, token de classe e blocos codificadores transformer do zero para construir um ViT mínimo
- Explicar por que se pensava que o ViT precisava de dados massivos de pré-treinamento até que DeiT e MAE provassem o contrário
- Comparar ViT, Swin e ConvNeXt em seus vieses arquiteturais (nenhum, atenção em janela local, backbone convolucional)
- Fazer fine-tuning de um ViT pré-treinado em um dataset pequeno usando `timm` e a receita padrão de linear-probe / fine-tune

## O problema

Por uma década, convolução foi sinônimo de visão computacional. CNNs tinham vieses indutivos fortes — localidade, equivariância à translação — que ninguém achava que você pudesse substituir. Então Dosovitskiy et al. (2020) mostraram que um transformer simples aplicado a patches achatados de imagem, sem nenhum maquinário convolucional, conseguia igualar ou superar as melhores CNNs em escala.

O porém era "em escala". O ViT no ImageNet-1k perdia para a ResNet. O ViT pré-treinado no ImageNet-21k ou JFT-300M e depois ajustado no ImageNet-1k vencia. A conclusão foi que transformers careciam de vieses úteis, mas conseguiam aprendê-los com dados suficientes. Trabalhos subsequentes (DeiT, MAE, DINO) mostraram que com as receitas certas de treinamento — augmentation forte, pré-treinamento autossupervisionado, destilação — ViTs treinam bem em dados pequenos também.

Em 2026, CNNs puras ainda são competitivas em dispositivos de borda (ConvNeXt é a mais forte), mas transformers dominam todo o resto: segmentação (Mask2Former, SegFormer), detecção (DETR, RT-DETR), multimodal (CLIP, SigLIP), vídeo (VideoMAE, VJEPA). A estrutura do bloco ViT é a que você precisa conhecer.

## O conceito

### O pipeline

```mermaid
flowchart LR
    IMG["Imagem<br/>(3, 224, 224)"] --> PATCH["Patch embedding<br/>conv 16x16 s=16<br/>-> (768, 14, 14)"]
    PATCH --> FLAT["Achatar para<br/>(196, 768) tokens"]
    FLAT --> CAT["Anexar no início<br/>token [CLS]"]
    CAT --> POS["Somar embed<br/>posicional aprendido"]
    POS --> ENC["N blocos<br/>codificadores transformer"]
    ENC --> CLS["Pegar saída<br/>do token [CLS]"]
    CLS --> HEAD["Classificador MLP"]

    style PATCH fill:#dbeafe,stroke:#2563eb
    style ENC fill:#fef3c7,stroke:#d97706
    style HEAD fill:#dcfce7,stroke:#16a34a
```

Sete passos. Patches -> tokens -> atenção -> classificador. Toda variante (DeiT, Swin, ConvNeXt, pré-treinamento MAE) muda um ou dois dos sete e deixa o resto intacto.

### Patch embedding

A primeira conv é o segredo. Tamanho de kernel 16, stride 16, então uma imagem 224x224 vira uma grade 14x14 de patches 16x16, cada um projetado para um embedding de 768 dimensões. Essa única conv tanto divide em patches quanto projeta linearmente.

```
Entrada:  (3, 224, 224)
Conv (3 -> 768, k=16, s=16, sem padding):
Saída: (768, 14, 14)
Achatar espacial: (196, 768)
```

196 patches = 196 tokens. A dimensão de características de cada token é 768 (ViT-B), 1024 (ViT-L) ou 1280 (ViT-H).

### Token de classe

Um único vetor aprendido anexado ao início da sequência:

```
tokens = [CLS; patch_1; patch_2; ...; patch_196]   formato (197, 768)
```

Após N blocos transformer, a saída do `[CLS]` é a representação global da imagem. A cabeça classificadora lê apenas esse único vetor.

### Embedding posicional

Transformers não têm noção embutida de posição espacial. Some um vetor aprendido a cada token:

```
tokens = tokens + learned_pos_embedding   (também formato (197, 768))
```

O embedding é um parâmetro do modelo; o treinamento baseado em gradientes o adapta à estrutura de imagem 2D. Alternativas senoidais 2D existem, mas raramente são usadas na prática.

### Bloco codificador transformer

Padrão. Self-attention multicabeça, MLP, conexões residuais, pré-LayerNorm.

```
x = x + MSA(LN(x))
x = x + MLP(LN(x))

MLP tem duas camadas com GELU: Linear(d -> 4d) -> GELU -> Linear(4d -> d)
```

O ViT-B/16 empilha 12 desses blocos, cada um com 12 cabeças de atenção, totalizando 86M de parâmetros.

### Por que pré-LN

Transformers iniciais usavam pós-LN (`x = LN(x + sublayer(x))`) e tinham dificuldade para treinar além de 6-8 camadas sem warmup. Pré-LN (`x = x + sublayer(LN(x))`) treina redes mais profundas de forma estável sem warmup. Todo ViT e todo LLM moderno usa pré-LN.

### Trade-off de tamanho de patch

- Patches 16x16 -> 196 tokens, padrão.
- Patches 32x32 -> 49 tokens, mais rápido, porém menor resolução.
- Patches 8x8 -> 784 tokens, mais fino, mas o custo $O(n^2)$ da atenção escala mal.

Patches maiores = menos tokens = mais rápido, porém menos detalhe espacial. O SwinV2 usa patches 4x4 em janelas hierárquicas.

### A receita do DeiT para treinar ViT no ImageNet-1k

O ViT original precisava do JFT-300M para vencer CNNs. O DeiT (Touvron et al., 2020) treinou o ViT-B até 81,8% top-1 apenas no ImageNet-1k com quatro mudanças:

1. Augmentation pesada: RandAugment, Mixup, CutMix, Random Erasing.
2. Stochastic depth (descartar blocos inteiros aleatoriamente durante o treino).
3. Augmentation repetida (mesma imagem amostrada 3 vezes por lote).
4. Destilação a partir de um professor CNN (opcional, eleva a acurácia ainda mais).

Toda receita moderna de treinamento de ViT descende do DeiT.

### Swin vs ConvNeXt

- **Swin** (Liu et al., 2021) — atenção baseada em janelas. Cada bloco presta atenção dentro de uma janela local; blocos alternados deslocam a janela para misturar informação entre janelas. Traz de volta um viés de localidade estilo CNN mantendo o operador de atenção.
- **ConvNeXt** (Liu et al., 2022) — CNN reprojetada que acompanha as escolhas arquiteturais do Swin (convs depthwise, LayerNorm, GELU, gargalo invertido). Mostrou que a diferença não é "atenção vs convolução", mas "receita moderna de treinamento + arquitetura".

Em 2026, ConvNeXt-V2 e Swin-V2 são ambos de nível de produção; a escolha certa depende da sua stack de inferência (ConvNeXt compila melhor para borda) e do corpus de pré-treinamento.

### Pré-treinamento com MAE

Masked Autoencoder (He et al., 2022): mascare 75% dos patches aleatoriamente, treine o codificador para processar apenas os 25% visíveis e treine um pequeno decodificador para reconstruir os patches mascarados a partir da saída do codificador. Após o pré-treinamento, descarte o decodificador e faça fine-tuning do codificador.

MAE torna o ViT treinável apenas no ImageNet-1k, atinge o estado da arte e é a receita autossupervisionada padrão atual.

```figure
batchnorm-inference
```

## Construa na prática

### Passo 1: Patch embedding

```python
import torch
import torch.nn as nn

class PatchEmbedding(nn.Module):
    def __init__(self, in_channels=3, patch_size=16, dim=192, image_size=64):
        super().__init__()
        assert image_size % patch_size == 0
        self.proj = nn.Conv2d(in_channels, dim, kernel_size=patch_size, stride=patch_size)
        num_patches = (image_size // patch_size) ** 2
        self.num_patches = num_patches

    def forward(self, x):
        x = self.proj(x)
        return x.flatten(2).transpose(1, 2)
```

Uma conv, um flatten, um transpose. Esse é o passo inteiro de imagem-para-tokens.

### Passo 2: Bloco transformer

Pré-LN, self-attention multicabeça, MLP com GELU, conexões residuais.

```python
class Block(nn.Module):
    def __init__(self, dim, num_heads, mlp_ratio=4, dropout=0.0):
        super().__init__()
        self.ln1 = nn.LayerNorm(dim)
        self.attn = nn.MultiheadAttention(dim, num_heads, dropout=dropout, batch_first=True)
        self.ln2 = nn.LayerNorm(dim)
        self.mlp = nn.Sequential(
            nn.Linear(dim, dim * mlp_ratio),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(dim * mlp_ratio, dim),
            nn.Dropout(dropout),
        )

    def forward(self, x):
        a, _ = self.attn(self.ln1(x), self.ln1(x), self.ln1(x), need_weights=False)
        x = x + a
        x = x + self.mlp(self.ln2(x))
        return x
```

`nn.MultiheadAttention` cuida da divisão em cabeças, do produto escalar escalado e da projeção de saída. `batch_first=True` para que os formatos sejam `(N, seq, dim)`.

### Passo 3: O ViT

```python
class ViT(nn.Module):
    def __init__(self, image_size=64, patch_size=16, in_channels=3,
                 num_classes=10, dim=192, depth=6, num_heads=3, mlp_ratio=4):
        super().__init__()
        self.patch = PatchEmbedding(in_channels, patch_size, dim, image_size)
        num_patches = self.patch.num_patches
        self.cls_token = nn.Parameter(torch.zeros(1, 1, dim))
        self.pos_embed = nn.Parameter(torch.zeros(1, num_patches + 1, dim))
        self.blocks = nn.ModuleList([
            Block(dim, num_heads, mlp_ratio) for _ in range(depth)
        ])
        self.ln = nn.LayerNorm(dim)
        self.head = nn.Linear(dim, num_classes)
        nn.init.trunc_normal_(self.pos_embed, std=0.02)
        nn.init.trunc_normal_(self.cls_token, std=0.02)

    def forward(self, x):
        x = self.patch(x)
        cls = self.cls_token.expand(x.size(0), -1, -1)
        x = torch.cat([cls, x], dim=1)
        x = x + self.pos_embed
        for blk in self.blocks:
            x = blk(x)
        x = self.ln(x[:, 0])
        return self.head(x)

vit = ViT(image_size=64, patch_size=16, num_classes=10, dim=192, depth=6, num_heads=3)
x = torch.randn(2, 3, 64, 64)
print(f"output: {vit(x).shape}")
print(f"params: {sum(p.numel() for p in vit.parameters()):,}")
```

Cerca de 2,8M de parâmetros — um ViT minúsculo tratável em CPU. O ViT-B real tem 86M; mesma definição de classe com `dim=768, depth=12, num_heads=12`.

### Passo 4: Verificação de sanidade — inferência em uma imagem

```python
logits = vit(torch.randn(1, 3, 64, 64))
print(f"logits: {logits}")
print(f"probs:  {logits.softmax(-1)}")
```

Deve rodar sem erro. Probabilidades somam 1.

## Use na prática

`timm` traz toda variante de ViT com pesos pré-treinados no ImageNet. Uma linha:

```python
import timm

model = timm.create_model("vit_base_patch16_224", pretrained=True, num_classes=10)
```

`timm` é o padrão de produção para vision transformers em 2026. Suporta ViT, DeiT, Swin, Swin-V2, ConvNeXt, ConvNeXt-V2, MaxViT, MViT, EfficientFormer e dezenas de outros sob a mesma API.

Para trabalho multimodal (imagem + texto), `transformers` traz CLIP, SigLIP, BLIP-2, LLaVA. O codificador de imagem em todos eles é uma variante de ViT.

## Entregue

Esta lição produz:

- `outputs/prompt-vit-vs-cnn-picker.md` — um prompt que escolhe entre um ViT, um ConvNeXt ou um Swin com base no tamanho do dataset, computação e stack de inferência.
- `outputs/skill-vit-patch-and-pos-embed-inspector.md` — uma skill que verifica se os formatos do patch embedding e do embedding posicional de um ViT correspondem ao comprimento de sequência esperado pelo modelo, pegando os bugs mais comuns de portabilidade.

## Exercícios

1. **(Fácil)** Imprima os formatos de cada tensor intermediário para uma passada forward pelo ViT minúsculo acima. Confirme: entrada `(N, 3, 64, 64)` -> patches `(N, 16, 192)` -> com CLS `(N, 17, 192)` -> entrada do classificador `(N, 192)` -> saída `(N, num_classes)`.
2. **(Médio)** Faça fine-tuning de um `timm` ViT-S/16 pré-treinado no dataset sintético estilo CIFAR da Lição 4. Compare com o fine-tuning da ResNet-18 nos mesmos dados. Relate tempo de treinamento e acurácia final.
3. **(Difícil)** Implemente pré-treinamento MAE para o ViT minúsculo: mascare 75% dos patches, treine o codificador + um pequeno decodificador para reconstruir os patches mascarados. Avalie a acurácia de linear-probe nos dados sintéticos antes e depois do pré-treinamento.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Patch embedding | "A primeira conv" | Uma conv com tamanho de kernel = stride = tamanho do patch; transforma a imagem em uma grade de embeddings de tokens |
| Token de classe | "[CLS]" | Um vetor aprendido anexado ao início da sequência de tokens; sua saída final é a representação global da imagem |
| Embedding posicional | "Posição aprendida" | Um vetor aprendido somado a cada token para que o transformer saiba de onde veio cada patch |
| Pré-LN | "LayerNorm antes da subcamada" | A variante estável de transformer: `x + sublayer(LN(x))` em vez de `LN(x + sublayer(x))` |
| Atenção multicabeça | "Atenção paralela" | Atenção padrão de transformer dividida em num_heads subespaços independentes, concatenados depois |
| ViT-B/16 | "Base, patch 16" | O tamanho canônico: dim=768, depth=12, heads=12, patch_size=16, image=224; ~86M de params |
| DeiT | "ViT eficiente em dados" | ViT treinado apenas no ImageNet-1k com augmentation forte; provou que datasets grandes de pré-treinamento não são estritamente necessários |
| MAE | "Masked autoencoder" | Pré-treinamento autossupervisionado: mascare 75% dos patches e reconstrua; a receita dominante de pré-treinamento de ViT |

## Leitura complementar

- [An Image is Worth 16x16 Words (Dosovitskiy et al., 2020)](https://arxiv.org/abs/2010.11929) — o artigo do ViT
- [DeiT: Data-efficient Image Transformers (Touvron et al., 2020)](https://arxiv.org/abs/2012.12877) — como treinar ViT apenas no ImageNet-1k
- [Masked Autoencoders are Scalable Vision Learners (He et al., 2022)](https://arxiv.org/abs/2111.06377) — pré-treinamento MAE
- [timm documentation](https://huggingface.co/docs/timm) — a referência para todo vision transformer que você vai usar em produção
