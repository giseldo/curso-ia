# Diffusion Transformers e Rectified Flow

> A U-Net não é o segredo da difusão. Substitua-a por um transformer, troque o cronograma de ruído por um fluxo em linha reta e, de repente, você tem SD3, FLUX e todo modelo texto-para-imagem de 2026.

**Tipo:** Aprender + Construir
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 10 (Difusão DDPM), Fase 4 Lição 14 (ViT), Fase 7 Lição 02 (Autoatenção)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Traçar a evolução do DDPM com U-Net (Lição 10) para Diffusion Transformer (DiT), MMDiT (SD3) e DiT de fluxo duplo+simples (FLUX)
- Explicar o rectified flow: por que uma trajetória em linha reta entre ruído e dados permite que os modelos amostrem em 20 passos em vez de 1000
- Implementar um pequeno bloco DiT e um loop de treinamento de rectified flow, ambos com menos de 100 linhas
- Distinguir variantes de modelos (SD3, FLUX.1-dev, FLUX.1-schnell, Z-Image, Qwen-Image) por arquitetura, contagem de parâmetros e licenciamento

## O problema

A Lição 10 construiu um DDPM com um denoiser U-Net. Essa receita dominou entre 2020 e 2023: U-Net + cronograma beta + perda de predição de ruído. Ela produziu o Stable Diffusion 1.5 e 2.1 e o DALL-E 2.

Todo modelo texto-para-imagem estado da arte de 2026 superou isso. Stable Diffusion 3, FLUX, SD4, Z-Image, Qwen-Image, Hunyuan-Image — nenhum usa uma U-Net. Eles usam Diffusion Transformers (DiT). SD3 e FLUX também trocam o cronograma de ruído do DDPM pelo rectified flow, que endireita o caminho do ruído aos dados e habilita inferência em 1 a 4 passos com variantes de consistência ou destiladas.

A mudança importa porque é o motivo pelo qual a geração de imagens baseada em difusão se tornou controlável, fiel ao prompt (SD3/SD4 resolveram a renderização de texto) e rápida em produção. Entender DiT + rectified flow é entender a stack de imagem generativa de 2026.

## O conceito

### Da U-Net ao transformer

```mermaid
flowchart LR
    subgraph UNET["DDPM U-Net (2020)"]
        U1["Conv encoder"] --> U2["Conv bottleneck"] --> U3["Conv decoder"]
    end
    subgraph DIT["DiT (2023)"]
        D1["Patch embed"] --> D2["Transformer blocks"] --> D3["Unpatchify"]
    end
    subgraph MMDIT["MMDiT (SD3, 2024)"]
        M1["Text stream"] --> M3["Joint attention<br/>(separate weights per modality)"]
        M2["Image stream"] --> M3
    end
    subgraph FLUX["FLUX (2024)"]
        F1["Double-stream blocks<br/>(text + image separate)"] --> F2["Single-stream blocks<br/>(concat + shared weights)"]
    end

    style UNET fill:#e5e7eb,stroke:#6b7280
    style DIT fill:#dbeafe,stroke:#2563eb
    style MMDIT fill:#fef3c7,stroke:#d97706
    style FLUX fill:#dcfce7,stroke:#16a34a
```

- **DiT** (Peebles & Xie, 2023) — substitui a U-Net por um transformer estilo ViT sobre patches latentes. Condicionamento via normalização de camada adaptativa (AdaLN).
- **MMDiT** (SD3, Esser et al., 2024) — dois fluxos com pesos separados para tokens de texto e imagem que compartilham uma atenção conjunta.
- **FLUX** (Black Forest Labs, 2024) — os primeiros N blocos são de fluxo duplo como o SD3; os blocos posteriores concatenam e compartilham pesos (fluxo simples) para eficiência em maior profundidade.
- **Z-Image** (2025) — um DiT eficiente de fluxo simples com 6B de parâmetros que desafia o "escalar a qualquer custo".

### Rectified flow em um parágrafo

