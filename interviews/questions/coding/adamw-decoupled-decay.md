---
id: adamw-decoupled-decay
title: Weight decay que foi parar no gradiente
card: coding
kind: code-reading
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [coding, ml-depth]
tags: [adamw, weight-decay, optimizer]
minutes: 10
lessons: [phases/19-capstone-projects/36-training-loop-eval, phases/19-capstone-projects/44-cosine-lr-warmup]
manuals: []
practice: [adam-step]
cheatsheet: [optimizers-schedules]
related: [coding/decay-split-param-groups, coding/lr-peak-sweep]
updated: 2026-11-03
---

Um passo de otimizador escrito à mão está rotulado como AdamW. Revise-o:

```python
def adam_step(params, grad, m, v, t, lr, beta1, beta2, eps, weight_decay):
    grad = grad + weight_decay * params
    m = beta1 * m + (1 - beta1) * grad
    v = beta2 * v + (1 - beta2) * grad * grad
    m_hat = m / (1 - beta1 ** t)
    v_hat = v / (1 - beta2 ** t)
    return params - lr * m_hat / (np.sqrt(v_hat) + eps), m, v
```

Isso é AdamW? O que muda, e por que isso importa para um modelo de linguagem?

## Short answer

Não, isso é Adam com uma penalidade L2 dobrada no gradiente. O AdamW aplica o decay diretamente aos parâmetros, escalado pela taxa de aprendizado, fora do passo adaptativo. Quando a penalidade passa pelo gradiente ela é dividida pela estimativa de segundo momento, então parâmetros com gradientes grandes recebem quase nenhum decay e a regularização fica desigual pelo modelo.

## Full answer

### O passo corrigido

```python
def adam_step(params, grad, m, v, t, lr, beta1, beta2, eps, weight_decay):
    m = beta1 * m + (1 - beta1) * grad
    v = beta2 * v + (1 - beta2) * grad * grad
    m_hat = m / (1 - beta1 ** t)
    v_hat = v / (1 - beta2 ** t)
    new = params - lr * (m_hat / (np.sqrt(v_hat) + eps) + weight_decay * params)
    return new, m, v
```

O termo de decay é somado à atualização, não ao gradiente. Ele nunca passa pelas estimativas de momento.

### O que a diferença muda

O Adam normaliza cada coordenada pela magnitude corrente do seu gradiente. Uma penalidade que entra como parte do gradiente também é normalizada, então um peso com gradiente grande e ruidoso quase não sofre decay enquanto um peso com gradiente minúsculo sofre decay forte. O decay desacoplado encolhe todo peso pela mesma fração por passo, que é o que o regularizador deveria fazer. Receitas de modelos de linguagem usam a forma desacoplada, e o loop na lição de treino constrói seus grupos de parâmetros em torno dela.

### Mais três detalhes que a prática fixa

- O contador de passos começa em um. Com `t = 0` a correção de viés divide por zero, e com `t + 1` o primeiro passo age como o segundo.
- Epsilon fica fora da raiz quadrada. Dentro dela, gradientes minúsculos dão um passo muito menor que o pretendido.
- A função retorna novos arrays de estado. Atualizar `m` e `v` in place altera o estado do chamador e quebra a retomada de checkpoints.

### Onde o decay não deve ir

Mesmo com a forma correta, o decay pertence apenas a pesos em formato de matriz. Escalas de normalização e vieses não recebem decay, que é o assunto da divisão de grupos de parâmetros.

## Follow-ups

- **Level 2:** O que a correção de viés corrige nos primeiros passos? Expected: as estimativas de momento começam em zero e ficam enviesadas para baixo no início; dividir por `1 - beta**t` as reescala.
- **Level 2:** Por que retornar novos arrays em vez de atualizar in place? Expected: uma função pura mantém o estado do chamador intacto, então um passo pode ser repetido ou comparado e um checkpoint permanece consistente.
- **Level 3:** Como o schedule da taxa de aprendizado interage com o decay desacoplado? Expected: o decay é multiplicado pela taxa de aprendizado atual, então warmup e decaimento cosseno também escalam a regularização ao longo do treino.

## Wrong answers

- "L2 e weight decay são a mesma coisa." Eles coincidem no gradiente descendente simples, não em um otimizador adaptativo que normaliza o gradiente.
- "Coloque epsilon dentro da raiz quadrada para estabilidade." Isso muda o tamanho do passo para gradientes pequenos; a forma de referência soma depois da raiz.
- "Comece o contador de passos em zero como um índice." A correção de viés então divide por zero no primeiro passo.

## Taught in

A [lição de loop de treino](../../../phases/19-capstone-projects/36-training-loop-eval/) configura o AdamW com sua divisão de decay, a [lição de schedule cosseno](../../../phases/19-capstone-projects/44-cosine-lr-warmup/) o combina com warmup e decaimento, e a [prática de Adam](../../../practice/adam-step/) verifica a forma desacoplada.
