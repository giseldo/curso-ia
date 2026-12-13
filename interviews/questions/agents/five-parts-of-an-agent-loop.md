---
id: five-parts-of-an-agent-loop
title: O que faz um loop ser um agente e não um chatbot
card: agents
kind: concept
level: 1
roles: [agentic-ai-engineer, ai-developer-relations-engineer, forward-deployed-ai-engineer]
rounds: [screen, ml-breadth]
tags: [agent-loop, react, tool-registry, stop-condition, turn-budget]
minutes: 5
lessons: [phases/14-agent-engineering/01-the-agent-loop]
manuals: []
practice: []
cheatsheet: [agent-harness]
related: []
updated: 2026-11-03
---

Um colega diz que a aplicação de chat dele é um agente porque chama um modelo dentro de um loop while. Cite as partes de que um loop de agente de verdade precisa e diga o que dá errado quando cada uma falta.

## Short answer

Um loop de agente precisa de cinco partes: um buffer de mensagens que cresce a cada turno, um registro de ferramentas que o modelo chama pelo nome, uma condição de parada, um orçamento de turnos e um formatador de observação. O modelo é o mesmo em um chatbot e em um agente. A diferença é que o agente consegue pausar, chamar uma ferramenta, ler o resultado e continuar. Sem as cinco partes, o loop é apenas um chatbot com passos extras.

## Full answer

### O loop

O padrão é o do artigo ReAct. O modelo escreve um pensamento, escolhe uma ação, lê uma observação e repete até decidir terminar. Modelos modernos movem o pensamento para um canal de raciocínio separado, mas o fluxo de controle é o mesmo. Observar, pensar, agir, observar, pensar, agir, parar.

### As cinco partes

| Parte | O que ela faz | Falha quando falta |
|---|---|---|
| Buffer de mensagens | Guarda o turno do usuário, os turnos do assistente, os turnos de ferramenta e o turno final em ordem | O modelo esquece o que já fez e repete trabalho |
| Registro de ferramentas | Mapeia um nome de ferramenta para um schema e um chamável | O modelo cita ferramentas que não existem e nada roda |
| Condição de parada | Encerra a execução em um finish explícito, em um turno sem chamada de ferramenta, em um orçamento ou em um guardrail | A execução nunca termina, ou só termina quando o contexto enche |
| Orçamento de turnos | Limita o número de iterações para essa classe de tarefa | Uma decisão ruim no passo 38 vira uma execução sem fim |
| Formatador de observação | Converte toda saída de ferramenta, inclusive todo erro, em uma string que o modelo consegue ler | Uma chamada que falha vira um crash em vez de uma correção |

O formatador é a parte que as pessoas esquecem. A lição diz que todo erro 400 na pilha deve virar uma string de observação, não uma exceção. Um modelo que vê o erro consegue corrigir a próxima chamada. Um modelo que nunca vê não consegue.

### Por que essas partes importam agora

Agentes rodam de 40 a 400 passos por tarefa. Todo framework em uso hoje constrói o mesmo loop sob seus próprios nomes. As coisas que variam vivem ao redor do loop: checkpoints, troca de mensagens entre atores, templates de papéis, rastreamento. O loop em si não muda.

## Follow-ups

- **Level 1:** O que é uma observação? Expected: a forma em string do resultado de uma ferramenta que o loop anexa ao buffer para a próxima chamada ao modelo.
- **Level 2:** Por que o orçamento de turnos é uma parte separada da condição de parada? Expected: a condição de parada depende do que o modelo emite, e o orçamento protege a execução quando o modelo nunca emite uma parada.
- **Level 2:** Para onde vai o pensamento em um modelo com canal nativo de raciocínio? Expected: em um campo separado que o runtime repassa entre turnos, então a transcrição mostra chamadas de ferramenta e resultados sem texto de pensamento misturado.
- **Level 3:** O que muda quando duas tool calls no mesmo turno voltam fora de ordem? Expected: cada resultado precisa de um id de correlação que o ligue à sua chamada, ou o modelo lê o resultado errado para uma chamada.

## Wrong answers

- "Um agente é um modelo com um system prompt longo." Um prompt não consegue rodar uma ferramenta nem ler um resultado, então o modelo ainda para no seu primeiro palpite errado.
- "O loop termina quando o modelo diz que terminou." Um modelo pode dizer que terminou cedo demais ou nunca, então o loop também precisa de um orçamento de turnos e de uma parada sem chamada de ferramenta.
- "Erros de ferramenta devem lançar exceção para o desenvolvedor ver." Um erro que lança exceção encerra a execução, enquanto um erro que vira observação deixa o modelo corrigir a chamada.

## Taught in

A [lição do loop de agente](../../../phases/14-agent-engineering/01-the-agent-loop/) constrói as cinco partes com um modelo scriptado e três ferramentas.
