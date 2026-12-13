# Geração 3D

> 3D é a modalidade em que a alavancagem de 2D-para-3D é mais forte. A virada de 2023 foi o 3D Gaussian Splatting. O avanço generativo de 2024-2026 empilha difusão multi-vista + reconstrução 3D por cima para produzir objetos e cenas a partir de um único prompt ou foto.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 4 (Visão), Fase 8 · 07 (Difusão Latente)
**Tempo:** ~45 minutos

## O problema

Conteúdo 3D é doloroso:

- **Representação.** Malhas (meshes), nuvens de pontos, grades de voxels, campos de distância com sinal (SDFs), campos de radiância neurais (NeRFs), Gaussianas 3D. Cada um tem seus trade-offs.
- **Escassez de dados.** O ImageNet tem 14M de imagens. O maior dataset 3D limpo (Objaverse-XL, 2023) tem ~10M de objetos, a maioria de baixa qualidade.
- **Memória.** Uma grade de voxels 512³ tem 128M de voxels; um NeRF de cena útil precisa de 1M de amostras/raio. Geração é mais difícil do que reconstrução.
- **Supervisão.** Para uma imagem 2D você tem os pixels. Para 3D você normalmente tem um punhado de vistas 2D e precisa elevar para 3D.

A stack de 2026 separa os dois problemas. Primeiro, gere *imagens 2D multi-vista* com um modelo de difusão. Segundo, ajuste uma *representação 3D* (geralmente Gaussian splatting) a essas imagens.

## O conceito

![Geração 3D: difusão multi-vista + reconstrução 3D](../assets/3d-generation.svg)

### Representação: 3D Gaussian Splatting (Kerbl et al., 2023)

Represente uma cena como uma nuvem de ~1M de Gaussianas 3D. Cada uma tem 59 parâmetros: posição (3), covariância (6, ou quatérnio 4 + escala 3), opacidade (1), cor por harmônicos esféricos (48 no grau 3, 3 no grau 0).

Renderização = projeção + composição alfa (alpha-compositing). Rápido (~100 fps em 1080p em uma 4090). Diferenciável. Ajustado por descida do gradiente contra fotos de referência (ground-truth). Uma cena se ajusta em 5-30 minutos em uma GPU de consumidor.

Duas inovações de 2023-2024 por cima:
- **Gaussian splats generativos.** Modelos como LGM, LRM e InstantMesh preveem uma nuvem Gaussiana diretamente a partir de uma ou poucas imagens.
- **4D Gaussian Splatting.** Gaussianas com deslocamentos por quadro para cenas dinâmicas.

### Difusão multi-vista

Faça fine-tuning de um modelo de difusão de imagem pré-treinado para gerar múltiplas vistas consistentes do mesmo objeto a partir de um prompt de texto ou de uma única imagem. Zero123 (Liu et al., 2023), MVDream (Shi et al., 2023), SV3D (Stability, 2024), CAT3D (Google, 2024). Geralmente geram 4-16 vistas ao redor do objeto, elevadas para 3D via Gaussian splatting ou NeRF.

### Pipelines Text-to-3D

| Modelo | Entrada | Saída | Tempo |
|--------|---------|-------|-------|
| DreamFusion (2022) | texto | NeRF via SDS | ~1 hora por ativo |
| Magic3D | texto | malha + textura | ~40 min |
| Shap-E (OpenAI, 2023) | texto | 3D implícito | ~1 min |
| SJC / ProlificDreamer | texto | NeRF / malha | ~30 min |
| LRM (Meta, 2023) | imagem | triplane | ~5 s |
| InstantMesh (2024) | imagem | malha | ~10 s |
| SV3D (Stability, 2024) | imagem | novas vistas | ~2 min |
| CAT3D (Google, 2024) | 1-64 imagens | NeRF 3D | ~1 min |
| TripoSR (2024) | imagem | malha | ~1 s |
| Meshy 4 (2025) | texto + imagem | malha PBR | ~30 s |
| Rodin Gen-1.5 (2025) | texto + imagem | malha PBR | ~60 s |
| Tencent Hunyuan3D 2.0 (2025) | imagem | malha | ~30 s |

