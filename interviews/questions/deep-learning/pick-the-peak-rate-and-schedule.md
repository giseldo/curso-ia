---
id: pick-the-peak-rate-and-schedule
title: Escolha pico de taxa e schedule em poucas horas
card: deep-learning
kind: design
level: 4
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [system-design, design-review]
tags: [learning-rate, lr-range-test, schedules, 1cycle, cosine]
minutes: 15
lessons: [phases/03-deep-learning-core/13-debugging-neural-networks, phases/03-deep-learning-core/09-learning-rate-schedules, phases/03-deep-learning-core/06-optimizers, phases/19-capstone-projects/44-cosine-lr-warmup]
manuals: []
practice: [lab-learning-rate-sweep]
cheatsheet: [optimizers-schedules]
related: [deep-learning/cosine-warmup-schedule-boundaries, deep-learning/loss-becomes-nan-mid-run]
updated: 2026-11-03
---

Você herda um modelo sem taxa de aprendizado boa conhecida e um orçamento de computação de poucas horas. Projete o procedimento que escolhe a taxa de aprendizado de pico e o schedule para a execução, e diga o que você registra para defender a escolha.

## Short answer

Execute primeiro um teste de intervalo de taxa de aprendizado: treine por cerca de cem passos enquanto a taxa cresce exponencialmente de 1e-7 em direção a 10 e registre a loss em cada taxa. Pegue a taxa onde a loss cai mais rápido e defina o pico cerca de 10 vezes menor. Em seguida, execute um warmup linear sobre 1 a 5 por cento dos passos até um decaimento cosseno com piso perto de um décimo do pico, ou a política 1cycle quando o orçamento é curto e a contagem total de passos é fixa. Registre a curva do teste de intervalo, a curva do schedule e a norma do gradiente ao lado da taxa de aprendizado em cada passo.

## Full answer

### Passo um: meça, não chute

O teste de intervalo da lição de depuração: salve os pesos, comece em 1e-7, multiplique a taxa por um fator constante a cada passo para que alcance cerca de 10 após cem passos, registre a loss e pare quando a loss virar NaN ou exceder dez vezes o melhor valor visto. Restaure os pesos. A loss é plana na extremidade baixa, cai mais rápido em torno de alguma taxa, atinge seu mínimo e diverge. O pico sugerido fica cerca de 10 vezes abaixo da queda mais íngreme, o que no exemplo da lição coloca a melhor taxa perto de 1e-3 quando o ponto mais íngreme fica perto de 1e-2. A segunda regra da lição cobre o caso em que a curva não está clara: tente três taxas espaçadas por 10 vezes, como 1e-2, 1e-3 e 1e-4, e leia a loss após algumas épocas.

### Passo dois: escolha a forma pelo orçamento

| Situação | Schedule | Por quê |
|---|---|---|
| Total de passos desconhecido | constante, com quedas manuais | nada mais pode ser computado |
| Horas, contagem de passos fixa | 1cycle | convergência mais rápida para um orçamento fixo |
| Orçamento moderado | cosseno, piso em um décimo do pico | padrão seguro sem botões extras |
| Dias ou semanas | warmup mais cosseno | o padrão para grandes execuções de transformers |

Para poucas horas com uma contagem de passos conhecida a lição de schedules aponta para 1cycle, que sobe do pico sobre 25 até o pico na primeira metade e desce até o pico sobre 10000 na segunda metade. Para qualquer coisa mais longa, warmup mais cosseno com warmup de 1 a 5 por cento. Com um otimizador adaptativo o warmup não é opcional: suas estimativas de momento são ruins nos primeiros passos.

### Passo três: verifique a sanidade do pico

A execução de sensibilidade da lição de schedules treina algumas épocas em uma taxa constante e rotula cada execução como diverged, barely moved, learning ou converged. Execute-a no pico escolhido e nas taxas um passo acima e um abaixo. O pico deve cair em learning ou converged, e a taxa acima dele deve mostrar os primeiros sinais de problema.

### O que registrar

- A curva do teste de intervalo, loss contra taxa em um eixo log, com o pico escolhido marcado.
- O schedule renderizado sobre o eixo de passos, salvo no diretório da execução para que um revisor possa lê-lo sem rodar nada.
- Por passo: passo, taxa de aprendizado, norma L2 do gradiente e loss, nessa ordem. A regra da lição capstone é que um warmup saudável mostra a norma subindo com a taxa e estabilizando após o pico, e que um pico alto demais mostra uma norma que permanece alta.
- Os quatro números do schedule em uma configuração versionada, com o warmup como fração do total para que a escolha sobreviva a uma execução mais longa.

### Padrões para quando não há tempo

O fallback da lição de otimizadores: AdamW em 3e-4 com weight decay 0.01 para um modelo desconhecido, 2e-5 para fine-tuning de um pré-treinado. Trate esses valores como o ponto de partida do teste de intervalo, não como seu resultado.

## Follow-ups

- **Level 3:** Por que definir o pico abaixo do ponto mais íngreme em vez de exatamente nele? Expected: o ponto mais íngreme fica perto de onde a loss começa a divergir, e uma execução longa precisa de margem; uma ordem de grandeza abaixo mantém essa margem.
- **Level 4:** Quando escolher 1cycle em vez de warmup mais cosseno? Expected: um orçamento curto e fixo em que a contagem total de passos é conhecida; ele converge mais rápido para computação fixa e precisa da contagem de passos com antecedência.
- **Level 4:** O pico está certo e a loss ainda oscila perto do fim. O que você ajusta? Expected: o decaimento, não o pico; um schedule que termina alto demais deixa passos grandes demais para o mínimo final, então reduza o piso ou alongue o decaimento.
- **Level 4:** Como o tamanho do modelo altera o plano? Expected: faça uma varredura do pico em uma versão menor primeiro como prior, depois confirme com o teste de intervalo no modelo completo, porque o ótimo se desloca com o tamanho.

## Wrong answers

- "Use 3e-4 para Adam, sempre funciona." É o padrão inicial da lição quando nada é conhecido, não um resultado; o teste de intervalo leva minutos e substitui um palpite por uma medição.
- "Escolha a taxa com a menor loss no teste de intervalo." O ponto mais baixo fica ao lado da divergência; a lição escolhe cerca de 10 vezes menor que a queda mais íngreme.
- "Uma taxa constante serve se for a taxa certa." A taxa certa muda durante o treino; uma constante que serve no início é grande demais no final, e a lição reserva taxas constantes para modelos pequenos e depuração.

## Taught in

A [lição de depuração](../../../phases/03-deep-learning-core/13-debugging-neural-networks/) constrói o teste de intervalo, a [lição de schedules de taxa de aprendizado](../../../phases/03-deep-learning-core/09-learning-rate-schedules/) compara os schedules e dá o fluxo de decisão, a [lição de otimizadores](../../../phases/03-deep-learning-core/06-optimizers/) dá os padrões de fallback, e o [capstone de warmup cosseno](../../../phases/19-capstone-projects/44-cosine-lr-warmup/) define o esquema de logs.
