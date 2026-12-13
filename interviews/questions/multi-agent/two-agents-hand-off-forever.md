---
id: two-agents-hand-off-forever
title: Dois agentes fazem handoff entre si até o limite
card: multi-agent
kind: debug
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, screen]
tags: [handoff-loop, routines, stateless, loop-detection, fallback-agent]
minutes: 8
lessons: [phases/16-multi-agent-and-swarms/11-handoffs-and-routines]
manuals: []
practice: []
cheatsheet: [multi-agent, agent-failure-modes]
related: []
updated: 2026-11-03
---

Um sistema de suporte usa orquestração orientada a handoff: cada agente é um prompt mais um conjunto de ferramentas, e uma das ferramentas retorna outro agente. O trace mostra o agente de triagem passando o usuário para cobrança, cobrança devolvendo o usuário para triagem, e os dois repetindo até o limite de rodadas encerrar a execução. O usuário nunca recebeu uma resposta. Por que isso acontece e qual é a correção barata?

## Short answer

Nesse padrão, o roteamento mora nos prompts, e o agente atual escolhe seu sucessor com uma chamada de ferramenta. O prompt de triagem diz que uma dúvida de cobrança vai para cobrança, o prompt de cobrança diz que qualquer coisa fora de suas ferramentas volta para triagem, e a mensagem do usuário satisfaz ambos. Nada persiste entre handoffs, então o novo agente começa do seu prompt e do histórico e não sabe que o mesmo handoff já falhou. A correção barata é um detector de loop nos últimos handoffs que força a saída para um agente de fallback, mais um evento de trace para cada handoff.

## Full answer

### Por que o padrão entra em loop

As duas primitivas são a rotina, um prompt de sistema que define um papel e suas ferramentas, e o handoff, uma ferramenta que retorna o próximo agente. O único trabalho do framework é ver o retorno com valor de agente e trocar. Não há grafo nem máquina de estados. O roteamento é o que os prompts dizem, e dois prompts podem descrever um ciclo sem que ninguém tenha escrito um. O padrão é stateless entre execuções e, dentro de uma execução, a única memória é o histórico de mensagens, que os agentes não leem procurando um padrão repetido.

### Encontre no trace

Um loop de handoff são dois agentes alternando sem nenhum turno de usuário nem resultado de ferramenta entre eles. Leia os eventos de handoff do par. Se cada handoff carregar o mesmo motivo, os prompts discordam sobre quem é dono do caso.

### A correção barata

1. **Detecção de loop.** Mantenha os últimos handoffs em um buffer circular. Quando os mesmos dois agentes fizerem handoff três vezes seguidas, force uma saída.
2. **Um agente de fallback.** A saída vai para um padrão seguro que pode responder ou escalar para um humano. O mesmo fallback captura um handoff para um agente que não existe.
3. **Log de handoffs.** Todo handoff grava um evento com o remetente, o destinatário e um snapshot de contexto, para que o loop fique visível antes do limite.

### A correção real

Ajuste os prompts para que exatamente um agente seja dono de cada caso e dê ao agente de cobrança uma ferramenta que trate o caso em vez de um motivo para devolvê-lo. Decida qual contexto é transferido em cada handoff: o histórico completo é caro, as últimas N mensagens perdem o motivo, e um resumo escrito pelo agente de saída é o meio-termo usual. O sucessor de produção desse padrão adiciona sessões, guardrails e tracing em torno da mesma primitiva, e um filtro de handoff que controla o que o agente que entra vê.

### O ângulo de segurança

Um handoff para um agente com permissões de ferramenta diferentes precisa ser autenticado, porque uma mensagem que o usuário não escreveu, como texto puxado de um documento, pode pedir um handoff para um agente mais capaz. Trate um handoff como uma mudança de permissão, não como um detalhe de roteamento.

## Follow-ups

- **Level 2:** Por que o agente de cobrança não percebe que já mandou esse usuário de volta uma vez? Expected: ele é stateless e começa do seu prompt mais o histórico, e nada no loop lê o histórico procurando um handoff repetido.
- **Level 2:** O que o agente de fallback deve fazer? Expected: responder com o que puder, ou passar o caso para um humano com o trace, e nunca fazer handoff para nenhum dos agentes do loop.
- **Level 3:** Como você escolhe qual contexto vai junto em um handoff? Expected: histórico completo quando o caso é curto, um resumo escrito pelo agente de saída quando é longo, e nunca nada, porque o agente que entra então repete as perguntas.
- **Level 3:** Como um chat em grupo com seletor evita esse loop específico? Expected: o seletor fica fora dos agentes e consegue ver a alternância, enquanto no padrão de handoff o agente que está em loop é quem toma a decisão.

## Wrong answers

- "Aumente o limite de rodadas para os agentes terem tempo de se resolver." O limite foi o que encerrou o loop, e mais rodadas geram mais dos mesmos dois handoffs.
- "Diga à triagem para nunca aceitar um handoff de cobrança." Isso bloqueia um retorno legítimo quando cobrança realmente não pode ajudar, e a correção é propriedade clara mais um detector.
- "Mude para um framework de grafo e o problema desaparece." Um grafo pode codificar o mesmo ciclo com duas arestas, e o detector de loop é útil em ambos.

## Taught in

A [lição de handoffs e rotinas](../../../phases/16-multi-agent-and-swarms/11-handoffs-and-routines/) constrói o loop de handoff e lista a detecção de loop e o agente de fallback no seu checklist.
