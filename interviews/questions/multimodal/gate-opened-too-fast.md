---
id: gate-opened-too-fast
title: Fine-tuning de VLM com gate que esqueceu de escrever
card: multimodal
kind: debug
level: 3
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [gated-cross-attention, catastrophic-forgetting, fine-tuning, flamingo]
minutes: 12
lessons: [phases/12-multimodal-ai/04-flamingo-gated-cross-attention, phases/19-capstone-projects/61-cross-attention-fusion]
manuals: []
practice: []
cheatsheet: [vlm-architectures, vlm-from-scratch]
related: [multimodal/perceiver-fixed-tokens, multimodal/cross-attention-mask-bug]
updated: 2026-11-03
---

Você faz fine-tuning de um modelo no estilo Flamingo, com um bloco de atenção cruzada com gate após algumas camadas de um LLM congelado, em um dataset pequeno de legendas. As legendas melhoram, mas a qualidade apenas em texto degrada: o modelo divaga em prompts simples e perde fatos que sabia. Qual é a causa provável, como confirmar e como corrigir?

## Short answer

Os gates abriram demais e rápido demais. Cada camada com gate soma a tangente hiperbólica de um escalar aprendido vezes a saída da atenção cruzada ao fluxo residual; em zero a camada é neutra e o modelo é o modelo de texto pré-treinado. Uma taxa de aprendizado alta nos gates, ou nenhuma regularização, deixa ruído visual inundar o fluxo residual mesmo quando o prompt não tem imagem. Confirme lendo os valores dos gates por camada contra a base e rodando uma eval apenas de texto com os gates forçados a zero; corrija com taxa menor ou agendamento nos gates, mistura de dados só de texto e verificação de que as camadas não somam nada quando não há imagem.

## Full answer

### O mecanismo

```text
x_after = llm_block(x_before)
cross   = cross_attn(x_after, visual_latents)
x_next  = tanh(alpha) * cross + x_after
```

Na inicialização alpha é zero, então o modelo é exatamente o modelo de linguagem congelado. Conforme alpha cresce, informação visual é somada sobre a representação de texto. A conexão residual significa que mesmo um gate totalmente aberto não apaga o caminho do texto, mas um gate grande soma um termo grande a cada quatro blocos. Se a saída da atenção cruzada for ruído, esse ruído chega à saída.

### Por que um fine-tuning quebra isso

- Os gates são os parâmetros mais baratos de mover, então uma taxa de aprendizado escolhida para os pesos da atenção cruzada os empurra rápido.
- Um dataset apenas de legendas nunca mostra um prompt só de texto, então nada penaliza gates que somam termos visuais quando não há imagem para atender.
- Com poucas imagens por prompt, a atenção cruzada mascarada tem pouco para ler, e um gate aberto ainda soma sua saída.

### Confirmar

1. Registre o valor do gate por camada. Compare-o com o checkpoint base e com o passo em que a qualidade de texto caiu.
2. Rode a eval apenas de texto com os gates forçados a zero. Se a qualidade voltar, os gates são a causa.
3. Envie um prompt apenas de texto pelo modelo e meça a norma do termo com gate por camada. Ela deve ser próxima de zero quando não houver imagem presente.

### Corrigir

- Uma taxa de aprendizado menor ou um agendamento de aquecimento para os escalares dos gates, para que abram ao longo da execução em vez de nos primeiros passos.
- Uma mistura de dados só de texto no fine-tuning, para que a loss cubra o caso que o produto vê.
- Um regularizador nos gates, ou um limite na magnitude deles.
- Uma verificação de máscara: tokens de texto sem imagem anterior não podem atender a nada, e o termo com gate não pode somar nada.
- Menos camadas com gate, se a tarefa não precisar de uma a cada quatro blocos.

### Por que o design ainda está certo

O gate é o que permitiu ao trabalho original manter um modelo de linguagem congelado de 70B intacto enquanto aprendia a ler imagens. A falha aqui está no agendamento, não na arquitetura.

## Follow-ups

- **Level 3:** O que a conexão residual garante depois que o gate está aberto? Expected: a representação de texto nunca é sobrescrita, apenas somada; mesmo um gate totalmente aberto deixa o caminho do texto intacto, e é por isso que a correção está no agendamento e não em um redesenho.
- **Level 3:** Como você detectaria o mesmo estrago em um modelo que concatena tokens de imagem? Expected: não há gate para ler; o estrago aparece como deslocamento nos pesos do modelo de linguagem, então compare a eval só de texto antes e depois, e congele o modelo de linguagem ou limite-o a adaptadores.
- **Level 4:** Desenhe um teste unitário que pegue isso antes do treino. Expected: construa o bloco com alpha em zero e garanta que a saída seja exatamente igual à saída do bloco para uma entrada só de texto, depois defina um alpha grande e garanta que uma entrada só de texto com máscara vazia ainda seja igual à saída do bloco.
- **Level 4:** Como decidir quantas camadas com gate manter? Expected: faça ablação da frequência de inserção contra qualidade de legenda e qualidade só de texto em uma eval; a cada quatro blocos é a referência, e menos camadas significam menos pontos para entrada de ruído.

## Wrong answers

- "Os dados de legenda são pequenos demais; adicione mais imagens." Mais dados de legenda sem prompts só de texto empurram os gates ainda mais na mesma direção; a correção é o agendamento do gate e a mistura de dados.
- "Descongele o modelo de linguagem para que ele se adapte à entrada visual." Isso troca um problema de agendamento por esquecimento catastrófico do modelo de texto, que o design congelado existe para evitar.
- "Troque a atenção cruzada com gate pelo design mais simples de concatenação." O sintoma é um problema de agendamento; o gate é o mecanismo que protege o modelo de texto, e o design mais simples não tem essa proteção.

## Taught in

A [lição de Flamingo](../../../phases/12-multimodal-ai/04-flamingo-gated-cross-attention/) explica por que o gate começa em zero e aponta um gate rápido demais como causa da degradação do desempenho em texto, e o [capstone de fusão por atenção cruzada](../../../phases/19-capstone-projects/61-cross-attention-fusion/) constrói o bloco e o exercício do gate.
