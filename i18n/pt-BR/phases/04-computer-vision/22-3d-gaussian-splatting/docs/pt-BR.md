# 3D Gaussian Splatting do Zero

> Uma cena é uma nuvem de milhões de Gaussianas 3D. Cada uma tem uma posição, orientação, escala, opacidade e uma cor que depende da direção de visualização. Rasterize-as, faça backprop através da rasterização, pronto.

**Tipo:** Construir
**Linguagens:** Python
**Pré-requisitos:** Fase 4 Lição 13 (Visão 3D e NeRF), Fase 1 Lição 12 (Operações com Tensores), Fase 4 Lição 10 (Noções básicas de Difusão opcional)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Explicar por que o 3D Gaussian Splatting substituiu o NeRF como padrão de produção para reconstrução 3D fotorrealista em 2026
- Enunciar os seis parâmetros por Gaussiana (posição, quatérnion de rotação, escala, opacidade, cor por harmônicos esféricos, feature opcional) e quantos floats cada um contribui
- Implementar um rasterizador de 2D Gaussian splatting do zero usando composição `alpha` e depois mostrar como o caso 3D se projeta no mesmo loop
- Usar `nerfstudio`, `gsplat` ou `SuperSplat` para reconstruir uma cena a partir de 20-50 fotos e exportar para a extensão glTF `KHR_gaussian_splatting` ou o schema `UsdVolParticleField3DGaussianSplat` do OpenUSD 26.03

## O problema

Um NeRF armazena uma cena como os pesos de um MLP. Cada pixel renderizado são centenas de consultas ao MLP ao longo de um raio. O treinamento leva horas, a renderização leva segundos e os pesos não podem ser editados — se você quiser mover uma cadeira dentro de uma cena, precisa retreinar.

O 3D Gaussian Splatting (Kerbl, Kopanas, Leimkühler, Drettakis, SIGGRAPH 2023) substituiu tudo isso. Uma cena é um conjunto explícito de Gaussianas 3D. A renderização é rasterização na GPU a mais de 100 fps. O treinamento leva minutos. A edição é direta: translade um subconjunto de Gaussianas e você moveu a cadeira. Em 2026 o Khronos Group ratificou uma extensão glTF para Gaussian splats, o OpenUSD 26.03 traz um schema de Gaussian splat, Zillow e Apartments.com renderizam imóveis com eles, e a maioria dos novos artigos de pesquisa em reconstrução 3D são variantes da ideia central do 3DGS.

O modelo mental é simples, a matemática tem peças móveis suficientes para que a maioria das introduções comece na rasterização e pule as projeções e harmônicos esféricos. Esta lição constrói tudo — primeiro uma versão 2D, depois a extensão 3D.

## O conceito

### O que uma Gaussiana carrega

Uma Gaussiana 3D é uma mancha paramétrica no espaço com estes atributos:

```text
position         mu         (3,)    centro em coordenadas do mundo
rotation         q          (4,)    quatérnion unitário codificando orientação
scale            s          (3,)    log-escalas por eixo (exponenciadas em tempo de renderização)
opacity          alpha      (1,)    opacidade pós-sigmoide [0, 1]
SH coefficients  c_lm       (3 * (L+1)^2,)   cor dependente da visão
```

Rotação + escala constroem uma covariância 3x3: `Sigma = R S S^T R^T`. Essa é a forma da Gaussiana em 3D. Harmônicos esféricos permitem que a cor mude com a direção de visualização — brilhos especulares, brilho sutil, reflexo dependente da visão — sem armazenar texturas por visão. Com SH de grau 3 você obtém 16 coeficientes por canal de cor, 48 floats por Gaussiana apenas para cor.

Uma cena tipicamente tem de 1 a 5 milhões de Gaussianas. Cada uma armazena cerca de 60 floats (3 + 4 + 3 + 1 + 48 + diversos). Isso dá 240 MB para uma cena de cinco milhões de Gaussianas — muito menor do que a nuvem de pontos equivalente com textura por ponto, e uma ordem de grandeza menor que os pesos do MLP de um NeRF re-renderizado em alta resolução.

### Rasterização, não ray marching

```mermaid
flowchart LR
    SCENE["Millions of 3D Gaussians<br/>(position, rotation, scale,<br/>opacity, SH colour)"] --> PROJ["Project to 2D<br/>(camera extrinsics + intrinsics)"]
    PROJ --> TILES["Assign to tiles<br/>(16x16 screen-space)"]
    TILES --> SORT["Depth-sort<br/>per tile"]
    SORT --> ALPHA["Alpha-composite<br/>front-to-back"]
    ALPHA --> PIX["Pixel colour"]

    style SCENE fill:#dbeafe,stroke:#2563eb
    style ALPHA fill:#fef3c7,stroke:#d97706
    style PIX fill:#dcfce7,stroke:#16a34a
```

