# Vision Transformers e a Primitiva de Patch-Token

> Antes de qualquer coisa multimodal, uma imagem precisa se tornar uma sequência de tokens que um transformer consiga processar. O artigo do ViT de 2020 respondeu a isso com patches de 16x16 pixels, uma projeção linear e um embedding posicional. Cinco anos depois, todo modelo de fronteira de 2026 (Claude Opus 4.7 a 2576px nativos, Gemini 3.1 Pro, Qwen3.5-Omni) ainda começa dessa forma — o codificador mudou de ViT para DINOv2 e depois SigLIP 2, register tokens foram adicionados, o esquema posicional virou 2D-RoPE, mas a primitiva se manteve. Esta lição percorre o pipeline de patch-token de ponta a ponta e o constrói em Python usando apenas a stdlib para que o restante da Fase 12 tenha um modelo mental concreto para "tokens visuais".

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, tokenizador de patches + calculadora de geometria)
**Pré-requisitos:** Fase 7 (Transformers), Fase 4 (Visão Computacional)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Converter uma imagem HxWx3 em uma sequência de patch tokens com a codificação posicional correta.
- Calcular o comprimento da sequência, a contagem de parâmetros e os FLOPs para um ViT dado (tamanho do patch, resolução, dimensão oculta, profundidade).
- Nomear as três atualizações que levaram o ViT da pesquisa de 2020 à produção em 2026: pré-treinamento autossupervisionado (DINO / MAE), register tokens e empacotamento em resolução nativa (native-resolution packing).
- Escolher entre CLS pooling, mean pooling e register tokens para uma tarefa downstream.

## O problema

Transformers operam sobre sequências de vetores. Texto já é uma sequência (bytes ou tokens). Uma imagem é uma grade 2D de pixels com três canais de cor — não uma sequência. Se você achatar cada pixel, uma imagem RGB de 224x224 se torna 150.528 tokens, e a autoatenção (self-attention) nesse comprimento é inviável (quadrática no comprimento da sequência).

Abordagens anteriores a 2020 acoplavam um extrator de características CNN na frente: uma ResNet produz um mapa de características 7x7 de vetores de 2048 dimensões, e você alimenta esses 49 tokens em um transformer. Isso funciona, mas herda os vieses da CNN (equivariância à translação, campos receptivos locais) e perde o apetite do transformer por escala.

Dosovitskiy et al. (2020) fizeram a pergunta direta: e se pularmos a CNN? Dividir a imagem em patches de tamanho fixo (digamos, 16x16 pixels), projetar linearmente cada patch para um vetor, somar um embedding posicional e alimentar a sequência em um transformer padrão. Na época isso era heresia — visão sem convoluções. Com dados suficientes (JFT-300M, depois LAION), ele superou a ResNet no ImageNet e continuou melhorando.

Em 2026, a primitiva do ViT é a base indiscutível. A torre de visão de todo VLM de pesos abertos é algum descendente seu (DINOv2, SigLIP 2, CLIP, EVA, InternViT). A pergunta não é mais "devemos usar patches?", mas "qual tamanho de patch, qual cronograma de resolução, qual objetivo de pré-treinamento, qual codificação posicional".

## O conceito

### Patches como tokens

Dada uma imagem `x` de formato `(H, W, 3)` e um tamanho de patch `P`, você recorta a imagem em uma grade de `(H/P) x (W/P)` patches não sobrepostos. Cada patch é um cubo de pixels `P x P x 3`. Achate cada cubo em um vetor de tamanho `3 P^2`. Aplique uma projeção linear compartilhada `W_E` de formato `(3 P^2, D)` para mapear cada patch na dimensão oculta `D` do modelo.

Para a configuração canônica do ViT-B/16:
- Resolução 224, tamanho de patch 16 → grade 14x14 → 196 patch tokens.
- Cada patch tem `16 x 16 x 3 = 768` valores de pixel, projetados para `D = 768`.
- Adicione um token `[CLS]` treinável → comprimento de sequência 197.

A projeção de patch é matematicamente idêntica a uma convolução 2D com tamanho de kernel `P`, stride `P` e `D` canais de saída. É assim que o código de produção realmente a implementa — `nn.Conv2d(3, D, kernel_size=P, stride=P)`. A formulação como "projeção linear" é conceitual; a formulação com kernel é eficiente.

### Embeddings posicionais

Patches não têm ordem inerente — o transformer os enxerga como um conjunto sem ordem (bag). Os primeiros ViTs adicionavam um embedding posicional 1D treinável (um vetor de 768 dimensões por posição, 197 deles). Funciona, mas prende o modelo à resolução de treinamento: na inferência, você precisa interpolar a tabela de posições se mudar a grade.

Backbones de visão modernos usam 2D-RoPE (M-RoPE do Qwen2-VL, padrão do SigLIP 2) ou posições 2D fatoradas. O 2D-RoPE rotaciona os vetores de query e key com base no índice `(linha, coluna)` do patch, de modo que o modelo infere a posição 2D relativa a partir do ângulo de rotação. Sem tabela de posições. O modelo lida com tamanhos de grade arbitrários na inferência.

