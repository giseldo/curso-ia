# Inpainting, Outpainting & Edição de Imagem

> Text-to-image cria coisas novas. Inpainting conserta as antigas. Em produção, 70% do trabalho faturável com imagens é edição — trocar um fundo, remover um logotipo, estender a tela, regenerar uma mão. O inpainting é onde a difusão paga as contas.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 8 · 07 (Difusão Latente), Fase 8 · 08 (ControlNet & LoRA)
**Tempo:** ~75 minutos

## O problema

Um cliente envia uma foto perfeita de produto com uma placa distrativa ao fundo. Você quer apagar a placa e deixar todo o resto idêntico pixel a pixel. Você não pode rodar text-to-image do zero — o resultado terá outra cor, outra iluminação, outro ângulo do produto. Você quer regenerar *apenas* a região mascarada, e quer que a regeneração respeite o contexto ao redor.

Isso é inpainting. Variantes:

- **Inpainting.** Regenerar dentro de uma máscara, manter os pixels de fora.
- **Outpainting.** Regenerar fora de uma máscara (ou além da tela), manter o interior.
- **Edição de imagem.** Regenerar a imagem inteira mantendo fidelidade semântica ou estrutural ao original (SDEdit, InstructPix2Pix).

Todo pipeline de difusão em 2026 traz um modo de inpainting. Flux.1-Fill, Stable Diffusion Inpaint, SDXL-Inpaint, DALL-E 3 Edit. Eles funcionam com o mesmo princípio.

## O conceito

![Inpainting: denoising consciente da máscara com reinjeção preservando o contexto](../assets/inpainting.svg)

### A abordagem ingênua (e por que está errada)

Rodar text-to-image padrão com uma máscara. Em cada passo de amostragem, substituir a região não mascarada do latente ruidoso pela imagem limpa com ruído forward. Funciona... mal. Artefatos de borda vazam porque o modelo não tem informação sobre o que há na região mascarada.

### O modelo de inpainting adequado

Treine uma U-Net modificada que recebe 9 canais de entrada em vez de 4:

```
input = concat([ noisy_latent (4ch), encoded_image (4ch), mask (1ch) ], dim=channel)
```

Os canais extras são uma cópia da imagem de origem codificada pelo VAE mais uma máscara de canal único. No treinamento, você mascara regiões aleatórias da imagem e treina o modelo para remover o ruído apenas da região mascarada enquanto a região não mascarada é dada como um sinal de condicionamento limpo. Na inferência, o modelo consegue "ver" o que cerca a região mascarada e produz preenchimentos coerentes.

SD-Inpaint, SDXL-Inpaint e Flux-Fill usam essa entrada de 9 canais (ou análoga). No Diffusers: `StableDiffusionInpaintPipeline`, `FluxFillPipeline`.

### SDEdit (Meng et al., 2022) — edição gratuita

Adicione ruído à imagem de origem até algum `t` intermediário e então rode a cadeia reversa de `t` até 0 com um novo prompt. Sem retreinamento. A escolha do `t` inicial troca fidelidade por liberdade criativa:

- `t/T = 0.3` → quase idêntico à origem, pequenas mudanças estilísticas
- `t/T = 0.6` → edições moderadas, preserva estrutura grosseira
- `t/T = 0.9` → gerado a partir de quase-ruído, preservação mínima da origem

### InstructPix2Pix (Brooks et al., 2023)

Faça fine-tuning de um modelo de difusão em triplas `(input_image, instruction, output_image)`. Na inferência, condicione tanto na imagem de entrada quanto em uma instrução de texto ("deixe ao pôr do sol", "adicione um dragão"). Duas escalas de CFG: escala de imagem e escala de texto.

### RePaint (Lugmayr et al., 2022)

Mantenha um modelo de difusão incondicional padrão. Em cada passo reverso, reamostre — volte ocasionalmente para um estado mais ruidoso e regenere. Evita artefatos de borda. Usado quando você não tem um modelo treinado especificamente para inpainting.

```figure
inpaint-mask-reinject
```

## Construa na prática

