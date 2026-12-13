---
id: concept-drift-blind-spot
title: A acurácia caiu e todo monitor de entrada seguiu verde
card: system-design
kind: debug
level: 3
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [system-design, debugging]
tags: [concept-drift, monitoring, label-delay, retraining]
minutes: 12
lessons: [phases/02-ml-fundamentals/20-model-monitoring-and-drift]
manuals: []
practice: []
cheatsheet: [ml-system-design, ml-evaluation-metrics]
related: [system-design/drift-monitoring-design, system-design/fraud-check-100ms]
updated: 2026-11-03
---

A acurácia de um modelo de pagamentos, medida conforme os rótulos chegam, caiu de 0.946 para entre 0.76 e 0.79. Os monitores de features e a distribuição de pontuações ficaram quietos o tempo todo. O time propõe rodar um retreino noturno no último trimestre de dados rotulados. O que aconteceu, por que os monitores perderam e a proposta está certa?

## Short answer

A relação entre entradas e rótulos mudou enquanto as entradas em si não mudaram, o que é concept drift. Monitores de entrada e de predição comparam distribuições de features e pontuações, então uma mudança na distribuição condicional dos rótulos é invisível para eles, e apenas o monitor de resultados consegue vê-la, após o atraso do rótulo. Retreinar hoje à noite no último trimestre é o passo errado: a maioria desses rótulos ainda descreve a relação antiga, então o modelo a reaprende; colete rótulos posteriores à mudança primeiro e depois retreine neles.

## Full answer

### Três tipos de drift

| Drift | O que muda | Qual monitor vê |
|---|---|---|
| Covariate | A distribuição de entrada | Monitores de entrada |
| Prior | A taxa de rótulos | Monitores de predição e de resultado |
| Concept | O rótulo dado a entrada | Apenas monitores de resultado |

Covariate drift desloca features e muitas vezes deixa a acurácia intacta. Prior drift move a taxa positiva. Concept drift muda qual resposta é certa para a mesma entrada, então nada antes do rótulo se move.

### O que a demo mostra

O fluxo da lição injeta os dois tipos. Durante o segmento de covariate o PSI e a estatística KS alertam no atributo de valor enquanto a acurácia fica entre 0.89 e 0.95. Durante o segmento de concept as entradas são idênticas à referência, ambos os monitores de entrada ficam nos valores limpos e a acurácia cai de 0.946 para a faixa de 0.76 a 0.79. O alerta de acurácia dispara 1000 eventos após a mudança, e o atraso do rótulo de 500 eventos responde por metade dessa defasagem.

### Por que a defasagem

O monitor de resultados sempre olha um atraso de rótulo para o passado, porque só consegue pontuar eventos cujo resultado já chegou. A regra de persistência, que exige janelas consecutivas de drift antes de um alerta, soma o restante. Ambas são deliberadas: sem elas a taxa de alertas fica inutilizável.

### Por que a proposta de retreino está errada

Retreinar responde a covariate drift em regiões com poucos dados. Concept drift precisa de rótulos posteriores à mudança. Um trimestre de rótulos em que a mudança aconteceu tarde na janela ensina sobretudo o conceito antigo. A sequência certa é: confirmar o ponto de mudança pelo monitor de resultados, reunir rótulos suficientes após ele, retreinar nesses dados, testar na fatia rotulada mais recente, implantar por shadow e canary e redefinir a janela de referência para os novos dados de treino.

### O que fazer hoje à noite

Roteie mais casos para revisão se o impacto de negócio for grande, como medida temporária enquanto chegam rótulos posteriores à mudança. Uma mudança de limiar é a ação da lição para prior drift. Para concept drift ela ajuda apenas quando a fronteira se moveu na mesma pontuação, e não restaura uma ordem de risco que mudou. Mantenha o modelo; substitua-o apenas com rótulos que descrevam a nova relação.

## Follow-ups

- **Level 3:** Qual sinal você poderia adicionar que reage antes dos rótulos? Expected: nenhum para concept drift puro; um proxy como o resultado de uma fila de revisão ou um rótulo parcial mais rápido é o único sinal anterior.
- **Level 3:** Como um estimador de desempenho que usa probabilidades preditas se comporta aqui? Expected: ele assume que a calibração ainda vale, então perde o concept drift; a lição observa que esses estimadores tratam covariate shift e não concept drift.
- **Level 4:** Como escolher quantos rótulos pós-mudança bastam? Expected: o bastante para testar o modelo retreinado em uma fatia recente separada com uma tolerância definida antes; o teste em rótulos recentes é o gate, não uma contagem.
- **Level 4:** Após o retreino, os alertas de entrada começam a disparar na referência limpa. Por quê? Expected: a janela de referência não foi redefinida para os novos dados de treino, então compara tráfego em produção com uma distribuição antiga.

## Wrong answers

- "Os monitores de features estão quebrados; nada mudou nas entradas." Eles funcionaram como projetado; as entradas não mudaram, os rótulos mudaram.
- "Retreine em tudo para que o modelo veja o padrão novo." Os rótulos antigos superam os novos em número e o modelo reaprende a relação antiga.
- "Encurte as janelas para pegar mais rápido." Janelas menores adicionam ruído e falsos alarmes; a defasagem aqui vem do atraso do rótulo, que janelas não removem.

## Taught in

A [lição de monitoramento de modelos e drift](../../../phases/02-ml-fundamentals/20-model-monitoring-and-drift/) executa o fluxo com covariate e concept drift injetados e mostra qual monitor reage a cada um.
