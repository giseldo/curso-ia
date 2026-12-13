---
id: agent-decides-alone
title: Decida quais escolhas um agente faz sozinho
card: behavioral
kind: tradeoff
level: 4
roles: [agentic-ai-engineer, applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [behavioral, design-review]
tags: [autonomy, authority, decision-modes, delegation]
minutes: 12
lessons: [phases/14-agent-engineering/45-delegate-with-isolation, phases/14-agent-engineering/51-write-specifications-that-preserve-judgment]
manuals: []
practice: []
cheatsheet: [delegation-feedback, agent-planning]
related: [behavioral/locked-bounded-delegated, behavioral/split-that-only-looks-parallel]
updated: 2026-11-03
---

Sua organização quer deixar agentes de código fazerem merge de mudanças sem um humano no loop para uma classe de tarefas. Pediram para você escrever a política que diz quais decisões um agente pode tomar por conta própria. Como você traça essa linha, e como ela se move ao longo do tempo?

## Short answer

A linha segue consequência e reversibilidade, não dificuldade da tarefa. Um humano mantém as escolhas que alteram comportamento público, risco, autoridade ou custo irreversível; um agente assume investigação delimitada, implementação, verificação e revisão. Expresso isso como decisões travadas, delimitadas e delegadas em cada contrato de tarefa, e só amplio o conjunto delegado onde evidência e rollback são fortes, o que é autonomia calibrada em vez de uma chave fixa.

## Full answer

### Autonomia calibrada

O sistema concede liberdade onde evidência e rollback são fortes e exige um checkpoint onde a consequência é alta. Essa é uma propriedade de cada decisão, então a política é escrita por classe de decisão, não por tarefa ou por modelo.

### Do humano e do agente

| Humano mantém | Agente pode assumir |
|---|---|
| Mudanças em comportamento público ou compatibilidade | Estrutura local, nomes, refatorações reversíveis |
| Mudanças na postura de risco ou segurança | Investigação delimitada que retorna uma tabela de fatos |
| Concessões de autoridade ou acesso | Implementação dentro de caminhos exclusivos com prova |
| Custo irreversível: migrações, exclusões, gasto | Verificação e revisão somente leitura de artefatos prontos |

### Os três modos tornam executável

Cada decisão em um contrato de tarefa é travada, delimitada ou delegada. Decisões travadas carregam um checkpoint humano. Decisões delimitadas declaram os limites, como uma allowlist de dependências ou uma faixa de retentativas, e o agente propõe dentro deles. Decisões delegadas exigem que o agente explique a escolha e prove o resultado. O modo é escolhido pela consequência e reversibilidade, e o motivo fica registrado para que um time futuro possa revisá-lo.

### Como a linha se move

A autonomia expande com evidência. Quando uma classe de decisões delegadas tem uma camada forte de prova, rollback limpo e uma janela sem incidentes, uma decisão delimitada pode virar delegada. Quando um incidente mostra um controle ausente, o movimento vai na direção contrária até o controle existir. A própria política é um controle com dono e data de revisão.

### O que nunca se move

A prova precisa corresponder à afirmação. Um teste unitário não prova um caminho de interface pública, e o resumo de um agente não substitui ler a saída da prova. O integrador lê a prova, não a história.

## Follow-ups

- **Level 3:** Um agente propõe uma dependência fora da allowlist com um bom argumento. O que acontece? Expected: a decisão delimitada escala para um humano; o argumento é insumo para a decisão, não uma permissão.
- **Level 4:** Como você amplia a autonomia para uma classe de decisão com segurança? Expected: mostre a camada de prova, o rollback e uma janela sem incidentes para aquela classe, depois mude o modo e registre a evidência e o revisor.
- **Level 4:** Qual evidência faria você estreitar a autonomia de novo? Expected: um incidente que um controle de nível inferior não pegou, o que mostra que a camada de prova era mais fraca do que a política assumia.

## Wrong answers

- "Deixe o agente decidir tarefas fáceis e fique com as difíceis." Dificuldade não é o eixo; uma exclusão trivial pode ser irreversível e uma refatoração difícil pode ser reversível.
- "Autonomia é uma configuração única por time." Cada classe de decisão tem sua própria consequência e reversibilidade, então uma chave única erra nos dois sentidos.
- "Uma suíte de testes passando basta para fazer merge de qualquer coisa." A suíte prova contratos locais; comportamento público, autoridade e custo irreversível precisam de prova própria e checkpoint humano.

## Taught in

A [lição de delegação](../../../phases/14-agent-engineering/45-delegate-with-isolation/) define autonomia calibrada e a [lição de especificação](../../../phases/14-agent-engineering/51-write-specifications-that-preserve-judgment/) traz os três modos de decisão.
