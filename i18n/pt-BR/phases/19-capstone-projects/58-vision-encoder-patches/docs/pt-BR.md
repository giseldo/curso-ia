# Patches do Codificador de Visão

> Um modelo de visão que lê pixels precisa de um tokenizador para pixels. O embedding de patches é esse tokenizador. Corte a imagem em uma grade de quadrados, achate cada quadrado, projete-o através de uma camada linear e adicione um sinal de posição 2D para que o transformer saiba onde cada quadrado estava na imagem original.

**Tipo:** Build
**Linguagens:** Python
**Pré-requisitos:** Fase 19 lições 30-37 (fundamentos da Trilha B)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Tokenizar uma imagem em uma sequência de comprimento fixo de embeddings de patches.
- Implementar uma projeção de patches baseada em `Conv2d` que corresponda à matemática de unfold seguido de camada linear.
- Construir um embedding de posição senoidal 2D determinístico para que a ordem dos tokens codifique a posição espacial.
- Verificar a contagem de patches, o formato do embedding e a equivalência entre `Conv2d` e unfold em um fixture sintético.

## O problema

Um transformer consome uma sequência de vetores. Uma imagem é uma grade de 3 canais. Ler cada pixel como um token explode o comprimento da sequência: uma imagem RGB de 224x224 tem 150.528 tokens, o que um transformer de 12 camadas não consegue comportar na atenção. Ler a imagem como um único vetor gigante achatado joga fora a localidade, da qual a camada de atenção não consegue se recuperar. O trabalho da extremidade frontal (front end) do codificador é comprimir a grade de pixels em algumas centenas de tokens que resumem, cada um, uma região quadrada.

O embedding de patches resolve isso com uma projeção linear. Uma imagem 224x224 cortada em patches de 16x16 produz uma grade 14x14 de 196 patches. Cada patch é achatado de `(3, 16, 16) = 768` valores de pixel em um vetor, e então uma camada linear o mapeia para a dimensão oculta do modelo. O transformer enxerga 196 tokens de dimensão `hidden` (comumente 768) mais um token CLS. Essa é uma sequência que o resto da rede consegue processar.

## O conceito

```mermaid
flowchart LR
  Image[imagem 224x224x3] --> Cut[cortar em patches 16x16]
  Cut --> Grid[grade 14x14 de patches]
  Grid --> Flatten[achatar cada patch]
  Flatten --> Proj[projeção linear]
  Proj --> Tokens[196 tokens de dim hidden]
  Tokens --> Pos[adicionar posição senoidal 2D]
  Pos --> Out[sequência final de tokens]
```

### Por que patches, e não pixels

A atenção é quadrática no comprimento da sequência. Uma sequência de 196 tokens custa `196 * 196 = 38.416` pontuações de atenção por cabeça por camada; uma sequência de 150.528 tokens custa `150.528 * 150.528 = 22,6 bilhões`. Patches compram uma redução de 590.000x na computação de atenção, e uma única região 16x16 carrega sinal suficiente para tarefas de visão de alto nível. O custo é a perda de detalhes espaciais finos dentro de um patch, razão pela qual pilhas multimodais downstream frequentemente executam um segundo ramo de alta resolução quando a localização precisa importa.

### Por que uma projeção linear é suficiente

Cada patch é tratado como um vetor independente. A projeção aprende uma base: detectores de borda, filtros de cor, texturas simples. Uma única camada linear é pequena (`768 * 768 = 589.824` parâmetros para ViT-Base) e treina rápido. Existem troncos convolucionais mais profundos (o ViT "híbrido"), mas uma projeção linear plana é o padrão, e a maioria dos codificadores de pesos abertos modernos vem com exatamente esse formato.

### O truque do `Conv2d`

Um `Conv2d(in_channels=3, out_channels=hidden, kernel_size=patch_size, stride=patch_size)` sem padding dá o mesmo resultado numérico que unfold seguido de camada linear, porque cada posição de saída faz o produto escalar dos pixels do patch contra um filtro. A convolução é a projeção de patches, e a maioria das bases de código em produção a entrega dessa forma porque é mais rápida na GPU e usa um reshape a menos.

### Embeddings de posição

Os tokens não carregam ordem ao sair da projeção. O embedding senoidal 2D dá a cada token um sinal fixo que codifica sua posição `(row, col)`. Metade da dimensão do embedding codifica a posição da linha com seno/cosseno em múltiplas frequências; a outra metade codifica a posição da coluna. A codificação é determinística para que você possa trocar resoluções sem retreinar, e ela interpola de forma limpa para grades que o modelo nunca viu durante o treinamento.

