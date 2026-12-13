# StyleGAN

> A maioria dos geradores mistura $z$ em todas as camadas ao mesmo tempo. A StyleGAN separou tudo: primeiro mapeia $z$ para um intermediário $w$, depois *injeta* $w$ em cada nível de resolução através de AdaIN. Essa única mudança desemaranhou o espaço latente e tornou rostos fotorrealistas um problema resolvido há sete anos seguidos.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 8 · 03 (GANs), Fase 4 · 08 (Normalização), Fase 3 · 07 (CNNs)
**Tempo:** ~45 minutos

## O problema

Uma DCGAN mapeia $z$ para uma imagem através de uma pilha de convoluções transpostas. O problema: $z$ controla tudo — pose, iluminação, identidade, fundo — emaranhado junto. Mova ao longo de um eixo de $z$ e todos os quatro mudam. Você não consegue pedir ao modelo "mesma pessoa, pose diferente" porque a representação não fatora dessa maneira.

Karras et al. (2019, NVIDIA) propuseram: pare de alimentar $z$ diretamente nas camadas convolucionais. Alimente um tensor constante `4×4×512` como entrada da rede. Aprenda uma MLP de 8 camadas que mapeia $z \in Z \to w \in W$. Injete $w$ em cada resolução via *adaptive instance normalization* (AdaIN): normalize cada mapa de features convolucional e depois aplique escala e deslocamento por projeções afins de $w$. Adicione ruído por camada para detalhes estocásticos (poros da pele, fios de cabelo).

O resultado: $W$ tem eixos aproximadamente ortogonais para "estilo de alto nível" (pose, identidade) vs "estilo fino" (iluminação, cor). Você pode trocar estilos entre duas imagens usando o $w$ da imagem A para os níveis de baixa resolução e o $w$ da imagem B para os de alta. Isso desbloqueou a edição, a estilização entre domínios e toda a linha de pesquisa de "inversão de StyleGAN".

## O conceito

![StyleGAN: rede de mapeamento + AdaIN + ruído por camada](../assets/stylegan.svg)

**Rede de mapeamento.** $f: Z \to W$, uma MLP de 8 camadas. $Z = \mathcal{N}(0, I)^{512}$. $W$ não é forçado a ser Gaussiano — ele aprende um formato adaptado aos dados.

**Rede de síntese.** Começa a partir de uma constante aprendida `4×4×512`. Cada bloco de resolução: `upsample → conv → AdaIN(w_i) → noise → conv → AdaIN(w_i) → noise`. As resoluções dobram: 4, 8, 16, 32, 64, 128, 256, 512, 1024.

**AdaIN.**

```math
\mathop{\mathrm{AdaIN}}(x, y) = y_{\text{scale}} \cdot \frac{x - \mathop{\mathrm{mean}}(x)}{\mathop{\mathrm{std}}(x)} + y_{\text{bias}}
```

onde $y_{\text{scale}}$ e $y_{\text{bias}}$ vêm de projeções afins de $w$. Normalize por mapa de features e depois reestilize. "Estilo" aqui são as estatísticas de primeira e segunda ordem do mapa de features.

**Ruído por camada.** Ruído Gaussiano de canal único adicionado a cada mapa de features, escalado por um fator aprendido por canal. Controla detalhes estocásticos sem afetar a estrutura global.

**Truque de truncamento.** Na inferência, amostre $z$, calcule $w = \text{mapping}(z)$, então $w' = \hat{w} + \psi \cdot (w - \hat{w})$, onde $\hat{w}$ é a média de $w$ ao longo de muitas amostras. $\psi < 1$ troca diversidade por qualidade. Quase toda demo de StyleGAN usa $\psi \approx 0.7$.

## StyleGAN 1 → 2 → 3

| Versão | Ano | Inovação |
|--------|-----|----------|
| StyleGAN | 2019 | Rede de mapeamento + AdaIN + ruído + crescimento progressivo. |
| StyleGAN2 | 2020 | Demodulação de pesos substitui AdaIN (corrige artefatos de gotículas); arquitetura skip/residual; regularização de comprimento de caminho. |
| StyleGAN3 | 2021 | Convolução sem aliasing + kernels equivariantes; elimina texturas grudadas na grade de pixels. |
| StyleGAN-XL | 2022 | Condicional por classe, 1024², ImageNet. |
| R3GAN | 2024 | Reformula com regularização mais forte; fecha a lacuna para difusão no FFHQ-1024 com 20x menos parâmetros. |

