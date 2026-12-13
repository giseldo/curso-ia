---
id: vocab-size-tradeoff
title: Coloque números em crescer o vocabulário para 128K
card: tokenization-decoding
kind: estimate
level: 2
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [screen, system-design]
tags: [vocabulary-size, embedding-matrix, compression, inference-cost, estimation]
minutes: 8
lessons: [phases/10-llms-from-scratch/01-tokenizers, phases/05-nlp-foundations-to-advanced/19-subword-tokenization]
manuals: []
practice: []
cheatsheet: [tokenization]
related: [tokenization-decoding/why-subword-tokens]
updated: 2026-11-03
---

Uma equipe quer aumentar o vocabulário de um novo modelo de 32K para 128K tokens. Os embeddings têm 4,096 dimensões. Coloque números no que a mudança custa e no que ela compra.

## Short answer

A matriz de embeddings passa de 32,000 por 4,096, cerca de 131 milhões de parâmetros, para 128,000 por 4,096, cerca de 524 milhões, portanto cerca de 400M parâmetros a mais só pelo tokenizer, e uma cabeça de saída não compartilhada custa o mesmo novamente. Em troca o texto comprime: um parágrafo em inglês de cerca de 100 tokens em 32K ocupa cerca de 70 tokens em 128K. Gerar esse mesmo parágrafo precisa então de cerca de 30 por cento menos forward passes, e escritas fora do inglês ganham mais. A regra prática da lição é 32k abaixo de 1B parâmetros, 50 a 100k de 1 a 10B, e 200k ou mais para modelos multilíngues ou de fronteira.

## Full answer

### O lado do custo

```text
32,000  x 4,096 = about 131M parameters
128,000 x 4,096 = about 524M parameters
difference      = about 400M
```

Cada linha é um embedding que o modelo precisa aprender, e linhas raras recebem poucas atualizações de gradiente. Um modelo pequeno com um vocabulário enorme gasta uma grande parcela dos seus parâmetros em uma tabela de consulta.

### O lado do benefício

| Vocabulary | Tokens per English word |
|---|---|
| 30,522 | about 1.4 |
| 50,257 | about 1.3 |
| 100,256 | about 1.2 |
| 128,256 | about 1.1 |
| 200,019 | about 1.0 |

Menos tokens por palavra significam sequências mais curtas, então cada resposta precisa de menos forward passes e cada janela de contexto comporta mais texto. Para um modelo que atende milhões de requisições, uma saída desse tipo precisa de cerca de 30 por cento menos forward passes.

### Quem ganha mais

O inglês já comprime bem em 32K. Escritas que um vocabulário pesado em inglês divide em bytes ganham muito mais, razão pela qual uma família de modelos quadruplicou seu vocabulário de 32K para 128K.

### A decisão

O tamanho do vocabulário escala com o modelo e o mix de idiomas. Abaixo de 1B parâmetros, o embedding dominaria o modelo, então fique perto de 32k. Entre 1 e 10B, 50 a 100k. Multilíngue em qualquer escala empurra para 200k e além. Valide a escolha com tokens por palavra em um conjunto reservado, taxa de desconhecidos, razão de compressão e round trip exato em bytes.

## Follow-ups

- **Level 2:** Por que reduzir os tokens por palavra acelera a inferência? Expected: a geração é um forward pass por token, então menos tokens para o mesmo texto significam menos passadas.
- **Level 3:** O que um vocabulário de 128K faz com o lado de saída do modelo? Expected: a cabeça tem uma linha por token, então cresce com o embedding, e uma cabeça não compartilhada dobra os parâmetros extras.
- **Level 3:** Por que a família de modelos da lição mudou de 32K para 128K? Expected: compressão mais justa entre idiomas; o vocabulário pesado em inglês dava a outras escritas uma janela de contexto que era na prática metade do tamanho.
- **Level 4:** Como você valida um tamanho de vocabulário antes de treinar? Expected: tokens por palavra por idioma em texto reservado, taxa de desconhecidos, razão de compressão contra um codificador de referência e round trip exato em bytes.

## Wrong answers

- "Um vocabulário maior é sempre melhor." Abaixo de 1B parâmetros as linhas extras dominam o modelo e linhas raras ficam subtreinadas.
- "O embedding é erro de arredondamento perto do modelo." Em 128K por 4,096 são cerca de 524M parâmetros.
- "O tamanho do vocabulário não afeta o custo de uma requisição." Tokens por palavra definem o comprimento da sequência, e o comprimento da sequência define os forward passes e o orçamento de contexto.

## Taught in

A [lição de tokenizers](../../../phases/10-llms-from-scratch/01-tokenizers/) faz a aritmética de embeddings e traz a tabela de fertilidade, e a [lição de subpalavras](../../../phases/05-nlp-foundations-to-advanced/19-subword-tokenization/) traz a heurística de tamanho e o plano de validação.
