---
id: query-key-value-lookup
title: Explique query, key e value em um minuto
card: transformers
kind: concept
level: 1
roles: [applied-ai-engineer, ai-data-engineer, ai-developer-relations-engineer, inference-engineer]
rounds: [screen, ml-breadth]
tags: [attention, query-key-value, encoder-decoder, self-attention]
minutes: 6
lessons: [phases/05-nlp-foundations-to-advanced/10-attention-mechanism, phases/07-transformers-deep-dive/02-self-attention-from-scratch]
manuals: []
practice: [scaled-dot-product-attention]
cheatsheet: [transformers-attention]
related: []
updated: 2026-11-03
---

Um novo colega já leu a palavra "atenção" cem vezes e ainda não consegue dizer o que é uma query, uma key ou um value. Explique os três para ele em um minuto. Depois diga o que mudou entre a formulação clássica de 2014 e o mecanismo dentro de um transformer.

## Short answer

A atenção é uma consulta suave (soft lookup). Cada token produz uma query que pede informação, uma key que diz o que o token guarda e um value que o token entrega quando é escolhido. A query é pontuada contra toda key, os scores passam por uma softmax e a saída é a soma ponderada dos values. Na versão de 2014 a query era o estado do decoder e as keys e os values eram os mesmos estados do encoder; um transformer tira todos os três de uma mesma sequência por meio de três projeções aprendidas.

## Full answer

### As três projeções

Para uma sequência X de n tokens com d dimensões cada:

```text
Q = X @ Wq    (n, dk)   what each token looks for
K = X @ Wk    (n, dk)   what each token contains
V = X @ Wv    (n, dv)   what each token returns when picked
scores = Q @ K.T        (n, n)
```

A linha i da matriz de scores é a visão de um token sobre toda a sequência. A softmax transforma a linha em pesos que somam um. A saída para o token i é a soma ponderada de todos os vetores de value.

### A imagem do banco de dados

Um banco de dados real casa uma query com uma key e retorna um value. A atenção casa uma query com toda key por meio de um score de similaridade e retorna uma mistura de todos os values. A mistura é o que permite ao modelo combinar informação de várias posições em um único passo.

### O que a versão de 2014 tinha

A atenção encoder-decoder de 2014 usava o estado anterior do decoder como query e o pontuava contra cada estado oculto do encoder. O vetor de contexto era a média ponderada desses mesmos estados do encoder. Naquele desenho as keys e os values eram a mesma coisa. Duas funções de score eram comuns: um score aditivo que passa o par por uma tanh e um vetor aprendido, e um score multiplicativo que faz um produto escalar. A correção de três linhas quebrou o gargalo de tamanho fixo do encoder-decoder.

### O que um transformer mudou

A self-attention consulta uma sequência contra ela mesma e separa keys de values com projeções aprendidas diferentes. A multi-head attention roda várias dessas em paralelo. A soma ponderada de values é a mesma ideia. A função de score muda: o score aditivo com tanh e o produto escalar simples dão lugar a um produto escalar dividido pela raiz quadrada da largura da key.

## Follow-ups

- **Level 1:** Qual shape a saída tem para um token? Expected: a dimensão do value, porque a saída é uma soma ponderada de vetores de value.
- **Level 2:** Por que dar projeções separadas para keys e values? Expected: um token pode ser encontrado por um tipo de informação e retornar outro tipo.
- **Level 2:** Por que o score multiplicativo direto exige que query e key tenham a mesma dimensão? Expected: um produto escalar só é definido para vetores de mesmo comprimento; a forma geral insere uma matriz W para remover essa restrição.
- **Level 3:** Cite a armadilha de convenção entre as duas funções clássicas de score. Expected: uma usa o estado do decoder antes do passo atual e a outra usa o estado depois dele; misturá-las produz gradientes sutilmente errados.

## Wrong answers

- "A key e o value precisam ser o mesmo vetor." Eles eram na versão clássica, mas um transformer aprende projeções separadas para eles.
- "A atenção escolhe o único token que melhor casa." A softmax dá um peso a cada posição e a saída mistura todos os values.
- "A query vem do encoder." Na atenção encoder-decoder a query vem do decoder e as keys e values vêm do encoder.

## Taught in

A [lição de mecanismo de atenção](../../../phases/05-nlp-foundations-to-advanced/10-attention-mechanism/) constrói a versão clássica e a [lição de self-attention](../../../phases/07-transformers-deep-dive/02-self-attention-from-scratch/) constrói as projeções.