Em 2026, StyleGAN3 continua sendo o padrão para (a) fotorrealismo em domínio restrito com alto FPS, (b) adaptação de domínio few-shot (treinar em um novo dataset com 100 imagens, congelar o mapeamento), (c) edição baseada em inversão (encontrar o $w$ que reconstrói uma foto real e depois editar esse $w$). Para text-to-image em domínio aberto, não é a ferramenta — difusão é.

```figure
gx-stylegan-mapping
```

## Construa na prática

`code/main.py` implementa uma "style-GAN lite" simples em 1-D: uma MLP de mapeamento, uma função de síntese que recebe um vetor constante aprendido e o modula com escala/viés derivados de $w$, e ruído por camada. Ela mostra que injetar $w$ via modulação afim iguala ou supera concatenar $z$ na entrada do gerador.

### Passo 1: rede de mapeamento

```python
def mapping(z, M):
    h = z
    for i in range(num_layers):
        h = leaky_relu(add(matmul(M[f"W{i}"], h), M[f"b{i}"]))
    return h
```

### Passo 2: adaptive instance normalization

```python
def adain(x, w_scale, w_bias):
    mu = mean(x)
    sd = std(x)
    x_norm = [(xi - mu) / (sd + 1e-8) for xi in x]
    return [w_scale * xi + w_bias for xi in x_norm]
```

A escala e o viés por mapa de features vêm de $w$ via projeção linear.

### Passo 3: ruído por camada

```python
def add_noise(x, sigma, rng):
    return [xi + sigma * rng.gauss(0, 1) for xi in x]
```

O sigma por canal é aprendível.

## Armadilhas

- **Artefatos de gotículas (Droplet artifacts).** A StyleGAN 1 produzia uma gota borrada nos mapas de features porque o AdaIN zerava a média. A demodulação de pesos da StyleGAN 2 corrige isso escalando os pesos da convolução em vez das ativações.
- **Textura grudada (Texture sticking).** Na StyleGAN 1 e 2, as texturas seguiam as coordenadas dos pixels, não as coordenadas do objeto (visível ao interpolar). As convoluções sem aliasing da StyleGAN 3 corrigem isso com filtros sinc janelados.
- **Cobertura de modos.** O truncamento `ψ < 0.7` fica limpo, mas amostra de um cone estreito; use `ψ = 1.0` se precisar de diversidade.
- **Inversão tem perdas.** Inverter uma foto real para $W$ geralmente é feito por otimização ou por um encoder (e4e, ReStyle, HyperStyle). Os resultados derivam ao longo de muitas iterações.

## Use na prática

| Caso de uso | Abordagem |
|-------------|-----------|
| Rostos humanos fotorrealistas (anime, produto, restrito) | StyleGAN3 FFHQ / fine-tune customizado |
| Edição de rosto a partir de uma foto | Inversão e4e + direções StyleSpace / InterFaceGAN |
| Troca de rosto / reenactment | StyleGAN + encoder + blending |
| Pipelines de avatar | StyleGAN3 com ADA para fine-tune com poucos dados |
| Adaptação de domínio a partir de poucas imagens | Congelar rede de mapeamento, fazer fine-tune na síntese |
| Geração multimodal ou condicionada por texto | Não use — use difusão |

Para demos em nível de produto onde a resposta é "foto do rosto de uma pessoa", StyleGAN vence a difusão no custo de inferência (uma única passagem forward, <10ms em uma 4090) e na nitidez para o mesmo patamar de qualidade.

## Entregue

Salve `outputs/skill-stylegan-inversion.md`. A skill recebe uma foto real e retorna: método de inversão (e4e / ReStyle / HyperStyle), perda latente esperada, orçamento de edição (quão longe em $W$ você pode mover antes de surgirem artefatos) e uma lista de direções de edição conhecidas e confiáveis (idade, expressão, pose).