O DDPM define o processo forward como uma SDE ruidosa em que `x_t` é progressivamente corrompido. O reverso aprendido é uma segunda SDE, resolvida por 1000 pequenos passos.

O rectified flow define uma interpolação em **linha reta** entre dados limpos e ruído puro:

```math
x_t = (1 - t) \, x_0 + t \, \epsilon, \qquad t \in [0, 1]
```

Treine uma rede para prever a velocidade `v_theta(x_t, t) = epsilon - x_0` — a direção para frente ao longo do caminho em linha reta dos dados limpos ao ruído (`dx_t/dt`). Durante a amostragem, você integra essa velocidade para trás para caminhar do ruído em direção aos dados. A EDO resultante é muito mais próxima de uma linha reta, então são necessários muito menos passos de integração para amostrar.

O SD3 chama isso de **Rectified Flow Matching**. FLUX, Z-Image e a maioria dos modelos de 2026 usam o mesmo objetivo. Inferência típica: 20-30 passos de Euler (determinísticos) vs 50+ passos DDIM no antigo regime DDPM. Variantes destiladas / turbo / schnell / LCM reduzem isso para 1-4 passos.

### Condicionamento AdaLN

DiTs condicionam no passo de tempo e na classe/texto via **normalização de camada adaptativa**: preveja `scale` e `shift` a partir do vetor de condicionamento e aplique-os após o LayerNorm. Muito mais limpo que a modulação estilo FiLM em U-Nets e o padrão em todo DiT moderno.

```text
cond -> MLP -> (scale, shift, gate)
norm(x) * (1 + scale) + shift, depois soma residual * gate
```

### Encoders de texto no SD3 e FLUX

- **SD3** usa três encoders de texto: dois modelos CLIP + T5-XXL. Embeddings concatenados e alimentados ao fluxo de imagem como condicionamento de texto.
- **FLUX** usa um CLIP-L + T5-XXL.
- Variantes **Qwen-Image / Z-Image** usam seus próprios encoders de texto internos alinhados aos seus LLMs base.

O encoder de texto é grande parte do motivo pelo qual SD3/FLUX raciocinam sobre prompts muito melhor que o SD1.5. O T5-XXL sozinho tem 4,7B de parâmetros.

### Classifier-free guidance continua valendo

O rectified flow muda o amostrador, não o condicionamento. O classifier-free guidance (descartar texto com 10% de probabilidade durante o treinamento, misturar predições condicionais e incondicionais na inferência) funciona de forma idêntica com rectified flow. A maioria dos modelos de 2026 usa escala de guidance de 3,5-5 — menor que os 7,5 do SD1.5 porque modelos de rectified flow seguem prompts mais de perto por padrão.

### Consistency, Turbo, Schnell, LCM

Quatro nomes para a mesma ideia: destilar um modelo lento de muitos passos em um modelo rápido de poucos passos.

- **LCM (Latent Consistency Model)** — treina um aluno que prevê o `x_0` final a partir de qualquer `x_t` intermediário em um passo.
- **SDXL Turbo / FLUX schnell** — modelos de 1-4 passos treinados com destilação adversarial de difusão.
- **SD Turbo** — Consistency Models no estilo OpenAI adaptados à difusão latente.

O serving em produção de qualquer novo modelo entrega tanto um checkpoint de "qualidade total" quanto uma variante "turbo / schnell". Schnell ("rápido" em alemão, convenção da Black Forest Labs) roda em 1-4 passos e se encaixa em pipelines em tempo real.

### Panorama de modelos em 2026

| Modelo | Tamanho | Arquitetura | Licença |
|--------|---------|-------------|---------|
| Stable Diffusion 3 Medium | 2B | MMDiT | SAI Community |
| Stable Diffusion 3.5 Large | 8B | MMDiT | SAI Community |
| FLUX.1-dev | 12B | Double + Single Stream DiT | não comercial |
| FLUX.1-schnell | 12B | mesmo, destilado | Apache 2.0 |
| FLUX.2 | — | FLUX.1 iterado | mista |
| Z-Image | 6B | S3-DiT (Scalable Single-Stream) | permissiva |
| Qwen-Image | ~20B | DiT + torre de texto Qwen | Apache 2.0 |
| Hunyuan-Image-3.0 | ~80B | DiT | pesquisa |
| SD4 Turbo | 3B | DiT + destilação | SAI Commercial |

