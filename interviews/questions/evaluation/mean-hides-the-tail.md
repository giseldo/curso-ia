---
id: mean-hides-the-tail
title: A média está verde e os usuários veem falhas
card: evaluation
kind: debug
level: 2
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, ml-depth]
tags: [aggregation, pass-rate, bottom-quantile, faithfulness]
minutes: 8
lessons: [phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks, phases/10-llms-from-scratch/10-evaluation]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/judge-calibration-before-trust]
updated: 2026-11-03
---

Um painel de fidelidade relata uma média de 0.85 em mil casos, acima do limite de lançamento de 0.8. Chamados de suporte dizem que o assistente inventa detalhes de política em algumas respostas. O dono da eval diz que a métrica está verde. Onde você olha e o que muda no relatório?

## Short answer

Uma média esconde a cauda. Uma média de 0.85 é compatível com uma fatia de 5 por cento de falhas catastróficas, e é essa fatia que vira chamado de suporte. Ordene os casos por pontuação e leia os 10 por cento piores. Depois adicione ao relatório uma taxa de aprovação em um limiar e um alerta para o quantil inferior, ao lado da média.

## Full answer

### Por que o painel está verde

A maioria dos casos pontua alto enquanto uma fatia pequena pontua perto de zero. A média mal se move, porque a fatia é pequena. Os usuários nessa fatia recebem uma política inventada, e nenhuma média diz a eles que isso foi raro.

### O que relatar

- **Taxa de aprovação.** A fração de casos acima de um limiar. Ela mede confiabilidade, que é o que os usuários sentem, então é mais acionável do que a média.
- **Quantil inferior.** A lição recusa relatórios apenas com agregado sem expor os 10 por cento mais baixos. Leia esses casos manualmente a cada execução.
- **Pontuações por categoria.** Se a cauda vier de uma categoria, a correção é local e o portão deve vigiar essa categoria.

### Como depurar

1. Puxe os casos com menor pontuação e leia-os. Confirme se batem com os chamados.
2. Verifique como notas ausentes foram contadas. Um juiz que retornou JSON inválido produz uma nota ausente, e descartar notas ausentes eleva a média.
3. Verifique se o juiz foi calibrado na ponta inferior. Um conjunto rotulado à mão feito de casos fáceis não diz nada sobre a cauda.

## Follow-ups

- **Level 2:** Por que a lição prefere a parcela de casos acima de um corte à média? Expected: ela conta quantos casos são bons o bastante, então mede confiabilidade.
- **Level 2:** Os piores casos vêm todos de uma mesma categoria. O que muda? Expected: a correção é local; relate pontuações por categoria e faça o gate na categoria mais fraca, não no agregado.
- **Level 3:** Notas ausentes por falhas de parse foram descartadas antes da média. O que isso causou? Expected: elevou a média, porque as piores saídas costumam falhar no parse; conte-as como falhas ou relate-as separadamente.
- **Level 3:** Qual alerta você adiciona ao portão de lançamento? Expected: um piso nos 10 por cento piores e um limiar de taxa de aprovação, ambos ao lado da média.

## Wrong answers

- "A média passou, então o lançamento passou." Uma média de 0.85 muitas vezes esconde uma fatia de 5 por cento de falhas catastróficas; o portão precisa da cauda.
- "Suba o limiar da média para 0.9." Um limiar de média mais alto ainda esconde uma fatia pequena de zeros; adicione uma medida de distribuição.
- "O juiz é ruidoso na base, então ignore esses casos." É ali que moram as falhas; calibre o juiz também em casos de nota baixa.

## Taught in

A [lição de frameworks de avaliação de LLMs](../../../phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks/) lista a armadilha do agregado bruto e a regra do quantil inferior, e a [lição de avaliação](../../../phases/10-llms-from-scratch/10-evaluation/) define a taxa de aprovação como o resumo mais acionável.
