---
id: cosine-is-the-default
title: Por que a busca vetorial ranqueia por cosseno
card: rag
kind: concept
level: 1
roles: [applied-ai-engineer, ai-data-engineer]
rounds: [screen, ml-breadth]
tags: [embeddings, cosine, vector-search]
minutes: 5
lessons: [phases/11-llm-engineering/06-rag, phases/05-nlp-foundations-to-advanced/13-question-answering]
manuals: []
practice: [cosine-top-k]
cheatsheet: [embeddings-vector-search]
related: []
updated: 2026-11-03
---

Você escreve a etapa de busca de um pipeline de recuperação. Um colega de equipe quer ranquear os chunks pelo produto escalar (dot product) bruto entre o vetor da query e o vetor de cada chunk. O que você usa no lugar, e quando o produto escalar é a escolha certa?

## Short answer

Use a similaridade de cosseno, que é o produto escalar dividido pelos comprimentos dos dois vetores. Ela mede apenas o ângulo, então um chunk longo e um chunk curto competem pela direção e não pelo tamanho. O produto escalar bruto só é certo quando o comprimento do vetor carrega significado que você quer recompensar.

## Full answer

### Três medidas

| Medida | O que faz | Comportamento |
|---|---|---|
| Cosseno | o cosseno do ângulo entre dois vetores, de -1 a 1 | ignora o comprimento, o padrão para recuperação |
| Produto escalar | a soma dos produtos de cada par de valores | vetores mais longos pontuam mais alto |
| Distância L2 | a distância em linha reta entre os dois pontos | menor é mais próximo, sensível ao comprimento |

O cosseno normaliza pelo comprimento, então chunks de tamanhos diferentes são comparados apenas pela direção. Quando alguém fala em busca vetorial, quase sempre quer dizer cosseno.

### O código

```python
def cosine_similarity(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(x * x for x in b))
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return dot / (norm_a * norm_b)
```

A guarda retorna zero quando um vetor não tem comprimento, para que um chunk vazio não cause divisão por zero.

### Quando os dois concordam

Muitos modelos de embedding retornam vetores de comprimento unitário, ou quem chama pede saída normalizada. A lição de question answering codifica com normalização ligada e depois ranqueia usando uma multiplicação matricial simples. Com vetores unitários o produto escalar é igual ao cosseno, então a operação mais barata dá a mesma ordem.

## Follow-ups

- **Level 1:** O que significam os valores 1, 0 e -1 para o cosseno? Expected: mesma direção, ortogonais e direções opostas.
- **Level 2:** Seu embedder retorna vetores unitários. A escolha ainda importa? Expected: não, porque com vetores unitários o produto escalar e o cosseno são iguais, motivo pelo qual a lição normaliza e depois aplica uma multiplicação matricial.
- **Level 2:** Por que a distância L2 trata um chunk longo e um curto de forma diferente? Expected: ela mede a distância em linha reta, então um vetor mais longo fica mais distante mesmo quando aponta para o mesmo lado.
- **Level 3:** Quando você optaria pelo dot product bruto de propósito? Expected: quando o modelo foi treinado para que o comprimento carregue um sinal, como mais conteúdo em um documento mais longo, e você quer esse sinal no ranqueamento.

## Wrong answers

- "O produto escalar e o cosseno dão a mesma ordem." Apenas quando todo vetor tem o mesmo comprimento; caso contrário vetores mais longos vencem no produto escalar.
- "Um cosseno menor significa uma correspondência mais próxima." Um cosseno maior significa um ângulo menor; menor é mais próximo apenas para uma distância como L2.
- "Use o que o banco vetorial tiver como padrão." A medida precisa bater com a forma como os vetores foram produzidos e normalizados, então verifique o embedder antes do banco.

## Taught in

A lição [RAG](../../../phases/11-llm-engineering/06-rag/) define as três medidas e a guarda, e a lição [question answering](../../../phases/05-nlp-foundations-to-advanced/13-question-answering/) ranqueia vetores normalizados com um produto de matrizes.
