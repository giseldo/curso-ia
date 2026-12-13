# Geração de Imagens — GANs

> Uma GAN são duas redes neurais em um jogo fixo. Uma desenha, a outra critica. Elas melhoram juntas até que os desenhos enganem a crítica.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 03 (CNNs), Fase 3 Lição 06 (Otimizadores), Fase 3 Lição 07 (Regularização)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Explicar o jogo minimax entre gerador e discriminador e por que o equilíbrio corresponde a $p_{\text{model}} = p_{\text{data}}$
- Implementar uma DCGAN em PyTorch e fazê-la gerar imagens sintéticas coerentes de 32x32 em menos de 60 linhas
- Estabilizar o treinamento de GANs com os três truques padrão: perda não saturante, normalização espectral, TTUR (regra de atualização em duas escalas de tempo)
- Ler curvas de treinamento que distinguem convergência saudável de colapso de modo (mode collapse), oscilação e vitória completa do discriminador

## O problema

A classificação ensina uma rede a mapear imagens para rótulos. A geração inverte o problema: amostrar novas imagens que pareçam ter vindo da mesma distribuição. Não existe uma saída "correta" contra a qual você possa calcular a diferença; existe apenas uma distribuição que você quer imitar.

As funções de perda padrão (MSE, cross-entropy) não conseguem medir "esta amostra veio da distribuição real?". Minimizar o erro por pixel produz médias borradas, não amostras realistas. O avanço foi aprender a função de perda: treinar uma segunda rede cujo trabalho é distinguir real de falso, e usar o julgamento dela para empurrar o gerador.

GANs (Goodfellow et al., 2014) definiram esse arcabouço. Em 2018, a StyleGAN já produzia rostos 1024x1024 indistinguíveis de fotografias. Modelos de difusão tomaram o trono em qualidade e controlabilidade desde então, mas todo truque que torna a difusão prática — escolhas de normalização, espaços latentes, perdas de características — foi primeiro compreendido em GANs.

## O conceito

### As duas redes

```mermaid
flowchart LR
    Z["z ~ N(0, I)<br/>ruído"] --> G["Gerador<br/>convs transpostas"]
    G --> FAKE["Imagem falsa"]
    REAL["Imagem real"] --> D["Discriminador<br/>classificador conv"]
    FAKE --> D
    D --> OUT["P(real)"]

    style G fill:#dbeafe,stroke:#2563eb
    style D fill:#fef3c7,stroke:#d97706
    style OUT fill:#dcfce7,stroke:#16a34a
```

O **gerador** G recebe um vetor de ruído `z` e produz uma imagem. O **discriminador** D recebe uma imagem e produz um único escalar: a probabilidade de a imagem ser real.

### O jogo

G quer que D erre. D quer acertar. Formalmente:

```math
\min_G \max_D \; \mathbb{E}_x[\log D(x)] + \mathbb{E}_z[\log(1 - D(G(z)))]
```

Leia da direita para a esquerda: D está maximizando a acurácia em imagens reais (`log D(real)`) e falsas (`log (1 - D(fake))`). G está minimizando a acurácia de D nas falsas — ele quer que `D(G(z))` seja alto.

Goodfellow provou que esse minimax tem um equilíbrio global onde `p_G = p_data`, D emite 0.5 em toda parte e a divergência de Jensen-Shannon entre as distribuições gerada e real é zero. A parte difícil é chegar lá.

### Perda não saturante

A forma acima é numericamente instável. No início do treino, `D(G(z))` fica perto de zero para toda imagem falsa, então `log(1 - D(G(z)))` tem gradientes que desaparecem em relação a G. A correção: inverter a perda de G.

```math
\begin{aligned}
L_D &= -\mathbb{E}_x[\log D(x)] - \mathbb{E}_z[\log(1 - D(G(z)))] \\
L_G &= -\mathbb{E}_z[\log D(G(z))] \qquad \text{(não saturante)}
\end{aligned}
```

Agora, quando `D(G(z))` está perto de zero, a perda de G é grande e seu gradiente é informativo. Toda GAN moderna treina com esta variante.

### Regras de arquitetura da DCGAN

Radford, Metz e Chintala (2015) destilaram anos de experimentos malsucedidos em cinco regras que tornam o treino de GANs estável:

1. Substituir pooling por convs com stride (em ambas as redes).
2. Usar batch norm tanto no gerador quanto no discriminador, exceto na saída de G e na entrada de D.
3. Remover camadas totalmente conectadas em arquiteturas mais profundas.
4. G usa ReLU em todas as camadas, exceto na saída (tanh para saída em [-1, 1]).
5. D usa LeakyReLU (negative_slope=0.2) em todas as camadas.

Toda GAN moderna baseada em convoluções (StyleGAN, BigGAN, GigaGAN) ainda parte dessas regras e substitui peças uma de cada vez.

### Modos de falha e suas assinaturas

```mermaid
flowchart LR
    M1["Colapso de modo<br/>G produz um conjunto<br/>estreito de saídas"] --> S1["Perda de D baixa,<br/>perda de G oscilando,<br/>variedade das amostras cai"]
    M2["Gradientes desaparecendo<br/>D vence completamente"] --> S2["Acurácia de D ~100%,<br/>perda de G enorme e estática"]
    M3["Oscilação<br/>G e D ficam trocando<br/>vitórias para sempre"] --> S3["Ambas as perdas oscilam<br/>fortemente sem tendência de queda"]

    style M1 fill:#fecaca,stroke:#dc2626
    style M2 fill:#fecaca,stroke:#dc2626
    style M3 fill:#fecaca,stroke:#dc2626
```

- **Colapso de modo (Mode collapse)**: G encontra uma imagem que engana D e produz apenas ela. Correção: adicionar minibatch discrimination, normalização espectral ou condicionamento por rótulo.
- **Discriminador vence**: D fica forte demais rápido demais, os gradientes de G somem. Correção: D menor, taxa de aprendizado menor para D ou aplicar label smoothing nos rótulos reais.
- **Oscilação**: as duas redes ficam trocando vitórias sem nunca se aproximar do equilíbrio. Correção: TTUR (D aprende mais rápido que G por um fator de 2-4) ou mudar para perda de Wasserstein.

### Avaliação

GANs não têm ground truth, então como saber se estão funcionando?

- **Inspeção de amostras** — simplesmente olhe 64 amostras ao final de cada época. Inegociável.
- **FID (Fréchet Inception Distance)** — distância entre as distribuições de características do Inception-v3 nos conjuntos real e gerado. Menor é melhor. Padrão da comunidade.
- **Inception Score** — mais antigo, mais frágil; prefira FID.
- **Precision/Recall para modelos generativos** — mede qualidade (precisão) e cobertura (revocação) separadamente. Mais informativo que o FID sozinho.

Para uma pequena execução com dados sintéticos, inspeção de amostras basta.

```figure
cv-gan-image
```

## Construa na prática

### Passo 1: Gerador

Um pequeno gerador DCGAN que recebe ruído de 64 dimensões e produz uma imagem 32x32.

```python
import torch
import torch.nn as nn

class Generator(nn.Module):
    def __init__(self, z_dim=64, img_channels=3, feat=64):
        super().__init__()
        self.net = nn.Sequential(
            nn.ConvTranspose2d(z_dim, feat * 4, kernel_size=4, stride=1, padding=0, bias=False),
            nn.BatchNorm2d(feat * 4),
            nn.ReLU(inplace=True),
            nn.ConvTranspose2d(feat * 4, feat * 2, kernel_size=4, stride=2, padding=1, bias=False),
            nn.BatchNorm2d(feat * 2),
            nn.ReLU(inplace=True),
            nn.ConvTranspose2d(feat * 2, feat, kernel_size=4, stride=2, padding=1, bias=False),
            nn.BatchNorm2d(feat),
            nn.ReLU(inplace=True),
            nn.ConvTranspose2d(feat, img_channels, kernel_size=4, stride=2, padding=1, bias=False),
            nn.Tanh(),
        )

    def forward(self, z):
        return self.net(z.view(z.size(0), -1, 1, 1))
```

Quatro convs transpostas, cada uma com `kernel_size=4, stride=2, padding=1` para dobrar o tamanho espacial de forma limpa. Ativações de saída em [-1, 1] via tanh.

### Passo 2: Discriminador

Espelho do gerador. LeakyReLU, convs com stride, termina com um logit escalar.

