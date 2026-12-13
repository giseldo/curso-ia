# Autoencoders & Variational Autoencoders (VAE)

> Um autoencoder comum comprime e depois reconstrói. Ele memoriza. Ele não gera. Adicione um truque — force o código a parecer Gaussiano — e você ganha um amostrador. Esse único truque, a reparametrização de $z = \mu + \sigma \cdot \epsilon$, é o motivo pelo qual todo modelo de imagem com difusão latente e flow matching que você usa em 2026 tem um VAE na entrada.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 3 · 02 (Backprop), Fase 3 · 07 (CNNs), Fase 8 · 01 (Taxonomia)
**Tempo:** ~75 minutos

## O problema

Comprima um dígito MNIST de 784 pixels em um código de 16 números e depois reconstrua. Um autoencoder comum vai gabaritar o MSE de reconstrução, mas o espaço de códigos é uma bagunça irregular. Pegue um ponto aleatório no espaço de códigos, decodifique-o e você obtém ruído. Ele não tem amostrador. É apenas um modelo de compressão disfarçado.

O que você realmente quer é: (a) o espaço de códigos seja uma distribuição limpa e suave da qual você possa amostrar — digamos, uma Gaussiana isotrópica $\mathcal{N}(0, I)$, (b) decodificar qualquer amostra produza um dígito plausível, e (c) o encoder e o decoder ainda comprimam bem. Três objetivos, uma arquitetura, uma função de perda.

O VAE de Kingma de 2013 resolve isso treinando o encoder para gerar uma *distribuição* $q(z \mid x) = \mathcal{N}(\mu(x), \sigma(x)^2)$, puxando essa distribuição em direção à priori $\mathcal{N}(0, I)$ por meio de uma penalidade KL e, em seguida, amostrando $z$ de $q(z \mid x)$ antes de decodificar. Na inferência, descarte o encoder, amostre $z \sim \mathcal{N}(0, I)$ e decodifique. A penalidade KL é o que força o espaço de códigos a ser estruturado.

Em 2026, VAEs raramente são entregues de forma isolada — eles foram superados pela difusão em qualidade bruta de imagem — mas são o encoder padrão de todo modelo de difusão latente (SD 1/2/XL/3, Flux, AudioCraft). Aprenda o VAE e você aprenderá a primeira camada invisível de todo pipeline de imagem que você usa.

## O conceito

![Autoencoder vs VAE: o truque da reparametrização](../assets/vae.svg)

**Autoencoder.** $z = \text{encoder}(x)$, $\hat{x} = \text{decoder}(z)$, perda = $\lVert x - \hat{x} \rVert^2$. Espaço de códigos sem estrutura.

**Encoder do VAE.** Produz dois vetores: $\mu(x)$ e $\log \sigma^2(x)$. Eles definem $q(z \mid x) = \mathcal{N}(\mu, \mathop{\mathrm{diag}}(\sigma^2))$.

**Truque da reparametrização.** Amostrar de $q(z \mid x)$ não é diferenciável. Reescreva a amostra como $z = \mu + \sigma \cdot \epsilon$, onde $\epsilon \sim \mathcal{N}(0, I)$. Agora $z$ é uma função determinística de $(\mu, \sigma)$ mais um ruído sem parâmetros — os gradientes fluem através de `μ` e $\sigma$.

**Função de perda.** Evidence Lower BOund (ELBO), dois termos:

```math
\begin{aligned}
\text{loss} &= \text{reconstruction} + \beta \cdot \mathrm{KL}[q(z \mid x) \,\Vert\, \mathcal{N}(0, I)] \\
&= \lVert x - \hat{x} \rVert^2 + \beta \cdot \sum_i \frac{\sigma_i^2 + \mu_i^2 - \log \sigma_i^2 - 1}{2}
\end{aligned}
```

A reconstrução empurra $\hat{x}$ na direção de $x$. A KL empurra $q(z \mid x)$ na direção da priori. Eles fazem um trade-off. $\beta$ pequeno ($<1$) = amostras mais nítidas, espaço de códigos menos Gaussiano. $\beta$ grande ($>1$) = espaço de códigos mais limpo, amostras mais borradas. O β-VAE (Higgins 2017) tornou esse ajuste famoso e deu início à pesquisa de desemaranhamento (disentanglement).

**Amostragem.** Na inferência: sorteie $z \sim \mathcal{N}(0, I)$ e passe pelo decoder. Uma única passagem forward — sem amostragem iterativa como na difusão.

```figure
vae-latent-grid
```

## Construa na prática