### Token CLS, saída com pooling e register tokens

Qual é a representação em nível de imagem? Três escolhas coexistem:

1. Token `[CLS]`. Prefixar um vetor treinável à sequência de patches. Após todos os blocos do transformer, o estado oculto do token CLS é a representação da imagem. Herdado do BERT. Usado pelo ViT original e pelo CLIP.
2. Mean pool. Fazer a média dos estados ocultos de saída dos patch tokens. Usado pelo SigLIP, DINOv2 e pela maioria dos VLMs modernos.
3. Register tokens. Darcet et al. (2023) observaram que ViTs treinados sem um token absorvedor (sink token) explícito desenvolvem patches "artefato" de norma alta que sequestram a autoatenção. Adicionar 4–16 register tokens treináveis absorve essa carga e melhora a qualidade em predição densa (segmentação, profundidade). DINOv2 e SigLIP 2 já vêm com registers.

A escolha importa para tarefas downstream. CLS serve bem para classificação. Para VLMs que alimentam patch tokens em um LLM, você pula o pooling completamente — cada patch se torna um token de entrada do LLM. Registers são descartados antes do repasse (são andaime, não conteúdo).

### Pré-treinamento: supervisionado, contrastivo, mascarado, autodestilado

O ViT de 2020 foi pré-treinado com classificação supervisionada no JFT-300M. Rapidamente foi substituído por:

- CLIP (2021): imagem-texto contrastivo em 400M de pares. Lição 12.02.
- MAE (2021, He et al.): mascara 75% dos patches e reconstrói os pixels. Autossupervisionado, funciona em imagens puras.
- DINO (2021) / DINOv2 (2023): autodestilação com aluno-professor, sem rótulos, sem legendas. O DINOv2 ViT-g/14 de 2023 é o backbone puramente visual mais forte e o padrão para casos de uso de "características densas".
- SigLIP / SigLIP 2 (2023, 2025): CLIP com função de perda sigmoide e NaFlex para razão de aspecto nativa. A torre de visão dominante nos VLMs abertos de 2026 (Qwen, Idefics2, LLaVA-OneVision).

Sua escolha de pré-treinamento determina para que o backbone é bom: CLIP/SigLIP para correspondência semântica com texto, DINOv2 para características visuais densas, MAE como ponto de partida para ajuste fino downstream.

### Leis de escala

O escalonamento de ViT (Zhai et al. 2022) estabeleceu que a qualidade de um ViT obedece a leis previsíveis em tamanho de modelo, tamanho de dados e computação. Com computação fixa:
- Modelo maior + mais dados → melhor qualidade.
- O tamanho do patch é uma alavanca entre comprimento de sequência e fidelidade. Patch 14 (típico para DINOv2/SigLIP SO400m) gera mais tokens por imagem do que patch 16; melhor para OCR e tarefas densas, pior para velocidade.
- Resolução é a outra grande alavanca. Ir de 224 para 384 e para 512 quase sempre ajuda, a um custo quadrático em FLOPs.

ViT-g/14 (1B de parâmetros, patch 14, resolução 224 → 256 tokens) e SigLIP SO400m/14 (400M de parâmetros, patch 14) são os dois codificadores de batalha para VLMs abertos em 2026.

### Contagem de parâmetros para um ViT

O cálculo completo está em `code/main.py`. Para o ViT-B/16 em 224:

```
patch_embed = 3 * 16 * 16 * 768 + 768  =  591k
cls + pos    = 768 + 197 * 768          =  152k
block        = 4 * 768^2 (QKVO) + 2 * 4 * 768^2 (MLP) + 2 * 2*768 (LN)
             = 12 * 768^2 + 3k          =  7.1M
12 blocks    = 85M
final LN    = 1.5k
total       ≈ 86M
```

Faça essa estimativa aproximada para todo ViT antes de carregar o checkpoint. O tamanho do backbone define o piso de VRAM em qualquer VLM downstream.

### Configuração de produção de 2026

O codificador com que a maioria dos VLMs abertos é distribuída em 2026 é o SigLIP 2 SO400m/14 em resolução nativa (NaFlex). Ele possui:
- 400M de parâmetros.
- Tamanho de patch 14, resolução padrão 384 → 729 patch tokens por imagem.
- Mean pool para tarefas em nível de imagem; todos os 729 patches fluem para o LLM em VQA.
- 4 register tokens, descartados antes do repasse para o LLM.
- 2D-RoPE com escalonamento em nível de imagem para razão de aspecto nativa.

Cada decisão dessa configuração remete a um artigo que você pode ler.

```figure
image-patch-tokens
```

## Use na prática

`code/main.py` é um tokenizador de patches e calculadora de geometria. Ele recebe `(imagem H, W, patch P, dimensão oculta D, profundidade L)` e reporta:

- Formato da grade e comprimento da sequência após o particionamento em patches.
- Sequência de tokens para uma imagem sintética de brinquedo de 8x8 pixels (percorrendo o caminho de achatamento + projeção).
- Contagem de parâmetros detalhada por embedding de patch, embedding posicional, blocos transformer e cabeçote.
- FLOPs por passo forward na resolução alvo.
- Uma tabela comparativa entre ViT-B/16 @ 224, ViT-L/14 @ 336, DINOv2 ViT-g/14 @ 224 e SigLIP SO400m/14 @ 384.

Execute-o. Compare as contagens de parâmetros com os números publicados. Brinque com o tamanho do patch e a resolução para sentir o custo em contagem de tokens.

## Entregue

Esta lição produz `outputs/skill-patch-geometry-reader.md`. Dada uma configuração de ViT (tamanho do patch, resolução, dimensão oculta, profundidade), ela produz uma estimativa de contagem de tokens, contagem de parâmetros e VRAM com justificativas. Use esta skill sempre que escolher um backbone de visão para um VLM — ela evita surpresas do tipo "os tokens explodiram e o contexto do meu LLM encheu".

## Exercícios

1. Calcule o comprimento da sequência de patch-token para o Qwen2.5-VL em entrada nativa de 1280x720 com tamanho de patch 14. Como isso se compara a uma representação apenas com CLS?

2. Um quadro 1080p (1920x1080) com patch 14 produz quantos tokens? A 30 FPS durante um vídeo de 5 minutos, quantos tokens visuais totais são gerados? Qual estratégia economiza mais: pooling, amostragem de quadros ou mesclagem de tokens (token merging)?

3. Implemente mean pooling sobre patch tokens em Python puro. Verifique se o mean-pool sobre 196 tokens de uma saída do DINOv2 corresponde ao que o `forward` do modelo retorna quando você pede um embedding com pooling.

4. Leia a Seção 3 de "Vision Transformers Need Registers" (arXiv:2309.16588). Descreva em duas frases qual artefato os registers absorvem e por que isso importa para predição densa downstream.

5. Modifique `code/main.py` para suportar patch-n'-pack: dada uma lista de imagens de resoluções diferentes, produza uma única sequência empacotada e a máscara de atenção bloco-diagonal. Verifique com a Lição 12.06 quando chegar nela.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Patch | "Quadrado de 16x16 pixels" | Uma região de tamanho fixo e não sobreposta da imagem de entrada; torna-se um token |
| Patch embedding | "Projeção linear" | Uma matriz treinada compartilhada (ou Conv2d com stride=P) que mapeia pixels achatados do patch para vetores de dimensão D |
| Token CLS | "Class token" | Vetor treinável prefixado cujo estado oculto final representa a imagem inteira; opcional em 2026 |
| Register token | "Sink token" | Tokens treináveis extras que absorvem os artefatos de atenção de norma alta que ViTs desenvolvem no pré-treinamento |
| Position embedding | "Informação posicional" | Vetor ou rotação por posição que torna a sequência sensível à ordem; 2D-RoPE é o padrão moderno |
| Grade (Grid) | "Grade de patches" | O arranjo 2D `(H/P) x (W/P)` de patches para uma dada resolução e tamanho de patch |
| NaFlex | "Resolução flexível nativa" | Recurso do SigLIP 2: um único modelo atende múltiplas razões de aspecto e resoluções sem retreinamento |
| Backbone | "Torre de visão" | O codificador de imagem pré-treinado cujas saídas de patch-token alimentam o LLM em um VLM |
| Pooling | "Resumo em nível de imagem" | Estratégia para transformar patch tokens em um único vetor: CLS, média, attention pool ou baseado em register |
| Patch 14 vs 16 | "Grade mais fina vs mais grossa" | Patch 14 produz mais tokens por imagem, melhor fidelidade para OCR, mais lento; patch 16 é o padrão clássico |

## Leitura complementar

- [Dosovitskiy et al. — An Image is Worth 16x16 Words (arXiv:2010.11929)](https://arxiv.org/abs/2010.11929) — ViT original.
- [He et al. — Masked Autoencoders Are Scalable Vision Learners (arXiv:2111.06377)](https://arxiv.org/abs/2111.06377) — MAE, pré-treinamento autossupervisionado.
- [Oquab et al. — DINOv2 (arXiv:2304.07193)](https://arxiv.org/abs/2304.07193) — autodestilação em escala, sem rótulos.
- [Darcet et al. — Vision Transformers Need Registers (arXiv:2309.16588)](https://arxiv.org/abs/2309.16588) — register tokens e análise de artefatos.
- [Tschannen et al. — SigLIP 2 (arXiv:2502.14786)](https://arxiv.org/abs/2502.14786) — a torre de visão padrão de 2026.
- [Zhai et al. — Scaling Vision Transformers (arXiv:2106.04560)](https://arxiv.org/abs/2106.04560) — leis de escala empíricas.
