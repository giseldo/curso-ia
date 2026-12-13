# Vision Transformers (ViT)

> Uma imagem é uma grade de patches. Uma frase é uma grade de tokens. O mesmo transformer consome ambos.

**Tipo:** Construir
**Linguagens:** Python, Rust
**Pré-requisitos:** Fase 7 · 05 (Transformer Completo), Fase 4 · 03 (CNNs), Fase 4 · 14 (Introdução a Vision Transformers)
**Tempo:** ~45 minutos

## O problema

Antes de 2020, visão computacional significava convoluções. Todo estado da arte no ImageNet, COCO e benchmarks de detecção usava um backbone de CNN. Transformers eram para linguagem.

Dosovitskiy et al. (2020) — "An Image is Worth 16x16 Words" — mostraram que é possível abandonar as convoluções por completo. Fatie uma imagem em patches de tamanho fixo, projete linearmente cada patch em um embedding e alimente a sequência em um encoder de transformer padrão. Em escala suficiente (pré-treinamento no ImageNet-21k ou maior), o ViT iguala ou supera modelos baseados em ResNet.

O ViT foi o início de um padrão mais amplo em 2026: uma arquitetura, muitas modalidades. O Whisper tokeniza áudio. O ViT tokeniza imagens. Tokens de ação para robótica. Tokens de pixel para vídeo. O transformer não se importa — entregue uma sequência e ele aprende.

Em 2026, o ViT e seus descendentes (DeiT, Swin, DINOv2, ViT-22B, SAM 3) dominam a maior parte da visão computacional. CNNs ainda vencem em dispositivos de borda e tarefas sensíveis à latência. Todo o resto tem um ViT em algum lugar do stack.

## O conceito

![Imagem → patches → tokens → transformer](../assets/vit.svg)

### Passo 1 — patchify

Divida uma imagem `H × W × C` em uma sequência `N × (P·P·C)` de patches achatados. Configuração típica: imagem `224 × 224`, patches `16 × 16` → 196 patches de 768 valores cada.

```
image (224, 224, 3) → 14 × 14 grid of 16x16x3 patches → 196 vectors of length 768
```

O tamanho do patch é a alavanca. Patches menores = mais tokens, melhor resolução, custo quadrático de atenção. Patches maiores = mais grosseiros, mais baratos.

### Passo 2 — embedding linear

Uma única matriz aprendida projeta cada patch achatado para `d_model`. Equivalente a uma convolução com tamanho de kernel `P` e stride `P`. Em PyTorch isso é literalmente `nn.Conv2d(C, d_model, kernel_size=P, stride=P)` — uma implementação de 2 linhas.

### Passo 3 — prefixar o token `[CLS]`, adicionar embeddings posicionais

- Prefixe um token `[CLS]` aprendível. Seu estado oculto final é a representação da imagem usada para classificação.
- Adicione embeddings posicionais aprendíveis (ViT original) ou senoidais 2D (variantes posteriores).
- Em 2024+, o RoPE foi estendido para 2D para posição, às vezes sem embeddings explícitos.

### Passo 4 — encoder de transformer padrão

Empilhe L blocos de `LayerNorm → Self-Attention → + → LayerNorm → MLP → +`. Idêntico ao BERT. Nenhuma camada específica de visão. Essa é a conclusão pedagógica do artigo.

### Passo 5 — cabeça

Para classificação: pegue o estado oculto do `[CLS]` → camada linear → softmax. Para DINOv2 ou SAM, descarte `[CLS]` e use os embeddings dos patches diretamente.

### Variantes que importaram

| Modelo | Ano | Mudança |
|--------|-----|---------|
| ViT | 2020 | O original. Tamanho de patch fixo, atenção global completa. |
| DeiT | 2021 | Destilação; treinável apenas no ImageNet-1k. |
| Swin | 2021 | Hierárquico com janelas deslocadas. Custo subquadrático fixo. |
| DINOv2 | 2023 | Autossupervisionado (sem rótulos). Melhores features visuais gerais. |
| ViT-22B | 2023 | 22B de parâmetros; leis de escala se aplicam. |
| SigLIP | 2023 | Par ViT + linguagem, perda contrastiva sigmoide. |
| SAM 3 | 2025 | Segment anything; ViT-Large + decoder de máscara por prompt. |

### Por que demorou um pouco

O ViT precisa de *muitos* dados para igualar CNNs porque não tem nenhum dos vieses indutivos das CNNs (invariância à translação, localidade). Sem >100M de imagens rotuladas ou pré-treinamento autossupervisionado forte, CNNs ainda vencem com computação equivalente. O DeiT resolveu isso em 2021 com truques de destilação; o DINOv2 resolveu permanentemente em 2023 com autossupervisão.

```figure
n5-patch-stream
```

## Construa na prática

Veja `code/main.py`. Patchify em stdlib pura + embedding linear + verificações de sanidade. Sem treinamento — um ViT em qualquer escala realista precisa de PyTorch e horas de GPU.

### Passo 1: imagem fictícia

Uma imagem RGB `24 × 24` como uma lista de linhas de tuplas `(R, G, B)`. Usamos patches `6×6` → 16 patches, vetor de embedding de 108 dimensões cada.

