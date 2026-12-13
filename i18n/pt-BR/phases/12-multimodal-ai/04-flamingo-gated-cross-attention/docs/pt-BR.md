# Flamingo e Atenção Cruzada com Gate para VLMs Few-Shot

> O Flamingo da DeepMind (2022) fez duas coisas antes de todo mundo. Mostrou que um único modelo conseguia processar sequências arbitrariamente intercaladas de imagens, vídeos e texto. E mostrou que VLMs conseguiam aprender em contexto — dê um prompt few-shot com três pares de exemplo (imagem, legenda) e o modelo legenda uma nova imagem sem nenhum passo de gradiente. O mecanismo: camadas de atenção cruzada com gate (gated cross-attention), inseridas entre as camadas existentes do LLM congelado, com um gate tanh treinável que começa em zero para que a capacidade textual do LLM seja preservada na inicialização. Esta lição percorre o Perceiver resampler e a arquitetura de atenção cruzada com gate do Flamingo — o ancestral das entradas intercaladas do Gemini e dos tokens visuais do Idefics2.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, demo de atenção cruzada com gate + Perceiver resampler)
**Pré-requisitos:** Fase 12 · 03 (BLIP-2 Q-Former)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Explicar como a atenção cruzada com gate preserva a capacidade textual de um LLM congelado na inicialização via `tanh(gate) = 0`.
- Percorrer um Perceiver resampler: N patches de imagem → K "latentes" fixos via atenção cruzada.
- Descrever como o Flamingo lida com sequências intercaladas imagem-texto com mascaramento causal que respeita o posicionamento das imagens.
- Reproduzir uma estrutura de prompt multimodal few-shot (3 exemplos imagem-legenda e depois uma imagem de consulta).

## O problema

O BLIP-2 alimenta 32 tokens visuais na camada de entrada de um LLM congelado. Funciona para uma imagem por prompt. Mas e se você quiser alimentar *muitas* imagens intercaladas com texto, como em "aqui está a imagem A, legende-a; aqui está a imagem B, legende-a; agora aqui está a imagem C, legende-a"? A autoatenção do LLM precisaria lidar com tokens de imagem e tokens de texto em um único fluxo, e a questão de quais posições podem atender a quais imagens fica delicada.

A resposta do Flamingo: não mude o fluxo de entrada do LLM de forma alguma. Insira camadas extras de atenção cruzada entre blocos existentes do LLM. Tokens de texto continuam fluindo pela autoatenção causal do LLM como sempre. A cada poucos blocos do LLM, tokens de texto também fazem atenção cruzada com características de imagem por meio de uma nova camada com gate. O gate (inicializado em zero) significa que no passo zero as novas camadas são no-ops — o modelo se comporta exatamente como o LLM pré-treinado. Conforme o treinamento avança, o gate se abre e a informação visual começa a fluir.

A segunda pergunta que o Flamingo respondeu: como lidar com um número variável de imagens (0, 1 ou muitas) por prompt? Um Perceiver resampler — um pequeno módulo de atenção cruzada que recebe qualquer número de patches que você tiver e produz um número fixo de tokens latentes visuais por imagem. O total cresce com a contagem de imagens, mas cada token de texto lê apenas os latentes de uma imagem, então o que qualquer token de texto único vê na atenção cruzada tem o mesmo formato independentemente de quantas imagens há no prompt.

## O conceito

### O LLM congelado

O Flamingo começa com um LLM Chinchilla 70B congelado. Todos os 70B de pesos intactos. A autoatenção de texto e a FFN existentes operam normalmente.

### Perceiver resampler

Para cada imagem no prompt, o ViT produz $N$ patch tokens. O Perceiver resampler tem $K$ latentes treináveis fixos (o Flamingo usa $K=64$). Cada bloco do resampler tem duas subetapas:

1. Atenção cruzada: os $K$ latentes atendem sobre os $N$ patch tokens (Q dos latentes, K/V dos patches).
2. Autoatenção + FFN dentro dos latentes.

Após 6 blocos do resampler, a saída são $K=64$ tokens visuais de dimensão 1024, independentemente de quantos patches o ViT produziu. Uma imagem 224x224 (196 patches) e uma imagem 480x480 (900 patches) saem ambas como 64 tokens do resampler.

Para vídeo, o resampler é aplicado temporalmente: os patches de cada quadro produzem 64 latentes, e uma codificação posicional temporal permite que o modelo distinga $t=0$ de $t=N$. O vídeo completo se torna $T \cdot 64$ tokens visuais.

### Atenção cruzada com gate

