# Geração de Vídeo

> Uma imagem é um tensor 2-D. Um vídeo é um tensor 3-D. A teoria é a mesma; a computação é 10-100x mais pesada. O Sora da OpenAI (Fev 2024) provou que era possível. Em 2026, Veo 2, Kling 1.5, Runway Gen-3, Pika 2.0 e WAN 2.2 entregam vídeo em produção a partir de texto em 1080p — e a stack de pesos abertos (CogVideoX, HunyuanVideo, Mochi-1, WAN 2.2) está apenas 12 meses atrás.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 8 · 07 (Difusão Latente), Fase 7 · 09 (ViT), Fase 8 · 06 (DDPM)
**Tempo:** ~45 minutos

## O problema

Um vídeo de 10 segundos em 1080p a 24fps tem 240 quadros de 1920×1080×3 pixels. Isso dá ~1.5 GB de dados brutos por clipe. Difusão no espaço de pixels é inviável. Você precisa de:

1. **Compressão espaço-temporal.** Um VAE que codifica vídeos, não quadros isolados, em uma sequência de patches espaço-temporais.
2. **Coerência temporal.** Os quadros precisam compartilhar conteúdo, iluminação e identidade dos objetos ao longo de segundos. A rede precisa modelar movimento.
3. **Orçamento de computação.** Treinar vídeo é 10-100x mais caro do que imagem para o mesmo tamanho de modelo.
4. **Condicionamento.** Texto, imagem (primeiro quadro), áudio ou outro vídeo. A maioria dos modelos de produção aceita os quatro.

A arquitetura que resolveu isso é o **Diffusion Transformer (DiT)** aplicado a patches espaço-temporais, treinado em datasets gigantescos de (prompt, legenda, vídeo). Mesma função de perda de difusão da Lição 06.

## O conceito

![Difusão de vídeo: patchify, DiT, decodificação](../assets/video-generation.svg)

### Patchify

Codifique o vídeo com um VAE 3D (compressão espaço-temporal aprendida). O latente tem formato `[T_latent, H_latent, W_latent, C_latent]`. Divida em patches de tamanho `[t_p, h_p, w_p]`. Para modelos estilo Sora, `t_p = 1` (patches por quadro) ou `t_p = 2` (a cada dois quadros). Um vídeo de 10 segundos em 1080p comprime para ~20.000-100.000 patches.

### DiT espaço-temporal

Um transformer processa a sequência achatada de patches. Cada patch tem um embedding posicional 3D (tempo + y + x). A atenção geralmente é fatorada:

- **Atenção espacial** dentro dos patches de cada quadro.
- **Atenção temporal** entre quadros na mesma posição espacial.
- **Atenção 3D completa** é 16-100x mais cara; usada apenas em baixa resolução ou em pesquisa.

### Condicionamento por texto

Cross-attention com um encoder de texto grande (T5-XXL para Sora, CogVideoX-5B usa T5-XXL). Prompts longos importam — o conjunto de treinamento do Sora tinha re-legendas densas geradas por GPT com média de 200 tokens por clipe.

### Treinamento

Perda padrão de difusão (previsão de ε ou v) sobre latentes espaço-temporais. Dados: vídeos da web + ~100M de clipes selecionados + legendas de texto sintéticas. Computação: 10.000+ horas de GPU até para uma execução pequena de pesquisa; na escala do Sora, 100.000+.

## O cenário de produção em 2026

| Modelo | Data | Duração máx | Res máx | Pesos abertos? | Destaque |
|--------|------|-------------|---------|----------------|----------|
| Sora (OpenAI) | 2024-02 | 60s | 1080p | Não | Primeiro modelo a mostrar propriedades de simulador de mundo em escala |
| Sora Turbo | 2024-12 | 20s | 1080p | Não | Sora em produção com inferência 5x mais rápida |
| Veo 2 (Google) | 2024-12 | 8s | 4K | Não | Maior qualidade + física em 2025 |
| Veo 3 | 2025 Q3 | 15s | 4K | Não | Áudio nativo e controle de câmera mais forte |
| Kling 1.5 / 2.1 (Kuaishou) | 2024-2025 | 10s | 1080p | Não | Melhor movimento humano no Q1 de 2025 |
| Runway Gen-3 Alpha | 2024-06 | 10s | 768p | Não | Ferramentas profissionais de vídeo por cima |
| Pika 2.0 | 2024-10 | 5s | 1080p | Não | Consistência de personagem mais forte |
| CogVideoX (THUDM) | 2024 | 10s | 720p | Sim (2B, 5B) | Primeiro vídeo aberto na escala de 5B |
| HunyuanVideo (Tencent) | 2024-12 | 5s | 720p | Sim (13B) | SOTA aberto no fim de 2024 |
| Mochi-1 (Genmo) | 2024-10 | 5.4s | 480p | Sim (10B) | Licença mais permissiva |
| WAN 2.2 (Alibaba) | 2025-07 | 5s | 720p | Sim | Modelo aberto mais forte em meados de 2025 |

