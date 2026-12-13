---
id: demo-to-product-signals
title: Sinais de que uma demo virou um produto
card: system-design
kind: concept
level: 1
roles: [applied-ai-engineer, ai-developer-relations-engineer, forward-deployed-ai-engineer]
rounds: [system-design, screen]
tags: [demo, product, availability, cost-control]
minutes: 6
lessons: [phases/17-infrastructure-and-production/29-model-demo-interfaces, phases/11-llm-engineering/13-production-app]
manuals: []
practice: []
cheatsheet: [production-llm-app]
related: [system-design/public-demo-controls, system-design/batched-inference-api-budget]
updated: 2026-11-03
---

Você construiu uma pequena demo web de um modelo para revisores. Três meses depois um colega pergunta se ela já está em "produção". Como você identifica isso, e o que muda quando a resposta é sim?

## Short answer

Uma demo atende pessoas conhecidas em sessões curtas a partir de um único processo. Ela virou um produto quando pessoas de fora do time a usam toda semana, quando alguém pede uma meta de disponibilidade ou reporta uma queda, quando usuários querem fazer login ou ver histórico, quando o custo semanal do modelo vira linha de orçamento, ou quando a entrada é coberta por um contrato ou uma lei. Nesse ponto a demo passa para a stack de produção com autenticação, modelos de fallback, tracing e rastreamento de custos por usuário.

## Full answer

### Os cinco sinais

- Pessoas fora do seu time a usam toda semana.
- Alguém pede uma meta de disponibilidade, ou reporta uma queda.
- Usuários pedem para fazer login, salvar resultados ou ver o histórico.
- O custo semanal do modelo é uma linha em um orçamento.
- A entrada inclui dados que um contrato ou uma lei cobre.

### O que muda

| Propriedade | Demo | Produto |
|---|---|---|
| Usuários | Pessoas conhecidas, sessões curtas | Pessoas desconhecidas, uso diário |
| Estado | Nenhum | Contas, histórico, resultados salvos |
| Disponibilidade | Melhor esforço, um processo | Meta escrita, réplicas, responsável de plantão |
| Controle de custo | Um teto diário de uso | Cotas por usuário e faturamento |
| Observabilidade | Um registro de log por requisição | Traces, métricas e alertas |

### O que a demo já tinha

Uma boa demo já tinha as versões pequenas desses controles: limite de entrada, rate limit por cliente, teto diário e um log que guarda o tamanho da entrada e não o texto. A stack de produção adiciona autenticação real no gateway, cadeia de fallback de modelos para falhas de provedor, traces entre os componentes e contabilidade de custos por requisição e por usuário. O limite de entrada e a privacidade do log seguem iguais.

### Por que a pergunta importa

O estado perigoso é o meio-termo: uma demo com tráfego de produto e controles de demo. Um único teto diário não impede um tenant de consumir o orçamento inteiro, e um único processo não tem réplica para assumir quando cai.

## Follow-ups

- **Level 1:** Qual sinal isolado é o mais forte? Expected: um relato de queda, porque significa que alguém depende da demo e espera disponibilidade.
- **Level 2:** O gasto por semana com o modelo aparece em um orçamento. Qual controle substitui o teto diário? Expected: cotas por usuário e faturamento, para que o total seja atribuído e limitado por tenant.
- **Level 2:** Dados regulados começam a chegar na entrada. O que o log precisa fazer? Expected: não guardar texto de entrada nem endereço de cliente, com prazo de retenção e controle de acesso nos registros.

## Wrong answers

- "É produção quando roda em um servidor em vez de um notebook." Onde roda não decide; quem depende dela decide.
- "Adicione um aviso de que é uma demo." Um aviso não para tráfego, custo ou quedas.
- "Mantenha a demo e construa o produto separado depois." Os sinais significam que a demo já carrega risco de produto agora.

## Taught in

A [lição de interfaces de demo de modelo](../../../phases/17-infrastructure-and-production/29-model-demo-interfaces/) lista os sinais e a tabela demo-para-produto, e a [lição de aplicação LLM em produção](../../../phases/11-llm-engineering/13-production-app/) descreve a stack para a qual a demo migra.
