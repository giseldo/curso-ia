---
id: the-retry-storm
title: Uma falha de pagamento derrubou o serviço de estoque
card: multi-agent
kind: debug
level: 3
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, system-design]
tags: [retry-storm, circuit-breaker, cascading-failure, retry-budget, mast]
minutes: 12
lessons: [phases/16-multi-agent-and-swarms/23-failure-modes-mast-groupthink]
manuals: []
practice: []
cheatsheet: [agent-failure-modes, multi-agent]
related: [multi-agent/a-worker-died-mid-run]
updated: 2026-11-03
---

Um serviço de pagamento começa a falhar cerca de 10 por cento das requisições. Em minutos, o serviço de estoque, que nunca falhou, cai, e os agentes de pedido que chamam ambos ficam travados. O próprio serviço de pagamento se recuperou sozinho. Explique a cadeia, nomeie a família de falha e diga o que você adiciona para que não se repita.

## Short answer

Isso é uma cascata de novas tentativas (retry storm), uma falha de confiabilidade em cascata. O agente de pedido tentou novamente cada pagamento com falha, cada retentativa executou uma nova checagem de estoque, o estoque viu o dobro de sua carga normal e começou a dar timeout, todo pedido então também tentou novamente a checagem de estoque, e o estoque viu dez vezes sua carga e caiu. A correção é clássica: um circuit breaker em toda chamada externa que abre quando a taxa de erro downstream passa de um limiar e serve um resultado em cache ou padrão, mais um orçamento limitado de retentativas por requisição.

## Full answer

### A cadeia

```text
payment fails about 10 percent of requests
  -> the order agent retries payment, with backoff but no cap
  -> each retry runs a new order-inventory check
  -> inventory sees about twice its normal load
  -> inventory starts to time out
  -> every order retries the inventory check
  -> inventory sees about ten times its normal load
  -> the cluster goes down
```

Nada na cadeia é um erro de modelo. É uma falha de coordenação entre componentes cuja lógica de retentativa foi escrita um componente por vez.

### A família

A taxonomia da lição coloca isso em falhas de confiabilidade em cascata, um dos cinco padrões em que agentes amplificam os erros uns dos outros. Ela fica ao lado de monocultura, conformidade, falta de modelo das crenças uns dos outros e deriva por compromisso. De todas as mitigações na taxonomia, o circuit breaker é uma das poucas que você traz de sistemas distribuídos sem alterá-la.

### O breaker

| Estado | Comportamento |
|---|---|
| Fechado | Chamadas passam, e o breaker registra cada resultado em uma janela |
| Aberto | Chamadas são recusadas e um resultado em cache ou padrão é servido, até passar um cooldown |
| Meio aberto | Uma chamada de sonda passa; um sucesso fecha o breaker e uma falha o reabre |

O padrão da lição para produção é abrir em uma taxa de erro de 5 a 10 por cento. Na simulação da lição o breaker limita a amplificação: a contagem de sucessos pode cair, e o serviço downstream sobrevive.

### O orçamento de retentativas

Um breaker protege quem é chamado. Um orçamento de retentativas por requisição protege o sistema de quem chama: um número fixo de tentativas, após o qual a requisição falha e a falha é registrada. Retentativas sem limite são a tempestade.

### Detecte mais cedo

A taxa de retentativas é um dos proxies de falha lenta que a lição lista, junto com taxa de concordância, distribuição de comprimento de saída e distância de edição entre versões de agentes. Um agente de detecção que vigia um pico de retentativas nomeia o padrão antes que o estoque caia.

## Follow-ups

- **Level 3:** Por que o serviço de estoque falha quando o de pagamento é quem tem erros? Expected: o loop de retentativa do agente de pedido reexecuta a checagem de estoque a cada retentativa de pagamento, então a carga do estoque acompanha as falhas do pagamento.
- **Level 3:** O que o breaker serve enquanto está aberto? Expected: um resultado em cache ou padrão sobre o qual o agente de pedido pode agir em modo degradado, para que o usuário receba uma resposta mais lenta em vez de nenhuma.
- **Level 4:** Onde fica o limiar do breaker e quem é o dono dele? Expected: na configuração do chamador para cada serviço downstream, sob responsabilidade da equipe que opera o chamador, e revisado quando a taxa normal de erro da dependência muda.
- **Level 4:** Como você testa a correção sem causar um incidente em produção? Expected: um simulador que injeta uma taxa de falha de 10 por cento downstream e mede o total de chamadas com e sem o breaker, como faz a lição.

## Wrong answers

- "Adicione backoff exponencial às retentativas de pagamento." Backoff desacelera a tempestade e não a limita, e a checagem de estoque ainda roda em toda retentativa.
- "Escale o serviço de estoque para absorver o pico." O pico é dez vezes o normal e feito de retentativas desperdiçadas, e escalar paga pela tempestade em vez de pará-la.
- "Isso é um problema de modelo, então melhore o prompt do agente." Nenhuma decisão de modelo está na cadeia, e um prompt não enxerga a taxa de erro de um serviço downstream.

## Taught in

A [lição de modos de falha](../../../phases/16-multi-agent-and-swarms/23-failure-modes-mast-groupthink/) simula a tempestade de retentativas com e sem o circuit breaker.
