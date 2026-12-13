---
id: rmsnorm-vs-layernorm
title: Troque a LayerNorm final por RMSNorm sem quebrar
card: coding
kind: code-reading
level: 3
roles: [inference-engineer, applied-ai-engineer, ai-data-engineer]
rounds: [coding, ml-depth]
tags: [layernorm, rmsnorm, normalization]
minutes: 10
lessons: [phases/19-capstone-projects/35-gpt-model-assembly]
manuals: []
practice: [layer-norm-rms-norm]
cheatsheet: [transformers-attention, gpt-from-scratch-training]
related: [coding/decay-split-param-groups]
updated: 2026-11-03
---

A lição de montagem diz que trocar a ativação e substituir LayerNorm por RMSNorm transforma o modelo na próxima família de modelos abertos. Um candidato submete este RMSNorm:

```python
def rms_norm(x, weight, eps):
    mean = x.mean(axis=-1, keepdims=True)
    var = ((x - mean) ** 2).mean(axis=-1, keepdims=True)
    return weight * (x - mean) / np.sqrt(var) + eps
```

O que está errado, e o que a função correta calcula?

## Short answer

Isso é uma LayerNorm sem deslocamento, não uma RMSNorm, e ela soma epsilon depois da raiz quadrada em vez de dentro dela. A RMSNorm não subtrai a média. Ela divide a entrada pela raiz da média dos quadrados sobre o último eixo, com epsilon dentro da raiz, e multiplica por um peso aprendido.

## Full answer

### As duas normalizações

```python
def layer_norm(x, gamma, beta, eps):
    mean = x.mean(axis=-1, keepdims=True)
    var = ((x - mean) ** 2).mean(axis=-1, keepdims=True)
    return gamma * (x - mean) / np.sqrt(var + eps) + beta


def rms_norm(x, weight, eps):
    ms = (x ** 2).mean(axis=-1, keepdims=True)
    return weight * x / np.sqrt(ms + eps)
```

LayerNorm centraliza e escala cada vetor de token, depois aplica uma escala e um deslocamento aprendidos. RMSNorm mantém a direção do vetor e apenas fixa sua magnitude. Ela não tem subtração de média nem deslocamento, o que economiza uma redução por token e um vetor de parâmetros por camada.

### O epsilon

Epsilon existe para manter a divisão definida quando a variância ou o quadrado médio está perto de zero. Dentro da raiz ele limita o denominador por baixo. Fora da raiz ele não faz nada para variância zero e desloca toda saída por uma constante, o que está errado nos dois casos. A tarefa de prática tem um mutante para cada uma dessas posições.

### Sobre qual eixo

Ambas as normalizações reduzem sobre o último eixo, o eixo de features, de forma independente para cada token em cada elemento do batch. Reduzir sobre o eixo de batch transforma a camada em estatística de batch, o que muda com a composição do batch e quebra a inferência de exemplo único.

### Variância enviesada

LayerNorm usa a variância enviesada, a média dos desvios ao quadrado sobre a contagem de features. A estimativa não enviesada com um a menos no denominador é uma convenção estatística que não pertence aqui e faz a saída discordar de toda versão de biblioteca padrão por um fator que depende da largura.

### Por que a troca é segura na montagem

A normalização final fica entre o último bloco e a cabeça compartilhada, e ambas as funções recebem e retornam o mesmo shape. Troque a classe, remova o parâmetro de deslocamento, e a cabeça, o embedding e o loop de geração seguem intactos.

## Follow-ups

- **Level 3:** O que o argumento epsilon do chamador controla, e o que acontece se a função o ignorar? Expected: o piso do denominador; ignorá-lo e usar uma constante fixa faz uma comparação de referência falhar quando o chamador passa outro valor.
- **Level 3:** Por que RMSNorm não tem parâmetro de shift? Expected: ela não centraliza a entrada, então não há média a restaurar; o viés da próxima camada linear pode absorver um deslocamento se necessário.
- **Level 4:** Um checkpoint pré-treinado tem escalas e deslocamentos de LayerNorm e você coloca RMSNorm no lugar. O que quebra? Expected: o deslocamento não tem onde carregar e a escala foi aprendida em entradas centralizadas, então o modelo carregado não corresponde mais à função treinada.

## Wrong answers

- "RMSNorm é LayerNorm sem o deslocamento." Ela também remove a subtração da média; sem essa diferença não seria outra camada.
- "A posição do epsilon não importa para entradas normais." Importa exatamente para as entradas para as quais existe, as com variância próxima de zero.
- "Use a variância não enviesada, é mais correta." Versões de biblioteca padrão usam a forma enviesada; a escolha é um contrato, não uma questão estatística.

## Taught in

A [lição de montagem do GPT](../../../phases/19-capstone-projects/35-gpt-model-assembly/) posiciona a LayerNorm final e nomeia a troca para RMSNorm, e a [prática de normalização](../../../practice/layer-norm-rms-norm/) verifica ambas as funções.