| Componente | Formato | Parâmetros |
|------------|---------|------------|
| Projeção de patches (`Conv2d`) | `(hidden, 3, patch, patch)` | `3 * P * P * hidden + hidden` |
| Embedding de posição (fixo) | `(num_patches, hidden)` | 0 (calculado, não aprendido) |
| Token CLS (aprendido) | `(1, hidden)` | `hidden` |

Para ViT-Base/16 na resolução 224: 590.592 parâmetros na projeção, 768 no token CLS e zero para posição senoidal. A próxima lição (59) empilha um transformer de 12 camadas em cima desse front end.

### Equivalência como verificação de sanidade

O passo de patch tem duas formas de escrever: uma projeção `Conv2d` e um unfold explícito seguido de camada linear. Eles devem produzir a mesma saída para os mesmos pesos. Se não produzirem, a matemática do unfold está errada e o restante do codificador está construído sobre areia. Os testes nesta lição exercitam essa equivalência.

```figure
ch-patch-tokenizer
```

## Construa na prática

`code/main.py` implementa:

- `PatchEmbed`, um `nn.Module` envolvendo `Conv2d` para projeção de patches.
- `sinusoidal_2d(grid_h, grid_w, dim)`, uma função sem estado que constrói a tabela de posições 2D.
- `VisionFrontEnd`, que compõe o embedding de patches, a adição do CLS no início e a soma de posição em uma única passagem forward.
- Um auxiliar `synthesize_image(seed)` que constrói um fixture determinístico 224x224x3 a partir de `numpy.random`.
- Uma demonstração que passa uma imagem de fixture pelo front end e imprime o formato de saída, a norma do token CLS e uma linha do embedding de posição.

Execute:

```bash
python3 code/main.py
```

Saída: o fixture 224x224 é tokenizado para uma sequência de formato `(1, 197, 768)`. O primeiro token é o CLS; os próximos 196 são tokens de patch. As normas do embedding de posição são uniformes dentro de uma linha, o que é a assinatura senoidal.

## Use na prática

O mesmo front end de patches aparece em todo modelo visão-linguagem moderno: CLIP ViT-L/14, SigLIP, DINOv2, a família Qwen-VL e a pilha InternVL começam todos a partir de uma projeção de patches `Conv2d` mais um sinal de posição. As diferenças entre as famílias vivem downstream (pooling CLS vs sem pooling CLS, tokens de registro, tamanhos de patch variados 14 vs 16, resolução dinâmica via posições interpoladas). O frontend desta lição é o substrato sobre o qual cada um desses modelos se apoia.

## Testes

`code/test_main.py` cobre:

- a contagem de patches corresponde a `(image_size / patch_size) ** 2`
- o formato de saída corresponde a `(batch, num_patches + 1, hidden)`
- a projeção `Conv2d` equivale ao unfold manual seguido de linear em um fixture pequeno
- a tabela de posição senoidal é determinística entre chamadas
- o token CLS faz broadcast pela dimensão de batch sem vazamento

Execute-os:

```bash
python3 -m unittest code/test_main.py
```

## Exercícios

1. Substitua a posição senoidal por um `nn.Parameter` aprendido e compare a perda da primeira época em uma tarefa sintética minúscula de classificação. Posições aprendidas vencem em resolução fixa; senoidal vence quando você altera a resolução após o treinamento.

2. Troque o `Conv2d` por um `nn.Unfold` explícito mais `nn.Linear` e verifique se as saídas coincidem dentro da tolerância de ponto flutuante. Mesma matemática, duas formas de escrever.

3. Adicione suporte para tamanhos de patch não quadrados (por exemplo, 32x16 para entradas de aspecto largo) e verifique se a tabela de posição lida com grades não quadradas.

4. Faça o profile do passo de patch nos tamanhos de batch 1, 8 e 64. A projeção de patches raramente é o gargalo; as camadas de atenção downstream dominam.

5. Treine o front end como um extrator de características congelado em um conjunto de dados sintético de formas com 4 classes (círculos, quadrados, triângulos, estrelas). A saída do token CLS deve ser linearmente separável.

## Termos-chave

| Termo | O que significa |
|-------|-----------------|
| Patch | Uma sub-região quadrada da imagem, tipicamente 14x14 ou 16x16 |
| Embedding de patch | Projeção linear de um patch achatado para a dimensão oculta |
| Comprimento da sequência | Número de tokens após a tokenização de patches, geralmente mais o CLS |
| Posição senoidal | Sinal fixo de seno/cosseno que codifica coordenadas de grade 2D |
| Token CLS | Vetor aprendido prefixado à sequência como a cabeça de pooling |

## Leitura complementar

- An Image is Worth 16x16 Words (ViT, 2021) para a formulação original de patch-embed.
- Attention Is All You Need (2017) para a fórmula de posição senoidal adaptada aqui para 2D.
- Artigo do DINOv2 para tokens de registro, uma extensão que você pode adicionar como exercício 6.
