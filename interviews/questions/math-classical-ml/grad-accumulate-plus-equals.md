---
id: grad-accumulate-plus-equals
title: Por que o autograd soma gradientes em vez de sobrescrever
card: math-classical-ml
kind: code-reading
level: 2
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [coding, ml-depth]
tags: [autodiff, chain-rule, gradient-accumulation, gradient-checking]
minutes: 8
lessons: [phases/01-math-foundations/05-chain-rule-and-autodiff]
manuals: []
practice: [mlp-backprop]
cheatsheet: [calculus-optimization]
related: [math-classical-ml/reverse-mode-one-pass, math-classical-ml/gradient-check-step-size]
updated: 2026-11-03
---

Esta é a operação de multiplicação de um pequeno motor de autograd.

```python
def __mul__(self, other):
    other = other if isinstance(other, Value) else Value(other)
    out = Value(self.data * other.data, (self, other), '*')
    def _backward():
        self.grad += other.data * out.grad
        other.grad += self.data * out.grad
    out._backward = _backward
    return out
```

Um contribuidor substitui ambos os `+=` por `=`, com o comentário de que um gradiente deve ser atribuído, não somado. O loop de treino de XOR ainda roda e a loss ainda cai. O que a mudança quebrou, e como você prova isso em um pequeno teste?

## Short answer

Um valor que alimenta duas ou mais operações recebe um gradiente de cada consumidor, e a regra da cadeia diz que essas contribuições se somam. Com atribuição, o último consumidor a executar sobrescreve os outros, de modo que todo nó compartilhado recebe um gradiente errado, incluindo cada peso que a loss somada usa uma vez por amostra. Um gradient check numérico expõe o erro em uma chamada.

## Full answer

### O que a regra da cadeia diz sobre nós compartilhados

Quando y depende de x por dois caminhos, a derivada de y em relação a x é a soma das derivadas ao longo de cada caminho. No motor, um nó usado duas vezes tem duas closures que escrevem no seu `grad`. A ordem topológica executa todo consumidor antes de o nó passar seu gradiente para os próprios filhos, então ambas as closures executam, e a segunda precisa somar à primeira.

### Por que o loop ainda rodou

No loop de XOR a loss é a soma de quatro erros quadráticos, um por amostra, e todo peso participa de todos os quatro passos forward. Com atribuição, cada peso mantém apenas a contribuição da amostra que rodou por último. Essa ainda é uma direção que frequentemente aponta para baixo, então a loss se move. Mesmo assim, o gradiente está errado para todos os parâmetros.

### O teste de uma linha

```python
x = Value(3.0)
y = x * x
y.backward()
```

Aqui `self` e `other` são o mesmo objeto. O gradiente correto de x ao quadrado em 3 é 6.0. As duas closures somam 3.0 cada uma, o que dá 6.0. Com atribuição o resultado é 3.0. O `gradient_check` da lição faz o mesmo trabalho para qualquer expressão: ele compara o motor com uma diferença finita centrada e relata a diferença, que deve ficar bem abaixo de 1e-5.

### O outro lado da mesma regra

Como os gradientes se somam, o loop de treino precisa definir todo `grad` de volta para 0.0 antes de cada chamada backward. A lição faz isso com um loop sobre os parâmetros. Um framework faz o mesmo com uma chamada zero_grad. Ambos os hábitos vêm do mesmo fato: o armazenamento de gradiente é um acumulador.

## Follow-ups

- **Level 2:** Por que o laço de treino deve zerar cada gradiente antes do backward? Expected: gradientes acumulam, então um segundo backward empilharia sobre o primeiro; o loop define o grad de cada parâmetro como 0.0.
- **Level 3:** Escreva a menor expressão que falha com atribuição. Expected: um valor multiplicado por si mesmo; o gradiente em 3 deve ser 6.0, e atribuição dá 3.0.
- **Level 3:** Por que a ordem topológica importa para esse bug? Expected: todos os consumidores de um nó devem rodar antes que o nó passe o gradiente adiante; com atribuição a resposta depende de qual consumidor rodou por último.
- **Level 4:** Onde a mesma regra de acumulação aparece em um framework que você usa? Expected: o grad de um tensor acumula entre usos e entre chamadas backward, razão pela qual o zero_grad do otimizador roda antes de cada passo.

## Wrong answers

- "Atribuição está certa porque cada nó tem um pai." Um nó que alimenta duas operações tem dois consumidores no grafo, e um peso em uma loss somada tem um consumidor por amostra.
- "A loss ainda cai, então os gradientes estão corretos." Um gradiente errado ainda pode apontar parcialmente para baixo. Só uma verificação numérica prova isso.
- "Use uma média móvel em vez de uma soma." A regra da cadeia soma as contribuições dos caminhos. Uma média divide o gradiente verdadeiro pelo número de consumidores.

## Taught in

A [lição de regra da cadeia e autodiff](../../../phases/01-math-foundations/05-chain-rule-and-autodiff/) constrói a classe Value e o gradient check que pega esse bug.
