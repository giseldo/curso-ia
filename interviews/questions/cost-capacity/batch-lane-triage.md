---
id: batch-lane-triage
title: Classifique uma carga em interativa, assíncrona ou batch
card: cost-capacity
kind: concept
level: 1
roles: [applied-ai-engineer, ai-data-engineer, forward-deployed-ai-engineer]
rounds: [screen, system-design]
tags: [batch-api, workload-triage, latency-sla, cost]
minutes: 5
lessons: [phases/17-infrastructure-and-production/15-batch-apis]
manuals: []
practice: []
cheatsheet: [llm-cost-caching]
related: [cost-capacity/two-cache-layers]
updated: 2026-11-03
---

Uma equipe executa seu pipeline noturno de relatórios pelo mesmo endpoint síncrono do produto de chat, porque o pipeline é produção. Como você classifica cargas de modelo e onde esta se encaixa?

## Short answer

Classifique toda carga pela latência que o usuário aceita, não pelo ambiente onde roda. Trabalho interativo tem um usuário esperando pelo primeiro token e permanece síncrono com prompt caching, enquanto trabalho semi-interativo retorna em minutos por uma fila assíncrona. Tudo aquilo cujo usuário pode esperar pelo prazo completo pertence à batch API, que oferece desconto de 50 por cento com retorno prometido em até 24 horas e típico em poucas horas. O relatório noturno é batch quando um retorno no limite de 24 horas ainda atende ao prazo, ou quando um fallback síncrono cobre um lote atrasado.

## Full answer

### As três faixas

| Faixa | O usuário | O caminho |
|---|---|---|
| interativa | espera pelo primeiro token | síncrono, com prompt caching |
| semi-interativa | envia e volta para checar em minutos | fila assíncrona, com fallback síncrono |
| batch | espera o resultado de manhã ou no fim do dia | batch API, com entrada em cache empilhada por cima |

### A classificação errada

A regra da lição é direta: produção não é especificação de latência, o SLA é. O erro comum é chamar tudo de interativo porque roda em produção. Seu primo é a armadilha da interatividade parcial: um relatório com botão de atualizar pelo qual os usuários esperam dez minutos sem reclamar, entregue como chamada síncrona. A lição coloca 50 atualizações simultâneas a 10x o custo do mesmo relatório processado em batch e enviado por e-mail.

### O que o batch promete

Um retorno em até 24 horas, com retorno típico de poucas horas, porque o provedor executa o batch quando sua capacidade está ociosa. A lição chama isso de assíncrono, não de lento.

### Empilhe com caching

Um pipeline noturno compartilha um mesmo system prompt em todas as chamadas. Faça cache desse prefixo, rode o pipeline em batch e a conta da lição cai perto de 10 por cento do custo síncrono sem cache. O exemplo de abertura leva um pipeline noturno de uma execução síncrona de quatro horas para uma execução batch a cerca de 9 por cento da fatura com três mudanças de configuração.

### A outra armadilha

Os formatos de arquivo de batch variam por provedor, então um único cliente de batch precisa de um adaptador por provedor, e um gateway que anuncia batch multi-provedor ainda encapsula os formatos brutos.

## Follow-ups

- **Level 1:** Qual pergunta separa uma carga na faixa certa? Expected: o que uma espera de um dia significa para esse usuário. Se ele não perceberia, é batch.
- **Level 2:** Um usuário clica em atualizar em um relatório de saúde e espera dez minutos pacientemente. Qual faixa? Expected: semi-interativa no máximo, e batch se o relatório puder chegar por e-mail. Lançar como síncrono é a armadilha da interatividade parcial.
- **Level 2:** Por que a lição chama batch de assíncrono em vez de lento? Expected: a promessa é retorno em até um dia, e o retorno típico é de poucas horas, porque o provedor executa quando a capacidade está ociosa.
- **Level 3:** O que quebra quando você escreve uma integração de batch para dois provedores? Expected: os formatos de arquivo diferem, então você precisa de um adaptador por provedor.

## Wrong answers

- "Roda em produção, então é interativo." Produção é onde roda. A faixa vem da latência que o usuário aceita.
- "Batch significa que a resposta leva um dia." A promessa é em até um dia. O retorno típico é de poucas horas.
- "Um desconto de 50 por cento não vale a complexidade." Em um prefixo compartilhado, ele se soma ao caching chegando a cerca de um décimo do custo síncrono, o que a lição chama da alavanca mais barata que ninguém puxa.

## Taught in

A [lição de batch APIs](../../../phases/17-infrastructure-and-production/15-batch-apis/) define as três faixas e as duas armadilhas.
