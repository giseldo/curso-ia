---
id: show-o-parallel-decoding
title: Três formas de gerar imagem em um transformer
card: multimodal
kind: tradeoff
level: 3
roles: [applied-ai-engineer, inference-engineer]
rounds: [system-design, ml-depth]
tags: [masked-diffusion, parallel-decoding, inpainting, unified-models]
minutes: 12
lessons: [phases/12-multimodal-ai/14-show-o-discrete-diffusion-unified, phases/12-multimodal-ai/12-emu3-next-token-for-generation, phases/12-multimodal-ai/13-transfusion-autoregressive-diffusion]
manuals: []
practice: []
cheatsheet: [unified-multimodal, image-generation-compared]
related: [multimodal/emu3-generation-cost, multimodal/vq-tokenizer-ceiling]
updated: 2026-11-03
---

Sua equipe precisa de um único modelo aberto para responder perguntas sobre imagens, geração texto-para-imagem e inpainting, com uma latência de geração utilizável. Um candidato gera imagens um código por vez; outro remove ruído de patches contínuos; um terceiro permanece com códigos discretos e os preenche em paralelo ao longo de poucas passadas. Compare os três em número de passadas, complexidade de treino e o que vem de graça.

## Short answer

A geração de próximo token sobre códigos precisa de uma passada por código, 1024 a 4096 passadas por imagem, com uma única loss simples. A difusão contínua em um transformer compartilhado precisa de cerca de 20 passadas, mas treina duas losses em escalas diferentes. A decodificação discreta mascarada mantém códigos e uma única loss de entropia cruzada, prevê todas as posições mascaradas de uma vez e confirma as mais confiantes a cada passada, então uma imagem leva cerca de 16 passadas; o inpainting sai de graça, porque o objetivo de treino é preencher códigos mascarados a partir do restante. Para um produto que quer todas as três tarefas em um modelo aberto com latência utilizável, o design discreto mascarado é o encaixe certo, e o design contínuo é a escolha quando a fidelidade é prioridade máxima.

## Full answer

### Como funciona a decodificação discreta mascarada

O treino amostra uma taxa de mascaramento uniformemente, mascara essa parcela dos códigos de uma imagem e treina o transformer para recuperá-los. Isso generaliza a predição de próximo token: para texto apenas a última posição é mascarada, para uma imagem um subconjunto aleatório é mascarado. Na inferência, comece de uma grade totalmente mascarada, preveja toda posição mascarada em paralelo, mantenha as predições mais confiantes, mascare novamente o restante e repita em um agendamento. Um agendamento por cosseno, com a taxa de máscara igual ao cosseno de pi vezes o passo sobre duas vezes o total de passos, concentra o trabalho nas taxas intermediárias onde as predições são mais informativas.

### A máscara de atenção

Tokens de texto são causais. Códigos de imagem atendem a todos os outros códigos da mesma imagem, para que uma posição mascarada enxergue todos os seus vizinhos. Texto atende a imagens anteriores, e códigos de imagem atendem ao texto anterior.

### A comparação

| Design | Passadas por imagem | Losses | Extras gratuitos |
|---|---|---|---|
| Próximo token sobre códigos | uma por código, 1024 a 4096 | uma entropia cruzada | vídeo com tokenizador 3D; uma pilha para tudo |
| Difusão contínua no transformer | cerca de 20 | entropia cruzada mais uma loss de difusão em patches | a maior fidelidade, sem quantizador |
| Decodificação discreta mascarada | cerca de 16 | uma entropia cruzada em posições mascaradas | inpainting; um checkpoint para responder, escrever e gerar |

Por passada, o design mascarado é mais barato do que a difusão contínua, porque emite logits discretos em vez de uma regressão contínua em cada patch.

### O que o design mascarado paga

Ele mantém o teto de tokenizador de todo design discreto: a imagem não pode ser melhor do que a reconstrução do quantizador. Desmascarar tudo em uma única passada falha, porque os códigos são previstos de forma independente e o resultado fica incoerente; o agendamento existe para que códigos já confirmados condicionem o restante.

### Inpainting de graça

Mascare os códigos de uma região, forneça o restante mais um prompt de texto e preveja os mascarados. Nenhum novo objetivo e nenhuma nova cabeça: a tarefa de treino era exatamente essa.

## Follow-ups

- **Level 3:** Por que o modelo não revela todas as posições de uma só vez? Expected: cada posição mascarada é prevista a partir de uma marginal que ignora as demais, então os códigos amostrados não concordam entre si; confirmar os mais confiantes primeiro dá condicionamento ao restante.
- **Level 3:** Por que uma curva cosseno supera a linear? Expected: ele gasta mais passos nas taxas intermediárias onde cada predição é mais informativa, enquanto um agendamento linear estagna mais cedo.
- **Level 4:** Onde o custo por passo difere entre discreto mascarado e difusão contínua? Expected: ambos são passadas completas do transformer, mas a cabeça discreta emite logits sobre o codebook enquanto a cabeça contínua regride uma velocidade para cada patch; a passada discreta é mais barata por passo.
- **Level 4:** O que faria você abrir mão da simplicidade de um único modelo por um especialista? Expected: um requisito de fidelidade acima do teto do tokenizador, ou um orçamento de latência que nem dezesseis passadas completas consigam atender, caso em que um gerador contínuo dedicado vence.

## Wrong answers

- "Decodificação mascarada é difusão, então precisa de um agendamento de ruído." Ela é discreta: posições são mascaradas, não recebem ruído, e o agendamento define quantos códigos confirmar por passada.
- "Geração de próximo token é a mais rápida porque cada passada é pequena." Cada passada é uma passada completa do transformer sobre a sequência, e há milhares delas por imagem.
- "Inpainting precisa de um modelo separado." O objetivo mascarado já é inpainting; mascarar uma região na inferência é a tarefa na qual o modelo treinou.

## Taught in

A [lição de Show-o](../../../phases/12-multimodal-ai/14-show-o-discrete-diffusion-unified/) percorre a decodificação mascarada, o agendamento e a lista de tarefas, a [lição de Emu3](../../../phases/12-multimodal-ai/12-emu3-next-token-for-generation/) dá o custo por código, e a [lição de Transfusion](../../../phases/12-multimodal-ai/13-transfusion-autoregressive-diffusion/) apresenta a alternativa contínua.
