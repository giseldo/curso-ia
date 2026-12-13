---
id: missing-zero-grad
title: Um loop de treino cuja loss oscila após poucos passos
card: deep-learning
kind: code-reading
level: 3
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [coding, debugging]
tags: [training-loop, zero-grad, gradient-accumulation, debugging]
minutes: 10
lessons: [phases/03-deep-learning-core/13-debugging-neural-networks, phases/03-deep-learning-core/10-mini-framework]
manuals: []
practice: []
cheatsheet: [nn-debugging]
related: [deep-learning/overfit-one-batch-first, deep-learning/weight-matrix-rows-and-columns]
updated: 2026-11-03
---

Este loop treina uma rede pequena com SGD simples e passo pequeno em um batch fixo.

```python
for step in range(50):
    out = model(x)
    loss = criterion(out, y)
    loss.backward()
    optimizer.step()
```

A loss cai por alguns passos e depois oscila para cima e para baixo. Leia o loop, nomeie o bug, explique o mecanismo e diga onde entra a correção.

## Short answer

O loop nunca zera os gradientes, portanto cada chamada backward soma o novo gradiente em cima de todos os anteriores. O passo aplica uma soma crescente, que age como uma taxa de aprendizado que sobe a cada passo, e a loss oscila. Adicione a chamada zero_grad do otimizador antes do backward, que é onde o loop correto da lição a coloca.

## Full answer

### Por que o gradiente cresce

O armazenamento de gradientes é um acumulador por design. Um parâmetro usado em vários lugares soma suas contribuições, e uma chamada backward soma no gradiente armazenado em vez de substituí-lo. No mini framework o backward da camada Linear faz exatamente isso, com um mais-igual nos gradientes dos pesos, e o zero_grad do otimizador define cada contêiner de gradiente de volta para 0.0. Um framework faz o mesmo. Sem a reinicialização, o passo um aplica g1, o passo dois aplica g1 mais g2, o passo três aplica a soma de três, e assim por diante. A direção permanece aproximadamente certa por um tempo e a magnitude sobe até que as atualizações ultrapassem o alvo.

### A ordem da lição

```text
zero_grad, forward, loss, backward, (clip), step, (schedule)
```

A lição de depuração lista um zero_grad esquecido em primeiro lugar entre os bugs que mais desperdiçam horas, com esse sintoma: gradientes acumulam entre batches e a loss oscila. Sua demo reproduz exatamente o loop acima e o relata. A lição de otimizadores adiciona a regra de ordenação para as duas chamadas finais: o scheduler avança após o otimizador, e trocá-los é um bug sutil.

### Como ver nos logs

Em um batch fixo a norma do gradiente deve cair ou se manter conforme a loss cai. Com esse bug ela cresce passo após passo enquanto a loss primeiro melhora e depois oscila com amplitude crescente. O teste de overfit em um batch, ao qual este loop se assemelha, falharia em atingir uma loss perto de zero.

### Quando a acumulação é intencional

A acumulação de gradientes ao longo de vários batches pequenos emula um batch grande: rode backward em cada micro-batch sem zerar, depois dê um passo e um zero_grad para o grupo, com a loss escalada pelo tamanho do grupo. Esse é um exercício na lição de framework. A diferença em relação ao bug é o passo único por grupo e a divisão.

## Follow-ups

- **Level 3:** Por que frameworks acumulam gradientes em vez de sobrescrevê-los? Expected: um parâmetro usado em vários lugares soma suas contribuições, e a acumulação entre micro-batches emula um batch maior; o reset fica por conta do chamador.
- **Level 3:** Onde entram o clipping e o schedule na ordem? Expected: zero_grad, forward, loss, backward, clip, step, schedule; o scheduler avança após o otimizador.
- **Level 4:** Como detectar esse bug pelos logs sem ler o código? Expected: a norma do gradiente cresce passo após passo em um batch fixo onde deveria encolher ou se manter, e a loss oscila com amplitude crescente.
- **Level 4:** Quando pular zero_grad em alguns passos é correto? Expected: acumulação deliberada ao longo de vários micro-batches, com um passo e um zero_grad após o grupo e a loss escalada pelo tamanho do grupo.

## Wrong answers

- "A taxa de aprendizado é alta demais." A taxa é pequena; o gradiente acumulado é o que cresce.
- "Zere os gradientes apenas a cada poucos passos para suavizá-los." Isso é acumulação sem a divisão; o tamanho do passo escala com o tamanho do grupo e a loss oscila.
- "Faça detach da loss a cada passo para parar o acúmulo." Fazer detach interrompe o grafo, não os gradientes armazenados; os buffers de gradiente ainda guardam a soma.

## Taught in

A [lição de depuração](../../../phases/03-deep-learning-core/13-debugging-neural-networks/) reproduz esse bug e o lista primeiro entre os erros comuns de loop de treino, e a [lição de mini framework](../../../phases/03-deep-learning-core/10-mini-framework/) mostra por que gradientes acumulam e o que zero_grad zera.
