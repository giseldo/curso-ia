---
id: rl-engine-died-silent
title: A GPU está ociosa e o log de RL não para de crescer
card: post-training
kind: debug
level: 2
roles: [inference-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging]
tags: [rl-infrastructure, rollout-engine, watchdog, miles, 503]
minutes: 10
lessons: []
manuals: [miles-101#s-add-a-watchdog, miles-101#s-troubleshoot-by-symptom, miles-101#s-write-a-custom-reward, miles-101#s-know-the-true-on-policy-limits]
practice: []
cheatsheet: [miles-rl]
related: [post-training/grpo-groups-teach-nothing]
updated: 2026-11-03
---

Você deixou uma execução de treino de RL em uma GPU sozinha por uma hora. Quando volta, a GPU está ociosa, o processo ainda está vivo e o arquivo de log cresceu para mais de cem megabytes. Nada reporta uma falha. O que aconteceu, como você confirma e o que você coloca no lugar para que não aconteça de novo?

## Short answer

O motor de rollout morreu e o treinador nunca percebeu. O motor falhou durante a inicialização, e o cliente de rollout continuou enviando requisições para ele, recebeu um 503 do roteador em cada uma e tentou novamente. A execução perdida no manual escreveu 200,533 linhas de erro desse tipo em 63 minutos e nunca reportou uma falha. Confirme contando as linhas de erro por minuto e lendo as linhas do motor acima do primeiro erro, depois rode todo job sem supervisão com um watchdog que para o contêiner quando os erros não param.

## Full answer

### Como se parece um motor morto

A execução que o manual perdeu pediu um backend de atenção que sua GPU não conseguia rodar. O motor levantou uma asserção durante a inicialização e saiu. O processo do treinador ficou de pé e enviou requisições de geração para o roteador por uma hora, e o roteador retornou `503 Service Unavailable` para cada uma. O primeiro e o último erro estavam separados por 63 minutos.

### Confirme a causa, nesta ordem

1. Conte `503 Service Unavailable` ao longo de todo o log. As execuções saudáveis do manual não tinham nenhum, com uma exceção abaixo.
2. Conte os erros por minuto. O motor morto escreveu pelo menos 2,669 em cada minuto completo. Um motor saudável porém ocupado escreveu rajadas de até cerca de um minuto e depois nada: a execução com 16 respostas por prompt registrou 22,357 erros em rajadas de até 2,209 em um minuto, o cliente tentou novamente e a execução concluiu todos os passos.
3. Leia as linhas do motor acima do primeiro erro. A causa vive lá, não nas linhas do treinador.

### Por que uma contagem sozinha não basta

Uma contagem não separa uma rajada de uma morte, mas o tempo separa. O watchdog no manual lê os últimos 60 segundos do log do contêiner a cada 30 segundos e conta os erros. Ele só para a execução quando a contagem passa de 100 em dez verificações seguidas. Reproduzida nos tempos reais de erro da execução ocupada, uma regra com seis verificações teria parado aquela execução saudável em 17 de 30 casos, porque duas rajadas vieram com 45 segundos de intervalo. Com dez verificações ela não parou nenhum caso saudável e ainda para um motor morto em cerca de cinco minutos.

### O que o watchdog não enxerga

Uma execução que trava após um erro de importação de módulo de recompensa escreve quase nenhuma linha de erro. O teste do manual ficou no ar por duas horas com 44 delas, e o watchdog não disparou. Para esse sintoma, procure por `ModuleNotFoundError` sem nenhuma linha `rollout 0` depois dele.

### Prática

- Inicie o watchdog em um segundo terminal para toda execução que você deixar sozinha, e teste-o primeiro em um contêiner que imprime o erro de propósito; o teste do manual parou um motor morto simulado em 183 segundos.
- Dê a cada execução seu próprio nome de contêiner e seu próprio arquivo de log.
- Leia o código de saída: 1 significa que o watchdog parou a execução, 2 significa que ele perdeu contato com o runtime do contêiner e a execução ficou sem proteção.

## Follow-ups

- **Level 2:** Por que o treinador não falha quando o motor sumiu? Expected: o cliente de rollout trata o 503 como um erro transitório e tenta novamente cada requisição; nada no loop limita as retentativas ou o tempo ocioso.
- **Level 2:** Onde você procura o motivo de o motor ter morrido? Expected: as linhas do motor acima do primeiro 503 no mesmo log; no caso do manual uma asserção de backend de atenção para uma GPU fora da faixa suportada.
- **Level 3:** Por que o manual aumentou o watchdog de seis verificações para dez? Expected: uma reprodução em uma execução saudável mostrou rajadas separadas por 45 segundos que seis verificações confundiram com morte; dez verificações nunca dispararam em uma execução saudável e ainda pegaram um motor morto em cerca de cinco minutos.
- **Level 3:** O que o watchdog deixa passar, e o que você adiciona para isso? Expected: uma execução que trava com poucos erros, como uma falha ao importar a função de reward; adicione uma verificação de que a primeira linha de passo apareça dentro de um limite de tempo.

## Wrong answers

- "Mate a execução assim que um 503 aparecer." Um motor ocupado com centenas de requisições abertas escreve rajadas desses erros e se recupera; a execução ocupada do manual concluiu todos os seus passos.
- "Aumente o limite de retentativas do cliente para a execução sobreviver." Retentativas são o motivo de a execução morta ter vivido por uma hora; o motor não volta sozinho, e a GPU fica ociosa.
- "O treinador quebrou; olhe as linhas do treinador." O treinador estava vivo e registrando erros; a causa está nas linhas de inicialização do motor acima do primeiro erro.

## Taught in

A [seção 1.2 de Miles 101](../../../manuals/miles-101/sections/1-2-add-a-watchdog.md) reproduz a regra do watchdog em tempos reais de erro, e a [seção 7.1](../../../manuals/miles-101/sections/7-1-troubleshoot-by-symptom.md) lista o sintoma ao lado do travamento após erro de importação de recompensa.
