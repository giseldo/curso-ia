---
id: judge-upgrade-moved-every-score
title: Toda métrica mudou e o produto não
card: evaluation
kind: debug
level: 2
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [debugging, design-review]
tags: [llm-as-judge, drift, versioning, baseline]
minutes: 7
lessons: [phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/judge-calibration-before-trust]
updated: 2026-11-03
---

Da noite para o dia, toda métrica no painel de avaliação mudou vários pontos, subindo em alguns critérios e caindo em outros, sem mudança de prompt e sem mudança de modelo no produto. A última alteração mesclada trocou o juiz para a versão mais nova do seu modelo. O que aconteceu e como uma mudança dessas deve ser feita?

## Short answer

O juiz faz parte da medição, então uma nova versão do juiz muda todas as métricas de uma vez enquanto o produto permanece igual. Congele o modelo e a versão do juiz no pipeline. Quando atualizar, rode o juiz antigo e o novo na mesma baseline em paralelo, calibre o novo juiz contra o conjunto rotulado por humanos e redefina a baseline antes de comparar qualquer coisa nova.

## Full answer

### Por que tudo mudou

A nota de um juiz é função da saída e do próprio juiz. Troque o juiz e toda pontuação armazenada fica em outra unidade. A lição lista o drift de versão do juiz como uma das três falhas silenciosas e pede para sinalizar qualquer pipeline em que uma atualização de juiz entre sem uma eval de baseline em paralelo.

### O protocolo de atualização

1. Fixe o modelo e a versão do juiz, e registre ambos em cada execução.
2. Antes de trocar, pontue um conjunto de baseline congelado com o juiz antigo e o novo.
3. Calibre o novo juiz: correlação de Spearman com o conjunto rotulado manualmente de 0.7 ou mais.
4. Se o novo juiz calibrar melhor, adote-o e repontue as baselines armazenadas para que histórico e novas execuções compartilhem o mesmo juiz.
5. Marque a troca em todos os gráficos.

### Outras coisas que movem todas as notas

Uma edição no conjunto de eval sem tag de versão. Uma mudança na forma de contar pontuações ausentes. Uma execução que descartou algumas tarefas. Marque o dataset com cada alteração e registre a contagem de tarefas.

## Follow-ups

- **Level 2:** O que mais pode mover todas as notas sem mudança no produto? Expected: uma edição no conjunto de eval sem tag de versão, ou uma mudança em como pontuações ausentes são contadas.
- **Level 2:** Como diferenciar uma troca de juiz de uma regressão do produto na próxima vez? Expected: os metadados da execução registram o modelo e a versão do juiz, então um diff dos metadados responde isso.
- **Level 3:** O novo juiz tem melhor correlação com os rótulos humanos. Você o adota? Expected: sim, mas repontue a baseline armazenada com ele primeiro para que números antigos e novos compartilhem o mesmo juiz.
- **Level 3:** Você precisa manter uma linha de tendência contínua através da troca. Como? Expected: pontue um conjunto fixo congelado com ambos os juizes, publique o deslocamento por critério e marque a troca no gráfico.

## Wrong answers

- "Juiz mais novo, notas maiores, pode lançar." O produto não mudou; o número mudou. Uma troca de juiz exige uma baseline em paralelo.
- "Acompanhe automaticamente a versão mais nova do juiz." Atualizações automáticas tornam toda linha de tendência sem sentido; fixe a versão.
- "Uma versão menor não precisa de recalibração." Qualquer mudança de versão pode alterar as pontuações; rode a correlação novamente.

## Taught in

A [lição de frameworks de avaliação de LLMs](../../../phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks/) aponta o drift entre versões de juiz e exige uma execução lado a lado em uma baseline congelada antes que qualquer atualização entre.
