---
id: top-p-crossing-token
title: Nucleus sampling que descarta o token que atinge p
card: coding
kind: debug
level: 3
roles: [applied-ai-engineer, inference-engineer, ai-developer-relations-engineer]
rounds: [coding, debugging]
tags: [sampling, top-p, nucleus, generation]
minutes: 10
lessons: [phases/19-capstone-projects/35-gpt-model-assembly]
manuals: []
practice: [top-k-top-p-sampling]
cheatsheet: [bert-gpt-t5]
related: [coding/top-k-then-sample, coding/temperature-knob]
updated: 2026-11-03
---

Um filtro nucleus é revisado porque um time de produto diz que valores pequenos de p geram uma distribuição vazia em alguns prompts:

```python
def top_p_filter(logits, p):
    probs = softmax(logits)
    c = np.cumsum(probs)
    out = np.where(c <= p, logits, -np.inf)
    return out
```

Encontre os dois bugs e explique como o filtro precisa interagir com a temperatura no amostrador completo.

## Short answer

A soma acumulada roda na ordem do vocabulário em vez da ordem decrescente de probabilidade, então o conjunto mantido não é o prefixo mais provável. A comparação também descarta o token que faz a soma atingir p, o que para um p pequeno não deixa nada e gera uma distribuição vazia. Ordene por probabilidade primeiro, mantenha o menor prefixo cuja soma atinge p incluindo o token que cruza o limiar, e rode o filtro nos logits escalados pela temperatura.

## Full answer

### Bug um: a ordem

Nucleus sampling mantém o menor conjunto de tokens mais prováveis cuja massa atinge p. Isso exige ordenar por probabilidade, maior primeiro, antes da soma acumulada. Na ordem do vocabulário a soma cruza p em um ponto arbitrário e o conjunto mantido é um prefixo do vocabulário, não do ranqueamento.

### Bug dois: o token de cruzamento

O token cuja adição faz a soma acumulada atingir p faz parte do núcleo. Uma comparação estrita o exclui. Quando o token de topo sozinho carrega mais massa que p, nada passa e o softmax de tudo infinito negativo dá NaN. Mantenha o prefixo até e incluindo o primeiro índice em que a soma é pelo menos p, e se arredondamentos impedirem a soma de atingir p, mantenha todos os tokens.

### A correção

```python
def top_p_filter(logits, p):
    probs = softmax(logits)
    order = np.argsort(-probs, kind="stable")
    c = np.cumsum(probs[order])
    cut = np.searchsorted(c, p, side="left")
    keep = order[: min(cut + 1, logits.shape[0])]
    out = np.full_like(logits, -np.inf)
    out[keep] = logits[keep]
    return out
```

A ordenação estável nas probabilidades negadas mantém o menor índice primeiro em empates.

### A temperatura vem primeiro

O amostrador completo divide pela temperatura, aplica top-k, aplica top-p a esse resultado e calcula o softmax por último. Se a temperatura for aplicada depois dos filtros, o núcleo é escolhido na temperatura um e um ajuste mais alto ou mais baixo muda menos do que o usuário pediu. A lição de montagem lista nucleus sampling como extensão do seu loop de geração top-k, com a verificação de que as probabilidades mantidas somam pelo menos p.

## Follow-ups

- **Level 3:** Por que o filtro retorna logits com infinito negativo em vez de probabilidades? Expected: para que o softmax final renormalize os tokens mantidos e dê zero exato aos removidos, e para que top-k e top-p componham.
- **Level 3:** O que p igual a um mantém? Expected: todo token, a menos que arredondamentos deixem a soma curta, caso em que se aplica a regra de manter todos os tokens.
- **Level 4:** Top-k e top-p estão ambos definidos. Qual age primeiro e por quê importa? Expected: top-k primeiro, depois top-p nos sobreviventes; a ordem inversa pode manter outro conjunto porque a massa do núcleo é calculada sobre candidatos diferentes.

## Wrong answers

- "Use comparação estrita para nunca exceder p." A definição é o menor prefixo que atinge p; excluir o token de cruzamento a quebra e pode deixar um conjunto vazio.
- "Faça a soma acumulada na ordem de índice; o vocabulário já é ordenado por frequência." Ids de tokens não são ordenados por probabilidade para um dado contexto.
- "Aplique a temperatura depois do filtro para o núcleo ficar estável." O núcleo então é escolhido na temperatura errada e o controle perde a maior parte do efeito.

## Taught in

A [lição de montagem do GPT](../../../phases/19-capstone-projects/35-gpt-model-assembly/) adiciona nucleus sampling ao lado de top-k nos exercícios, e a [prática de amostragem](../../../practice/top-k-top-p-sampling/) fixa o token de cruzamento e a ordem das operações.