Direção de 2025-2026: modelos diretos de text-to-mesh com materiais PBR adequados para motores de jogos. O passo intermediário de difusão multi-vista continua sendo a receita de melhor desempenho para objetos gerais.

### NeRF (para contexto)

Neural Radiance Field (Mildenhall et al., 2020). Uma pequena MLP recebe `(x, y, z, direção de visão)` e gera `(cor, densidade)`. Renderiza integrando ao longo dos raios. Supera a síntese de novas vistas baseada em malha em qualidade, mas é 100-1000x mais lento para renderizar. Substituído pelo Gaussian splatting na maioria dos usos em tempo real, mas ainda dominante em pesquisa.

```figure
v4-3d-multiview
```

## Construa na prática

`code/main.py` implementa um ajuste didático de "Gaussian splatting" 2D: representa uma imagem-alvo sintética (um gradiente suave) como uma soma de splats Gaussianos 2D. Otimiza posições, cores e covariâncias por descida do gradiente para corresponder ao alvo. Você vê as duas operações centrais: renderização forward (splat + composição alfa) e ajuste por descida do gradiente.

### Passo 1: splat Gaussiano 2D

```python
def gaussian_at(x, y, gaussian):
    px, py = gaussian["pos"]
    sigma = gaussian["sigma"]
    d2 = (x - px) ** 2 + (y - py) ** 2
    return math.exp(-d2 / (2 * sigma * sigma))
```

### Passo 2: renderizar somando splats

```python
def render(image_size, gaussians):
    img = [[0.0] * image_size for _ in range(image_size)]
    for g in gaussians:
        for y in range(image_size):
            for x in range(image_size):
                img[y][x] += g["color"] * gaussian_at(x, y, g)
    return img
```

O 3D Gaussian splatting real ordena as Gaussianas por profundidade e faz composição alfa em ordem. Nosso exemplo 2D apenas soma.

### Passo 3: ajustar por descida do gradiente

```python
for step in range(steps):
    pred = render(size, gaussians)
    loss = mse(pred, target)
    gradients = compute_grads(pred, target, gaussians)
    update(gaussians, gradients, lr)
```

## Armadilhas

- **Inconsistência de vista.** Se você gerar 4 vistas independentemente e elas discordarem sobre a estrutura do objeto, o ajuste 3D fica borrado. Correção: difusão multi-vista com atenção compartilhada.
- **Alucinação do lado de trás.** Imagem única → 3D precisa inventar o lado não visto. A qualidade varia drasticamente.
- **Explosão de splats Gaussianos.** Treinamento sem restrições cresce para 10M de splats e faz overfit. Heurísticas de densificação + poda (do artigo original de 3D-GS) são essenciais.
- **Problemas de topologia.** Malhas vindas de campos implícitos (SDFs) frequentemente têm buracos ou autointerseções. Execute um remesher (por exemplo, o voxel remesh do Blender) antes de entregar.
- **Licença dos dados de treinamento.** O Objaverse tem licenças mistas; o uso comercial varia por modelo.

## Use na prática

| Tarefa | Escolha em 2026 |
|--------|-----------------|
| Reconstrução de cena a partir de fotos | Gaussian splatting (3DGS, Gsplat, Scaniverse) |
| Objeto text-to-3D para jogos | Meshy 4 ou Rodin Gen-1.5 (saída PBR) |
| Image-to-3D | Hunyuan3D 2.0, TripoSR, InstantMesh |
| Síntese de novas vistas a partir de poucas imagens | CAT3D, SV3D |
| Reconstrução de cena dinâmica | 4D Gaussian Splatting |
| Avatar / humano vestido | Gaussian Avatar, HUGS |
| Pesquisa / SOTA | O que tiver saído na semana passada |

Para entregar 3D em produção em um pipeline de jogo ou e-commerce: Meshy 4 ou Rodin Gen-1.5 geram malhas PBR que vão direto para Unity / Unreal.

## Entregue

Salve `outputs/skill-3d-pipeline.md`. A skill recebe um briefing 3D (entrada: texto / uma imagem / poucas imagens; saída: malha / splat / NeRF; uso: render / jogo / VR) e retorna: pipeline (difusão multi-vista + ajuste, ou modelo direto de malha), modelo base, orçamento de iterações, pós-processamento de topologia e canais de material necessários.

