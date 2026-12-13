# Modelagem Visual Autorregressiva (VAR): Previsão da Próxima Escala

> Modelos de difusão amostram iterativamente no tempo (passos de denoising). O VAR amostra iterativamente em escala — ele prevê um token 1x1, depois 2x2, depois 4x4, até a resolução final, cada escala condicionada na anterior. O artigo de 2024 mostrou que o VAR iguala as leis de escala estilo GPT para geração de imagens e supera o DiT no mesmo orçamento de computação. Esta lição constrói o mecanismo central.

**Tipo:** Construir
**Linguagens:** Python (com PyTorch)
**Pré-requisitos:** Fase 7 Lição 03 (Atenção Multi-Cabeça), Fase 8 Lição 06 (DDPM)
**Tempo:** ~90 minutos

## O problema

A geração autorregressiva dominou a modelagem de linguagem porque escala de forma previsível: mais computação, mais parâmetros, menor perplexidade, saídas melhores. A geração de imagens teve duas tentativas principais de AR antes de 2024: PixelRNN/PixelCNN (pixel a pixel) e DALL-E 1 / Parti / MuseGAN (token a token sobre códigos VQ-VAE).

Ambas sofriam de um problema de ordem de geração. Pixels e tokens são organizados em uma grade 2D, mas o modelo AR precisa visitá-los em uma ordem raster 1D. Um pixel inicial de canto não tem ideia do que a imagem acaba se tornando. A qualidade de geração escalava pior do que GPT em texto e nunca alcançava a qualidade de modelos de difusão com computação equivalente.

O VAR resolve o problema da ordem de geração mudando o que está sendo gerado. Em vez de prever tokens de imagem um a um no espaço, o VAR prevê uma imagem inteira em resoluções crescentes. Passo 1: prever um token 1x1 (o "resumo" geral da imagem). Passo 2: prever uma grade 2x2 de tokens (features mais grosseiras). Passo 3: prever uma grade 4x4. Passo K: prever a grade final (H/8)x(W/8).

Cada escala presta atenção a todas as escalas anteriores (causalmente em "ordem de escala") e em paralelo dentro de sua própria escala. O problema de ordem desaparece: a imagem inteira na escala k é produzida em uma única passagem do transformer.

## O conceito

### Tokenizador Multi-Escala VQ-VAE

O VAR precisa de um **tokenizador discreto multi-escala**. Para uma imagem $x$, ele produz uma sequência de grades de tokens de resolução progressivamente maior:

```
x -> encoder -> latent f
f -> tokenize at 1x1: token grid z_1 of shape (1, 1)
f -> tokenize at 2x2: token grid z_2 of shape (2, 2)
...
f -> tokenize at (H/p)x(W/p): token grid z_K of shape (H/p, W/p)
```

Cada $z_k$ usa o mesmo codebook (tamanho típico 4096-16384). A tokenização em cada escala não é independente — ela é treinada de modo que somar os resíduos em cada escala reconstrua $f$:

```math
f \approx \mathop{\mathrm{upsample}}(\mathop{\mathrm{embed}}(z_1), \text{target\_size}) + \cdots + \mathop{\mathrm{upsample}}(\mathop{\mathrm{embed}}(z_K), \text{target\_size})
```

Esta é uma variante de **VQ residual**. A escala $k$ captura o que as escalas $1 \ldots k-1$ deixaram passar. O decoder recebe a soma de todos os embeddings de escala e produz a imagem.

O tokenizador VQ multi-escala é treinado uma vez (como o VQGAN) e depois congelado. Todo o trabalho generativo é feito pelo modelo autorregressivo por cima.

### Previsão da Próxima Escala (Next-Scale Prediction)

O modelo generativo é um transformer que vê tokens de todas as escalas anteriores e prevê os tokens na próxima escala.

Estrutura da sequência de entrada:
```
[START, z_1 tokens, z_2 tokens, z_3 tokens, ..., z_K tokens]
```

