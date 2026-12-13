# LLaVA e Ajuste por Instrução Visual

> O LLaVA (abril de 2023) é a arquitetura multimodal mais copiada do planeta. Ele substituiu o Q-Former do BLIP-2 por uma MLP de 2 camadas, substituiu a atenção cruzada com gate do Flamingo por concatenação ingênua de tokens e treinou em 158 mil turnos de instrução visual gerados pelo GPT-4 a partir de legendas apenas em texto. Todo profissional que construiu um VLM entre 2023 e 2026 construiu alguma variante do LLaVA. O LLaVA-1.5 trocou para um projetor MLP e um codificador de 336px. O LLaVA-NeXT adicionou fatiamento AnyRes para entrada em alta resolução. O LLaVA-OneVision unificou imagem, múltiplas imagens e vídeo em uma única receita. Esta lição lê a receita, implementa o projetor e explica por que "o mais simples venceu".

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, projetor + construtor de template de instrução)
**Pré-requisitos:** Fase 12 · 02 (CLIP), Fase 11 (Engenharia de LLM — ajuste por instrução)
**Tempo:** ~180 minutos

## Objetivos de aprendizagem

- Construir um projetor MLP de 2 camadas que mapeia embeddings de patch do ViT (dim 1024) para a dimensão de embedding de um LLM (dim 4096).
- Percorrer a receita em dois estágios do LLaVA: (1) alinhamento do projetor em 558 mil pares de legendas, (2) ajuste por instrução visual em 158 mil turnos gerados pelo GPT-4.
- Construir um prompt no formato LLaVA com o marcador de token de imagem, prompt de sistema e turnos de usuário/assistente.
- Explicar por que a comunidade migrou do Q-Former para a MLP apesar da vantagem do Q-Former em orçamento de tokens.

## O problema

O Q-Former do BLIP-2 (Lição 12.03) comprime uma imagem para 32 tokens. Limpo, eficiente, bom para benchmarks. Mas ele tem dois problemas.

Primeiro, o Q-Former é treinável, mas sua perda não é a tarefa final. O Estágio 1 treina ITC+ITM+ITG. O Estágio 2 treina perda de LM. As queries aprendem alguma representação intermediária que o LLM depois precisa decodificar. Informação se perde no gargalo.

Segundo, o Q-Former consome 188M de parâmetros, e na escala do LLaVA em 2023 você tinha que co-projetá-lo com seu LLM-alvo. Mudou o LLM, retreine o Q-Former. Mudou o codificador de visão, retreine. Cada combinação era um projeto de P&D separado.

A resposta do LLaVA foi embaraçosa de tão simples: pegue os 576 patch tokens do ViT, passe cada um por uma MLP de 2 camadas (`1024 → 4096 → 4096`) e despeje todos os 576 na sequência de entrada do LLM. Sem gargalo. Sem pré-treinamento de estágio 1 em objetivos estranhos. Apenas treine a MLP em uma perda direta de LM.

De onde vêm os dados? A segunda sacada do LLaVA: usar o GPT-4 (apenas texto) para gerar dados de instrução. Alimente o GPT-4 com a legenda do COCO e os dados de caixas delimitadoras (bounding boxes) de uma imagem, peça a ele para produzir conversas, descrições e perguntas de raciocínio complexo. 158 mil turnos de instrução-resposta de graça. Sem anotação humana.

O resultado: um VLM que rodou em 8 A100s por um dia, superou o Flamingo no MMMU e entregou um checkpoint aberto que a comunidade pôde estender. No fim de 2023 ele já havia gerado mais de 50 forks.

## O conceito

### A arquitetura

LLaVA-1.5 em 7B:
- Codificador de visão: CLIP ViT-L/14 @ 336 (congelado no estágio 1, opcionalmente descongelado no estágio 2).
- Projetor: MLP de 2 camadas com ativação GELU, `1024 → 4096 → 4096`.
- LLM: Vicuna-7B v1.5 (uma variante de 13B usa Vicuna-13B; forks posteriores migraram para Llama-3.1-8B).

Passo forward em uma imagem + prompt de texto:

```
img -> ViT -> 576 patches of dim 1024
patches -> MLP -> 576 tokens of dim 4096
prompt: system + "<image>" placeholder + user question
replace <image> token with the 576 projected tokens
feed the full sequence to the LLM
decode response
```

A imagem ocupa 576 tokens do contexto do LLM. Em um contexto de 2048, isso deixa 1472 tokens para texto. Em um contexto de 32k, é um erro de arredondamento.

### Estágio 1: alinhamento do projetor

Congele o ViT. Congele o LLM. Treine apenas a MLP de 2 camadas. Conjunto de dados: 558 mil pares imagem-legenda (LAION-CC-SBU). Perda: modelagem de linguagem sobre a legenda, condicionada nos tokens de imagem projetados.

