---
id: read-the-tiled-softmax
title: Leia a softmax corrente e encontre a linha frágil
card: transformers
kind: code-reading
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [coding, ml-depth]
tags: [flash-attention, online-softmax, running-max, numerical-stability, code-reading]
minutes: 12
lessons: [phases/07-transformers-deep-dive/12-kv-cache-flash-attention]
manuals: []
practice: [flash-attention-online-softmax]
cheatsheet: [attention-variants]
related: [transformers/flash-attention-is-exact]
updated: 2026-11-03
---

Leia esta função da lição. Ela calcula a saída da atenção para uma query contra keys e values em blocos de quatro.

```python
def tiled_softmax_dot(q, K, V, tile=4):
    m = float("-inf")
    s = 0.0
    out = [0.0] * len(V[0])
    for start in range(0, len(K), tile):
        k_block = K[start:start + tile]
        v_block = V[start:start + tile]
        scores = [sum(qi * ki for qi, ki in zip(q, k)) for k in k_block]
        new_m = max(m, *scores)
        exp_old = math.exp(m - new_m) if m != float("-inf") else 0.0
        exp_new = [math.exp(sc - new_m) for sc in scores]
        s = s * exp_old + sum(exp_new)
        for j in range(len(out)):
            out[j] = out[j] * exp_old + sum(e * v[j] for e, v in zip(exp_new, v_block))
        m = new_m
    return [o / s for o in out]
```

Explique o papel de `exp_old`, argumente que o resultado é igual ao `softmax(qK^T) V` de passo único e aponte a entrada que faz esse código produzir NaN.

## Short answer

O loop mantém um máximo corrente `m` e uma soma corrente `s` sobre os blocos vistos até o momento. Quando um bloco eleva o máximo, `exp_old` é a exponencial do máximo antigo menos o novo, e ele reescalona a soma e a saída parcial para que todo termo anterior fique expresso em relação ao novo máximo; um bloco que não eleva o máximo dá `exp_old` igual a um. No fim cada peso é a exponencial do seu score menos o máximo global, dividida pela soma global, o que é exatamente a softmax estável. A entrada frágil é um primeiro bloco cujos scores são todos menos infinito, como seria um bloco totalmente mascarado: `new_m` permanece menos infinito e `exp_new` avalia menos infinito menos menos infinito, o que dá NaN.

## Full answer

### O invariante

Após cada bloco, `out` guarda a soma sobre todas as keys vistas até então de `exp(score - m) * v`, e `s` guarda a soma de `exp(score - m)`, ambos relativos ao `m` atual. A identidade que torna o reescalonamento correto é

```text
exp(score - m_new) = exp(score - m_old) * exp(m_old - m_new)
```

então multiplicar os acumuladores antigos por `exp(m_old - m_new)` os move para o novo ponto de referência sem tocar em nenhum score individual novamente. O primeiro bloco não tem referência antiga, razão pela qual `exp_old` é zero quando `m` ainda é menos infinito: os acumuladores vazios não contribuem com nada.

### Por que a divisão final é exata

A divisão por `s` acontece uma vez, no fim, com o máximo global em cada exponencial. Essa é a definição de uma softmax numericamente estável sobre a linha inteira, calculada sem nunca segurar a linha inteira. O conjunto de trabalho é um bloco de keys e values e um vetor de saída. O kernel real faz isso por bloco de queries, com blocos de keys e values transmitidos pela memória on-chip, e escreve cada bloco de saída uma única vez.

### O NaN

Um kernel causal pula blocos que ficam inteiramente acima da diagonal; um kernel que aplica a máscara definindo scores como menos infinito precisa proteger o caso em que todo score do bloco é menos infinito. Aqui `max(-inf, -inf, ...)` é menos infinito, e `exp(-inf - (-inf))` é NaN, que então envenena `s` e `out`. A proteção: pular um bloco cujo máximo é menos infinito, ou testar `new_m` antes de calcular `exp_new`.

### O que um revisor testa

1. Igualdade com a softmax de passo único em entradas aleatórias, dentro da tolerância de ponto flutuante.
2. Um segundo bloco cujos scores são todos menores que o máximo do primeiro bloco, para exercitar o caminho de reescalonamento com `exp_old` igual a um.
3. Um bloco cujos scores são todos maiores, para que `exp_old` seja menor que um e os termos anteriores encolham.
4. Um primeiro bloco totalmente mascarado, que não pode produzir NaN.

## Follow-ups

- **Level 3:** O que um bloco (tile) menor custa e compra? Expected: mais passos de reescalonamento e mais sobrecarga de loop contra um conjunto de trabalho menor no chip; o kernel real escolhe o bloco para caber na memória on-chip.
- **Level 3:** Por que `exp_old` é definido como zero e não um no primeiro bloco? Expected: não há termo anterior para carregar; os acumuladores estão vazios, e `exp(-inf - new_m)` seria zero de qualquer jeito para um `new_m` finito.
- **Level 4:** Como a máscara causal muda o loop em um kernel de produção? Expected: blocos totalmente acima da diagonal são pulados em vez de mascarados, e blocos parcialmente mascarados aplicam menos infinito por entrada antes de calcular o máximo.
- **Level 4:** De onde o backward pass obtém os valores da softmax de que precisa? Expected: ele os recalcula a partir do máximo da linha e da soma da linha armazenados em vez de guardar a matriz N por N.

## Wrong answers

- "`exp_old` é um fator de decaimento como uma learning rate." Ele é uma mudança exata de ponto de referência; a saída é idêntica à fórmula de passo único.
- "Você poderia armazenar os scores e normalizar no fim." Isso armazena a linha inteira, que é o custo de memória que o kernel existe para evitar.
- "Cada bloco deveria ser normalizado pela própria soma." Uma normalização por bloco quebra a softmax global; apenas a divisão final está correta.

## Taught in

A [lição de KV cache e Flash Attention](../../../phases/07-transformers-deep-dive/12-kv-cache-flash-attention/) traz essa função como o passo de construção da softmax em blocos.
