# Modelos de Difusão — DDPM do Zero

> Ho, Jain, Abbeel (2020) deram à área uma receita que ela não conseguiu largar. Destrua os dados com ruído ao longo de mil pequenos passos. Treine uma rede neural para prever o ruído. Reverta o processo na inferência. Hoje todo modelo mainstream de imagem, vídeo, 3D e música roda nesse loop, possivelmente com flow matching ou truques de consistência por cima.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 3 · 02 (Backprop), Fase 8 · 02 (VAE)
**Tempo:** ~75 minutos

## O problema

Você quer um amostrador para $p_{\text{data}}(x)$. GANs jogam um jogo minimax que frequentemente diverge. VAEs produzem amostras borradas a partir de um decoder Gaussiano. O que você realmente quer é um objetivo de treinamento que seja (a) uma única função de perda estável (sem ponto de sela, sem minimax), (b) um limite inferior para $\log p(x)$ (para que você tenha verossimilhanças), e (c) amostras que igualem a qualidade SOTA.

Sohl-Dickstein et al. (2015) tinham uma resposta teórica: defina uma cadeia de Markov $q(x_t \mid x_{t-1})$ que adiciona ruído Gaussiano gradualmente, e treine uma cadeia reversa $p_\theta(x_{t-1} \mid x_t)$ para remover o ruído. Ho, Jain, Abbeel (2020) mostraram que a função de perda podia ser simplificada para uma linha — prever o ruído — e limparam a matemática. Em 2020 isso era uma curiosidade. Em 2021 produziu amostras estado da arte. Em 2022 virou o Stable Diffusion. Em 2026 é o substrato.

## O conceito

![DDPM: ruído forward, denoising reverso](../assets/ddpm.svg)

**Processo forward $q$.** Adicione ruído Gaussiano em $T$ pequenos passos. A forma fechada — o motivo pelo qual a matemática é tratável — é que o passo acumulado também é Gaussiano:

```math
q(x_t \mid x_0) = \mathcal{N}\left( \sqrt{\bar{\alpha}_t} \cdot x_0, (1 - \bar{\alpha}_t) \cdot I \right)
```

onde $\bar\alpha_t = \prod_{s=1}^{t} (1 - \beta_s)$ para um cronograma (schedule) de $\beta_t$. Escolha $\beta_t$ de 1e-4 a 0.02 linearmente ao longo de $T=1000$ passos e $x_T$ será aproximadamente $\mathcal{N}(0, I)$.

**Processo reverso $p_\theta$.** Aprenda uma rede neural $\epsilon_\theta(x_t, t)$ que prevê o ruído que foi adicionado. Dado $x_t$, remova o ruído por:

```math
x_{t-1} = \frac{1}{\sqrt{\alpha_t}} \cdot \left( x_t - \frac{\beta_t}{\sqrt{1 - \bar{\alpha}_t}} \cdot \epsilon_\theta(x_t, t) \right) + \sigma_t \cdot z
```

onde $\sigma_t$ é $\sqrt{\beta_t}$ ou uma variância aprendida. A expressão é feia, mas é apenas álgebra — resolver para $x_{t-1}$ dada a posterior $q(x_{t-1} \mid x_t, x_0)$ e substituir $x_0$ pela sua estimativa prevista a partir do ruído.

**Função de perda.**

```math
L_{\text{simple}} = \mathbb{E}_{x_0, t, \epsilon} \left[ \left\lVert \epsilon - \epsilon_\theta\left( \sqrt{\bar{\alpha}_t} \cdot x_0 + \sqrt{1 - \bar{\alpha}_t} \cdot \epsilon, t \right) \right\rVert^2 \right]
```

Amostre $x_0$ dos dados, escolha um $t$ aleatório, amostre $\epsilon \sim \mathcal{N}(0, I)$, calcule o $x_t$ ruidoso de uma vez pela forma fechada e faça regressão no ruído. Uma única perda, sem minimax, sem KL, sem truques de reparametrização.

**Amostragem.** Comece com $x_T \sim \mathcal{N}(0, I)$. Itere o passo reverso de $t = T$ até 1. Pronto.

## Por que funciona

Três intuições:

1. **Remover ruído é fácil; gerar é difícil.** Em $t=T$, os dados são ruído puro — a rede precisa resolver um problema trivial. Em $t=0$, a rede só precisa limpar alguns pixels. Em $t$ intermediários, o problema é difícil, mas a rede tem muitos gradientes fluindo pelos mesmos pesos a partir de todos os níveis de ruído.

2. **Score matching disfarçado.** Vincent (2011) provou que prever o ruído é equivalente a estimar $\nabla_x \log q(x_t \mid x_0)$, o *score*. A SDE reversa usa esse score para subir o gradiente da densidade — um passeio aleatório guiado em direção a regiões de alta probabilidade.

