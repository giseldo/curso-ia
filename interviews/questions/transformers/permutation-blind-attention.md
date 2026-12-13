---
id: permutation-blind-attention
title: Embaralhe as palavras e a atenção não percebe
card: transformers
kind: concept
level: 1
roles: [applied-ai-engineer, inference-engineer, ai-data-engineer]
rounds: [screen, ml-depth]
tags: [positional-encoding, permutation, sinusoidal, rope, alibi]
minutes: 6
lessons: [phases/07-transformers-deep-dive/04-positional-encoding, phases/19-capstone-projects/32-token-positional-embeddings]
manuals: []
practice: [sinusoidal-positional-encoding]
cheatsheet: [positional-encoding]
related: []
updated: 2026-11-03
---

Pegue uma frase e embaralhe suas palavras. Passe ambas as versões por uma camada de self-attention que não tem sinal posicional. Como as duas saídas se relacionam e quais são as três famílias de soluções que você citaria?

## Short answer

As linhas de saída voltam embaralhadas da mesma forma e nada mais muda, porque a atenção calcula apenas similaridades entre pares de tokens. A ordem carrega significado na linguagem e no código, então o modelo precisa de um segundo sinal. As três soluções são um vetor de posição somado ao embedding, uma tabela aprendida ou uma senoide fixa, uma rotação das queries e keys por um ângulo que cresce com a posição, e uma penalidade de distância somada aos scores.

## Full answer

### Por que a camada é cega

A matriz de scores é `softmax(Q K^T / sqrt(d)) V`, construída a partir de produtos escalares entre pares de tokens. Permute as linhas de X e cada produto escalar mantém seu valor; apenas sua posição na matriz se move. A camada é equivariante à permutação por construção.

### Solução um: somar um vetor de posição à entrada

Uma tabela aprendida tem uma linha por posição, então adiciona `max_context_length` vezes D parâmetros e não tem linha para uma posição além do comprimento treinado. Uma senoide fixa usa a fórmula

```text
angle = p / (10000 ** (2 * k / D))
emb[p, 2k]     = sin(angle)
emb[p, 2k + 1] = cos(angle)
```

sem parâmetros. O comprimento de onda muda geometricamente entre as dimensões. Dimensões baixas têm o maior ângulo por posição e o menor comprimento de onda, então codificam posição fina; dimensões altas têm o maior comprimento de onda e codificam posição grossa. O vetor na posição p mais k é uma função linear do vetor em p, o que dá à atenção um jeito fácil de aprender deslocamentos relativos. O vetor de posição é somado ao vetor do token, não concatenado, então D permanece constante e o modelo decide por feature quanto a posição importa.

### Solução dois: rotacionar as queries e keys

Rotary position embedding rotaciona cada par de coordenadas em Q e K por `pos * theta_i`, com `theta_i = base ** (-2i / d_head)` e base padrão de 10000. O produto escalar de uma query rotacionada e uma key rotacionada passa a depender apenas da distância entre elas. Essa é a escolha dominante em 2026.

### Solução três: aplicar viés nos scores

A atenção com viés linear (linear-bias) soma `-m_h * |i - j|` ao score da query i e key j, com uma inclinação por cabeça. Sem tabela, sem rotação e forte extrapolação para entradas mais longas.

### Onde cada uma mora

A primeira família altera a entrada da primeira camada. As outras duas atuam dentro da atenção, nas projeções ou nos scores, então seguem o mesmo contrato de shape do estágio de embedding sem tocar no embedding.

## Follow-ups

- **Level 1:** Por que somar os dois vetores em vez de concatená-los? Expected: a soma mantém D constante pela rede e permite que o modelo pondere token e posição por feature.
- **Level 2:** O que uma tabela de posição aprendida custa que uma senoide não custa? Expected: `max_context_length` vezes D parâmetros, e ela não pode ser indexada além do comprimento treinado.
- **Level 2:** Por que as dimensões mais altas da senoide representam escala posicional ampla? Expected: seu comprimento de onda é mais longo, então mudam devagar entre as posições.
- **Level 3:** Onde no bloco a rotação se aplica? Expected: em Q e K dentro da atenção, após a projeção e antes do matmul de scores, nunca em V.

## Wrong answers

- "A softmax torna a atenção ciente da ordem." A softmax normaliza uma linha de similaridades; ela não tem ideia de qual coluna vem primeiro.
- "Adicione a posição como um número extra no embedding." Um único escalar não dá aos produtos escalares um sinal útil; os esquemas espalham a posição por várias dimensões ou nos scores.
- "A posição só importa para sequências longas." Uma frase de duas palavras já muda de sentido quando suas palavras trocam de lugar.

## Taught in

A [lição de codificação posicional](../../../phases/07-transformers-deep-dive/04-positional-encoding/) compara as três famílias e o [capstone de embeddings](../../../phases/19-capstone-projects/32-token-positional-embeddings/) constrói as tabelas aprendida e senoidal.
