# Chameleon e Modelos Multimodais Apenas com Tokens de Fusão Precoce

> Todo VLM que vimos até aqui mantém imagens e texto separados. Tokens visuais vêm de um codificador de visão, fluem para um projetor e então encontram o texto dentro do LLM. Os vocabulários de visão e texto nunca se sobrepõem. O Chameleon (Meta, maio de 2024) perguntou: e se eles se sobrepusessem? Treine um VQ-VAE que transforma uma imagem em uma sequência de tokens discretos de um vocabulário compartilhado. Todo documento multimodal agora é uma única sequência — tokens de texto e tokens de imagem intercalados, uma única perda autorregressiva. Efeito colateral: o modelo consegue gerar saídas de modalidade mista — alternando tokens de texto e imagem em uma única chamada de inferência. Esta lição lê a tese da fusão precoce (early-fusion) e constrói uma versão de brinquedo de ponta a ponta.

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, tokenizador VQ-VAE + decodificador intercalado)
**Pré-requisitos:** Fase 12 · 05, Fase 8 (IA Generativa)
**Tempo:** ~180 minutos

## Objetivos de aprendizagem

- Explicar por que um vocabulário compartilhado + perda única muda o que o modelo consegue fazer.
- Descrever como um VQ-VAE tokeniza uma imagem em uma sequência discreta compatível com o objetivo de próximo token de um transformer.
- Nomear os truques de estabilidade de treinamento do Chameleon: QK-Norm, posicionamento de dropout, ordenação de LayerNorm.
- Comparar o Chameleon vs a abordagem Q-Former do BLIP-2 e descrever quando cada um é a escolha certa.

## O problema

VLMs baseados em adaptador (LLaVA, BLIP-2, Qwen-VL) tratam texto e imagem como duas coisas diferentes. Um token de texto passa por `embed(text_token)`; uma imagem passa por `visual_encoder(image) → projector → ... pseudo_tokens`. O modelo tem dois caminhos de entrada que se fundem no meio do percurso.

Três consequências:

1. O LLM só consegue consumir imagens, não emiti-las. A saída é apenas texto.
2. Documentos de modalidade mista (alternando parágrafos e imagens, como em um artigo) são desajeitados — você precisa analisar a entrada multimodal fora do modelo ou encadear gerações.
3. Descasamento distribucional. Tokens visuais e tokens de texto vivem em regiões diferentes do espaço oculto, criando problemas sutis de alinhamento.

O Chameleon rejeita a premissa: imagens são apenas sequências de tokens discretos de um vocabulário compartilhado. Treine o modelo em documentos intercalados, uma perda, um decodificador autorregressivo, e você destrava a geração de modalidade mista de graça.

## O conceito

### VQ-VAE como tokenizador de imagem

O tokenizador é um autoencoder variacional quantizado por vetor (VQ-VAE). A arquitetura:

- Codificador: CNN + ViT que mapeia a imagem para um mapa de características espacial, digamos 32x32 características de dimensão 256.
- Codebook: um vocabulário aprendido de K vetores (o Chameleon usa 8192), também de dimensão 256.
- Quantização: para cada característica espacial, busque a entrada mais próxima do codebook por distância L2. Substitua a característica contínua pelo índice inteiro.
- Decodificador: CNN que leva características quantizadas de volta para pixels.

Treinamento: perda de reconstrução do VAE + perda de compromisso (commitment loss) + perda de codebook. Os índices do codebook formam um alfabeto discreto para imagens.

Para o Chameleon: uma imagem vira `32*32 = 1024` tokens extraídos de um vocabulário de 8192. Coloque esses IDs de imagem no mesmo espaço de IDs que os tokens BPE de texto. O tokenizador único do Chameleon tem 65.536 entradas, e essa contagem já inclui os 8192 códigos de imagem e os tokens especiais como os separadores de imagem. O transformer vê uma sequência, uma perda.

### O vocabulário compartilhado