3. **O ELBO se reduz a um MSE simples.** O limite inferior variacional completo tem um termo KL por passo de tempo. Com a parametrização do DDPM, esses termos KL se simplificam para MSE na previsão de ruído com coeficientes específicos; Ho removeu os coeficientes (chamando de perda "simple") e a qualidade *melhorou*.

```figure
diffusion-denoise
```

## Construa na prática

`code/main.py` implementa um DDPM 1-D. Os dados são uma mistura de dois modos. A "rede" é uma pequena MLP que recebe $(x_t, t)$ e gera o ruído previsto. O treinamento é a perda de uma linha. A amostragem itera a cadeia reversa.

### Passo 1: o cronograma forward (forma fechada)

```python
betas = [1e-4 + (0.02 - 1e-4) * t / (T - 1) for t in range(T)]
alphas = [1 - b for b in betas]
alpha_bars = []
cum = 1.0
for a in alphas:
    cum *= a
    alpha_bars.append(cum)
```

### Passo 2: amostrar `x_t` de uma vez

```python
def forward_sample(x0, t, alpha_bars, rng):
    a_bar = alpha_bars[t]
    eps = rng.gauss(0, 1)
    x_t = math.sqrt(a_bar) * x0 + math.sqrt(1 - a_bar) * eps
    return x_t, eps
```

### Passo 3: um passo de treinamento

```python
def train_step(x0, model, alpha_bars, rng):
    t = rng.randrange(T)
    x_t, eps = forward_sample(x0, t, alpha_bars, rng)
    eps_hat = model_forward(model, x_t, t)
    loss = (eps - eps_hat) ** 2
    return loss, gradient_step(model, ...)
```

### Passo 4: amostragem reversa

```python
def sample(model, alpha_bars, T, rng):
    x = rng.gauss(0, 1)
    for t in range(T - 1, -1, -1):
        eps_hat = model_forward(model, x, t)
        beta_t = 1 - alphas[t]
        x = (x - beta_t / math.sqrt(1 - alpha_bars[t]) * eps_hat) / math.sqrt(alphas[t])
        if t > 0:
            x += math.sqrt(beta_t) * rng.gauss(0, 1)
    return x
```

Para um problema 1-D com 40 passos de tempo e uma MLP de 24 unidades, isso aprende a mistura de dois modos em ~200 épocas.

## Condicionamento no tempo

A rede precisa saber de qual passo de tempo ela está removendo o ruído. Duas opções padrão:

- **Embedding sinusoidal.** Como o encoding posicional do Transformer. $\text{embed}(t) = [\sin(t/\omega_0), \cos(t/\omega_0), \sin(t/\omega_1), \ldots]$. Passe por uma MLP e faça broadcast na rede.
- **Condicionamento FiLM / group-norm.** Projete o embedding para escala/viés por canal (FiLM) em cada bloco.

Nosso código didático usa sinusoidal → concatenação. U-Nets de produção usam FiLM.

## Armadilhas

- **O cronograma importa muito.** $\beta$ linear é o padrão do DDPM, mas o cronograma cosseno (Nichol & Dhariwal, 2021) dá melhor FID para a mesma computação. Troque o cronograma se a qualidade estagnar.
- **Embedding de timestep é frágil.** Passar $t$ bruto como float funciona no 1-D didático, mas falha em imagens; sempre use um embedding adequado.
- **V-prediction vs ε-prediction.** Para regimes extremos ($t$ muito pequeno ou muito grande), $\epsilon$ tem baixa relação sinal-ruído. V-prediction ($v = \alpha \cdot \epsilon - \sigma \cdot x$) é mais estável; SDXL, SD3 e Flux usam isso.
- **Classifier-free guidance.** Na inferência, calcule tanto o $\epsilon$ condicional quanto o incondicional, e então $\epsilon_{\text{cfg}} = (1 + w) \cdot \epsilon_{\text{cond}} - w \cdot \epsilon_{\text{uncond}}$ com $w \approx 3\text{-}7$. Coberto na Lição 08.
- **1000 passos é muita coisa.** Produção usa DDIM (20-50 passos), DPM-Solver (10-20 passos) ou destilação (1-4 passos). Veja a Lição 12.

## Use na prática

| Papel | Stack típica em 2026 |
|-------|----------------------|
| Difusão de imagem no espaço de pixels (pequena, didática) | DDPM + U-Net |
| Difusão latente de imagem | Encoder VAE + U-Net ou DiT (Lição 07) |
| Difusão latente de vídeo | DiT espaço-temporal (Sora, Veo, WAN) |
| Difusão latente de áudio | Encodec + transformer de difusão |
| Ciência (moléculas, proteínas, física) | Difusão equivariante (EDM, RFdiffusion, AlphaFold3) |

Difusão é o backbone generativo universal. Flow matching (Lição 13) é o concorrente de 2024-2026 que geralmente vence em velocidade de inferência para a mesma qualidade.

## Entregue

Salve `outputs/skill-diffusion-trainer.md`. A skill recebe um dataset + orçamento de computação e retorna: cronograma (linear/cosseno/sigmoide), alvo de previsão (ε/v/x), número de passos, escala de guidance, família do amostrador e um protocolo de avaliação.

