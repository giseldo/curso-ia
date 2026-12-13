# Visão em Qualquer Resolução: Patch-n'-Pack e NaFlex

> Imagens reais não são quadrados de 224x224. Um recibo é 1:3, um gráfico é 16:9, um exame médico pode ser 4096x4096, uma captura de tela de celular é 9:19.5. A resposta dos VLMs pré-2024 — redimensionar tudo para um quadrado fixo — jogava fora o sinal que faz OCR, compreensão de documentos e análise de cenas em alta resolução funcionarem. O NaViT (Google, 2023) mostrou que era possível empacotar patches de resolução variável em um único batch de transformer com mascaramento bloco-diagonal. O M-RoPE do Qwen2-VL (2024) abandonou completamente tabelas posicionais absolutas. O AnyRes do LLaVA-NeXT fatiou imagens de alta resolução em uma base + subimagens. A variante NaFlex do SigLIP 2 (2025) agora é o codificador padrão para VLMs abertos que querem um único checkpoint para atender a toda razão de aspecto. Esta lição implementa patch-n'-pack de ponta a ponta.

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, empacotador de patches + máscara bloco-diagonal)
**Pré-requisitos:** Fase 12 · 01 (patches do ViT), Fase 12 · 05 (LLaVA)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Empacotar patches de um batch de imagens de resolução variável em uma única sequência e construir a máscara de atenção bloco-diagonal.
- Escolher entre fatiamento AnyRes (LLaVA-NeXT), NaFlex (SigLIP 2) e M-RoPE (Qwen2-VL) para uma dada tarefa.
- Calcular orçamentos de tokens para OCR, gráficos e fotografia sem redimensionamento.
- Nomear os três modos de falha do redimensionamento quadrado: texto esmagado, conteúdo cortado, tokens desperdiçados em padding.

## O problema

Transformers esperam uma sequência. Um batch é uma pilha de sequências do mesmo comprimento. Se suas imagens são 224x224, você obtém 196 patch tokens todas as vezes, sem necessidade de padding, trabalho encerrado. Treine em 224, infira em 224, nunca mais pense em resolução.

O mundo não coopera. Documentos são retrato (8,5x11 polegadas, algo como 2:3). Capturas de tela de gráficos são paisagem (16:9). Recibos são altos e estreitos (1:3). Imagens médicas vêm em 2048x2048 ou maiores. Capturas de tela de celular são 1170x2532 (0,46:1).

Três opções pré-2024 e por que cada uma falha:

1. Redimensionar para um quadrado fixo (224x224 ou 336x336). O esmagamento distorce texto e rostos. A redução de escala destrói rótulos de gráficos e conteúdo de OCR. Prática padrão até o LLaVA-1.5.
2. Recortar (crop) para uma razão de aspecto fixa. Você joga fora a maior parte da imagem, e escolher a localização do recorte já é um problema de visão à parte.
3. Preencher (pad) até o lado mais longo. Resolve a distorção, mas desperdiça 50%+ dos tokens em padding para imagens em modo retrato. Custo quadrático de atenção em todos esses tokens de padding.

A resposta de 2024–2025: deixe o transformer consumir patches na resolução nativa da imagem e descubra como empacotar um batch heterogêneo em uma única sequência sem desperdiçar computação.

## O conceito

### NaViT e patch-n'-pack

NaViT (Dehghani et al., 2023) foi o artigo que mostrou que isso funciona em escala. A ideia é mecânica:

1. Para cada imagem no batch, calcule sua grade nativa de patches em um tamanho de patch escolhido (digamos, 14).
2. Achate os patches de cada imagem em sua própria sequência de comprimento variável.
3. Concatene os patches de todas as imagens em uma única sequência longa para o batch.
4. Construa uma máscara de atenção bloco-diagonal para que os patches da imagem A atendam apenas dentro da imagem A.
5. Carregue informação posicional por patch (2D RoPE ou embeddings posicionais fracionários).

Um batch de três imagens em 336x336 (576 tokens), 224x224 (256 tokens) e 448x336 (768 tokens) se torna uma única sequência de 1600 tokens com uma máscara bloco-diagonal de 1600x1600. Sem padding. Sem computação desperdiçada. O transformer lida com razões de aspecto arbitrárias.

O NaViT também introduziu o descarte fracionário de patches durante o treinamento — descartar 50% dos patches aleatoriamente ao longo do batch — o que tanto regulariza quanto acelera o treinamento. O SigLIP 2 herdou isso.

### AnyRes (LLaVA-NeXT)

O AnyRes do LLaVA-NeXT é a alternativa pragmática. Dada uma imagem de alta resolução e um codificador fixo (CLIP ou SigLIP em 336), fatie a imagem:

