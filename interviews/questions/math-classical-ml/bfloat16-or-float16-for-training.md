---
id: bfloat16-or-float16-for-training
title: Um formato de 16 bits para treino e outro para inferência
card: math-classical-ml
kind: tradeoff
level: 3
roles: [inference-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [ml-depth, system-design]
tags: [numerical-stability, bfloat16, float16, mixed-precision, loss-scaling]
minutes: 12
lessons: [phases/01-math-foundations/13-numerical-stability]
manuals: []
practice: []
cheatsheet: [information-numerics]
related: [math-classical-ml/variance-of-large-numbers, math-classical-ml/softmax-inf-at-large-logits]
updated: 2026-11-03
---

Sua stack de treino pode rodar em float16 ou em bfloat16. Um colega escolhe float16 porque mantém mais dígitos. Qual formato você escolhe para treino, qual para inferência e de qual mecanismo extra um deles precisa?

## Short answer

Escolha bfloat16 para treino. Ele tem o mesmo expoente de 8 bits do float32, portanto cobre o mesmo intervalo até cerca de 3.4e38, e ativações, logits e gradientes que dão pico acima de 65,504 não sofrem overflow. float16 tem 10 bits de mantissa e mais precisão, mas seu expoente de 5 bits limita em 65,504 e sofre underflow em gradientes abaixo de cerca de 6e-8, então precisa de loss scaling para treinar. Para inferência, onde os valores são limitados e a precisão importa mais, float16 é a escolha usual.

## Full answer

### Os dois layouts

```text
float16:   [1 sign] [5 exponent]  [10 mantissa]   max about 65,504
bfloat16:  [1 sign] [8 exponent]  [7 mantissa]    max about 3.4e38
```

A mantissa define a precisão, o expoente define o intervalo. O treino precisa de intervalo: um pico de loss, um logit grande ou um gradiente minúsculo vivem todos longe de 1. Valores de inferência são limitados pelos pesos treinados, então os três bits extras de mantissa do float16 valem mais ali.

### O que dá errado em float16

- Overflow: uma ativação acima de 65,504 vira inf, e inf envenena todo valor a jusante.
- Underflow: gradientes frequentemente ficam em torno de 1e-8 ou menores, e float16 arredonda qualquer coisa abaixo de cerca de 6e-8 para zero. Os pesos param de se mover, sem erro.

### Loss scaling

A precisão mista mantém uma cópia mestre dos pesos em float32, executa os passos forward e backward no formato de 16 bits e computa a loss em float32. Para manter gradientes em float16 acima do piso de underflow, multiplique a loss por uma constante grande como 1024 antes do backward, para que cada gradiente fique 1024 vezes maior, depois divida os gradientes pela mesma constante antes da atualização. A atualização fica inalterada. O dynamic loss scaling começa alto, em 65536 na lição, divide a escala pela metade no primeiro gradiente inf e dobra novamente após uma sequência de passos limpos.

### Por que bfloat16 pula a maior parte disso

bfloat16 são os 16 bits superiores de um float32: descarte os bits inferiores da mantissa e o expoente fica inalterado. Seu intervalo cobre o espectro de gradientes, logo loss scaling geralmente é desnecessário, e a conversão é um truncamento. O custo é precisão: cerca de 2 a 3 dígitos decimais, contra 3 a 4 para float16.

### Sintomas que apontam para cá

A lista de bugs da lição tem três entradas com essa causa: acurácia de validação 1 a 3 por cento abaixo do paper após uma troca para float16, normas de gradiente de 0.0 em algumas camadas e uma execução que diverge após mudar de float32 para float16. As correções são loss scaling ou bfloat16.

## Follow-ups

- **Level 3:** Por que gradientes pequenos desaparecem em float16 e não em bfloat16? Expected: os menores valores normais do float16 ficam perto de 6e-8 e gradientes menores arredondam para 0; o expoente do bfloat16 alcança o intervalo do float32.
- **Level 3:** O que o dynamic loss scaling faz quando um gradiente vira inf? Expected: pula o passo, divide a escala pela metade e a dobra novamente após uma sequência de passos limpos.
- **Level 4:** Você mudou de float32 para float16 e a acurácia de validação caiu alguns por cento sem erro. O que aconteceu? Expected: underflow de gradiente zerou atualizações pequenas; habilite loss scaling ou mude para bfloat16.
- **Level 4:** Por que converter de float32 para bfloat16 é barato? Expected: ele é os 16 bits superiores de um float32, então a conversão descarta os bits inferiores da mantissa e o expoente fica inalterado.

## Wrong answers

- "Mais bits de mantissa significam treino melhor, então float16 vence." O treino é limitado por intervalo; um pico de logit acima de 65,504 vira inf em float16 e fica bem em bfloat16.
- "Loss scaling altera o resultado do treino." Dividir os gradientes pelo mesmo fator antes da atualização dá a mesma atualização; a escala apenas eleva valores pequenos acima do piso de underflow.
- "Use bfloat16 em todo lugar, incluindo inferência." Valores de inferência são limitados e a precisão extra do float16 ajuda ali; a lição adota float16 como padrão de inferência.

## Taught in

A [lição de estabilidade numérica](../../../phases/01-math-foundations/13-numerical-stability/) compara os formatos, explica loss scaling e lista os bugs de precisão mista.
