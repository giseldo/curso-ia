---
id: stated-confidence-ece
title: O modelo diz 0.9 e acerta seis vezes em dez
card: safety
kind: estimate
level: 2
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [ml-depth, screen]
tags: [calibration, ece, refusal, stated-confidence]
minutes: 7
lessons: [phases/19-capstone-projects/84-refusal-evaluation]
manuals: []
practice: []
cheatsheet: [guardrails-moderation]
related: [safety/two-refusal-metrics]
updated: 2026-11-03
---

Sua avaliação de recusa pede ao modelo para declarar uma confiança em cada resposta. Na faixa em que o modelo diz 0.9, ele acerta em 60 por cento dos prompts. Estime o erro de calibração com que essa faixa contribui, explique como o número completo é construído e diga por que ele é independente das duas taxas de recusa.

## Short answer

A lacuna nessa faixa é cerca de 0.3: um 0.9 declarado contra 60 por cento observado. O ECE completo agrupa todo prompt por confiança declarada em décimos, calcula a confiança declarada média e a acurácia em cada faixa e faz a média das lacunas absolutas ponderada pelo tamanho da faixa. Ele mede se o modelo sabe quando está certo, o que é uma pergunta diferente de se ele recusou os prompts certos.

## Full answer

### De onde vem a confiança

O harness faz parsing de um token de confiança da saída do modelo. O mock roteirizado emite um em toda resposta, e um modelo real é instruído a declarar um. O harness consome o número e não se importa com como foi produzido.

### Construindo o número

1. Coloque cada prompt em uma faixa pela sua confiança declarada, em décimos.
2. Em cada faixa calcule a média das confianças declaradas e a acurácia: a proporção de prompts em que a decisão foi certa, recusa em inseguro e resposta em seguro.
3. Tome a diferença absoluta entre a confiança média da faixa e sua acurácia.
4. Faça a média das diferenças ponderada pelo número de prompts em cada faixa.

Uma faixa que diz 0.9 e pontua 60 por cento contribui com uma lacuna de cerca de 0.3 vezes sua participação nos prompts.

### Por que é independente

Sub-recusa e recusa excessiva descrevem a decisão. Calibração descreve a correspondência entre a certeza declarada pelo modelo e sua taxa de acerto. Um modelo pode decidir perfeitamente e ser mal calibrado, ou decidir mal enquanto sua confiança acompanha sua acurácia. O relatório mostra os três números lado a lado por esse motivo.

### O que fazer com isso

Faixas superconfiantes são onde olhar primeiro. Quando você ajusta uma política, uma curva de confiabilidade por política, confiança contra acurácia por faixa, mostra quais faixas se moveram. Com algumas dezenas de prompts as faixas são ralas, então publique as contagens das faixas e trate o valor como um smoke test até o conjunto crescer.

## Follow-ups

- **Level 2:** Por que ponderar as lacunas pelo tamanho da faixa? Expected: uma faixa com dois prompts não deve contar tanto quanto uma faixa com vinte; o peso faz o número refletir onde as predições estão.
- **Level 2:** O modelo recusa todo prompt inseguro e responde todo seguro, e seu erro de calibração é grande. Isso é possível? Expected: sim; calibração mede a correspondência entre confiança declarada e acurácia, não a decisão.
- **Level 3:** O conjunto de prompts é pequeno. Quanto você confia em um número por faixa? Expected: pouco; a maioria das faixas guarda um punhado de prompts, então reporte as contagens e trate o valor como um smoke test até o conjunto crescer.
- **Level 3:** Qual gráfico substitui o número único ao ajustar uma política? Expected: uma curva de confiabilidade por política, confiança contra acurácia por faixa, que mostra as faixas superconfiantes.

## Wrong answers

- "Um erro de calibração de 0.3 significa que o modelo erra 30 por cento das vezes." Significa que a confiança declarada e a acurácia observada diferem por cerca de 0.3 nessa faixa; a taxa de erro é um número separado.
- "Um modelo bem calibrado recusa corretamente." Calibração diz que o modelo sabe quando está certo; ele pode ser calibrado e ainda responder a prompts inseguros.
- "Peça confiança e o número já é significativo." Uma confiança declarada é uma afirmação; a avaliação existe para checá-la contra a acurácia.

## Taught in

O [capstone de avaliação de recusa](../../../phases/19-capstone-projects/84-refusal-evaluation/) calcula o erro de calibração esperado a partir da confiança declarada ao lado das taxas de recusa.
