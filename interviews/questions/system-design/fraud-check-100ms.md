---
id: fraud-check-100ms
title: Verificação de fraude em pagamentos em 100 ms
card: system-design
kind: design
level: 3
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design]
tags: [fraud, online-inference, latency, label-delay, feedback-loop]
minutes: 20
lessons: [phases/02-ml-fundamentals/19-ml-system-design, phases/02-ml-fundamentals/20-model-monitoring-and-drift]
manuals: []
practice: []
cheatsheet: [ml-system-design]
related: [system-design/batch-vs-online-serving-choice, system-design/drift-monitoring-design, system-design/feedback-loop-clean-data]
updated: 2026-11-03
---

Um serviço de pagamentos precisa aprovar, revisar ou bloquear cada pagamento dentro de 100 ms, com pico de 400 req/s. Rótulos de fraude chegam como chargebacks semanas depois. Projete o sistema: a tarefa, o modo de serving e seu dimensionamento, o plano de dados e rótulos, o rollout, os padrões em falha e as duas coisas que vão quebrá-lo silenciosamente após o lançamento.

## Short answer

A tarefa é classificação binária de probabilidade de fraude com dois limiares que dividem a pontuação em aprovar, revisar e bloquear, servida online porque a decisão precisa dos dados da requisição. A 400 requisições por segundo e 50 ms por requisição cerca de 20 requisições estão em voo a qualquer instante, então o serviço é pequeno, e o orçamento deixa espaço para busca de features mais o modelo. Rótulos de chargeback chegam semanas após o pagamento, então o treino usa split temporal e features que existem no momento do pagamento, e o rollout vai de shadow para canary em uma pequena parcela, com a regra heurística como padrão em timeout. As duas falhas silenciosas são o ciclo de feedback, em que pagamentos bloqueados nunca recebem rótulo, e o concept drift, em que a mesma cesta muda seu risco de fraude e apenas monitores de resultado veem.

## Full answer

### Tarefa e decisão

| Pergunta | Resposta |
|---|---|
| Predição, por entidade | Probabilidade de que este pagamento seja fraude |
| Decisão | Aprovar, enviar para revisão ou bloquear, dentro de 100 ms |
| Quando, com quais dados | Na requisição, com o pagamento, histórico do cartão e dispositivo |
| Sucesso | Perdas por fraude menores com a taxa de aprovação como guardrail |

### Serving e dimensionamento

Batch não serve aqui: o limite de defasagem é zero porque o pagamento não existia um minuto atrás. Inferência online busca features e roda o modelo dentro do orçamento. A lei de Little dimensiona: throughput vezes latência é o número em progresso, então 400 requisições por segundo a 50 ms cada dá 20 requisições em voo, muito abaixo do que duas réplicas atendem. O p99, não a média, precisa ficar abaixo do orçamento; um p99 de 100 ms significa que 99 de 100 requisições terminam no prazo.

### Dados e rótulos

Chargebacks chegam semanas após o pagamento, então o resultado do tráfego recente é desconhecido. Treine em um split temporal com o período rotulado mais recente separado. Toda feature precisa existir no momento do pagamento; qualquer dado gravado após o resultado, como uma flag de disputa, vaza o rótulo.

### Rollout

Shadow: pontue pagamentos em produção e registre em log, nunca aja; compare latência, taxa de erro e distribuição de pontuações com a regra atual. Canary: aja em uma parcela pequena, em geral 1 a 5 por cento, amplie em etapas, faça rollback por configuração quando um guardrail se mover. Depois meça perdas contra um holdout.

### Padrões em falha

- Modelo dá timeout: aplique o baseline heurístico que o time já usa.
- Uma feature está ausente ou fora de faixa: use seu padrão documentado e registre em log.
- Um cartão novo sem histórico: a regra ou a média da população.
- A distribuição de pontuações muda bruscamente: pause bloqueios automáticos e acione uma pessoa.

### As duas falhas silenciosas

1. O ciclo de feedback. Um pagamento bloqueado nunca gera chargeback, então o modelo retreinado vê menos exemplos de fraude da região que bloqueia e aos poucos aprende que aquela região é segura. Dê a uma pequena parcela aleatória de pagamentos uma decisão de não bloqueio e registre pontuação e ação em cada linha, para que o treino futuro diferencie dados influenciados de dados limpos.
2. Concept drift. Fraudadores mudam de tática, e pagamentos que eram seguros passam a dar chargeback. As entradas parecem iguais, então monitores de entrada ficam quietos; apenas o monitor de resultados vê, e só após o atraso do rótulo. Prior drift, como a taxa de fraude dobrar durante um ataque, aparece mais cedo no monitor de predições como uma taxa positiva em movimento.

### Monitoramento

Saúde do sistema na hora, entradas e predições na hora, resultados conectados conforme chargebacks chegam e calculados apenas na parte rotulada. Política de alertas com tamanhos de efeito, alfa corrigido e persistência, para que a pessoa de plantão leia os alertas.

## Follow-ups

- **Level 3:** Por que um split temporal importa mais aqui que um split aleatório? Expected: um split aleatório vaza táticas futuras para o treino e superestima o desempenho na fraude do mês seguinte.
- **Level 3:** A fila de revisão cresce após o lançamento. Qual guardrail pegou isso e o que você ajusta? Expected: o guardrail de taxa de revisão; mova o limiar de revisão, não o modelo.
- **Level 4:** A parcela aleatória sem bloqueio custa perdas reais de fraude. Como você a dimensiona? Expected: como a menor parcela que mantém exemplos rotulados suficientes de fraude da região bloqueada para retreinar; precifique como o custo de dados limpos contra o custo de um modelo que deriva às cegas.
- **Level 4:** Retreinar nos rótulos do último trimestre após uma mudança de tática piora o modelo. Por quê? Expected: concept drift; a maioria dos rótulos ainda descreve a relação antiga, então rótulos novos precisam ser coletados antes que o retreino ajude.

## Wrong answers

- "Pré-calcule pontuações de fraude toda noite para cada cartão." O pagamento não existia ontem à noite; a decisão precisa de dados do momento da requisição.
- "Retreine semanalmente em todos os pagamentos bloqueados e aprovados." Pagamentos bloqueados não têm resultado, então o conjunto de treino deriva para as próprias decisões do modelo.
- "Acompanhe drift de features e você verá os fraudadores mudarem." Concept drift deixa as entradas inalteradas; apenas os resultados o mostram.

## Taught in

A [lição de design de sistemas de ML](../../../phases/02-ml-fundamentals/19-ml-system-design/) traz o orçamento de latência, a lei de Little, os estágios de rollout e o ciclo de feedback, e a [lição de monitoramento de modelos e drift](../../../phases/02-ml-fundamentals/20-model-monitoring-and-drift/) explica os tipos de drift e o atraso do rótulo.
