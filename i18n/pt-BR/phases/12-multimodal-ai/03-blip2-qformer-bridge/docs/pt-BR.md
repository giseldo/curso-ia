# Do CLIP ao BLIP-2 — Q-Former como Ponte de Modalidade

> O CLIP alinha imagem e texto, mas não consegue gerar legendas, responder perguntas ou manter uma conversa. O BLIP-2 (Salesforce, 2023) resolveu isso com uma pequena ponte treinável: 32 vetores de consulta (query) treináveis aplicam atenção sobre as características de um ViT congelado via atenção cruzada (cross-attention) e depois se encaixam diretamente no fluxo de entrada de um LLM congelado. 188M de parâmetros de ponte conectaram um ViT-g/14 a LLMs congelados tão grandes quanto o Flan-T5-XXL de 11B. Todo VLM baseado em adaptador até 2026 — MiniGPT-4, InstructBLIP, primos do LLaVA — é um descendente. Esta lição lê a arquitetura do Q-Former, explica seu treinamento em dois estágios e constrói uma versão de brinquedo que alimenta tokens visuais em um decodificador de texto congelado.

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, demo de atenção cruzada + queries treináveis)
**Pré-requisitos:** Fase 12 · 02 (CLIP), Fase 7 (Transformers)
**Tempo:** ~180 minutos

## Objetivos de aprendizagem

- Explicar por que um gargalo treinável entre um codificador de visão congelado e um LLM congelado supera o ajuste fino ponta a ponta em custo e estabilidade.
- Implementar um bloco de atenção cruzada onde um conjunto fixo de queries treináveis atende a características externas de imagem.
- Percorrer o pré-treinamento em dois estágios do BLIP-2: representação (ITC + ITM + ITG) e depois generativo (perda de LM com decodificador congelado).
- Comparar o Q-Former ao projetor MLP mais simples usado no LLaVA e argumentar quando cada escolha vence.

## O problema

Você tem um ViT congelado que produz 256 patch tokens de dimensão 1408 por imagem. Você tem um LLM de 7B congelado que espera embeddings de token de dimensão 4096. A ponte óbvia — uma camada linear de 1408 para 4096 — funciona, mas alimentar todos os 256 patch tokens no contexto do LLM custa 256 tokens extras por imagem. Em um batch de 32 imagens, isso dá 8192 tokens consumidos apenas pela modalidade visual.

A pergunta do BLIP-2: você consegue comprimir a representação de imagem de 256 tokens em muito menos tokens (digamos, 32) preservando informação suficiente para o LLM legendar, responder perguntas e raciocinar sobre a imagem? E você consegue treinar essa ponte sem tocar nos backbones congelados, mantendo o custo de treinamento apenas nos parâmetros da ponte?

A resposta: um Q-Former. 32 vetores de "query" treináveis que fazem atenção cruzada com os patch tokens do ViT, produzindo um resumo visual de 32 tokens que o LLM consome. 188M de parâmetros no total. Treinado com objetivos contrastivo, de correspondência e generativo antes mesmo de tocar no LLM.

## O conceito

### Queries treináveis

O truque central do Q-Former: em vez de deixar os tokens de texto do LLM atenderem aos patches da imagem, introduza um novo conjunto de 32 vetores de query treináveis `Q` e deixe que *eles* atendam aos patches da imagem. As queries são parâmetros do modelo — são aprendidas durante o treinamento e as mesmas 32 queries são usadas para toda imagem.

Após a atenção cruzada, cada query guarda um resumo comprimido da imagem — "descreva o objeto principal", "descreva o fundo", "conte os objetos", etc. As queries não se especializam literalmente em rótulos semânticos; elas aprendem qualquer codificação que faça as perdas downstream caírem.

### Arquitetura

O Q-Former é um pequeno transformer (12 camadas, ~100M de parâmetros) com dois caminhos:

1. Caminho das queries: 32 vetores de query passam por autoatenção (entre si), depois atenção cruzada sobre os patch tokens do ViT congelado, depois FFN.
2. Caminho do texto: um codificador de texto estilo BERT compartilha os pesos de autoatenção e FFN com o caminho das queries. A atenção cruzada é desabilitada para o caminho do texto.

Em tempo de treinamento, ambos os caminhos rodam. As queries e o texto interagem por meio da autoatenção compartilhada, o que significa que as queries podem se condicionar ao texto para tarefas que precisem disso (ITM, ITG). Em tempo de inferência para repasse ao VLM, apenas as queries seguem adiante, produzindo 32 tokens visuais.

### Treinamento em dois estágios

O BLIP-2 pré-treina em dois estágios:

