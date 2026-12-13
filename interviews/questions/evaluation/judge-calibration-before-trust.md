---
id: judge-calibration-before-trust
title: Antes de uma nota de juiz bloquear um lançamento
card: evaluation
kind: concept
level: 2
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, agentic-ai-engineer]
rounds: [ml-depth, design-review]
tags: [llm-as-judge, calibration, spearman, rubric]
minutes: 8
lessons: [phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks]
manuals: []
practice: []
cheatsheet: [llm-evaluation, generative-evaluation]
related: [evaluation/pick-the-eval-method]
updated: 2026-11-03
---

Você escreveu uma rubrica, e um modelo juiz agora pontua fidelidade para o seu sistema de recuperação. O painel mostra uma média alta, e a equipe quer usá-la como portão de lançamento a partir de segunda-feira. O que precisa acontecer antes que esse número possa bloquear ou aprovar um lançamento?

## Short answer

Calibre o juiz contra pessoas primeiro. Rotule manualmente cerca de 100 casos, pontue-os com o juiz e calcule a correlação de Spearman entre os dois rankings. Abaixo de 0.7 a rubrica precisa de ajustes e o número é ruído. Depois congele o modelo e a versão do juiz, e leia tanto as notas mais baixas quanto a média.

## Full answer

### Por que uma nota bruta de juiz engana

Um juiz falha de três formas silenciosas. Ele carrega vieses: prefere respostas mais longas, respostas da sua própria família de modelos e respostas que combinam com o estilo do prompt. Ele pode retornar JSON inválido, que vira uma nota ausente, sai do agregado e eleva a média. Ele sofre drift: uma nova versão do juiz muda todas as métricas de uma vez.

### A execução de calibração

1. Rotule pelo menos 50 casos manualmente; a lição usa 100. Cubra a parte inferior da distribuição, não apenas casos fáceis.
2. Pontue os mesmos casos com o juiz.
3. Plote juiz contra humano e calcule a correlação de postos de Spearman.
4. Uma correlação abaixo de 0.7 significa que a rubrica precisa de ajustes. Um juiz em 0.3 é ruído.

Use um juiz de uma família de modelos diferente da do gerador. Um modelo que avalia a própria família inflaciona a pontuação em cerca de 10 a 20 por cento.

### Depois da execução

- Congele o modelo e a versão do juiz. Quando atualizar, rode o juiz antigo e o novo na mesma baseline antes de comparar qualquer coisa.
- Inspecione o quantil inferior. Uma média de 0.85 pode esconder uma fatia de 5 por cento de falhas catastróficas.
- Versione o conjunto de eval e marque cada alteração, para que uma nota este mês signifique a mesma coisa que uma nota no mês passado.

## Follow-ups

- **Level 2:** Por que Spearman e não a diferença média entre notas do juiz e de humanos? Expected: Spearman compara rankings, então um juiz mais rigoroso mas que ordena os casos da mesma forma ainda passa.
- **Level 2:** Qual é o menor conjunto rotulado manualmente que a lição aceita? Expected: ela recusa um juiz testado em menos de 50 exemplos rotulados por humanos.
- **Level 3:** O juiz é o mesmo modelo que escreve as respostas. O que a calibração provavelmente vai mostrar? Expected: pontuações inflacionadas em cerca de 10 a 20 por cento; troque o juiz para outra família de modelos.
- **Level 3:** A correlação passa, mas o decil inferior contém notas altas erradas e confiantes. Você lança? Expected: não; a correlação média pode esconder falhas catastróficas, então inspecione os 10 por cento piores antes que o número bloqueie qualquer coisa.

## Wrong answers

- "A rubrica está clara, então o juiz está certo." Vieses de comprimento e de família sobrevivem a uma rubrica clara; apenas a correlação contra rótulos humanos mostra o tamanho deles.
- "Ele concorda com nossa métrica antiga, então está calibrado." A métrica antiga pode compartilhar o viés; calibre contra pessoas.
- "Calibre uma vez e continue atualizando o juiz." Cada versão do juiz muda todas as notas; congele a versão ou rode novamente a baseline em paralelo.

## Taught in

A [lição de frameworks de avaliação de LLMs](../../../phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks/) traz a receita de calibração e as três falhas silenciosas de um juiz.
