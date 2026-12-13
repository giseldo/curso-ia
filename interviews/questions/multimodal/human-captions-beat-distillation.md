---
id: human-captions-beat-distillation
title: Legendas humanas densas ou dois milhões destiladas
card: multimodal
kind: tradeoff
level: 3
roles: [ai-data-engineer, applied-ai-engineer]
rounds: [system-design, ml-breadth]
tags: [data-quality, captions, distillation, grounding]
minutes: 12
lessons: [phases/12-multimodal-ai/07-open-weight-vlm-recipes, phases/04-computer-vision/25-vision-language-models, phases/12-multimodal-ai/05-llava-visual-instruction-tuning]
manuals: []
practice: []
cheatsheet: [vlm-model-families]
related: [multimodal/which-knob-first]
updated: 2026-11-03
---

Você pode gastar seu orçamento de dados em uma de duas opções: fazer um modelo proprietário forte escrever legendas para dois milhões de imagens, ou pagar pessoas para descrever setecentas mil imagens em detalhes falando por um minuto ou mais sobre cada uma. Qual você escolhe para um novo modelo visão-linguagem, e qual é a evidência?

## Short answer

Pague às pessoas. O resultado de referência é um modelo treinado em 712K imagens com legendas densas e nenhuma legenda destilada, que superou um modelo muito maior em 11 de 11 benchmarks. Descrições detalhadas feitas por humanos carregam de 5 a 10 vezes mais informação do que uma legenda curta da web e permanecem ancoradas na imagem, enquanto legendas destiladas herdam as alucinações do modelo que as escreveu; cerca de 12 por cento dos pares raspados da web já descrevem coisas que não estão na imagem. Densidade de legenda vence quantidade de legendas, que vence conveniência da destilação.

## Full answer

### A evidência

- A receita de legendas densas: anotadores descreveram cada imagem por um a três minutos falando, transcrito para texto, o que gerou 712K imagens com legendas densas. O modelo de 72B treinado nelas superou um concorrente de 90B em todos os 11 benchmarks. A diferença não foi arquitetura.
- Outros dois datasets seguiram o mesmo caminho com legendas humanas e sintéticas misturadas, e a tendência entre eles é que densidade vence.
- O primeiro conjunto de instruções visuais foi escrito por um modelo só de texto a partir de legendas e caixas sem ver a imagem, 158k turnos; funcionou para destravar diálogo, com ruído.

### Por que densidade vence volume

Uma legenda densa de 80 a 300 tokens nomeia objetos, contagens, relações, texto na imagem e contexto; um texto alternativo da web nomeia uma coisa. Para alinhamento e ajuste de instruções o modelo aprende com o que a legenda diz sobre a imagem, então a informação por imagem é a moeda, não a contagem de imagens.

### Por que destilação é arriscada

O modelo escritor não vê o que não vê. Ele alucina conteúdo plausível, e o aluno aprende a alucinar com a mesma confiança. Um benchmark montado com dados semelhantes não pune isso; usuários em produção punem.

### Quando a destilação ainda tem lugar

- Para inicializar um novo domínio rápido, antes que os dados humanos cheguem.
- Gerando perguntas e respostas a partir de uma legenda escrita por humanos, o que mantém a ancoragem na legenda.
- Com filtragem: pontue cada legenda sintética contra a imagem com um verificador contrastivo e descarte a cauda sem ancoragem.

### O que fazer com o orçamento

Descrições humanas detalhadas para os estágios de alinhamento e instrução, dados de instrução específicos da tarefa por cima, e dados sintéticos apenas onde uma legenda humana servir de âncora. Meça a ancoragem em um conjunto reservado rotulado por humanos, não apenas a acurácia em benchmarks.

## Follow-ups

- **Level 3:** Por que a coleta por fala importou? Expected: pessoas falam muito mais em um minuto do que digitam, então as legendas ficam longas e específicas a um custo que escala.
- **Level 3:** Como verificar se uma legenda sintética está ancorada? Expected: gere embeddings da imagem e da legenda com um verificador contrastivo e sinalize baixa similaridade, depois leia uma amostra; descarte ou reescreva a cauda.
- **Level 4:** Como provar para um cético que o ganho vem dos dados e não do tamanho do modelo? Expected: a comparação de referência superou um modelo maior; replique em um único tamanho com duas misturas de dados e o mesmo codificador, conector e agendamento.
- **Level 4:** Onde no pipeline de três estágios as legendas densas pagam mais? Expected: no alinhamento e no primeiro estágio de instrução, onde o projetor e o modelo de linguagem aprendem o que uma imagem contém; dados específicos da tarefa pagam no último estágio.

## Wrong answers

- "Dois milhões de legendas vencem setecentas mil; mais dados sempre vencem." O resultado de referência superou um modelo maior com menos legendas, mais densas e ancoradas; volume de legendas rasas ou alucinadas não substitui isso.
- "As legendas do modelo forte são melhores do que o que anotadores escrevem." Elas são mais longas que legendas da web, mas não são ancoradas; o modelo descreve o que espera ver, e o aluno aprende o mesmo hábito.
- "Qualidade de legenda só importa para tarefas de legendagem." O modelo de referência ganhou em todo benchmark, incluindo raciocínio e leitura, porque o estágio de alinhamento aprendeu mais sobre cada imagem.

## Taught in

A [lição de receitas open-weight](../../../phases/12-multimodal-ai/07-open-weight-vlm-recipes/) traz o resultado das legendas densas e o eixo de dados, a [lição de modelos visão-linguagem](../../../phases/04-computer-vision/25-vision-language-models/) quantifica os pares sem ancoragem, e a [lição de LLaVA](../../../phases/12-multimodal-ai/05-llava-visual-instruction-tuning/) mostra os dados de instrução gerados que iniciaram a área.
