# Codificador Vision Transformer

> Patches sozinhos não enxergam. Um transformer pre-LN de 12 camadas com 12 cabeças de atenção transforma a sequência de tokens de patch em uma sequência de tokens contextuais, com o token CLS fazendo pooling das características de toda a imagem em seu estado oculto final. Esta lição é a sala de máquinas de todo modelo visão-linguagem moderno.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 19 lições 30-37 (fundamentos da Trilha B)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Implementar um bloco transformer pre-LN com autoatenção multi-cabeça e uma subcamada feed-forward.
- Empilhar 12 blocos com 12 cabeças para formar um codificador ViT-Base.
- Conectar o front end de patches da lição 58 ao codificador e executar uma passagem forward.
- Verificar que o token CLS agrega informações de cada patch.

## O problema

O embedding de patches produz uma sequência de 197 tokens, cada um um vetor sem consciência de qualquer outro patch. Uma foto de um gato precisa que cada patch saiba quais patches contêm bigodes, quais contêm o fundo e quais contêm o olho. O transformer é o mecanismo que constrói essa consciência, uma camada de atenção por vez. Sem ele, o front end de patches é um tokenizador inteligente sem compreensão.

A receita padrão tem doze blocos de profundidade, doze cabeças de largura, posicionamento pre-LayerNorm, ativação GELU e uma expansão feed-forward de 4x. Essa receita é a espinha dorsal do CLIP ViT-L, SigLIP, DINOv2, da família Qwen-VL, InternVL e de todo outro codificador de visão de pesos abertos de 2025-2026. A receita é estável o suficiente para que você possa ler qualquer um desses artigos e assumir esse formato de bloco, a menos que eles digam explicitamente o contrário.

## O conceito

```mermaid
flowchart TB
  Input[sequência de tokens B x 197 x 768] --> B1[Bloco 1]
  B1 --> B2[Bloco 2]
  B2 --> Dots[...]
  Dots --> B12[Bloco 12]
  B12 --> LN[LayerNorm final]
  LN --> Out[tokens contextuais B x 197 x 768]
```

```mermaid
flowchart LR
  Token[token x] --> N1[LayerNorm]
  N1 --> Attn[autoatenção multi-cabeça]
  Attn --> R1[+ residual]
  R1 --> N2[LayerNorm]
  N2 --> MLP[FFN: linear -> GELU -> linear]
  MLP --> R2[+ residual]
  R2 --> Out[token x']
```

### Pre-LN vs post-LN

O Transformer original colocava o LayerNorm após o residual. Pre-LN (LayerNorm antes de cada subcamada) é a versão que todo modelo visão-linguagem moderno usa, porque treina de forma estável sem truques de aquecimento (warm-up) da taxa de aprendizado. A diferença é uma linha na passagem forward, e o fluxo de gradientes na profundidade 12+ é da água para o vinho.

### Autoatenção multi-cabeça

Cada cabeça projeta o vetor do token para sua própria tripla `(query, key, value)` com dimensão `head_dim = hidden / num_heads`. Com `hidden = 768` e `heads = 12`, cada cabeça tem `dim = 64`. As 12 cabeças prestam atenção em paralelo, depois suas saídas são concatenadas de volta para a dimensão 768 e passam por uma projeção de saída. O objetivo de ter múltiplas cabeças é que uma cabeça pode aprender "prestar atenção no olho do gato" enquanto outra aprende "prestar atenção no gradiente do fundo" sem interferência.

### Por que a expansão feed-forward de 4x

A FFN vai de `hidden -> 4 * hidden -> hidden` com GELU no meio. O fator 4 é empírico e se manteve em transformers de linguagem e visão desde 2017. Menor (2x) sofre de subajuste (underfitting); maior (8x) sofre de sobreajuste (overfitting) em um orçamento fixo de dados. O MLP é onde o modelo armazena a maioria de seus fatos aprendidos, e o meio mais largo é onde eles ficam.

| Componente | Parâmetros na escala ViT-Base |
|------------|-------------------------------|
| projeção qkv por bloco | `3 * 768 * 768 = 1.77M` |
| projeção de saída por bloco | `768 * 768 = 590K` |
| FFN por bloco (expansão 4x) | `2 * 768 * 4 * 768 = 4.72M` |
| LayerNorm por bloco | `4 * 768 = 3K` |
| Total por bloco | cerca de 7.1M |
| 12 blocos | cerca de 85M |
| Mais o front end | cerca de 86M no total |

ViT-Base é um codificador de 86M de parâmetros. Isso é pequeno pelos padrões de 2026 (SigLIP-So400M tem 400M, o ViT do Qwen-VL tem 675M), mas a arquitetura é idêntica exceto por largura e profundidade.

### Máscara causal ou não?

Vision Transformers são apenas codificadores (encoder-only) e bidirecionais: o token `i` pode prestar atenção ao token `j` para qualquer par. Sem máscara. A autoatenção de texto no decodificador da lição 61 usará uma máscara causal (sua atenção cruzada sobre patches de imagem não usa), mas dentro do codificador de visão, a atenção é totalmente conectada.