Cinco passos, todos amigáveis à GPU. Nenhuma consulta a MLP por pixel. Uma única RTX 3080 Ti renderiza 6 milhões de splats a 147 fps.

### O passo de projeção

A Gaussiana 3D na posição do mundo `mu` com covariância 3D `Sigma` se projeta para uma Gaussiana 2D na posição de tela `mu'` com covariância 2D `Sigma'`:

```math
\begin{aligned}
\mu' &= \mathop{\mathrm{project}}(\mu) \\
\Sigma' &= J W \Sigma W^T J^T \qquad (2 \times 2) \\[6pt]
W &= \text{transformada de visualização (rotação + translação da câmera)} \\
J &= \text{Jacobiano da projeção perspectiva em } \mu'
\end{aligned}
```

A pegada da Gaussiana 2D é uma elipse cujos eixos são os autovetores de `Sigma'`. Cada pixel dentro dessa elipse recebe a contribuição da Gaussiana, ponderada por `exp(-0.5 * (p - mu')^T Sigma'^-1 (p - mu'))`.

### A regra de composição alpha

Para um pixel, as Gaussianas que o cobrem são ordenadas de trás para frente (ou equivalentemente de frente para trás com fórmula invertida). A cor é composta com a mesma equação de todo rasterizador semitransparente desde os anos 1980:

```math
\begin{aligned}
C_{\text{pixel}} &= \sum_i \alpha_i T_i c_i \\[6pt]
T_i &= \prod_{j < i} (1 - \alpha_j) && \text{transmitância até } i \\
\alpha_i &= \text{opacity}_i \cdot \exp\left(-0.5 \, d^T \Sigma'^{-1} d\right) && \text{contribuição local} \\
c_i &= \mathop{\mathrm{eval\_SH}}(\text{SH}_i, \text{view\_direction}) && \text{cor dependente da visão}
\end{aligned}
```

Esta é **a mesma equação da renderização volumétrica do NeRF**, apenas sobre um conjunto esparso explícito de Gaussianas em vez de amostras densas ao longo de um raio. Essa identidade é o motivo pelo qual a qualidade renderizada iguala o NeRF — ambos estão integrando a mesma equação de campo de radiância.

### Por que isso é diferenciável

Cada passo — projeção, atribuição a tiles, composição alpha, avaliação de SH — é diferenciável em relação aos parâmetros da Gaussiana. Dada uma imagem de verdade de base, calcule a perda por pixel renderizado, faça backprop através do rasterizador e atualize todos `(mu, q, s, alpha, c_lm)` por descida de gradiente. Ao longo de ~30.000 iterações as Gaussianas encontram suas posições, escalas e cores corretas.

### Densificação e poda

Um conjunto fixo de Gaussianas não consegue cobrir uma cena complexa. O treinamento inclui dois mecanismos adaptativos:

- **Clonar** uma Gaussiana em sua posição atual quando a magnitude do seu gradiente é alta mas sua escala é pequena — a reconstrução precisa de mais detalhes aqui.
- **Dividir** uma Gaussiana de escala grande em duas menores quando seu gradiente é alto — uma única Gaussiana grande é suave demais para ajustar a região.
- **Podar** Gaussianas cuja opacidade cai abaixo de um limiar — elas não estão contribuindo.

A densificação roda a cada $N$ iterações. Uma cena tipicamente cresce de ~100k Gaussianas iniciais (semeadas a partir de pontos de SfM) para 1-5M ao final do treinamento.

### Harmônicos esféricos em um parágrafo

A cor dependente da visão é uma função `c(direction)` na esfera unitária. Harmônicos esféricos são a base de Fourier da esfera. Trunque no grau `L` e você obtém `(L+1)^2` funções base por canal. Avaliar a cor para uma nova visão é um produto escalar entre os coeficientes SH aprendidos e a base avaliada na direção de visualização. Grau 0 = um coeficiente = cor constante. Grau 3 = 16 coeficientes = suficiente para capturar sombreamento Lambertiano, especular e reflexão suave. Artigos de Gaussian Splatting usam grau 3 por padrão.

### A stack de produção em 2026