Entre cada $M$ camadas do LLM congelado (o Flamingo usa $M=4$), insira um novo bloco de atenção cruzada com gate:

```
x_after_llm_block = llm_block(x_before)
cross = cross_attn(x_after, resampler_output)
gated = tanh(alpha) * cross + x_after
x_before_next_block = gated
```

- `alpha` é um escalar treinável inicializado em zero.
- `tanh(0) = 0`, então na inicialização o ramo com gate contribui zero.
- Conforme `alpha` se afasta de zero, a contribuição da atenção cruzada cresce suavemente.
- A conexão residual significa que mesmo um gate totalmente aberto não sobrescreve a representação textual do LLM; ele apenas adiciona informação visual por cima.

Essa é a escolha de projeto mais importante do Flamingo: o condicionamento visual é aditivo, controlado por gate e zero na inicialização. Um Flamingo no passo 0 é um Chinchilla 70B perfeito em entradas apenas de texto.

### Atenção cruzada mascarada para entradas intercaladas

Em um prompt como "<image A> legenda A <image B> legenda B <image C> ?", cada token de texto deve ver apenas imagens que vieram antes dele na sequência. A máscara de atenção cruzada impõe: o token de texto na posição `t` atende apenas aos tokens do resampler da imagem `i_t`, onde `i_t` é a imagem mais recente antes da posição `t`; tokens de todas as outras imagens são mascarados. "Vê apenas a última imagem precedente" ou "vê todas as imagens precedentes" são ambas escolhas válidas; o Flamingo escolheu a primeira.

### Aprendizado few-shot em contexto

Um prompt do Flamingo se parece com:

```
<image1> A photo of a cat. <image2> A photo of a dog. <image3> A photo of a
```

O modelo vê o padrão de preenchimento e emite "bird" (ou o que a image3 mostrar). Sem passos de gradiente. A capacidade de aprendizado em contexto do LLM congelado atravessa a atenção cruzada com gate — essa é a sacada final do artigo e o motivo de sua importância.

### Dados de treinamento

O Flamingo treinou em três conjuntos de dados:

1. MultiModal MassiveWeb (M3W): 43M de páginas web com imagens e texto intercalados, reconstruindo a ordem de leitura.
2. Image-Text Pairs: ALIGN (1,8B de pares) mais LTIP (312M de pares), cerca de 2,1B de pares no total.
3. Video-Text Pairs (VTP): 27M de clipes de vídeo curtos.

OBELICS (2023) é uma reprodução aberta do corpus web intercalado, no qual Idefics, Idefics2 e a maioria dos modelos abertos "estilo Flamingo" treinam.

### OpenFlamingo e Otter

OpenFlamingo (2023) é a reprodução aberta. Arquitetura idêntica (Perceiver resampler + atenção cruzada com gate sobre LLaMA ou MPT congelados). Checkpoints em 3B, 4B, 9B. A qualidade fica atrás do Flamingo devido ao LLM base menor e menos dados.

Otter (2023) constrói sobre o OpenFlamingo com ajuste por instrução no MIMIC-IT (um conjunto de dados de instruções multimodais), mostrando que a atenção cruzada com gate também funciona para seguir instruções.

### Os descendentes

- Idefics / Idefics2 / Idefics3: linhagem de atenção cruzada com gate da Hugging Face, progressivamente mais simples (Idefics2 abandonou o resampler em favor de patch tokens diretos com pooling adaptativo).
- Transição Flamingo-para-Chameleon: em 2024 muitas equipes migraram para fusão precoce (early-fusion, Lição 12.11); a atenção cruzada com gate estilo Flamingo permanece em produção onde o congelamento do backbone é exigido.
- Entrada intercalada do Gemini: herda conceitualmente a flexibilidade de formato intercalado do Flamingo, embora o mecanismo exato seja proprietário.

### Comparação com o BLIP-2

| | BLIP-2 | Flamingo |
|---|---|---|
| Ponte visual | Q-Former uma vez na entrada | Atenção cruzada com gate a cada M camadas |
| Tokens visuais | 32 por imagem | 64 por imagem por camada de cross-attn |
| LLM congelado | Sim | Sim |
| Few-shot em contexto | Fraco | Forte — a peça central do artigo |
| Entradas intercaladas | Sem suporte nativo | Sim, o alvo do projeto |
| Dados de treinamento | 130M de pares | ~2,1B de pares + 27M clipes de vídeo + 43M páginas intercaladas |
| Contagem de parâmetros | 188M treinados | ~10B treinados (camadas de cross-attn) |
| Computação | Dias em 8 A100s | Semanas em milhares de TPUv4 |

