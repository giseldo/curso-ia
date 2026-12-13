# Emu3: Predição do Próximo Token para Geração de Imagem e Vídeo

> O Emu3 da BAAI (Wang et al., setembro de 2024) é o resultado de 2024 que deveria ter encerrado o debate difusão-versus-autorregressivo. Um único transformer apenas-decodificador estilo Llama, treinado apenas com o objetivo de predição do próximo token, sobre um vocabulário unificado de texto + tokens de imagem VQ + tokens de vídeo VQ 3D, supera o SDXL em geração de imagem e o LLaVA-1.6 em percepção. Sem perda CLIP. Sem cronograma de difusão. Classifier-free guidance é usado na inferência para qualidade, mas o objetivo central de treinamento é predição do próximo token com teacher forcing. Publicado na Nature. Esta lição lê a tese do Emu3 — por que um tokenizador melhor mais escala é tudo o que você precisa — e contrasta com abordagens de difusão.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript (stdlib, matemática de tokenizador de vídeo 3D + esqueleto de amostrador autorregressivo)
**Pré-requisitos:** Fase 12 · 11 (Chameleon)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Explicar por que o objetivo único de próximo token do Emu3 funciona apesar da suposição antiga de que difusão é necessária para qualidade de imagem.
- Descrever o tokenizador de vídeo 3D: como é um codebook VQ espaço-temporal e por que os patches abrangem o tempo.
- Comparar Emu3 vs Stable Diffusion XL em (computação de treinamento, custo de inferência, teto de qualidade).
- Nomear os três papéis que o mesmo modelo Emu3 desempenha: Emu3-Gen (geração de imagem), Emu3-Chat (percepção), Emu3-Stage2 (geração de vídeo).

## O problema

O senso comum até 2024: geração de imagem precisa de difusão. O argumento: tokens discretos de imagem perdem informação demais para reconstruir detalhes, e a amostragem autorregressiva acumula erro ao longo de milhares de tokens. Stable Diffusion, DALL-E 3, Imagen e Midjourney todos usam alguma forma de difusão. O Chameleon (Lição 12.11) refutou isso parcialmente em pequena escala, mas não igualou o SDXL em qualidade.

O Emu3 atacou o argumento de frente. A tese: tokenizador visual melhor + escala suficiente + perda de próximo token = geração de imagem que supera a difusão no mesmo modelo que também faz percepção.

A aposta era controversa quando foi publicada. Dois anos depois, a família aberta de geração unificada (Emu3, Show-o, Janus-Pro, Transfusion) é o caminho padrão para pesquisa; modelos de fronteira em produção parecem usar alguma variante.

## O conceito

### O tokenizador do Emu3

O ingrediente-chave é o tokenizador visual. O Emu3 treina um tokenizador customizado da classe IBQ (Inverse Bottleneck Quantizer, família SBER-MoVQGAN) com redução de resolução de 8x8 por token. Uma imagem 512x512 vira `64x64 = 4096` tokens com tamanho de codebook 32768.

Isso é maior que os 1024 tokens por 512x512 com `K=8192` do Chameleon em ambos os eixos: quatro vezes mais tokens e um codebook quatro vezes maior. A capacidade extra compra qualidade de reconstrução. A métrica-chave: PSNR de reconstrução em 30,5 dB, competitivo com o espaço latente contínuo do Stable Diffusion em 32 dB.

Para vídeo: um tokenizador VQ 3D codifica um patch espaço-temporal (4 quadros x 8x8 pixels) em um único inteiro. Um clipe de 4s a 8 FPS tem 32 quadros; em 256x256 com redução espacial de 8x e temporal de 4x, a contagem de tokens é `(256/8) * (256/8) * (32/4) = 32 * 32 * 8 = 8.192` tokens.

A qualidade do tokenizador é o teto. A contribuição do Emu3 é em parte "nós treinamos um tokenizador muito bom".

