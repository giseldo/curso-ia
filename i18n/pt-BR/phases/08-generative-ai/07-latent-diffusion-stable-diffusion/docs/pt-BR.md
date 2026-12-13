# Difusão Latente & Stable Diffusion

> Difusão no espaço de pixels em imagens 512×512 é um crime de guerra computacional. Rombach et al. (2022) perceberam que você não precisa de todas as 786k dimensões para gerar uma imagem — você precisa do suficiente para capturar a estrutura semântica, e de um decoder separado para o resto. Execute a difusão dentro do espaço latente de um VAE. Essa única ideia é o Stable Diffusion.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 8 · 02 (VAE), Fase 8 · 06 (DDPM), Fase 7 · 09 (ViT)
**Tempo:** ~75 minutos

## O problema

Difusão no espaço de pixels em 512² significa que a U-Net roda em tensores de formato `[B, 3, 512, 512]`. Cada passo de amostragem consome ~100 GFLOPS para uma U-Net de 500M de parâmetros. Cinquenta passos dão 5 TFLOPS por imagem. Treine em um bilhão de imagens e a conta de computação fica absurda.

A maior parte desses FLOPs vai para empurrar detalhes perceptualmentes irrelevantes pela rede — a textura de alta frequência que um VAE com perdas consegue comprimir. A ideia de Rombach: treine um VAE uma vez (o *primeiro estágio*), congele-o e rode a difusão inteiramente no espaço latente de 4 canais e 64×64 (o *segundo estágio*). Mesma U-Net. 1/16 dos pixels. ~64x menos FLOPs para qualidade comparável.

Essa é a receita do Stable Diffusion. SD 1.x / 2.x usavam uma U-Net de 860M sobre latentes `64×64×4`, SDXL usava uma U-Net de 2.6B sobre `128×128×4`, SD3 trocou a U-Net por um Diffusion Transformer (DiT) com flow matching. Flux.1-dev (Black Forest Labs, 2024) entrega um DiT-MMDiT de 12B de parâmetros. Todos rodam sobre o mesmo substrato de dois estágios.

## O conceito

![Difusão latente: compressão VAE + difusão no espaço latente](../assets/latent-diffusion.svg)

**Dois estágios, treinados separadamente.**

1. **Estágio 1 — VAE.** Encoder $E(x) \to z$, decoder $D(z) \to x$. Compressão-alvo: redução de 8× em cada eixo espacial + ajuste de canais para que o tamanho latente total seja ~1/16 da contagem de pixels. Perda = reconstrução (L1 + LPIPS perceptual) + KL (peso pequeno para que $z$ não seja forçado a ficar Gaussiano demais, já que não precisamos de amostragem exata a partir de $z$). Frequentemente treinado com uma perda adversarial para que as imagens decodificadas fiquem nítidas.

2. **Estágio 2 — difusão em $z$.** Trate $z = E(x_{\text{real}})$ como os dados. Treine uma U-Net (ou DiT) para remover o ruído de $z_t$. Na inferência: amostre $z_0$ via difusão e depois $x = D(z_0)$.

**Condicionamento por texto.** Dois componentes adicionais. Um encoder de texto congelado (CLIP-L para SD 1.x, CLIP-L+OpenCLIP-G para SD 2/XL, T5-XXL para SD3 e Flux). Uma injeção por cross-attention: cada bloco da U-Net recebe `[Q = image features, K = V = text tokens]` e os mistura. Os tokens são a única forma pela qual o texto influencia a imagem.

**A função de perda é idêntica à da Lição 06.** Mesmo MSE de DDPM / flow matching no ruído. Você apenas troca o domínio dos dados.

## Variantes de arquitetura

| Modelo | Ano | Backbone | Formato latente | Encoder de texto | Parâmetros |
|--------|-----|----------|-----------------|------------------|------------|
| SD 1.5 | 2022 | U-Net | 64×64×4 | CLIP-L (77 tokens) | 860M |
| SD 2.1 | 2022 | U-Net | 64×64×4 | OpenCLIP-H | 865M |
| SDXL | 2023 | U-Net + refiner | 128×128×4 | CLIP-L + OpenCLIP-G | 2.6B + 6.6B |
| SDXL-Turbo | 2023 | Destilado | 128×128×4 | mesmo | amostragem em 1-4 passos |
| SD3 | 2024 | MMDiT (DiT multimodal) | 128×128×16 | T5-XXL + CLIP-L + CLIP-G | 2B / 8B |
| Flux.1-dev | 2024 | MMDiT | 128×128×16 | T5-XXL + CLIP-L | 12B |
| Flux.1-schnell | 2024 | MMDiT destilado | 128×128×16 | T5-XXL + CLIP-L | 12B, 1-4 passos |

