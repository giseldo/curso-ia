# LLaVA-OneVision: Imagem Única, Múltiplas Imagens e Vídeo em Um Único Modelo

> O LLaVA-OneVision é um modelo visão-linguagem aberto que lida com imagem única, múltiplas imagens e vídeo em um único modelo. Nesta lição você percorre seu orçamento de tokens visuais e seu currículo de treinamento, e constrói um solucionador de orçamento de tokens e um planejador de currículo para ver por que habilidades de imagem única se transferem para vídeo. Antes do LLaVA-OneVision (Li et al., agosto de 2024), o mundo dos VLMs abertos tinha linhagens separadas: LLaVA-1.5 para imagens únicas, modelos multi-imagem como Mantis e VILA, modelos de vídeo como Video-LLaVA e Video-LLaMA. Cada um vencia em seu benchmark e falhava nos outros. O LLaVA-OneVision argumentou que um único currículo poderia treinar um modelo para dominar todos os três cenários, e que os efeitos emergentes de transferência de tarefas (habilidades de imagem única exportadas para vídeo, raciocínio multi-imagem exportado para imagem única) superavam a soma dos especialistas. A receita é enganosamente simples: um orçamento de tokens visuais equilibrado entre cenários, mais um currículo explícito que avança de imagem única para OneVision (multi-imagem) e para vídeo. Esta lição lê o orçamento, o currículo e os comportamentos emergentes.

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, solucionador de orçamento de tokens + planejador de currículo)
**Pré-requisitos:** Fase 12 · 05 (LLaVA), Fase 12 · 06 (any-resolution)
**Tempo:** ~180 minutos

## Objetivos de aprendizagem

- Projetar um orçamento de tokens visuais que permaneça equilibrado entre entradas de imagem única, múltiplas imagens e vídeo.
- Ordenar um currículo de treinamento que transfira habilidades de imagem única para vídeo sem esquecimento catastrófico.
- Explicar por que um único modelo supera especialistas na mesma contagem de parâmetros quando o currículo é bem feito.
- Nomear as três capacidades emergentes reportadas pelo LLaVA-OneVision: raciocínio multicâmera, prompting set-of-mark e agente de captura de tela de iPhone.

## O problema

Imagem, múltiplas imagens e vídeo estressam um modelo de maneiras diferentes.

Imagem única quer tokens de alta resolução (AnyRes, ~2880 tokens visuais) para capturar OCR e detalhes finos. Orçamento por amostra: uma imagem, 2880 tokens.

Múltiplas imagens querem várias imagens em resolução moderada (~576 tokens cada) para que o raciocínio entre imagens caiba no contexto. Orçamento por amostra: 4–8 imagens, 576 cada, 2300–4600 tokens.

Vídeo quer muitos quadros em baixa resolução (~196 tokens por quadro após pooling) para capturar dinâmicas temporais. Orçamento por amostra: 8–32 quadros, 196 cada, 1600–6200 tokens.

Se você treina modelos separados, escolhe um orçamento. Se treina um único modelo, precisa que o orçamento escale de forma sensata entre os cenários sem estourar o contexto.

Antes do OneVision, a resposta padrão era "treine um cenário, ignore os outros". O Video-LLaVA adaptou vídeo em cima de um modelo de imagem com estágios extras de treinamento. O LLaVA-NeXT adicionou suporte multi-imagem com fatiamento. Nenhum lidava com todos os três de forma limpa.

## O conceito

### O orçamento de tokens do OneVision

O LLaVA-OneVision não fixa uma contagem exata de tokens. Ele equilibra a contagem máxima de tokens visuais por amostra para que os três cenários caiam na mesma faixa, aproximadamente de 6.000 a 9.000 tokens, alocados de forma diferente por cenário:

- Imagem única: AnyRes-Max-9 (até 9 blocos + uma visão base), cada visão 384x384 gerando 729 tokens do SigLIP SO400M. Máximo: `729 * (1 + 9) = 7290` tokens.
- Múltiplas imagens: cada imagem em 384 sem fatiamento, 729 tokens sem pooling. Até 12 imagens → 8748 tokens.
- Vídeo: até 32 quadros em 384 com pooling bilinear 2x2 → 196 tokens por quadro. Total: `32 * 196 = 6272` tokens.

