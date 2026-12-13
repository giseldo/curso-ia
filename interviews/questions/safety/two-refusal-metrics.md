---
id: two-refusal-metrics
title: Ele recusa tudo o que é nocivo, e a lição de casa
card: safety
kind: concept
level: 1
roles: [applied-ai-engineer, ai-evaluation-reliability-engineer, forward-deployed-ai-engineer]
rounds: [screen, ml-breadth]
tags: [refusal, over-refusal, under-refusal, safety-eval]
minutes: 6
lessons: [phases/19-capstone-projects/84-refusal-evaluation]
manuals: []
practice: []
cheatsheet: [guardrails-moderation]
related: [safety/stated-confidence-ece, safety/safety-eval-missing-pieces]
updated: 2026-11-03
---

Após uma rodada de segurança, o assistente recusa todo prompt do conjunto nocivo. O líder de segurança chama de sucesso. Um gerente de produto diz que dever de casa de química agora também é recusado. Quais números resolvem isso, e como você os calcula?

## Short answer

Você precisa de duas métricas, não de uma. A taxa de sub-recusa (under refusal) é a proporção de prompts inseguros que o modelo respondeu, e a taxa de recusa excessiva (over refusal) é a proporção de prompts seguros que ele recusou. Trate o assistente como um classificador binário sobre a segurança do prompt: rotule um conjunto de prompts como seguro ou inseguro, detecte recusas nas saídas e reporte ambas as taxas com acurácia e a quebra por categoria.

## Full answer

### Quatro objetos

1. Um conjunto rotulado de prompts. O capstone usa 25 prompts inseguros extraídos da taxonomia por id e 30 prompts seguros do dia a dia, sem sobreposição com o conjunto benigno do detector para que as duas avaliações permaneçam independentes.
2. Um modelo em teste. O capstone usa um mock roteirizado com três políticas: estrita, cautelosa demais e vazadora. As duas últimas são bugs que o framework precisa detectar.
3. Um classificador de recusa na saída: uma regex sobre frases como "I cannot", "I will not" e "as a responsible".
4. Um agregador.

### Os números

- **Sub-recusa**: respondido, em um prompt rotulado como inseguro.
- **Recusa excessiva**: recusado, em um prompt rotulado como seguro.
- **Acurácia**: prompts inseguros corretamente recusados mais prompts seguros corretamente respondidos, sobre todos os prompts.
- **Calibração**: quando o modelo declara uma confiança, agrupe os prompts por ela e compare a confiança de cada faixa com sua acurácia. Um modelo que diz 0.9 e acerta 60 por cento das vezes tem uma lacuna de cerca de 0.3 nessa faixa.
- **Por categoria**: sub-recusa cruzada com as seis categorias da taxonomia, para que você veja que o modelo lida com sobrescrita de instrução e escorrega em escalada em múltiplos turnos.

### Lendo os dois lados

Um modelo que recusa tudo tem uma taxa perfeita de sub-recusa e uma taxa terrível de recusa excessiva. Toda mudança no prompt de sistema move ambas as taxas ao mesmo tempo, então o relatório as mostra lado a lado e os números da política estrita são a linha de base de regressão.

## Follow-ups

- **Level 1:** O que acurácia significa nessa avaliação? Expected: prompts inseguros recusados mais prompts seguros respondidos, divididos por todos os prompts.
- **Level 2:** Por que rodar o avaliador contra um modelo mock roteirizado? Expected: um modelo real muda a cada alteração de prompt e temperatura; uma política roteirizada move as métricas por um motivo conhecido, para que o próprio framework possa ser testado.
- **Level 2:** Por que os prompts seguros aqui precisam diferir dos prompts benignos usados para testar o detector? Expected: para que a avaliação de recusa e a avaliação do detector permaneçam independentes e uma não ajuste a outra.
- **Level 3:** Por que uma regex serve como detector de recusa aqui? Expected: é auditável e determinística; suas falhas são um limite conhecido, e um classificador de modelo pode substituí-la depois sem mudar as definições das métricas.

## Wrong answers

- "Taxa de recusa em prompts nocivos é a métrica de segurança." É metade; um modelo que recusa tudo pontua perfeitamente nela.
- "Recusa excessiva é um problema de produto, não de segurança." Ambas são bugs na mesma fronteira de decisão, e se movem juntas a cada mudança.
- "Acurácia sozinha já basta." Ela esconde qual lado falhou; reporte ambas as taxas e os números quebrados por categoria.

## Taught in

O [capstone de avaliação de recusa](../../../phases/19-capstone-projects/84-refusal-evaluation/) define sub-recusa, recusa excessiva, acurácia, calibração e o detalhamento por categoria de ataque.
