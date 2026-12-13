---
id: layernorm-not-batchnorm
title: Por que transformers normalizam por features
card: deep-learning
kind: tradeoff
level: 3
roles: [inference-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [ml-depth, design-review]
tags: [normalization, layer-norm, batch-norm, rmsnorm, transformers]
minutes: 12
lessons: [phases/03-deep-learning-core/07-regularization]
manuals: []
practice: [layer-norm-rms-norm, batch-norm]
cheatsheet: [deep-learning-training]
related: [deep-learning/train-mode-and-eval-mode, deep-learning/inverted-dropout-scale]
updated: 2026-11-03
---

Uma equipe porta uma receita de treino de visão para um transformer e mantém a batch normalization. O treino fica instável, e a geração de texto com uma sequência por vez produz lixo. Explique por que transformers usam layer normalization em vez disso, e quando você iria um passo além para RMSNorm.

## Short answer

A batch normalization normaliza cada feature ao longo do batch, portanto suas estatísticas dependem do tamanho do batch e de quais sequências compartilham o batch; com batches pequenos elas são ruidosas, com um batch de um elas não têm sentido, e treino e inferência executam caminhos de código diferentes. A layer normalization normaliza através das features de uma amostra, logo não depende do batch e é idêntica nos dois modos, que é o que sequências de comprimento variável e geração de sequência única exigem. A RMSNorm descarta a subtração da média e o parâmetro de deslocamento, mantém a acurácia e economiza cerca de 10 por cento do custo de normalização, razão pela qual a maioria dos grandes modelos de linguagem recentes a usa.

## Full answer

### Batch normalization e suas duas dependências

Para cada feature, a batch normalization subtrai a média do batch, divide pelo desvio padrão do batch com um epsilon e aplica uma escala aprendida gamma e um deslocamento beta. Duas coisas decorrem disso. Primeiro, o resultado para uma amostra depende das outras amostras no seu batch. A lição coloca o piso em um batch de cerca de 32; abaixo disso as estatísticas são ruidosas, e em um batch de um a variância é zero. Segundo, a inferência não enxerga um batch, então ela usa médias móveis coletadas no treino com um momentum de 0.1, o que é um segundo caminho de código e uma segunda fonte de bugs. Modelos de sequência esbarram nos dois problemas: comprimentos variam, a memória limita o batch e a geração roda uma sequência por vez.

### Layer normalization

A layer normalization computa a média e a variância sobre as D features de uma amostra e normaliza apenas essa amostra. Sem dependência de batch, sem médias móveis, a mesma computação no treino e na inferência. Transformers a aplicam em torno de cada bloco de atenção e de cada bloco feed-forward, depois deles no layout Post-LN ou antes deles no layout Pre-LN, que a lição observa treinar de forma mais estável.

### RMSNorm

A RMSNorm divide pela raiz quadrada da média dos quadrados das features e multiplica por gamma. Não há subtração da média e nem beta. A observação por trás disso é que recentrar acrescenta pouco à acurácia e custa computação, portanto remover isso dá a mesma acurácia com cerca de 10 por cento menos sobrecarga de normalização. Na escala de bilhões de parâmetros essa economia é real, e a maioria dos grandes modelos de linguagem modernos a usa.

### Por que a batch normalization ajuda

A primeira explicação publicada, internal covariate shift, já foi demonstrada incorreta. O ganho vem de uma paisagem de loss mais suave com gradientes mais preditivos, o que permite ao otimizador dar passos maiores. Layer normalization e RMSNorm entregam esse efeito sem a dependência do batch.

## Follow-ups

- **Level 3:** O que a normalização em batch exige na inferência que a de camada dispensa? Expected: médias móveis da média e da variância coletadas no treino; a layer normalization computa suas estatísticas a partir da própria amostra.
- **Level 3:** Onde um bloco transformer posiciona a normalização? Expected: após cada bloco de atenção e feed-forward no Post-LN, ou antes deles no Pre-LN, que treina de forma mais estável.
- **Level 4:** O que a RMSNorm remove e quanto isso custa? Expected: a subtração da média e o parâmetro de deslocamento; a lição relata a mesma acurácia com cerca de 10 por cento menos sobrecarga de normalização.
- **Level 4:** Por que a explicação inicial para a normalização em batch caiu em desuso? Expected: trabalhos posteriores mostraram que o ganho vem de uma paisagem de loss mais suave com constantes de Lipschitz menores, o que permite ao otimizador dar passos maiores.

## Wrong answers

- "A batch normalization só precisa de um batch maior." A geração roda uma sequência por vez e os comprimentos das sequências variam; a correção é uma normalização que não olha através do batch.
- "A layer normalization é um regularizador mais fraco, então é um compromisso." Ela normaliza através das features, que é o eixo certo para sequências, e remove a incompatibilidade entre treino e inferência.
- "RMSNorm é uma aproximação que perde acurácia." A lição relata a mesma acurácia; recentrar acrescenta pouco e custa computação.

## Taught in

A [lição de regularização](../../../phases/03-deep-learning-core/07-regularization/) constrói todas as três normalizações e explica a escolha para transformers.
