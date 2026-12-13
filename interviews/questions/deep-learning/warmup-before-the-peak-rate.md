---
id: warmup-before-the-peak-rate
title: O que um warmup de taxa de aprendizado protege
card: deep-learning
kind: concept
level: 3
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [ml-depth, design-review]
tags: [learning-rate, warmup, schedules, adam]
minutes: 10
lessons: [phases/03-deep-learning-core/09-learning-rate-schedules, phases/19-capstone-projects/44-cosine-lr-warmup]
manuals: []
practice: [lab-learning-rate-sweep]
cheatsheet: [optimizers-schedules]
related: [deep-learning/adam-bias-correction-first-steps, deep-learning/cosine-warmup-schedule-boundaries]
updated: 2026-11-03
---

Uma receita de transformer começa a taxa de aprendizado em zero e a eleva linearmente até o pico durante os primeiros passos, depois a decai com um cosseno. Um colega quer começar no pico para economizar esses passos. Explique o que a rampa protege, quão longa ela deve ser e como escrevê-la para que a receita escale para uma execução mais longa.

## Short answer

As primeiras atualizações são as frágeis: os pesos ficam perto da inicialização, as estimativas móveis do Adam para média e variância do gradiente são construídas a partir de um punhado de amostras e a norma do gradiente é grande e ruidosa. Um passo de tamanho total nessa base diverge ou joga o modelo em um platô do qual nunca sai. O warmup mantém o passo efetivo pequeno até que as estatísticas estabilizem, ao longo de cerca de 1 a 5 por cento do total de passos, e o schedule deve expressar esse comprimento como fração da execução em vez de uma contagem fixa de passos.

## Full answer

### O que há de errado no passo zero

As duas estimativas de momento do Adam começam em zero. A correção de viés conserta a escala delas, mas os primeiros passos ainda usam estatísticas de um ou dois gradientes, que a lição de schedules chama de estatísticas lixo. Ao mesmo tempo os pesos estão em sua inicialização aleatória e a norma do gradiente está no seu ponto maior e mais ruidoso. Um passo no pico sobre essa mistura é um movimento grande e mal direcionado. A lição capstone dá os dois resultados: a execução diverge de imediato, ou se acomoda em um platô de loss do qual nunca escapa.

### O que o warmup faz

```text
lr(t) = lr_max * t / warmup_steps     for t below warmup_steps
```

A taxa sobe de zero ao pico ao longo dos passos de warmup. Quando a taxa completa chega, as estimativas de momento já viram centenas de gradientes e os pesos já saíram do ponto de partida. Os exemplos de execuções publicadas na lição de schedules usam um warmup de 2000 passos até um pico de 3e-4 seguido de decaimento cosseno até 3e-5, e um warmup sobre 375 milhões de tokens até um pico de 6e-4.

### Quanto tempo

A lição de schedules dá 1 a 5 por cento do total de passos e, na dúvida, 3 a 5 por cento. A lição capstone dá 1 a 3 por cento e faz o argumento mais forte: escreva o warmup como fração. Uma execução de 200 milhões de passos com 2,000 passos de warmup chega ao pico quase na hora, e uma execução de 20,000 passos com a mesma contagem aquece por 10 por cento. O mesmo número descreve dois schedules diferentes.

### Como ver que funcionou

Acompanhe a norma do gradiente junto com o learning rate a cada passo. Em um warmup bem ajustado a norma sobe aproximadamente junto com a taxa e estabiliza após o pico. Uma norma que permanece alta após o fim da rampa diz que o pico é agressivo demais. Uma execução divergente mostra a norma dar pico antes da loss.

## Follow-ups

- **Level 3:** Por que o Adam é sensível no passo zero em particular? Expected: suas estimativas de momento começam em zero e os primeiros passos usam estatísticas de um ou dois gradientes; a correção de viés conserta a escala mas não o ruído.
- **Level 3:** Como fica a norma do gradiente durante um warmup saudável? Expected: ela sobe aproximadamente junto com a taxa de aprendizado e estabiliza após o pico; uma norma que permanece alta após a rampa diz que o pico é agressivo demais.
- **Level 4:** Por que um número fixo de passos no warmup quebra quando a execução fica mais longa? Expected: 2000 passos são 10 por cento de uma execução de 20,000 passos e uma fração desprezível de uma execução de 200 milhões de passos, logo a mesma contagem dá dois schedules diferentes; uma fração mantém a forma.
- **Level 4:** Você altera o tamanho do batch. O que você revisita? Expected: o comprimento do warmup e o pico; a lição de schedules lista o período de warmup como a configuração que deve mudar quando o tamanho do batch muda.

## Wrong answers

- "Warmup desperdiça passos com taxa baixa." As lições gastam 1 a 5 por cento do treino nele, e uma execução que diverge nos primeiros passos desperdiça todos eles.
- "A correção de viés já lida com o início frio do Adam, então warmup é redundante." A correção reescala as médias; ela não transforma duas amostras em uma boa estimativa.
- "Defina o warmup para 2000 passos, as execuções grandes usam isso." Essa contagem era uma fração de uma execução específica; em uma execução curta é a maior parte do treino, e em uma mais longa não é nada.

## Taught in

A [lição de schedules de taxa de aprendizado](../../../phases/03-deep-learning-core/09-learning-rate-schedules/) explica o warmup e dá as configurações publicadas, e o [capstone de warmup cosseno](../../../phases/19-capstone-projects/44-cosine-lr-warmup/) defende um warmup fracionário e registra a norma do gradiente ao lado da taxa.
