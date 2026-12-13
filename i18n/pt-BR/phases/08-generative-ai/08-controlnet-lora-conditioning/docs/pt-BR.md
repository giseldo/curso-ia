# ControlNet, LoRA & Condicionamento

> Texto sozinho é um sinal de controle desajeitado. O ControlNet permite clonar um modelo de difusão pré-treinado e guiá-lo com um mapa de profundidade, esqueleto de pose, rabisco ou imagem de bordas. O LoRA permite fazer fine-tuning de um modelo de 2B parâmetros treinando 10 milhões de parâmetros. Juntos, eles transformaram o Stable Diffusion de um brinquedo no pipeline de imagem de 2026 que roda em toda agência.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 8 · 07 (Difusão Latente), Fase 10 (LLMs do Zero — para a base de LoRA)
**Tempo:** ~75 minutos

## O problema

Um prompt como "uma mulher de vestido vermelho passeando com um cachorro em uma rua movimentada" não dá ao modelo nenhuma informação sobre *onde* o cachorro está, *em qual pose* a mulher está, ou *a perspectiva* da rua. O texto fixa cerca de 10% do que você precisa para especificar uma imagem. O resto é visual e não pode ser descrito com eficiência em palavras.

Treinar um novo modelo condicional do zero para cada sinal (pose, profundidade, canny, segmentação) é proibitivo. Você quer manter o backbone SDXL de 2.6B parâmetros congelado, acoplar uma pequena rede lateral que lê o condicionamento e fazê-la ajustar suavemente as features intermediárias do backbone. Isso é o ControlNet.

Você também quer ensinar ao modelo novos conceitos (seu rosto, seu produto, seu estilo) sem retreinar o modelo inteiro. Você quer um delta 100x menor. Isso é o LoRA — adaptadores de baixo posto (low-rank) que se conectam aos pesos de atenção existentes.

ControlNet + LoRA + texto = o kit de ferramentas do profissional de 2026. A maioria dos pipelines de imagem em produção empilha 2-5 LoRAs, 1-3 ControlNets e um IP-Adapter sobre uma base SDXL / SD3 / Flux.

## O conceito

![ControlNet clona o encoder; LoRA adiciona deltas de baixo posto](../assets/controlnet-lora.svg)

### ControlNet (Zhang et al., 2023)

Pegue um SD pré-treinado. *Clone* a metade do encoder da U-Net. Congele o original. Treine o clone para aceitar uma entrada de condicionamento extra (bordas, profundidade, pose). Conecte o clone de volta à metade do decoder do original com conexões de atalho *zero-convolution* (convoluções 1×1 inicializadas em zero — começam como no-op e aprendem um delta).

```
SD U-Net decoder:   ... ← orig_enc_features + zero_conv(controlnet_enc(condition))
```

A inicialização zero-conv significa que o ControlNet começa como identidade — sem causar dano mesmo antes do treinamento. Treine em 1M de triplas (prompt, condição, imagem) com a perda padrão de difusão.

ControlNets por modalidade são distribuídos como pequenos modelos auxiliares (~360M para SDXL, ~70M para SD 1.5). Você pode compô-los na inferência:

```
features += weight_a * control_a(depth) + weight_b * control_b(pose)
```

### LoRA (Hu et al., 2021)

Para qualquer camada linear $W \in \mathbb{R}^{d \times d}$ no modelo, congele $W$ e adicione um delta de baixo posto:

```math
W' = W + \Delta W, \quad \Delta W = B A, \quad A \in \mathbb{R}^{r \times d}, \quad B \in \mathbb{R}^{d \times r}
```

com $r \ll d$. Posto (rank) 4-16 é o padrão para atenção, posto 64-128 para fine-tunes pesados. Número de novos parâmetros: $2 \cdot d \cdot r$ em vez de $d^2$. Para atenção do SDXL com $d=640$, $r=16$: 20k parâmetros por adaptador em vez de 410k — uma redução de 20x. Em todo o modelo: uma LoRA costuma ter 20-200MB contra os 5GB da base.

Na inferência você pode escalar a LoRA: $W' = W + \alpha \cdot B A$. $\alpha = 0.5\text{-}1.5$ é o normal. Múltiplas LoRAs se empilham de forma aditiva (com a ressalva habitual de que interagem de maneiras não lineares).

### IP-Adapter (Ye et al., 2023)

Um pequeno adaptador que aceita uma *imagem* como condicionamento (junto com texto). Usa o encoder de imagem CLIP para produzir tokens de imagem e os injeta na cross-attention ao lado dos tokens de texto. ~20MB por modelo base. Permite fazer "gere uma imagem no estilo desta referência" sem precisar de uma LoRA.

