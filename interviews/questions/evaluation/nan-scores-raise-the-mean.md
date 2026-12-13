---
id: nan-scores-raise-the-mean
title: O juiz falhou no parse e a média subiu
card: evaluation
kind: debug
level: 3
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [debugging, design-review]
tags: [llm-as-judge, parse-failure, nan, aggregation]
minutes: 8
lessons: [phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/mean-hides-the-tail]
updated: 2026-11-03
---

Seu juiz retorna um objeto JSON com uma pontuação para cada caso. O pipeline faz o parse, e a fidelidade média subiu de uma semana para a outra sem nenhuma mudança no produto. Os logs mostram que a saída do juiz falhou no parse em uma fração cada vez maior de casos. Explique a alta e corrija o pipeline.

## Short answer

Uma falha de parse vira uma nota ausente, e o agregado descarta notas ausentes em silêncio. Os casos que falham no parse costumam ser as piores saídas, então descartá-los eleva a média. Capture a falha explicitamente, registre-a como um desfecho próprio, conte-a contra a pontuação ou relate-a ao lado da média, e dispare alerta quando a parcela de falhas crescer.

## Full answer

### O mecanismo

JSON inválido vindo do juiz vira um valor não numérico. Uma média sobre uma coluna com esses valores os exclui. A lição aponta isso como a segunda falha silenciosa de um juiz e exige que o parse falhe de forma explícita com seu próprio status.

### Por que a exclusão é enviesada

O juiz quebra o formato com mais frequência em saídas longas, estranhas ou recusadas. Essas também são as saídas de nota baixa. Logo, a exclusão remove a base da distribuição, e a média sobe por um motivo que não tem nada a ver com qualidade.

### A correção

1. Envolva o parse em uma verificação explícita e dê a cada caso um status: scored, parse failed, judge error.
2. Relate a taxa de sucesso no parse em toda execução. Uma parcela crescente de falhas reprova a execução.
3. Publique a média de duas formas: com falhas contadas como zero e com falhas excluídas. Se as duas diferirem muito, as falhas não são aleatórias.
4. Permita uma nova tentativa com um prompt de reparo, registre que houve retry e limite as tentativas.
5. Armazene o texto bruto do juiz para que um revisor possa ler o que quebrou.

### Verifique o diagnóstico

Recalcule a média da semana passada com as falhas contadas como zero. Se a alta desaparecer, você encontrou a causa.

## Follow-ups

- **Level 3:** Por que os casos que falharam não são uma amostra aleatória? Expected: o juiz quebra o formato principalmente em saídas longas, estranhas ou recusadas, que também são as de menor pontuação.
- **Level 3:** Você pontua um parse que falhou como zero ou deixa de fora? Expected: ambos, junto com a parcela parseada; um portão deve tratar uma parcela crescente de falhas como execução reprovada.
- **Level 4:** Como desenhar a saída do juiz para que isso nunca mais aconteça em silêncio? Expected: um esquema estrito, um validador que rejeita qualquer outra coisa, um campo de status por caso e uma métrica de falha de parse no nível da execução com alerta.

## Wrong answers

- "A média subiu, então a qualidade subiu." Nada no produto mudou; o denominador mudou.
- "Tente novamente até fazer o parse." Novas tentativas sem registro escondem a falha e podem mudar a pontuação; registre cada retry e limite-os.
- "Exclua as falhas, são bugs do juiz." A exclusão tem viés para saídas ruins; o número do produto está errado qualquer que seja a causa.

## Taught in

A [lição de frameworks de avaliação de LLMs](../../../phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks/) lista falhas de parse de JSON como uma falha silenciosa de juiz e exige um modo de falha explícito.
