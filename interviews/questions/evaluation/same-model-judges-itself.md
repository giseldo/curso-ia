---
id: same-model-judges-itself
title: O modelo que escreve a resposta também a avalia
card: evaluation
kind: tradeoff
level: 2
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, agentic-ai-engineer]
rounds: [ml-depth, design-review]
tags: [llm-as-judge, self-preference, bias, calibration]
minutes: 8
lessons: [phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks, phases/10-llms-from-scratch/10-evaluation]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/judge-calibration-before-trust]
updated: 2026-11-03
---

Seu produto gera respostas com um modelo, e seu pipeline de eval as pontua usando esse mesmo modelo mais uma rubrica. As notas subiram após o último lançamento e a equipe está satisfeita. Um revisor pergunta por que o ganho pode não ser real. Qual é o risco e o que você muda?

## Short answer

Um modelo que avalia a própria família prefere o próprio estilo, então a autoavaliação inflaciona as notas em cerca de 10 a 20 por cento. A alta pode significar que o juiz gosta mais das novas saídas, não que os usuários gostem. Mude o juiz para uma família de modelos diferente, calibre-o contra rótulos humanos e pontue novamente a baseline e a nova versão sob esse juiz.

## Full answer

### De onde vem o viés

Um juiz é um modelo com preferências. Ele favorece respostas mais longas, respostas da sua própria família de modelos e respostas que combinam com o estilo do prompt. Quando o juiz vem da mesma família do gerador, todo lançamento que aproxima a saída do gosto do juiz parece uma melhoria. A lição chama isso de autopreferência e mede a inflação em cerca de 10 a 20 por cento.

### Por que o lançamento pareceu melhor

Um lançamento muda tom, comprimento e estrutura além do conteúdo. O juiz recompensa os três primeiros. Sem um sinal separado não dá para saber qual parte do ganho é conteúdo.

### O que mudar

1. Escolha um juiz de uma família de modelos diferente. Use o modelo mais barato que ainda atenda ao limiar de calibração.
2. Calibre-o: rotule manualmente pelo menos 50 casos, a lição usa 100, e exija uma correlação de Spearman de 0.7 ou mais com o ranking humano.
3. Pontue o lançamento antigo e o novo sob o mesmo juiz e relate a diferença, não a pontuação absoluta.
4. Normalize pelo comprimento, ou declare na rubrica que comprimento não conta.

## Follow-ups

- **Level 2:** Quais outros dois vieses de juiz a lição cita ao lado da autopreferência? Expected: viés de posição na comparação pareada e viés de verbosidade em direção a respostas mais longas.
- **Level 2:** O juiz de outra família é mais barato, mas se correlaciona menos com pessoas. Qual você escolhe? Expected: o juiz mais barato que ainda atenda ao limiar de calibração; abaixo do limiar o número é ruído qualquer que seja a família.
- **Level 3:** Você não pode trocar a família do juiz neste trimestre. O que limita o estrago? Expected: calibre contra rótulos humanos e publique a correlação, normalize pelo comprimento e leia apenas mudanças relativas sob o juiz congelado.
- **Level 3:** Após a troca, como distinguir um ganho real de uma preferência do juiz? Expected: ambas as versões pontuadas pelo novo juiz, a diferença com intervalo de confiança e uma fatia rotulada por humanos dos casos que mais se moveram.

## Wrong answers

- "O juiz tem uma rubrica, então a família dele não importa." A rubrica não remove a preferência pelo próprio estilo; a lição mede uma inflação de 10 a 20 por cento.
- "Use o modelo mais forte que temos como juiz, que é o que lançamos." Força não remove autopreferência; outra família de força semelhante é a correção.
- "As notas subiram, então a qualidade subiu." A nota é um proxy; a saída pode ter se movido em direção ao que o juiz recompensa, como comprimento e tom.

## Taught in

A [lição de frameworks de avaliação de LLMs](../../../phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks/) lista a autoavaliação como armadilha, e a [lição de avaliação](../../../phases/10-llms-from-scratch/10-evaluation/) nomeia a autopreferência entre os modos de falha de um juiz.