Em uma única época com batch 128 isso termina em poucas horas. O projetor aprende a mapear o espaço do ViT para o espaço do LLM. Sem supervisão específica de tarefa.

### Estágio 2: ajuste por instrução visual

Descongele o projetor (ainda treinável). Descongele o LLM (geralmente completo, às vezes LoRA). Treine em 158 mil turnos de instrução visual.

Os dados de instrução são o truque. Liu et al. os geraram assim:
1. Pegue uma imagem do COCO.
2. Extraia a descrição textual (5 legendas humanas + lista de caixas delimitadoras).
3. Envie ao GPT-4 com três templates de prompt:
   - Conversa: "Gere um diálogo de ida e volta entre um usuário e um assistente sobre esta imagem."
   - Descrição detalhada: "Dê uma descrição rica e detalhada da imagem."
   - Raciocínio complexo: "Faça uma pergunta que exija raciocínio sobre a imagem e depois responda."
4. Analise a saída do GPT-4 em pares (instrução, resposta).

Nada disso toca na imagem diretamente — apenas na descrição textual. O GPT-4 alucina conteúdo visual plausível. Há algum ruído, mas funcionou: 158 mil turnos foram suficientes para destravar o diálogo.

### Por que a comunidade copiou isso

- Sem perdas específicas do estágio 1 para ajustar. Perda de LM do início ao fim.
- O projetor treina em horas, não em dias.
- O LLM pode ser trocado (LLaVA-Llama2, LLaVA-Mistral, LLaVA-Llama3) retreinando apenas o projetor.
- O pipeline de dados de instrução visual usa GPT-4 e é barato para regenerar para um novo domínio.

### LLaVA-1.5 e LLaVA-NeXT

O LLaVA-1.5 (outubro de 2023) adicionou:
- Dados de tarefas acadêmicas (VQA, OKVQA, RefCOCO) misturados ao ajuste por instrução.
- Prompt de sistema melhor.
- Um projetor MLP de 2 camadas no lugar da camada linear única original, e CLIP ViT-L/14 a 336px (576 tokens) no lugar de 224px (256 tokens). As sequências de treinamento permaneceram em 2048 tokens.
- Uma variante HD com divisão em grade no artigo, que o LLaVA-NeXT posteriormente lançou como AnyRes.

O LLaVA-NeXT (janeiro de 2024) adicionou:
- AnyRes: divide imagens de alta resolução em uma grade 2x2 ou 1x3 de recortes de 336x336, mais uma miniatura global de baixa resolução. Cada recorte vira 576 tokens. Uma grade 2x2 mais a miniatura gera cerca de 2880 tokens visuais por imagem. Uma grade 1x3 tem menos recortes, então custa menos tokens. Tarefas de OCR e gráficos deram um salto.
- Mistura melhor de dados de instrução com ShareGPT4V (legendas de alta qualidade do GPT-4V).
- LLMs base mais fortes (Mistral-7B, Yi-34B).

### LLaVA-OneVision

A Lição 12.08 cobre o OneVision em profundidade. Versão curta: mesmo projetor, mas treinado com um currículo que cobre imagem única, múltiplas imagens e vídeo em um único modelo com orçamento compartilhado de tokens visuais.

### A comparação com o Q-Former

| | Q-Former (BLIP-2) | MLP (LLaVA) |
|---|---|---|
| Tokens visuais por imagem | 32 | 576 (base) ou ~2880 (AnyRes, grade 2x2) |
| Parâmetros treináveis | 188M + LM | ~22M (7B) + LM |
| Perda do Estágio 1 | ITC+ITM+ITG | Apenas LM |
| Troca de LLM | Exige retreinamento | Troca com retreinamento mínimo |
| Múltiplas imagens | Desajeitado | Natural (concatenação) |
| Vídeo | Desajeitado | Natural (concatenação por quadro) |
| Orçamento de tokens | Pequeno | Grande |

A MLP vence em simplicidade e flexibilidade de tokens. O Q-Former vence em orçamento de tokens. No fim de 2023, o orçamento de tokens deixou de ser a restrição limitante (os contextos dos LLMs cresceram para 32k–128k+) e a simplicidade dominou.

### O formato do prompt

```
A chat between a curious human and an artificial intelligence assistant. The assistant gives helpful, detailed, and polite answers to the human's questions. USER: <image> Describe this image in detail. ASSISTANT: The image shows ...
```

`<image>` é um token marcador (placeholder). Antes da tokenização, ele é substituído pelos 576 tokens visuais (ou cerca de 2880 com uma grade AnyRes 2x2). O tokenizador vê uma sequência um pouco mais longa do que aquela em que foi treinado, mas o LLM lida com a nova entrada porque o estágio 1 o ensinou a fazer isso.

### Economia de parâmetros

