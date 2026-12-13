---
id: a-quarterly-failure-audit
title: Projete a auditoria trimestral de falhas de uma equipe
card: multi-agent
kind: design
level: 4
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, design-review]
tags: [mast, failure-audit, verification-gap, slow-failure, golden-dataset]
minutes: 15
lessons: [phases/16-multi-agent-and-swarms/23-failure-modes-mast-groupthink]
manuals: []
practice: []
cheatsheet: [agent-failure-modes, multi-agent]
related: [multi-agent/the-retry-storm, multi-agent/a-number-that-never-existed]
updated: 2026-11-03
---

Um produto multiagente está em produção há dois trimestres. As falhas chegam como um fluxo de chamados sem relação entre si e nada é corrigido de forma sistemática. Projete a auditoria que transforma esse fluxo em uma lista ranqueada de correções e diga qual classe de falha você pesaria mais, mesmo que não seja a mais frequente.

## Short answer

Faça uma amostragem de cerca de 1000 traces reais de execução por trimestre, categorize cada falha nas três categorias raiz da taxonomia publicada e nos cinco padrões de pensamento de grupo (groupthink), calcule a taxa de falha por categoria, ranqueie as mitigações por quantas falhas cada uma removeria e comprometa-se com duas ou três para o trimestre. Dê maior peso às lacunas de verificação mesmo sendo a menor categoria em contagem, porque elas são silenciosas: uma saída errada plausível não gera exceção, alerta nem chamado até que um humano perceba.

## Full answer

### A linha de base contra a qual você é medido

A taxonomia de referência foi construída a partir de 1642 traces de execução em 7 sistemas multiagente open-source e encontrou taxas de falha entre 41 por cento e 86.7 por cento. Três categorias raiz:

| Categoria | Participação | Como aparece |
|---|---|---|
| Problemas de especificação | 41.77 por cento | Ambiguidade de papel, tarefa subespecificada, critérios de sucesso implícitos |
| Falhas de coordenação | 36.94 por cento | Escritas sem sincronização no estado compartilhado, mensagens perdidas, deriva de estado |
| Lacunas de verificação | 21.30 por cento | Um agente declara sucesso e ninguém checa, cada agente confia no anterior |

Ao lado delas estão os cinco padrões de groupthink: monocultura, conformidade, falta de modelo das crenças uns dos outros, deriva por compromisso e falhas em cascata.

### A auditoria, passo a passo

1. **Amostrar.** Puxe cerca de 1000 traces reais, estratificados por tipo de tarefa, não apenas os que geraram chamados.
2. **Categorizar.** Mapeie cada falha para uma categoria raiz e qualquer padrão de groupthink. Dois revisores por trace até as categorias estabilizarem.
3. **Calcular.** Taxa de falha por categoria para o seu sistema. As participações publicadas são um prior, não o seu número.
4. **Ranquear.** Para cada mitigação candidata, conte as falhas que ela teria removido.
5. **Comprometer-se.** Duas ou três mitigações para o trimestre, cada uma com um responsável e uma data de reauditoria.

A disciplina importa mais que as escolhas. Sem a auditoria, as falhas se misturam ao ruído.

### O menu de mitigações

- Especificação: contratos explícitos de papel que dizem o que um agente faz e não faz, testes de aceitação escritos antes do despacho, uma checagem prévia da definição da tarefa.
- Coordenação: estado compartilhado versionado com concorrência otimista, confirmações de recebimento para mensagens críticas, checkpoints periódicos de sincronização de estado.
- Verificação: um verificador independente somente leitura com acesso próprio às fontes, contratos de handoff que exigem checagem antes do próximo agente iniciar, registro de resultados.
- Cascatas: circuit breakers em toda chamada externa com limite padrão de abertura entre 5 e 10 por cento de taxa de erro e orçamentos de retentativa limitados.

### Por que lacunas de verificação pesam mais

Uma falha ruidosa, como um crash ou timeout, é barata de detectar. Uma falha silenciosa de corretude não aparece em logs de exceção. É por isso que lacunas de verificação são a categoria mais cara por falha. Invista em revisão humana por amostragem, um pequeno golden dataset auditado manualmente e executado semanalmente, e checagens cruzadas entre agentes em saídas importantes.

### Pegue falhas lentas antes da auditoria

Instrumente proxies para deriva: a taxa de concordância entre agentes paralelos, a taxa de retentativas, a distribuição dos comprimentos de saída e a distância de edição entre versões sucessivas dos agentes. A lição também descreve um trio de agentes especializados, detecção, diagnóstico e validação, que melhorou o sucesso de mitigação em 1.5 vezes; comece apenas com detecção e adicione diagnóstico quando os sintomas forem ruidosos.

### Torne vinculante

Defina um orçamento de falhas por categoria, um objetivo explícito para a taxa. Quando uma categoria excede o orçamento, o próximo lançamento aguarda.

## Follow-ups

- **Level 3:** Por que amostrar traces em vez de auditar chamados? Expected: chamados são as falhas ruidosas, e as silenciosas nunca geram chamado, então uma amostra estratificada é a única forma de enxergá-las.
- **Level 3:** Qual único proxy você instrumentaria primeiro? Expected: taxa de concordância entre agentes paralelos, porque uma subida brusca sinaliza conformidade e uma queda brusca sinaliza deriva, e ambas precedem erros visíveis.
- **Level 4:** A auditoria descobre que falhas de especificação dominam. Qual é a correção mais barata? Expected: uma checagem prévia da definição da tarefa por um agente separado antes do despacho, com contratos de papel que incluam o que cada agente não faz.
- **Level 4:** Como evitar que a auditoria vire um relatório sobre o qual ninguém age? Expected: o orçamento de falhas com regra de bloqueio de lançamento, responsáveis por mitigação e a data de reauditoria no calendário antes de o trimestre começar.

## Wrong answers

- "Corrija primeiro a categoria mais frequente." Frequência não é custo, e as lacunas de verificação silenciosas custam mais por falha do que problemas de especificação ruidosos.
- "Audite uma vez por ano, quando o sistema estiver estável." As categorias mudam conforme o sistema cresce, e um ano de falhas sem ranking é exatamente o fluxo com que você começou.
- "Adicione mais agentes para checarem uns aos outros." Agentes que compartilham um modelo compartilham pontos cegos, e a checagem que importa é um verificador independente com acesso próprio às fontes.

## Taught in

A [lição de modos de falha](../../../phases/16-multi-agent-and-swarms/23-failure-modes-mast-groupthink/) apresenta a taxonomia, os passos da auditoria e os proxies de falha lenta.
