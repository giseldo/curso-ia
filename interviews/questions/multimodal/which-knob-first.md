---
id: which-knob-first
title: Três execuções para fechar lacuna em benchmark VLM
card: multimodal
kind: tradeoff
level: 3
roles: [applied-ai-engineer, ai-data-engineer]
rounds: [design-review, system-design]
tags: [vlm-recipes, ablation, resolution, data-quality]
minutes: 15
lessons: [phases/12-multimodal-ai/07-open-weight-vlm-recipes, phases/12-multimodal-ai/05-llava-visual-instruction-tuning]
manuals: []
practice: []
cheatsheet: [vlm-model-families, vlm-architectures]
related: [multimodal/llm-size-sets-ceiling]
updated: 2026-11-03
---

Você lidera uma equipe pequena treinando um modelo visão-linguagem aberto. A primeira execução fica bem abaixo dos modelos open-weight do mesmo tamanho em uma avaliação geral e em uma suíte de leitura de documentos. Você pode pagar mais três execuções completas. Quais três mudanças você faz, em qual ordem e o que espera que cada uma mova?

## Short answer

Ordene as execuções pela variância que cada eixo explica. Primeiro, o agendamento de resolução e a contagem de tokens: faça rampa de uma resolução baixa para uma alta e adicione divisão de imagem para o benchmark de documentos, onde ir de 448 para 980 pixels somou de 3 a 5 pontos nas ablações. Segundo, o codificador: troque o codificador contrastivo comum pelo mais forte, o que somou 3 ou mais pontos no benchmark geral, e concatene um codificador autossupervisionado se ancoragem importar. Terceiro, os dados: substitua legendas sintéticas destiladas por legendas densas escritas por humanos, que venceram o conjunto destilado em todos os benchmarks na comparação de referência; deixe o conector quieto, porque para um número fixo de tokens ele move as notas em cerca de um ponto.

## Full answer

### A evidência por trás da ordem

| Eixo | O que as ablações encontraram | Movimento esperado |
|---|---|---|
| Tokens visuais e resolução | cerca de 60 por cento da variância; 384 para 448 soma 1 a 2 pontos; 448 para 980 com divisão soma 3 a 5 em tarefas de leitura | o benchmark de documentos |
| Codificador | cerca de 20 por cento; um codificador contrastivo mais forte soma 3 ou mais; features autossupervisionadas lideram testes centrados em visão por 5 a 7 | o benchmark geral, contagem e ancoragem |
| Dados | descrições humanas densas vencem destilação em 11 de 11 benchmarks na comparação de referência | ambos os benchmarks, principalmente detalhe ancorado |
| Conector | cerca de 5 por cento; dentro de 1 ponto para um número fixo de tokens | nada que valha uma execução |
| Modelo de linguagem | 7B para 13B soma 2 a 4 pontos | ambos, se o orçamento permitir um modelo maior |

### Execução 1: resolução e tokens

Treino plano em baixa resolução estagna em acurácia média. Faça rampa de 224 para 448 ou nativa, depois adicione divisão para tarefas de leitura até cerca de 1280 pixels no lado maior. A contagem de tokens explica a maior variância, e documentos precisam de pixels.

### Execução 2: codificador

Troque para o codificador contrastivo mais forte em resolução nativa. Se o benchmark incluir contagem ou perguntas espaciais, concatene features de um codificador autossupervisionado, como fazem as receitas centradas em visão. Retreine o projetor; o modelo de linguagem mantém seus adaptadores.

### Execução 3: dados

Substitua legendas destiladas por descrições humanas densas onde conseguir obtê-las, e complete com dados de instrução específicos da tarefa para as perguntas de documentos. O resultado de referência: um modelo treinado em 712K imagens com legendas densas e sem dados destilados superou um concorrente muito maior em todos os benchmarks listados. Densidade de legenda vence quantidade de legendas, que vence conveniência da destilação.

### O que você não roda

Uma ablação de conector. Vários estudos controlados o colocam dentro de um ponto para um número fixo de tokens; a contagem de tokens é o botão, e a execução 1 já o girou.

### Como manter as execuções comparáveis

Um eixo por execução, a mesma eval, a mesma semente onde o framework permitir, e registro da mistura de dados e do agendamento de resolução para cada uma. Uma execução que mudou duas coisas não pode ser atribuída a nenhuma das duas.

## Follow-ups

- **Level 3:** Por que a avaliação de leitura responde à resolução e a geral responde menos? Expected: leitura precisa de pixels por caractere; perguntas gerais precisam de semântica que o codificador já carrega em baixa resolução.
- **Level 3:** O que uma rampa de resolução compra em relação a uma alta resolução plana? Expected: alinhamento mais rápido no início e ponto final mais alto; as ablações mostram que agendamentos planos estagnam em acurácia média.
- **Level 4:** Você não consegue legendas humanas a tempo. Qual é a próxima melhor jogada de dados? Expected: filtre as legendas destiladas por ancoragem contra a imagem com um verificador contrastivo e descarte a cauda sem ancoragem; densidade importa, mas densidade sem ancoragem ensina alucinação.
- **Level 4:** Se surgir uma quarta execução, ela vai para o conector ou para o LLM? Expected: para o modelo de linguagem, se a memória permitir um maior; ele eleva o raciocínio em pontos, enquanto o conector move uma fração de ponto.

## Wrong answers

- "Comece pelo conector; é o mais barato de retreinar." Barato e inútil: em uma contagem fixa de tokens ele move as notas em cerca de um ponto em todo estudo controlado.
- "Gere mais legendas com um modelo proprietário mais forte." Legendas destiladas herdam alucinações; a comparação de referência mostra legendas humanas densas vencendo a destilação em toda a linha.
- "Treine por mais tempo com as mesmas configurações." As ablações colocam a lacuna em resolução, codificador e dados, não em passos; mais passos em baixa resolução plana estagnam.

## Taught in

A [lição de receitas open-weight](../../../phases/12-multimodal-ai/07-open-weight-vlm-recipes/) apresenta o espaço de design de cinco eixos e as tabelas de ablação, e a [lição de LLaVA](../../../phases/12-multimodal-ai/05-llava-visual-instruction-tuning/) mostra o esquema de recorte em grade que a execução de resolução adiciona.
