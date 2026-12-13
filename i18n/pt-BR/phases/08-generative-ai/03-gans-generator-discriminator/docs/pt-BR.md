# GANs — Gerador vs Discriminador

> O truque de Goodfellow em 2014 foi pular a densidade completamente. Duas redes. Uma cria falsificações. Outra as pega. Elas lutam até que as falsificações fiquem indistinguíveis do real. Não deveria funcionar. Muitas vezes não funciona. Quando funciona, as amostras continuam sendo as mais nítidas da literatura para domínios restritos.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 3 · 02 (Backprop), Fase 3 · 08 (Otimizadores), Fase 8 · 02 (VAE)
**Tempo:** ~75 minutos

## O problema

VAEs produzem amostras borradas porque sua perda MSE no decoder é ótima segundo Bayes para a imagem *média* — e a média de muitos dígitos plausíveis é um dígito borrado. Você quer uma função de perda que recompense a *plausibilidade*, não a proximidade pixel a pixel de um único alvo. Não existe fórmula fechada para plausibilidade. Você precisa aprendê-la.

A ideia de Goodfellow: treinar um classificador $D(x)$ para distinguir imagens reais de falsas. Treinar um gerador $G(z)$ para enganar $D$. O sinal de perda para $G$ é o que quer que $D$ ache atualmente que faz algo parecer real. Esse sinal se atualiza conforme $G$ melhora, perseguindo um alvo móvel. Se ambas as redes convergirem, $G$ aprendeu a distribuição dos dados sem nunca escrever `log p(x)`.

Isso é treinamento adversarial. A matemática é um jogo minimax:

```math
\min_G \max_D \; \mathbb{E}_{\text{real}}[\log D(x)] + \mathbb{E}_{\text{fake}}[\log(1 - D(G(z)))]
```

Em 2026, GANs não são mais o gerador SOTA (difusão e flow matching tomaram essa coroa). Mas StyleGAN 2/3 continuam sendo os modelos de rostos mais nítidos já lançados, discriminadores de GAN são usados como *perdas perceptuais* no treinamento de difusão, e o treinamento adversarial alimenta as destilações rápidas de 1 passo (SDXL-Turbo, SD3-Turbo, LCM) que permitem entregar difusão em tempo real.

## O conceito

![Treinamento de GAN: gerador e discriminador em minimax](../assets/gan.svg)

**Gerador $G(z)$.** Mapeia um vetor de ruído $z \sim \mathcal{N}(0, I)$ para uma amostra $\hat{x}$. Uma rede em formato de decoder (densa ou convolução transposta).

**Discriminador $D(x)$.** Mapeia uma amostra para uma probabilidade (ou score) escalar. Real → 1, falso → 0.

**Função de perda.** Duas atualizações alternadas:

- **Treinar $D$:** $\text{loss}_D = -[ \log D(x) + \log(1 - D(G(z))) ]$. Entropia cruzada binária com real=1, falso=0.
- **Treinar $G$:** $\text{loss}_G = -\log D(G(z))$. Esta é a forma *não saturante* que Goodfellow usou (a original $\log(1 - D(G(z)))$ satura e mata os gradientes quando $D$ está confiante).

**Loop de treinamento.** Um passo de $D$, um passo de $G$. Repita.

**Por que funciona.** Se $G$ corresponder perfeitamente a $p_{\text{data}}$, então $D$ não consegue fazer melhor que o acaso e retorna 0.5 em todo lugar; $G$ não recebe mais gradiente. Equilíbrio.

**Por que quebra.** Colapso de modo ($G$ encontra um modo que $D$ não consegue classificar e o fabrica para sempre), gradiente evanescente ($D$ aprende rápido demais e $\log D$ satura), instabilidade de treinamento (taxas de aprendizado, tamanhos de batch, qualquer coisa).

## Variantes que fizeram as GANs funcionarem