`code/main.py` implementa um esquema simples de inpainting 1-D em dados de 5 dimensões. Treinamos um DDPM em dados de mistura 5-D onde cada amostra são 5 floats de um de dois clusters. Na inferência, "mascaramos" 2 das 5 dimensões, injetamos a versão com ruído forward das três não mascaradas em cada passo e regeneramos apenas as dimensões mascaradas.

### Passo 1: dados DDPM 5-D

```python
def sample_data(rng):
    cluster = rng.choice([0, 1])
    center = [-1.0] * 5 if cluster == 0 else [1.0] * 5
    return [c + rng.gauss(0, 0.2) for c in center], cluster
```

### Passo 2: treinar o denoiser em todas as 5 dimensões

DDPM padrão. A rede gera previsão de ruído 5-D para entrada ruidosa 5-D.

### Passo 3: na inferência, reverso consciente da máscara

```python
def inpaint_step(x_t, mask, clean_image, alpha_bars, t, rng):
    # substitui dimensões não mascaradas por uma versão recém-ruidosa da fonte limpa
    a_bar = alpha_bars[t]
    for i in range(len(x_t)):
        if not mask[i]:
            x_t[i] = math.sqrt(a_bar) * clean_image[i] + math.sqrt(1 - a_bar) * rng.gauss(0, 1)
    # ...depois executa o passo reverso normal em x_t
```

Essa é a abordagem ingênua e ela funciona em dados 1-D didáticos. O inpainting real de imagens usa a entrada de 9 canais porque a coerência de textura importa muito mais.

### Passo 4: outpainting

Outpainting é inpainting com a máscara invertida: mascare a nova tela (antes inexistente) e preencha o resto com o original. Objetivo de treinamento idêntico.

## Armadilhas

- **Emendas (Seams).** A abordagem ingênua deixa bordas visíveis porque a informação de gradiente não flui através da máscara. Correção: dilate a máscara em 8-16 pixels, ou use um modelo próprio de inpainting.
- **Vazamento da máscara.** Se a região não mascarada da imagem de condicionamento tiver baixa qualidade ou ruído, ela polui a geração dentro da máscara. Faça denoising ou um leve desfoque.
- **CFG interage com o tamanho da máscara.** CFG alto em uma máscara pequena = mancha saturada. Reduza o CFG para edições pequenas.
- **Penhasco de fidelidade do SDEdit.** Ir de `t/T = 0.5` para `t/T = 0.6` pode fazer perder a identidade do sujeito. Faça varredura (sweep) e salve checkpoints.
- **Desalinhamento do prompt.** O prompt deve descrever a imagem *inteira*, não apenas o conteúdo novo. "Um gato sentado em uma cadeira", não apenas "um gato".

## Use na prática

| Tarefa | Pipeline |
|--------|----------|
| Remover objeto, máscara pequena | SD-Inpaint ou Flux-Fill, prompt padrão |
| Trocar o céu | SD-Inpaint + "céu azul ao pôr do sol" |
| Estender a tela | Modo outpaint do SDXL (suavização de 8px) ou Flux-Fill com máscara de outpaint |
| Regenerar mão / rosto | SD-Inpaint com prompt redescrevendo o sujeito + ControlNet-Openpose |
| Mudar o estilo de uma região | SDEdit em `t/T=0.5` na região mascarada |
| "Deixe ao pôr do sol" | InstructPix2Pix ou Flux-Kontext |
| Troca de fundo | Máscara SAM → SD-Inpaint |
| Fidelidade ultra-alta | Flux-Fill ou GPT-Image (hospedado) para casos mais difíceis |

SAM (Segment Anything da Meta, 2023) + inpainting por difusão é o pipeline de remoção de fundo de 2026. SAM 2 (2024) funciona em vídeo.

## Entregue

Salve `outputs/skill-editing-pipeline.md`. A skill recebe uma imagem original + descrição da edição + máscara opcional (ou prompt SAM) e retorna: abordagem de geração de máscara, modelo base, escalas de CFG (imagem + texto), `t` do SDEdit ou modo de inpainting e checklist de QA.

## Exercícios

