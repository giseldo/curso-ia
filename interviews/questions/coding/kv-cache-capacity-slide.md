---
id: kv-cache-capacity-slide
title: Um KV cache que perde seu último slot
card: coding
kind: code-reading
level: 3
roles: [inference-engineer, applied-ai-engineer]
rounds: [coding, debugging]
tags: [kv-cache, decode, capacity, sliding-window]
minutes: 10
lessons: [phases/19-capstone-projects/35-gpt-model-assembly]
manuals: []
practice: [kv-cache-append]
cheatsheet: [inference-optimization]
related: [coding/top-k-then-sample]
updated: 2026-11-03
---

Um loop de decodificação mantém chaves e valores em um cache pré-alocado e atende uma query sobre o prefixo armazenado. A geração sempre para um token antes do limite de contexto configurado, e os primeiros tokens de um prompt longo atendem a linhas extras de zeros. O código do cache é:

```python
class KVCache:
    def __init__(self, max_len, d_k, d_v):
        self.k = np.zeros((max_len, d_k))
        self.v = np.zeros((max_len, d_v))
        self.n = 0

    def append(self, k, v):
        k = np.atleast_2d(k)
        v = np.atleast_2d(v)
        self.n += k.shape[0]
        if self.n >= self.k.shape[0]:
            raise ValueError("cache full")
        self.k[self.n - k.shape[0]:self.n] = k
        self.v[self.n - k.shape[0]:self.n] = v

    def keys(self):
        return self.k
```

Explique os dois sintomas a partir do código e corrija-os.

## Short answer

O teste de capacidade rejeita uma inserção que termina exatamente na capacidade, então o último slot nunca é usado e a geração para um token antes. O contador também é atualizado antes do teste, então uma inserção recusada deixa o comprimento errado. O acessor retorna o buffer inteiro em vez do prefixo preenchido, então a atenção enxerga as linhas vazias de zeros. Verifique se o comprimento mais os novos passos não excede a capacidade antes de tocar no contador, e retorne views das primeiras `n` linhas.

## Full answer

### Defeito um: a fronteira

Uma inserção que preenche o cache até sua capacidade é válida. O teste precisa recusar apenas quando o novo comprimento exceder a capacidade. Com a comparação estrita a última linha fica morta, e um loop de geração que dimensiona o cache pelo limite máximo de tokens para um token antes.

### Defeito dois: o contador

Somar ao comprimento antes da verificação faz com que uma inserção que falhou deixe o cache alegando passos que nunca armazenou. A chamada seguinte então escreve além dos dados reais ou recusa uma inserção válida. A regra da prática é que uma inserção recusada não altera nada.

### Defeito três: a view

`keys()` retorna todas as linhas do buffer, preenchidas ou não. A query então atende sobre linhas nulas que carregam peso após o softmax, o que dilui a saída para prefixos curtos. Retorne apenas as primeiras `n` linhas.

### A classe corrigida

```python
    def append(self, k, v):
        k = np.atleast_2d(k)
        v = np.atleast_2d(v)
        if k.shape[0] != v.shape[0]:
            raise ValueError("keys and values differ in steps")
        if self.n + k.shape[0] > self.k.shape[0]:
            raise ValueError("cache full")
        self.k[self.n:self.n + k.shape[0]] = k
        self.v[self.n:self.n + k.shape[0]] = v
        self.n += k.shape[0]

    def keys(self):
        return self.k[:self.n]

    def values(self):
        return self.v[:self.n]
```

A cópia para o buffer também protege o cache de alterações posteriores nos arrays do chamador.

### Como isso se encontra com o loop de geração

O gerador da lição de montagem mantém a janela ativa dentro do limite de tokens descartando os mais antigos quando o prompt mais os tokens gerados excederiam o limite. Um cache com capacidade fixa precisa da mesma regra um nível abaixo: ou recusa a inserção e deixa o loop deslizar a janela, ou despeja as linhas mais antigas. A prática fixa a versão que recusa para que a fronteira fique explícita.

## Follow-ups

- **Level 3:** O que o passo de decodificação faz com as chaves armazenadas? Expected: pontua uma query contra toda chave armazenada, divide pela raiz quadrada do tamanho da chave, aplica softmax e pondera os valores armazenados.
- **Level 3:** Um segundo bug grava toda inserção na linha zero. Qual é o sintoma? Expected: novos passos sobrescrevem os antigos, então a atenção só enxerga a última inserção e o modelo perde seu contexto.
- **Level 4:** Onde um cache paginado muda esse design? Expected: a capacidade vira um pool de blocos de tamanho fixo compartilhado entre requisições, de modo que uma inserção que precisa de um bloco novo pode esperar ou sofrer preempção em vez de falhar a requisição.

## Wrong answers

- "Use maior-ou-igual para o cache nunca transbordar." Isso também rejeita o preenchimento exato e desperdiça o último slot.
- "Retorne o buffer completo; as linhas nulas não têm efeito." Chaves nulas ainda recebem peso no softmax e puxam a saída na direção dos valores nulos.
- "Atualize a contagem primeiro para simplificar os índices de fatia." Uma inserção recusada então corrompe o comprimento.

## Taught in

A [lição de montagem do GPT](../../../phases/19-capstone-projects/35-gpt-model-assembly/) limita a geração ao comprimento de contexto com janela deslizante, e a [prática de KV cache](../../../practice/kv-cache-append/) fixa a regra de capacidade e as views do prefixo preenchido.