`code/main.py` implementa um mini VAE sem numpy nem torch. A entrada são dados sintéticos de 8 dimensões extraídos de uma mistura Gaussiana de 2 componentes em 8-D. Encoder e decoder são MLPs de uma única camada oculta. Implementamos a ativação tanh, o forward pass, a função de perda e um backward pass escrito à mão. Não é produção — é pedagogia.

### Passo 1: forward do encoder

```python
def encode(x, enc):
    h = tanh(add(matmul(enc["W1"], x), enc["b1"]))
    mu = add(matmul(enc["W_mu"], h), enc["b_mu"])
    log_sigma2 = add(matmul(enc["W_sig"], h), enc["b_sig"])
    return mu, log_sigma2
```

$\log \sigma^2$ em vez de $\sigma$ para que a saída da rede não tenha restrições (softplus de σ é uma armadilha — os gradientes morrem em $\sigma \approx 0$).

### Passo 2: reparametrizar e decodificar

```python
def reparameterize(mu, log_sigma2, rng):
    eps = [rng.gauss(0, 1) for _ in mu]
    sigma = [math.exp(0.5 * lv) for lv in log_sigma2]
    return [m + s * e for m, s, e in zip(mu, sigma, eps)]

def decode(z, dec):
    h = tanh(add(matmul(dec["W1"], z), dec["b1"]))
    return add(matmul(dec["W_out"], h), dec["b_out"])
```

### Passo 3: o ELBO

```python
def elbo(x, x_hat, mu, log_sigma2, beta=1.0):
    recon = sum((a - b) ** 2 for a, b in zip(x, x_hat))
    kl = 0.5 * sum(math.exp(lv) + m * m - lv - 1 for m, lv in zip(mu, log_sigma2))
    return recon + beta * kl, recon, kl
```

KL exata em forma fechada porque ambas as distribuições são Gaussianas. Não integre numericamente. Ainda há pessoas entregando código com estimativas de KL por Monte Carlo em 2026 — é 3x mais lento sem motivo algum.

### Passo 4: gerar

```python
def sample(dec, z_dim, rng):
    z = [rng.gauss(0, 1) for _ in range(z_dim)]
    return decode(z, dec)
```

Esse é o modelo generativo. Cinco linhas.

## Armadilhas

- **Colapso da posterior (Posterior collapse).** O termo KL leva $q(z \mid x) \to \mathcal{N}(0, I)$ tão agressivamente que $z$ não carrega nenhuma informação sobre $x$. Correção: β-annealing (comece com $\beta=0$, suba até 1), free bits, ou pule a KL em dimensões inativas.
- **Amostras borradas.** A verossimilhança Gaussiana do decoder implica reconstrução por MSE, que é ótima segundo Bayes para L2 (a média) — a média de um conjunto de dígitos plausíveis é um dígito borrado. Correção: decoder discreto (VQ-VAE, NVAE), ou usar o VAE apenas como encoder e empilhar difusão nos latentes (é isso que o Stable Diffusion faz).
- **$\beta$ grande demais, cedo demais.** Veja colapso da posterior. Comece em $\beta \approx 0.01$ e aumente gradualmente.
- **Dimensão latente pequena demais.** 16-D funciona para MNIST, 256-D para ImageNet 256², 2048-D para ImageNet 1024². O VAE do Stable Diffusion comprime 512×512×3 → 64×64×4 (redução de 8x por lado, 64x na área espacial; os canais vão de 3 para 4, então cerca de 48x menos valores no total).

## Use na prática

A stack de VAE em 2026:

| Situação | Escolha |
|----------|---------|
| Encoder latente de imagem para difusão | VAE do Stable Diffusion (`sd-vae-ft-ema`) ou VAE do Flux |
| Encoder latente de áudio | Encodec (Meta), SoundStream ou DAC (Descript) |
| Latentes de vídeo | Patches espaço-temporais do Sora, Latte VAE, WAN VAE |
| Aprendizado de representações desemaranhadas | β-VAE, FactorVAE, TCVAE |
| Latentes discretos (para modelagem com transformer) | VQ-VAE, RVQ (ResidualVQ) |
| Latentes contínuos para geração | VAE simples e depois condicione um modelo de flow/difusão nesse espaço latente |

Um modelo de difusão latente é um VAE com um modelo de difusão vivendo entre o encoder e o decoder. O VAE faz a compressão grosseira, o modelo de difusão faz o trabalho pesado. Mesmo padrão para vídeo (VAE + DiT de difusão de vídeo) e áudio (Encodec + transformer do MusicGen).

## Entregue

Salve `outputs/skill-vae-trainer.md`.

