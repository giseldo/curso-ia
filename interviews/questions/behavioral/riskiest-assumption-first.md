---
id: riskiest-assumption-first
title: Escolha o primeiro experimento em um roadmap
card: behavioral
kind: design
level: 2
roles: [applied-ai-engineer, forward-deployed-ai-engineer, agentic-ai-engineer, ai-developer-relations-engineer]
rounds: [behavioral]
tags: [assumptions, risk, experiments, product-judgment]
minutes: 10
lessons: [phases/14-agent-engineering/49-map-assumptions-and-risk]
manuals: []
practice: []
cheatsheet: [product-discovery]
related: [behavioral/outcome-before-output, behavioral/smallest-slice-that-decides]
updated: 2026-11-03
---

Você entra em um time com um roadmap de um trimestre para um assistente que recomenda uma próxima ação a engenheiros de plantão. O roadmap lista funcionalidades em ordem de prioridade. Diga como você decide no que trabalhar na primeira semana, e por que pode não ser o primeiro item do roadmap.

## Short answer

Um roadmap esconde incerteza dentro de funcionalidades. Eu reescrevo as funcionalidades como premissas falseáveis sobre valor, usabilidade, exequibilidade, viabilidade e segurança, depois pontuo cada uma em impacto, incerteza e irreversibilidade. A primeira semana vai para o teste decisivo mais barato do maior risco em aberto, que muitas vezes não é o item do topo do roadmap.

## Full answer

### Funcionalidades são apostas

O assistente só se paga se várias condições valerem: o contexto do alerta contém informação suficiente para nomear um serviço, engenheiros confiam em uma recomendação que não derivaram, o tempo de resposta importa operacionalmente, os dados são acessíveis sem autoridade insegura e o fluxo acontece com frequência suficiente para justificar manutenção. Nenhuma dessas é tarefa de implementação. São condições para que valha a pena construir.

### Cinco classes

| Classe | Pergunta |
|---|---|
| Valor | O resultado vai importar o bastante? |
| Usabilidade | O usuário consegue entender e agir sobre ele? |
| Exequibilidade | O sistema consegue produzi-lo com os dados e limites disponíveis? |
| Viabilidade | A organização consegue sustentar custo, posse e operação? |
| Segurança | Ele pode falhar sem uma consequência inaceitável? |

Uma premissa precisa ser escrita de modo que possa ser falsa. "A funcionalidade é útil" não pode ser testada. "Oito de dez engenheiros de plantão nomeiam o serviço correto mais rápido com o resultado somente leitura" pode.

### Risco são três números, não um

A lição pontua impacto, incerteza e irreversibilidade separadamente, cada um de um a cinco, multiplica impacto por incerteza e soma irreversibilidade. A fórmula não é sagrada. O papel dela é forçar o time a dizer por que uma incógnita precisa ser resolvida antes de outra. Escolhas irreversíveis e de alta consequência exigem evidência mais cedo: um replay somente leitura pode preceder uma integração em produção, e uma recomendação aprovada por humano pode preceder uma ação automática.

### Um experimento, não um ritual de confirmação

Um teste útil tem uma afirmação que pode ser falsa, uma amostra realista, um resultado observável, um limiar decidido antes do resultado e uma próxima decisão para evidência de aprovação, reprovação e ambiguidade. Uma demo que só mostra que o time sabe construir a ideia não é um teste.

## Follow-ups

- **Level 2:** A premissa de maior risco é testada e se sustenta. O que muda? Expected: ela passa de aberta para testada com sua evidência anexada, e o próximo experimento mira o próximo maior risco em aberto.
- **Level 2:** Qual classe de premissa listas de funcionalidades mais omitem? Expected: segurança, a questão de saber se a funcionalidade pode falhar sem consequência inaceitável.
- **Level 3:** O dono do roadmap diz que o ranqueamento já reflete risco. Como você verifica? Expected: compare o ranqueamento de risco com a ordem do roadmap e explique cada divergência; onde diferirem, um deles está errado sobre a evidência.
- **Level 3:** Escreva um limiar que pararia a construção. Expected: por exemplo, menos que uma parcela declarada dos engenheiros no replay confia na recomendação somente leitura o bastante para agir sobre ela.

## Wrong answers

- "Construa o primeiro item do roadmap; a ordem foi combinada." Acordo sobre a ordem não é evidência de que a premissa mais arriscada se sustenta.
- "Entregue algo pequeno e veja o que acontece." Uma entrega pequena sem afirmação, limiar e próxima decisão não ensina nada.
- "Risco é só a probabilidade de falhar." Impacto e irreversibilidade mudam a ordem mesmo quando a probabilidade é a mesma.

## Taught in

A [lição de mapa de premissas](../../../phases/14-agent-engineering/49-map-assumptions-and-risk/) traz as cinco classes, as três dimensões de risco e o formato de um experimento decisivo.