## Matriz de composabilidade

| Ferramenta | O que controla | Tamanho | Quando usar |
|------------|----------------|---------|-------------|
| ControlNet | Estrutura espacial (pose, profundidade, bordas) | 70-360MB | Layout exato, composição |
| LoRA | Estilo, sujeito, conceito | 20-200MB | Personalização, estilo |
| IP-Adapter | Estilo ou sujeito a partir de imagem de referência | 20MB | Nenhum texto consegue descrever o visual |
| Textual Inversion | Conceito único como um novo token | 10KB | Legado, quase todo substituído por LoRA |
| DreamBooth | Fine-tune completo em um sujeito | 2-5GB | Identidade forte, alta computação |
| T2I-Adapter | Alternativa mais leve ao ControlNet | 70MB | Dispositivos de borda, orçamento de inferência |

ControlNet ≈ espacial. LoRA ≈ semântico. Use ambos.

```figure
v4-controlnet-zero
```

## Construa na prática

`code/main.py` simula os dois mecanismos em 1-D:

1. **LoRA.** Uma camada linear pré-treinada $W$. Congele-a. Treine um $BA$ de baixo posto tal que $W + BA$ corresponda a uma camada linear alvo. Mostre que $r = 1$ já basta para aprender perfeitamente uma correção de posto 1.

2. **ControlNet-lite.** Um preditor "base congelado" e uma "rede lateral" que lê um sinal extra. A saída da rede lateral é controlada por um escalar aprendível inicializado em zero (nossa versão de zero-conv). Treine e observe o gate subir.

### Passo 1: matemática da LoRA

```python
def lora(W, A, B, x, alpha=1.0):
    # W está congelado; A, B são os fatores treináveis de baixo posto.
    return [W[i][j] * x[j] for i, j in ...] + alpha * (B @ (A @ x))
```

### Passo 2: rede lateral inicializada em zero

```python
side_out = control_net(x, condition)
gated = gate * side_out  # gate inicializado em 0
h = base(x) + gated
```

No passo 0, a saída é idêntica à base. O início do treinamento atualiza `gate` devagar — sem deriva catastrófica.

## Armadilhas

- **Superescalar LoRAs.** $\alpha = 2$ ou $\alpha = 3$ é um hack comum de "deixar mais forte" que produz saídas superestilizadas / quebradas. Mantenha $\alpha \le 1.5$.
- **Conflito de pesos no ControlNet.** Usar um ControlNet de Pose com peso 1.0 e um ControlNet de Profundidade com peso 1.0 geralmente exagera. Soma dos pesos ≈ 1.0 é um padrão seguro.
- **LoRA na base errada.** LoRAs de SDXL silenciosamente não fazem nada no SD 1.5 porque as dimensões de atenção não batem. O Diffusers emite aviso a partir da versão 0.30+.
- **Deriva do Textual Inversion.** Tokens treinados em um checkpoint derivam bastante em outro. LoRA é mais portável.
- **Fusão de pesos da LoRA e armazenamento.** Você pode fundir (bake) uma LoRA nos pesos do modelo base para inferência mais rápida (sem adição em tempo de execução), mas perde a capacidade de escalar $\alpha$ em runtime. Mantenha ambas as versões.

## Use na prática

| Objetivo | Pipeline em 2026 |
|----------|------------------|
| Reproduzir o estilo de arte de uma marca | LoRA treinada em ~30 imagens selecionadas com posto 32 |
| Colocar meu rosto em uma imagem gerada | DreamBooth ou LoRA + IP-Adapter-FaceID |
| Pose específica + prompt | ControlNet-Openpose + SDXL + texto |
| Composição consciente de profundidade | ControlNet-Depth + SD3 |
| Referência + prompt | IP-Adapter + texto |
| Layout exato | ControlNet-Scribble ou ControlNet-Canny |
| Troca de fundo | ControlNet-Seg + Inpainting (Lição 09) |
| Estilo rápido em 1 passo | LCM-LoRA no SDXL-Turbo |

## Entregue

Salve `outputs/skill-sd-toolkit-composer.md`. A skill recebe uma tarefa (ativos de entrada: prompt, imagem de referência opcional, pose opcional, profundidade opcional, rabisco opcional) e retorna a stack de ferramentas, pesos e um protocolo de seed reproduzível.

## Exercícios

