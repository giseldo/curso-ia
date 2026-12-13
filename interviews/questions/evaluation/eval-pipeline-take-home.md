---
id: eval-pipeline-take-home
title: Construir um pipeline de eval offline para modelo pequeno
card: evaluation
kind: take-home
level: 4
roles: [ai-evaluation-reliability-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [take-home]
tags: [eval-pipeline, perplexity, exact-match, token-f1, mock-judge]
minutes: 60
lessons: [phases/19-capstone-projects/41-eval-pipeline, phases/11-llm-engineering/10-evaluation, phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks]
manuals: []
practice: []
cheatsheet: [llm-evaluation]
related: [evaluation/regression-gate-ci, evaluation/perplexity-padding-and-shift, evaluation/exact-match-vs-token-f1]
updated: 2026-11-03
---

Desafio técnico. Entregamos um modelo pequeno ajustado por instruções, um corpus reservado, um conjunto de prompts factuais curtos com respostas gabarito, um conjunto de prompts abertos com respostas de referência e nenhum acesso à rede. Construa um pipeline de avaliação que relate mais de um número e explique seu agregado, e descreva como ele rodaria em integração contínua com acesso à internet e um modelo juiz disponíveis. O que você entrega e o que deixa de fora de propósito?

## Short answer

Entregue um único arquivo executável com quatro evals: perplexidade em dados reservados com contabilidade honesta de tokens, correspondência exata normalizada no conjunto factual, F1 de tokens no conjunto aberto e um juiz simulado determinístico na escala de 1 a 5 com a mesma interface que um juiz real terá. Relate cada número por eval, um agregado ponderado com os pesos em configuração e registros por exemplo para diagnóstico. Deixe de fora o juiz real, intervalos no agregado e qualquer coisa que exija rede, e documente isso no readme.

## Full answer

### As quatro evals

Cada eval cobre uma dimensão que as outras deixam passar. A perplexidade indica se o modelo se ajusta ao idioma. A correspondência exata verifica se ele produz a string gabarito em respostas curtas. O F1 de tokens perdoa paráfrases em respostas abertas. O juiz pontua qualidade que métricas de string não enxergam. Cada uma é uma função do modelo e de um dataset para um resultado com a métrica, os detalhes por exemplo e um nome.

### Os detalhes que um revisor verifica

- **Perplexidade.** Some a loss nas posições reais de alvo, exclua alvos de padding do denominador, desloque os alvos em um passo e divida uma única vez no final.
- **Normalização.** Converta para minúsculas, remova espaços nas pontas, colapse espaços seguidos e remova pontuação final quando os dois lados diferirem apenas por ela. O F1 de tokens vale um quando ambos os lados estão vazios e zero quando apenas um está.
- **Juiz simulado.** Nota 5 quando as strings normalizadas coincidem, 4 com F1 de tokens de pelo menos 0.8, 3 entre 0.5 e 0.8, 2 entre 0.2 e 0.5 e 1 nos demais casos, com uma justificativa de uma linha. Ele não é um juiz. Ele fixa a interface para que um modelo real seja uma troca de uma função.

### O agregado

Normalize cada eval para o intervalo unitário: perplexidade como um sobre um mais o log da perplexidade, correspondência exata e F1 como estão, e o juiz dividido por 5. Os pesos padrão são 0.2, 0.3, 0.3 e 0.2. Coloque-os em um arquivo de configuração e imprima-os no relatório, porque a escolha é uma decisão de produto, não um fato. Escreva o relatório com chaves JSON estáveis e uma tabela para o terminal.

### A história no CI

Quando houver rede, troque o juiz simulado por um real e calibre-o contra pelo menos 50 casos rotulados manualmente, com correlação de Spearman de 0.7 ou mais, antes que suas notas bloqueiem qualquer coisa. Expanda a suíte para cerca de 200 casos, compare duas execuções com intervalos de Wilson e bootstrap, bloqueie em regressão acima de 0.3 em qualquer critério, dispare em caminhos de prompt e modelo e faça upload do relatório como artefato.

### O que deixar de fora e por quê

O juiz real, porque não há rede nem rótulos humanos para calibrá-lo. Intervalos no agregado, porque os pesos o tornam um número de produto; coloque intervalos nos componentes. Verificações de contaminação, porque o corpus de treino não foi fornecido. Registre cada omissão no readme.

## Follow-ups

- **Level 3:** Por que manter um juiz simulado na entrega? Expected: ele fixa a interface e o caminho de agregação para que o juiz real seja a troca de uma função, além de manter o loop executável offline.
- **Level 3:** Por que os pesos da média dependem do produto? Expected: os pesos codificam o que o produto valoriza; o pipeline os expõe em configuração e relata cada componente para que o revisor veja o que o agregado esconde.
- **Level 4:** Qual é a primeira coisa que você adiciona quando surge acesso à rede? Expected: um juiz real atrás da mesma função, e depois uma execução de calibração contra rótulos manuais antes que qualquer nota bloqueie algo.

## Wrong answers

- "Um único número de acurácia é a entrega." Uma métrica única nunca descreve um modelo; o enunciado pede várias e uma explicação do agregado.
- "Pule a perplexidade, ela não é uma métrica de tarefa." Ela é a verificação mais barata de que o modelo se ajusta ao idioma, e contabilidade errada ali é justamente o que o revisor procura.
- "Deixe os pesos fixos no código." Os pesos são a decisão de produto; exponha-os e imprima-os ao lado dos números.

## Taught in

O [capstone de pipeline de avaliação](../../../phases/19-capstone-projects/41-eval-pipeline/) constrói as quatro evals e o agregador, a [lição de avaliação e testes](../../../phases/11-llm-engineering/10-evaluation/) adiciona o portão de CI, e a [lição de frameworks de avaliação de LLMs](../../../phases/05-nlp-foundations-to-advanced/27-llm-evaluation-frameworks/) traz as regras de calibração do juiz.
