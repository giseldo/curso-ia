---
id: feedback-ratchet-owner
title: Transforme telemetria sem dono em aprendizado
card: behavioral
kind: design
level: 4
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [behavioral]
tags: [feedback-loop, ownership, routing, retirement]
minutes: 15
lessons: [phases/14-agent-engineering/54-build-the-feedback-ratchet, phases/14-agent-engineering/52-design-success-metrics]
manuals: []
practice: []
cheatsheet: [delegation-feedback, eval-driven-agents]
related: [behavioral/correction-to-control, behavioral/retire-a-rule, behavioral/metric-before-result]
updated: 2026-11-03
---

Você herda um time que coleta traces, pontuações de avaliação, chamados de suporte e logs de incidentes para um assistente. Ninguém sabe nomear uma mudança que qualquer um deles tenha causado. Projete o mecanismo que transforma esses sinais em melhorias, e diga como você evita que ele vire outro backlog.

## Short answer

A peça faltante é promoção: um caminho definido de uma observação até uma mudança durável com dono e prova. Cada sinal é ligado a um resultado, uma restrição ou uma premissa, rastreado até uma causa raiz e roteado para a camada mais cedo que detém essa causa, seja avaliação, contexto, política, runtime ou um item de backlog bem formado. Toda ação resultante carrega um dono, prioridade por consequência e recorrência, artefato a mudar, verificação, janela de revisão e condição de aposentadoria, para que o ciclo produza controles reexaminados depois em vez de regras que só se acumulam.

## Full answer

### O ciclo

1. Observe um sinal concreto.
2. Conecte-o a um resultado, uma restrição ou uma premissa.
3. Identifique a camada de sistema mais cedo que detém a causa.
4. Crie uma mudança delimitada.
5. Verifique que a recorrência ficou menos provável.
6. Revise se o controle deve permanecer.

### Rotear para a camada dona

| Sinal | Destino |
|---|---|
| Falso positivo, regressão, resultado errado | Avaliação ou teste |
| Contexto ausente, trabalho duplicado, fato defasado | Fonte de contexto ou rota de recuperação |
| Ação insegura ou lacuna de autoridade | Política ou fronteira de permissão |
| Timeout, tempestade de retentativas, dependência indisponível | Controle de runtime |
| Nova necessidade de produto ou tradeoff não resolvido | Item de backlog bem formado |

Um timeout pertence ao runtime, não ao backlog geral, e uma resposta errada pertence a um teste, não a outro parágrafo de prompt. A causa é corrigida na camada eficaz mais cedo.

### Posse faz parte do controle

Uma melhoria sem dono é uma observação melhor formatada. Toda ação recebe um dono, prioridade baseada em consequência e recorrência, o artefato a mudar, a verificação que prova a mudança, uma janela de revisão ou expiração e uma condição de aposentadoria.

### Por que não é um backlog

Um backlog guarda desejos. A catraca guarda controles com prova e expiração. Controles são revisados quando a arquitetura muda, quando um invariante de nível inferior substitui uma instrução de nível superior, quando a falha protegida ficou ausente durante a janela ou quando o controle bloqueia trabalho legítimo mais do que previne dano. Aposentadoria também precisa de evidência.

### Métricas fecham o ciclo

Os sinais só significam algo contra métricas definidas antes do resultado: resultado, guardrail e contramétrica, cada um com limiar, janela e fonte. A catraca então muda o enquadramento de resultado, as premissas, a fatia ou o plano de medição para evidência de produto, e os testes, o contexto, o escopo ou a passagem de bastão para correções de agentes de código. Incidentes podem mudar ambos.

## Follow-ups

- **Level 3:** Dois times compartilham o assistente e discordam sobre um tradeoff que um sinal expõe. Para onde ele vai? Expected: para um item de backlog bem formado com um dono de decisão humano; a catraca não resolve discordâncias de produto sozinha.
- **Level 4:** Como você prioriza entre muitos sinais? Expected: por consequência e recorrência juntas, de modo que um único evento grave e um evento menor frequente subam ambos acima de um evento menor raro.
- **Level 4:** O que prova que o ciclo funciona depois de um trimestre? Expected: controles nomeados que rastreiam de volta a sinais, resultados de verificação mostrando que a recorrência caiu e aposentadorias com sua evidência; não o volume de telemetria coletada.

## Wrong answers

- "Construa um dashboard para todo mundo ver os sinais." Visibilidade sem promoção e posse não muda nada.
- "Adicione cada lição aprendida ao prompt de sistema." Prosa é a camada mais fraca; uma fronteira de permissão torna a ação insegura impossível, e um teste bloqueia uma versão que repete a falha.
- "Mantenha todo controle para sempre já que foi conquistado." Controles decaem e entram em conflito; cada um precisa de condição de aposentadoria e revisão periódica.

## Taught in

A [lição da catraca de feedback](../../../phases/14-agent-engineering/54-build-the-feedback-ratchet/) traz a tabela de roteamento e os campos de posse, e a [lição de métricas de sucesso](../../../phases/14-agent-engineering/52-design-success-metrics/) traz o contrato de métrica contra o qual os sinais são julgados.