A tendência: substituir U-Net por DiT (transformer sobre patches latentes), escalar o encoder de texto (T5 vence CLIP em aderência ao prompt), aumentar os canais latentes (4 → 16 dá mais margem para detalhes).

```figure
noise-schedule
```

## Construa na prática

`code/main.py` empilha um "VAE" 1-D simples (um encoder fixo de escala por 0.5 e seu inverso exato como decoder, para demonstração; um VAE real seria uma rede convolucional) sobre o DDPM da Lição 06 e adiciona condicionamento por classe com classifier-free guidance. Ele mostra que a mesma perda de difusão funciona quer você rode em valores 1-D brutos ou em valores codificados. Esse é o insight principal.

### Passo 1: encoder/decoder

```python
def encode(x):    return x * 0.5          # "compressão" didática para escala menor
def decode(z):    return z * 2.0
```

Um VAE real tem pesos treinados. Para fins pedagógicos, esse mapa linear é suficiente para mostrar que a difusão opera em $z$ sem se importar com o espaço original dos dados.

### Passo 2: difusão no espaço `z`

Mesmo DDPM da Lição 06. Os dados que a rede vê são $z = E(x)$. Após amostrar $z_0$, decodifique com $D(z_0)$.

### Passo 3: classifier-free guidance

Durante o treinamento, descarte o rótulo de classe 10% do tempo (substitua por um token nulo). Na inferência, calcule tanto $\epsilon_{\text{cond}}$ quanto $\epsilon_{\text{uncond}}$, então:

```python
eps_cfg = (1 + w) * eps_cond - w * eps_uncond
```

$w = 0$ = sem guidance (diversidade total), $w = 3$ = padrão, $w = 7+$ = saturado / nítido demais.

### Passo 4: condicionamento por texto (conceito, não código)

Substitua o rótulo de classe pela saída de um encoder de texto congelado. Alimente o embedding de texto na U-Net via cross-attention:

```python
h = h + CrossAttention(Q=h, K=text_embed, V=text_embed)
```

Essa é a única diferença substantiva entre um modelo de difusão condicional por classe e o Stable Diffusion.

## Armadilhas

- **Incompatibilidade de escala do VAE.** VAEs do SD 1.x têm uma constante de escala (`scaling_factor ≈ 0.18215`) aplicada após a codificação. Esquecer isso faz a U-Net treinar em latentes com variância completamente errada. Todo checkpoint traz uma.
- **Encoder de texto silenciosamente errado.** O SD3 precisa do T5-XXL com >=128 tokens, e o fallback para apenas CLIP tem perdas. Sempre verifique `use_t5=True` ou a fidelidade ao prompt despenca.
- **Misturar espaços latentes.** SDXL, SD3 e Flux usam VAEs diferentes. Uma LoRA treinada nos latentes do SDXL não funciona no SD3. O Hugging Face diffusers 0.30+ se recusa a carregar checkpoints incompatíveis.
- **CFG alto demais.** `w > 10` produz imagens saturadas, com aspecto oleoso, e faz overfit no prompt às custas da diversidade. O ponto ideal é `w = 3-7`.
- **Vazamento de prompts negativos.** Um prompt negativo vazio vira o token nulo; um prompt negativo preenchido vira o $\epsilon_{\text{uncond}}$. Eles não são a mesma coisa; alguns pipelines usam o nulo silenciosamente por padrão.

## Use na prática

Stacks de produção em 2026:

| Alvo | Backbone recomendado |
|------|----------------------|
| Domínio restrito, dados pareados, treinando um modelo do zero | Fine-tune do SDXL (LoRA / completo) — mais rápido de entregar |
| Text-to-image de domínio aberto, pesos abertos | Flux.1-dev (12B, Apache / não comercial) ou SD3.5-Large |
| Inferência mais rápida, pesos abertos | Flux.1-schnell (1-4 passos, Apache) ou SDXL-Lightning |
| Melhor aderência ao prompt, hospedado | GPT-Image / DALL-E 3 (ainda), Midjourney v7, Imagen 4 |
| Fluxos de edição | Flux.1-Kontext (Dez 2024) — aceita imagem + texto nativamente |
| Pesquisa, baseline | SD 1.5 — antigo, porém bem estudado |

## Entregue

Salve `outputs/skill-sd-prompter.md`. A skill recebe um prompt de texto + estilo-alvo e retorna: modelo + checkpoint, escala de CFG, amostrador, prompt negativo, resolução, combinação opcional de ControlNet/IP-Adapter e um checklist de QA passo a passo.

