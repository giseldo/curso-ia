# Flow Matching & Rectified Flows

> Modelos de difusão levam 20-50 passos de amostragem porque percorrem um caminho curvo do ruído até os dados. Flow matching (Lipman et al., 2023) e rectified flow (Liu et al., 2022) treinaram caminhos retos. Caminhos mais retos significam menos passos, o que significa inferência mais rápida. Stable Diffusion 3, Flux.1 e AudioCraft 2 migraram todos para flow matching em 2024.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 8 · 06 (DDPM), Fase 1 · Cálculo
**Tempo:** ~45 minutos

## O problema

O processo reverso do DDPM é um passeio estocástico de 1000 passos de $\mathcal{N}(0, I)$ de volta à distribuição dos dados. O DDIM colapsou isso para 20-50 passos determinísticos. Você quer menos passos — idealmente um. O bloqueio é que a EDO que resolve o processo reverso é rígida; o caminho é curvo.

Se você pudesse treinar o modelo de modo que o caminho do ruído até os dados fosse uma *linha reta*, um único passo de Euler de $t=1$ até $t=0$ funcionaria. O flow matching constrói isso diretamente: defina uma interpolação em linha reta de $x_1 \sim \mathcal{N}(0, I)$ até $x_0 \sim \text{data}$, treine um campo vetorial $v_\theta(x, t)$ para corresponder à sua derivada temporal e integre na inferência.

O Rectified flow (Liu 2022) vai além: endireita iterativamente os caminhos com um procedimento de reflow que produz uma EDO progressivamente mais próxima de linear. Após duas iterações de reflow, um amostrador de 2 passos iguala a qualidade de um DDPM de 50 passos.

## O conceito

![Flow matching: interpolação em linha reta entre ruído e dados](../assets/flow-matching.svg)

### Fluxo em linha reta

Defina:

```math
x_t = t \cdot x_1 + (1 - t) \cdot x_0, \quad t \in [0, 1]
```

onde $x_0 \sim \text{data}$ e $x_1 \sim \mathcal{N}(0, I)$. A derivada temporal ao longo dessa linha reta é constante:

```math
\frac{dx_t}{dt} = x_1 - x_0
```

Defina um campo vetorial neural $v_\theta(x_t, t)$ e treine-o para corresponder a essa derivada:

```math
L = \mathbb{E}_{x_0, x_1, t} \left\lVert v_\theta(x_t, t) - (x_1 - x_0) \right\rVert^2
```

Essa é a perda de **flow matching condicional** (Lipman 2023). O treinamento é livre de simulação: você nunca desenrola a EDO. Apenas amostre $(x_0, x_1, t)$ e faça regressão.

### Amostragem

Na inferência, integre o campo vetorial aprendido *para trás* no tempo:

```math
x_{t-\Delta t} = x_t - \Delta t \cdot v_\theta(x_t, t)
```

Comece em $x_1 \sim \mathcal{N}(0, I)$, dê passos de Euler até $t=0$.

### Rectified flow (Liu 2022)

O fluxo em linha reta funciona, mas os caminhos aprendidos *não são realmente retos* — eles se curvam porque muitos $x_0$ podem mapear para o mesmo $x_1$. O passo de reflow do rectified flow:

1. Treine o modelo de fluxo $v_1$ com pareamentos aleatórios.
2. Amostre N pares $(x_1, x_0)$ integrando $v_1$ de $x_1$ até seu $x_0$ de chegada.
3. Treine $v_2$ nesses exemplos pareados. Como os pares agora estão "casados pela EDO", o interpolante em linha reta entre eles é genuinamente mais plano.
4. Repita.

Na prática, 2 iterações de reflow levam você a algo quase linear, permitindo inferência em 2-4 passos. SDXL-Turbo, SD3-Turbo e LCM são todos modelos destilados a partir de flow matching.

### Por que isso venceu para imagens em 2024

Três razões:

1. **Treinamento livre de simulação** — sem desenrolar EDO durante o treinamento, trivial de implementar.
2. **Melhor geometria da perda** — caminhos retos têm relação sinal-ruído consistente, enquanto a perda ε do DDPM tem SNR ruim nas extremidades do cronograma.
3. **Inferência mais rápida** — 4-8 passos na qualidade do SDXL-Turbo; 1 passo com destilação por consistência.

