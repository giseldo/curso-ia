# CLIP e Pré-treinamento Contrastivo Visão-Linguagem

> O CLIP da OpenAI (2021) provou uma única ideia grande o suficiente para sustentar os cinco anos seguintes: alinhar um codificador de imagem e um codificador de texto no mesmo espaço vetorial usando apenas pares ruidosos de imagem-legenda da web e uma função de perda contrastiva. Zero rótulos supervisionados. 400M de pares. O espaço de embeddings resultante faz classificação zero-shot, recuperação imagem-texto e se acopla a todo VLM de 2026 como sua torre de visão. O SigLIP 2 (2025) substituiu a softmax por sigmoide e escalou além do CLIP a um custo menor. Esta lição percorre a matemática da InfoNCE até a perda sigmoide par a par e constrói o passo de treinamento em Python usando apenas a stdlib.

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, implementações de InfoNCE + perda sigmoide)
**Pré-requisitos:** Fase 12 · 01 (patches do ViT), Fase 7 (Transformers)
**Tempo:** ~180 minutos

## Objetivos de aprendizagem

- Derivar a perda InfoNCE a partir da informação mútua e implementar uma versão vetorizada numericamente estável.
- Explicar por que a perda sigmoide par a par (SigLIP) escala para batch 32768+ sem a sobrecarga de all-gather que a softmax exige.
- Executar classificação zero-shot no ImageNet construindo templates de texto (`a photo of a {class}`) e tomando o argmax sobre a similaridade do cosseno.
- Nomear as quatro alavancas que o pré-treinamento CLIP / SigLIP oferece: tamanho de batch, temperatura, template de prompt e qualidade dos dados.

## O problema

A visão pré-CLIP era supervisionada. Coletar conjuntos de dados rotulados (ImageNet: 1,2M de imagens, 1000 classes), treinar uma CNN, colocar em produção. Rótulos são caros, enviesam para aquilo em que os anotadores conseguem concordar e não transferem para novas tarefas sem ajuste fino.

A web de imagem-legenda tem mais de um bilhão de pares fracamente rotulados de graça. Uma foto de um golden retriever com texto alternativo "my dog Max in the park" carrega um sinal de supervisão — o texto descreve a imagem. A pergunta: você consegue transformar isso em treinamento útil?

A resposta do CLIP: tratar pares imagem-legenda como uma tarefa de correspondência. Dado um batch de N imagens e N legendas, aprender a casar cada imagem com sua própria legenda contra N-1 distratores. A supervisão é "estas duas coisas pertencem uma à outra; estas N-1 não". Sem rótulos de classe. Sem anotação humana. Apenas uma perda contrastiva.

O espaço de embeddings resultante faz mais do que aquilo para o qual o CLIP foi treinado. O zero-shot do ImageNet funciona porque "a photo of a cat" fica próximo no espaço de embeddings de fotos de gatos que nunca foram explicitamente rotuladas como gatos. Essa é a aposta que deu origem a todo VLM de 2026.

## O conceito

### O codificador duplo

O CLIP tem duas torres:

- Codificador de imagem `f`: ViT ou ResNet, produz um vetor de dimensão D por imagem.
- Codificador de texto `g`: pequeno transformer, produz um vetor de dimensão D por legenda.

Ambas as torres normalizam suas saídas para comprimento unitário. A similaridade é `cos(f(x), g(y)) = f(x)^T g(y)`, já que ambos têm norma unitária.

Para um batch de $N$ pares (imagem, legenda), construa a matriz de similaridade `S` de formato `(N, N)`:

```math
S[i, j] = \cos(f(x_i), g(y_j)) / \tau
```

onde `tau` é uma temperatura treinável (o CLIP inicializa em 0,07; aprendida em espaço logarítmico).

### Perda InfoNCE

O CLIP usa uma entropia cruzada simétrica sobre linhas e colunas:

```
loss_i2t = CE(S, labels=identity)     # o positivo de cada imagem é sua própria legenda
loss_t2i = CE(S^T, labels=identity)   # o positivo de cada legenda é sua própria imagem
loss = (loss_i2t + loss_t2i) / 2
```

Isso é InfoNCE. A softmax na CE força cada imagem a corresponder à sua legenda mais do que a qualquer outra legenda do batch. Os "negativos" são todos os outros itens do batch. Batches maiores = mais negativos = sinal mais forte. O CLIP treinou com batch 32k; escala importa.

### Temperatura