O vocabulário do Chameleon combina tokens de texto, tokens de imagem e separadores de modalidade. Cada token tem um único ID. A camada de embedding de entrada mapeia cada ID para um vetor oculto de dimensão D. A projeção de saída mapeia o estado oculto de volta para logits do vocabulário. A softmax escolhe o próximo token, seja qual for a modalidade.

Separadores importam: tags `<image>` e `</image>` delimitam a sequência de tokens de imagem. Em tempo de geração, se o modelo emite `<image>`, o software downstream sabe que os próximos 1024 tokens são índices VQ para enviar ao decodificador para renderização de pixels.

### Geração de modalidade mista

A inferência é predição do próximo token no vocabulário compartilhado. Exemplo de prompt: "Desenhe um gato e descreva-o." O Chameleon emite:

```
<image> 4821 1029 2891 ... (1024 image tokens) </image>
The cat is orange, sitting on a windowsill...
```

O modelo escolhe a ordem autonomamente — pode produzir imagem e depois texto, texto e depois imagem, ou intercalar. Mesmo decodificador, mesma perda.

Compare com VLMs de adaptador onde a geração é apenas texto. O Chameleon reabre a questão das modalidades de saída do modelo.

### Estabilidade de treinamento — QK-Norm, dropout, ordenação de LayerNorm

O treinamento por fusão precoce é instável em escala. O artigo do Chameleon documenta três truques:

- QK-Norm. Aplicar LayerNorm às projeções de query e key dentro da atenção, antes do produto escalar. Impede a explosão da magnitude dos logits em profundidade. Usado por vários modelos grandes pós-2024.
- Posicionamento de dropout. Dropout após toda soma residual, não apenas após atenção e MLP. Mais regularização necessária quando gradientes de tokens de imagem podem dominar.
- Ordenação de LayerNorm. Pre-LN no ramo residual (padrão), mais uma LN extra na conexão de atalho (skip connection) do último bloco. Estabiliza o fluxo de gradiente da camada final.

Sem esses truques, o treinamento do Chameleon de 34B de parâmetros divergiu em múltiplos checkpoints. Com eles, converge. A receita de treinamento é tão parte da contribuição quanto a arquitetura.

### O teto de reconstrução do tokenizador

O VQ-VAE tem perdas (lossy). Com 8192 entradas no codebook e 1024 tokens por imagem 512x512, o PSNR de reconstrução estaciona por volta de 26–28 dB. Isso basta para geração de imagem reconhecível, mas é visivelmente pior que a difusão em espaço contínuo (Stable Diffusion 3 atinge 32+ dB).

O tokenizador é o gargalo. Tokenizadores melhores (MAGVIT-v2, IBQ, SBER-MoVQGAN) elevam o teto. O Emu3 (Lição 12.12) atinge geração com qualidade de SDXL apenas por meio de um tokenizador melhor.

### Chameleon vs BLIP-2 / LLaVA

Chameleon (fusão precoce, vocabulário compartilhado):
- Uma perda, um decodificador.
- Gera saída de modalidade mista.
- O tokenizador é o teto de qualidade.
- Caro: decodificador VQ-VAE por imagem gerada no caminho de inferência.

BLIP-2 / LLaVA (fusão tardia, torres separadas):
- Visão na entrada, apenas texto na saída.
- Reutiliza LLM pré-treinado.
- Sem gargalo de tokenizador para compreensão.
- Barato: único passo forward.

Escolha pela tarefa. Se você precisa de geração de imagem, família Chameleon. Se precisa apenas de compreensão, VLM com adaptador é mais simples e reutiliza mais computação pré-treinada.

### Fuyu e AnyGPT

Fuyu (Adept, 2023) é uma abordagem relacionada: pula o codificador de visão separado completamente, alimenta patches brutos de imagem pela projeção de entrada do LLM como se fossem tokens, sem tokenizador. Mais simples que o Chameleon, perde a geração em vocabulário compartilhado.

AnyGPT (Zhan et al., 2024) estende o Chameleon para quatro modalidades: texto, imagem, fala, música. Mesmo truque de VQ-VAE para cada uma, transformer compartilhado. Geração qualquer-para-qualquer. Coberto em mais detalhes na Lição 12.16.

```figure
vq-codebook
```