## Flow matching vs DDPM — a conexão exata

Flow matching com um caminho condicional Gaussiano é difusão *com um cronograma de ruído específico*. Escolha o cronograma $x_t = \alpha(t) x_0 + \sigma(t) x_1$ e o flow matching recupera a difusão reformulada por Stratonovich com $v = \alpha' \cdot x_0 - \sigma' \cdot x_1$. Os dois são algebricamente equivalentes para caminhos Gaussianos.

O que o flow matching acrescentou: a *clareza* do alvo (uma velocidade simples), uma perda mais limpa e a licença para experimentar interpolantes não Gaussianos.

```figure
normalizing-flow
```

## Construa na prática

`code/main.py` implementa flow matching 1-D em uma mistura de duas Gaussianas. O campo vetorial $v_\theta(x, t)$ é uma pequena MLP treinada com o alvo em linha reta. Na inferência, integre 1, 2, 4 e 20 passos de Euler e compare a qualidade das amostras.

### Passo 1: perda de treinamento

```python
def train_step(x0, net, rng, lr):
    x1 = rng.gauss(0, 1)
    t = rng.random()
    x_t = t * x1 + (1 - t) * x0
    target = x1 - x0
    pred = net_forward(x_t, t)
    loss = (pred - target) ** 2
    # backprop + atualização
```

### Passo 2: inferência em múltiplos passos

```python
def sample(net, num_steps):
    x = rng.gauss(0, 1)
    for i in range(num_steps):
        t = 1.0 - i / num_steps
        dt = 1.0 / num_steps
        x -= dt * net_forward(x, t)
    return x
```

### Passo 3: comparar contagens de passos

Espere que o amostrador de 4 passos já iguale a qualidade do de 20 passos — um grande avanço para latência.

## Armadilhas

- **Parametrização do tempo.** Flow matching usa $t \in [0, 1]$ com $t=0$ nos dados e $t=1$ no ruído. DDPM usa $t \in [0, T]$ com $t=0$ nos dados e $t=T$ no ruído. Mesma direção, escala diferente. Artigos erram isso constantemente.
- **Escolha do cronograma.** A linha reta do rectified flow é "o" cronograma de flow matching, mas você pode usar amostragem de $t$ por cosseno ou logit-normal (o SD3 faz isso) para melhor cobertura de escalas.
- **Custo do reflow.** Gerar o dataset pareado para reflow é uma passagem completa de inferência por amostra. Só faça reflow quando você realmente precisar de inferência em 1-2 passos.
- **Classifier-free guidance ainda se aplica.** Apenas troque $\epsilon$ por $v$ na combinação linear: $v_{\text{cfg}} = (1+w) v_{\text{cond}} - w v_{\text{uncond}}$.

## Use na prática

| Caso de uso | Stack em 2026 |
|-------------|---------------|
| Text-to-image, melhor qualidade | Flow matching: SD3, Flux.1-dev |
| Text-to-image, 1-4 passos | Flow matching destilado: Flux.1-schnell, SD3-Turbo, SDXL-Turbo |
| Inferência em tempo real | Destilação por consistência a partir de uma base flow-matched (LCM, PCM) |
| Geração de áudio | Flow matching: Stable Audio 2.5, AudioCraft 2 |
| Geração de vídeo | Flow matching misturado com difusão (Sora, Veo, Stable Video) |
| Ciência / física (trajetórias de partículas, moléculas) | Flow matching + campo vetorial equivariante |

Sempre que um artigo disser "mais rápido que difusão" em 2025-2026, quase sempre é flow matching + destilação.

## Entregue

Salve `outputs/skill-fm-tuner.md`. A skill recebe uma especificação de modelo estilo difusão e a converte em uma configuração de treinamento de flow matching: escolha de cronograma, distribuição de amostragem de tempo (uniforme / logit-normal), otimizador, plano de reflow, contagem-alvo de passos e protocolo de avaliação.

## Exercícios