## Exercícios

1. **Fácil.** Execute `code/main.py` com 4, 16, 64 Gaussianas. Relate o MSE final em relação ao alvo.
2. **Médio.** Estenda para Gaussianas coloridas (RGB). Confirme que a reconstrução corresponde ao padrão de cor alvo.
3. **Difícil.** Usando gsplat ou Nerfstudio, reconstrua um objeto real a partir de uma captura de 50 fotos. Relate o tempo de ajuste e o SSIM final em vistas reservadas.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| 3D Gaussian Splatting | "3DGS" | Cena como nuvem de Gaussianas 3D; renderização diferenciável por composição alfa. |
| NeRF | "Neural radiance field" | MLP que gera cor + densidade em um ponto 3D; renderiza por integração de raios. |
| Triplane | "Três planos 2-D" | Fatora o 3D em três grades de features 2-D alinhadas aos eixos; mais barato que volumétrico. |
| SDS | "Score distillation sampling" | Treina modelo 3D usando o score de difusão 2D como pseudo-gradiente. |
| Difusão multi-vista | "Muitas vistas de uma vez" | Modelo de difusão que gera um batch de vistas de câmera consistentes. |
| PBR | "Physically-based rendering" | Material com canais albedo, roughness, metallic e normal. |
| Densificação | "Crescer splats" | Heurística de treinamento do 3DGS: dividir / clonar splats em regiões de alto gradiente. |

## Nota de produção: o 3D ainda não tem um substrato compartilhado

Diferente de imagem (difusão latente + DiT) e vídeo (DiT espaço-temporal), o 3D não tem um único runtime dominante em 2026. A árvore de decisão de produção se bifurca na representação:

- **NeRF / triplane.** A inferência é ray-marching + um forward de MLP por amostra. Um render 512² exige milhões de forwards de MLP. Agrupe as amostras de raios em batch agressivamente; SDPA/xformers se aplicam.
- **Difusão multi-vista + reconstrução LRM.** Pipeline de dois estágios. O Estágio 1 (DiT multi-vista) é um servidor de difusão exatamente como na Lição 07. O Estágio 2 (transformer LRM) é uma passagem forward em um passo sobre as vistas. O perfil geral de latência é "difusão + one-shot" — escolha as primitivas de atendimento por estágio de acordo.
- **SDS / DreamFusion.** Otimização por ativo, não inferência. Construa jobs assíncronos, não handlers de requisição.

Para a maioria dos produtos de 2026, a resposta certa é "rodar um modelo de difusão multi-vista sob demanda, reconstruir para 3DGS de forma assíncrona, servir o 3DGS para visualização em tempo real". Isso divide a carga de forma limpa entre um servidor de inferência em GPU (rápido) e um otimizador offline (lento).

## Leitura complementar

- [Mildenhall et al. (2020). NeRF: Representing Scenes as Neural Radiance Fields](https://arxiv.org/abs/2003.08934) — NeRF.
- [Kerbl et al. (2023). 3D Gaussian Splatting for Real-Time Radiance Field Rendering](https://arxiv.org/abs/2308.04079) — 3DGS.
- [Poole et al. (2022). DreamFusion: Text-to-3D using 2D Diffusion](https://arxiv.org/abs/2209.14988) — SDS.
- [Liu et al. (2023). Zero-1-to-3: Zero-shot One Image to 3D Object](https://arxiv.org/abs/2303.11328) — Zero123.
- [Shi et al. (2023). MVDream](https://arxiv.org/abs/2308.16512) — difusão multi-vista.
- [Hong et al. (2023). LRM: Large Reconstruction Model for Single Image to 3D](https://arxiv.org/abs/2311.04400) — LRM.
- [Gao et al. (2024). CAT3D: Create Anything in 3D with Multi-View Diffusion Models](https://arxiv.org/abs/2405.10314) — CAT3D.
- [Stability AI (2024). Stable Video 3D (SV3D)](https://stability.ai/research/sv3d-novel-multi-view-synthesis-and-3d-generation-from-a-single-image-using-latent-video-diffusion) — SV3D.