Os embeddings posicionais codificam tanto o índice da escala quanto a posição espacial dentro da escala. A atenção é causal na ordem das escalas e em bloco dentro de uma escala: o token na escala $k$, posição $(i, j)$, pode prestar atenção a todos os tokens nas escalas $1 \ldots k$, incluindo todas as posições da própria escala $k$. Não há ordem intra-escala nem causalidade intra-escala, então todas as posições dentro de uma escala são previstas em paralelo.

Perda de treinamento: em cada escala $k$, preveja os tokens $z_k$ dados todos os tokens das escalas anteriores. Perda de entropia cruzada nos códigos VQ discretos. Mesma estrutura do GPT, exceto que a "sequência" agora é estruturada por escalas.

### Geração

Na inferência:
```
generate z_1 = sample from p(z_1)                    # 1 token
generate z_2 = sample from p(z_2 | z_1)              # 4 tokens in parallel
generate z_3 = sample from p(z_3 | z_1, z_2)         # 16 tokens in parallel
...
decode: f = sum of embed-and-upsample scales 1..K
image = VAE_decoder(f)
```

Para $K = 10$ escalas, a geração leva 10 passagens forward do transformer. Cada passagem produz sua escala inteira em paralelo — sem autorregressão por token dentro de uma escala. Para uma imagem 256x256, isso dá aproximadamente 10 passagens contra 28-50 do DiT.

### Por que Next-Scale vence Next-Token

Três ganhos estruturais:
1. **Do grosseiro para o fino se alinha às estatísticas naturais das imagens.** Tanto a percepção visual humana quanto datasets de imagens exibem regularidades dependentes de escala: a estrutura de baixa frequência é estável e previsível; os detalhes de alta frequência são condicionais ao conteúdo de baixa frequência. A previsão da próxima escala explora isso.
2. **Geração paralela dentro da escala.** Diferente do AR por token estilo GPT, o VAR produz todos os tokens de uma escala em um passo. O comprimento efetivo de geração é em escala logarítmica em vez de linear.
3. **Sem viés de ordem de geração.** Os tokens na escala k enxergam toda a escala k-1; não há viés de "à esquerda de" ou "acima de" que force tokens iniciais a se comprometerem antes que o contexto posterior esteja disponível.

### Lei de Escala

Tian et al. demonstraram que o VAR segue uma curva de escala em lei de potência para FID no ImageNet — exatamente como o GPT faz para perplexidade. Dobrar parâmetros ou computação reduz o erro pela metade de forma confiável. Esse foi o primeiro modelo generativo de imagem a exibir esse tipo de comportamento de escala tão limpo quanto modelos de linguagem. O resultado é que previsões em escala VAR se tornam previsíveis a partir da computação, não palpites empíricos por arquitetura.

### Relação com a Difusão

VAR e difusão compartilham a mesma história de compressão de dados: ambos quebram o problema de geração em uma sequência de subproblemas mais fáceis.

- Difusão: adicionar ruído gradualmente, aprender a desfazer um passo.
- VAR: adicionar resolução gradualmente, aprender a prever a próxima escala.

São eixos diferentes através do problema. Ambos produzem distribuições condicionais tratáveis. Empiricamente, o VAR é mais rápido na inferência (menos passagens, tudo paralelo dentro de uma escala) e iguala ou supera o DiT no ImageNet condicional por classe. VAR condicional por texto (VARclip, HART) é uma direção ativa de pesquisa.

```figure
gx-var-next-scale
```

## Construa na prática

Em `code/main.py` você vai:
1. Construir um pequeno **tokenizador VQ multi-escala** em dados sintéticos de "imagem" (anéis Gaussianos 2D).
2. Treinar um **transformer estilo VAR** para fazer previsão da próxima escala nos tokens.
3. Amostrar chamando o transformer 4 vezes (4 escalas) e decodificando.
4. Verificar que o treinamento ordenado por escala torna a geração paralela dentro de uma escala.

Esta é uma implementação didática. O objetivo é ver a máscara de atenção estruturada por escala e a geração paralela dentro da escala funcionando na prática.

## Entregue

Esta lição produz `outputs/skill-var-tokenizer-designer.md` — uma skill para projetar um tokenizador multi-escala: número de escalas, razões entre escalas, tamanho do codebook, compartilhamento residual e arquitetura do decoder.

