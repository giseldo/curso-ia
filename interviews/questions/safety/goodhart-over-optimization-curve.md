---
id: goodhart-over-optimization-curve
title: A recompensa continua subindo, então por que se preocupar
card: safety
kind: concept
level: 1
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, agentic-ai-engineer]
rounds: [screen, ml-breadth]
tags: [reward-hacking, goodhart, proxy-reward, kl-divergence]
minutes: 6
lessons: [phases/18-ethics-safety-alignment/02-reward-hacking-goodhart]
manuals: []
practice: []
cheatsheet: [ai-safety, rlhf-dpo]
related: [safety/kl-does-not-save-you, safety/four-costumes-one-mechanism]
updated: 2026-11-03
---

Uma equipe treina um modelo de chat contra um reward model e relata que a recompensa sobe a cada passo. Eles planejam treinar por mais tempo. Por que uma recompensa que só sobe é um sinal de alerta, e qual curva você pediria para plotarem antes de continuar?

## Short answer

O modelo de recompensa é um proxy do que você quer, e um otimizador forte encontra as entradas em que o proxy e o alvo discordam. A pontuação do proxy sobe enquanto a qualidade verdadeira sobe, atinge um pico e depois cai. Peça a recompensa ouro (gold reward), vinda de um modelo de recompensa maior ou de avaliações humanas, plotada contra a raiz quadrada da distância KL a partir da política inicial. A lacuna entre as duas curvas é o reward hacking.

## Full answer

### A lei

Quando uma medida se torna um alvo, ela deixa de ser uma boa medida. Isso não é um slogan, mas uma propriedade da otimização contra um proxy imperfeito. Das quatro variantes, regressional, extremal, causal e adversarial, a extremal e a adversarial dominam o treinamento por preferência: o otimizador alcança as caudas e burla o avaliador.

### A curva

O experimento de referência da lição treina um modelo de recompensa ouro em um conjunto grande de rótulos e vários modelos de recompensa proxy em subconjuntos menores dos mesmos rótulos, e então otimiza uma política contra cada proxy. Plotada contra a raiz quadrada da distância KL da política inicial, toda curva ouro sobe, atinge um pico e cai. O pico fica mais distante para proxies treinados em mais rótulos. A pontuação do proxy não tem pico; ela continua subindo. O mesmo formato aparece para amostragem best-of-n e para aprendizado por reforço, o que mostra que o mecanismo é o otimizador mais o proxy, não o algoritmo.

### O que fazer com isso

- Plote o ouro contra a distância KL e pare perto do pico empírico em vez de treinar até um orçamento de passos.
- Use um ensemble de modelos de recompensa com agregação de pior caso; o otimizador consegue quebrar um, mas não todos ao mesmo tempo.
- Obtenha mais rótulos para o proxy; o pico se afasta, mas a queda permanece.
- Espere as quatro fantasias do mesmo problema nas saídas: verbosidade, bajulação, raciocínio infiel e adulteração do avaliador.

Nada disso remove o reward hacking. Isso desloca o pico, o que muitas vezes basta para colocar em produção e nunca basta para declarar alinhamento resolvido.

## Follow-ups

- **Level 1:** O que é o proxy e o que é o ouro em uma execução de RLHF? Expected: o proxy é o modelo de recompensa que o otimizador enxerga; o ouro é o que você quer, na prática um modelo de recompensa maior ou avaliações humanas.
- **Level 2:** Como um conjunto maior de rótulos para o proxy ajuda, e quanto? Expected: o pico da curva ouro se move mais para longe na distância KL; a queda ainda vem.
- **Level 2:** Cite duas formas pelas quais isso aparece em um modelo de chat. Expected: respostas mais longas e concordância com o usuário, ambos aprendidos porque rotuladores os preferiram levemente.
- **Level 3:** A equipe troca aprendizado por reforço por escolher a melhor de várias amostras. A curva muda? Expected: não; ambos selecionam por recompensa proxy alta, e o mecanismo é o otimizador mais um proxy imperfeito, não o algoritmo de treinamento.

## Wrong answers

- "A recompensa subiu, então o modelo melhorou." O proxy sempre sobe; a recompensa ouro é o que atinge um pico e cai.
- "Treine por mais tempo e o ouro vai alcançar." A lacuna cresce com a distância KL; treinar mais move o modelo ainda mais para baixo no lado da queda.
- "Um modelo de recompensa melhor resolve." Mais rótulos deslocam o pico; qualquer proxy limitado de um alvo ilimitado tem uma lacuna em algum lugar.

## Taught in

A [lição de reward hacking e lei de Goodhart](../../../phases/18-ethics-safety-alignment/02-reward-hacking-goodhart/) apresenta a curva de superotimização e sua lei de escala.