FLUX.1-schnell é o padrão open-source de 2026. Z-Image é o líder de eficiência. FLUX.2 e SD4 são as referências atuais de qualidade.

### Por que essa mudança de fase importa

DDPM + U-Net funcionou. DiT + rectified flow funciona **melhor, mais rápido e escala de forma mais limpa**. A transição espelha a de RNNs para transformers em PLN: ambas as arquiteturas resolviam o mesmo problema, mas transformers escalaram e hoje dominam. Todo artigo de 2026 sobre geração de imagem, vídeo ou 3D usa um denoiser em formato DiT e geralmente um objetivo de rectified flow. O DDPM com U-Net agora é principalmente pedagógico (Lição 10).

```figure
cv3-rectified-flow
```

## Construa na prática

### Passo 1: Um bloco DiT com AdaLN

```python
import torch
import torch.nn as nn


class AdaLNZero(nn.Module):
    """
    LayerNorm adaptativo com um gate. Prevê (scale, shift, gate) a partir do condicionamento.
    Inicializado para que todo o bloco comece como identidade ("zero init").
    """

    def __init__(self, dim, cond_dim):
        super().__init__()
        self.norm = nn.LayerNorm(dim, elementwise_affine=False)
        self.mlp = nn.Linear(cond_dim, dim * 3)
        nn.init.zeros_(self.mlp.weight)
        nn.init.zeros_(self.mlp.bias)

    def forward(self, x, cond):
        scale, shift, gate = self.mlp(cond).chunk(3, dim=-1)
        h = self.norm(x) * (1 + scale.unsqueeze(1)) + shift.unsqueeze(1)
        return h, gate.unsqueeze(1)


class DiTBlock(nn.Module):
    def __init__(self, dim=192, heads=3, mlp_ratio=4, cond_dim=192):
        super().__init__()
        self.adaln1 = AdaLNZero(dim, cond_dim)
        self.attn = nn.MultiheadAttention(dim, heads, batch_first=True)
        self.adaln2 = AdaLNZero(dim, cond_dim)
        self.mlp = nn.Sequential(
            nn.Linear(dim, dim * mlp_ratio),
            nn.GELU(),
            nn.Linear(dim * mlp_ratio, dim),
        )

    def forward(self, x, cond):
        h, gate1 = self.adaln1(x, cond)
        a, _ = self.attn(h, h, h, need_weights=False)
        x = x + gate1 * a
        h, gate2 = self.adaln2(x, cond)
        x = x + gate2 * self.mlp(h)
        return x
```

`AdaLNZero` começa como um mapeamento identidade porque os pesos de seu MLP são inicializados em zero. O treinamento empurra o bloco para longe da identidade; isso estabiliza drasticamente modelos de difusão transformer profundos.

### Passo 2: Um mini DiT

```python
def timestep_embedding(t, dim):
    import math
    half = dim // 2
    freqs = torch.exp(-math.log(10000) * torch.arange(half, device=t.device) / half)
    args = t[:, None].float() * freqs[None]
    return torch.cat([args.sin(), args.cos()], dim=-1)


class TinyDiT(nn.Module):
    def __init__(self, image_size=16, patch_size=2, in_channels=3, dim=96, depth=4, heads=3):
        super().__init__()
        self.patch_size = patch_size
        self.num_patches = (image_size // patch_size) ** 2
        self.patch = nn.Conv2d(in_channels, dim, kernel_size=patch_size, stride=patch_size)
        self.pos = nn.Parameter(torch.zeros(1, self.num_patches, dim))
        self.time_mlp = nn.Sequential(
            nn.Linear(dim, dim * 2),
            nn.SiLU(),
            nn.Linear(dim * 2, dim),
        )
        self.blocks = nn.ModuleList([DiTBlock(dim, heads, cond_dim=dim) for _ in range(depth)])
        self.norm_out = nn.LayerNorm(dim, elementwise_affine=False)
        self.head = nn.Linear(dim, patch_size * patch_size * in_channels)

    def forward(self, x, t):
        n = x.size(0)
        x = self.patch(x)
        x = x.flatten(2).transpose(1, 2) + self.pos
        t_emb = self.time_mlp(timestep_embedding(t, self.pos.size(-1)))
        for blk in self.blocks:
            x = blk(x, t_emb)
        x = self.norm_out(x)
        x = self.head(x)
        return self._unpatchify(x, n)

    def _unpatchify(self, x, n):
        p = self.patch_size
        h = w = int(self.num_patches ** 0.5)
        x = x.view(n, h, w, p, p, -1).permute(0, 5, 1, 3, 2, 4).reshape(n, -1, h * p, w * p)
        return x
```