```text
1. Captura         smartphone / drone DJI / scanner portátil
2. SfM / MVS       COLMAP ou GLOMAP deriva poses de câmera + pontos esparsos
3. Treinar 3DGS    nerfstudio / gsplat / inria official / PostShot (~10-30 min em RTX 4090)
4. Editar          SuperSplat / SplatForge (limpar floaters, segmentar)
5. Exportar        .ply -> glTF KHR_gaussian_splatting ou .usd (OpenUSD 26.03)
6. Visualizar      Cesium / Unreal / Babylon.js / Three.js / Vision Pro
```

### Variantes 4D e generativas

- **4D Gaussian Splatting** — Gaussianas são funções do tempo; usadas para vídeo volumétrico (Superman 2026, "Helicopter" de A$AP Rocky).
- **Splats generativos** — modelos texto-para-splat (Marble da World Labs) que alucinam cenas inteiras.
- **3D Gaussian Unscented Transform** — variante do NVIDIA NuRec para simulação de direção autônoma.

```figure
cv3-gaussian-splat
```

## Construa na prática

### Passo 1: Uma Gaussiana 2D

Primeiro construímos um rasterizador 2D. O caso 3D se reduz a ele após a projeção.

```python
import torch
import torch.nn as nn
import torch.nn.functional as F


def eval_2d_gaussian(means, covs, points):
    """
    means:  (G, 2)      centros
    covs:   (G, 2, 2)   matrizes de covariância
    points: (H, W, 2)   coordenadas de pixel
    returns: (G, H, W)  densidade em cada pixel para cada Gaussiana
    """
    G = means.size(0)
    H, W, _ = points.shape
    flat = points.view(-1, 2)
    inv = torch.linalg.inv(covs)
    diff = flat[None, :, :] - means[:, None, :]
    d = torch.einsum("gpi,gij,gpj->gp", diff, inv, diff)
    density = torch.exp(-0.5 * d)
    return density.view(G, H, W)
```

`einsum` faz a forma quadrática `diff^T Sigma^-1 diff` para cada par (Gaussiana, pixel).

### Passo 2: Rasterizador de splatting 2D

Composição alpha de frente para trás. Profundidade em 2D não tem significado, então usamos um escalar aprendido por Gaussiana para ordenação.

```python
def rasterise_2d(means, covs, colours, opacities, depths, image_size):
    """
    means:     (G, 2)
    covs:      (G, 2, 2)
    colours:   (G, 3)
    opacities: (G,)     em [0, 1]
    depths:    (G,)     escalar por Gaussiana usado para ordenação
    image_size: (H, W)
    returns:   (H, W, 3) imagem renderizada
    """
    H, W = image_size
    yy, xx = torch.meshgrid(
        torch.arange(H, dtype=torch.float32, device=means.device),
        torch.arange(W, dtype=torch.float32, device=means.device),
        indexing="ij",
    )
    points = torch.stack([xx, yy], dim=-1)

    densities = eval_2d_gaussian(means, covs, points)
    alphas = opacities[:, None, None] * densities
    alphas = alphas.clamp(0.0, 0.99)

    order = torch.argsort(depths)
    alphas = alphas[order]
    colours_sorted = colours[order]

    T = torch.ones(H, W, device=means.device)
    out = torch.zeros(H, W, 3, device=means.device)
    for i in range(means.size(0)):
        a = alphas[i]
        out += (T * a)[..., None] * colours_sorted[i][None, None, :]
        T = T * (1.0 - a)
    return out
```

Não é rápido — uma implementação real usa kernels CUDA baseados em tiles — mas é exatamente a matemática certa e totalmente diferenciável.

### Passo 3: Uma cena treinável de splats 2D

```python
class Splats2D(nn.Module):
    def __init__(self, num_splats=128, image_size=64, seed=0):
        super().__init__()
        g = torch.Generator().manual_seed(seed)
        H, W = image_size, image_size
        self.means = nn.Parameter(torch.rand(num_splats, 2, generator=g) * torch.tensor([W, H]))
        self.log_scale = nn.Parameter(torch.ones(num_splats, 2) * math.log(2.0))
        self.rot = nn.Parameter(torch.zeros(num_splats))  # ângulo único em 2D
        self.colour_logits = nn.Parameter(torch.randn(num_splats, 3, generator=g) * 0.5)
        self.opacity_logit = nn.Parameter(torch.zeros(num_splats))
        self.depth = nn.Parameter(torch.rand(num_splats, generator=g))

    def covs(self):
        s = torch.exp(self.log_scale)
        c, si = torch.cos(self.rot), torch.sin(self.rot)
        R = torch.stack([
            torch.stack([c, -si], dim=-1),
            torch.stack([si, c], dim=-1),
        ], dim=-2)
        S = torch.diag_embed(s ** 2)
        return R @ S @ R.transpose(-1, -2)

    def forward(self, image_size):
        covs = self.covs()
        colours = torch.sigmoid(self.colour_logits)
        opacities = torch.sigmoid(self.opacity_logit)
        return rasterise_2d(self.means, covs, colours, opacities, self.depth, image_size)
```