```python
class Discriminator(nn.Module):
    def __init__(self, img_channels=3, feat=64):
        super().__init__()
        self.net = nn.Sequential(
            nn.Conv2d(img_channels, feat, kernel_size=4, stride=2, padding=1),
            nn.LeakyReLU(0.2, inplace=True),
            nn.Conv2d(feat, feat * 2, kernel_size=4, stride=2, padding=1, bias=False),
            nn.BatchNorm2d(feat * 2),
            nn.LeakyReLU(0.2, inplace=True),
            nn.Conv2d(feat * 2, feat * 4, kernel_size=4, stride=2, padding=1, bias=False),
            nn.BatchNorm2d(feat * 4),
            nn.LeakyReLU(0.2, inplace=True),
            nn.Conv2d(feat * 4, 1, kernel_size=4, stride=1, padding=0),
        )

    def forward(self, x):
        return self.net(x).view(-1)
```

A última conv reduz um mapa de características `4x4` para `1x1`. A saída é um único escalar por imagem; aplique sigmoid apenas durante o cálculo da perda.

### Passo 3: Passo de treinamento

Alterne: atualize D uma vez, depois G uma vez, a cada lote.

```python
import torch.nn.functional as F

def train_step(G, D, real, z, opt_g, opt_d, device):
    real = real.to(device)
    bs = real.size(0)

    # Passo de D
    opt_d.zero_grad()
    d_real = D(real)
    d_fake = D(G(z).detach())
    loss_d = (F.binary_cross_entropy_with_logits(d_real, torch.ones_like(d_real))
              + F.binary_cross_entropy_with_logits(d_fake, torch.zeros_like(d_fake)))
    loss_d.backward()
    opt_d.step()

    # Passo de G
    opt_g.zero_grad()
    d_fake = D(G(z))
    loss_g = F.binary_cross_entropy_with_logits(d_fake, torch.ones_like(d_fake))
    loss_g.backward()
    opt_g.step()

    return loss_d.item(), loss_g.item()
```

`G(z).detach()` no passo de D é crítico: não queremos gradientes fluindo para G durante a atualização de D. Esquecer isso é o bug clássico de iniciante.

### Passo 4: Laço completo de treinamento em formas sintéticas

```python
from torch.utils.data import DataLoader, TensorDataset
import numpy as np

def synthetic_images(num=2000, size=32, seed=0):
    rng = np.random.default_rng(seed)
    imgs = np.zeros((num, 3, size, size), dtype=np.float32) - 1.0
    for i in range(num):
        r = rng.uniform(6, 12)
        cx, cy = rng.uniform(r, size - r, size=2)
        yy, xx = np.meshgrid(np.arange(size), np.arange(size), indexing="ij")
        mask = (xx - cx) ** 2 + (yy - cy) ** 2 < r ** 2
        color = rng.uniform(-0.5, 1.0, size=3)
        for c in range(3):
            imgs[i, c][mask] = color[c]
    return torch.from_numpy(imgs)

device = "cuda" if torch.cuda.is_available() else "cpu"
data = synthetic_images()
loader = DataLoader(TensorDataset(data), batch_size=64, shuffle=True)

G = Generator(z_dim=64, img_channels=3, feat=32).to(device)
D = Discriminator(img_channels=3, feat=32).to(device)
opt_g = torch.optim.Adam(G.parameters(), lr=2e-4, betas=(0.5, 0.999))
opt_d = torch.optim.Adam(D.parameters(), lr=2e-4, betas=(0.5, 0.999))

for epoch in range(10):
    for (batch,) in loader:
        z = torch.randn(batch.size(0), 64, device=device)
        ld, lg = train_step(G, D, batch, z, opt_g, opt_d, device)
    print(f"epoch {epoch}  D {ld:.3f}  G {lg:.3f}")
```

`Adam(lr=2e-4, betas=(0.5, 0.999))` é o padrão da DCGAN — o beta1 baixo evita que o termo de momento estabilize demais o jogo adversarial.

### Passo 5: Amostragem

```python
@torch.no_grad()
def sample(G, n=16, z_dim=64, device="cpu"):
    G.eval()
    z = torch.randn(n, z_dim, device=device)
    imgs = G(z)
    imgs = (imgs + 1) / 2
    return imgs.clamp(0, 1)
```

Sempre mude para modo eval antes de amostrar. Para DCGAN isso importa porque as estatísticas móveis do batch norm são usadas em vez das estatísticas do lote.

### Passo 6: Normalização espectral

Uma substituição direta para o BN no discriminador que garante que a rede seja 1-Lipschitz. Corrige a maioria das falhas de "D vence forte demais".