### Passo 2: patchify

```python
def patchify(image, P):
    H = len(image)
    W = len(image[0])
    patches = []
    for i in range(0, H, P):
        for j in range(0, W, P):
            patch = []
            for di in range(P):
                for dj in range(P):
                    patch.extend(image[i + di][j + dj])
            patches.append(patch)
    return patches
```

Ordem raster: row-major pela grade. Todo ViT usa essa ordenação.

### Passo 3: embedding linear

Multiplique cada patch achatado por uma matriz aleatória `(patch_flat_size, d_model)`. Verifique se o formato de saída é `(N_patches + 1, d_model)` após prefixar `[CLS]`.

### Passo 4: contar parâmetros para um ViT realista

Imprima a contagem de parâmetros para o ViT-Base: 12 camadas, 12 cabeças, d=768, patch=16. Compare com a ResNet-50 (~25M). O ViT-Base fica em ~86M. ViT-Large ~307M. ViT-Huge ~632M.

## Use na prática

```python
from transformers import ViTImageProcessor, ViTModel
import torch
from PIL import Image

processor = ViTImageProcessor.from_pretrained("google/vit-base-patch16-224-in21k")
model = ViTModel.from_pretrained("google/vit-base-patch16-224-in21k")

img = Image.open("cat.jpg")
inputs = processor(img, return_tensors="pt")
out = model(**inputs).last_hidden_state   # (1, 197, 768): [CLS] + 196 patches
cls_emb = out[:, 0]                       # representação da imagem
```

**Embeddings do DINOv2 são o padrão de 2026 para features de imagem.** Congele o backbone, treine uma cabeça minúscula. Funciona para classificação, recuperação, detecção, legendagem. Os checkpoints DINOv2 da Meta superam o CLIP em toda tarefa de visão sem texto.

**Escolha do tamanho de patch.** Modelos pequenos usam 16×16 (ViT-B/16). Predição densa (segmentação) usa 8×8 ou 14×14 (SAM, DINOv2). Modelos muito grandes usam 14×14.

## Entregue

Veja `outputs/skill-vit-configurator.md`. A skill escolhe uma variante de ViT e tamanho de patch para uma nova tarefa de visão dado o tamanho do dataset, resolução e orçamento de computação.

## Exercícios

1. **Fácil.** Execute `code/main.py`. Verifique que o número de patches é igual a `(H/P) * (W/P)` e a dimensão do patch achatado é igual a `P*P*C`.
2. **Médio.** Implemente embeddings posicionais senoidais 2D — dois códigos senoidais independentes para `row` e `col` de cada patch, concatenados. Alimente-os em um pequeno ViT em PyTorch e compare a acurácia contra embeddings posicionais aprendíveis no CIFAR-10.
3. **Difícil.** Construa um ViT de 3 camadas (PyTorch), treine em 1.000 imagens do MNIST com patches 4×4. Meça a acurácia de teste. Agora adicione pré-treinamento estilo DINOv2 nas mesmas 1.000 imagens (simplificado: apenas treine o encoder para prever embeddings de patches a partir de patches mascarados). A acurácia melhora?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Patch | "O token do vision transformer" | Vetor achatado de valores de pixel para uma região `P × P × C` da imagem. |
| Patchify | "Fatiar + achatar" | Fatiar a imagem em patches não sobrepostos e achatar cada um em um vetor. |
| Token `[CLS]` | "O resumo da imagem" | Token aprendível prefixado; seu embedding final é a representação da imagem. |
| Viés indutivo | "O que o modelo assume" | O ViT tem menos suposições prévias que CNNs; precisa de mais dados para compensar. |
| DINOv2 | "ViT autossupervisionado" | Treinado sem rótulos usando aumento de dados + professor com momentum. Melhores features gerais de imagem em 2026. |
| SigLIP | "Sucessor do CLIP" | ViT + encoder de texto treinados com perda contrastiva sigmoide; melhor que CLIP com mesma computação. |
| Swin | "ViT com janelas" | ViT hierárquico com atenção local + janelas deslocadas; subquadrático. |
| Register tokens | "Truque de 2023" | Alguns tokens aprendíveis extras que absorvem sumidouros de atenção; melhora as features do DINOv2. |

## Leitura complementar

- [Dosovitskiy et al. (2020). An Image is Worth 16x16 Words: Transformers for Image Recognition at Scale](https://arxiv.org/abs/2010.11929) — o artigo do ViT.
- [Touvron et al. (2021). Training data-efficient image transformers & distillation through attention](https://arxiv.org/abs/2012.12877) — DeiT.
- [Liu et al. (2021). Swin Transformer: Hierarchical Vision Transformer using Shifted Windows](https://arxiv.org/abs/2103.14030) — Swin.
- [Oquab et al. (2023). DINOv2: Learning Robust Visual Features without Supervision](https://arxiv.org/abs/2304.07193) — DINOv2.
- [Darcet et al. (2023). Vision Transformers Need Registers](https://arxiv.org/abs/2309.16588) — a correção com register tokens para o DINOv2.