Escolha BLIP-2 para VQA de imagem única com orçamento limitado. Escolha Flamingo/Idefics2 para raciocínio intercalado, few-shot ou multi-imagem.

```figure
cross-attention-fusion
```

## Use na prática

`code/main.py` demonstra:

1. Um Perceiver resampler em 36 patch tokens fictícios com 8 latentes treináveis (atenção cruzada em Python puro).
2. Um passo de atenção cruzada com gate com `alpha = 0` → saída igual à entrada (LLM inalterado), depois `alpha = 2.0` → contribuição visual misturada.
3. Um construtor de máscara intercalada que produz a máscara de atenção 2D para uma sequência "(imagem 1) (texto 1) (imagem 2) (texto 2)".

## Entregue

Esta lição produz `outputs/skill-gated-bridge-diagnostic.md`. Dada a configuração de um VLM aberto (resampler S/N, frequência de cross-attn, esquema de gate), ela identifica os elementos da linhagem Flamingo e explica a estratégia de congelamento. Útil para depurar por que um ajuste fino degradou o desempenho em texto (resposta: o gate abriu demais rápido demais).

## Exercícios

1. Calcule a contagem de parâmetros visuais do Flamingo-9B: LLM de 9B + 1,4B de camadas de atenção cruzada com gate + 64M do resampler. Qual fração do total de parâmetros é treinada?

2. Implemente o residual com gate `y = tanh(alpha) * cross + x` em PyTorch. Mostre experimentalmente que com `alpha=0`, `y==x` exatamente na inicialização.

3. Leia a Seção 3.2 do OpenFlamingo (arXiv:2308.01390) sobre como eles lidam com múltiplas imagens em um batch quando cada prompt tem uma contagem de imagens diferente. Descreva a estratégia de preenchimento (padding).

4. Por que a máscara de atenção cruzada do Flamingo deixa um token de texto atender *apenas à imagem mais recente* precedente em vez de todas as imagens precedentes? Leia a Seção 2.4 do artigo do Flamingo e explique o trade-off.

5. Few-shot em contexto: construa um prompt com 4 exemplos de "imagem → cor do objeto principal" para uma nova variante do Flamingo. Descreva o padrão de acurácia esperado ao variar o número de exemplos de 0 a 8.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Perceiver resampler | "Cross-attention de latentes fixos" | Módulo que produz K tokens fixos a partir de um número variável de patches de entrada |
| Atenção cruzada com gate | "Ponte com gate tanh" | Camada residual `y = tanh(alpha)*cross + x`, alpha treinável, inicializado em 0 |
| Entrada intercalada | "Sequência mista" | Formato de prompt com imagens e texto misturados livremente na ordem de leitura |
| LLM congelado | "Sem gradientes no LLM" | Os pesos do LLM de texto não são atualizados; apenas resampler + camadas de cross-attn treinam |
| Few-shot | "Exemplos em contexto" | Fornecer alguns pares (imagem, resposta) no prompt; o modelo generaliza sem ajuste fino |
| OBELICS | "Corpus web intercalado" | Conjunto de dados aberto com 141M de páginas web com imagens e texto em ordem de leitura |
| Chinchilla | "Base congelada de 70B" | O LLM de texto congelado do Flamingo, do artigo Chinchilla da DeepMind |
| Cronograma de gate | "Como alpha se move" | A taxa na qual o gate de atenção cruzada se abre durante o treinamento |
| Frequência de cross-attn | "A cada M camadas" | Com que frequência um bloco de atenção cruzada com gate é inserido; o Flamingo usa $M=4$ |
| OpenFlamingo | "Reprodução aberta" | Checkpoint aberto da MosaicML/LAION de 3–9B; arquitetura idêntica ao Flamingo |

## Leitura complementar

- [Alayrac et al. — Flamingo (arXiv:2204.14198)](https://arxiv.org/abs/2204.14198) — o artigo original.
- [Awadalla et al. — OpenFlamingo (arXiv:2308.01390)](https://arxiv.org/abs/2308.01390) — reprodução aberta.
- [Laurençon et al. — OBELICS (arXiv:2306.16527)](https://arxiv.org/abs/2306.16527) — corpus web intercalado.
- [Jaegle et al. — Perceiver IO (arXiv:2107.14795)](https://arxiv.org/abs/2107.14795) — a arquitetura Perceiver geral.
- [Li et al. — Otter (arXiv:2305.03726)](https://arxiv.org/abs/2305.03726) — descendente do Flamingo ajustado por instrução.
- [Laurençon et al. — Idefics2 (arXiv:2405.02246)](https://arxiv.org/abs/2405.02246) — simplificação moderna da abordagem do Flamingo.
