---
id: temperature-knob
title: O que a temperatura faz com a amostragem
card: coding
kind: concept
level: 1
roles: [applied-ai-engineer, inference-engineer, ai-developer-relations-engineer]
rounds: [coding, screen]
tags: [sampling, temperature, generation]
minutes: 6
lessons: [phases/19-capstone-projects/35-gpt-model-assembly]
manuals: []
practice: [lab-sampling-temperature]
cheatsheet: [bert-gpt-t5]
related: [coding/top-k-then-sample, coding/top-p-crossing-token]
updated: 2026-11-03
---

Escreva a única linha que aplica uma temperatura de amostragem a um vetor de logits, depois diga o que acontece com a distribuição quando a temperatura vai para zero, é igual a um e passa de um.

## Short answer

Divida os logits pela temperatura antes do softmax. Perto de zero a divisão estica as diferenças entre logits, então o maior toma quase toda a massa e a amostragem vira gulosa. Em um usa-se a própria distribuição do modelo, e acima de um as diferenças encolhem, a distribuição achata e tokens raros são sorteados com mais frequência.

## Full answer

### A linha

```python
probs = softmax(logits / temperature)
```

A ordem importa em um amostrador completo: o loop de geração lê os logits da posição final, divide pela temperatura, aplica qualquer filtro top-k ou top-p, calcula o softmax e sorteia um token.

### Três regimes

| Temperatura | Efeito nas diferenças entre logits | Comportamento |
|---|---|---|
| Tendendo a zero | Diferenças crescem sem limite | Argmax; o mesmo token toda vez |
| Igual a um | Inalteradas | A distribuição natural do modelo |
| Acima de um | Diferenças encolhem | Distribuição mais plana, mais surpresa, mais erros |

### Por que divisão e não multiplicação

Multiplicar os logits pela temperatura faz o oposto do que as pessoas esperam: um valor maior aguça a distribuição. O laboratório de prática tem um mutante que comete esse erro, e o sinal do efeito é a primeira coisa que seus testes verificam.

### Lendo o efeito

Duas medições mostram o que uma temperatura fez: a probabilidade do token de topo e a entropia da distribuição. Conforme a temperatura sobe, a probabilidade de topo cai e a entropia sobe. Uma varredura de temperaturas em logits fixos torna ambas as curvas visíveis sem um modelo no loop.

## Follow-ups

- **Level 1:** Por que temperatura zero precisa de um caso especial em código? Expected: divisão por zero; implemente como argmax em vez de dividir.
- **Level 2:** Um produto quer saída determinística. Temperatura zero basta? Expected: ela remove aleatoriedade da amostragem, mas empates e diferenças numéricas entre batches ainda podem mudar o argmax.
- **Level 2:** Como a temperatura interage com um corte top-p? Expected: o corte precisa rodar nas probabilidades escaladas pela temperatura; caso contrário, corta a distribuição na temperatura um e o ajuste faz menos que o esperado.

## Wrong answers

- "A temperatura escala as probabilidades após o softmax." Escalar probabilidades e renormalizar não muda nada; a divisão acontece nos logits.
- "Uma temperatura maior deixa o modelo mais inteligente." Ela apenas achata a distribuição, o que troca repetição por mais erros.
- "Temperatura um significa sem amostragem." Significa amostrar da distribuição inalterada; guloso é temperatura zero ou argmax.

## Taught in

A [lição de montagem do GPT](../../../phases/19-capstone-projects/35-gpt-model-assembly/) descreve os três regimes de temperatura no loop de geração, e o [laboratório de temperatura](../../../practice/lab-sampling-temperature/) faz a varredura deles em logits fixos.