1. **Fácil.** Em `code/main.py`, varie a fração de dimensões mascaradas de 0.2 a 0.8. Em qual fração a qualidade do inpainting (resíduo nas dimensões mascaradas) iguala a geração incondicional?
2. **Médio.** Implemente o RePaint: a cada 10º passo reverso, volte 5 passos (adicione ruído) e faça o denoising novamente. Meça se isso reduz o resíduo de borda na extremidade da máscara.
3. **Difícil.** Use o Hugging Face diffusers para comparar: SD 1.5 Inpaint + ControlNet-Openpose vs Flux.1-Fill em 20 tarefas de regeneração de rosto. Pontue separadamente aderência à pose e preservação de identidade.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Inpainting | "Preencher o buraco" | Regenera dentro de uma máscara; mantém os pixels de fora. |
| Outpainting | "Estender a tela" | Regenera fora da tela; mantém o interior. |
| U-Net de 9 canais | "Modelo próprio de inpainting" | U-Net com `noisy \| encoded-source \| mask` como entrada. |
| SDEdit | "Img2img com nível de ruído" | Adiciona ruído até o tempo `t`, faz denoising com novo prompt. |
| InstructPix2Pix | "Edições apenas por texto" | Difusão com fine-tuning em triplas (imagem, instrução, saída). |
| RePaint | "Sem retreinamento" | Re-adiciona ruído periodicamente durante o reverso para reduzir emendas. |
| SAM | "Segment Anything" | Gerador de máscara por cliques ou caixas; combina com inpaint. |
| Flux-Kontext | "Editar com contexto" | Variante do Flux que aceita imagem de referência + instrução para edições. |

## Nota de produção: pipelines de edição são sensíveis à latência

Usuários editando uma imagem esperam idas e vindas abaixo de 5 segundos. Um SDXL-Inpaint de 30 passos em 1024² leva 3-4 s em uma L4, mais geração de máscara SAM (~200 ms) e encode/decode do VAE (~500 ms combinados). Em termos de produção, isso é limitado por TTFT em vez de throughput — batch 1, baixa concorrência, minimize cada estágio:

- **SAM-H é o lento.** SAM-H em 1024² leva ~200 ms; SAM-ViT-B leva ~40 ms com perda mínima de qualidade. SAM 2 (vídeo) adiciona overhead temporal; não o use para edições de imagem única.
- **Pule o encode quando possível.** `pipe.image_processor.preprocess(img)` codifica para latentes. Se você já tem os latentes da geração anterior (típico em UIs de edição iterativa), passe-os diretamente via `latents=...` para pular um encode do VAE.
- **Dilatação de máscara também importa para throughput.** Uma máscara pequena significa que a maior parte do forward pass da U-Net é desperdiçada (os pixels não mascarados são fixados de qualquer jeito). O `StableDiffusionInpaintPipeline` do `diffusers` roda a U-Net inteira independentemente; apenas as variantes próprias de inpaint de 9 canais exploram computação mascarada.
- **Flux-Kontext é a resposta de 2025.** Uma única passagem forward sobre `(source_image, instruction)` — sem máscara separada, sem varredura de ruído do SDEdit. Em uma H100, entrega uma edição em ~1.5 s. A lição arquitetural: colapse os estágios.

## Leitura complementar

- [Lugmayr et al. (2022). RePaint: Inpainting using Denoising Diffusion Probabilistic Models](https://arxiv.org/abs/2201.09865) — inpainting sem treinamento.
- [Meng et al. (2022). SDEdit: Guided Image Synthesis and Editing with Stochastic Differential Equations](https://arxiv.org/abs/2108.01073) — SDEdit.
- [Brooks, Holynski, Efros (2023). InstructPix2Pix](https://arxiv.org/abs/2211.09800) — edição por instrução em texto.
- [Kirillov et al. (2023). Segment Anything](https://arxiv.org/abs/2304.02643) — SAM, a fonte de máscaras.
- [Ravi et al. (2024). SAM 2: Segment Anything in Images and Videos](https://arxiv.org/abs/2408.00714) — SAM para vídeo.
- [Hertz et al. (2022). Prompt-to-Prompt Image Editing with Cross-Attention Control](https://arxiv.org/abs/2208.01626) — edição em nível de atenção.
- [Black Forest Labs (2024). Flux.1-Fill and Flux.1-Kontext](https://blackforestlabs.ai/flux-1-tools/) — ferramental de 2024.