## Exercícios

1. **Fácil.** Altere T de 40 para 10 em `code/main.py`. Como a qualidade da amostra (histograma visual das saídas) se degrada? Em qual T a estrutura de dois modos colapsa?
2. **Médio.** Mude de ε-prediction para v-prediction. Derive novamente o passo reverso. Compare a qualidade final das amostras.
3. **Difícil.** Adicione classifier-free guidance. Condicione em um rótulo de classe $c \in \lbrace 0, 1 \rbrace$, descarte-o 10% do tempo durante o treinamento e, na amostragem, use $\epsilon = (1+w) \cdot \epsilon_{\text{cond}} - w \cdot \epsilon_{\text{uncond}}$. Meça a taxa de acerto do modo condicional em $w = 0, 1, 3, 7$.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Processo forward | "Adicionar ruído" | Cadeia de Markov fixa $q(x_t \mid x_{t-1})$ que destrói os dados. |
| Processo reverso | "Denoising" | Cadeia aprendida $p_\theta(x_{t-1} \mid x_t)$ que reconstrói os dados. |
| Cronograma β | "A escada de ruído" | Variância por passo; linear, cosseno ou sigmoide. |
| α̅ | "Alpha bar" | Produto acumulado $\prod (1 - \beta)$; fornece $x_t$ em forma fechada a partir de $x_0$. |
| Simple loss | "MSE no ruído" | $\lVert \epsilon - \epsilon_\theta(x_t, t) \rVert^2$; todas as derivações variacionais colapsam para isso. |
| ε-prediction | "Prever ruído" | A saída é o ruído adicionado; DDPM padrão. |
| V-prediction | "Prever velocidade" | A saída é $\alpha \cdot \epsilon - \sigma \cdot x$; melhor condicionamento ao longo de $t$. |
| DDPM | "O artigo" | Ho et al. 2020; β linear, 1000 passos, U-Net. |
| DDIM | "Amostrador determinístico" | Amostrador não-Markoviano, 20-50 passos, mesmo objetivo de treinamento. |
| Classifier-free guidance | "CFG" | Mistura previsões de ruído condicionais e incondicionais para amplificar o condicionamento. |

## Nota de produção: inferência de difusão é um problema de contagem de passos

O artigo do DDPM executa T=1000 passos reversos. Ninguém entrega isso em produção. Toda stack de inferência real escolhe uma de três estratégias — e cada uma mapeia diretamente para a pergunta de produção "de onde vem a latência":

1. **Amostrador mais rápido, mesmo modelo.** DDIM (20-50 passos), DPM-Solver++ (10-20), UniPC (8-16). Substituição direta do loop reverso; os pesos treinados $\epsilon_\theta$ ficam intactos. Reduz a latência em 20-50×.
2. **Destilação.** Treina um aluno para igualar o professor em menos passos: Progressive Distillation (2 → 1), Consistency Models (arbitrário → 1-4), LCM, SDXL-Turbo, SD3-Turbo. Reduz a latência em outros 5-10×, exige retreinamento.
3. **Cache e compilação.** `torch.compile(unet, mode="reduce-overhead")`, backends de difusão do TensorRT-LLM, atenção `xformers`/SDPA, pesos em bf16. Reduz a latência por passo em ~2×. Empilha com (1) e (2).

Para um servidor de difusão em produção, a conversa sobre orçamento é a mesma que a literatura de produção descreve para LLMs: a latência é `num_steps × step_cost + VAE_decode`, e o throughput é `batch_size × (num_steps × step_cost)^-1`. O TTFT é pequeno (um passo); o equivalente ao TPOT é o tempo total de resposta, porque a geração de imagem é "tudo de uma vez" na perspectiva do usuário.

## Leitura complementar

- [Sohl-Dickstein et al. (2015). Deep Unsupervised Learning using Nonequilibrium Thermodynamics](https://arxiv.org/abs/1503.03585) — o artigo de difusão, à frente de seu tempo.
- [Ho, Jain, Abbeel (2020). Denoising Diffusion Probabilistic Models](https://arxiv.org/abs/2006.11239) — DDPM.
- [Song, Meng, Ermon (2021). Denoising Diffusion Implicit Models](https://arxiv.org/abs/2010.02502) — DDIM, menos passos.
- [Nichol & Dhariwal (2021). Improved DDPM](https://arxiv.org/abs/2102.09672) — cronograma cosseno, variância aprendida.
- [Dhariwal & Nichol (2021). Diffusion Models Beat GANs on Image Synthesis](https://arxiv.org/abs/2105.05233) — classifier guidance.
- [Ho & Salimans (2022). Classifier-Free Diffusion Guidance](https://arxiv.org/abs/2207.12598) — CFG.
- [Karras et al. (2022). Elucidating the Design Space of Diffusion-Based Generative Models (EDM)](https://arxiv.org/abs/2206.00364) — notação unificada, receita mais limpa.