Estágio 1: aprendizado de representação (sem LLM). Três perdas:
- ITC (image-text contrastive): contrastiva estilo CLIP entre tokens de query com pooling e token CLS do texto.
- ITM (image-text matching): classificador binário — este par imagem-texto corresponde? Com mineração de negativos difíceis.
- ITG (image-grounded text generation): cabeçote de LM causal sobre o texto, condicionado nas queries. Força as queries a codificarem conteúdo gerável em texto.

Apenas o Q-Former treina. O ViT está congelado. Nenhum LLM envolvido.

Estágio 2: aprendizado generativo. Acople um LLM congelado (OPT-2.7B ou Flan-T5-XL, etc.). Projete as 32 saídas das queries para a dimensão de embedding do LLM por meio de uma pequena camada linear. Prefixe-as ao prompt de texto. Treine apenas a projeção linear e o Q-Former na perda de LM sobre a sequência concatenada prompt + imagem + legenda.

Após o estágio 2, o Q-Former + projeção é o adaptador visual completo. Na inferência: imagem → ViT → Q-Former → projeção linear → prefixado ao texto → LLM congelado emite a saída.

### Economia de parâmetros

BLIP-2 com ViT-g/14 (1,1B, congelado) + OPT-6.7B (6,7B, congelado) + Q-Former (188M, treinado) = 8B no total, 188M treinados. O Q-Former sozinho representa ~2,4% dos parâmetros de toda a pilha. O custo de treinamento reflete isso: dias em um punhado de A100s contra semanas para ponta a ponta.

Qualidade: o BLIP-2 empata ou supera o Flamingo-80B em VQA zero-shot sendo 50x menor. A ponte funciona.

### InstructBLIP e o Q-Former sensível à instrução

O InstructBLIP (2023) estende o Q-Former com uma entrada extra: o próprio texto da instrução. Na hora da atenção cruzada, as queries agora têm acesso tanto aos patches da imagem quanto à instrução. As queries podem se especializar por instrução ("conte os carros", "descreva o clima") em vez de aprenderem um único resumo fixo. Ganhos em benchmarks em tarefas retidas.

### MiniGPT-4 e a abordagem apenas com projetor

O MiniGPT-4 manteve o Q-Former, mas treinou apenas a projeção linear de saída enquanto congelava todo o resto. Barato, mas o custo é qualidade — as queries eram as do BLIP-2, não as suas. Bom para iteração rápida, não a melhor arquitetura.

### Por que o LLaVA foi pelo caminho mais simples

O LLaVA (2023, Lição 12.05) substituiu o Q-Former por uma MLP simples de 2 camadas que projeta cada patch token do ViT para o espaço do LLM — 576 tokens por imagem para uma grade 24x24, todos alimentados ao LLM. Pior compressão, mas deixa o LLM atender sobre os patches brutos. Na época isso era controverso; no fim de 2023 tornou-se dominante porque dados de instrução visual (LLaVA-Instruct-150k) provaram que a MLP podia ser treinada para preservar sinal suficiente. O trade-off: o contexto do LLaVA enche mais rápido, mas ele escala naturalmente para múltiplas imagens e vídeo.

Em 2026 o campo se dividiu: Q-Former sobrevive onde o orçamento de tokens importa (vídeo longo, muitas imagens); projetor MLP domina onde qualidade bruta por token é a prioridade.

### Atenção cruzada com gate: Flamingo, o ancestral

O Flamingo (Lição 12.04) precedeu o BLIP-2 e usou a mesma ideia de atenção cruzada, mas em toda camada do LLM congelado, não como uma ponte única. O BLIP-2 mostrou que você pode comprimir apenas na camada de entrada e ainda funcionar. Gemini e Idefics combinam ambos: tokens de entrada intercalados mais atenção cruzada com gate opcional para few-shot em contexto.

### Os descendentes de 2026

- Q-Former: BLIP-2, InstructBLIP, MiniGPT-4 e a maioria dos modelos vídeo-linguagem por questões de orçamento de tokens.
- Perceiver resampler: variante do Flamingo (Lição 12.04); família Idefics, Eagle, OmniMAE.
- Projetor MLP: LLaVA, LLaVA-NeXT, LLaVA-OneVision, Cambrian-1.
- Attention pool: VILA, PaliGemma.

Todos os quatro são válidos. A pergunta decisiva é se você está restrito por orçamento de tokens ou por qualidade por token.

```figure
modality-projection
```

## Use na prática

`code/main.py` constrói uma atenção cruzada estilo Q-Former na stdlib:

1. Simula 256 patch tokens de imagem (dimensão 128).
2. Instancia 32 queries treináveis (dimensão 128).
3. Executa atenção cruzada por produto escalar escalonado (Q das queries, K/V dos patches).
4. Projeta para a dimensão do LLM (512) por meio de uma camada linear.
5. Emite os 32 tokens visuais prontos para o LLM.

