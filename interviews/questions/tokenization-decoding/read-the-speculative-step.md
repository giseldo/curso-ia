---
id: read-the-speculative-step
title: Leia um passo especulativo e defenda cada linha
card: tokenization-decoding
kind: code-reading
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [coding, ml-depth]
tags: [speculative-decoding, rejection-sampling, residual-distribution, bonus-token, code-reading]
minutes: 12
lessons: [phases/07-transformers-deep-dive/16-speculative-decoding, phases/10-llms-from-scratch/25-speculative-decoding]
manuals: []
practice: [speculative-decoding-acceptance]
cheatsheet: [speculative-decoding]
related: []
updated: 2026-11-03
---

Leia este passo especulativo didático da lição. `q_model` é o verificador e `p_model` é o draft; cada um retorna um vetor de probabilidades para o próximo token dado um prefixo.

```python
def spec_step(prefix, q_model, p_model, N, rng):
    drafts, p_probs = [], []
    ctx = list(prefix)
    for _ in range(N):
        p_dist = p_model(ctx)
        d = sample(p_dist, rng)
        drafts.append(d)
        p_probs.append(p_dist[d])
        ctx.append(d)

    q_dists = [q_model(prefix + drafts[:i]) for i in range(N + 1)]

    for i, d in enumerate(drafts):
        u = rng.random()
        if u < min(1.0, q_dists[i][d] / p_probs[i]):
            prefix = prefix + [d]
        else:
            res = residual_dist(q_dists[i], p_model(prefix))
            prefix = prefix + [sample(res, rng)]
            return prefix
    return prefix + [sample(q_dists[N], rng)]
```

Por que `q_dists` guarda N mais 1 entradas, o que acontece quando o primeiro token do draft falha no teste e por que o resíduo usa `p_model(prefix)` em vez de `p_probs[i]`?

## Short answer

O verificador fornece uma distribuição em cada posição rascunhada e mais uma, N mais 1 no total, porque quando todo draft é aceito a distribuição extra fornece um token bônus sem custo adicional do verificador. Na primeira rejeição na posição i, o código amostra do resíduo, a parte positiva da distribuição do verificador menos a do draft, renormalizada, anexa esse token e retorna, de modo que todo draft posterior é descartado. O resíduo precisa da distribuição inteira do draft naquela posição, um vetor, e `p_probs[i]` guardava apenas a probabilidade escalar do token que foi rascunhado.

## Full answer

### Por que a regra é exata

Aceitar um token rascunhado com probabilidade `min(1, q(d) / p(d))` e caso contrário amostrar de `(q - p)` truncado em zero e renormalizado gera amostras distribuídas exatamente como q. O teorema vale por pior que p seja: um draft ruim rejeita com mais frequência, e a distribuição de saída não se move. Esse é o único motivo pelo qual o método é permitido em produção. É uma otimização de latência sem troca de qualidade.

### Por que N mais 1 distribuições do verificador

O verificador é consultado no prefixo mais os i primeiros drafts para i de zero a N. As primeiras N distribuições julgam os drafts. A última é a própria distribuição de próximo token do verificador após todos os N drafts; se tudo foi aceito ela é gratuita, e o passo emite N mais 1 tokens a partir de uma única passada do verificador. No código didático as N mais 1 chamadas representam um único forward pass em batch sobre o prefixo mais os drafts.

### O ramo de rejeição

Retorne após a primeira rejeição. Posições depois dela foram rascunhadas sobre um contexto que agora se sabe estar errado, então suas distribuições do verificador não servem para a sequência que está sendo gerada. O passo sempre produz pelo menos um token, a amostra residual, e no máximo N mais 1.

### O resíduo precisa de um vetor

`residual_dist(q, p)` subtrai as duas distribuições elemento a elemento, trunca negativos para zero e renormaliza. `p_probs[i]` é um único número, a probabilidade do draft para o token rascunhado, suficiente para o teste de aceitação e não para o resíduo. A chamada `p_model(prefix)` recalcula a distribuição completa do draft na posição sendo corrigida; em uma implementação real as distribuições do draft são mantidas do loop de rascunho em vez de serem recalculadas.

### O caso greedy

Na temperatura zero a regra colapsa para uma comparação: aceite se o token rascunhado for igual ao argmax do verificador, caso contrário emita o argmax e pare.

### Como você testaria isso

Execute o passo 10,000 vezes e compare o histograma dos tokens produzidos com amostras diretas de q; um teste qui-quadrado passa dentro do erro amostral. Depois perturbe p para longe de q e observe a taxa de aceitação cair enquanto o histograma permanece igual.

## Follow-ups

- **Level 3:** `p_probs[i]` é zero e o código divide por ele. Isso pode acontecer? Expected: não, o token foi amostrado de p então sua probabilidade é positiva; a versão de produção ainda protege a divisão e aceita quando p é zero.
- **Level 3:** Quando `residual_dist` divide por zero, e o que deve retornar? Expected: quando q não é maior que p em lugar nenhum, o que significa que os dois são iguais; retorne o próprio q.
- **Level 4:** O que a única passada em batch do verificador faz com as chaves e valores armazenados do verificador? Expected: ela os estende em N entradas, e uma rejeição na posição j precisa reverter o comprimento lógico para o prefixo aceito mais a correção.
- **Level 4:** Quantos tokens um passo emite no mínimo e no máximo? Expected: um, a amostra residual em uma rejeição imediata; N mais 1 quando todo draft é aceito e o token bônus é amostrado.

## Wrong answers

- "Aceite um draft sempre que o verificador der a ele uma probabilidade acima de um limiar." Um limiar altera a distribuição de saída; o teste da razão com o resíduo é o que a mantém exata.
- "Em uma rejeição, reamostre da distribuição do verificador naquela posição." Isso dá peso excessivo a tokens que o draft já favorecia; o resíduo remove exatamente essa massa.
- "Descarte o token bônus por segurança." Ele é uma amostra da própria distribuição do verificador e não custa nada; descartá-lo desperdiça um token por passo.

## Taught in

A [lição de decodificação especulativa](../../../phases/07-transformers-deep-dive/16-speculative-decoding/) traz esse passo e a verificação de distribuição, e a [lição de decodificação especulativa da Fase 10](../../../phases/10-llms-from-scratch/25-speculative-decoding/) enuncia o caso greedy e a regra de rejeição.