`log_scale`, `opacity_logit` e `colour_logits` são todos parâmetros irrestritos mapeados pela ativação correta em tempo de renderização. Este é o padrão adotado por toda implementação de 3DGS.

### Passo 4: Ajustar Gaussianas 2D a uma imagem alvo

```python
import math
import numpy as np

def make_target(size=64):
    yy, xx = np.meshgrid(np.arange(size), np.arange(size), indexing="ij")
    img = np.zeros((size, size, 3), dtype=np.float32)
    # Círculo vermelho
    mask = (xx - 20) ** 2 + (yy - 20) ** 2 < 10 ** 2
    img[mask] = [1.0, 0.2, 0.2]
    # Quadrado azul
    mask = (np.abs(xx - 45) < 8) & (np.abs(yy - 40) < 8)
    img[mask] = [0.2, 0.3, 1.0]
    return torch.from_numpy(img)


target = make_target(64)
model = Splats2D(num_splats=64, image_size=64)
opt = torch.optim.Adam(model.parameters(), lr=0.05)

for step in range(200):
    pred = model((64, 64))
    loss = F.mse_loss(pred, target)
    opt.zero_grad(); loss.backward(); opt.step()
    if step % 40 == 0:
        print(f"step {step:3d}  mse {loss.item():.4f}")
```

Ao longo de 200 passos as 64 Gaussianas se acomodam nas duas formas. Essa é a ideia inteira — descida de gradiente sobre primitivas geométricas explícitas.

### Passo 5: Do 2D para o 3D

A extensão 3D mantém o mesmo loop. As adições:

1. A rotação por Gaussiana é um quatérnion em vez de um único ângulo.
2. A covariância é `R S S^T R^T` com `R` construído a partir do quatérnion e `S = diag(exp(log_scale))`.
3. A projeção `(mu, Sigma) -> (mu', Sigma')` usa os extrínsecos da câmera e o Jacobiano da projeção perspectiva em `mu`.
4. A cor se torna uma expansão em harmônicos esféricos; avalie-a na direção de visualização.
5. A ordenação por profundidade vem do z real no espaço da câmera em vez de um escalar aprendido.

Toda implementação de produção (`gsplat`, `inria/gaussian-splatting`, `nerfstudio`) faz exatamente isso na GPU com kernels CUDA baseados em tiles.

### Passo 6: Avaliação de harmônicos esféricos

A base SH até grau 3 tem 16 termos por canal. Avaliação:

```python
def eval_sh_degree_3(sh_coeffs, dirs):
    """
    sh_coeffs: (..., 16, 3)   última dimensão são os canais RGB
    dirs:      (..., 3)       vetores unitários
    returns:   (..., 3)
    """
    C0 = 0.282094791773878
    C1 = 0.488602511902920
    C2 = [1.092548430592079, 1.092548430592079,
          0.315391565252520, 1.092548430592079,
          0.546274215296039]
    x, y, z = dirs[..., 0], dirs[..., 1], dirs[..., 2]
    x2, y2, z2 = x * x, y * y, z * z
    xy, yz, xz = x * y, y * z, x * z

    result = C0 * sh_coeffs[..., 0, :]
    result = result - C1 * y[..., None] * sh_coeffs[..., 1, :]
    result = result + C1 * z[..., None] * sh_coeffs[..., 2, :]
    result = result - C1 * x[..., None] * sh_coeffs[..., 3, :]

    result = result + C2[0] * xy[..., None] * sh_coeffs[..., 4, :]
    result = result + C2[1] * yz[..., None] * sh_coeffs[..., 5, :]
    result = result + C2[2] * (2.0 * z2 - x2 - y2)[..., None] * sh_coeffs[..., 6, :]
    result = result + C2[3] * xz[..., None] * sh_coeffs[..., 7, :]
    result = result + C2[4] * (x2 - y2)[..., None] * sh_coeffs[..., 8, :]

    # termos de grau 3 omitidos aqui por brevidade; versão completa de 16 coeficientes no arquivo de código
    return result
```

