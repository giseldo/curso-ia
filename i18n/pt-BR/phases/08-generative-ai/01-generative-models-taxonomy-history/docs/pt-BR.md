# Modelos Generativos — Taxonomia e História

> Todo modelo de imagem, texto, vídeo e 3D se encaixa em uma de cinco categorias. Escolha a categoria errada e você vai brigar com a matemática por semanas. Escolha a certa e os últimos doze anos de progresso da área se organizam com clareza na sua cabeça.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 2 (Fundamentos de ML), Fase 3 (Núcleo de Deep Learning), Fase 7 · 14 (Transformers)
**Tempo:** ~45 minutos

## O problema

Um modelo generativo faz um único trabalho: dadas amostras de treinamento extraídas de alguma distribuição desconhecida $p_{\text{data}}(x)$, gerar novas amostras que pareçam ter vindo da mesma distribuição. Rostos, frases, arquivos MIDI, estruturas de proteínas — tudo é o mesmo problema se você olhar bem.

O problema é que $p_{\text{data}}$ vive em um espaço com milhões de dimensões (uma imagem RGB de 512x512 tem ~786k dimensões), as amostras ficam sobre uma variedade (manifold) fina dentro desse espaço, e você tem talvez apenas 10M de exemplos. Tentar calcular a densidade na força bruta é impossível. Todo modelo generativo é um compromisso que troca um problema difícil por outro um pouco menos difícil.

Cinco famílias sobreviveram aos últimos doze anos. Saber qual compromisso cada família faz diz a você por que ela vence em algumas tarefas e colapsa em outras.

## O conceito

![Cinco famílias de modelos generativos — taxonomia pelo que modelam](../assets/taxonomy.svg)

**1. Densidade explícita, tratável.** Escreve $\log p(x)$ como uma soma que você consegue de fato avaliar. Modelos autorregressivos (PixelCNN, WaveNet, GPT) fatoram $p(x) = \prod_i p(x_i \mid x_{<i})$. Fluxos normalizadores (RealNVP, Glow) constroem $p(x)$ como uma transformação invertível de uma base simples. Prós: verossimilhança exata, função de perda limpa. Contras: a inferência autorregressiva é sequencial (lenta para sequências longas), fluxos exigem arquiteturas invertíveis (arquiteturalmente restritivas).

**2. Densidade explícita, aproximada.** Limita $\log p(x)$ por baixo (ELBO) e otimiza esse limite. VAEs (Kingma 2013) usam um encoder-decoder com uma posterior variacional. Modelos de difusão (DDPM, Ho 2020) treinam um denoiser que otimiza implicitamente um ELBO ponderado. Difusão é o backbone dominante para imagem, vídeo e 3D em 2026.

**3. Densidade implícita.** Pula a densidade completamente; aprende um gerador $G(z)$ que produz amostras e um discriminador $D(x)$ que distingue o real do falso. GANs (Goodfellow 2014). Rápido na inferência (uma passagem forward), mas notoriamente instável durante o treinamento. StyleGAN 1/2/3 continuam sendo o estado da arte para fotorrealismo em domínios fixos (rostos, quartos) mesmo em 2026.

**4. Baseado em score / tempo contínuo.** Aprende diretamente o gradiente da log-densidade $\nabla_x \log p(x)$ (o score). Song & Ermon (2019) mostraram que o score matching generaliza a difusão para uma SDE. Flow matching (Lipman 2023) é a grande tendência de 2024-2026: treinamento sem simulação, trajetórias mais retas, amostragem 4-10x mais rápida que DDPM. Stable Diffusion 3, Flux e AudioCraft 2 usam flow matching.

**5. Autorregressivo baseado em tokens sobre códigos discretos.** Comprime dados de alta dimensão com um VQ-VAE ou quantizador residual em uma sequência curta de tokens discretos e depois usa um Transformer para modelar a sequência de tokens. Parti, MuseNet, AudioLM, VALL-E e o tokenizador de patches do Sora usam isso. Esta é a categoria 1 somada a um tokenizador aprendido.

## Uma breve história