## Exercícios

1. **Fácil.** Execute `code/main.py` com `adain_on=True` e `adain_on=False`. Compare a dispersão das saídas para um latente fixo vs um latente perturbado.
2. **Médio.** Implemente regularização de mistura (mixing regularization): para um batch de treinamento, calcule $w_a$, $w_b$ e aplique $w_a$ na primeira metade da síntese e $w_b$ na segunda metade. O decoder aprende estilos desemaranhados?
3. **Difícil.** Pegue um modelo StyleGAN3 FFHQ pré-treinado (ffhq-1024.pkl). Encontre a direção em $w$ que controla "sorriso" treinando um SVM em amostras rotuladas; relate o quanto você consegue empurrar antes que a identidade mude.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Rede de mapeamento | "A MLP" | $f: Z \to W$, 8 camadas, desacopla a geometria latente das estatísticas dos dados. |
| Espaço W | "O espaço de estilo" | Saída da rede de mapeamento; aproximadamente desemaranhado. |
| AdaIN | "Adaptive instance norm" | Normaliza o mapa de features e depois aplica escala + viés pela projeção de $w$. |
| Truque de truncamento | "Psi" | $w = \text{mean} + \psi \cdot (w - \text{mean})$, $\psi<1$ troca diversidade por qualidade. |
| Regularização de comprimento de caminho | "PL reg" | Penaliza grandes mudanças na imagem por mudança unitária em $w$; deixa $W$ mais suave. |
| Demodulação de pesos | "A correção da StyleGAN2" | Normaliza os pesos da conv em vez das ativações; elimina artefatos de gotículas. |
| Sem aliasing (Alias-free) | "O truque da StyleGAN3" | Filtros sinc janelados; elimina texturas grudadas na grade de pixels. |
| Inversão | "Encontrar w para uma imagem real" | Otimizar ou codificar $x \to w$ tal que $G(w) \approx x$. |

## Nota de produção: por que a StyleGAN ainda é usada em produção em 2026

A StyleGAN3 em uma 4090 gera um rosto FFHQ de 1024² em menos de 10 ms — `num_steps = 1`, sem decodificação de VAE, sem passagem de cross-attention. Em termos de produção, essa é a latência mínima possível para qualquer gerador de imagem. Um pipeline de SDXL de 50 passos + decodificação de VAE na mesma resolução leva ~3 segundos. Isso é uma **diferença de 300×**, e para produtos de domínio restrito (serviços de avatar, pipelines de documentos de identidade, geração de rostos de banco de imagens) ela vence em TCO.

Duas consequências operacionais:

- **Sem agendador, sem batcher.** Batch estático na ocupação-alvo é ótimo. Continuous batching (essencial para LLMs e difusão) traz zero benefício porque toda requisição consome os mesmos FLOPs.
- **O truncamento `ψ` é o controle de segurança.** `ψ < 0.7` amostra de um cone estreito da imagem da rede de mapeamento. Essa é a única alavanca que a camada de serviço tem sobre a variância das amostras. Abaixe `ψ` em picos de carga, aumente para usuários premium.

## Leitura complementar

- [Karras et al. (2019). A Style-Based Generator Architecture for GANs](https://arxiv.org/abs/1812.04948) — StyleGAN.
- [Karras et al. (2020). Analyzing and Improving the Image Quality of StyleGAN](https://arxiv.org/abs/1912.04958) — StyleGAN2.
- [Karras et al. (2021). Alias-Free Generative Adversarial Networks](https://arxiv.org/abs/2106.12423) — StyleGAN3.
- [Tov et al. (2021). Designing an Encoder for StyleGAN Image Manipulation](https://arxiv.org/abs/2102.02766) — inversão e4e.
- [Sauer et al. (2022). StyleGAN-XL: Scaling StyleGAN to Large Diverse Datasets](https://arxiv.org/abs/2202.00273) — StyleGAN-XL.
- [Huang et al. (2024). R3GAN: The GAN is dead; long live the GAN!](https://arxiv.org/abs/2501.05441) — receita moderna mínima de GAN.
