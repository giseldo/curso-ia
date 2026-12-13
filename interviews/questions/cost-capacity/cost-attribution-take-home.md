---
id: cost-attribution-take-home
title: Construa um simulador de atribuição de custo e limites
card: cost-capacity
kind: take-home
level: 4
roles: [applied-ai-engineer, ai-data-engineer, forward-deployed-ai-engineer]
rounds: [take-home, system-design]
tags: [finops, attribution, kill-switch, multi-tenant]
minutes: 60
lessons: [phases/17-infrastructure-and-production/27-finops-llms, phases/11-llm-engineering/11-caching-cost]
manuals: []
practice: []
cheatsheet: [llm-cost-caching]
related: [cost-capacity/cost-per-outcome, cost-capacity/budget-circuit-breaker]
updated: 2026-11-03
---

Take-home. Você recebe um dia de logs de requisições de um assistente multi-tenant. Cada registro segue o trace de atribuição da lição: um trace id, um timestamp, o tenant, o usuário, o id da tarefa e sua rota, o modelo, as contagens de tokens para cada uma das quatro camadas no trace da lição, se a entrada estava em cache e se a tarefa foi resolvida. Você também recebe o gasto diário de cada tenant nas semanas anteriores, como baseline para o kill switch. Construa um simulador que atribua o gasto por tenant, tarefa e usuário, divida os tokens em camadas, calcule o custo por tarefa resolvida por tenant e aplique um rate limit, um teto diário de gasto e um kill switch. Injete um tenant abusivo e mostre quando cada controle dispara.

## Short answer

Precifique cada chamada a partir de uma tabela de preços, consolide o custo por tenant, por tarefa com sua rota e por usuário, e divida os tokens em prompt, ferramenta, memória e resposta para que o relatório aponte a camada que puxa o gasto de cada tenant. Apure o gasto por tarefa concluída a partir do campo de desfecho, não dos totais de tokens. Implemente a escada da lição: rate limit em 2 a 3 vezes o pico esperado, teto diário em 1.5 a 3 vezes o limite contratado e kill switch quando o z-score de gasto passar de 4 contra o baseline do próprio tenant. Mostre o tenant abusivo atingindo primeiro o rate limit, depois o teto e então o kill switch quando seu gasto salta muito acima do histórico.

## Full answer

### O que uma entrega completa contém

1. **Um custo em toda chamada.** Uma tabela de preços com o preço de entrada em cache, como a lição anterior de caching constrói, e uma função que converte tokens em dólares por chamada.
2. **Atribuição em três dimensões.** Gasto por tenant, por tarefa e rota, e por usuário, ligados pelo trace id como faz o padrão telemetry joiner. Nada é inferido depois do fato.
3. **Quatro camadas de tokens.** Prompt, ferramenta, memória e resposta por tarefa, em fatias. As faixas típicas da lição servem de checagem de sanidade: prompt 40 a 60 por cento, ferramenta 20 a 40 por cento em trabalho de agente, memória e resposta 10 a 30 por cento cada.
4. **A métrica unitária.** Para cada tenant e cada funcionalidade, o gasto dividido pelas tarefas resolvidas, a partir do campo de resolução. Uma tarefa não resolvida ainda custou dinheiro, e esse é o ponto da métrica.
5. **A escada de aplicação.** O rate limit responde com 429 e cabeçalho de retry. O teto aperta o rate limit e dispara um alerta. O kill switch pausa o tenant e aciona o plantão.
6. **O tenant injetado.** Uma linha do tempo do gasto dele e do controle que disparou em cada ponto, com o z-score plotado contra o limiar.
7. **As cinco primeiras visões do painel.** O exercício da lição pede por elas. Uma boa resposta: gasto por tenant ao longo do tempo, gasto por tenant dividido por tarefas resolvidas, divisão por camadas por tarefa, principais usuários por gasto e eventos de aplicação de limites.

### O que o revisor procura

- A atribuição é carimbada na criação da requisição e ligada por trace id, nunca adivinhada a partir da fatura.
- As camadas são separadas e o relatório diz qual delas corrigir para cada tenant pesado.
- A métrica unitária está ligada a um desfecho.
- O kill switch é relativo ao próprio baseline do tenant e o limiar é justificado, que é o primeiro exercício da lição.
- A ordem dos controles é explicada: atrito primeiro, pausa por último.

### O que argumentar no texto

O terceiro exercício da lição: o maior tenant tem margem negativa. Proponha três intervenções ordenadas por impacto no cliente, como caching e roteamento na tarefa mais pesada primeiro, ajuste de cota em segundo e reajuste de preço na renovação por último. Depois argumente se a marcação retroativa pode funcionar, pergunta do último exercício da lição. A resposta honesta é que ela preenche uma lacuna para dados legados e sempre deixa escapar casos.

## Follow-ups

- **Level 3:** Por que o disjuntor de pausa se baseia no histórico de cada tenant em vez de um valor fixo? Expected: tenants diferem em ordens de grandeza. Um valor fixo pausa um tenant grande em um dia normal e nunca dispara para um pequeno.
- **Level 4:** Seu maior tenant dá prejuízo no relatório. O que você propõe? Expected: três intervenções ordenadas por impacto no cliente, como caching e roteamento na tarefa mais pesada, depois ajuste de cota e por último reajuste de preço na renovação.
- **Level 4:** Quais cinco visões você colocaria primeiro no painel? Expected: gasto por tenant ao longo do tempo, gasto por tenant dividido por tarefas resolvidas, divisão por camadas por tarefa, principais usuários por gasto e linha do tempo de eventos de aplicação de limites.

## Wrong answers

- "Atribuir a fatura dividindo por assentos." Isso esconde os tenants pesados e as funcionalidades pesadas, que é justamente o que o exercício busca expor.
- "Um único bucket de tokens para tudo." Um bucket único não diz qual camada ou tenant corrigir e não suporta um teto por tenant.
- "Disparar o kill switch em um valor fixo em dólares." Tenants diferem em ordens de grandeza. Um valor fixo está errado para todos, menos um.

## Taught in

A [lição de FinOps para LLMs](../../../phases/17-infrastructure-and-production/27-finops-llms/) define as dimensões de atribuição, as camadas de tokens e a escada de aplicação, e a [lição de caching e custo](../../../phases/11-llm-engineering/11-caching-cost/) fornece a tabela de preços e o rastreador de custo.