`tau` controla a nitidez da softmax. $\tau$ baixo → distribuição nítida, efeito de mineração de negativos difíceis. $\tau$ alto → suave, todas as amostras contribuem. O CLIP aprende $\log(1/\tau)$, com clipping para evitar colapso. O SigLIP 2 fixa o $\tau$ inicial e usa um viés (bias) treinável em seu lugar.

### Por que a sigmoide escala melhor (SigLIP)

A softmax precisa de toda a matriz de similaridade sincronizada. No treinamento distribuído, você precisa fazer all-gather de todos os embeddings para cada réplica e então calcular a softmax. Isso é quadrático no tamanho do mundo (world size) para comunicação.

O SigLIP substitui a softmax por sigmoide elemento a elemento: para cada par `(i, j)`, a perda é uma classificação binária de "este é o par correspondente?". Os rótulos da classe positiva estão na diagonal; todo o resto é negativo. A perda é:

```math
L = -\frac{1}{N} \sum_{(i, j)} \Big[ y_{ij} \log \mathop{\mathrm{sigmoid}}(S[i,j]) + (1-y_{ij}) \log \mathop{\mathrm{sigmoid}}(-S[i,j]) \Big]
```

`y_ij = 1` se `i == j`, senão 0. A perda de cada par é independente. Nenhum all-gather é necessário. Cada GPU calcula seu bloco local e soma. O SigLIP 2 escala para batch 32k–512k de forma barata, onde o CLIP exigiria proporcionalmente mais comunicação.

### Classificação zero-shot

Dados N nomes de classes, para cada classe construa um template de texto:

```
"a photo of a {class}"
```

Gere o embedding de cada template com o codificador de texto. Gere o embedding da sua imagem com o codificador de imagem. Argmax da similaridade do cosseno = classe prevista. Sem treinamento nas classes-alvo.

Templates de prompt importam. O artigo original do CLIP usou 80 templates por classe (simples, artístico, foto, pintura, etc.) e tirou a média dos embeddings. +3 pontos no ImageNet. O uso moderno normalmente escolhe um ou dois templates.

### Sondas lineares e ajuste fino

Zero-shot é um baseline. Uma sonda linear (linear probe — treinar uma camada linear sobre características congeladas do CLIP para suas classes-alvo) supera o zero-shot em tarefas no domínio. O ajuste fino completo supera a sonda linear no domínio, mas pode prejudicar a transferência zero-shot. Três regimes com três trade-offs.

### SigLIP 2: NaFlex e características densas

O SigLIP 2 (2025) adiciona:
- NaFlex: um único modelo lida com razões de aspecto e resoluções variáveis.
- Características densas melhores para segmentação e estimativa de profundidade, visando o uso como backbone congelado em VLMs.
- Multilíngue: treinado em mais de 100 idiomas, onde o CLIP era apenas em inglês.
- Escala de 1B de parâmetros, onde o CLIP parou em 400M.

Nos VLMs abertos de 2026, o SigLIP 2 SO400m/14 é a torre de visão padrão. O CLIP continua sendo o padrão para recuperação pura imagem-texto quando a distribuição específica de treinamento do LAION-2B casa com seu padrão de consulta.

### ALIGN, BASIC, OpenCLIP, EVA-CLIP

ALIGN (Google, 2021): mesma ideia do CLIP, escala de 1,8B de pares, 90% ruidosos. Provou que dados ruidosos escalam. OpenCLIP (LAION): reprodução aberta do CLIP no LAION-400M / 2B, múltiplas escalas, o checkpoint aberto de referência. EVA-CLIP: inicializa a partir de modelagem de imagem mascarada; backbone forte para VLMs. BASIC: híbrido CLIP+ALIGN do Google. Tudo da mesma família, dados e ajustes diferentes.

### O teto do zero-shot

Modelos da classe CLIP atingem um teto em torno de 76% de zero-shot no ImageNet (CLIP-G, OpenCLIP-G). Ir além exige dados muito maiores (SigLIP 2 chega a 80%+) ou mudanças de arquitetura (cabeçotes supervisionados, mais parâmetros). O benchmark está saturando; o valor real é o espaço de embeddings que os VLMs downstream consomem.

```figure
multimodal-fusion
```

## Use na prática

`code/main.py` implementa:

1. Um codificador duplo de brinquedo (características de imagem baseadas em hash, características de caracteres de texto) para que você veja o formato da InfoNCE sem numpy.
2. Perda InfoNCE em Python puro (estabilidade numérica via log-sum-exp).
3. Perda sigmoide par a par para comparação.
4. Uma rotina de classificação zero-shot: calcula a similaridade do cosseno contra um conjunto de prompts de texto, argmax para predição.