Detalhamento do LLaVA-1.5-7B:
- CLIP ViT-L/14 @ 336: 303M (congelado no estágio 1, frequentemente descongelado no estágio 2).
- Projetor (2x linear): ~22M treináveis.
- Llama-7B: 7B.
- Total: 7,3B de parâmetros. Treináveis durante o estágio 2: 7B completos + 22M do projetor.

Custo de treinamento para o estágio 2: ~20 horas em 8xA100. Esse é o número-chave — um dia, um nó, reproduzível. É por isso que o LLaVA se espalhou.

```figure
mm-llava-projector
```

## Use na prática

`code/main.py` implementa:

1. O projetor MLP de 2 camadas (dim 16 → 32 → 32 em escala de brinquedo) em Python puro.
2. O pipeline de construção de prompt: prompt de sistema + `<image>` substituído por N tokens projetados + turno do usuário + marcador de geração do assistente.
3. Um visualizador de como o bloco visual de 576 tokens fica no contexto do LLM (porcentagem de contexto 2k / 32k / 128k consumida).

## Entregue

Esta lição produz `outputs/skill-llava-vibes-eval.md`. Dado um checkpoint da família LLaVA, ela executa uma suíte vibes-eval de 10 prompts (3 legendagem, 3 VQA, 2 raciocínio, 2 recusa) e reporta um placar legível por humanos. Não é um benchmark; é um teste de fumaça para confirmar que o projetor e o LLM estão se conectando bem.

## Exercícios

1. Calcule a contagem de parâmetros treináveis para o projetor MLP de 2 camadas em `1024 → 4096 → 4096`. Com GELU e viés (bias), qual fração do LLaVA-13B ele representa?

2. Construa um prompt LLaVA para um caso de "recusa" — a imagem contém um indivíduo privado. Escreva a resposta esperada do assistente. Por que o LLaVA deveria recusar isso em zero-shot e quais dados de treinamento seriam necessários para reforçar a recusa?

3. Leia a seção AnyRes do blog do LLaVA-NeXT. Calcule a contagem de tokens visuais para uma imagem 1344x672 no AnyRes. Compare com os 576 tokens base em 336x336.

4. O projetor do estágio 1 do LLaVA é treinado com perda de LM em legendas. O que acontece se você pular o estágio 1 e for direto para o estágio 2 (ajuste por instrução visual)? Cite a ablação do Prismatic VLMs (arXiv:2402.07865) para a resposta.

5. O LLaVA-Instruct-150k usa GPT-4 com legendas do COCO para gerar instruções. Para um novo domínio (raios-X médicos, imagens de satélite), descreva o pipeline de dados em quatro etapas para gerar instruções de domínio. O que pode dar errado em cada etapa?

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Projetor | "Ponte MLP" | MLP de 2 camadas com GELU que mapeia a dim do ViT para a dim do LLM |
| Token de imagem | "Marcador <image>" | Marcador no prompt substituído por N tokens visuais projetados antes da inferência |
| Ajuste por instrução visual | "Estágio 2 do LLaVA" | Treinamento em triplas (imagem, instrução, resposta) geradas pelo GPT-4 |
| Alinhamento do estágio 1 | "Pré-treinamento do projetor" | Congelar ViT e LLM, treinar o projetor com perda de LM em legendas |
| AnyRes | "Fatiamento multi-recorte" | Dividir imagem de alta resolução em uma grade de blocos de tamanho fixo e concatenar os tokens visuais de cada bloco |
| LLaVA-Instruct | "Gerado pelo GPT-4" | 158 mil pares instrução-resposta sintetizados a partir de legendas do COCO + GPT-4 |
| Congelamento do codificador de visão | "Backbone travado" | Pesos do CLIP não são atualizados no estágio 1, às vezes tampouco no estágio 2 |
| ShareGPT4V | "Legendas melhores" | 1M de legendas densas geradas pelo GPT-4V, usadas para alinhamento de maior qualidade |
| VQA | "Visual question answering" | Tarefa de responder a uma pergunta aberta sobre uma imagem |
| Prismatic VLMs | "Artigo do espaço de design" | Ablação de Karamcheti 2024 testando sistematicamente escolhas de projetor e dados |

## Leitura complementar

- [Liu et al. — Visual Instruction Tuning (arXiv:2304.08485)](https://arxiv.org/abs/2304.08485) — o artigo do LLaVA.
- [Liu et al. — Improved Baselines with Visual Instruction Tuning (arXiv:2310.03744)](https://arxiv.org/abs/2310.03744) — LLaVA-1.5.
- [Chen et al. — ShareGPT4V (arXiv:2311.12793)](https://arxiv.org/abs/2311.12793) — conjunto de dados de legendas densas.
- [Karamcheti et al. — Prismatic VLMs (arXiv:2402.07865)](https://arxiv.org/abs/2402.07865) — ablações do espaço de design.
- [Li et al. — LLaVA-OneVision (arXiv:2408.03326)](https://arxiv.org/abs/2408.03326) — imagem única, múltiplas imagens e vídeo unificados.