A skill recebe: perfil do dataset + alvo de dimensão latente + uso posterior (reconstrução, amostragem ou entrada para difusão latente) e retorna: escolha de arquitetura (plain/β/VQ/RVQ), cronograma de β, dimensão latente, verossimilhança do decoder (Gaussiana vs categórica) e plano de avaliação (MSE de reconstrução, KL por dimensão, distância de Fréchet entre $q(z \mid x)$ e $\mathcal{N}(0, I)$).

## Exercícios

1. **Fácil.** Altere $\beta$ em `code/main.py` para `0.01`, `0.1`, `1.0`, `5.0`. Registre o MSE de reconstrução final e a KL. Qual $\beta$ é Pareto-ótimo para os seus dados sintéticos?
2. **Médio.** Substitua a verossimilhança Gaussiana do decoder por uma verossimilhança de Bernoulli (perda de entropia cruzada). Compare a qualidade das amostras em uma versão binarizada dos mesmos dados sintéticos.
3. **Difícil.** Estenda `code/main.py` para um mini VQ-VAE: substitua o $z$ contínuo por uma busca de vizinho mais próximo em um codebook de K=32 entradas. Compare o MSE de reconstrução e relate quantas entradas do codebook são usadas (o colapso de codebook é real).

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Autoencoder | Rede encode-decode | $x \to z \to \hat{x}$, aprende MSE. Não é generativo. |
| VAE | AE com um amostrador | O encoder gera uma distribuição; a penalidade KL molda o espaço de códigos. |
| ELBO | Evidence lower bound | $\log p(x) \ge \text{recon} - \mathrm{KL}[q(z \mid x) \Vert p(z)]$; justo quando $q = p(z \mid x)$. |
| Reparametrização | $z = \mu + \sigma \cdot \epsilon$ | Reescreve o nó estocástico como determinístico + ruído puro. Permite backprop através da amostragem. |
| Priori (Prior) | $p(z)$ | Distribuição-alvo para o latente, tipicamente $\mathcal{N}(0, I)$. |
| Colapso da posterior | "O termo KL venceu" | O encoder ignora $x$ e gera a priori; o decoder precisa alucinar. |
| β-VAE | Peso de KL ajustável | $\text{loss} = \text{recon} + \beta \cdot \mathrm{KL}$. $\beta$ maior = mais desemaranhado, porém mais borrado. |
| VQ-VAE | Latente discreto | Substitui $z$ contínuo pelo vetor mais próximo no codebook; habilita modelagem com transformer. |

## Nota de produção: o VAE é o caminho mais quente em um servidor de difusão

Em um pipeline de Stable Diffusion / Flux / SD3, o VAE é chamado duas vezes por requisição — uma para codificar (se estiver fazendo img2img / inpainting) e outra para decodificar. Em 1024², a passagem do decoder é frequentemente o maior pico único de memória de ativação de todo o pipeline, porque ele faz upsampling de latentes `128×128×16` de volta para `1024×1024×3`. Duas consequências práticas:

- **Fatie ou faça tiling na decodificação.** O `diffusers` expõe `pipe.vae.enable_slicing()` e `pipe.vae.enable_tiling()`. O tiling troca um pequeno artefato de emenda por memória $O(\text{tile}^2)$ em vez de $O(H \cdot W)$. Essencial para 1024²+ em GPUs de consumidor.
- **Decoder em bf16, aritmética fp32 para o redimensionamento final.** O VAE do SD 1.x foi lançado em fp32 e *produz NaNs silenciosamente* quando convertido para fp16 em 1024²+. O SDXL disponibiliza `madebyollin/sdxl-vae-fp16-fix` — prefira sempre a variante fp16-fix ou use bf16.

## Leitura complementar

- [Kingma & Welling (2013). Auto-Encoding Variational Bayes](https://arxiv.org/abs/1312.6114) — o artigo do VAE.
- [Higgins et al. (2017). β-VAE: Learning Basic Visual Concepts with a Constrained Variational Framework](https://openreview.net/forum?id=Sy2fzU9gl) — β-VAE desemaranhado.
- [van den Oord et al. (2017). Neural Discrete Representation Learning](https://arxiv.org/abs/1711.00937) — VQ-VAE.
- [Vahdat & Kautz (2021). NVAE: A Deep Hierarchical Variational Autoencoder](https://arxiv.org/abs/2007.03898) — VAE de imagem estado da arte.
- [Rombach et al. (2022). High-Resolution Image Synthesis with Latent Diffusion Models](https://arxiv.org/abs/2112.10752) — Stable Diffusion; VAE como encoder.
- [Défossez et al. (2022). High Fidelity Neural Audio Compression](https://arxiv.org/abs/2210.13438) — Encodec, o padrão de VAE para áudio.