### O que o token CLS aprende

O token CLS começa como um parâmetro aprendido, não tem conteúdo próprio de patch e acumula informações por meio da atenção em cada bloco. Na camada final, a linha CLS é um resumo vetorial de toda a imagem; cabeças downstream projetam esse único vetor em logits de classe, embeddings contrastivos ou chaves de atenção cruzada para um decodificador de texto.

```figure
ch-cls-funnel
```

## Construa na prática

`code/main.py` implementa:

- `MultiHeadSelfAttention`, com projeções `qkv` e de saída, a matemática de atenção por produto escalar escalonado e asserções de formato.
- `FeedForward`, o MLP GELU com expansão 4x.
- `Block`, um bloco pre-LN compondo subcamadas de atenção e feed-forward com residuais.
- `ViT`, uma pilha de 12 blocos com um LayerNorm final.
- `VisionEncoder`, que conecta `VisionFrontEnd` da lição 58 à pilha `ViT` e expõe um `forward()` retornando a sequência contextual e o vetor CLS após pooling.
- Uma demonstração que executa uma imagem de fixture sintetizada de 224x224 pelo codificador completo e imprime o formato de entrada, o formato de saída, a contagem de parâmetros e a norma do CLS a cada duas camadas.

Execute:

```bash
python3 code/main.py
```

Saída: o fixture é codificado para um tensor `(1, 197, 768)`. A norma do CLS sobe conforme as camadas se compõem e depois se estabiliza no LayerNorm final. O total de parâmetros é reportado em cerca de 86M.

## Use na prática

O codificador definido aqui é, exceto por largura e profundidade, a mesma pilha de blocos que acompanha todo VLM de pesos abertos em 2025-2026. As diferenças vivem em:

- **Largura e profundidade.** ViT-Large é `hidden=1024, depth=24, heads=16`; SigLIP So400M é `hidden=1152, depth=27, heads=16`. Mesmo bloco.
- **Cabeça de pooling.** Pooling CLS (esta lição) vs pooling médio (SigLIP) vs pooling por atenção (VLMs posteriores).
- **Tratamento de posição.** Senoidal fixo (lição 58) vs 1D aprendido vs ALiBi vs RoPE 2D. A matemática do bloco permanece inalterada.
- **Tokens de registro.** DINOv2 adiciona 4 tokens aprendidos extras no início. Uma linha de código.

Esta pilha de blocos é o substrato. As próximas lições (60-63) se apoiam em cima dela.

## Testes

`code/test_main.py` cobre:

- um único bloco preserva o formato e é invariante ao tamanho de batch da entrada
- as pontuações de atenção somam um ao longo do eixo das chaves (sanidade do softmax)
- caminhos residuais estão conectados (entrada zero ainda produz saída não nula via token CLS)
- uma passagem forward empilhada de 4 camadas produz o formato certo
- os gradientes fluem para a projeção de patches a partir da saída CLS

Execute-os:

```bash
python3 -m unittest code/test_main.py
```

## Exercícios

1. Adicione tokens de registro (4 vetores aprendidos prefixados após o CLS) e execute novamente. Compare a suavidade do mapa de atenção por meio da entropia da distribuição softmax na última camada.

2. Troque pre-LN por post-LN e treine por uma época em um classificador de formas sintético. Observe qual deles treina de forma estável sem aquecimento de taxa de aprendizado (LR warm-up).

3. Implemente o mascaramento causal como um argumento `attn_mask` para que o mesmo bloco possa ser reutilizado como um bloco decodificador. O formato da máscara é `(seq, seq)`, triangular inferior.

4. Faça o profile de uma passagem forward nos tamanhos de batch 1, 8 e 64 com `torch.profiler`. A camada MLP domina o tempo de execução, não a atenção.

5. Substitua as projeções q-k-v de uma cabeça de atenção por um adaptador LoRA de baixo posto (low-rank), congele o restante e verifique se o gradiente flui apenas para onde você espera.

## Termos-chave

| Termo | O que significa |
|-------|-----------------|
| Pre-LN | LayerNorm aplicado antes de cada subcamada em vez de depois |
| Autoatenção | Cada token presta atenção a todos os outros tokens na mesma sequência |
| Multi-cabeça | A dimensão oculta é dividida entre `H` cabeças de atenção independentes |
| Expansão FFN | A camada feed-forward se alarga para `4 * hidden` antes de contrair |
| Pooling CLS | Usar o estado oculto final do primeiro token como o resumo da imagem |

## Leitura complementar

- An Image is Worth 16x16 Words (ViT, 2021) para a receita do codificador.
- DINOv2 (2023) para tokens de registro e o objetivo de pré-treinamento autossupervisionado.
- SigLIP (2023) para a variante de pooling médio e a perda contrastiva sigmoide usada na lição 62.
