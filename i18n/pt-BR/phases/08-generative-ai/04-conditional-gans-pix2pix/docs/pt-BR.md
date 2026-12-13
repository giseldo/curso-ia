# GANs Condicionais & Pix2Pix

> A primeira grande virada de 2014-2017 foi controlar o que uma GAN cria. Anexe um rótulo, uma imagem ou uma frase. O Pix2Pix fez a versão com imagem e ainda supera qualquer modelo genérico de text-to-image em tarefas restritas de imagem-para-imagem.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 8 · 03 (GANs), Fase 4 · 06 (U-Net), Fase 3 · 07 (CNNs)
**Tempo:** ~75 minutos

## O problema

Uma GAN incondicional amostra rostos arbitrários. Útil para uma demo, inútil em produção. Você quer: *mapear um esboço para uma foto*, *mapear um mapa para uma foto aérea*, *mapear uma cena diurna para noturna*, *colorir uma imagem em tons de cinza*. Em todos esses casos, você recebe uma imagem de entrada $x$ e precisa gerar $y$ com alguma correspondência semântica. Existem muitos $y$ plausíveis para cada $x$. O erro quadrático médio (MSE) achata todos eles em uma massa borrada. Uma perda adversarial não faz isso, porque "parecer real" exige nitidez.

A GAN Condicional (Mirza & Osindero, 2014) adiciona uma condição $c$ como entrada tanto para $G$ quanto para $D$. O Pix2Pix (Isola et al., 2017) especializou isso: a condição é uma imagem completa de entrada, o gerador é uma U-Net, o discriminador é um classificador *baseado em patches* (PatchGAN), e a função de perda é adversarial + L1. Essa receita supera modelos text-to-image treinados do zero em domínios restritos de imagem-para-imagem mesmo em 2026, porque é treinada em *dados pareados* — você tem exatamente o sinal de que precisa.

## O conceito

![Pix2Pix: gerador U-Net, discriminador PatchGAN](../assets/pix2pix.svg)

**$G$ condicional.** $G(x, z) \to y$. No Pix2Pix, $z$ é dropout dentro de $G$ (sem ruído na entrada — Isola descobriu que o ruído explícito era ignorado).

**$D$ condicional.** $D(x, y) \to [0, 1]$. A entrada é o *par* (condição, saída). Essa é a diferença fundamental: $D$ precisa julgar se $y$ é consistente com $x$, não apenas se $y$ parece real.

**Gerador U-Net.** Encoder-decoder com conexões de atalho (skip connections) cruzando o gargalo. Crítico para tarefas em que entrada e saída compartilham estrutura de baixo nível (bordas, silhueta). Sem as skip connections, os detalhes de alta frequência desaparecem.

**Discriminador PatchGAN.** Em vez de gerar um único score real/falso, $D$ gera uma grade $N \times N$ onde cada célula julga um campo receptivo de ~70×70 pixels. Depois tira-se a média. Essa é uma suposição de campo aleatório de Markov: o realismo é local. Muito mais rápido para treinar, menos parâmetros, saída mais nítida.

**Função de perda.**

```math
\begin{aligned}
\text{loss}_G &= -\log D(x, G(x)) + \lambda \cdot \lVert y - G(x) \rVert_1 \\
\text{loss}_D &= -\log D(x, y) - \log(1 - D(x, G(x)))
\end{aligned}
```

O termo L1 estabiliza o treinamento e empurra $G$ em direção ao alvo conhecido. L1 produz bordas mais nítidas que L2 (medianas, não médias). $\lambda = 100$ era o padrão do Pix2Pix.

## CycleGAN — quando você não tem pares

O Pix2Pix precisa de dados pareados $(x, y)$. A CycleGAN (Zhu et al., 2017) remove esse requisito ao custo de uma perda extra: a perda de *consistência de ciclo* (cycle consistency). Dois geradores $G: X \to Y$ e $F: Y \to X$. Treine-os para que $F(G(x)) \approx x$ e $G(F(y)) \approx y$. Isso permite traduzir cavalos em zebras, verão em inverno, sem exemplos pareados.

