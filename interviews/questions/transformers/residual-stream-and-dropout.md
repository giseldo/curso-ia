---
id: residual-stream-and-dropout
title: O que faz o caminho de atalho e onde vai o dropout
card: transformers
kind: concept
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [ml-depth, screen]
tags: [residual-stream, dropout, feed-forward, swiglu, block]
minutes: 8
lessons: [phases/07-transformers-deep-dive/05-full-transformer, phases/19-capstone-projects/34-transformer-block]
manuals: []
practice: []
cheatsheet: [transformers-attention]
related: [transformers/pre-norm-vs-post-norm]
updated: 2026-11-03
---

Um bloco transformer tem dois caminhos de atalho (skip paths), um em volta da atenção e outro em volta da rede feed-forward. O que eles fazem pelo treinamento, qual das duas subcamadas move informação entre tokens e por que uma camada de dropout colocada no próprio caminho de atalho quebra algo?

## Short answer

O caminho de atalho torna o gradiente aditivo ao longo da profundidade, então sua norma permanece em escala por uma pilha de doze camadas em vez de encolher a cada camada, e ele permite que cada bloco aprenda uma pequena atualização em uma representação corrente em vez de uma substituição completa. Apenas a atenção mistura tokens; o MLP aplica as mesmas duas camadas a cada posição isoladamente. O dropout pertence após a softmax da atenção, na saída da atenção antes da soma residual e após a segunda camada linear do MLP; no caminho de atalho ele quebra a identidade que carrega o gradiente, e pilhas antigas que faziam isso treinavam de forma frágil.

## Full answer

### O bloco como função

Um bloco decoder recebe um tensor de shape `(batch, sequence, embedding)` e retorna o mesmo shape. Lá dentro, duas subcamadas fazem o trabalho:

```text
x = x + attention(norm(x))
x = x + mlp(norm(x))
```

Cada linha é uma atualização aditiva ao fluxo que corre de cima a baixo por todos os blocos. A lição chama esse tensor de fluxo residual (residual stream).

### Por que o caminho aditivo importa

Sem o caminho de atalho, gradientes desaparecem depois de cerca de seis camadas. Com ele, o gradiente da loss em relação a uma camada inicial tem um termo direto que não passa pelas subcamadas, então a profundidade soma termos em vez de multiplicar atenuações. O segundo efeito é representacional: um bloco não precisa reproduzir sua entrada; ele soma o que aprendeu.

### Quem conversa com quem

A atenção é o único lugar onde tokens trocam informação. O MLP é por posição (position-wise): os mesmos pesos se aplicam a cada token de forma independente, com largura oculta de quatro vezes a largura do embedding e uma GELU no bloco clássico. O bloco moderno usa SwiGLU, três matrizes com cerca de 2.6 vezes a largura para que a contagem de parâmetros iguale o antigo MLP de quatro vezes, e remove os termos de bias.

### Dropout nos ramos, nunca na identidade

Dropout de atenção após a softmax, dropout residual na saída da atenção e dropout residual após a segunda camada linear do MLP. Dropout aplicado ao termo identidade remove aleatoriamente parte dele, e o caminho de gradiente que tornava a profundidade tratável deixa de ser confiável.

## Follow-ups

- **Level 2:** Qual subcamada você removeria se o modelo só precisasse de transformações por token? Expected: a atenção; o MLP nunca olha através das posições.
- **Level 3:** Por que a FFN moderna usa expansão de cerca de 2.6 em vez de 4? Expected: a SwiGLU tem três matrizes de pesos, então 2.6 vezes a largura iguala a contagem de parâmetros do MLP de duas matrizes com expansão 4.
- **Level 3:** Por que pilhas modernas removem os termos de bias nas camadas lineares? Expected: a lição relata uma leve melhora na perplexidade e um modelo menor.
- **Level 4:** Um revisor quer regularizar um modelo pequeno aplicando dropout no termo identidade. Qual é a sua resposta? Expected: não; mantenha o dropout nas saídas dos ramos, porque a identidade aditiva é o que permite que o gradiente chegue às camadas iniciais.

## Wrong answers

- "O caminho de atalho existe para manter o shape de saída igual ao shape de entrada." O shape bateria de qualquer forma; o caminho de atalho existe pelo fluxo de gradiente e pelas atualizações aditivas.
- "Dropout em qualquer lugar dentro do bloco é equivalente." Dropout no termo identidade danifica o caminho de gradiente; dropout nas saídas dos ramos não.
- "A rede feed-forward mistura informação entre tokens." Ela aplica o mesmo MLP a cada posição sozinha; a mistura acontece apenas na atenção.

## Taught in

A [lição de transformer completo](../../../phases/07-transformers-deep-dive/05-full-transformer/) nomeia as seis peças do bloco, e o [capstone de bloco](../../../phases/19-capstone-projects/34-transformer-block/) explica o fluxo residual e o posicionamento do dropout.
