---
id: feature-store-design
title: Projete uma feature store que mantém o treino honesto
card: system-design
kind: design
level: 2
roles: [ai-data-engineer, applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design]
tags: [feature-store, point-in-time-join, training-serving-skew, ttl]
minutes: 15
lessons: [phases/02-ml-fundamentals/21-feature-stores-and-training-serving-skew]
manuals: []
practice: []
cheatsheet: [feature-engineering, ml-system-design]
related: [system-design/skew-triage, system-design/feedback-loop-clean-data]
updated: 2026-11-03
---

Projete a camada de features para um modelo de churn. O treino precisa do valor de cada feature para milhões de pares de usuário e instante. O serving precisa do valor mais recente para um usuário em poucos milissegundos. Nomeie as partes, explique como uma linha de treino recebe suas features e mostre com os números da lição o que dá errado sem o join certo.

## Short answer

Um registro único guarda cada definição de feature com sua entidade, janela, padrão, TTL e versão, e ambos os caminhos calculam a partir dele. Um store offline guarda o histórico completo com timestamps de evento para treino e backfills; um job de materialização copia o valor mais recente por entidade para um store online chave-valor com TTL. Uma linha de treino pega a linha de feature mais recente no instante do rótulo ou antes dele, dentro do TTL. Sem esse join point-in-time a demo da lição parece melhor offline, 0.948 contra 0.893, e pior em dados novos, 0.763 contra 0.876, porque o snapshot mais novo vaza a resposta.

## Full answer

### As partes

| Parte | Papel |
|---|---|
| Registro | Uma definição por feature: entidade, fonte, transformação, janela, padrão, TTL, dono, versão |
| Store offline | Histórico completo com timestamps de evento, lido por treino e backfills |
| Join point-in-time | Pareia cada rótulo com a linha mais recente até o instante do rótulo, descartada se passar do TTL |
| Materialização | Copia os valores mais recentes do offline para o online |
| Store online | Valor mais recente por entidade, lido em milissegundos, recusa linhas além do TTL |
| Verificação de skew | Compara features servidas registradas com o caminho de treino para a mesma entidade e instante |

### Dois leitores, uma definição

O treino pergunta "qual era o valor para cada um de milhões de pares de entidade e instante". O serving pergunta "qual é o valor para esta entidade agora". Ambos leem a mesma definição do registro; nenhum serviço mantém uma cópia privada da transformação. Uma mudança cria uma nova versão, e modelos antigos fixam a versão em que foram treinados.

### O join

1. Encontre as linhas de feature da mesma entidade.
2. Mantenha as linhas cujo timestamp de evento está no instante do rótulo ou antes dele.
3. Pegue a mais recente dessas.
4. Descarte-a se o instante do rótulo menos o instante do evento exceder o TTL.

Um join ingênuo apenas pela entidade devolve a linha mais nova para todo rótulo. Para um rótulo de churn, o snapshot mais novo já conta os dias parados após o dia do rótulo, então a feature contém a resposta. A demo ajusta uma regra nos dois conjuntos de treino e testa em rótulos posteriores: o join ingênuo pontua 0.948 offline e 0.763 em dados novos, o join point-in-time pontua 0.893 offline e 0.876 em dados novos, e a feature vazada moveu o limiar de 19 para 53 dias ociosos.

### TTL e padrões

Com um TTL de 10 dias, uma leitura cinco dias após o último snapshot o devolve, e uma leitura 20 dias depois devolve os padrões porque a linha está velha demais. O padrão vive no registro para que ambos os caminhos preencham um valor ausente do mesmo jeito.

### Backfills e created time

Uma feature nova não tem histórico, então um backfill roda a definição em cada data passada e lê apenas eventos até aquela data. Um backfill rodado hoje ainda pode ler dados que chegaram tarde, então um join rigoroso também verifica o timestamp de criação.

### A verificação de skew

Registre em log uma amostra de features servidas e compare cada valor com o caminho de treino para a mesma entidade e instante. Reporte a taxa de divergência e a diferença absoluta média por feature, e sinalize uma feature acima de 1 por cento de divergência. Três comparações separam as causas: leitura do store contra join de treino para o sistema inteiro, cálculo fresco contra join de treino para defasagem, e um segundo caminho de código contra cálculo fresco para diferenças de código.

## Follow-ups

- **Level 2:** Por que o modelo com vazamento parece melhor offline? Expected: a feature contém o resultado, então o split offline a recompensa; em dados novos a informação não está lá.
- **Level 2:** O que o TTL faz no join, e em relação a qual instante? Expected: descarta uma linha de feature velha demais para o rótulo; a idade é medida a partir de cada instante do rótulo, não do instante da consulta.
- **Level 3:** Dois times calculam a mesma feature em dois serviços. Qual causa de skew é essa e como o registro a remove? Expected: dois caminhos de código; ambos os serviços chamam a definição do registro em vez da própria cópia.
- **Level 3:** Features mais frescas no serving acabam piorando o modelo. Por quê? Expected: o modelo treinou em snapshots semanais, então valores com até seis dias de idade foram o que ele aprendeu; skew de atualidade funciona nos dois sentidos.

## Wrong answers

- "Faça join dos rótulos com a tabela de features pelo id do usuário." Isso devolve o valor mais novo e copia o resultado para a entrada.
- "Features mais frescas são sempre melhores no serving." O modelo aprendeu a atualidade dos dados de treino; uma idade diferente é skew.
- "Snapshots diários eliminam o problema." Snapshots diários reduzem defasagem, mas o join ainda precisa da regra as-of e do TTL.

## Taught in

A [lição de feature store](../../../phases/02-ml-fundamentals/21-feature-stores-and-training-serving-skew/) constrói o registro, o join point-in-time, o store online e a verificação de skew, e mede o join ingênuo contra o correto.