Os pesos abertos estão fechando a lacuna mais rápido do que no espaço de imagens: HunyuanVideo + LoRAs do WAN 2.2 já alimentam a maioria dos fluxos open-source em meados de 2026.

```figure
video-diffusion-denoise
```

## Construa na prática

`code/main.py` simula a ideia central do DiT espaço-temporal: transformar um pequeno vídeo sintético em patches, adicionar um embedding posicional por patch e remover o ruído de toda a sequência com uma atenção estilo transformer sobre os patches. Sem numpy; Python puro. Mostramos que a coerência temporal emerge mesmo em 1-D quando patches de quadros adjacentes compartilham um denoiser e embeddings posicionais.

### Passo 1: transformar um "vídeo" sintético 1-D em patches

```python
def make_video(T_frames=8, rng=None):
    # um "vídeo" é uma sequência de valores 1-D seguindo uma trajetória suave
    base = rng.gauss(0, 1)
    return [base + 0.3 * t + rng.gauss(0, 0.1) for t in range(T_frames)]
```

### Passo 2: embedding posicional por quadro

```python
def pos_embed(t, dim):
    return sinusoidal(t, dim)
```

### Passo 3: o denoiser enxerga a sequência inteira

Em vez de remover o ruído de cada quadro independentemente, nossa pequena rede concatena todos os valores dos quadros + seus embeddings posicionais e prevê o ruído para todos os quadros em conjunto.

### Passo 4: teste de coerência temporal

Após o treinamento, amostre um vídeo. Meça o delta entre quadros consecutivos. Se o modelo aprendeu a estrutura temporal, os deltas permanecem menores do que ao amostrar cada quadro independentemente.

## Armadilhas

- **Amostragem independente por quadro = cintilação (flicker).** Se você rodar difusão de imagem em cada quadro separadamente, a saída cintila porque o ruído de cada quadro é independente. A difusão de vídeo corrige isso acoplando os quadros via atenção ou ruído compartilhado.
- **Atenção 3D ingênua = OOM.** Atenção 3D completa em um latente de 10 segundos em 1080p são centenas de bilhões de operações. Fatore em espacial + temporal.
- **A legendagem dos dados importa mais que o tamanho.** O principal avanço do Sora sobre trabalhos anteriores foi treinar em legendas ~10x mais detalhadas (clipes re-rotulados por GPT-4). O relatório técnico da OpenAI é explícito sobre isso.
- **Condicionamento no primeiro quadro.** A maioria dos modelos de produção também aceita uma imagem como primeiro quadro. Esse é o modo "image-to-video"; o treinamento inclui essa variante.
- **Deriva da física.** Clipes longos (>10s) acumulam inconsistências sutis. Geração em janela deslizante + ancoragem por keyframes ajuda.

## Use na prática

| Caso de uso | Escolha em 2026 |
|-------------|-----------------|
| Text-to-video de maior qualidade, hospedado | Veo 3 ou Sora |
| Cinemático com controle de câmera | Runway Gen-3 com motion brushes |
| Consistência de personagem entre clipes | Pika 2.0 ou Kling 2.1 |
| Pesos abertos, fine-tune rápido | WAN 2.2 + LoRA |
| Image-to-video | WAN 2.2-I2V, Kling 2.1 I2V ou Runway |
| Sincronização labial áudio-para-vídeo | Veo 3 (áudio nativo) ou um modelo dedicado de lip-sync |
| Edição de vídeo | Runway Act-Two, Kling Motion Brush, Flux-Kontext (quadro estático) |

O custo por segundo de vídeo em paridade de qualidade caiu 20x entre 2024 e 2026.

## Entregue

Salve `outputs/skill-video-brief.md`. A skill recebe um briefing de vídeo (duração, proporção, estilo, plano de câmera, consistência do sujeito, áudio) e retorna: modelo + hospedagem, estrutura de prompt (linguagem de câmera, descrição do sujeito, descritores de movimento), protocolo de seed + reprodutibilidade e um checklist de QA em nível de quadro.