1. **Fácil.** Execute `code/main.py` e compare o MSE de 1 passo vs 20 passos em relação à distribuição real dos dados.
2. **Médio.** Mude da amostragem uniforme de $t$ para logit-normal (concentra a amostragem no meio de $t$). A qualidade do modelo melhora?
3. **Difícil.** Implemente uma iteração de reflow: gere pares $(x_0, x_1)$ integrando o primeiro modelo, treine um segundo modelo nos pares e compare a qualidade das amostras em 1 passo.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Flow matching | "Difusão em linha reta" | Treina $v_\theta(x, t)$ para corresponder a $x_1 - x_0$ ao longo de um interpolante. |
| Rectified flow | "Reflow" | Procedimento iterativo que endireita fluxos aprendidos. |
| Campo de velocidade | "v_θ" | Saída do modelo — a direção para mover $x_t$. |
| Interpolante em linha reta | "O caminho" | $x_t = (1-t) \cdot x_0 + t \cdot x_1$; derivada-alvo trivial. |
| Amostrador de Euler | "Solver de EDO de 1ª ordem" | Integrador mais simples; funciona bem quando os caminhos são retos. |
| t Logit-normal | "Amostragem do SD3" | Concentra a amostragem de $t$ em direção aos valores médios onde os gradientes são mais fortes. |
| Destilação por consistência | "Amostrador de 1 passo" | Treina um aluno para mapear qualquer $x_t$ diretamente para $x_0$. |
| CFG com velocidade | "v-CFG" | $v_{\text{cfg}} = (1+w) v_{\text{cond}} - w v_{\text{uncond}}$; mesmo truque, nova variável. |

## Nota de produção: Flux.1-schnell é flow matching no seu estado mais rápido

A vitória em produção do flow matching é o Flux.1-schnell — um DiT treinado com flow matching destilado para 1-4 passos de inferência mantendo qualidade de nível Flux-dev. O notebook "Run Flux on an 8GB machine" de Niels é a receita de implantação de referência: encode T5 + CLIP, denoising com MMDiT quantizado (em 4 passos para schnell vs 50 para dev), decode com VAE. A contabilidade de custos:

| Variante | Passos | Latência em 1024² na L4 | FLOPs totais (relativo) |
|----------|--------|-------------------------|-------------------------|
| Flux.1-dev (bruto) | 50 | ~15 s | 1.0× |
| Flux.1-schnell | 4 | ~1.2 s | 0.08× (12× mais rápido) |
| SDXL-base | 30 | ~4 s | 0.25× |
| SDXL-Lightning 2-step | 2 | ~0.3 s | 0.03× |

A regra de produção: **base flow-matched + destilação = o padrão de 2026 para text-to-image rápido.** Todo grande fornecedor entrega essa combinação: SD3-Turbo (SD3 + flow + destilação), Flux-schnell (Flux-dev + endireitamento por rectified-flow), CogView-4-Flash. Bases puras de difusão existem apenas para checkpoints legados.

## Leitura complementar

- [Liu, Gong, Liu (2022). Flow Straight and Fast: Learning to Generate and Transfer Data with Rectified Flow](https://arxiv.org/abs/2209.03003) — rectified flow.
- [Lipman et al. (2023). Flow Matching for Generative Modeling](https://arxiv.org/abs/2210.02747) — flow matching.
- [Esser et al. (2024). Scaling Rectified Flow Transformers for High-Resolution Image Synthesis](https://arxiv.org/abs/2403.03206) — SD3, rectified flow em escala.
- [Albergo, Vanden-Eijnden (2023). Stochastic Interpolants](https://arxiv.org/abs/2303.08797) — arcabouço geral que cobre FM + difusão.
- [Song et al. (2023). Consistency Models](https://arxiv.org/abs/2303.01469) — destilação em 1 passo de difusão / fluxo.
- [Sauer et al. (2023). Adversarial Diffusion Distillation (SDXL-Turbo)](https://arxiv.org/abs/2311.17042) — variante turbo.
- [Black Forest Labs (2024). Flux.1 models](https://blackforestlabs.ai/announcing-black-forest-labs/) — flow matching em produção.