1. Escolha um layout de grade de um conjunto predefinido — (1x1), (1x2), (2x1), (1x3), (3x1), (2x2), etc. — que melhor se ajuste à razão de aspecto da imagem.
2. Fatie a imagem completa na grade; cada bloco (tile) vira um recorte 336x336.
3. Produza também uma miniatura (thumbnail): a imagem inteira redimensionada para 336x336 como token de contexto global.
4. Codifique cada bloco através do codificador 336 congelado. Concatene os tokens dos blocos + tokens da miniatura.

Para uma imagem 672x672 em grade 2x2 mais miniatura: 4 * 576 + 576 = 2880 tokens visuais. Caro, mas eficaz — o LLM vê tanto detalhes locais quanto contexto global.

AnyRes é a rota preferida quando seu codificador está congelado e suporta apenas uma resolução. Ele explode a contagem de tokens para imagens grandes (uma imagem 1344x1344 em grade 4x4 dá 9216 + 576 ≈ 9800 tokens, o que estoura um contexto de 8k do LLM antes de qualquer texto chegar).

### M-RoPE (Qwen2-VL)

O Qwen2-VL introduziu o Multimodal Rotary Position Embedding. Em vez das posições fracionárias do NaViT ou dos blocos com miniatura do AnyRes, cada patch carrega uma posição 3D (temporal, altura, largura). As rotações de query/key lidam com H, W e comprimento temporal arbitrários.

O M-RoPE entrega resolução dinâmica nativa sem retreinamento. Na inferência, você alimenta qualquer imagem HxW, o embedder de patches produz H/14 x W/14 tokens, cada token recebe sua posição `(t=0, r=linha, c=coluna)`, o RoPE rotaciona a atenção com as frequências certas, pronto. Qwen2.5-VL e Qwen3-VL continuam isso. O V2PE do InternVL3 é a mesma ideia com codificação variável por modalidade.

Diferentemente do AnyRes, o M-RoPE gera $O(H \times W / P^2)$ tokens em resolução nativa — sem sobrecarga multiplicativa de blocos. Diferentemente do NaViT, ele ainda espera uma única imagem por passo forward. Fazer batching entre resoluções ainda exige patch-n'-pack por cima.

### NaFlex (SigLIP 2)

NaFlex é o modo nativo flexível do checkpoint do SigLIP 2. Um único modelo atende múltiplos comprimentos de sequência (256, 729, 1024 tokens) na inferência. Internamente, ele usa patch-n'-pack estilo NaViT durante o treinamento e posições fracionárias absolutas por patch. O grande diferencial: um checkpoint, escolha seu orçamento de tokens na inferência com base na tarefa.

Para uma tarefa semântica (classificação, recuperação), 256 tokens. Para OCR ou compreensão de gráficos, 1024 tokens. Sem retreinamento.

### A máscara de empacotamento

A máscara bloco-diagonal é onde a maioria das implementações tropeça. Para uma sequência empacotada de comprimento `N_total` cobrindo imagens `i=0..B-1` com comprimentos `n_i`, a máscara `M` de formato `(N_total, N_total)` vale 1 se ambos os índices caírem no bloco da mesma imagem, e 0 caso contrário. Você pode construí-la a partir de uma lista de comprimentos acumulados:

```
offsets = [0, n_0, n_0+n_1, ..., N_total]
M[i, j] = 1 iff there exists b where offsets[b] <= i < offsets[b+1] and offsets[b] <= j < offsets[b+1]
```

Isso é uma linha em PyTorch com `torch.block_diag` ou um gather explícito. O caminho de comprimento variável do FlashAttention (`cu_seqlens`) pula a máscara completamente e aplica atenção dentro das sequências usando o tensor de comprimentos acumulados diretamente — ~10x mais rápido que uma máscara densa para batches típicos.

### Orçamentos de tokens

Escolha sua estratégia por tarefa:

- OCR / documentos: 1024–4096 tokens. SigLIP 2 NaFlex em 1024, ou AnyRes 3x3 + miniatura.
- Gráficos e UI: 729–1024 tokens em 384–448 nativo. Resolução dinâmica do Qwen2.5-VL com teto de `max_pixels`.
- Fotos naturais: 256–576 tokens bastam. O LLM downstream já enxerga o suficiente. Pague por tokens onde a densidade de conteúdo é alta.
- Vídeo: 64–128 tokens por quadro após pooling espacial, 2–8 FPS. A Lição 12.17 cobre isso.

A regra de produção de 2026: escolha um teto `max_pixels` por tarefa, codifique na razão de aspecto nativa até esse teto, empacote o batch e pule o padding. O Qwen2.5-VL expõe `min_pixels` e `max_pixels` exatamente para esse controle.

```figure
mm-patch-n-pack
```