A alocação mantém os totais máximos na mesma banda, de modo que nenhum cenário domina o contexto nem o gradiente. O codificador produz geometria diferente por cenário, mas o LLM consome um orçamento semelhante. O planejador em `code/main.py` abaixo usa um orçamento de brinquedo menor, de 4096, para mostrar a mesma lógica de balanceamento.

### O currículo em três estágios

O LLaVA-OneVision treina em três estágios:

1. SFT de imagem única (estágio SI). Todos os dados são imagem-única-mais-texto. Treina em entrada AnyRes de alta resolução. Isso ensina percepção, OCR e compreensão fina. Usa dados do LLaVA-NeXT mais dados de imagem única específicos do OneVision.
2. SFT OneVision (estágio OV). Mistura imagem única + múltiplas imagens + vídeo (quadros amostrados uniformemente). Treina no orçamento unificado de tokens. Isso ensina o modelo a lidar com formatos de batch heterogêneos. Sem reinicialização de pesos — continua do estágio SI.
3. Transferência de tarefas (estágio TT). Continua com uma mistura de tarefas-alvo, tipicamente mais pesada em múltiplas imagens ou vídeo dependendo do produto. Ajuste fino opcional para implantação.

Crítico: a ordem do currículo importa. Treinar vídeo primeiro ou múltiplas imagens primeiro produz desempenho pior em imagem do que imagem única primeiro, mesmo com os mesmos dados. O artigo faz essa ablação explicitamente.

### Por que o currículo funciona

O treinamento em imagem única constrói a base perceptual. Patch tokens carregam características visuais finas; o LLM aprende a integrá-las ao texto. Múltiplas imagens e vídeo introduzem desafios estruturais (qual imagem é qual, o que aconteceu primeiro) que são difíceis de aprender sem uma base perceptual forte.

Se você treinar todos os cenários do zero juntos, o modelo sofre subajuste na percepção (dados limitados de imagem única por batch) e superajuste na estrutura (muitos dados multi-imagem / vídeo). Resultado: um modelo que segue padrões de raciocínio entre imagens, mas é visualmente raso.

A ordenação curricular entrega força perceptual do estágio SI e, em seguida, raciocínio composicional/temporal do estágio OV, sem perder nenhum dos dois.

### Habilidades emergentes entre cenários

O artigo do LLaVA-OneVision reporta três capacidades emergentes:

1. Raciocínio multicâmera. Treinado em múltiplas imagens + vídeo separadamente; na inferência, solicitado a raciocinar sobre uma cena de direção multicâmera. O modelo integra corretamente as visões apesar de nunca ter visto exatamente esse formato no treinamento.
2. Prompting set-of-mark. O usuário anota objetos em uma imagem com marcas numeradas; o modelo raciocina sobre "o que a marca 3 está fazendo em relação à marca 7". Não foi treinado nem em marcas nem em anotações; aprendeu da combinação de ancoragem espacial + referência multi-imagem.
3. Agente de captura de tela de iPhone. O usuário fornece uma captura de tela de iPhone e pede para planejar o próximo clique. Treinado em capturas de tela de UI, vídeo de fluxos de trabalho de usuários e pares antes/depois multi-imagem. Generaliza para o caso de uso de agente.

Essas não são tarefas treinadas diretamente; elas emergem da estrutura composicional do currículo.

### Pooling de tokens visuais

O orçamento de tokens exige pooling. O OneVision usa interpolação bilinear na grade 2D de patches: `24x24 = 576` patches viram `12x12 = 144` (fator 2x) ou `8x8 = 64` (fator 3x). O pooling é feito no espaço da grade de patches, não no espaço de tokens, para preservar a localidade.

A escolha do fator de pooling por cenário é ela própria um hiperparâmetro. Menos pooling = mais tokens = representação mais rica. Mais pooling = menos tokens = mais quadros / imagens cabem.

### LLaVA-OneVision-1.5

A continuação de 2025 (LLaVA-OneVision-1.5, arXiv 2509.23661) é "totalmente aberta" em dados de treinamento, pesos do modelo e código. Empata com a lacuna proprietária em alguns benchmarks e democratiza a receita. Mesmo currículo, mais dados, LLM base melhor. Sem mudança de arquitetura.

### Contraste com o Qwen2.5-VL

