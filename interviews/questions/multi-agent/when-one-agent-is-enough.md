---
id: when-one-agent-is-enough
title: Cinco agentes para uma tarefa que uma chamada resolve
card: multi-agent
kind: tradeoff
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [design-review, system-design]
tags: [single-agent, complexity-cost, lossy-boundary, coordination, latency]
minutes: 8
lessons: [phases/16-multi-agent-and-swarms/01-why-multi-agent]
manuals: []
practice: []
cheatsheet: [multi-agent]
related: [multi-agent/the-single-agent-ceiling]
updated: 2026-11-03
---

Uma equipe propõe um pipeline de cinco agentes, com um planejador, um recuperador, um redator, um crítico e um formatador, para uma funcionalidade de resumo que hoje um único agente resolve em uma dúzia de chamadas de ferramenta. O argumento é que especialistas produzem saídas melhores. Como você decide, e o que o pipeline custará que o slide não mostra?

## Short answer

Mantenha o agente único a menos que a tarefa falhe em um de três testes: precisa de mais contexto do que cabe em uma janela, precisa de prompts diferentes em estágios diferentes ou tem trabalho que pode rodar ao mesmo tempo. Doze chamadas de ferramenta em uma tarefa que cabe em uma janela não passam em nenhum deles. O pipeline adiciona um passo de compressão com perda em cada uma das quatro fronteiras, lógica de coordenação que tem seus próprios bugs, pelo menos cinco chamadas seriais de modelo em latência e cinco vezes o custo em tokens.

## Full answer

### Os três testes

| Teste | O que pergunta | Esta tarefa |
|---|---|---|
| Contexto | Os dados de trabalho excedem uma janela, cerca de 100k tokens? | Não, cerca de doze chamadas cabem |
| Especialidade | Os estágios precisam de prompts de sistema diferentes? | Um sumarizador e um formatador podem compartilhar um prompt |
| Paralelismo | Partes do trabalho podem rodar ao mesmo tempo? | Os estágios são seriais |

A regra prática da lição é que uma tarefa abaixo de 20 chamadas de ferramenta e 100k tokens fica com um único agente.

### Os custos ocultos

- **Fronteiras com perda.** Toda mensagem entre agentes comprime o contexto completo do remetente em uma mensagem. Quatro fronteiras são quatro lugares onde o detalhe de que o crítico precisava desaparece.
- **Bugs de coordenação.** Quem roda quando, em qual ordem, com qual entrada é código novo, e falha de maneiras novas.
- **Latência.** Cinco agentes são pelo menos cinco chamadas seriais de modelo, mais ainda se o crítico devolver trabalho para o redator.
- **Custo.** Cada agente gasta seus próprios tokens, então a conta se multiplica.
- **Depuração.** Uma conversa vira cinco, e uma resposta errada precisa ser rastreada pelas mensagens entre elas.

### Quando o slide estaria certo

Se a funcionalidade crescer para resumir documentos que não cabem em uma janela, divida por documento e mescle. Se o crítico precisar de um prompt que argumente contra o redator, esse é um segundo papel real. Se três fontes puderem ser lidas ao mesmo tempo, faça fan-out. Cada um desses casos é um dos três testes, e a divisão deve corresponder ao teste em que passa, não adicionar todos os papéis de uma vez.

### Como resolver

Execute ambos no mesmo conjunto de tarefas e meça qualidade, latência e tokens. A comparação da lição mostra a versão multiagente usando mais tokens totais enquanto o contexto de cada estágio permanece limpo. Se o ganho de qualidade não pagar pela latência e pelo custo, o agente único vence.

## Follow-ups

- **Level 2:** O crítico devolve o rascunho para o redator. O que isso faz com a latência? Expected: cada rodada adiciona mais duas chamadas seriais de modelo, então o loop precisa ter um limite de rodadas.
- **Level 2:** Qual única divisão você aceitaria primeiro, se aceitasse alguma? Expected: um crítico com prompt adversarial, porque é o único papel que precisa de um prompt de sistema diferente, e somente se a avaliação mostrar ganho.
- **Level 3:** Por que a fronteira entre agentes é descrita como compressão com perda? Expected: o agente receptor vê apenas a mensagem, não os resultados de ferramentas nem o raciocínio do remetente, então qualquer detalhe não escrito na mensagem se perde.
- **Level 3:** Como a escolha muda se os resumos precisarem ser produzidos sob uma meta rígida de latência? Expected: estágios seriais são inimigos da latência, então permaneça com um agente ou faça fan-out apenas das partes que rodam em paralelo.

## Wrong answers

- "Especialistas sempre vencem um generalista." Especialistas vencem quando a tarefa passa em um dos três testes, e esta tarefa não passa em nenhum.
- "Mais agentes significa mais checagens, então a qualidade sobe." Cada fronteira perde informação, e um crítico que nunca vê as fontes não consegue checá-las.
- "Custo de tokens não importa na nossa escala." Cinco agentes multiplicam a conta e a latência em toda requisição, e isso é uma decisão de produto, não um detalhe.

## Taught in

A [lição por que multiagente](../../../phases/16-multi-agent-and-swarms/01-why-multi-agent/) apresenta os três testes, o custo de complexidade e a regra prática.
