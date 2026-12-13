# Janus-Pro: Encoders Desacoplados para Modelos Multimodais Unificados

> Modelos multimodais unificados carregam uma tensão inevitável. A compreensão precisa de características semânticas — SigLIP ou DINOv2 produzem vetores ricos em informação conceitual. A geração precisa de códigos amigáveis à reconstrução — tokens VQ que se recompõem em pixels nítidos. Os dois objetivos não são compatíveis em um único encoder. O Janus (DeepSeek, outubro de 2024) e o Janus-Pro (DeepSeek, janeiro de 2025) argumentam que a solução é parar de tentar: desacoplar os dois encoders. Compartilhe o corpo do transformer entre as tarefas, mas roteie a compreensão pelo SigLIP e a geração por um tokenizer VQ. Com 7B, o Janus-Pro supera o DALL-E 3 no GenEval enquanto empata com o LLaVA no MMMU. Esta lição explica por que dois encoders funcionam onde um falha.

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, roteamento dual-encoder + sinal de corpo compartilhado)
**Pré-requisitos:** Phase 12 · 13 (Transfusion), Phase 12 · 14 (Show-o)
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Explicar por que um único encoder compartilhado compromete a qualidade da compreensão ou da geração.
- Descrever o roteamento do Janus-Pro: características do SigLIP no lado da entrada para compreensão, tokens VQ tanto na entrada quanto na saída para geração.
- Rastrear o escalonamento da mistura de dados que faz o Janus-Pro ter sucesso onde o Janus não teve.
- Comparar arquiteturas desacopladas (Janus-Pro), acopladas contínuas (Transfusion) e acopladas discretas (Show-o).

## O problema

Modelos unificados compartilham um corpo de transformer entre compreensão e geração. Tentativas anteriores (Chameleon, Show-o, Transfusion) usam um único tokenizer visual para ambas as direções. Esse tokenizer é um compromisso:

- Otimizado para reconstrução (geração): o VQ-VAE captura detalhes finos de pixel, mas produz tokens com fraca coerência semântica.
- Otimizado para semântica (compreensão): embeddings do SigLIP agrupam imagens de "gato" perto de tokens de "gato", mas não permitem boa reconstrução.

Show-o e Transfusion pagam por isso com uma taxa visível de qualidade em uma das direções. O Janus-Pro pergunta: por que exigir um único tokenizer quando as tarefas têm necessidades diferentes?

## O conceito

### Codificação visual desacoplada

A arquitetura do Janus-Pro separa os dois encoders:

- Caminho de compreensão. Imagem de entrada → SigLIP-SO400m → MLP de 2 camadas → corpo do transformer.
- Caminho de geração. Imagem de entrada (se condicionado em uma imagem existente) → tokenizer VQ → IDs de token → corpo do transformer.
- Geração de saída. Tokens de imagem previstos pelo transformer → decoder VQ → pixels.

O corpo do transformer é compartilhado. Tudo o que está a montante e a jusante do corpo é específico de cada tarefa.

As entradas são desambiguadas pelo formato do prompt: uma tag `<understand>` roteia pelo SigLIP; `<generate>` roteia pelo VQ. Ou o roteamento fica implícito pela tarefa.

### Por que isso funciona

A perda de compreensão recebe características do SigLIP, que o pré-treinamento no estilo CLIP ajustou para similaridade semântica. Os benchmarks de percepção do modelo melhoram em relação ao Show-o / Transfusion porque as características de entrada são melhores para a tarefa.

A perda de geração recebe tokens VQ, que um tokenizer ajustou para reconstrução. A qualidade da imagem melhora em relação ao Show-o porque os códigos VQ se recompõem em pixels com clareza.

O corpo compartilhado do transformer vê duas distribuições de entrada (SigLIP e VQ) e aprende a trabalhar com ambas. A tese: com dados suficientes + parâmetros suficientes, o corpo absorve a alternância.

### Escalonamento de dados — Janus vs Janus-Pro

O Janus (original, arXiv 2410.13848) introduziu o desacoplamento, mas em pequena escala (1,3B de parâmetros, dados limitados). O Janus-Pro (arXiv 2501.17811) escalou:

- 7B de parâmetros (vs 1,3B).
- 90M de pares imagem-texto para o estágio 1 (alinhamento), acima dos 72M anteriores.
- 72M para o estágio 2 (unificado), acima dos 26M anteriores.
- Adicionou 200k amostras de instrução para geração de imagens no estágio 3.

O resultado: o Janus-Pro-7B empata com o LLaVA no MMMU (60,3 vs ~58) e supera o DALL-E 3 no GenEval (0,80 vs 0,67). Um único modelo aberto, competitivo nos dois extremos do espectro unificado.

### JanusFlow — a variante de rectified flow

O JanusFlow (arXiv 2411.07975) troca o caminho de geração VQ por um caminho de geração por rectified flow (contínuo). A divisão passa a ser SigLIP para compreensão + rectified flow para geração. Os tetos de qualidade sobem ainda mais. A arquitetura continua sendo de encoders desacoplados com corpo compartilhado.

### O papel do corpo compartilhado

O corpo do transformer processa uma sequência unificada, mas com duas distribuições de entrada. Seu trabalho é:

- Para compreensão: consumir características SigLIP + tokens de texto → emitir texto de forma autorregressiva.
- Para geração: consumir tokens de texto + (tokens VQ de imagem opcionais) → emitir tokens VQ de imagem de forma autorregressiva.

O corpo não tem pesos específicos de modalidade por bloco. É o transformer estilo texto que você esperaria encontrar dentro do Qwen ou do Llama, somado aos dois adaptadores de entrada.

Curiosamente, isso significa que o corpo do Janus-Pro pode ser inicializado a partir de um LLM pré-treinado. O Janus-Pro inicializa a partir do DeepSeek-MoE-7B. Essa escolha importa: o LLM contribui com capacidade de raciocínio que modelos unificados treinados puramente do zero têm dificuldade de alcançar.

### Comparação com o InternVL-U

O InternVL-U (Lição 12.10) é o sucessor de 2026. Ele combina:

- Pré-treinamento multimodal nativo (backbone InternVL3).
- Roteamento com encoders desacoplados (SigLIP na entrada, VQ + cabeças de difusão na saída).
- Compreensão + geração + edição unificadas.

O InternVL-U incorpora a escolha arquitetural do Janus-Pro em um framework maior. A ideia de encoders desacoplados tornou-se o padrão para modelos unificados em escala.

### Limitações

Encoders desacoplados adicionam complexidade arquitetural. Dois tokenizers para treinar, dois caminhos de entrada para manter, dois conjuntos de modos de falha. Para produtos que não precisam de geração, o Janus-Pro é superdimensionado — escolha um modelo de compreensão da família LLaVA.

Para produtos que não precisam de compreensão, o Janus-Pro é superqualificado — escolha um modelo Stable Diffusion 3 / Flux.

Para produtos que precisam de ambos, o Janus-Pro é hoje a arquitetura aberta de referência.

```figure
l5-janus-decouple
```

## Use na prática

`code/main.py` simula o roteamento do Janus-Pro:

- Dois encoders simulados: tipo SigLIP (produz vetores semânticos de 256 dimensões) e tipo VQ (produz códigos inteiros).
- Um roteador de prompt que escolhe o encoder com base em uma tag de tarefa.
- Um corpo compartilhado (substituto) que processa sequências de tokens independentemente de qual encoder as produziu.
- Uma troca de cronograma de amostras ponderadas do estágio 1 (alinhamento) para o estágio 3 (ajuste por instrução).

Imprima os caminhos roteados para 3 exemplos: QA de imagem, T2I e edição de imagem.

## Entregue

Esta lição produz `outputs/skill-decoupled-encoder-picker.md`. Dado um produto que quer geração + compreensão unificadas com qualidade próxima à fronteira, ele escolhe entre Janus-Pro, JanusFlow ou InternVL-U com uma recomendação concreta de escala de dados.

## Exercícios

1. O Janus-Pro-7B supera o DALL-E 3 no GenEval. Explique por que um modelo aberto de 7B pode empatar com um modelo proprietário de fronteira na geração, mas não na compreensão.

2. Implemente uma função roteadora: dado o texto do prompt, classifique como `understand` ou `generate`. Como você lida com prompts ambíguos como "descreva e depois esboce"?

3. O JanusFlow substitui o caminho VQ por rectified flow. O que o corpo do transformer passa a emitir e o que muda na perda?

4. Proponha uma quarta tarefa que a arquitetura do Janus-Pro poderia executar com mais um encoder desacoplado. Exemplos: segmentação de imagem (estilo DINO), profundidade (estilo MiDaS).

5. Leia a Seção 4.2 do Janus-Pro sobre escalonamento de dados. Qual estágio de dados mais contribui para o ganho de qualidade em T2I em relação ao Janus?

## Termos-chave

| Termo | O que dizem | O que realmente significa |
|-------|-------------|---------------------------|
| Codificação desacoplada | "Dois encoders visuais" | Tokenizer ou encoder separado por direção: semântico para compreensão, reconstrução para geração |
| Corpo compartilhado | "Um transformer" | Único transformer processa a saída de qualquer um dos encoders; sem pesos específicos de modalidade |
| SigLIP para compreensão | "Características semânticas" | Torre de visão da família CLIP que fornece características conceituais ricas, mas reconstrução ruim |
| VQ para geração | "Códigos de reconstrução" | Tokens quantizados por vetor que decodificam com clareza de volta para pixels |
| JanusFlow | "Variante de rectified-flow" | Janus-Pro com uma cabeça de geração contínua por flow matching em vez de VQ |
| Tag de roteamento | "Tag de tarefa" | Marcador de prompt (`<understand>` / `<generate>`) que seleciona o encoder de entrada |

## Leitura complementar

- [Wu et al. — Janus (arXiv:2410.13848)](https://arxiv.org/abs/2410.13848)
- [Chen et al. — Janus-Pro (arXiv:2501.17811)](https://arxiv.org/abs/2501.17811)
- [Ma et al. — JanusFlow (arXiv:2411.07975)](https://arxiv.org/abs/2411.07975)
- [InternVL-U (arXiv:2603.09877)](https://arxiv.org/abs/2603.09877)
- [Dong et al. — DreamLLM (arXiv:2309.11499)](https://arxiv.org/abs/2309.11499)