| Ano | Inovação | Correção |
|-----|----------|----------|
| 2015 | DCGAN | Conv/deconv, batch norm, LeakyReLU — a primeira arquitetura estável. |
| 2017 | WGAN, WGAN-GP | Substitui BCE pela distância de Wasserstein + penalidade de gradiente. Corrige gradiente evanescente. |
| 2017 | Spectral normalization | Limita por Lipschitz o discriminador. Ainda usada em discriminadores de 2026. |
| 2018 | Progressive GAN | Treina em baixa resolução primeiro, adiciona camadas. Primeiros resultados em megapixel. |
| 2019 | StyleGAN / StyleGAN2 | Rede de mapeamento + normalização de instância adaptativa. Estado da arte para fotorrealismo em domínios fixos. |
| 2021 | StyleGAN3 | Sem aliasing, equivariante à translação — ainda o padrão ouro para rostos em 2026. |
| 2022 | StyleGAN-XL | Condicional, consciente de classe, escala maior. |
| 2024 | R3GAN | Reformula com regularização mais forte; funciona em 1024² sem truques. |

```figure
gan-minimax
```

## Construa na prática

`code/main.py` treina uma pequena GAN em dados 1-D: uma mistura de duas Gaussianas. Gerador e discriminador são MLPs de uma única camada oculta. Implementamos forward, backward e o loop minimax à mão. O objetivo é ver os dois principais modos de falha (colapso de modo + gradiente evanescente) enquanto acontecem.

### Passo 1: perda não saturante

A perda clássica de Goodfellow $\log(1 - D(G(z)))$ vai para 0 quando D classifica a falsificação de G como falsa com alta confiança. Nesse ponto, o gradiente para G é basicamente zero — G não consegue melhorar. A forma não saturante $-\log D(G(z))$ tem a assíntota oposta: ela explode quando D está confiante, dando a G um sinal forte.

```python
def g_loss(d_fake):
    # maximizar log D(G(z))  <=>  minimizar -log D(G(z))
    return -sum(math.log(max(p, 1e-8)) for p in d_fake) / len(d_fake)
```

### Passo 2: um passo do discriminador por passo do gerador

```python
for step in range(steps):
    # treina D
    real_batch = sample_real(batch_size)
    fake_batch = [G(z) for z in sample_noise(batch_size)]
    update_D(real_batch, fake_batch)

    # treina G
    fake_batch = [G(z) for z in sample_noise(batch_size)]  # falsificações novas
    update_G(fake_batch)
```

Falsificações novas para G, caso contrário os gradientes ficam obsoletos.

### Passo 3: observar o colapso de modo

```python
if step % 200 == 0:
    samples = [G(z) for z in sample_noise(500)]
    mode_a = sum(1 for s in samples if s < 0)
    mode_b = 500 - mode_a
    if min(mode_a, mode_b) < 50:
        print("  [!] mode collapse: one mode is starved")
```

O sintoma canônico: um dos dois modos reais deixa de ser gerado. O discriminador para de corrigi-lo porque nunca é visto como falso.

## Armadilhas

- **Discriminador forte demais.** Reduza a taxa de aprendizado de D em 2-5x, ou adicione ruído de instância/camada. Se D atingir >95% de acurácia, G está morto.
- **Gerador memoriza um modo.** Adicione ruído às entradas de D, use uma camada de discriminação em minibatch, ou mude para WGAN-GP.
- **Batch norm vazando estatísticas.** Batch real + batch falso passando pela mesma camada BN mistura suas estatísticas. Use instance norm ou spectral norm em vez disso.
- **Enganação com Inception Score.** FID e IS são ruidosos com poucas amostras. Use ≥10k amostras na avaliação.
- **Amostragem em um passo é mentira para tarefas condicionais.** Você ainda precisa de escalas de CFG, truques de truncamento e reamostragem para obter saídas utilizáveis.

## Use na prática

A stack de GAN em 2026:

| Situação | Escolha |
|----------|---------|
| Rostos humanos fotorrealistas, pose fixa | StyleGAN3 (mais nítido, menor) |
| Rostos de anime / estilizados | StyleGAN-XL ou LoRA de Stable Diffusion |
| Tradução imagem-para-imagem | Pix2Pix / CycleGAN (Fase 8 · 04) ou ControlNet (Fase 8 · 08) |
| Text-to-image rápido em 1 passo | Destilação adversarial de difusão (SDXL-Turbo, SD3-Turbo) |
| Perda perceptual dentro de um treinador de difusão | Pequeno discriminador de GAN em recortes de imagem |
| Qualquer coisa multimodal, de domínio aberto | Não use — use difusão ou flow matching |

GANs são nítidas, mas restritas. Assim que o seu domínio se abre — fotos, prompts de texto arbitrários, vídeo — mude para difusão. O truque adversarial sobrevive como componente (perdas perceptuais, destilação), não como gerador isolado.