### Treinamento com perda única

O Emu3 usa um único objetivo: predição do próximo token em um vocabulário compartilhado entre tokens de texto, tokens de imagem 2D e tokens de vídeo 3D. Os pesos são multiplicados por fatores específicos de modalidade durante o treinamento para equilibrar a contribuição, mas a função de perda é idêntica.

Treina em uma mistura de:
- Geração de imagem: `<text caption> <image> image_tokens </image>`
- Percepção de imagem: `<image> image_tokens </image> <question> text_tokens`
- Geração de vídeo: `<text caption> <video> video_tokens </video>`
- Percepção de vídeo: análogo.
- Apenas texto: NTP padrão.

O modelo aprende quando emitir tokens de imagem vs tokens de texto a partir da distribuição dos dados. A geração emerge do modelo prevendo tokens de imagem após a tag `<image>`.

### Classifier-free guidance e temperatura

A geração autorregressiva de imagens melhora muito com classifier-free guidance (CFG) na inferência. O Emu3 a usa: gere duas vezes, uma com a legenda completa e outra com uma legenda vazia, misture os logits com um peso de orientação (típico 3.0–7.0). Esse é o mesmo truque de CFG que a difusão usa, emprestado para o cenário autorregressivo.

Temperatura importa: alta demais, artefatos; baixa demais, colapso de modo. A temperatura recomendada do Emu3 é 1.0 para percepção e 0.8 para geração de imagem.

### Três papéis, um modelo

O Emu3 é entregue como três APIs funcionalmente distintas, mas um único conjunto subjacente de pesos:

- Emu3-Gen. Geração de imagem. Entrada texto, saída tokens de imagem.
- Emu3-Chat. VQA e legendagem. Entrada imagem (tokens), saída texto.
- Emu3-Stage2. Geração de vídeo e VQA de vídeo. Entrada texto ou vídeo, saída texto ou vídeo.

Sem cabeçotes específicos de tarefa. Apenas templates de prompt diferentes. Mesmo checkpoint.

### Benchmarks

Do artigo do Emu3 (setembro de 2024):

- Geração de imagem: supera o SDXL no FID do MJHQ-30K (5,4 vs 5,6), geral do GenEval (0,54 vs 0,55 — empate estatístico) e composto do Deep-Eval no mesmo nível.
- Percepção de imagem: fica atrás do LLaVA-1.6 no VQAv2 (75,1 vs 81,8) e MMMU (31,6 vs 35,1), mas o supera no SEED-Bench, OCRBench e ChartQA.
- Geração de vídeo: qualidade em clipes de 4 segundos com FVD competitivo com modelos da era Sora avaliados publicamente.

Os números nem sempre vencem — o Emu3 troca um ponto aqui por um ponto ali —, mas a afirmação "predição do próximo token é tudo o que você precisa" é defensável entre modalidades.

### Custo computacional

O Emu3 é um modelo de 8B de parâmetros. O artigo não publica um total de horas de GPU; para escala, o pré-treinamento do Llama-2-7B usou cerca de 184 mil horas de GPU A100, aproximadamente 21 anos de GPU. Modelos de difusão como o Stable Diffusion 3 treinam em orçamentos semelhantes, mas precisam de codificadores de texto separados e pipelines mais complexos.

Na inferência, o Emu3 é mais lento que o SDXL por imagem: 4096 tokens de imagem a 30 tok/s levam ~2 minutos por imagem 512x512, contra 2–5 segundos do SDXL. Decodificação especulativa e otimização de cache KV estreitam a lacuna, mas não a fecham. Geração autorregressiva de imagem é pesada em computação; esse é o trade-off permanente.

### Por que importa

A contribuição profunda do Emu3 é conceitual. Se a predição do próximo token escala para empatar com a difusão na geração de imagem, o caminho de modelo unificado (uma perda, um backbone, qualquer modalidade) é viável. Modelos futuros não precisam de codificadores de texto separados, escalonadores de difusão separados, VAEs separados. Um transformer, um tokenizador por modalidade, escala.

