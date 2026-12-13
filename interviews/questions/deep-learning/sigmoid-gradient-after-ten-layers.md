---
id: sigmoid-gradient-after-ten-layers
title: Quanto gradiente sobrevive a dez camadas sigmoide
card: deep-learning
kind: estimate
level: 2
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [ml-depth, screen]
tags: [vanishing-gradient, sigmoid, backpropagation, activation-functions]
minutes: 8
lessons: [phases/03-deep-learning-core/03-backpropagation, phases/03-deep-learning-core/04-activation-functions]
manuals: []
practice: [mlp-backprop]
cheatsheet: [neural-net-basics]
related: [deep-learning/stacked-linear-layers-collapse, deep-learning/half-the-relus-are-dead]
updated: 2026-11-03
---

Uma rede tem dez camadas ocultas, cada uma com ativação sigmoide. Estime o maior fator que as derivadas da sigmoide sozinhas deixam um gradiente manter no caminho da loss até a primeira camada, e diga o que esse número significa para o treino.

## Short answer

A derivada da sigmoide é s vezes (1 - s), que tem pico em 0.25 quando a saída é 0.5. O backpropagation multiplica por essa derivada uma vez por camada, portanto após dez camadas os fatores de ativação se multiplicam para no máximo 0.25 elevado à décima potência, cerca de um milionésimo. Cada camada também multiplica pela sua matriz de pesos transposta, e pesos com norma acima de 1 podem ampliar o gradiente, logo o número limita apenas a parte da ativação. Com os pesos iniciais pequenos da lição, as primeiras camadas não recebem quase nenhum sinal e permanecem perto de sua inicialização enquanto as últimas camadas aprendem, o que é o problema do gradiente que desaparece.

## Full answer

### A cadeia através das camadas

Em cada camada o passo backward calcula o gradiente da loss em relação à pré-ativação como o gradiente que chega vezes a derivada da ativação naquele ponto. Com uma sigmoide essa derivada é a(1 - a) para uma saída a. Seu máximo é 0.25, em a igual a 0.5. Com três camadas de profundidade o produto é no máximo 0.25 ao cubo, que é 0.0156. Com dez camadas de profundidade é 0.25 elevado à décima, que as lições escrevem como 0.000001 e como 0.000000953674.

### Por que o limite é otimista

O 0.25 vale apenas para uma unidade cuja saída é exatamente 0.5. Uma unidade perto de 0 ou perto de 1 está saturada e tem derivada perto de 0. Redes reais têm muitas unidades saturadas, então a parte da ativação encolhe mais que um milionésimo. O limite também deixa de fora as matrizes de pesos. O backpropagation multiplica pelos pesos transpostos de cada camada, e pesos com norma acima de 1 podem ampliar o gradiente, enquanto pesos pequenos o encolhem mais. Um segundo custo: saídas sigmoide são sempre positivas, logo os gradientes nos pesos de uma camada compartilham o mesmo sinal e a descida ziguezagueia.

### O que muda a aritmética

- Tanh tem uma derivada que chega ao pico de 1.0, quatro vezes a da sigmoide, mas ainda cai para 0 para entradas grandes, então pilhas profundas de tanh também desaparecem, apenas mais devagar.
- ReLU tem derivada exatamente 1 para entradas positivas. O gradiente passa inalterado e o produto não encolhe. Essa é a mudança que tornou redes profundas treináveis.
- GELU mantém um gradiente suave e evita a falha de unidade morta da ReLU, razão pela qual transformers a usam.
- A própria rede da lição escala seus pesos iniciais pela raiz quadrada de 2 sobre a contagem de entradas, para manter unidades sigmoide iniciais fora da saturação.

### Como ver em uma execução

Registre o gradiente absoluto médio por camada. Em uma rede saudável as camadas ficam dentro de um fator pequeno umas das outras. Em uma rede com desaparecimento a primeira camada fica ordens de grandeza abaixo da última.

## Follow-ups

- **Level 2:** Por que 0.25 é um limite superior e não o valor típico? Expected: a derivada é 0.25 apenas em uma saída de 0.5; unidades saturadas perto de 0 ou 1 têm derivadas perto de 0, então o encolhimento real é pior.
- **Level 2:** Como tanh se compara? Expected: sua derivada tem pico em 1.0, quatro vezes melhor, mas ainda cai para 0 para entradas grandes, portanto pilhas profundas de tanh também desaparecem.
- **Level 3:** O que a ReLU muda no cálculo? Expected: a derivada é exatamente 1 para entradas positivas, então o gradiente passa inalterado e o produto não encolhe.
- **Level 3:** Como observar o problema sem a fórmula? Expected: registre o gradiente absoluto médio por camada; as primeiras camadas mostram valores ordens de grandeza abaixo da última.

## Wrong answers

- "O gradiente desaparece porque a taxa de aprendizado é pequena demais." Uma taxa de aprendizado maior escala todas as camadas; a razão entre a primeira e a última camada permanece perto de um milionésimo.
- "Saídas sigmoide estão entre 0 e 1, então o gradiente está entre 0 e 1 e tudo bem." A derivada, não a saída, multiplica através das camadas, e seu máximo é 0.25.
- "Backpropagation está quebrado para redes profundas." Backpropagation calcula o gradiente exato; o gradiente em si é minúsculo por causa do que ele atravessa.

## Taught in

A [lição de backpropagation](../../../phases/03-deep-learning-core/03-backpropagation/) calcula o produto através das camadas, e a [lição de funções de ativação](../../../phases/03-deep-learning-core/04-activation-functions/) compara as derivadas de sigmoide, tanh, ReLU e GELU.