Execute-o e observe a curva de perda. Os números absolutos são de brinquedo; o formato corresponde ao que um treinador real do CLIP emite.

## Entregue

Esta lição produz `outputs/skill-clip-zero-shot.md`. Dado um conjunto de imagens (via caminho) e uma lista de classes-alvo, ela constrói prompts de texto com o template do CLIP, gera embeddings de ambos os lados com um checkpoint declarado (por exemplo, `openai/clip-vit-large-patch14`) e retorna predições top-1 / top-5 com escores de similaridade. A skill se recusa a fazer afirmações sobre classes que não estão na lista de prompts.

## Exercícios

1. Implemente InfoNCE para um batch de 4 pares à mão. Construa a matriz de similaridade 4x4, execute a softmax, selecione a diagonal e calcule a entropia cruzada. Verifique sua implementação em Python contra esse cálculo manual.

2. O SigLIP usa um parâmetro de viés `b` além da temperatura: `S'[i,j] = S[i,j]/tau + b`. Que papel `b` desempenha quando o batch tem um grande desbalanceamento de classes (muito mais negativos do que positivos por linha)? Leia a Seção 3 do SigLIP (arXiv:2303.15343).

3. Construa um classificador zero-shot para gatos vs cachorros. Tente dois templates de prompt: `a photo of a {class}` e `a picture of a {class}`. Meça a acurácia em 100 imagens de teste. O ensemble de templates supera o template único?

4. Calcule o custo de comunicação da InfoNCE com softmax vs sigmoide par a par para uma execução em 512 GPUs com batch 32k. Qual escala como $O(N)$ e qual como $O(N^2)$? Cite a Seção 4 do SigLIP.

5. Leia o artigo de leis de escala do OpenCLIP (arXiv:2212.07143, Cherti et al.). Reproduza a conclusão deles para escalonamento de dados a partir das figuras: com tamanho de modelo fixo, qual é a relação log-linear entre a acurácia zero-shot no ImageNet e o tamanho dos dados de treinamento?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| InfoNCE | "Perda contrastiva" | Entropia cruzada sobre a matriz de similaridade de um batch; o positivo de cada item é seu par, negativos são todo o resto |
| Perda sigmoide | "Perda SigLIP" | Entropia cruzada binária por par; sem softmax, sem all-gather, escala barato em treinamento distribuído |
| Temperatura | "tau" | Escalar que escala os logits antes da softmax/sigmoide; controla a nitidez da distribuição |
| Zero-shot | "Classificação sem ajuste fino" | Usar prompts de texto para construir embeddings de classe e classificar por similaridade do cosseno; sem treino nas classes-alvo |
| Template de prompt | "a photo of a ..." | Estrutura textual ao redor do nome de uma classe; afeta a acurácia zero-shot em 1–5 pontos |
| Codificador duplo | "Duas torres" | Um codificador de imagem + um codificador de texto, saídas em espaço compartilhado de dimensão D |
| Negativo difícil | "Distrator difícil" | Um negativo parecido o suficiente com o positivo para que o modelo precise trabalhar para separá-los |
| Sonda linear | "Congelado + uma camada" | Treinar apenas um classificador linear sobre características congeladas; mede a qualidade das características |
| NaFlex | "Resolução flexível nativa" | Capacidade do SigLIP 2 de ingerir imagens em qualquer razão de aspecto e resolução sem redimensionar |
| Escalonamento de temperatura | "tau parametrizado em log" | O CLIP parametriza `log(1/tau)` para que os gradientes se comportem bem; faz clipping para evitar colapso para tau próximo de zero |

## Leitura complementar

- [Radford et al. — Learning Transferable Visual Models From Natural Language Supervision (arXiv:2103.00020)](https://arxiv.org/abs/2103.00020) — o artigo do CLIP.
- [Zhai et al. — Sigmoid Loss for Language Image Pre-Training (arXiv:2303.15343)](https://arxiv.org/abs/2303.15343) — SigLIP.
- [Tschannen et al. — SigLIP 2 (arXiv:2502.14786)](https://arxiv.org/abs/2502.14786) — multilíngue + NaFlex.
- [Jia et al. — ALIGN (arXiv:2102.05918)](https://arxiv.org/abs/2102.05918) — escala com dados ruidosos da web.
- [Cherti et al. — Reproducible scaling laws for contrastive language-image learning (arXiv:2212.07143)](https://arxiv.org/abs/2212.07143) — leis de escala do OpenCLIP.