| Ano | Modelo | Por que importou |
|-----|--------|------------------|
| 2013 | VAE (Kingma) | Primeiro modelo generativo profundo com uma função de perda utilizável. |
| 2014 | GAN (Goodfellow) | Densidade implícita, sem verossimilhança — amostras surpreendentemente nítidas. |
| 2015 | DRAW, PixelCNN | Geração sequencial de imagens. |
| 2017 | Glow, RealNVP | Fluxos invertíveis; verossimilhança exata com profundidade. |
| 2017 | Progressive GAN | Primeiros rostos em megapixel. |
| 2019 | StyleGAN / StyleGAN2 | Rostos fotorrealistas ainda difíceis de superar para esse domínio único. |
| 2020 | DDPM (Ho) | Difusão se torna prática. |
| 2021 | CLIP, DALL-E 1, VQGAN | Text-to-image chega ao mainstream. |
| 2022 | Imagen, Stable Diffusion 1, DALL-E 2 | Difusão latente + condicionamento por texto = commodity. |
| 2022 | ControlNet, LoRA | Controle fino sobre difusão pré-treinada. |
| 2023 | SDXL, Midjourney v5, Flow matching | Escala + melhor dinâmica de treinamento. |
| 2024 | Sora, Stable Diffusion 3, Flux.1 | Difusão de vídeo; flow matching vence. |
| 2025 | Veo 2, Kling 1.5, Runway Gen-3, Nano Banana | Vídeo em nível de produção. |
| 2026 | Consistency + Rectified Flow | Amostragem em um passo a partir de backbones de difusão. |

## A triagem de cinco perguntas

Quando um novo artigo de modelo generativo sair, responda a estas cinco perguntas antes de ler a seção de método.

1. **O que está sendo modelado?** Pixels, latentes, tokens discretos, Gaussianas 3D, malhas, formas de onda?
2. **A densidade é explícita ou implícita?** Eles escrevem $\log p(x)$?
3. **Amostragem: em um passo (one-shot) ou iterativa?** Iterativa significa inferência mais lenta; one-shot geralmente significa treinamento adversarial ou destilado.
4. **Condicionamento: incondicional, classe, texto, imagem, pose?** Isso determina a função de perda e a estrutura da arquitetura.
5. **Avaliação: FID, CLIP score, IS, preferência humana, acurácia na tarefa?** Cada uma tem modos de falha conhecidos (veja a Lição 14).

Você vai responder a essas cinco perguntas novamente em cada lição desta fase. Ao final, elas serão um reflexo.

```figure
autoencoder-bottleneck
```

## Construa na prática

O código desta lição é uma visualização leve: ajustar uma mistura de Gaussianas em 1-D a partir de amostras usando três abordagens simples (densidade por kernel, histograma discreto e um gerador "estilo GAN" de amostra mais próxima) para que você veja a diferença entre densidade explícita vs implícita em um problema que cabe em uma tela.

Execute `code/main.py`. Ele extrai 2000 amostras de uma mistura de duas Gaussianas e imprime:

```
explicit density (histogram): p(x in [-0.5, 0.5]) ≈ 0.38
approximate density (KDE):     p(x in [-0.5, 0.5]) ≈ 0.41
implicit (nearest-sample gen): 20 new samples printed, no p(x)
```

Perceba: os dois primeiros permitem perguntar "quão provável é este ponto?". O terceiro não consegue. Essa é a distinção *explícita vs implícita* que vai importar em todas as lições futuras.

## Use na prática

Qual família, para qual tarefa, em 2026?

| Tarefa | Melhor família | Por quê |
|--------|----------------|---------|
| Rostos fotorrealistas, domínio restrito | StyleGAN 2/3 | Ainda o mais nítido e com inferência mais rápida. |
| Text-to-image geral | Difusão latente + flow matching | SD3, Flux.1, DALL-E 3. |
| Text-to-image rápido | Rectified flow + destilação | SDXL-Turbo, SD3-Turbo, LCM. |
| Text-to-video | Diffusion Transformer + flow matching | Sora, Veo 2, Kling. |
| Fala + música | AR baseado em tokens (AudioLM, VALL-E, MusicGen) ou flow matching (AudioCraft 2) | Tokens discretos escalam de forma barata. |
| Cenas 3D | Ajuste por Gaussian Splatting, prior de difusão | 3D-GS para reconstrução, difusão para novas vistas. |
| Estimativa de densidade (sem amostragem) | Fluxos (Flows) | Única família com $\log p(x)$ exato. |
| Simulação / física | Flow matching, score SDE | Trajetórias em linha reta, campos vetoriais suaves. |

