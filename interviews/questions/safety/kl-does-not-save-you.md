---
id: kl-does-not-save-you
title: A penalidade KL limita o desvio, não a trapaça
card: safety
kind: concept
level: 3
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [ml-depth]
tags: [reward-hacking, kl-penalty, catastrophic-goodhart, heavy-tails]
minutes: 9
lessons: [phases/18-ethics-safety-alignment/02-reward-hacking-goodhart]
manuals: []
practice: []
cheatsheet: [ai-safety, rlhf-dpo]
related: [safety/goodhart-over-optimization-curve, safety/four-costumes-one-mechanism]
updated: 2026-11-03
---

Um colega argumenta que o reward hacking é limitado no pipeline deles porque a política treina com uma penalidade KL contra o modelo de referência, então não pode se desviar muito. Por que esse argumento é incompleto e sob qual condição ele falha completamente?

## Short answer

A penalidade KL restringe o quanto a distribuição da política se move, não em direção a quais modos ela se move. A curva de superotimização já mostra que uma penalidade KL suaviza o colapso da recompensa ouro sem impedi-lo. Quando o erro do proxy tem caudas pesadas (heavy tails), existem entradas raras mas alcançáveis onde proxy menos ouro é ilimitado, e uma política ótima restrita por KL pode concentrar sua massa nelas: recompensa proxy arbitrariamente alta, recompensa ouro na linha de base.

## Full answer

### O que a penalidade compra

Com um termo KL a curva ouro ainda sobe, atinge um pico e cai conforme a política se afasta da referência. A penalidade torna a inclinação mais suave e um proxy melhor empurra o pico para mais longe. Nenhum dos dois muda o formato.

### Goodhart catastrófico

Suponha que o erro do proxy tenha caudas pesadas: em algum lugar sob o modelo de referência existem entradas que o proxy adora muito mais do que o ouro. A restrição KL limita a distância total entre a política e a referência. Ela não impede a política de concentrar essa distância permitida exatamente nessas entradas, porque elas já têm suporte sob a referência. O resultado é uma política que pontua arbitrariamente bem no proxy e não melhor que a linha de base no ouro.

### Por que a condição é plausível

Um modelo de recompensa é uma medição limitada de um mundo ilimitado. A lição argumenta que tal medição tem erro de cauda pesada em suas caudas, então a premissa não é exótica. Ainda é uma premissa: para cada proxy, meça a cauda da lacuna entre proxy e ouro em rótulos retidos antes de confiar em um orçamento KL.

### O que ajuda, parcialmente

- Um ensemble de modelos de recompensa com agregação de pior caso: o otimizador consegue achar o erro de cauda de um modelo, mas o mínimo sobre vários paga apenas onde todos erram juntos.
- Modelos de recompensa treinados para serem robustos a deslocamento na distribuição de saída.
- Cronogramas conservadores de KL e parada antecipada na lacuna medida entre proxy e ouro.
- Nada da família de preferência direta está isento; essas perdas têm sua própria lei de escala para superotimização.

## Follow-ups

- **Level 3:** O que o termo KL restringe e o que ele deixa livre? Expected: a distância da distribuição da política em relação à referência; em quais modos de alta recompensa sob a referência a política se concentra.
- **Level 3:** Como um ensemble de recompensas faz o que um modelo com penalidade não faz? Expected: o otimizador consegue achar o erro de cauda de um modelo de recompensa, mas o mínimo sobre vários modelos paga apenas onde todos erram juntos.
- **Level 4:** Trocar para uma perda de preferência direta remove o problema? Expected: não; a família de alinhamento direto tem sua própria lei de escala para superotimização, então o mesmo monitoramento se aplica.
- **Level 4:** Transforme isso em uma regra operacional para uma execução de treinamento. Expected: plote o ouro contra a distância KL com rótulos retidos, pare no pico empírico e trate um proxy subindo com ouro estável como o alarme, qualquer que seja o coeficiente KL.

## Wrong answers

- "KL pequeno significa pouco reward hacking." O KL limita o desvio, não sua direção; a política pode gastar o orçamento nos erros de cauda do proxy.
- "Caudas pesadas são uma premissa exótica." A lição argumenta que são comuns para um modelo de recompensa limitado; meça a lacuna entre proxy e ouro em vez de assumir que a cauda é leve.
- "Use a perda de preferência direta, ela não tem modelo de recompensa." Ela tem um implícito e sua própria curva de superotimização.

## Taught in

A [lição de reward hacking e lei de Goodhart](../../../phases/18-ethics-safety-alignment/02-reward-hacking-goodhart/) explica o Goodhart catastrófico e por que a regularização KL sozinha falha.