Os `sh_coeffs` aprendidos armazenam a "cor em cada direção" para aquela Gaussiana. Em tempo de renderização você avalia contra a direção de visualização atual e obtém um vetor RGB de 3 elementos.

## Use na prática

Para trabalho real em 3DGS, use `gsplat` (Meta) ou `nerfstudio`:

```bash
pip install nerfstudio gsplat
ns-download-data example
ns-train splatfacto --data path/to/data
```

`splatfacto` é o treinador de 3DGS do nerfstudio. A execução leva de 10 a 30 minutos em uma RTX 4090 para uma cena típica.

Opções de exportação que importam em 2026:

- `.ply` — nuvem de Gaussianas bruta (portável, maior arquivo).
- `.splat` — formato quantizado do PlayCanvas / SuperSplat.
- glTF `KHR_gaussian_splatting` — padrão Khronos, portável entre visualizadores (RC de fev de 2026).
- OpenUSD `UsdVolParticleField3DGaussianSplat` — nativo do USD, para pipelines NVIDIA Omniverse e Vision Pro.

Para cenas 4D / dinâmicas, `4DGS` e `Deformable-3DGS` estendem a mesma maquinaria com médias e opacidades variantes no tempo.

## Entregue

Esta lição produz:

- `outputs/prompt-3dgs-capture-planner.md` — um prompt que planeja uma sessão de captura (número de fotos, trajeto da câmera, iluminação) para um determinado tipo de cena.
- `outputs/skill-3dgs-export-router.md` — uma skill que escolhe o formato de exportação certo (`.ply` / `.splat` / glTF / USD) dado o visualizador ou motor downstream.

## Exercícios

1. **(Fácil)** Execute o treinador de splats 2D acima em uma imagem sintética diferente. Varie `num_splats` em `[16, 64, 256]` e plote MSE vs passo para cada um. Identifique o ponto de retornos decrescentes.
2. **(Médio)** Estenda o rasterizador 2D para suportar cores RGB por Gaussiana que dependem de um "ângulo de visão" escalar através de um harmônico de grau 2. Treine em um par de imagens alvo e verifique se o modelo reconstrói ambas.
3. **(Difícil)** Clone o `nerfstudio` e treine o `splatfacto` em uma captura de 20 fotos de qualquer cena que você tenha (mesa, planta, rosto, sala). Exporte para glTF `KHR_gaussian_splatting` e abra em um visualizador (Three.js `GaussianSplats3D`, SuperSplat, Babylon.js V9). Reporte tempo de treinamento, número de Gaussianas e fps renderizado.

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| 3DGS | "Gaussian splats" | Representação explícita de cena como milhões de Gaussianas 3D com posição, rotação, escala, opacidade e cor SH por Gaussiana |
| Covariância | "Forma da Gaussiana" | `Sigma = R S S^T R^T`; orientação e escala anisotrópica de uma Gaussiana |
| Composição alpha | "Mesclagem de trás para frente" | Mesma equação da renderização volumétrica do NeRF, agora sobre um conjunto esparso explícito |
| Densificação | "Clonar e dividir" | Adição adaptativa de novas Gaussianas onde a reconstrução está subajustada |
| Poda (Pruning) | "Apagar baixa opacidade" | Remover Gaussianas que colapsaram para opacidade próxima de zero durante o treinamento |
| Harmônicos esféricos | "Cor dependente da visão" | Base de Fourier na esfera; armazena a cor como função da direção de visualização |
| Splatfacto | "O 3DGS do nerfstudio" | O caminho mais fácil para treinar 3DGS em 2026 |
| `KHR_gaussian_splatting` | "Padrão glTF" | Extensão Khronos de 2026 que torna o 3DGS portável entre visualizadores e motores |

## Leitura complementar

- [3D Gaussian Splatting for Real-Time Radiance Field Rendering (Kerbl et al., SIGGRAPH 2023)](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/) — o artigo original
- [gsplat (Meta/nerfstudio)](https://github.com/nerfstudio-project/gsplat) — rasterizador CUDA de qualidade de produção
- [nerfstudio Splatfacto](https://docs.nerf.studio/nerfology/methods/splat.html) — receita de treinamento de referência
- [Khronos KHR_gaussian_splatting extension](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_gaussian_splatting/README.md) — o formato portável de 2026
- [OpenUSD 26.03 release notes](https://openusd.org/release/) — schema `UsdVolParticleField3DGaussianSplat`
- [THE FUTURE 3D State of Gaussian Splatting 2026](https://www.thefuture3d.com/blog-0/2026/4/4/state-of-gaussian-splatting-2026) — visão geral da indústria
