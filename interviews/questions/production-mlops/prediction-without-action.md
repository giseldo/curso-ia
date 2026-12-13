---
id: prediction-without-action
title: O que o sistema faz com uma queda prevista
card: production-mlops
kind: design
level: 4
roles: [ai-evaluation-reliability-engineer, inference-engineer]
rounds: [system-design, design-review]
tags: [ai-sre, prediction, incident-response, policy]
minutes: 15
lessons: [phases/17-infrastructure-and-production/23-sre-for-ai]
manuals: []
practice: []
cheatsheet: [sre-for-ai]
related: [production-mlops/narrow-auto-remediation, production-mlops/two-models-disagree]
updated: 2026-11-03
---

Um modelo treinado nos seus logs, temperaturas de GPU e padrões de erro prevê a maioria das quedas dez a quinze minutos antes de acontecerem. A equipe quer lançá-lo como um painel no dashboard. Projete o que o sistema faz com uma previsão e defenda o projeto.

## Short answer

Uma previsão sem ação é um dashboard, e ninguém fica olhando um dashboard às três da manhã. Escreva uma política por classe de previsão: acionar o plantão, drenar o nó ou pool suspeito antes que caia, ou escalar dentro de limites aprovados, e registre toda previsão com seu desfecho. Comece acionando o plantão, meça a precisão em incidentes reais e promova uma classe para drenagem automática apenas quando sua taxa de alarme falso for aceitável e uma pessoa tiver aprovado essa drenagem como ação pré-aprovada no runbook.

## Full answer

### O resultado e seu limite

A lição cita um resultado de pesquisa: um modelo treinado em linhas de log passadas, leituras térmicas de GPU e padrões de falha de API previu 89 por cento das quedas com 10 a 15 minutos de antecedência no conjunto de teste. O choque de realidade da lição vem logo em seguida. Previsões sem atuação são dashboards. A pergunta operacional é o que você faz quando a previsão dispara.

### O projeto

1. **Classifique a previsão.** Qual falha está chegando: exaustão de memória, lentidão térmica, rajada de erros de provedor. Anexe a confiança.
2. **Mapeie cada classe para uma ação.** O conjunto seguro da lição é restrito: reiniciar um pod, reverter um deploy, escalar dentro de limites pré-aprovados. Drenagem não está nessa lista, então precisa de aprovação antes de rodar sozinha. Drene o pod do balanceador de carga e reinicie-o antes que caia. Escale o pool dentro dos limites aprovados. Acione uma pessoa com a previsão e as evidências.
3. **Encaixe a ação no tempo de antecedência.** Uma drenagem mais uma substituição precisa terminar dentro dos dez a quinze minutos, então o substituto já precisa estar aquecido. Um cold start de um modelo grande leva minutos e pode consumir a janela inteira.
4. **Registre os desfechos.** Toda previsão, sua classe, a ação tomada e se a queda aconteceu. Precisão e recall por classe vêm desse log, não do artigo.
5. **Proteja o blast radius.** Nunca rode duas drenagens automáticas no mesmo pool ao mesmo tempo e nunca drene sob pico de carga sem uma reserva aquecida.

### Por que acionar o plantão primeiro

Um acionamento custa sono. Uma drenagem falsa custa capacidade pelo tempo da drenagem. Um scale-up falso custa dinheiro. Até que a precisão por classe seja medida em produção, a ação errada mais barata é acionar o plantão. Promova uma classe para ação automática quando seu histórico justificar, a mesma escada que a lição usa para remediação.

## Follow-ups

- **Level 3:** Quanto custa um alarme falso em cada política? Expected: um acionamento custa sono, uma drenagem custa capacidade pelo tempo da drenagem e um scale-up custa dinheiro. Escolha a política por classe comparando esse custo ao custo da queda.
- **Level 4:** O tempo de antecedência é de dez minutos e uma réplica substituta demora mais para aquecer. O que muda? Expected: mantenha uma reserva aquecida ou aja mais cedo com um sinal mais fraco. Drenar sem substituto aquecido só desloca a queda em vez de evitá-la.
- **Level 4:** Como saber se o preditor ainda funciona depois que o serviço muda? Expected: acompanhe precisão e recall por classe em incidentes reais e retreine quando a distribuição de entrada mudar.

## Wrong answers

- "Lançar o painel e deixar o plantão decidir." De madrugada ninguém observa um painel. O ponto da lição é que previsão sem ação é um dashboard.
- "Automatizar a drenagem para toda previsão desde o primeiro dia." Um alarme falso passa a custar capacidade e nada mediu a taxa de alarmes falsos no seu tráfego.
- "O número da pesquisa significa que vamos evitar a maioria das quedas." O número foi medido em um conjunto de teste. Sua precisão em produção é desconhecida até você medi-la.

## Taught in

A [lição de SRE para IA](../../../phases/17-infrastructure-and-production/23-sre-for-ai/) relata o resultado de detecção antecipada e pergunta o que o sistema faz quando prevê.