Em 2026, a tradução imagem-para-imagem não pareada é feita principalmente via difusão (ControlNet, IP-Adapter) em vez de CycleGAN, mas a ideia de consistência de ciclo sobrevive em quase todo artigo de adaptação de domínio não pareada.

```figure
gx-patchgan
```

## Construa na prática

`code/main.py` implementa uma pequena GAN condicional em dados 1-D. A condição $c$ é um rótulo de classe (0 ou 1). A tarefa: produzir uma amostra da distribuição condicional para a classe dada.

### Passo 1: anexar a condição às entradas de G e D

```python
def G(z, c, params):
    return mlp(concat([z, one_hot(c)]), params)

def D(x, c, params):
    return mlp(concat([x, one_hot(c)]), params)
```

One-hot encoding é a forma mais simples. Modelos maiores usam embeddings aprendidos, modulação FiLM ou cross-attention.

### Passo 2: treinar condicionalmente

```python
for step in range(steps):
    x, c = sample_real_conditional()
    noise = sample_noise()
    update_D(x_real=x, x_fake=G(noise, c), c=c)
    update_G(noise, c)
```

O gerador precisa corresponder à distribuição real *para a condição dada*, não à marginal.

### Passo 3: verificar a saída por classe

```python
for c in [0, 1]:
    samples = [G(noise, c) for noise in batch]
    mean_c = mean(samples)
    assert_near(mean_c, real_mean_for_class_c)
```

## Armadilhas

- **Condição ignorada.** $G$ aprende a marginalizar, $D$ nunca penaliza porque o sinal da condição é fraco. Correção: condicione $D$ de forma mais agressiva (camada inicial, não apenas no final), use discriminador de projeção (Miyato & Koyama 2018).
- **Peso de L1 baixo demais.** $G$ deriva para saídas arbitrárias que parecem reais, não fiéis à entrada. Comece com $\lambda \approx 100$ para tarefas estilo Pix2Pix.
- **Peso de L1 alto demais.** $G$ produz saídas borradas porque L1 ainda é uma norma $L_p$. Reduza gradualmente (annealing) assim que o treinamento estabilizar.
- **Vazamento do ground-truth em $D$.** Concatene $(x, y)$ como entrada de $D$, não apenas $y$. Sem isso, $D$ não consegue verificar a consistência.
- **Colapso de modo por classe.** Cada classe pode colapsar independentemente. Execute verificações de diversidade condicionais por classe.

## Use na prática

O estado das tarefas imagem-para-imagem em 2026:

| Tarefa | Melhor abordagem |
|--------|------------------|
| Esboço → foto, mesmo domínio, dados pareados | Pix2Pix / Pix2PixHD (ainda rápido, ainda nítido) |
| Esboço → foto, não pareado | ControlNet com modelo de condicionamento Scribble |
| Segmentação semântica → foto | SPADE / GauGAN2 ou SD + ControlNet-Seg |
| Transferência de estilo | Difusão com IP-Adapter ou LoRA; métodos GAN são legado |
| Profundidade → foto | ControlNet-Depth sobre Stable Diffusion |
| Super-resolução | Real-ESRGAN (GAN), ESRGAN-Plus ou SD-Upscale (difusão) |
| Colorização | ColTran, colorizadores baseados em difusão ou Pix2Pix-color |
| Dia → noite, estações, clima | CycleGAN ou baseado em ControlNet |

O Pix2Pix continua sendo a ferramenta certa quando (a) você tem milhares de exemplos pareados, (b) a tarefa é restrita e repetível, e (c) você precisa de inferência rápida. Em tarefas genéricas de domínio aberto, a difusão vence.

## Entregue