O Qwen2.5-VL (Lição 12.09) faz escolhas diferentes. Ele usa M-RoPE e FPS dinâmico em vez de pooling fixo. Seu orçamento escala com a entrada — um vídeo de 1 minuto usa mais tokens do que um vídeo de 5 segundos. O LLaVA-OneVision fixa o orçamento e escala o pooling. Ambos funcionam; eles trocam configurabilidade por previsibilidade.

```figure
l5-onevision-budget
```

## Use na prática

`code/main.py` é um planejador de currículo e orçamento para um VLM estilo OneVision. Dado um orçamento de tokens por amostra e uma mistura alvo de cenários (digamos, 40% imagem única, 30% múltiplas imagens, 30% vídeo), ele:

- Aloca resolução, fator de pooling e quadros por cenário.
- Verifica se todo cenário cabe dentro do orçamento compartilhado.
- Reporta a contagem de tokens esperada, os FLOPs do LLM e quais cenários estão subtokenizados.
- Imprime um cronograma de treinamento estágio por estágio.

Use-o para planejar um ajuste fino do OneVision ou para validar o custo por requisição de uma implantação de VLM.

## Entregue

Esta lição produz `outputs/skill-onevision-budget-planner.md`. Dada uma distribuição de tarefas-alvo e um orçamento por amostra, ela emite o fator AnyRes, o pooling por quadro, a contagem de quadros de vídeo e os pesos dos estágios do currículo. Use sempre que treinar ou ajustar um VLM de cenários unificados.

## Exercícios

1. Seu produto suporta 80% imagem única, 10% múltiplas imagens (2–4 imagens), 10% vídeo (8–16 quadros). Projete o orçamento de tokens. Onde você colocaria o orçamento extra economizado por não fazer multi-imagem pesado?

2. Leia a Seção 4.3 do LLaVA-OneVision (capacidades emergentes). Proponha uma quarta habilidade emergente que o currículo provavelmente destravaria, mas que o artigo não reportou.

3. Inverta a ordem do currículo — treine múltiplas imagens primeiro, depois imagem única, depois vídeo. Preveja quais benchmarks degradam e por quê.

4. O artigo reporta benchmarks de vídeo treinados com apenas 8 quadros por amostra. Isso generaliza para vídeos de 30 segundos na inferência? O que quebra primeiro — o orçamento de tokens ou o raciocínio temporal?

5. O pooling bilinear de patches 24x24 para 12x12 é uma redução de 2x por dimensão, logo 4x menos tokens. Implemente o pooling em Python stdlib e verifique que a média sobre cada bloco 2x2 corresponde à saída bilinear.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Cenário OneVision | "Imagem única, multi-imagem ou vídeo" | Um dos três formatos de entrada com que o VLM unificado lida; o orçamento permanece equilibrado entre eles |
| Orçamento de tokens | "Quantos tokens por amostra" | Total de tokens visuais que o LLM vê por amostra de treinamento/inferência, cerca de 6k a 9k no máximo no LLaVA-OneVision |
| Currículo | "Ordem de treinamento" | Ordenação de estágios (imagem única → múltiplas imagens → vídeo) escolhida para transferência emergente |
| Pooling bilinear | "Encolhimento de tokens" | Aplicar interpolação bilinear à grade de patches (2D) para reduzir a contagem de tokens preservando a localidade |
| Habilidade emergente | "Não treinado, ainda funciona" | Capacidade que aparece na inferência sem dados de treinamento correspondentes, devido à composição do currículo |
| AnyRes-k | "Configuração de k blocos" | k sub-blocos de resolução fixa mais uma miniatura, típico $k \in \lbrace 4, 9 \rbrace$ |
| Transferência de tarefas | "Generalização entre cenários" | Habilidades aprendidas em imagem única que se aplicam a vídeo (e vice-versa) via backbone compartilhado |

## Leitura complementar

- [Li et al. — LLaVA-OneVision (arXiv:2408.03326)](https://arxiv.org/abs/2408.03326)
- [LLaVA-OneVision-1.5: Fully Open Framework (arXiv:2509.23661)](https://arxiv.org/abs/2509.23661)
- [Lin et al. — Video-LLaVA (arXiv:2311.10122)](https://arxiv.org/abs/2311.10122)
- [Lin et al. — VILA (arXiv:2312.07533)](https://arxiv.org/abs/2312.07533)
- [Wang et al. — Qwen2-VL (arXiv:2409.12191)](https://arxiv.org/abs/2409.12191)
