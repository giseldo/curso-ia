---
id: attention-shape-bug
title: A atenção roda, mas o contexto vem com shape errado
card: transformers
kind: debug
level: 2
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [debugging, coding]
tags: [attention, shapes, broadcasting, encoder-decoder, testing]
minutes: 8
lessons: [phases/05-nlp-foundations-to-advanced/10-attention-mechanism, phases/07-transformers-deep-dive/02-self-attention-from-scratch]
manuals: []
practice: [scaled-dot-product-attention]
cheatsheet: [transformers-attention]
related: [transformers/query-key-value-lookup]
updated: 2026-11-03
---

Um módulo de atenção entre um encoder e um decoder roda sem nenhuma exceção, mas a acurácia do modelo fica lentamente atrás da implementação de referência. Quando você imprime o tensor de contexto, a segunda dimensão dele reflete o tamanho do encoder e não o do decoder. Explique o diagnóstico.

## Short answer

Um módulo que roda e ainda assim produz o shape errado é um bug de broadcast, e um broadcast silencioso é o pior bug de atenção porque degrada a acurácia em vez de quebrar. Escreva os shapes esperados primeiro: scores e pesos são batch por comprimento do decoder por comprimento do encoder, e o contexto é batch por comprimento do decoder pela largura do estado do encoder. Depois encontre o matmul cujos operandos foram trocados ou não transpostos, corrija com um transpose ou reshape e adicione asserts nos shapes e na soma dos pesos igual a um.

## Full answer

### A tabela de shapes

| Tensor | Shape |
|---|---|
| Estados do encoder H | (T_enc, d_h); d_h é o dobro do hidden size em um encoder bidirecional |
| Estado do decoder s | (d_s,) |
| Score para uma posição do encoder | escalar |
| Pesos após a softmax | (T_enc,) para um passo do decoder |
| Vetor de contexto | (d_h,), o mesmo shape de um estado do encoder |

Em batch ao longo dos passos do decoder, os pesos são `(batch, T_dec, T_enc)` e o contexto é `(batch, T_dec, d_h)`.

### Como o shape errado aparece

O contexto é `weights @ H`. Se o código montou os scores como `H @ H.T` porque o tensor de query foi substituído pelos estados do encoder, os shapes ainda multiplicam e o resultado tem o comprimento do encoder onde deveria estar o comprimento do decoder. Nada levanta exceção. Camadas seguintes fazem broadcast ou reshape do tensor e a loss continua caindo, só que mais devagar.

### Os passos do diagnóstico

1. Imprima o shape de cada tensor intermediário e compare com a tabela.
2. Verifique a fórmula do score. Na forma aditiva, o vetor de projeção colapsa um vetor da dimensão de atenção em um escalar; na forma por produto escalar (dot), query e key precisam ter a mesma largura, e um encoder bidirecional dobra a largura da key, então o dot falha a menos que uma matriz W fique entre eles.
3. Verifique qual estado do decoder alimenta a query. Uma formulação clássica usa o estado antes do passo atual e a outra usa o estado depois dele. Misturá-las gera gradientes sutilmente errados que são muito difíceis de enxergar.
4. Corrija com um transpose, reshape ou projeção. Recuse qualquer correção que apenas silencie a incompatibilidade com broadcasting.

### O teste de regressão

```text
assert output.shape == (batch, T_dec, d_h)
assert weights.shape == (batch, T_dec, T_enc)
assert weights.sum(dim=-1) is close to 1
```

A terceira linha pega uma softmax aplicada no eixo errado, que é o outro bug silencioso dessa camada.

## Follow-ups

- **Level 2:** Qual teste único pega a maioria dos bugs de atenção? Expected: os pesos têm shape batch por comprimento do decoder por comprimento do encoder e somam um ao longo do último eixo.
- **Level 2:** A matriz de scores sai quadrada na dimensão do encoder. O que aconteceu? Expected: as keys foram pontuadas contra elas mesmas; o tensor de query foi substituído pelos estados do encoder.
- **Level 3:** Por que o score por produto escalar simples falha com um encoder bidirecional? Expected: o estado do encoder tem o dobro da largura oculta, então não bate mais com o estado do decoder; use a forma geral com uma matriz entre eles.
- **Level 3:** Por que a convenção de estado é um problema de gradiente e não de shape? Expected: ambos os estados têm o mesmo shape, então nada falha; o gradiente flui para o passo errado e o modelo aprende um alinhamento levemente errado.

## Wrong answers

- "Faça reshape da saída para o shape esperado e continue." Os valores lá dentro estão errados; um reshape apenas esconde a incompatibilidade.
- "Abaixe a learning rate; o modelo só está instável." A execução não está instável; ela está calculando a grandeza errada.
- "Adicione uma máscara para corrigir o shape." Uma máscara muda quais posições recebem peso, não o layout do tensor.

## Taught in

A [lição de mecanismo de atenção](../../../phases/05-nlp-foundations-to-advanced/10-attention-mechanism/) traz a tabela de shapes e o roteiro de depuração de shapes, e a [lição de self-attention](../../../phases/07-transformers-deep-dive/02-self-attention-from-scratch/) traz as projeções.
