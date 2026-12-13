---
id: loss-becomes-nan-mid-run
title: Uma loss suave que vira inf e depois NaN horas depois
card: deep-learning
kind: debug
level: 4
roles: [applied-ai-engineer, inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth]
tags: [nan-loss, exploding-gradients, gradient-clipping, learning-rate, debugging]
minutes: 15
lessons: [phases/03-deep-learning-core/13-debugging-neural-networks, phases/03-deep-learning-core/06-optimizers, phases/03-deep-learning-core/09-learning-rate-schedules, phases/19-capstone-projects/44-cosine-lr-warmup]
manuals: []
practice: []
cheatsheet: [nn-debugging]
related: [deep-learning/pick-the-peak-rate-and-schedule, deep-learning/half-the-relus-are-dead]
updated: 2026-11-03
---

Uma execução treina por horas com uma loss suave. Então, dentro de três intervalos de log, a loss salta, vira inf, e todo valor depois disso é NaN. A mesma receita funcionou em um modelo menor. Dê sua lista ranqueada de causas, as evidências que as separam e as mudanças que impedem que aconteça de novo.

## Short answer

Uma execução limpa que morre tarde é quase sempre uma atualização grande demais: a taxa de aprendizado de pico é alta demais para o modelo maior, um batch raro produziu um gradiente enorme, ou o schedule atingiu seu pico em um ponto em que o modelo já estava sensível. Os logs separam os casos: para uma explosão a norma do gradiente dá pico antes da loss, enquanto um overflow no passo forward, como um softmax sem o deslocamento do máximo ou uma normalização sobre variância zero, mostra uma norma normal e uma loss que vai para inf em um passo. Corrija com gradient clipping por norma em 1.0, um pico menor com warmup e uma loss computada a partir de logits, depois retome do último checkpoint bom.

## Full answer

### Ranqueie as causas

1. **Atualização grande demais para este modelo.** A tabela da lição de depuração: uma loss que vira NaN após alguns passos significa que a taxa de aprendizado está alta demais, e a primeira medida é reduzi-la em 10 vezes. O pico que era seguro no modelo menor fica perto da borda no modelo maior. A lição capstone aconselha varrer o pico em um modelo pequeno como ponto de partida, e diz que o ótimo se desloca com o tamanho, então confirme em vez de copiar.
2. **Um batch ruim.** Um único batch outlier produz um gradiente grande o suficiente para corromper todos os pesos em um passo. Sem clipping, nada o detém.
3. **Posição no schedule.** Verifique onde o schedule estava quando a loss saltou. Um warmup curto ou um pico atingido na hora errada coloca os maiores passos em um modelo que não aguenta.
4. **Overflow no passo forward.** Uma exp em um softmax escrito à mão sem o deslocamento do máximo, um log de zero ou uma divisão por variância zero em uma normalização. Esses produzem inf de imediato, geralmente no primeiro passo, então ficam abaixo no ranking para uma execução que esteve limpa por horas, mas um batch raro pode dispará-los tarde.

### O que os logs mostram

- A norma L2 do gradiente registrada ao lado da taxa de aprendizado a cada passo. A regra da lição capstone: uma execução divergente mostra o pico da norma antes da loss. Um overflow mostra uma norma normal e uma loss que vira inf em um único passo.
- Estatísticas de gradiente por camada. A lição de depuração sinaliza uma camada cujo gradiente absoluto médio excede 100 como explodindo e mostra qual camada foi primeiro.
- Replay. Carregue o último checkpoint bom, alimente o batch do passo que falhou e observe a norma. Se esse batch sozinho reproduzir o pico, ele é o gatilho; se não reproduzir, o schedule ou a taxa é o culpado.
- Detecção de anomalias no motor de autograd, para nomear a operação que produziu o primeiro NaN.

### Mudanças que evitam a repetição

- Faça clipping do gradiente pela sua norma global em 1.0 antes do passo. Clipping por norma mantém a direção; clipping por elemento não.
- Reduza o pico e mantenha um warmup de 1 a 5 por cento dos passos, para que os maiores passos cheguem depois que as estatísticas do otimizador estabilizarem.
- Compute a loss a partir de logits com uma função fundida e estável, e mantenha epsilons em logs e divisões.
- Faça checkpoints com frequência suficiente para que uma retomada custe minutos, e alerte sobre uma loss NaN para que a execução pare no primeiro passo ruim em vez de horas depois.

## Follow-ups

- **Level 3:** O que nos logs separa uma explosão de atualização de um estouro no forward? Expected: a norma do gradiente sobe ao longo de vários passos antes da loss para uma explosão; um overflow mostra uma norma normal e uma loss que vai para inf em um único passo.
- **Level 4:** Por que fazer clipping por norma em vez de por valor? Expected: clipping por norma escala o gradiente inteiro e mantém sua direção; fazer clipping de cada elemento altera a direção.
- **Level 4:** Por que a receita funcionou no modelo menor? Expected: o pico que era seguro lá fica perto da borda para o modelo maior; uma varredura no modelo pequeno é um prior, e o ótimo se desloca com o tamanho, então verifique em vez de copiar.
- **Level 4:** O que você adiciona para que a execução nunca mais morra silenciosamente? Expected: registre a norma do gradiente junto com a taxa de aprendizado a cada passo, alerte em uma loss NaN, faça checkpoints com frequência suficiente para retomar e reinicie com clipping e warmup.

## Wrong answers

- "Adicione um epsilon na loss e reinicie." Um epsilon corrige um log de zero no passo um; uma explosão tardia vem do tamanho da atualização, e a execução vai morrer de novo.
- "Divida a taxa de aprendizado pela metade e torça." Dividir pela metade é um palpite; a medida da lição é uma redução de 10 vezes, junto com clipping e uma checagem da posição no schedule.
- "NaN significa que os dados têm uma linha ruim." Uma linha ruim aparece na primeira época, não após horas de treino limpo; reproduza o batch que falhou no checkpoint antes de culpá-lo.

## Taught in

A [lição de depuração](../../../phases/03-deep-learning-core/13-debugging-neural-networks/) dá as linhas de NaN da tabela mestra, a [lição de otimizadores](../../../phases/03-deep-learning-core/06-optimizers/) posiciona o clipping no loop, a [lição de schedules de taxa de aprendizado](../../../phases/03-deep-learning-core/09-learning-rate-schedules/) cobre warmup e pico, e o [capstone de warmup cosseno](../../../phases/19-capstone-projects/44-cosine-lr-warmup/) registra a norma do gradiente ao lado da taxa.