## Exercícios

1. **Fácil.** Execute `code/main.py` com guidance $w \in \lbrace 0, 1, 3, 7, 15 \rbrace$. Registre a amostra média por classe. Em qual $w$ as médias das classes divergem além das médias dos dados reais?
2. **Médio.** Troque o encoder linear didático por um par encoder/decoder MLP com tanh e uma perda de reconstrução. Retreine a difusão nos novos latentes. A qualidade das amostras muda?
3. **Difícil.** Configure uma inferência real do Stable Diffusion com diffusers: carregue `sdxl-base`, rode 30 passos de Euler com CFG=7 e cronometre. Agora mude para `sdxl-turbo` com 4 passos e CFG=0. Mesmo assunto, qualidade diferente — descreva o que mudou e por quê.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Primeiro estágio | "O VAE" | Par encoder/decoder treinado; comprime 512² para 64². |
| Segundo estágio | "A U-Net" | Modelo de difusão sobre o espaço latente. |
| CFG | "Escala de guidance" | $(1+w) \cdot \epsilon_{\text{cond}} - w \cdot \epsilon_{\text{uncond}}$; ajusta a força do condicionamento. |
| Token nulo | "Embedding de prompt vazio" | Embedding incondicional usado para $\epsilon_{\text{uncond}}$. |
| Cross-attention | "Como o texto entra" | Cada bloco da U-Net presta atenção aos tokens de texto como K e V. |
| DiT | "Diffusion Transformer" | Substitui a U-Net por um transformer sobre patches latentes; escala melhor. |
| MMDiT | "DiT Multimodal" | Arquitetura do SD3: fluxos de texto e imagem com atenção conjunta. |
| Fator de escala do VAE | "Número mágico" | Divide os latentes por ~5.4 para que a difusão opere em espaço de variância unitária. |

## Nota de produção: rodando Flux-12B em uma GPU de consumidor de 8GB

A integração de referência do Flux é a receita canônica de "tenho uma GPU de consumidor, consigo rodar isso?". O truque é a mesma receita de três controles que a literatura de inferência em produção lista aplicada a um DiT de difusão:

1. **Carregamento escalonado.** O Flux tem quatro redes que nunca precisam coexistir na VRAM: encoder de texto T5-XXL (~10 GB em fp32), CLIP-L (pequeno), o MMDiT de 12B e o VAE. Codifique o prompt primeiro, *delete* os encoders, carregue o DiT, faça o denoising, *delete* o DiT, carregue o VAE e decodifique. GPUs de consumidor de 8GB só comportam um estágio por vez.
2. **Quantização de 4 bits via bitsandbytes.** `BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_compute_dtype=torch.bfloat16)` tanto no encoder T5 quanto no DiT. Corta a memória em 8×, e a queda de qualidade é imperceptível para text-to-image segundo os benchmarks de Aritra (linkados no notebook).
3. **Offload para CPU.** `pipe.enable_model_cpu_offload()` alterna módulos automaticamente entre CPU e GPU conforme cada passagem forward avança. Adiciona 10-20% de latência, mas faz o pipeline rodar.

A contabilidade de memória é: `10 GB T5 / 8 = 1.25 GB` quantizado, `12 B params × 0.5 bytes = ~6 GB` de DiT quantizado, mais ativações. Nos termos de stas00, esse é o extremo da inferência TP=1 — sem paralelismo de modelo, quantização máxima. Para produção, você rodaria TP=2 ou TP=4 em H100s; para um único notebook de desenvolvimento, essa é a receita.

## Leitura complementar

- [Rombach et al. (2022). High-Resolution Image Synthesis with Latent Diffusion Models](https://arxiv.org/abs/2112.10752) — Stable Diffusion.
- [Podell et al. (2023). SDXL: Improving Latent Diffusion Models for High-Resolution Image Synthesis](https://arxiv.org/abs/2307.01952) — SDXL.
- [Peebles & Xie (2023). Scalable Diffusion Models with Transformers (DiT)](https://arxiv.org/abs/2212.09748) — DiT.
- [Esser et al. (2024). Scaling Rectified Flow Transformers for High-Resolution Image Synthesis](https://arxiv.org/abs/2403.03206) — SD3, MMDiT.
- [Ho & Salimans (2022). Classifier-Free Diffusion Guidance](https://arxiv.org/abs/2207.12598) — CFG.
- [Labs (2024). Flux.1 — Black Forest Labs announcement](https://blackforestlabs.ai/announcing-black-forest-labs/) — família Flux.1.
- [Hugging Face Diffusers docs](https://huggingface.co/docs/diffusers/index) — implementação de referência para cada checkpoint acima.