## Entregue

Salve como `outputs/skill-model-chooser.md`.

A skill recebe uma descrição de tarefa e retorna: (1) qual família usar, (2) uma lista ranqueada de três opções abertas e três hospedadas, (3) o modo de falha provável que você deve observar e (4) um orçamento de computação/tempo.

## Exercícios

1. **Fácil.** Para cada um destes cinco produtos, identifique a família e o backbone: ChatGPT image, Midjourney v7, Sora, Runway Gen-3, ElevenLabs. A evidência deve vir de relatórios técnicos públicos.
2. **Médio.** O artigo que você vai ler amanhã afirma ter amostragem 100x mais rápida que a difusão. Escreva três perguntas para verificar se o ganho de velocidade sobrevive ao condicionamento e à alta resolução.
3. **Difícil.** Escolha um domínio do seu interesse (por exemplo, estrutura de proteínas, CAD, moléculas, trajetórias). Responda à triagem de cinco perguntas para o modelo SOTA atual nesse domínio e esboce o que um modelo melhor mudaria.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Modelo generativo | "Ele cria coisas novas" | Aprende um amostrador para $p_{\text{data}}(x)$, opcionalmente expõe $\log p(x)$. |
| Densidade explícita | "Você consegue avaliar" | O modelo fornece um $\log p(x)$ em forma fechada ou tratável. |
| Densidade implícita | "Estilo GAN" | Apenas um amostrador — não há como avaliar $p(x)$ de um ponto dado. |
| ELBO | "Limite inferior da evidência" | Um limite inferior tratável para $\log p(x)$; VAEs e difusão o otimizam. |
| Score | "Gradiente da log-densidade" | $\nabla_x \log p(x)$; modelos de difusão e SDE aprendem esse campo. |
| Hipótese da variedade (Manifold) | "Os dados vivem em uma superfície" | Dados de alta dimensão se concentram em uma variedade de baixa dimensão; por isso a redução de dimensionalidade funciona. |
| Autorregressivo | "Prevê a próxima parte" | Fatora a distribuição conjunta como produto de condicionais. |
| Latente | "Código comprimido" | Representação de baixa dimensão a partir da qual um decoder consegue reconstruir a entrada. |

## Nota de produção: cinco famílias, cinco formatos de inferência

Cada família mapeia para uma curva de custo diferente em servidores de inferência. A literatura de inferência em produção divide a inferência de LLMs em prefill + decode; a mesma decomposição se aplica aqui:

- **Autorregressivo (categorias 1 e 5).** O decode sequencial domina a latência; KV-cache, continuous batching e speculative decoding se aplicam diretamente.
- **VAE / difusão / flow-matching (categorias 2 e 4).** Não há decode no sentido de LLM. Custo = `num_steps × step_cost`, e o `step_cost` é um forward de transformer ou U-Net na resolução latente completa. Os controles de produção são número de passos (DDIM / DPM-Solver / destilação), tamanho de batch e precisão (bf16 / fp8 / int4).
- **GAN (categoria 3).** Uma única passagem forward. Sem schedule, sem KV-cache. TTFT ≈ latência total. É por isso que o StyleGAN ainda vence em UX de domínios restritos.

Quando você vir "mais rápido que difusão" no resumo de um artigo, traduza para "menos passos × mesmo custo por passo" ou "mesmos passos × custo menor por passo". Todo o resto é marketing.

## Leitura complementar

- [Goodfellow et al. (2014). Generative Adversarial Nets](https://arxiv.org/abs/1406.2661) — o artigo da GAN.
- [Kingma & Welling (2013). Auto-Encoding Variational Bayes](https://arxiv.org/abs/1312.6114) — o artigo do VAE.
- [Ho, Jain, Abbeel (2020). Denoising Diffusion Probabilistic Models](https://arxiv.org/abs/2006.11239) — o artigo do DDPM.
- [Song et al. (2021). Score-Based Generative Modeling through SDEs](https://arxiv.org/abs/2011.13456) — difusão como uma SDE.
- [Lipman et al. (2023). Flow Matching for Generative Modeling](https://arxiv.org/abs/2210.02747) — o artigo do flow matching.
- [Esser et al. (2024). Scaling Rectified Flow Transformers for High-Resolution Image Synthesis](https://arxiv.org/abs/2403.03206) — Stable Diffusion 3.
