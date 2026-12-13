# Transfusion: Texto Autorregressivo + Imagem por Difusão em Um Único Transformer

> Chameleon e Emu3 apostaram tudo em tokens discretos. Eles funcionam, mas o gargalo da quantização é visível — a qualidade da imagem estagna abaixo de modelos de difusão em espaço contínuo. O Transfusion (Meta, Zhou et al., agosto de 2024) faz a aposta oposta: mantenha as imagens contínuas, abandone o VQ-VAE completamente e treine um único transformer com duas perdas. Tokens de texto recebem predição do próximo token. Patches de imagem recebem uma perda de flow-matching / difusão. Ambos os objetivos otimizam os mesmos pesos. A arquitetura por trás do Stable Diffusion 3 (MMDiT) é uma prima próxima. Esta lição lê a tese do Transfusion, constrói um treinador de brinquedo com duas perdas e rastreia a máscara de atenção que permite que um único transformer faça ambos os trabalhos.

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, treinador de duas perdas em brinquedo escala MNIST)
**Pré-requisitos:** Fase 12 · 11 (Chameleon), Fase 8 (IA Generativa)
**Tempo:** ~180 minutos

## Objetivos de aprendizagem

- Conectar um transformer que executa duas perdas (NTP em tokens de texto, MSE de difusão em patches de imagem) em um único backbone.
- Explicar por que atenção bidirecional entre patches de imagem mais atenção causal sobre tokens de texto é a escolha certa de máscara.
- Comparar estilo Transfusion (imagens contínuas, perda de difusão) com estilo Chameleon (imagens discretas, NTP) em computação, qualidade e complexidade de código.
- Nomear a contribuição do MMDiT: pesos específicos por modalidade em cada bloco, atenção conjunta no fluxo residual.

## O problema

O debate tokens de imagem discretos vs contínuos é mais antigo que LLMs. Representações contínuas (pixels brutos, latentes de VAE) preservam detalhes. Tokens discretos (índices VQ) se encaixam no vocabulário nativo do transformer, mas perdem detalhes na etapa de quantização.

Chameleon / Emu3 foram pelo caminho discreto: uma perda, uma arquitetura, mas fidelidade de imagem limitada pela qualidade do tokenizador.

Modelos de difusão foram pelo caminho contínuo: qualidade de imagem excepcional, mas um modelo separado do LLM, engenharia complexa de cronograma de ruído e nenhuma integração limpa com geração de texto.

O Transfusion pergunta: podemos ter ambos? Manter imagens contínuas, ainda treinar um único modelo, usar duas perdas costuradas em um único passo de gradiente.

## O conceito

### A arquitetura de duas perdas

Um único transformer apenas-decodificador processa uma sequência que contém:

- Tokens de texto (discretos, de um vocabulário BPE).
- Patches de imagem (contínuos, blocos de 16x16 pixels projetados para a dimensão oculta via embedding linear — igual à entrada de um codificador ViT).
- Tags `<image>` e `</image>` marcando onde os patches contínuos vivem.

O passo forward roda uma vez. A perda escolhe um de dois cabeçotes por token:

- Para tokens de texto: entropia cruzada padrão no cabeçote de logits do vocabulário.
- Para patches de imagem: perda de difusão em patches contínuos — prever o ruído que foi adicionado a cada patch.

O gradiente flui pelo corpo compartilhado do transformer. Ambas as perdas melhoram os pesos compartilhados simultaneamente.

### Máscara de atenção: texto causal + imagem bidirecional

Tokens de texto precisam ser causais — você não pode deixar um token de texto atender a texto futuro, senão o teacher forcing quebra. Patches de imagem, porém, representam um único instantâneo; eles devem atender uns aos outros bidirecionalmente dentro do mesmo bloco de imagem.

A máscara:

```
M[i, j] = 1 if:
  (i is text and j is text and j <= i)   # causal para texto
  OR (i is image and j is image and same_image_block(i, j))   # bidirecional dentro da imagem
  OR (i is text and j is image and j < i)   # texto atende a imagens que fecharam antes dele
  OR (i is image and j is text and j < i_image_start)   # imagem atende ao texto precedente
```

Implementada como uma máscara bloco-triangular no treinamento e na inferência.

### Perda de difusão dentro do transformer

A perda de difusão é padrão: adicione ruído a um patch de imagem, peça ao modelo para prever o ruído (ou o patch limpo, equivalentemente). A versão do Transfusion usa flow matching — prever o campo de velocidade do ruidoso para o limpo.

Durante o treinamento:
1. Para cada patch de imagem $x_0$, amostre um passo de tempo aleatório $t$.
2. Amostre ruído $\epsilon$, calcule $x_t = (1-t) \cdot x_0 + t \cdot \epsilon$ (interpolação linear para flow matching).
3. O transformer prevê $v_\theta(x_t, t)$; $\text{loss} = \mathop{\mathrm{MSE}}(v_\theta(x_t, t), \epsilon - x_0)$.
4. Faça backpropagation junto com as perdas NTP de texto da mesma sequência.

Na inferência, a geração é:
- Tokens de texto: amostragem autorregressiva padrão.
- Patches de imagem: laço de amostragem por difusão (10–30 passos típicos) condicionado nos tokens de texto anteriores.

### MMDiT: a variante do Stable Diffusion 3

O Stable Diffusion 3 (Esser et al., março de 2024) lançou o MMDiT (Multimodal Diffusion Transformer) na mesma época do Transfusion. As arquiteturas são irmãs.

Principais diferenças do MMDiT:

- Pesos específicos por modalidade por bloco. Cada bloco do transformer tem pesos separados de Q, K, V e MLP para tokens de texto vs patches de imagem. A atenção é conjunta (entre modalidades); todo o resto é específico por modalidade.
- Treinamento por fluxo retificado (rectified flow). Uma variante específica de flow-matching com amostragem conhecida e matemática mais simples que DDPM.
- Escala. O MMDiT é o backbone do SD3 (variantes de 2B e 8B de parâmetros). O artigo do Transfusion escala até 7B.

Ambos convergem para a mesma ideia central: um transformer executa NTP em texto e difusão em representações contínuas de imagem.

### Por que isso supera o estilo Chameleon

A lacuna de qualidade entre difusão contínua e NTP discreto na geração de imagem é mensurável. O artigo do Transfusion reporta:

- Com 7B de parâmetros, supera um modelo estilo Chameleon de mesmo tamanho no FID por 3–5 pontos.
- Sem necessidade de treinar tokenizador — o codificador de imagem é mais simples (projeção linear para dimensão oculta, igual à camada de entrada de um ViT).
- A inferência pode paralelizar a remoção de ruído (denoising) dos patches de imagem, diferentemente dos tokens autorregressivos de imagem.

Desvantagem: o Transfusion é um modelo de duas perdas, tornando a dinâmica de treinamento mais delicada. Os pesos das perdas precisam de ajuste. Descasamento de cronograma entre NTP e difusão pode fazer um cabeçote dominar.

### O que vem downstream

O Janus-Pro (Lição 12.15) refina a ideia do Transfusion desacoplando o codificador de visão para compreensão e geração — SigLIP para uma, VQ para a outra — enquanto compartilha o corpo do transformer. O Show-o (Lição 12.14) troca difusão por difusão discreta (predição mascarada). A família de geração unificada se ramifica rapidamente após o Transfusion.

Modelos de produção fechados que emitem imagens nativamente podem usar algum descendente dessa família, mas suas arquiteturas não são publicadas, portanto trate qualquer afirmação desse tipo como palpite.

```figure
cfg-guidance-scale
```

## Use na prática

`code/main.py` constrói um Transfusion de brinquedo em um minúsculo problema estilo MNIST:

- Legendas de texto são sequências curtas de inteiros descrevendo um dígito (0–9).
- Imagens são grades 4x4 de bytes.
- Um par de projeções lineares de pesos compartilhados atua como substituto do transformer; perda NTP no texto, perda MSE nos patches ruidosos.
- O laço de treinamento alterna as duas perdas, a máscara de atenção é explícita.
- Uma demonstração de máscara imprime o padrão de atenção bloco-triangular para uma sequência texto, imagem, texto. A geração não é executada: um amostrador real decodificaria o texto token por token e depois removeria o ruído dos patches de imagem ao longo de muitos passos, como contabilizado nos exercícios abaixo.

O transformer é de brinquedo. O encanamento de duas perdas, a construção da máscara de atenção e o laço de inferência são os artefatos reais.

## Entregue

Esta lição produz `outputs/skill-two-loss-trainer-designer.md`. Dada uma nova tarefa multimodal de treinamento (texto + imagem, texto + áudio, texto + vídeo), ela projeta o cronograma de duas perdas (pesos das perdas, formato da máscara, blocos compartilhados vs específicos por modalidade) e sinaliza riscos de implementação.

## Exercícios

1. Um modelo estilo Transfusion treina 70% de tokens de texto e 30% de patches de imagem. A perda de difusão de imagem tem magnitude ~10x maior que a perda NTP de texto. Quais pesos de perda as equilibram?

2. Implemente a máscara bloco-triangular para uma sequência: `[T, T, <image>, P, P, P, P, </image>, T]`. Marque cada entrada como 0 ou 1.

3. O MMDiT tem pesos QKV específicos por modalidade. Qual sobrecarga de contagem de parâmetros isso adiciona frente ao transformer totalmente compartilhado do Transfusion? Em 7B de parâmetros, vale a pena?

4. Geração: dado um prompt de texto, o modelo executa NTP por 50 tokens, depois encontra `<image>`, depois executa difusão em 256 patches por 20 passos de remoção de ruído. Quantos passos forward no total?

5. Leia a Seção 3 do artigo do SD3. Descreva o fluxo retificado (rectified flow) e por que ele converge em menos passos de inferência do que o DDPM.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Treinamento de duas perdas | "NTP + difusão" | Um único transformer otimiza tanto entropia cruzada em tokens de texto quanto MSE em patches contínuos de imagem no mesmo passo de gradiente |
| Flow matching | "Fluxo retificado" | Variante de difusão que prevê um campo de velocidade do ruído para dados limpos; matemática mais simples que DDPM |
| MMDiT | "DiT multimodal" | Arquitetura do Stable Diffusion 3: atenção conjunta, MLPs e normas específicos por modalidade |
| Máscara bloco-triangular | "Texto causal + imagem bidirecional" | Máscara de atenção que é causal ao longo do texto, mas bidirecional dentro das regiões de imagem |
| Representação contínua de imagem | "Sem VQ" | Patches de imagem como vetores de valores reais, não índices inteiros de codebook |
| Predição de velocidade | "v-parameterization" | A saída da rede é o campo de velocidade entre ruído e dados, não o ruído em si |

## Leitura complementar

- [Zhou et al. — Transfusion (arXiv:2408.11039)](https://arxiv.org/abs/2408.11039)
- [Esser et al. — Stable Diffusion 3 / MMDiT (arXiv:2403.03206)](https://arxiv.org/abs/2403.03206)
- [Peebles & Xie — DiT (arXiv:2212.09748)](https://arxiv.org/abs/2212.09748)
- [Zhao et al. — MonoFormer (arXiv:2409.16280)](https://arxiv.org/abs/2409.16280)
- [Xie et al. — Show-o (arXiv:2408.12528)](https://arxiv.org/abs/2408.12528)