### Passo 3: Treinamento de rectified flow

```python
import torch.nn.functional as F

def rectified_flow_train_step(model, x0, optimizer, device):
    model.train()
    x0 = x0.to(device)
    n = x0.size(0)
    t = torch.rand(n, device=device)
    epsilon = torch.randn_like(x0)
    x_t = (1 - t[:, None, None, None]) * x0 + t[:, None, None, None] * epsilon

    target_velocity = epsilon - x0
    pred_velocity = model(x_t, t)

    loss = F.mse_loss(pred_velocity, target_velocity)
    optimizer.zero_grad()
    loss.backward()
    optimizer.step()
    return loss.item()
```

Compare com a perda de predição de ruído do DDPM (Lição 10): mesma estrutura, alvo diferente. Em vez de prever o ruído `epsilon`, prevemos a **velocidade** `epsilon - x_0`, que aponta dos dados para o ruído ao longo da interpolação em linha reta.

### Passo 4: Amostrador de Euler

O rectified flow é uma EDO. O método de Euler é o mais simples e, para um modelo de rectified flow bem treinado, quase tão preciso quanto solvers de ordem superior com 20+ passos.

```python
@torch.no_grad()
def rectified_flow_sample(model, shape, steps=20, device="cpu"):
    model.eval()
    x = torch.randn(shape, device=device)
    dt = 1.0 / steps
    t = torch.ones(shape[0], device=device)
    for _ in range(steps):
        v = model(x, t)
        x = x - dt * v
        t = t - dt
    return x
```

20 passos. Em um modelo treinado isso produz amostras comparáveis a um DDPM de 1000 passos.

### Passo 5: Teste rápido (smoke test) de ponta a ponta

```python
import numpy as np

def synthetic_blobs(num=200, size=16, seed=0):
    rng = np.random.default_rng(seed)
    out = np.zeros((num, 3, size, size), dtype=np.float32)
    yy, xx = np.meshgrid(np.arange(size), np.arange(size), indexing="ij")
    for i in range(num):
        cx, cy = rng.uniform(4, size - 4, size=2)
        r = rng.uniform(2, 4)
        mask = (xx - cx) ** 2 + (yy - cy) ** 2 < r ** 2
        colour = rng.uniform(-1, 1, size=3)
        for c in range(3):
            out[i, c][mask] = colour[c]
    return torch.from_numpy(out)
```

Treine um `TinyDiT` nisso com rectified flow. Após 500 passos, as saídas amostradas devem parecer manchas suaves de cor.

## Use na prática

Para geração real de imagens com FLUX / SD3 / Z-Image, o `diffusers` disponibiliza cada um com uma API unificada:

```python
from diffusers import FluxPipeline, StableDiffusion3Pipeline
import torch

pipe = FluxPipeline.from_pretrained(
    "black-forest-labs/FLUX.1-schnell",
    torch_dtype=torch.bfloat16,
).to("cuda")

out = pipe(
    prompt="a golden retriever surfing a tsunami, hyperrealistic, studio lighting",
    guidance_scale=0.0,           # schnell foi treinado sem CFG
    num_inference_steps=4,
    max_sequence_length=256,
).images[0]
out.save("surf.png")
```