1. **Fácil.** Em `code/main.py`, varie o posto `r` da LoRA de 1 a 4. Em qual posto a LoRA iguala exatamente um delta alvo de posto 2?
2. **Médio.** Treine duas LoRAs separadas em duas transformações-alvo. Carregue ambas juntas e mostre sua interação aditiva. Quando a interação quebra a linearidade?
3. **Difícil.** Use diffusers para empilhar: SDXL-base + Canny-ControlNet (peso 0.8) + uma LoRA de estilo ($\alpha$ 0.8) + IP-Adapter (peso 0.6). Meça o trade-off entre FID e aderência ao prompt conforme os pesos da pilha variam.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| ControlNet | "Controle espacial" | Encoder clonado + skips zero-conv; lê uma imagem de condicionamento. |
| Zero convolution | "Começa como identidade" | Conv 1×1 inicializada em zero; ControlNet começa como no-op. |
| LoRA | "Adaptador de baixo posto" | $W + BA$, $r \ll d$; 100x menos parâmetros que um fine-tune completo. |
| posto r (rank r) | "O botão de ajuste" | Compressão da LoRA; 4-16 típico, 64+ para personalização pesada. |
| $\alpha$ | "Força da LoRA" | Escala em tempo de execução do delta da LoRA. |
| IP-Adapter | "Imagem de referência" | Pequeno adaptador de condicionamento por imagem via tokens CLIP-image. |
| DreamBooth | "Fine-tune completo do sujeito" | Treina o modelo completo em ~30 imagens de um sujeito. |
| Textual Inversion | "Novo token" | Aprende apenas um novo embedding de palavra; legado, quase substituído. |

## Nota de produção: trocas de LoRA, trilhas de ControlNet, atendimento multi-tenant

Um SaaS real de text-to-image serve centenas de LoRAs e uma dúzia de ControlNets sobre o mesmo checkpoint base. O problema de atendimento se parece muito com o multi-tenancy de LLMs (a literatura de produção cobre o caso de LLM sob continuous batching e LoRAX / S-LoRA):

- **Troque LoRAs a quente (hot-swap), não funda.** Fundir $W' = W + \alpha \cdot B \cdot A$ na base dá uma inferência por passo ~3-5% mais rápida, mas congela $\alpha$ e a base. Mantenha as LoRAs quentes na VRAM como deltas de posto r; o diffusers expõe `pipe.load_lora_weights()` + `pipe.set_adapters([...], adapter_weights=[...])` para ativação por requisição. O custo de troca são os `2 · d · r · num_layers` pesos — escala de MB, sub-segundo.
- **ControlNet como uma segunda trilha de atenção.** O encoder clonado roda em paralelo com a base. Dois ControlNets com peso 1.0 cada = duas passagens forward extras por passo, não uma passagem fundida. A margem para tamanho de batch cai quadraticamente. Orce ~1.5× de custo por passo para cada ControlNet ativo.
- **LoRAs quantizadas também.** Se você quantizou a base (veja a Lição 07, Flux em 8GB), o delta da LoRA também quantiza bem para 8 bits ou 4 bits. O carregamento estilo QLoRA permite empilhar 5-10 LoRAs sobre uma base Flux de 4 bits sem estourar a memória.

Específico do Flux: o notebook de Flux-em-8GB do Niels quantiza a base para 4 bits; empilhar uma LoRA de estilo (`pipe.load_lora_weights("user/style-lora")`) nessa base quantizada com `weight_name="pytorch_lora_weights.safetensors"` continua funcionando. Essa é a receita que a maioria das agências de SaaS entrega em 2026.

## Leitura complementar

- [Zhang, Rao, Agrawala (2023). Adding Conditional Control to Text-to-Image Diffusion Models](https://arxiv.org/abs/2302.05543) — ControlNet.
- [Hu et al. (2021). LoRA: Low-Rank Adaptation of Large Language Models](https://arxiv.org/abs/2106.09685) — LoRA (originalmente para LLMs; portado para difusão).
- [Ye et al. (2023). IP-Adapter: Text Compatible Image Prompt Adapter](https://arxiv.org/abs/2308.06721) — IP-Adapter.
- [Mou et al. (2023). T2I-Adapter: Learning Adapters to Dig Out More Controllable Ability](https://arxiv.org/abs/2302.08453) — alternativa mais leve ao ControlNet.
- [Ruiz et al. (2023). DreamBooth: Fine Tuning Text-to-Image Diffusion Models for Subject-Driven Generation](https://arxiv.org/abs/2208.12242) — DreamBooth.
- [HuggingFace Diffusers — ControlNet / LoRA / IP-Adapter docs](https://huggingface.co/docs/diffusers/training/controlnet) — pipelines de referência.