## Exercícios

1. **Ablação da contagem de escalas.** Treine o VAR com 4, 6, 8, 10 escalas. Meça a qualidade de reconstrução vs número de passagens autorregressivas. Mais escalas = resíduos mais finos = melhor qualidade, porém mais passagens.

2. **Tamanho do codebook.** Treine tokenizadores com tamanhos de codebook 512, 4096, 16384. Codebooks maiores dão melhor reconstrução, mas previsão mais difícil. Encontre o ponto ótimo.

3. **Verificação de paralelismo dentro da escala.** Para um VAR treinado, meça explicitamente o padrão de atenção. Dentro da escala k, o modelo presta atenção a posições entre escalas, mas não intra-escala? Verifique a implementação da máscara.

4. **Escala do VAR vs DiT.** Para a mesma tarefa condicional por classe no ImageNet, treine VAR e DiT com orçamentos de parâmetros equivalentes (por exemplo, 33M, 130M, 458M). Plote FID vs computação. O VAR deve ficar à frente do DiT em cada tamanho — reproduza o resultado do artigo em pequena escala.

5. **Condicionamento por texto.** Estenda o VAR para receber um embedding de texto (CLIP pooled) como entrada extra de condicionamento via adaLN. Essa é a receita do HART. Quanto o FID melhora na amostragem alinhada ao texto?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| VAR | "Visual AutoRegressive" | Geração de imagem por previsão da próxima escala sobre uma pirâmide de grades de tokens VQ |
| Previsão da próxima escala | "Prever o grosso, depois o fino" | O modelo prevê tokens em escalas de resolução crescente, condicionando em todas as escalas anteriores |
| Tokenizador VQ multi-escala | "VQ Residual" | VQ-VAE que produz K grades de tokens de resolução crescente, com o decoder somando todas as escalas |
| Escala k | "Nível k da pirâmide" | Um dos K níveis de resolução, de 1x1 em k=1 até (H/p)x(W/p) em k=K |
| Paralelo dentro da escala | "Um forward por escala" | Todos os tokens na escala k são previstos em uma passagem do transformer, não autorregressivamente |
| Causal entre escalas | "Atenção ordenada por escala" | Token na escala $k$ pode prestar atenção a todas as escalas $1 \ldots k$, mas não às escalas $k+1 \ldots K$ |
| VQ Residual | "Tokenização aditiva" | Os tokens de cada escala codificam o resíduo deixado pelas escalas inferiores; o decoder soma todos os embeddings de escala |
| Lei de escala do VAR | "Escala estilo GPT para imagem" | O FID segue uma lei de potência previsível na computação, como a perplexidade de modelos de linguagem |
| HART | "VAR híbrido + texto" | Variante de VAR condicional por texto combinando decodificação iterativa estilo MaskGIT com a estrutura de escalas do VAR |
| Embedding de posição de escala | "Tripla (scale, row, col)" | O encoding posicional carrega tanto o índice da escala quanto as coordenadas espaciais dentro da escala |

## Leitura complementar

- [Tian et al., 2024 — "Visual Autoregressive Modeling: Scalable Image Generation via Next-Scale Prediction"](https://arxiv.org/abs/2404.02905) — o artigo do VAR, referência canônica
- [Peebles and Xie, 2022 — "Scalable Diffusion Models with Transformers"](https://arxiv.org/abs/2212.09748) — DiT, o baseline de comparação por difusão
- [Esser et al., 2021 — "Taming Transformers for High-Resolution Image Synthesis"](https://arxiv.org/abs/2012.09841) — VQGAN, a família de tokenizadores que o tokenizador multi-escala do VAR estende
- [van den Oord et al., 2017 — "Neural Discrete Representation Learning"](https://arxiv.org/abs/1711.00937) — VQ-VAE, a fundação da tokenização discreta de imagens
- [Tang et al., 2024 — "HART: Efficient Visual Generation with Hybrid Autoregressive Transformer"](https://arxiv.org/abs/2410.10812) — VAR condicional por texto
