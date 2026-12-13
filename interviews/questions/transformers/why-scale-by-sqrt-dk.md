---
id: why-scale-by-sqrt-dk
title: Por que dividir os scores antes da softmax
card: transformers
kind: concept
level: 1
roles: [inference-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [screen, ml-depth]
tags: [attention, softmax, scaling, gradients]
minutes: 6
lessons: [phases/07-transformers-deep-dive/02-self-attention-from-scratch, phases/07-transformers-deep-dive/03-multi-head-attention, phases/19-capstone-projects/33-multihead-self-attention]
manuals: []
practice: [scaled-dot-product-attention]
cheatsheet: [transformers-attention]
related: []
updated: 2026-11-03
---

Na fórmula da atenção os scores brutos passam por uma divisão antes da softmax. Um engenheiro novo chama a divisão de convenção e a remove para economizar uma multiplicação. O que acontece com o treinamento e como você mostraria o efeito em dez minutos?

## Short answer

O produto escalar de dois vetores cresce com seu comprimento, então sem a divisão os scores crescem com a dimensão da key. Scores grandes empurram a softmax para uma região onde uma key toma quase todo o peso e o gradiente para todas as outras keys fica perto de zero, então o aprendizado trava. A divisão por `sqrt(d_k)` mantém a variância dos scores aproximadamente constante para qualquer tamanho de cabeça. Mostre isso com Q e K aleatórios em `d_k = 64`: imprima o intervalo dos scores e os pesos da softmax com e sem a divisão.

## Full answer

### O tamanho de um score

Um score é a soma de `d_k` produtos. Quando os componentes de Q e K têm variância unitária, a soma tem variância `d_k`, então um score típico tem tamanho de cerca de `sqrt(d_k)`. Em `d_k = 64` os scores brutos ficam na casa das dezenas. Uma softmax sobre scores nas dezenas coloca quase toda a sua massa na maior entrada.

### Por que o modelo para de aprender

O gradiente da softmax em relação a um score é pequeno quando um peso está perto de um e os outros estão perto de zero. A camada de atenção então se comporta como uma consulta fixa. A loss estagna e nada falha com erro explícito. A lição chama esse regime de um onde "uma entrada tem quase toda a massa e as outras são evanescentemente pequenas".

### A correção e seu intervalo

Divida os scores por `sqrt(d_k)` antes da softmax:

```text
weights = softmax(Q @ K.T / sqrt(d_k))
output  = weights @ V
```

Na multi-head attention a dimensão sob a raiz é a largura da cabeça, `d_head = d_model / n_heads`, não a largura do modelo. Modelos de produção colocam `d_head` em 64 ou 128. O escalonamento mantém a variância dos scores constante em qualquer largura. A regra prática da lição mantém as cabeças em 32 ou mais largas, porque uma cabeça mais estreita enxerga dimensões de menos, e abaixo de 256, porque cabeças mais largas perdem o benefício de muitos pequenos especialistas.

### A demonstração de dez minutos

1. Sorteie Q e K de uma normal padrão com `d_k = 64`.
2. Imprima `(Q @ K.T).max()` com e sem a divisão.
3. Imprima o maior peso da softmax em uma linha para os dois casos. Sem a divisão ele fica perto de um.

## Follow-ups

- **Level 1:** Qual é o shape da matriz de scores para uma sequência de n tokens? Expected: (n, n), uma linha por query e uma coluna por key.
- **Level 2:** Por que a divisão ausente causa uma falha silenciosa em vez de uma exceção? Expected: a softmax satura, os gradientes ficam minúsculos e a loss estagna sem nenhum erro.
- **Level 2:** A divisão muda o que a camada consegue representar? Expected: não, as projeções podem absorver uma constante; ela muda a escala dos scores na inicialização, que é onde o treinamento acontece ou trava.
- **Level 3:** Com oito cabeças de largura 64 em um modelo de largura 512, qual número vai sob a raiz? Expected: 64, a largura da cabeça, porque cada cabeça calcula sua própria softmax sobre seus próprios scores.

## Wrong answers

- "A divisão mantém os pesos de atenção somando um." A softmax normaliza quaisquer scores para somarem um; a divisão controla o espalhamento deles, não a soma.
- "Uma learning rate maior recupera o gradiente perdido." Quando a softmax está saturada o gradiente quase não carrega informação sobre as outras keys, e um passo maior não cria informação.
- "Escalone os values em vez dos scores." Os values são somados depois que os pesos estão fixos, então a escala deles não toca na softmax.

## Taught in

A [lição de self-attention](../../../phases/07-transformers-deep-dive/02-self-attention-from-scratch/) explica a saturação, a [lição de multi-head](../../../phases/07-transformers-deep-dive/03-multi-head-attention/) traz as larguras de cabeça, e o [capstone do bloco de atenção](../../../phases/19-capstone-projects/33-multihead-self-attention/) aplica o escalonamento dentro do bloco em batch.
