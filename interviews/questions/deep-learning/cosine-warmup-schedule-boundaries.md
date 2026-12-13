---
id: cosine-warmup-schedule-boundaries
title: Schedule cosseno com warmup e fronteiras fixadas
card: deep-learning
kind: take-home
level: 4
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [take-home, coding]
tags: [learning-rate, schedules, warmup, cosine, testing]
minutes: 25
lessons: [phases/19-capstone-projects/44-cosine-lr-warmup, phases/03-deep-learning-core/09-learning-rate-schedules]
manuals: []
practice: []
cheatsheet: [optimizers-schedules]
related: [deep-learning/warmup-before-the-peak-rate, deep-learning/pick-the-peak-rate-and-schedule]
updated: 2026-11-03
---

Take-home. Implemente um schedule de taxa de aprendizado como uma única função do passo: uma rampa linear de zero até um pico, um decaimento cosseno do pico até um piso, e um piso fixo após o último passo. Entregue testes que fixem o valor em cada fronteira, provem que a curva não tem saltos e mostrem que uma execução retomada cai no valor certo. Descreva seu design e seus testes.

## Short answer

Escreva uma função com três ramos: até o passo de warmup, o pico vezes o passo sobre o comprimento do warmup; entre o passo de warmup e o total, o piso mais metade da diferença vezes um mais o cosseno de pi vezes o progresso desde o fim do warmup; após o total, o piso. Teste os pontos fixos: zero no passo zero, o pico ao fim do warmup a partir de ambos os ramos, o piso no último passo e o piso um passo depois. Adicione um teste de continuidade que limite cada variação de um passo, e um teste de retomada que calcule o schedule a partir de um passo global salvo.

## Full answer

### A função

```text
if warmup_steps > 0 and step <= warmup_steps:
    lr = lr_max * step / warmup_steps
elif step <= total_steps:
    progress = (step - warmup_steps) / (total_steps - warmup_steps)
    lr = lr_min + 0.5 * (lr_max - lr_min) * (1 + cos(pi * progress))
else:
    lr = lr_min
```

O cosseno avalia para 1 ao fim do warmup, o que dá o pico e coincide com a extremidade da rampa, e para -1 no total, o que dá o piso. A lição capstone destaca que essa continuidade é o motivo para escrever uma função sobre o passo em vez de três pedaços colados: um schedule colado perde uma fronteira na primeira vez que o pico ou uma contagem de passos muda. Duas guardas: o ramo da rampa só roda quando o warmup é maior que zero, então um warmup de zero passos começa no pico e decai de imediato, sem divisão por zero. O construtor rejeita um warmup que não seja menor que o total, como faz o código da lição com um erro, porque a taxa manteria o pico no último passo e cairia para o piso um passo depois.

### Por que o piso é fixado, não um erro

Um treinador que ultrapassa o total configurado mantém uma taxa utilizável e registra um aviso. Estender uma execução significa mudar o total na configuração, não editar o loop. O piso é diferente de zero de propósito: a lição o mantém perto de 10 por cento do pico para que o otimizador continue aprendendo na cauda longa, e alerta que um piso de zero fica bonito em um gráfico e deixa o modelo subtreinado.

### Os testes

1. **Pontos fixos.** Com warmup diferente de zero, lr(0) é 0, lr(warmup) é igual ao pico tanto pelo ramo da rampa quanto pelo ramo do cosseno, lr(total) é igual ao piso, lr(total + 1) é igual ao piso.
2. **Continuidade.** Para todo passo de 0 até total, a variação entre passos consecutivos é no máximo o maior valor entre a inclinação do warmup, pico sobre passos de warmup, e a inclinação mais íngreme do cosseno, pi vezes a diferença sobre duas vezes o comprimento do decaimento. O exercício da lição observa que um segmento curto de cosseno pode ser mais íngreme que a rampa, portanto a inclinação da rampa sozinha não é um limite seguro.
3. **Retomada.** Salve um checkpoint com um passo global, recarregue e afirme que o próximo valor é igual a lr(passo global + 1). O schedule lê um passo global monotônico do checkpoint, não um contador de épocas ou uma variável de loop, porque datasets fragmentados e loaders reiniciados quebram o mapeamento de época para passo.
4. **Forma.** Renderize o schedule para um gráfico em texto e um CSV, com uma linha por passo, e salve o gráfico no diretório da execução para que um revisor possa ver a curva sem rodar nada.

### Notas de produção da lição

Os quatro números do schedule vivem em uma configuração versionada, não no código. O warmup é uma fração do total, em torno de 1 a 3 por cento, para que a forma sobreviva a uma execução mais longa. A linha de log é passo, taxa de aprendizado, norma L2 do gradiente e loss, nessa ordem, para que dashboards possam lê-la.

## Follow-ups

- **Level 3:** Por que implementar as três regiões em uma única função? Expected: para que o fim da rampa e o início do cosseno compartilhem uma fórmula para o pico, e uma mudança no pico ou nas contagens de passos não possa abrir uma lacuna na fronteira.
- **Level 4:** Qual é o limite certo para o teste de continuidade? Expected: o maior entre a inclinação da rampa, pico sobre passos de warmup, e a inclinação mais íngreme do cosseno, pi vezes a diferença sobre duas vezes o comprimento do decaimento; um segmento curto de cosseno pode ser mais íngreme que a rampa.
- **Level 4:** Por que fixar no piso após o último passo em vez de lançar erro? Expected: um treinador que ultrapassa mantém uma taxa utilizável e registra um aviso; estender o treino significa mudar o total na configuração, não o loop.
- **Level 4:** O que faz uma execução retomada cair no valor certo? Expected: o schedule lê um passo global monotônico salvo no checkpoint, não um contador de épocas ou uma variável local de loop.

## Wrong answers

- "Defina o piso como zero para o schedule terminar limpo." A lição mantém um piso diferente de zero perto de 10 por cento do pico para que o otimizador continue aprendendo na cauda; um piso zero parece limpo e deixa o modelo subtreinado.
- "Teste alguns passos no meio, as fronteiras seguem da fórmula." Um erro de off-by-one em uma fronteira é o bug sobre o qual a lição alerta; ele aparece horas depois em uma execução como uma taxa 1 por cento errada no momento em que importa.
- "Calcule a taxa a partir da época e do índice do batch." Datasets fragmentados e loaders reiniciados quebram esse mapeamento; o passo global é o eixo durável.

## Taught in

O [capstone de warmup cosseno](../../../phases/19-capstone-projects/44-cosine-lr-warmup/) constrói esse schedule com seu contrato de fronteiras e padrões de produção, e a [lição de schedules de taxa de aprendizado](../../../phases/03-deep-learning-core/09-learning-rate-schedules/) compara-o com os outros schedules.
