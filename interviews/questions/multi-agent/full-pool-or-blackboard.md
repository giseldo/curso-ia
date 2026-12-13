---
id: full-pool-or-blackboard
title: Pool completo ou blackboard com assinatura de tópicos
card: multi-agent
kind: tradeoff
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [design-review, system-design]
tags: [message-pool, blackboard, subscription, projection, write-contention]
minutes: 10
lessons: [phases/16-multi-agent-and-swarms/13-shared-memory-blackboard]
manuals: []
practice: []
cheatsheet: [multi-agent]
related: [multi-agent/a-number-that-never-existed, multi-agent/four-primitives-for-any-framework]
updated: 2026-11-03
---

Uma equipe de quatro agentes compartilha um único log de mensagens, e todo agente lê tudo. A equipe está prestes a crescer para algumas dezenas de agentes, e o contexto que cada agente carrega já é grande. Compare manter o log único com migrar para tópicos que os agentes assinam, e diga como você lidaria com vários agentes escrevendo ao mesmo tempo.

## Short answer

Um pool completo é simples, transparente e fácil de inspecionar, e para de escalar em cerca de 10 agentes porque a janela de cada agente se enche com o trabalho dos outros. Um quadro por tópicos assinados roteia apenas as mensagens relevantes para cada agente, então escala mais, e custa um esquema prévio que dê significado aos tópicos. Muitos sistemas misturam os dois: um pool pequeno na camada de planejamento e blackboards abaixo dela. Para escritas, a maioria dos sistemas serializa por meio de um único escritor, porque chamadas de modelo são lentas o suficiente para que contenção seja rara.

## Full answer

### As duas topologias

| Topologia | Quem lê o quê | Vence quando | Custos |
|---|---|---|---|
| Pool completo de mensagens | Todo agente lê toda mensagem | Poucos agentes, papéis mistos, horizonte curto | O contexto cresce a cada turno, e envenenamento se espalha para todos |
| Quadro por tópicos assinados | Agentes declaram tópicos e recebem apenas esses | Muitos agentes, papéis parecidos, longa duração | Um esquema precisa existir antes que os tópicos façam sentido |

O pool vence quando raciocinar sobre quem disse o quê é barato porque todos viram tudo. O blackboard vence quando o roteamento economiza tokens e mantém trabalho irrelevante fora de cada janela.

### Projeção vai um passo além

Um blackboard dá a cada assinante de um tópico a mesma visão. Uma projeção por agente dá a cada papel uma visão calculada a partir do estado global, que é o que reducers de estado fazem em runtimes de grafo. Ela escala mais e exige um esquema, e sem um esquema cada agente reconstrói sua própria projeção em seu prompt.

### Escritas

Escritas concorrentes de muitos agentes são um problema de concorrência, não um problema de modelo. Três padrões funcionam:

1. **Um único escritor.** Todas as escritas passam por um coordenador que as serializa. Simples, e um gargalo.
2. **Concorrência otimista com versões.** Cada entrada carrega uma versão, e uma escrita falha e tenta novamente em caso de divergência.
3. **Particionamento por tópicos.** Cada agente é dono de tópicos, então não há contenção entre tópicos, e as fronteiras das partições precisam ser projetadas.

A maioria dos frameworks usa por padrão o escritor único, porque chamadas de modelo são lentas o suficiente para que o gargalo não incomode.

### O que não muda

Ambas as topologias são estado compartilhado, a única parte com estado do sistema, e ambas precisam de proveniência em cada entrada, log append-only e um verificador somente leitura. O particionamento por tópicos limita quem lê uma entrada envenenada. Ele não impede o envenenamento.

### O padrão tem história

O blackboard antecede os agentes de modelo em quatro décadas. Fontes de conhecimento especialistas observam um quadro compartilhado, contribuem com soluções parciais e disparam umas às outras. Os sistemas atuais são o mesmo padrão com agentes de modelo como fontes de conhecimento e entradas estruturadas como soluções parciais, e a literatura antiga já documenta contenção de escrita e consistência.

## Follow-ups

- **Level 2:** Uma camada de planejamento com três agentes e uma camada de workers com trinta. Qual topologia em cada lugar? Expected: um pool completo para os três planejadores, que precisam se enxergar, e blackboards para os workers, que precisam apenas dos seus tópicos.
- **Level 2:** Quais cenários de envenenamento a separação por tópicos dificulta? Expected: uma entrada envenenada alcança apenas os assinantes do seu tópico, então a propagação entre tópicos é cortada, enquanto os assinantes daquele tópico são envenenados da mesma forma.
- **Level 3:** Quando você migraria de escritor único para versionamento otimista? Expected: quando escritas forem frequentes o suficiente para que a fila do coordenador adicione latência visível, o que é raro enquanto cada escrita segue uma chamada lenta de modelo.
- **Level 3:** O que dá errado quando você adiciona um blackboard sem um esquema? Expected: os tópicos são nomeados de forma ad hoc, os agentes assinam os errados ou assinam tudo, e você reconstrói o pool completo com mais código.

## Wrong answers

- "Mantenha o pool e dê janelas maiores aos agentes." O pool cresce a cada turno de cada agente, e uma janela maior apenas adia o limite sem removê-lo.
- "Passe mensagens diretamente entre agentes em vez de compartilhar estado." Mensagens diretas são estado compartilhado com cópia extra, e perdem o log inspecionável.
- "Particione por tópico e o problema de envenenamento está resolvido." Partições limitam a propagação, e uma entrada sem proveniência e sem verificador ainda envenena todos os assinantes do seu tópico.

## Taught in

A [lição de memória compartilhada](../../../phases/16-multi-agent-and-swarms/13-shared-memory-blackboard/) constrói ambas as topologias e os padrões de contenção de escrita.
