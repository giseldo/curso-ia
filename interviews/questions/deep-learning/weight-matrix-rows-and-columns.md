---
id: weight-matrix-rows-and-columns
title: Ler os shapes de uma rede 2-3-1 pela classe Layer
card: deep-learning
kind: code-reading
level: 2
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [coding, screen]
tags: [forward-pass, shapes, weight-matrix, debugging]
minutes: 8
lessons: [phases/03-deep-learning-core/02-multi-layer-networks]
manuals: []
practice: []
cheatsheet: [neural-net-basics]
related: [deep-learning/xor-needs-a-hidden-layer, deep-learning/missing-zero-grad]
updated: 2026-11-03
---

Esta classe Layer vem de um passo forward em Python puro.

```python
class Layer:
    def __init__(self, n_inputs, n_neurons, weights=None, biases=None):
        if weights is not None:
            self.weights = weights
        else:
            self.weights = [
                [random.uniform(-1, 1) for _ in range(n_inputs)]
                for _ in range(n_neurons)
            ]
        self.biases = biases if biases is not None else [0.0] * n_neurons

    def forward(self, inputs):
        self.last_output = []
        for neuron_idx in range(len(self.weights)):
            z = sum(w * x for w, x in zip(self.weights[neuron_idx], inputs))
            z += self.biases[neuron_idx]
            self.last_output.append(sigmoid(z))
        return self.last_output
```

Para uma rede 2-3-1, dê o shape de cada matriz de pesos e viés. Depois diga o que acontece quando alguém constrói a camada oculta como `Layer(n_inputs=3, n_neurons=2)` por engano.

## Short answer

Os pesos ocultos formam uma matriz 3 por 2, uma linha por neurônio e uma coluna por entrada, com viés de comprimento 3; os pesos de saída formam uma matriz 1 por 3 com viés de comprimento 1. A chamada invertida constrói uma matriz 2 por 3: zip pareia os três pesos de cada linha com as duas entradas e para na menor, a camada retorna dois valores em vez de três e o zip da camada de saída trunca de novo. Nada lança erro, e a rede computa a função errada.

## Full answer

### A regra e a tabela

A matriz de pesos de uma camada tem shape (neurônios nesta camada, neurônios na camada anterior). Linhas correspondem à camada atual, colunas correspondem à anterior.

| Passo | Operação | Shapes | Resultado |
|---|---|---|---|
| Entrada | x | | (2,) |
| Linear oculta | W1 x + b1 | W1 (3, 2), b1 (3,) | (3,) |
| Ativação oculta | sigmoide | | (3,) |
| Linear de saída | W2 h + b2 | W2 (1, 3), b2 (1,) | (1,) |
| Ativação de saída | sigmoide | | (1,) |

Na classe, `len(self.weights)` é a contagem de neurônios e cada linha tem `n_inputs` entradas. O loop forward calcula um produto escalar por linha, soma o viés daquela linha e aplica a sigmoide. A saída de uma camada é a lista de entrada da próxima.

### O que a chamada invertida faz

`Layer(n_inputs=3, n_neurons=2)` aloca duas linhas de três pesos. O passo forward recebe uma entrada de dois elementos. O zip do Python para na sequência mais curta, então cada linha usa apenas seus dois primeiros pesos e o terceiro é ignorado. A camada retorna dois valores. A camada de saída foi construída para três entradas, logo seu zip também descarta um peso. Nenhuma exceção, nenhum aviso, e um modelo cujos parâmetros estão parcialmente mortos. Uma biblioteca matricial lançaria erro na incompatibilidade de tamanho interno; esse loop não lança, razão pela qual a lição chama o rastreamento de shapes da habilidade de depuração mais importante em deep learning.

### Faça falhar ruidosamente

Adicione uma asserção no forward de que o comprimento da entrada é igual ao número de colunas, ou deixe a classe Network verificar que a contagem de entradas de cada camada é igual à contagem de neurônios da camada anterior quando ela é construída.

## Follow-ups

- **Level 2:** Quantos parâmetros a rede 2-3-1 tem? Expected: nove na camada oculta, seis pesos e três vieses, e quatro na camada de saída, três pesos e um viés.
- **Level 2:** Por que o loop não lança erro nos shapes invertidos? Expected: zip para na sequência mais curta, então pesos extras são ignorados e nenhum erro ocorre; uma biblioteca matricial lançaria erro na incompatibilidade.
- **Level 3:** Onde você coloca uma verificação para que o bug falhe na hora? Expected: uma asserção no forward de que o comprimento da entrada é igual à contagem de colunas, ou uma verificação de shape entre camadas quando a Network é construída.
- **Level 3:** Um modelo de texto tem estado oculto de largura 768 e sua entrada é um id de token. A regra ainda vale? Expected: sim; o embedding mapeia o token para um vetor de 768, e cada matriz posterior tem linhas iguais à sua própria largura e colunas iguais à largura anterior.

## Wrong answers

- "A matriz de pesos é entradas por neurônios, então 2 por 3 para a camada oculta." Nesta classe cada linha guarda os pesos de um neurônio ao longo de todas as entradas, portanto a matriz é neurônios por entradas.
- "Um shape errado sempre lança um erro." Um matmul de biblioteca lança; este loop com zip não lança, e um framework pode fazer broadcasting de um shape errado silenciosamente.
- "Existe um viés por entrada." Um viés pertence a um neurônio, então há um por saída da camada.

## Taught in

A [lição de redes multicamadas](../../../phases/03-deep-learning-core/02-multi-layer-networks/) constrói essa classe Layer e rastreia as dimensões da rede 2-3-1.