## Use na prática

`code/main.py` implementa patch-n'-pack para um batch heterogêneo de imagens com coordenadas inteiras de pixels. Ele:

- Recebe uma lista de tamanhos de imagem `(H, W)`.
- Calcula o comprimento da sequência de patches de cada imagem com tamanho de patch 14.
- Empacota tudo em uma sequência de comprimento total `sum(n_i)`.
- Constrói a máscara de atenção bloco-diagonal (densa, por clareza).
- Compara o custo empacotado contra redimensionamento quadrado e fatiamento AnyRes.
- Imprime uma tabela de orçamento de tokens para um batch misto (recibo, gráfico, captura de tela, foto).

Execute-o. Os números que saem são o motivo pelo qual todo VLM aberto de 2026 usa patch-n'-pack.

## Entregue

Esta lição produz `outputs/skill-resolution-budget-planner.md`. Dada uma carga de trabalho com razões de aspecto mistas (OCR, gráficos, fotos, quadros de vídeo) e um orçamento total de tokens, ela escolhe a estratégia certa (NaFlex, AnyRes, M-RoPE ou quadrado fixo) e emite uma configuração por requisição. Use esta skill quando estiver dimensionando um VLM para um produto — ela evita a explosão silenciosa de 10x em tokens que destrói orçamentos de latência.

## Exercícios

1. Um recibo tem 600x1500 (1:2,5). Com tamanho de patch 14, quantos tokens em resolução nativa? Quantos após redimensionamento quadrado para 336? Qual perde mais acurácia de OCR na prática?

2. Construa a máscara bloco-diagonal para um batch de quatro imagens com comprimentos 256, 576, 729, 1024. Verifique que a matriz de atenção é 2585x2585 e tem exatamente `256^2 + 576^2 + 729^2 + 1024^2` entradas não nulas.

3. Para uma imagem 1792x896 com patch 14, compare: (a) redimensionar para quadrado 336 e depois codificar, (b) AnyRes 2x1 + miniatura, (c) M-RoPE em resolução nativa. Qual usa menos tokens? Qual preserva mais detalhes?

4. Implemente descarte fracionário de patches: dada uma sequência empacotada, descarte 50% dos tokens uniformemente ao acaso e atualize a máscara bloco-diagonal de acordo. Meça a mudança de esparsidade da máscara.

5. Leia a Seção 3.2 do artigo do Qwen2-VL (arXiv:2409.12191). Descreva em duas frases o que `min_pixels` e `max_pixels` controlam e por que ambos os limites importam.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Patch-n'-pack | "Empacotamento estilo NaViT" | Concatenar sequências de patches de comprimento variável de imagens diferentes em uma dimensão de batch |
| Máscara bloco-diagonal | "Máscara de empacotamento" | Máscara de atenção que restringe os patches de cada imagem a atenderem apenas a si mesmos, não a vizinhos no pacote |
| AnyRes | "Fatiamento do LLaVA-NeXT" | Dividir uma imagem de alta resolução em uma grade de blocos de tamanho fixo mais uma miniatura global; codificar cada bloco com um codificador fixo |
| NaFlex | "Native-flex do SigLIP 2" | Único checkpoint do SigLIP 2 que atende orçamentos de 256/729/1024 tokens na inferência sem retreinamento |
| M-RoPE | "RoPE multimodal" | Codificação posicional rotativa 3D (tempo, linha, coluna) que lida com H, W, T arbitrários sem tabelas de posição |
| cu_seqlens | "Empacotamento do FlashAttention" | Tensor de comprimentos acumulados que o caminho varlen do FlashAttention usa no lugar de uma máscara bloco-diagonal densa |
| min_pixels / max_pixels | "Limites de resolução" | Controles por requisição do Qwen2.5-VL que limitam a contagem de tokens em entradas muito pequenas ou muito grandes |
| Orçamento de tokens visuais | "Quantos tokens por imagem" | Contagem aproximada de patch tokens emitidos por imagem; define o orçamento de prompt e o custo de atenção do LLM |

## Leitura complementar

- [Dehghani et al. — Patch n' Pack: NaViT (arXiv:2307.06304)](https://arxiv.org/abs/2307.06304)
- [Wang et al. — Qwen2-VL (arXiv:2409.12191)](https://arxiv.org/abs/2409.12191)
- [Laurençon et al. — What matters when building vision-language models? (Idefics2, arXiv:2405.02246)](https://arxiv.org/abs/2405.02246)
- [Tschannen et al. — SigLIP 2 (arXiv:2502.14786)](https://arxiv.org/abs/2502.14786)
- [Qwen Team — Qwen2.5-VL Technical Report (arXiv:2502.13923)](https://arxiv.org/abs/2502.13923)