## Exercícios

1. **Fácil.** Em `code/main.py`, compare o delta quadro a quadro para (a) amostragem independente por quadro, (b) amostragem conjunta da sequência. Relate a média e a variância dos deltas.
2. **Médio.** Adicione uma condição de primeiro quadro: fixe o quadro 0 em um valor dado e amostre o restante. Meça como o valor fixado se propaga.
3. **Difícil.** Use o HuggingFace diffusers para rodar o CogVideoX-2B em uma GPU local. Cronometre 20 passos de inferência em 720p para um clipe de 6 segundos. Faça o profiling da atenção espaço-temporal para identificar o gargalo.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Video VAE | "VAE 3-D" | Encoder que comprime `(T, H, W, C)` → latente espaço-temporal. |
| Patches | "Os tokens" | Blocos 3-D de tamanho fixo do latente; entrada para o DiT. |
| Atenção fatorada | "Espacial + temporal" | Executa atenção no espaço e depois no tempo; evita atenção 3-D completa. |
| Image-to-video (I2V) | "Animar esta foto" | Modelo recebe imagem + texto e gera um vídeo que parte dela. |
| Condicionamento por keyframe | "Quadros-âncora" | Fixa quadros específicos para controlar o arco do vídeo. |
| Motion brush | "Dica direcional" | Entrada de UI onde o usuário pinta vetores de movimento sobre a imagem. |
| Re-legendagem (Re-captioning) | "Legendas densas" | Usar um LLM para re-rotular clipes de treinamento com prompts detalhados. |
| Flicker | "Artefato temporal" | Inconsistência quadro a quadro; corrigida com denoising acoplado. |

## Nota de produção: latentes de vídeo são um problema de largura de banda de memória

Um clipe de 10 segundos em 1080p a 24 fps tem 240 quadros × 1920 × 1080 × 3 ≈ 1.5 GB de pixels brutos. Após uma compressão 4× do VAE de vídeo (`2 × espacial × 2 × temporal`), o latente tem ~100 MB por requisição. Rode isso por um DiT espaço-temporal por 30 passos com batch 1 e você está movendo ~3 GB/passo pela HBM — a largura de banda de memória, e não os FLOPs, é o gargalo.

Três controles de produção, todos vindos diretamente do capítulo de inferência da literatura de inferência em produção:

- **TP ao longo do DiT.** Modelos de text-to-video têm rotineiramente ≥10B parâmetros. TP=4 em 4 H100s é padrão; PP=2 × TP=2 para modelos na classe 405B. A latência por passo cai de forma aproximadamente linear com TP até a barreira de all-reduce.
- **Batching de quadros = continuous batching.** No momento da geração, o vídeo é conceitualmente um batch de quadros ligados por atenção. Continuous batching (agendamento em voo) se aplica: comece a renderizar o quadro `t+1` enquanto o quadro `t-1` está sendo retornado, se a arquitetura do modelo permitir geração em janela deslizante.
- **Cache de prefill em nível de clipe.** Para image-to-video, o condicionamento do primeiro quadro é análogo ao prefill de prompt de um LLM: calcule uma vez, reutilize ao longo das passagens do decoder temporal. Isso é efetivamente um KV-cache para vídeo.

## Leitura complementar

- [Brooks et al. (2024). Video generation models as world simulators](https://openai.com/index/video-generation-models-as-world-simulators/) — relatório técnico do Sora.
- [Yang et al. (2024). CogVideoX: Text-to-Video Diffusion Models with An Expert Transformer](https://arxiv.org/abs/2408.06072) — CogVideoX.
- [Kong et al. (2024). HunyuanVideo: A Systematic Framework for Large Video Generative Models](https://arxiv.org/abs/2412.03603) — HunyuanVideo.
- [Genmo (2024). Mochi 1 preview model card](https://huggingface.co/genmo/mochi-1-preview) — Mochi-1.
- [Alibaba (2025). WAN 2.2](https://wanvideo.io/) — SOTA aberto em meados de 2025.
- [Ho, Salimans, Gritsenko et al. (2022). Video Diffusion Models](https://arxiv.org/abs/2204.03458) — o artigo seminal de difusão de vídeo.
- [Blattmann et al. (2023). Align your Latents (Video LDM)](https://arxiv.org/abs/2304.08818) — ancestral do Stable Video Diffusion.