## Use na prática

`code/main.py` constrói um modelo de fusão precoce de brinquedo de ponta a ponta:

- Um minúsculo quantizador estilo VQ-VAE que mapeia patches 8x8 para índices de codebook (`K=16`).
- Um vocabulário compartilhado de `(IDs de texto 0..31) + (IDs de imagem 32..47) + (separadores 48, 49)`.
- Um decodificador autorregressivo de brinquedo (tabela de bigramas) treinado em legendas sintéticas + sequências de tokens de imagem.
- Laço de amostragem que emite tokens alternados de texto + imagem dado um prompt.

O código mantém o transformer intencionalmente minúsculo (bigramas) para que você possa rastrear o fluxo de sinal de ponta a ponta.

## Entregue

Esta lição produz `outputs/skill-tokenizer-vs-adapter-picker.md`. Dada uma especificação de produto (apenas compreender vs compreender + gerar, qualidade de imagem exigida, orçamento de custo), ela escolhe entre família Chameleon (fusão precoce) e família LLaVA (fusão tardia) e justifica com regras práticas quantitativas.

## Exercícios

1. O Chameleon usa `K=8192` entradas no codebook e 1024 tokens por imagem 512x512. Estime a taxa de compressão em relação a uma imagem RGB de 24 bits. É com perdas (lossy)? Quão lossy?

2. Uma imagem 4K (3840x2160) na mesma densidade de VQ-VAE produz quantos tokens de imagem? Um modelo estilo Chameleon consegue gerar uma imagem 4K em uma única chamada de inferência? O que quebra primeiro — contexto, qualidade do tokenizador ou cache KV?

3. Implemente QK-Norm em Python puro. Dadas uma query e uma key de 64 dimensões, mostre o produto escalar antes e depois da LayerNorm. Por que o controle de magnitude é importante em profundidade?

4. Leia a Seção 2.3 do Chameleon sobre estabilidade de treinamento. Descreva o modo exato de falha que o artigo observou em 34B sem QK-Norm. Qual era a assinatura da "explosão de norma"?

5. Estenda o decodificador de brinquedo para emitir uma resposta de modalidade mista dado um prompt apenas de texto. Meça com que frequência o modelo escolhe imagem-primeiro vs texto-primeiro dada uma distribuição nos dados de treinamento de 60% texto-primeiro / 40% imagem-primeiro.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Fusão precoce (Early fusion) | "Tokens unificados" | Imagens convertidas em tokens discretos compartilhando o vocabulário do transformer desde o passo um |
| VQ-VAE | "Tokenizador de imagem" | CNN + ViT + codebook que mapeia imagens para índices inteiros que o transformer consegue prever |
| Vocabulário compartilhado | "Um dicionário" | Um único espaço de IDs de token cobrindo texto + imagem + separadores de modalidade |
| QK-Norm | "Estabilizador de atenção" | LayerNorm aplicada a query e key antes do produto escalar; previne explosão de norma |
| Geração de modalidade mista | "Saída texto + imagem" | Inferência que produz autonomamente tokens intercalados de texto e imagem em um único passo |
| Tamanho do codebook | "K entradas" | Número de vetores discretos para os quais o VQ-VAE consegue quantizar; troca compressão por fidelidade |
| Teto do tokenizador | "Limite de reconstrução" | Melhor PSNR alcançável decodificando tokens VQ; limita a qualidade de imagem do modelo |

## Leitura complementar

- [Chameleon Team — Chameleon: Mixed-Modal Early-Fusion Foundation Models (arXiv:2405.09818)](https://arxiv.org/abs/2405.09818)
- [Aghajanyan et al. — CM3 (arXiv:2201.07520)](https://arxiv.org/abs/2201.07520)
- [Yu et al. — CM3Leon (arXiv:2309.02591)](https://arxiv.org/abs/2309.02591)
- [Zhan et al. — AnyGPT (arXiv:2402.12226)](https://arxiv.org/abs/2402.12226)
- [Adept — Fuyu-8B blog (adept.ai)](https://www.adept.ai/blog/fuyu-8b)