## Entregue

Salve `outputs/skill-gan-debugger.md`. A skill recebe uma execução de GAN que falhou (curvas de perda, grade de amostras, tamanho do dataset) e retorna uma lista ranqueada de causas prováveis, correções de uma linha e um protocolo de reexecução.

## Exercícios

1. **Fácil.** Execute `code/main.py` com as configurações padrão. Depois defina `D_LR = 5 * G_LR` e execute novamente. Quão rápido a perda de G colapsa para uma constante?
2. **Médio.** Substitua a perda BCE de Goodfellow pela perda WGAN: $\text{loss}_D = \mathbb{E}[D(\text{fake})] - \mathbb{E}[D(\text{real})]$, $\text{loss}_G = -\mathbb{E}[D(\text{fake})]$, e limite os pesos de D a `[-0.01, 0.01]`. O treinamento fica mais estável? Compare a convergência em tempo de relógio.
3. **Difícil.** Estenda o exemplo 1-D para dados 2-D (mistura de 8 Gaussianas em um anel). Acompanhe quantos dos 8 modos o gerador captura nos passos 1k, 5k, 10k. Implemente discriminação em minibatch e meça novamente.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Gerador | "G" | Rede ruído-para-amostra, `G: z → x̂`. |
| Discriminador | "D" | Classificador `D: x → [0, 1]`, real vs falso. |
| Minimax | "O jogo" | $\min_G \max_D$ de um objetivo conjunto. |
| Perda não saturante | "A correção" | Usar $-\log D(G(z))$ para G em vez de $\log(1 - D(G(z)))$. |
| Colapso de modo | "G memorizou uma coisa" | O gerador produz poucas saídas distintas apesar de dados diversos. |
| WGAN | "Wasserstein" | Substitui BCE pela distância Earth-Mover + penalidade de gradiente; gradiente mais suave. |
| Spectral norm | "Truque de Lipschitz" | Restringe as normas dos pesos de D para limitar sua inclinação; estabiliza o treinamento. |
| StyleGAN | "O que funciona" | Rede de mapeamento + AdaIN; melhor da categoria para rostos, ainda em 2026. |

## Nota de produção: inferência em um passo é a vantagem duradoura da GAN

As GANs não vencem mais em qualidade de amostra para geração em domínio aberto, mas ainda vencem em custo de inferência. No vocabulário da literatura de inferência em produção, uma GAN tem:

- **Sem estágios de prefill ou decode.** Uma única passagem forward $G(z)$. TTFT ≈ latência total.
- **Sem pressão de KV-cache.** O único estado são os pesos. O tamanho do batch é limitado pela memória de ativação, não pelo cache.
- **Continuous batching trivial.** Como cada requisição consome os mesmos FLOPs fixos, um batch estático na ocupação-alvo do servidor geralmente é ótimo. Nenhum agendador em voo é necessário.

É por isso que a destilação por GAN (SDXL-Turbo, SD3-Turbo, ADD, LCM) é a técnica dominante para text-to-image rápido em 2026: ela colapsa um pipeline de difusão de 20-50 passos em 1-4 passagens forward estilo GAN, mantendo a distribuição de uma base de difusão. A perda adversarial sobrevive como um controle em tempo de treinamento para transformar geradores lentos em rápidos.

## Leitura complementar

- [Goodfellow et al. (2014). Generative Adversarial Nets](https://arxiv.org/abs/1406.2661) — o artigo original da GAN.
- [Radford et al. (2015). Unsupervised Representation Learning with DCGAN](https://arxiv.org/abs/1511.06434) — a primeira arquitetura estável.
- [Arjovsky, Chintala, Bottou (2017). Wasserstein GAN](https://arxiv.org/abs/1701.07875) — WGAN.
- [Miyato et al. (2018). Spectral Normalization for GANs](https://arxiv.org/abs/1802.05957) — SN.
- [Karras et al. (2020). Analyzing and Improving the Image Quality of StyleGAN](https://arxiv.org/abs/1912.04958) — StyleGAN2.
- [Karras et al. (2021). Alias-Free Generative Adversarial Networks](https://arxiv.org/abs/2106.12423) — StyleGAN3.
- [Sauer et al. (2023). Adversarial Diffusion Distillation](https://arxiv.org/abs/2311.17042) — SDXL-Turbo.