```python
from torch.nn.utils import spectral_norm

def build_sn_discriminator(img_channels=3, feat=64):
    return nn.Sequential(
        spectral_norm(nn.Conv2d(img_channels, feat, 4, 2, 1)),
        nn.LeakyReLU(0.2, inplace=True),
        spectral_norm(nn.Conv2d(feat, feat * 2, 4, 2, 1)),
        nn.LeakyReLU(0.2, inplace=True),
        spectral_norm(nn.Conv2d(feat * 2, feat * 4, 4, 2, 1)),
        nn.LeakyReLU(0.2, inplace=True),
        spectral_norm(nn.Conv2d(feat * 4, 1, 4, 1, 0)),
    )
```

Troque `Discriminator` por `build_sn_discriminator()` e você frequentemente não precisa do truque de TTUR. Normalização espectral é a melhoria única de robustez mais fácil que você pode aplicar.

## Use na prática

Para geração séria, use pesos pré-treinados ou mude para difusão. Duas bibliotecas padrão:

- `torch_fidelity` computa FID / IS no seu gerador sem precisar escrever código customizado de avaliação.
- `pytorch-gan-zoo` (legado) e `StudioGAN` trazem implementações testadas de DCGAN, WGAN-GP, SN-GAN, StyleGAN e BigGAN.

Em 2026, GANs ainda são a melhor escolha para: geração de imagens em tempo real (latência <10 ms), transferência de estilo, tradução imagem-para-imagem com controle preciso (Pix2Pix, CycleGAN). Difusão vence em fotorrealismo e condicionamento por texto.

## Entregue

Esta lição produz:

- `outputs/prompt-gan-training-triage.md` — um prompt que lê a descrição de uma curva de treinamento e identifica o modo de falha (colapso de modo, D vence, oscilação) mais a única correção recomendada.
- `outputs/skill-dcgan-scaffold.md` — uma skill que escreve um esqueleto de DCGAN a partir de `z_dim`, `image_size` alvo e `num_channels`, incluindo laço de treinamento e salvamento de amostras.

## Exercícios

1. **(Fácil)** Treine a DCGAN acima no dataset sintético de círculos e salve uma grade de 16 amostras ao final de cada época. Em qual época os círculos gerados ficam claramente circulares?
2. **(Médio)** Substitua o batch norm do discriminador por normalização espectral. Treine ambas as versões lado a lado. Qual converge mais rápido? Qual tem menor variância entre três seeds?
3. **(Difícil)** Implemente uma DCGAN condicional: alimente o rótulo de classe tanto em G quanto em D (concatene one-hot ao ruído em G, concatene um canal de embedding de classe em D). Treine no dataset sintético "círculos vs quadrados" da lição 7 e mostre que o condicionamento por classe funciona amostrando com rótulos específicos.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Gerador (G) | "A rede que desenha" | Mapeia ruído para imagens; treinada para enganar o discriminador |
| Discriminador (D) | "O crítico" | Classificador binário; treinado para distinguir imagens reais das geradas |
| Minimax | "O jogo" | min sobre G, max sobre D de uma perda adversarial; o equilíbrio é $p_G = p_{\text{data}}$ |
| Perda não saturante | "A versão numericamente sã" | A perda de G é $-\log(D(G(z)))$ em vez de $\log(1 - D(G(z)))$ para evitar gradientes que somem no início do treino |
| Colapso de modo | "O gerador faz uma coisa só" | G produz apenas um pequeno subconjunto da distribuição dos dados; corrija com SN, minibatch discrimination ou lote maior |
| TTUR | "Duas taxas de aprendizado" | D aprende mais rápido que G, tipicamente por um fator de 2-4; estabiliza o treino |
| Normalização espectral | "Camada 1-Lipschitz" | Uma normalização de pesos que limita a constante de Lipschitz de cada camada; impede D de ficar arbitrariamente íngreme |
| FID | "Fréchet Inception Distance" | Distância entre as distribuições de características do Inception-v3 de conjuntos reais e gerados; a métrica padrão de avaliação |

## Leitura complementar

- [Generative Adversarial Networks (Goodfellow et al., 2014)](https://arxiv.org/abs/1406.2661) — o artigo que começou tudo
- [DCGAN (Radford, Metz, Chintala, 2015)](https://arxiv.org/abs/1511.06434) — as regras de arquitetura que tornaram as GANs treináveis
- [Spectral Normalization for GANs (Miyato et al., 2018)](https://arxiv.org/abs/1802.05957) — o truque único de estabilização mais útil
- [StyleGAN3 (Karras et al., 2021)](https://arxiv.org/abs/2106.12423) — a GAN estado da arte; lê-se como um álbum de maiores sucessos de todo truque da última década
