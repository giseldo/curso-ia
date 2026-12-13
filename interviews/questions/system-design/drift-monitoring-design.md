---
id: drift-monitoring-design
title: Projete o monitoramento de um modelo de risco
card: system-design
kind: design
level: 2
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [system-design]
tags: [monitoring, drift, psi, alerting]
minutes: 15
lessons: [phases/02-ml-fundamentals/20-model-monitoring-and-drift]
manuals: []
practice: []
cheatsheet: [ml-system-design, ml-evaluation-metrics]
related: [system-design/concept-drift-blind-spot, system-design/fraud-check-100ms]
updated: 2026-11-03
---

Um modelo de risco de pagamentos pontua toda transação. Os rótulos chegam semanas depois como chargebacks. Projete o monitoramento: o que você acompanha, como compara janelas, quais estatísticas calcula e como mantém a taxa de alertas baixa o suficiente para que as pessoas leiam os alertas.

## Short answer

Monitore quatro camadas: saúde do sistema, distribuições de entrada, distribuições de predição e resultados assim que os rótulos chegam. Compare uma janela de referência fixa com janelas atuais deslizantes, usando o Population Stability Index e a estatística KS de duas amostras para features numéricas e um teste qui-quadrado com V de Cramér para categóricas. Alerte apenas quando um p-valor corrigido e um tamanho de efeito passarem juntos e a condição persistir por janelas consecutivas, enviando avisos para um dashboard em vez de acionar uma pessoa.

## Full answer

### Quatro camadas

| Camada | Sinais | Disponível | Pergunta |
|---|---|---|---|
| Saúde do sistema | Latência p50 e p99, taxa de erro, throughput | Na hora | O serviço responde? |
| Entradas | Distribuições de features, taxas de ausência, esquema, novas categorias | Na hora | Os dados reais parecem com os de treino? |
| Predições | Distribuição de pontuações, taxa positiva, parcela de respostas padrão | Na hora | O modelo se comporta como antes? |
| Resultados | Acurácia, precisão, calibração, métrica de negócio | Após o atraso do rótulo | O modelo ainda está certo? |

Apenas a última camada mede corretude e ela chega tarde, então as três primeiras funcionam como aviso antecipado.

### Janelas

A referência é o conjunto de treino ou um período de produção verificado manualmente, fixo até o retreino. A janela atual são os últimos N eventos ou as últimas T horas, deslizando com passo menor que o tamanho da janela. Uma janela pequena reage rápido e classifica ruído como drift; uma janela grande é estável, porém tardia. Sazonalidade quebra janelas ingênuas, então a referência cobre um ciclo completo ou cada janela é comparada com o mesmo período de um ciclo anterior. A demo da lição usa janelas de 500 eventos que avançam de 250 em 250, com rótulos 500 eventos atrasados.

### Estatísticas

- PSI sobre dez faixas de decis da referência, com proporções limitadas a um valor mínimo para nenhuma faixa ficar vazia; faixas convencionais leem abaixo de 0.1 como estável e acima de 0.25 como mudança significativa, com a ressalva de que o PSI cresce com o número de faixas e encolhe com o tamanho da amostra.
- Estatística KS D como tamanho de efeito para features numéricas, com seu p-valor a partir do tamanho efetivo da amostra; com amostras grandes, o p-valor sozinho sinaliza diferenças irrelevantes.
- Qui-quadrado com V de Cramér para features categóricas, que também reage a uma categoria que aparece apenas na janela atual. Com poucos eventos em uma célula o p-valor não é confiável, então agrupe categorias raras em um único bin antes do teste.

### Política de alertas

Com 50 features verificadas a cada hora a um alfa de 0.05, cerca de 60 falsos alarmes por dia chegam quando nada mudou. Quatro regras mantêm a taxa útil: corrija para múltiplos testes, de modo que um alfa familiar de 0.01 em dois testes dê 0.005 cada; exija um tamanho de efeito; exija persistência por janelas consecutivas de drift, duas na demo; e separe avisos de dashboard de alertas enviados a uma pessoa.

### O que o retreino faz

Covariate drift com acurácia estável muitas vezes não pede ação. Covariate drift para regiões com poucos dados pede retreino em dados recentes. Prior drift pede recalibração ou novo limiar. Concept drift precisa de rótulos novos primeiro, porque retreinar em rótulos antigos ensina o conceito antigo de novo.

## Follow-ups

- **Level 2:** Por que fixar a janela de referência em vez de deslizá-la também? Expected: uma referência deslizante acompanha o drift e o esconde; a referência muda apenas no retreino.
- **Level 2:** Uma janela limpa mostra um p-valor qui-quadrado minúsculo. Por que é um aviso e não um alerta? Expected: o tamanho de efeito está abaixo do limiar, então a política registra um aviso; o p-valor sozinho não basta.
- **Level 3:** Os rótulos chegam 500 eventos atrasados. Como o monitor de resultados lida com isso? Expected: ele faz o join dos rótulos conforme chegam e calcula as métricas apenas na parte rotulada, sempre olhando essa distância para o passado.
- **Level 3:** Qual drift permanece invisível para todo esse design exceto na última camada? Expected: concept drift, em que as entradas não mudam e apenas os resultados revelam a nova relação.

## Wrong answers

- "Alerte em qualquer p-valor abaixo de 0.05." Com muitas features e checagens horárias isso gera dezenas de falsos alarmes por dia e as pessoas param de ler.
- "Acompanhe a acurácia; é a única métrica que importa." A acurácia chega após o atraso do rótulo; monitores de entrada e predição dão o aviso antecipado.
- "Retreine em agenda fixa e pule o monitoramento." Uma agenda fixa retreina quando nada mudou e espera quando algo mudou.

## Taught in

A [lição de monitoramento de modelos e drift](../../../phases/02-ml-fundamentals/20-model-monitoring-and-drift/) apresenta as quatro camadas, as janelas, as três estatísticas e a política de alertas.