Toda a matemática em Python puro (laços aninhados sobre vetores). De brinquedo, mas com formato correto. A matriz de pesos de atenção é impressa para que você veja de quais patches cada query puxou informação.

## Entregue

Esta lição produz `outputs/skill-modality-bridge-picker.md`. Dada uma configuração alvo de VLM (contagem de tokens do codificador de visão, orçamento de contexto do LLM, restrições de implantação, alvo de qualidade), ela recomenda Q-Former vs MLP vs Perceiver resampler com uma breve justificativa e uma estimativa de contagem de parâmetros para cada ponte.

## Exercícios

1. Implemente o bloco de atenção cruzada em PyTorch. Verifique que com 32 queries e 256 chaves/valores, a matriz de pesos de atenção é 32 x 256 e cada linha soma 1 após a softmax.

2. No estágio 1 do BLIP-2, o Q-Former roda três perdas simultaneamente: ITC, ITM, ITG. Escreva a assinatura de forward de cada uma em pseudocódigo. Qual delas exige que o caminho do codificador de texto esteja ativo?

3. Compare contagens de parâmetros: Q-Former (12 camadas, 768 oculto) vs um projetor MLP de 2 camadas (1408 → 4096, duas camadas). Em que escala de LLM o custo de 188M do Q-Former se paga em eficiência de treinamento?

4. Leia a Seção 3.2 do artigo do BLIP-2 (arXiv:2301.12597) sobre como o Q-Former é inicializado. Explique por que inicializar a partir do BERT-base (não aleatório) acelera a convergência.

5. Para um vídeo de 10 minutos a 1 FPS amostrado para 60 quadros, calcule o custo de tokens por quadro com (Q-Former → 32 tokens/quadro) vs (projetor MLP → 576 tokens/quadro). Quantos quadros cada ponte consegue encaixar em uma janela de contexto de 128k tokens do LLM antes que o texto do prompt receba qualquer espaço?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Q-Former | "Querying transformer" | Pequeno transformer com 32 vetores de query treináveis que fazem atenção cruzada com características de um ViT congelado |
| Queries treináveis | "Soft prompt para visão" | Um conjunto fixo de parâmetros que serve como lado de query da atenção cruzada; aprendido por modelo, compartilhado entre todas as entradas |
| Atenção cruzada (Cross-attention) | "Q daqui, K/V dali" | Atenção onde query, key e value vêm de fontes diferentes; como as queries extraem informação dos patches do ViT |
| ITC | "Image-text contrastive" | Perda estilo CLIP aplicada às queries com pooling do Q-Former vs CLS do texto |
| ITM | "Image-text matching" | Classificador binário em pares com mineração de negativos difíceis; força as queries a discriminar incompatibilidades finas |
| ITG | "Image-grounded text generation" | Perda de LM causal onde o texto é gerado condicionado nas queries; força as queries a codificarem conteúdo decodificável em texto |
| Pré-treinamento em dois estágios | "Representação e depois generativo" | O Estágio 1 treina o Q-Former sozinho (ITC/ITM/ITG); o Estágio 2 acopla o LLM congelado e treina apenas a projeção + Q-Former |
| Backbone congelado | "Não fazer ajuste fino" | Os pesos do codificador de visão e do LLM ficam fixos; apenas a ponte treina |
| Cabeçote de projeção | "Linear para dim do LLM" | Camada linear final que mapeia a saída do Q-Former para a dimensão de embedding do LLM |
| Perceiver resampler | "Versão do Flamingo" | Atenção cruzada semelhante com queries treináveis; o Flamingo a executa uma vez por imagem para criar latentes fixos e depois os lê via atenção cruzada com gate em toda camada do LLM |

## Leitura complementar

- [Li et al. — BLIP-2 (arXiv:2301.12597)](https://arxiv.org/abs/2301.12597) — o artigo principal.
- [Li et al. — BLIP (arXiv:2201.12086)](https://arxiv.org/abs/2201.12086) — o predecessor com o trio ITC/ITM/ITG.
- [Li et al. — ALBEF (arXiv:2107.07651)](https://arxiv.org/abs/2107.07651) — "align before fuse" — o ancestral conceitual do treinamento do estágio 1.
- [Dai et al. — InstructBLIP (arXiv:2305.06500)](https://arxiv.org/abs/2305.06500) — Q-Former sensível à instrução.
- [Zhu et al. — MiniGPT-4 (arXiv:2304.10592)](https://arxiv.org/abs/2304.10592) — abordagem apenas com projetor.
- [Jaegle et al. — Perceiver IO (arXiv:2107.14795)](https://arxiv.org/abs/2107.14795) — arquitetura geral para atenção cruzada com queries treináveis.