Show-o, Janus-Pro e InternVL-U todos constroem sobre essa tese ou a desafiam. Laboratórios chineses (BAAI, DeepSeek) publicaram mais agressivamente nessa direção do que laboratórios dos EUA até 2025.

```figure
l5-emu3-next-token
```

## Use na prática

`code/main.py` constrói duas peças de brinquedo:

- Uma calculadora de contagem de tokenizador VQ 2D vs 3D: dados `(resolução, patch, duração_clipe, FPS)`, calcula as contagens de tokens para imagem vs vídeo.
- Um amostrador autorregressivo de tokens de imagem com classifier-free guidance e temperatura.

A implementação de CFG segue a receita do Emu3 — mistura logits condicionais e incondicionais com um peso de orientação.

## Entregue

Esta lição produz `outputs/skill-token-gen-cost-analyzer.md`. Dada uma especificação de produto de geração (imagem ou vídeo, resolução alvo, nível de qualidade, orçamento de latência), ela calcula contagens de tokens, custo de inferência e escolhe entre família Emu3 vs difusão.

## Exercícios

1. O Emu3 produz 4096 tokens por imagem 512x512 com redução 8x8. Calcule o equivalente para 1024x1024 e 2048x2048. O que acontece com a latência de inferência?

2. Leia a Seção 3.3 do Emu3 sobre o tokenizador de vídeo. Descreva o formato do patch VQ 3D e por que ele abrange 4 quadros x 8x8 pixels em vez de um único quadro.

3. Peso de classifier-free guidance 5.0 vs 3.0: qual o efeito visual? Rastreie a matemática em `code/main.py`.

4. Calcule os FLOPs de treinamento para o Emu3 (8B) assumindo 300B de tokens e compare com o Stable Diffusion 3. Qual foi mais caro para treinar?

5. O Emu3 supera o SDXL em FID, mas não no VQAv2 frente a VLMs especializados. Explique por que a abordagem de perda unificada mostra pontos fortes diferentes frente a especialistas em diferentes benchmarks.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Predição do próximo token | "NTP" | Perda autorregressiva padrão: prever `token[i+1]` dado `token[0..i]`; funciona para toda modalidade quando tokenizada |
| Tokenizador IBQ | "Quantizador de gargalo inverso" | Uma classe de VQ-VAE com codebooks maiores (32768+) e reconstrução melhor que a do Chameleon |
| VQ 3D | "Quantizador espaço-temporal" | Codebook indexado por `(tempo, linha, coluna)`; um token cobre 4 quadros x 8x8 pixels |
| Classifier-free guidance | "CFG" | Misturar logits condicionais e incondicionais com peso gamma; eleva a qualidade da imagem na inferência |
| Vocabulário unificado | "Tokens compartilhados" | Texto + imagem + vídeo todos extraídos do mesmo espaço inteiro; o modelo prevê qualquer modalidade que venha a seguir |
| MJHQ-30K | "Benchmark de geração de imagem" | Benchmark de qualidade Midjourney com 30 mil prompts; o Emu3 reporta FID nele |

## Leitura complementar

- [Wang et al. — Emu3: Next-Token Prediction is All You Need (arXiv:2409.18869)](https://arxiv.org/abs/2409.18869)
- [Sun et al. — Emu: Generative Pretraining in Multimodality (arXiv:2307.05222)](https://arxiv.org/abs/2307.05222)
- [Liu et al. — LWM (arXiv:2402.08268)](https://arxiv.org/abs/2402.08268)
- [Yu et al. — MAGVIT-v2 (arXiv:2310.05737)](https://arxiv.org/abs/2310.05737)
- [Tian et al. — VAR (arXiv:2404.02905)](https://arxiv.org/abs/2404.02905)
