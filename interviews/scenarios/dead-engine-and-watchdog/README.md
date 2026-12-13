---
id: dead-engine-and-watchdog
title: Um motor de rollout morto e um watchdog que mata
card: scenarios
kind: incident
level: 3
roles: [inference-engineer, ai-evaluation-reliability-engineer, agentic-ai-engineer]
rounds: [debugging, design-review]
tags: [rl, rollout-engine, watchdog, http-503, alerting, miles]
minutes: 25
lessons: [phases/17-infrastructure-and-production/23-sre-for-ai]
manuals: [miles-101#s-add-a-watchdog, miles-101#s-survive-failures, miles-101#s-troubleshoot-by-symptom, miles-101#s-which-router-to-use]
practice: []
cheatsheet: []
related: []
updated: 2026-11-03
system:
  version: Miles main 08752a12 com sua própria build do SGLang 0.5.22
  model: Qwen/Qwen3-0.6B
  hardware: um GB10 com 128 GB de memória unificada
source:
  - manuals/miles-101/capture/gpu/out-gb10/engine-died-503.log
  - manuals/miles-101/capture/gpu/out-gb10/engine-died-count.txt
  - manuals/miles-101/capture/gpu/out-gb10/503-bursts.txt
  - manuals/miles-101/capture/gpu/out-gb10/watchdog-test.txt
  - manuals/miles-101/capture/gpu/watchdog.sh
  - manuals/miles-101/sections/1-2-add-a-watchdog.md
---

## Situation

Uma equipe executa GRPO em um GB10 e deixa uma execução sozinha por uma hora. Quando voltam, a GPU está ociosa, o contêiner ainda está rodando e o log cresceu para 147 MB. Nenhuma falha apareceu na saída da execução. O motor de rollout havia sido iniciado com uma configuração de atenção que essa GPU não consegue executar, e parou durante a inicialização. O trainer não parou: ele continuou enviando requisições para o motor morto.

A equipe escreve um watchdog. A cada 30 segundos ele conta as linhas `503 Service Unavailable` dos últimos 60 segundos e, quando encontra mais de 100 linhas dessas em seis checagens seguidas, para o contêiner. No dia seguinte, o watchdog para uma execução saudável que gerava 16 respostas por prompt, no meio dos seus passos. A equipe agora desconfia tanto da execução quanto do watchdog.

## Evidence

- [a falha do motor e o primeiro e último erro do lado do trainer](evidence/engine-died.txt)
- [quantas linhas de erro a execução escreveu](evidence/error-count.txt)
- [os minutos mais silenciosos e mais movimentados da execução morta](evidence/errors-per-minute-dead.txt)
- [os primeiros quinze minutos de erros em uma execução que concluiu todos os passos](evidence/errors-per-minute-healthy.txt)
- [o watchdog contra dois contêineres que imprimem o erro de propósito](evidence/watchdog-test.txt)
- [a regra do watchdog reexecutada nos horários reais de erro da execução saudável](evidence/replay.txt)

## Questions

1. O trainer nunca falhou. Qual componente retornou o 503, e por que o trainer o tratou como algo para tentar de novo?
2. Uma contagem de erros sozinha não consegue separar a execução morta da saudável. Qual propriedade consegue, e como escrevê-la como regra?
3. Reexecute a regra de seis checagens na execução saudável. Por que ela disparou, e em quantas das 30 posições iniciais?
4. Escolha o número de checagens. Quanto cada checagem extra custa quando o motor realmente está morto?
5. O script sai com 0, 1 ou 2. O que uma fila de execuções deve fazer com cada código?
6. Em um cluster de muitas GPUs você não rodaria esse script. O que o substitui, e o que a tolerância a falhas da versão que rodamos não cobria?

## Walkthrough

Leia a primeira listagem de cima para baixo. O motor habilitou inferência determinística para o alvo on-policy e então uma asserção o parou: o backend FlashAttention v3 precisa de um SM entre 80 e 90, e o GB10 está fora dessa faixa. O pai recebeu um SIGQUIT do filho. A partir daquele momento, o executor de rollout do trainer registrou `503 Service Unavailable` do roteador em `172.17.0.3:20035`. O roteador é o pequeno serviço que encaminha cada requisição de rollout para um motor, e 503 é o que ele retorna quando nenhum motor pode aceitar a requisição. O cliente tenta novamente um 503, porque um motor ocupado também o retorna. As duas últimas linhas têm 63 minutos de distância, de 21:03 a 22:06, e a segunda listagem conta 200,533 linhas dessas nesse log.

A terceira e a quarta listagens comparam as duas execuções minuto a minuto. A execução morta nunca ficou silenciosa. Seus dois minutos parciais tiveram 1,838 e 2,281 erros, e todo minuto completo teve pelo menos 2,669, até 3,719. A execução saudável de 16 respostas registrou 22,357 erros no total, mas em rajadas: 286 e 271 nos dois primeiros minutos, nada por dez minutos, depois 686 e 882, depois 18. Um minuto chegou a 2,209. O cliente tentou novamente cada requisição e a execução concluiu todos os passos. Uma contagem sozinha não consegue distinguir essas duas execuções. O tempo consegue. Um motor morto produz erros em toda janela, um motor ocupado produz em rajadas com intervalos.

O watchdog transforma isso em uma regra: a cada 30 s, conte os erros dos últimos 60 s e pare apenas quando a contagem permanecer acima de 100 por um número definido de checagens seguidas. A quinta listagem testa isso em dois contêineres sem GPU. Um contêiner que imprime dez linhas de erro por segundo foi parado após 183 s com seis checagens, e o script saiu com 1. Um contêiner que imprime por 60 s e depois fica silencioso por dois minutos, três vezes seguidas, rodou até o fim após 541 s, e o script saiu com 0.

A última listagem mostra por que seis checagens ainda estava errado. Reexecutada nos horários reais de erro da execução saudável, para cada um dos 30 deslocamentos iniciais possíveis das checagens, seis checagens pararam a execução em 17 de 30 casos. Duas rajadas vieram com 45 s de distância, então a janela de 60 s reteve erros por seis checagens consecutivas. Nenhum deslocamento passou de seis checagens seguidas. Com oito checagens a regra parou a execução saudável em 0 de 30 casos, e com dez checagens também em 0 de 30. O custo é tempo em um motor morto: 153 a 182 s com seis checagens, 273 a 302 s com dez.

## Resolution

O motor morreu por causa de uma asserção de backend, e a execução não percebeu porque um 503 se parece com um motor ocupado para o cliente. A correção para a execução é ler as linhas do motor acima do primeiro erro e trocar o backend de atenção, como diz a mensagem da asserção.

A correção para o watchdog é o número de checagens. Defina como 10, porque uma execução saudável não passou de 6 checagens seguidas e 8 ou 10 a pararam em 0 de 30 reexecuções, enquanto um motor morto ainda é parado em cerca de cinco minutos. Mantenha o limite em 100 erros por janela de 60 s e a checagem a cada 30 s. Teste o script nos dois contêineres falsos antes de confiar nele, e mantenha a reexecução contra um log saudável real, porque o contêiner falso de rajadas tem pausas silenciosas de dois minutos, maiores que as pausas reais de 45 s.

Dê significado aos códigos de saída. Saída 1 significa que o watchdog parou a execução, então uma fila pula para a próxima execução e guarda o log. Saída 0 significa que a execução terminou por conta própria. Saída 2 significa que o watchdog perdeu a visão dos contêineres, então a execução está sem guarda e uma pessoa precisa olhar.

## Wrong turns

- "Alerte quando a contagem de linhas 503 em um minuto for alta." Uma execução saudável registrou 2,209 em um minuto e concluiu todos os passos. A contagem dispara em rajadas; o tempo entre rajadas é o sinal.
- "Seis checagens seguidas bastam, o teste passou." O contêiner de teste pausou por dois minutos entre rajadas. A execução real teve rajadas com 45 s de distância, e a reexecução nos seus horários reais disparou em 17 de 30 casos.
- "Aumente o limite até a execução saudável passar." O maior minuto saudável teve 2,209 erros e o minuto completo mais silencioso da execução morta teve 2,669. Um limite entre eles serve apenas para esse par de execuções, e um motor morto mais lento ou uma execução saudável mais ocupada o quebram. A regra de tempo não depende da taxa.
- "Ligue a tolerância a falhas em vez de um script." Em uma GPU, um motor morto significa uma execução morta. Na versão que rodamos, a tolerância a falhas de rollout não funcionava com uma frota dedicada de eval nem com o layout colocalizado totalmente assíncrono, e sem ela o trainer continua enviando requisições para um motor morto e nunca falha.
- "Deixe o watchdog reiniciar o motor." O script apenas para a execução. A causa está nas linhas do motor acima do primeiro erro, e um reinício com a mesma configuração falha da mesma forma.

## Generalize

Um componente que tenta novamente para sempre transforma uma dependência morta em um travamento silencioso, e o único sinal honesto é tempo, não contagem. Construa o alarme a partir da duração da condição de erro, reexecute a regra nos logs de execuções saudáveis reais antes de confiar nela e dê ao alarme um código de saída sobre o qual uma fila possa agir. Depois leia o primeiro erro, não o último, porque a causa fica acima do ruído.

## Taught in

O manual do Miles constrói e testa o watchdog na [página do watchdog](../../../manuals/miles-101/sections/1-2-add-a-watchdog.md), cobre checkpoints e tolerância a falhas na [página de falhas](../../../manuals/miles-101/sections/6-3-survive-failures.md), lista as causas do motor na [página de troubleshooting](../../../manuals/miles-101/sections/7-1-troubleshoot-by-symptom.md) e explica o 503 na [página do roteador](../../../manuals/miles-101/sections/8-6-which-router-to-use.md), enquanto a [lição de SRE para IA](../../../phases/17-infrastructure-and-production/23-sre-for-ai/docs/en.md) estrutura o design do alarme.
