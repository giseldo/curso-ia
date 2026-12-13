---
id: decision-brief-after-setback
title: Comunique ao decisor após um revés
card: behavioral
kind: design
level: 3
roles: [forward-deployed-ai-engineer, applied-ai-engineer, ai-developer-relations-engineer, agentic-ai-engineer]
rounds: [behavioral, customer]
tags: [decision-brief, setback, authority, tradeoffs]
minutes: 12
lessons: [phases/14-agent-engineering/54-build-the-feedback-ratchet]
manuals: []
practice: []
cheatsheet: [decision-briefing-tools, product-discovery]
related: [behavioral/prototype-became-production, behavioral/feedback-ratchet-owner]
updated: 2026-11-03
---

Conte sobre um projeto em que a evidência foi contra o seu plano. O que você fez dentro da sua própria autoridade, e como apresentou a situação para a pessoa que precisava decidir?

## Short answer

Eu separo o que observei do que foi relatado e do que inferi, nomeio o revés e a evidência que mudou meu entendimento, e avanço o trabalho reversível que tenho permissão para fazer enquanto a decisão bloqueada espera. Depois escrevo um resumo curto para o dono da decisão: o problema do usuário e a nova evidência, pelo menos duas opções incluindo uma opção manual mais barata ou de não construir quando for crível, os tradeoffs em qualidade, esforço, custo e risco, minha recomendação com a incerteza restante e a decisão necessária com dono e data.

## Full answer

### Estabeleça o que aconteceu

Um revés é uma premissa que falhou, um resultado inutilizável, um custo inesperado ou uma entrega atrasada. Eu registro o usuário, a tarefa, o fluxo atual e o resultado desejado, e vinculo uma observação consentida, um registro anonimizado ou um trace reproduzível. Observações simuladas ficam rotuladas como simuladas. Não invento entrevistas, aprovações ou adoção.

### Avance dentro da minha autoridade

Listo as incógnitas e escolho a ação reversível mais barata que resolve a mais consequente. Declaro o que posso decidir, o que um acordo existente delimita e o que precisa de autorização. Preparar uma repetição offline anonimizada enquanto aguardo permissão para usar dados de clientes é iniciativa. Ampliar meu próprio acesso não é.

### O resumo de decisão

O resumo é para alguém que não precisa do detalhe de implementação:

- o problema do usuário e a evidência que mudou o plano;
- pelo menos duas opções, com uma opção manual mais barata ou de não construir quando for crível;
- os tradeoffs em qualidade, design de interação, esforço, custo operacional e risco;
- minha recomendação, a incerteza restante e a decisão necessária;
- o dono da decisão, os stakeholders afetados e a data em que a decisão é necessária.

Peço a um colega para representar um stakeholder afetado e contestar um tradeoff, e registro se a objeção muda a recomendação. Simulação de papéis fica rotulada; ela não substitui o acordo do stakeholder real.

### Feche o ciclo

Recomendo continuar, mudar ou parar contra critérios declarados antes. Se a evidência for inconclusiva, nomeio a observação faltante e o próximo teste delimitado. A resposta do dono da decisão entra no registro, ou fica pendente se nenhuma foi dada. Tempo de revisão e correção humana contam como parte do fluxo: uma resposta mais rápida do modelo ainda pode deixar a tarefa inteira mais lenta ou mais difícil de confiar.

## Follow-ups

- **Level 3:** Por que incluir uma opção de não construir sempre que for crível? Expected: estreitar o fluxo ou manter uma etapa manual pode ser a decisão melhor; sem essa opção o resumo só pede permissão para continuar.
- **Level 3:** O que vai ao lado de cada número na comparação de resultados? Expected: as contagens de amostra, as exclusões e os links de evidência, com a mesma definição de métrica e janelas comparáveis para baseline e acompanhamento.
- **Level 4:** Um passo a passo simulado passou em todas as etapas. Que afirmação você pode fazer? Expected: apenas uma afirmação delimitada de aprendizado; comportamento não observado de usuários reais continua como lacuna nomeada com a próxima observação necessária para fechá-la.
- **Level 4:** Como transformar o revés em mudança na forma como o time entrega? Expected: escolha uma melhoria de processo com dono e data de revisão, depois mantenha, revise ou aposente com base em evidência.

## Wrong answers

- "Espere pela decisão antes de fazer qualquer coisa." Trabalho reversível e autorizado pode avançar; apenas a decisão bloqueada espera.
- "Apresente apenas a recomendação para manter simples." O dono precisa das opções e dos tradeoffs para tomar uma decisão em vez de apenas aprovar uma conclusão.
- "Reporte o ganho medido e deixe de fora o tempo de revisão." A tarefa completa inclui revisão e correção humana; um modelo mais rápido ainda pode deixar a tarefa mais lenta.

## Taught in

A [lição da catraca de feedback](../../../phases/14-agent-engineering/54-build-the-feedback-ratchet/) traz o resumo de decisão, a regra de autoridade e a rubrica de aceitação.
