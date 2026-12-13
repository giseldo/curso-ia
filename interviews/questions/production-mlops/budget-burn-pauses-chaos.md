---
id: budget-burn-pauses-chaos
title: Evite que um experimento de caos vire um incidente
card: production-mlops
kind: design
level: 4
roles: [ai-evaluation-reliability-engineer, inference-engineer]
rounds: [system-design, design-review]
tags: [chaos-engineering, error-budget, blast-radius, alerting]
minutes: 18
lessons: [phases/17-infrastructure-and-production/24-chaos-engineering-llm]
manuals: []
practice: []
cheatsheet: [sre-for-ai]
related: [production-mlops/chaos-before-you-start, production-mlops/retries-that-amplify]
updated: 2026-11-03
---

Você executa um experimento de caos em produção. Um provedor de modelo retorna erros de rate limit para parte da frota, para que você possa observar o fallback. Alertas começam a disparar durante a execução. Projete o plano de segurança que impede que isso vire um incidente e explique como o plantão diferencia uma falha do experimento de uma falha natural.

## Short answer

Três proteções ficam no plano de segurança: um alerta de burn rate que pausa o experimento quando o consumo diário do error budget passa do dobro da taxa esperada, janelas de supressão que silenciam os alertas não ligados ao experimento dentro do blast radius e uma tag no trace id de cada erro causado pelo experimento. O plantão lê a tag. Um erro sem tag dentro da janela é natural e recebe a resposta normal.

## Full answer

### Os planos

A lição divide o sistema em um plano de controle que agenda o experimento, um plano de destino com serviços, pods e bancos de dados, um plano de segurança com o kill switch, janelas de supressão, limites de blast radius e gates de error budget, e um plano de observabilidade que correlaciona cada erro a um trace id. As descobertas retroalimentam o SLO, os runbooks e o código.

### As três proteções

1. **Pausa por burn rate.** O experimento pode gastar error budget, porque é isso que uma falha controlada faz. O gate dispara quando o consumo diário passa de 2x a taxa esperada e pausa o experimento por conta própria.
2. **Janelas de supressão.** Alertas que o experimento foi projetado para acionar são silenciados para o blast radius e pela duração da janela. Nada fora do raio é silenciado.
3. **Rastreio via trace id.** Todo erro induzido pelo experimento carrega uma tag, para que o plantão o separe de falhas naturais sem precisar abrir uma discussão.

O kill switch é um quarto controle, manual. Ele interrompe o experimento imediatamente e pertence ao plantão, não ao agendador.

### Como o plantão lê um alerta durante a janela

- Um erro com tag dentro do blast radius é o experimento funcionando. Ele é registrado em log, sem acionar pager.
- Um erro sem tag dentro da janela é natural. Ele segue a resposta normal.
- Um erro fora do blast radius é natural, porque o experimento não encostou nele.
- Se o consumo continuar após a pausa, a causa é natural ou o experimento quebrou algo que não se recupera sozinho. Execute a resposta a incidentes e reverta a última mudança.

### O que este experimento deve ensinar

A lição observa que a maioria das equipes descobre que seu fallback nunca foi totalmente testado. Registre o tempo entre o primeiro erro de rate limit e o primeiro fallback bem-sucedido e compare com o SLA. Registre se os retries do gateway amplificaram a carga antes de o fallback entrar em ação.

### Dimensionando o blast radius

Escolha uma fatia da frota pequena o suficiente para que a capacidade de fallback nos outros provedores a cubra e escreva essa fatia na definição do experimento. Uma fatia maior testa mais, mas arrisca uma indisponibilidade real quando o fallback é mais lento do que você imaginava.

## Follow-ups

- **Level 3:** Por que colocar o gate no dobro do consumo esperado e não em qualquer consumo? Expected: um experimento foi feito para gastar parte do budget. O gate pega o caso em que ele gasta muito mais do que o planejado.
- **Level 4:** O consumo continua subindo após a pausa. O que isso indica? Expected: a causa é natural ou o experimento quebrou algo que não se recupera sozinho. Execute a resposta a incidentes e reverta a última mudança.
- **Level 4:** Como você escolhe o blast radius para um experimento de queda de provedor? Expected: uma fatia pequena o bastante para que a capacidade de fallback a cubra, escrita na definição do experimento e revisada com o plantão.

## Wrong answers

- "Silenciar todos os alertas durante o experimento." Um incidente natural na mesma janela passa despercebido. Silencie apenas o blast radius e mantenha os erros com tag visíveis.
- "Rodar em staging para não precisar de plano de segurança." Staging não mostra o fallback sob tráfego real. O plano de segurança é o que torna a produção aceitável.
- "O alerta de burn rate é o kill switch." O alerta pausa o experimento. O kill switch o interrompe na hora e deve ser um controle manual separado.

## Taught in

A [lição de engenharia do caos](../../../phases/17-infrastructure-and-production/24-chaos-engineering-llm/) define os quatro planos, a pausa por burn rate, as janelas de supressão e a correlação por trace id.