Salve `outputs/skill-img2img-chooser.md`. A skill recebe uma descrição da tarefa, disponibilidade de dados (pareados vs não pareados, N amostras) e orçamento de latência/qualidade, e então retorna: abordagem (Pix2Pix, CycleGAN, variante do ControlNet, SDXL + IP-Adapter), requisitos de dados de treinamento, custo de inferência e protocolo de avaliação (LPIPS, FID, específico da tarefa).

## Exercícios

1. **Fácil.** Modifique `code/main.py` para adicionar uma terceira classe. Confirme que $G$ ainda mapeia o ruído de cada classe para o modo correto.
2. **Médio.** Substitua L1 por uma perda em estilo perceptual no cenário 1-D (por exemplo, um pequeno $D$ congelado atuando como extrator de features). Isso muda a nitidez da distribuição condicional?
3. **Difícil.** Esboce uma CycleGAN no cenário 1-D: duas distribuições, dois geradores, perda de ciclo. Mostre que ela aprende a mapear entre elas sem dados pareados.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| GAN Condicional | "GAN com rótulos" | G(z, c), D(x, c). Ambas as redes veem a condição. |
| Pix2Pix | "GAN imagem-para-imagem" | cGAN pareada com U-Net G e PatchGAN D + perda L1. |
| U-Net | "Encoder-decoder com skips" | Rede conv simétrica; skips preservam alta frequência. |
| PatchGAN | "Classificador de realismo local" | D gera um score por patch em vez de um score global. |
| CycleGAN | "Tradução de imagem não pareada" | Dois Gs + perda de consistência de ciclo; sem dados pareados. |
| SPADE | "GauGAN" | Normaliza ativações intermediárias com o mapa semântico; segmentação-para-imagem. |
| FiLM | "Modulação linear por feature" | Transformação afim por feature a partir da condição; condicionamento barato. |

## Nota de produção: Pix2Pix como baseline limitado por latência

Quando você tem dados pareados e uma tarefa restrita (esboço → render, mapa semântico → foto, dia → noite), a inferência em um passo do Pix2Pix supera a difusão em uma ordem de grandeza na latência. A comparação em produção costuma ser:

| Caminho | Passos | Latência típica em 512² em uma única L4 |
|---------|--------|----------------------------------------|
| Pix2Pix (forward da U-Net) | 1 | ~30 ms |
| SD-Inpaint ou SD-Img2Img | 20 | ~1.2 s |
| SDXL-Turbo Img2Img | 1-4 | ~0.15-0.35 s |
| ControlNet + base SDXL | 20-30 | ~3-5 s |

O Pix2Pix vence em throughput com batches estáticos (toda requisição consome os mesmos FLOPs). A difusão vence em qualidade e generalização. A jogada moderna costuma ser entregar um modelo destilado estilo Pix2Pix para a tarefa restrita e um fallback de difusão para entradas fora do comum.

## Leitura complementar

- [Mirza & Osindero (2014). Conditional Generative Adversarial Nets](https://arxiv.org/abs/1411.1784) — o artigo da cGAN.
- [Isola et al. (2017). Image-to-Image Translation with Conditional Adversarial Networks](https://arxiv.org/abs/1611.07004) — Pix2Pix.
- [Zhu et al. (2017). Unpaired Image-to-Image Translation using Cycle-Consistent Adversarial Networks](https://arxiv.org/abs/1703.10593) — CycleGAN.
- [Wang et al. (2018). High-Resolution Image Synthesis with Conditional GANs](https://arxiv.org/abs/1711.11585) — Pix2PixHD.
- [Park et al. (2019). Semantic Image Synthesis with Spatially-Adaptive Normalization](https://arxiv.org/abs/1903.07291) — SPADE / GauGAN.
- [Miyato & Koyama (2018). cGANs with Projection Discriminator](https://arxiv.org/abs/1802.05637) — o discriminador de projeção.
