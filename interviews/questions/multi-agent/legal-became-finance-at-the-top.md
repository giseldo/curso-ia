---
id: legal-became-finance-at-the-top
title: A questão jurídica voltou como achados financeiros
card: multi-agent
kind: debug
level: 3
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review]
tags: [hierarchy, decomposition-drift, canary, provenance, depth-cap]
minutes: 12
lessons: [phases/16-multi-agent-and-swarms/06-hierarchical-architecture]
manuals: []
practice: []
cheatsheet: [multi-agent, multi-agent-case-studies]
related: [multi-agent/two-workers-return-different-facts]
updated: 2026-11-03
---

Uma hierarquia de agentes em três níveis revisa um contrato. O gerente do topo divide o trabalho em um ramo de engenharia e um ramo jurídico, cada um com seu próprio subgerente e workers. O relatório final está completo e confiante, e contém achados financeiros onde deveria estar a revisão jurídica. Ninguém fez uma pergunta financeira. Rastreie a falha e diga o que você muda no desenho.

## Short answer

O gerente do topo rotulou erroneamente o ramo jurídico como financeiro quando decompôs a tarefa. O subgerente fez o que recebeu, os workers fizeram bem o trabalho financeiro e o sintetizador do topo reportou achados financeiros. O erro só apareceu no topo, a um nível de distância de qualquer ponto em que um humano pudesse tê-lo pegado. As correções de design são um limite de profundidade de dois, proveniência em cada síntese, uma decomposição registrada que é comparada à pergunta original e um worker canário que sempre recebe a pergunta do usuário sem alterações.

## Full answer

### Por que a hierarquia esconde isso

Um gerente humano tem conhecimento estável do que cada equipe faz. Um gerente de modelo rederiva toda a estrutura a cada turno a partir do que está no seu contexto. Uma pequena deriva nesse contexto altera a decomposição, e cada nível abaixo trabalha na versão desviada de boa-fé. A lição nomeia três modos de falha, e este incidente é o primeiro:

| Falha | Mecanismo |
|---|---|
| Erro de atribuição de tarefa | O gerente alucina uma decomposição e envia trabalho para o ramo errado |
| Má interpretação de saída | Um subgerente retorna "não foi possível verificar a afirmação X" e o topo reporta "afirmação X não confirmada", e o significado deriva a cada nível |
| Loop de consenso | Dois subgerentes discordam, o topo pede que reconciliem, eles redelegam, workers reexecutam e o loop continua até um limite de passos |

### Rastreie

1. Leia o log de decomposição do gerente do topo. O rótulo do ramo é "finance", não "legal".
2. Leia a entrada do subgerente. Ele recebeu uma tarefa financeira e não tinha como saber que estava errada.
3. Leia a síntese. Ela cita achados financeiros. A pergunta jurídica original não aparece em lugar nenhum.

A comparação lado a lado do que foi pedido e do que foi entregue é o diagnóstico completo.

### As mudanças de design

- **Limite a profundidade em dois.** Três níveis já escondem a maioria dos erros da observabilidade.
- **Proveniência em cada síntese.** O resumo de cada nó cita as saídas das folhas que o produziram, para que um relatório possa ser rastreado até os workers que o escreveram.
- **Alerta de deriva na decomposição.** Registre a decomposição do gerente em cada passo e compare-a com a pergunta do usuário. Quando a decomposição não cobrir mais a pergunta, dispare um alerta antes de os workers começarem.
- **Um worker canário por subgerente.** Um worker sempre recebe a pergunta original sem alterações. Quando a resposta do canário diverge da resposta sintetizada, o gerente para e escala em vez de mesclar.
- **Orçamento explícito de reconciliação.** Defina as rodadas antes de o topo precisar decidir, normalmente duas.

### A pergunta decisiva

Antes de manter a hierarquia, pergunte se a tarefa tem subequipes independentes ou se é um fluxo linear que parece uma árvore. Uma revisão de contrato com ramos jurídico e de engenharia é uma árvore real. Uma tarefa em que o passo dois precisa do passo um é um pipeline, e sequencial vence hierárquico nesse caso.

## Follow-ups

- **Level 3:** Quantos níveis o erro percorreu antes de a saída divergir da pergunta? Expected: um, porque o rótulo errado aconteceu no topo e cada nível abaixo o executou fielmente, razão pela qual o limite de profundidade é dois.
- **Level 3:** A resposta do canário e a resposta mesclada diferem. O que o gerente faz? Expected: para, registra ambas as respostas com proveniência e escala para um humano ou refaz a decomposição, nunca mescla as duas.
- **Level 4:** Como você detecta deriva de significado entre níveis? Expected: compare o resumo de cada nó com as saídas das folhas que ele cita e sinalize um resumo que muda a modalidade de uma afirmação, como não verificado virando falso.
- **Level 4:** O loop de reconciliação continua batendo no limite de passos. O que isso diz a você? Expected: o limite agora é um hiperparâmetro que esconde uma divergência, então ou a decomposição está errada ou a pergunta não tem resposta única, e o topo deve reportar a divergência.

## Wrong answers

- "Adicione um quarto nível para checar o terceiro." Mais níveis escondem mais erros da observabilidade, e a correção é menos níveis com proveniência.
- "Diga ao subgerente para checar duas vezes a tarefa que recebe." O subgerente não tinha acesso à pergunta original, e um worker canário é o mecanismo que lhe dá esse acesso.
- "Use um modelo maior para o gerente do topo." Um gerente maior ainda rederiva a estrutura a cada turno a partir do contexto, e o rótulo errado é uma deriva de contexto, não uma lacuna de capacidade.

## Taught in

A [lição de arquitetura hierárquica](../../../phases/16-multi-agent-and-swarms/06-hierarchical-architecture/) executa o caminho feliz contra o caminho mal rotulado e lista as proteções.
