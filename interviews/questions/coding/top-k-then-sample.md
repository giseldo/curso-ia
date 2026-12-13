---
id: top-k-then-sample
title: Escreva o passo de amostragem de um loop de geração
card: coding
kind: take-home
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-developer-relations-engineer]
rounds: [coding, take-home]
tags: [sampling, top-k, temperature, generation]
minutes: 20
lessons: [phases/19-capstone-projects/35-gpt-model-assembly]
manuals: []
practice: [top-k-top-p-sampling]
cheatsheet: [bert-gpt-t5, gpt-from-scratch-training]
related: [coding/temperature-knob, coding/top-p-crossing-token]
updated: 2026-11-03
---

Dados os logits da última posição, uma temperatura, um valor de k e um gerador aleatório com seed, escreva a função que sorteia o próximo token. Declare a ordem das operações, como empates são resolvidos e como o sorteio usa exatamente um número aleatório.

## Short answer

Divida os logits pela temperatura, mantenha os k maiores e defina o resto como infinito negativo, aplique softmax e sorteie um índice do resultado. Empates mantêm o menor índice. O sorteio chama o gerador uma vez, calcula a soma acumulada das probabilidades na ordem do vocabulário e retorna o primeiro índice cujo valor acumulado ultrapassa o número aleatório.

## Full answer

### O código

```python
def top_k_filter(logits, k):
    if k >= logits.shape[0]:
        return logits.copy()
    order = np.argsort(-logits, kind="stable")
    keep = order[:k]
    out = np.full_like(logits, -np.inf)
    out[keep] = logits[keep]
    return out


def sample(logits, rng, temperature=1, top_k=None):
    z = logits / temperature
    if top_k is not None:
        z = top_k_filter(z, top_k)
    probs = softmax(z)
    u = rng.random()
    c = np.cumsum(probs)
    hits = np.nonzero(u < c)[0]
    if hits.size:
        return int(hits[0])
    return int(np.nonzero(probs > 0)[0][-1])
```

### A ordem

Temperatura primeiro, depois o filtro, depois o softmax. O filtro precisa ver os logits escalados, porque a escala muda quais tokens detêm a massa quando um corte top-p é adicionado depois. O softmax roda por último para que um token removido tenha probabilidade exatamente zero e os mantidos se renormalizem.

### Empates

Ordenar os logits negados com ordenação estável mantém o menor índice primeiro entre valores iguais. Ordenar crescente e inverter o resultado inverte isso, então o maior índice vence e a saída difere da referência em todo empate.

### Um número aleatório

Um gerador com seed só entrega amostras reproduzíveis se toda chamada consumir o mesmo número de sorteios. A função lê um número uniforme, compara com a soma acumulada e retorna o primeiro cruzamento. Arredondamentos podem deixar o último valor acumulado um fio abaixo de um, então o fallback retorna o último token com probabilidade positiva em vez de falhar.

### Não altere a entrada

O filtro escreve em um novo array. Escrever infinito negativo nos logits do chamador destrói os valores de que o próximo passo, ou um log, ainda precisa.

## Follow-ups

- **Level 2:** O que top-k igual a um produz? Expected: decodificação gulosa, o argmax toda vez.
- **Level 2:** Por que o filtro precisa rodar antes do softmax e não depois? Expected: zerar probabilidades após o softmax deixa uma distribuição que não soma um a menos que seja renormalizada; mascarar os logits faz isso de graça.
- **Level 3:** A lição de montagem mantém o contexto dentro de um comprimento fixo durante a geração. Como? Expected: quando o prompt mais os tokens gerados excedem o comprimento de contexto, os tokens mais antigos são descartados para que a janela ativa caiba.
- **Level 3:** Como fazer duas execuções com uma mesma seed produzirem o mesmo texto? Expected: o mesmo gerador, um sorteio por passo, a mesma regra de empate e a mesma temperatura; qualquer sorteio extra desloca todo token posterior.

## Wrong answers

- "Chame a função choice do gerador com as probabilidades." Funciona, mas consome sorteios de forma diferente entre versões e quebra o contrato de um sorteio que os testes fixam.
- "Aplique a temperatura após o filtro." O filtro então seleciona tokens na temperatura um e o ajuste muda menos que o pretendido.
- "Ordene decrescente invertendo uma ordenação crescente." Logits iguais então mantêm o maior índice, o que contradiz a regra de empate.

## Taught in

A [lição de montagem do GPT](../../../phases/19-capstone-projects/35-gpt-model-assembly/) descreve o passo de geração como temperatura, máscara top-k, softmax e sorteio multinomial, e a [prática de amostragem](../../../practice/top-k-top-p-sampling/) fixa a ordem, a regra de empate e o sorteio único.
