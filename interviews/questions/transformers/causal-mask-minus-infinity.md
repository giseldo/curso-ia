---
id: causal-mask-minus-infinity
title: De onde vem o triângulo de menos infinito
card: transformers
kind: concept
level: 2
roles: [inference-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [ml-depth, coding]
tags: [causal-mask, softmax, decoder, prefix-average]
minutes: 8
lessons: [phases/07-transformers-deep-dive/07-gpt-causal-language-modeling, phases/19-capstone-projects/33-multihead-self-attention, phases/19-capstone-projects/34-transformer-block]
manuals: []
practice: []
cheatsheet: [transformers-attention, gpt-from-scratch-training]
related: []
updated: 2026-11-03
---

Um decoder não pode ler tokens que vêm depois da posição atual. Um colega propõe rodar a softmax primeiro e depois zerar os pesos das posições posteriores. Por que isso está errado e de onde realmente vem o famoso triângulo de menos infinito?

## Short answer

Zerar pesos após a softmax deixa linhas que não somam mais um, e os tokens posteriores já influenciaram a normalização. A máscara soma menos infinito aos scores antes da softmax, então a exponencial resulta em zero exato ali e cada linha é uma distribuição apenas sobre o passado. O triângulo não é um remendo na atenção: uma média móvel causal é uma matriz triangular inferior normalizada por linha, e a máscara é esse mesmo padrão de zeros escrito no domínio de entrada da softmax.

## Full answer

### Três estágios, um invariante

Comece com o resumo causal mais simples: a posição i vira a média das posições 0 até i. Como matriz:

```python
A = np.tril(np.ones((n, n)))
A = A / A.sum(axis=1, keepdims=True)
out = A @ X
```

Os zeros acima da diagonal são a causalidade. Nada foi mascarado; o futuro nunca esteve na soma.

Agora substitua os uns por scores aprendidos S. As linhas não somam mais um, então normalize cada linha com uma softmax. Uma softmax nunca gera um zero exato, então as entradas futuras precisam entrar como menos infinito, porque `exp(-inf) = 0`:

```python
S = S + np.triu(np.full((n, n), -np.inf), k=1)
A = softmax(S, axis=1)
```

Por fim, deixe os scores dependerem dos tokens: `S = Q @ K.T / sqrt(d_k)`. Máscara, softmax, matmul. A máscara sobreviveu da média; ela nunca foi adicionada à atenção.

### Por que menos infinito e não zero

Um score de zero ainda recebe peso `exp(0) = 1` antes da normalização. Apenas menos infinito dá peso zero.

### O que isso compra em tempo de treinamento

Com a máscara no lugar, um forward pass sobre uma sequência de N tokens gera N previsões de próximo token, cada uma tendo visto apenas o seu passado. É por isso que o treinamento é paralelo ao longo da sequência. Sem a máscara, o modelo lê seu próprio alvo e a loss colapsa enquanto o modelo não aprende nada útil.

### Como um bloco de produção armazena isso

Registre a máscara como um buffer na construção, dimensionada para o contexto máximo, e fatie o canto superior esquerdo (T, T) no momento do forward. Assim ela fica no mesmo dispositivo dos pesos e nunca entra no grafo de gradientes. Reconstruí-la a cada chamada transforma a máscara em um ponto quente do alocador em contextos longos.

## Follow-ups

- **Level 2:** Por que não multiplicar os scores futuros por zero? Expected: um score zero ainda recebe peso `exp(0)` antes da normalização, então o futuro ainda contribui.
- **Level 2:** Onde a máscara mora em um bloco real e por quê? Expected: em um buffer registrado no comprimento máximo de contexto, fatiado a cada forward pass, para ficar no dispositivo certo e não ser alocado a cada chamada.
- **Level 3:** Um encoder precisa desse triângulo? Expected: não, um encoder é bidirecional; ele precisa de uma máscara de padding, que também usa menos infinito, mas segue o batch, não a diagonal.
- **Level 3:** O que a máscara tem a ver com treinamento paralelo? Expected: ela permite que um passo produza todas as previsões de próximo token de uma vez enquanto cada previsão vê apenas seu passado, então as N losses são válidas juntas.

## Wrong answers

- "Defina os scores futuros como zero." Zero é um score válido e ainda ganha peso após a exponencial; apenas menos infinito dá peso zero.
- "A máscara é um truque apenas de treinamento, então o serving pode descartá-la." O prompt é processado em um único passo no serving, e sem a máscara os tokens do prompt leriam o próprio futuro.
- "Encoders também precisam do triângulo." O encoder vê os dois lados por definição; o triângulo é o que faz um decoder ser um decoder.

## Taught in

A [lição de modelagem de linguagem causal](../../../phases/07-transformers-deep-dive/07-gpt-causal-language-modeling/) deriva o triângulo a partir da média de prefixo, e o [capstone de atenção](../../../phases/19-capstone-projects/33-multihead-self-attention/) e o [capstone de bloco](../../../phases/19-capstone-projects/34-transformer-block/) registram-no como buffer.
