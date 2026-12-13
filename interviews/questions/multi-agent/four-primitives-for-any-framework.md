---
id: four-primitives-for-any-framework
title: Entenda qualquer framework multiagente em um parágrafo
card: multi-agent
kind: concept
level: 1
roles: [agentic-ai-engineer, ai-developer-relations-engineer]
rounds: [screen, ml-breadth]
tags: [primitives, handoff, shared-state, orchestrator, frameworks]
minutes: 6
lessons: [phases/16-multi-agent-and-swarms/04-primitive-model]
manuals: []
practice: []
cheatsheet: [multi-agent, agent-frameworks-compared]
related: [multi-agent/the-single-agent-ceiling]
updated: 2026-11-03
---

Um novo framework multiagente é lançado a cada poucos meses, cada um com seu próprio vocabulário. Apresente o método que você usa para entender um novo framework rapidamente e diga qual é a parte de todo sistema desse tipo onde moram os bugs difíceis.

## Short answer

Mapeie o framework em quatro primitivas: o agente, o handoff, o estado compartilhado e o orquestrador. Todo framework escolhe um padrão em cada eixo, e o resto é sintaxe de superfície. O agente é um prompt de sistema mais ferramentas e é stateless, o handoff é uma transferência estruturada de controle, o orquestrador decide quem roda em seguida e o estado compartilhado é a única parte com estado do sistema. É aí que ficam os bugs difíceis: envenenamento de memória, ordenação de mensagens, versionamento e contenção de escrita.

## Full answer

### Os quatro eixos

| Primitiva | Definição | Implementações comuns |
|---|---|---|
| Agente | Um prompt de sistema, uma lista de ferramentas e um modelo, sem memória própria | Intercambiável com qualquer agente que tenha o mesmo prompt e as mesmas ferramentas |
| Handoff | Uma transferência estruturada de controle de um agente para outro | Uma ferramenta que retorna o próximo agente, uma aresta de grafo com condição ou uma função de seleção de locutor |
| Estado compartilhado | Qualquer dado que mais de um agente lê e, às vezes, escreve | Um pool completo de mensagens, um blackboard indexado por tópicos, um estado tipado com reducers, memória externa |
| Orquestrador | Quem decide quem fala em seguida | Um grafo estático, um modelo que escolhe o locutor, a chamada de handoff do agente atual ou um agendador sobre uma fila |

### Três perguntas respondem quase tudo

1. O orquestrador confia no modelo para rotear, ou o código fixa a rota?
2. O estado compartilhado é o histórico completo, ou uma visão projetada por papel?
3. Os agentes podem alterar os prompts uns dos outros, ou apenas fazer handoff?

A lição afirma que essas três perguntas respondem cerca de 80 por cento de qual framework se encaixa em um problema. Você para de procurar o melhor framework e passa a projetar para o eixo que importa.

### O insight do stateless

O agente é uma função de seu prompt e suas ferramentas. O handoff é uma chamada de função. O orquestrador é um agendador. Apenas o estado compartilhado carrega algo de um passo para o próximo, portanto todo bug interessante é um bug de estado compartilhado. Um framework que esconde o estado empurra o problema para quem chama. Um framework que o centraliza torna o estado inspecionável e move o custo de coordenação para a implementação do estado.

### O que não é primitiva

Checkpointing durável, aprovação humana de um handoff, orçamentos de tokens por agente e tracing são todos construídos sobre os quatro. São decisões de design, não novos eixos. Se um framework afirmar ter uma quinta primitiva, verifique se não é uma variação de estado compartilhado que você ainda não viu.

## Follow-ups

- **Level 1:** Dois agentes compartilham prompt e lista de ferramentas. Como eles diferem? Expected: não diferem, porque tudo o que parece estado por agente fica no estado compartilhado ou no handoff.
- **Level 2:** Cite as três formas de implementar um handoff. Expected: uma ferramenta que retorna o próximo agente, uma aresta de grafo selecionada por uma condição e uma função seletora que escolhe o próximo locutor de um pool.
- **Level 2:** Pool completo ou estado projetado, qual escala mais e o que custa? Expected: estado projetado escala mais, e custa um esquema prévio para que a visão de cada papel seja definida.
- **Level 3:** Antes de adotar um framework, o que você escreve primeiro? Expected: o mapeamento nas quatro primitivas e, se você não conseguir escrevê-lo, a documentação está incompleta ou o framework está inventando uma primitiva.

## Wrong answers

- "Cada framework tem sua própria arquitetura, então aprenda um de cada vez." As arquiteturas são pontos em um espaço de quatro eixos, e aprender os eixos uma vez permite ler qualquer lançamento.
- "Os agentes guardam a memória." O agente é stateless por definição, e a memória vive no estado compartilhado ou no payload do handoff.
- "O orquestrador é a parte inteligente, então escolha o framework com o melhor." O orquestrador é um agendador com quatro variações, e a escolha depende de quanto você confia no modelo para rotear.

## Taught in

A [lição do modelo de primitivas](../../../phases/16-multi-agent-and-swarms/04-primitive-model/) constrói as quatro primitivas e mapeia os frameworks atuais sobre elas.