Três linhas. `FLUX.1-schnell` em quatro passos. Troque o ID do modelo para `black-forest-labs/FLUX.1-dev` para maior qualidade em 20-30 passos com CFG.

Para SD3:

```python
pipe = StableDiffusion3Pipeline.from_pretrained(
    "stabilityai/stable-diffusion-3.5-large",
    torch_dtype=torch.bfloat16,
).to("cuda")
out = pipe(prompt, guidance_scale=3.5, num_inference_steps=28).images[0]
```

## Entregue

Esta lição produz:

- `outputs/prompt-dit-model-picker.md` — escolhe entre SD3, FLUX.1-dev, FLUX.1-schnell, Z-Image e SD4 Turbo dadas as restrições de qualidade, latência e licença.
- `outputs/skill-rectified-flow-trainer.md` — escreve um loop completo de treinamento para rectified flow com DiT AdaLN e amostragem de Euler.

## Exercícios

1. **(Fácil)** Treine o TinyDiT acima no dataset sintético de manchas por 500 passos. Compare amostras produzidas com 10, 20 e 50 passos de Euler.
2. **(Médio)** Adicione condicionamento por texto concatenando um embedding de classe aprendido ao embedding de tempo (10 "classes" de manchas por cor). Amostre com as classes 0, 5 e 9 e verifique se as cores correspondem.
3. **(Difícil)** Calcule a distância de Fréchet (proxy de FID) entre amostras geradas pelas versões rectified flow e DDPM da mesma rede de mesmo tamanho treinada nos mesmos dados pelo mesmo número de passos. Reporte qual converge mais rápido.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| DiT | "Diffusion transformer" | Transformer que substitui a U-Net como denoiser de difusão; opera em latentes em patches |
| AdaLN | "Layer norm adaptativo" | Condicionamento por passo de tempo/texto via escala, deslocamento e gate aprendidos aplicados após LayerNorm; padrão em todo DiT moderno |
| MMDiT | "DiT multimodal (SD3)" | Fluxos de pesos separados para tokens de texto e imagem que compartilham uma autoatenção conjunta |
| Fluxo simples / fluxo duplo | "Truque do FLUX" | Primeiros $N$ blocos em fluxo duplo (pesos separados por modalidade), blocos posteriores em fluxo simples (concat + pesos compartilhados) por eficiência |
| Rectified flow | "Ruído-para-dados em linha reta" | Interpolação linear entre dados e ruído; rede prevê velocidade; menos passos de EDO necessários na inferência |
| Alvo de velocidade | "epsilon - x_0" | O alvo de regressão no rectified flow; aponta dos dados limpos para o ruído |
| CFG guidance | "classifier-free guidance" | Mistura predições condicionais e incondicionais; ainda usado em modelos de rectified flow |
| Schnell / turbo / LCM | "Destilação de 1-4 passos" | Variantes de poucos passos destiladas de modelos de qualidade total; tempo real em produção |

## Leitura complementar

- [Scalable Diffusion Models with Transformers (Peebles & Xie, 2023)](https://arxiv.org/abs/2212.09748) — o artigo do DiT
- [Scaling Rectified Flow Transformers (Esser et al., SD3 paper)](https://arxiv.org/abs/2403.03206) — MMDiT e rectified flow em escala
- [FLUX.1 model card and technical report (Black Forest Labs)](https://huggingface.co/black-forest-labs/FLUX.1-dev) — detalhes de fluxo duplo + simples
- [Z-Image: Efficient Image Generation Foundation Model (2025)](https://arxiv.org/html/2511.22699v1) — DiT de fluxo simples com 6B
- [Elucidating the Design Space of Diffusion (Karras et al., 2022)](https://arxiv.org/abs/2206.00364) — a referência para todo trade-off de projeto em difusão
- [Latent Consistency Models (Luo et al., 2023)](https://arxiv.org/abs/2310.04378) — como o LCM-LoRA entrega inferência em 4 passos
