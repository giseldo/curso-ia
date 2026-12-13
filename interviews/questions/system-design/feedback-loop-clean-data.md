---
id: feedback-loop-clean-data
title: Mantenha dados limpos quando o modelo muda o futuro
card: system-design
kind: design
level: 4
roles: [applied-ai-engineer, ai-data-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, design-review]
tags: [feedback-loop, holdout, logging, point-in-time]
minutes: 15
lessons: [phases/02-ml-fundamentals/19-ml-system-design, phases/02-ml-fundamentals/21-feature-stores-and-training-serving-skew]
manuals: []
practice: []
cheatsheet: [ml-system-design, feature-engineering]
related: [system-design/churn-model-system, system-design/fraud-check-100ms, system-design/feature-store-design]
updated: 2026-11-03
---

Três sistemas retreinam mensalmente em seus próprios dados de produção: um modelo de churn que envia ofertas de retenção, um modelo de fraude que bloqueia pagamentos e um modelo de ranqueamento que ordena um feed. Cada um fica um pouco pior após cada retreino. Explique a causa compartilhada, projete a camada de dados que evita isso e diga o que cada linha de treino precisa carregar para a correção funcionar.

## Short answer

As decisões de cada modelo mudam os dados que treinam sua próxima versão, o que é um ciclo de feedback. Ofertas retêm usuários que teriam cancelado, então usuários de alto risco parecem fiéis; pagamentos bloqueados nunca geram chargeback, então a fraude some da região bloqueada; o feed mostra apenas seus itens de topo, então só eles recebem cliques. A correção é manter dados que o modelo não influenciou: um holdout aleatório que nunca recebe a intervenção, uma pequena parcela de decisões aleatórias e um log que guarda pontuação e decisão em cada linha, conectado às features no instante da decisão para que o treino separe dados influenciados de dados limpos.

## Full answer

### Três formas do mesmo ciclo

| Sistema | Como a decisão esconde o rótulo | O que o retreino aprende |
|---|---|---|
| Ofertas de churn | Ofertas retêm alguns usuários em risco | As features deles não preveem churn |
| Bloqueios de fraude | Um pagamento bloqueado não tem resultado | A região bloqueada parece segura |
| Ranqueamento de feed | Apenas itens exibidos podem ser clicados | Os itens de topo atuais são os únicos bons |

O ciclo é listado entre as principais fontes de dívida técnica em sistemas de ML em produção porque é silencioso: todo retreino parece bem em seus próprios dados separados, que também estão influenciados.

### A camada de dados

1. Um grupo holdout aleatório que nunca recebe a intervenção. Seus resultados são a estimativa limpa da taxa base e os rótulos limpos para o treino.
2. Uma pequena parcela de decisões aleatórias no tráfego em produção, por exemplo pagamentos não bloqueados ou itens exibidos fora de ordem, para que as regiões bloqueada e não exibida continuem produzindo rótulos. A parcela é dimensionada como a menor que mantém rótulos suficientes dessas regiões.
3. Registro da pontuação, da decisão e da atribuição em cada linha no momento em que a escolha ocorre.
4. Features conectadas no instante da decisão, com a regra point-in-time da feature store, para que as entradas de uma linha sejam o que o modelo viu e não um snapshot posterior que já reflete o resultado.

### O que uma linha de treino carrega

A entidade e o instante da decisão, as features naquele instante, a pontuação do modelo, a decisão tomada, o grupo a que pertenceu, o rótulo e o instante do rótulo. Com esses campos o treino pode selecionar linhas limpas, ponderar linhas influenciadas ou modelar a decisão como feature. Sem a decisão e o grupo, linhas influenciadas e limpas ficam indistinguíveis e o ciclo fica invisível.

### Por que a feature store faz parte disso

Um join ingênuo pela entidade devolve o snapshot mais novo de feature para todo rótulo, o que copia o resultado para a entrada. O mesmo erro dentro de um ciclo de feedback é pior: o snapshot mais novo também reflete a intervenção. O join as-of com TTL faz cada linha descrever o momento da decisão, e a verificação do timestamp de criação impede que um backfill leia dados que chegaram depois.

### Medindo a correção

O holdout fornece a métrica de negócio: o resultado no grupo tratado contra o grupo holdout. Ele também fornece o teste de retreino: avalie o novo modelo apenas em linhas do holdout, para que a pontuação não seja inflada pelas próprias decisões do modelo. Um modelo que melhora em dados influenciados e não no holdout aprendeu o ciclo.

## Follow-ups

- **Level 3:** Por que apenas uma divisão temporal não basta aqui? Expected: o período recente também foi influenciado pelo modelo em produção; a ordenação temporal evita vazamento do futuro, mas não viés de intervenção.
- **Level 4:** A parcela aleatória sem bloqueio custa fraude real. Como você defende isso? Expected: como o preço de rótulos limpos frente ao custo de um modelo que deriva às cegas; dimensione no mínimo que mantém exemplos rotulados suficientes de fraude da região bloqueada.
- **Level 4:** Como o ciclo de exposição em ranqueamento difere dos outros dois? Expected: o rótulo nunca é coletado em vez de ficar oculto; exposição aleatória de itens mais baixos é a única forma de aprender sua taxa de clique.
- **Level 4:** Um retreino avaliado no holdout fica pior que no conjunto completo. Em qual número você confia? Expected: no holdout; o conjunto completo recompensa o modelo por concordar com suas próprias decisões passadas.

## Wrong answers

- "Mais dados de treino corrigem um modelo em deriva." Os dados novos estão influenciados; mais deles consolida o ciclo.
- "Uma divisão aleatória de treino e teste mostra o desempenho real." Ambas as metades estão influenciadas; apenas um holdout que nunca viu a intervenção é limpo.
- "Registre a decisão depois a partir da tabela de resultados." A decisão e a atribuição precisam ser gravadas no momento da decisão, com as features daquele momento, ou o join vaza o resultado.

## Taught in

A [lição de design de sistemas de ML](../../../phases/02-ml-fundamentals/19-ml-system-design/) nomeia os três ciclos de feedback e a correção compartilhada, e a [lição de feature store](../../../phases/02-ml-fundamentals/21-feature-stores-and-training-serving-skew/) traz o join as-of que mantém cada linha de treino no instante da decisão.
