---
id: bpe-training-loop
title: Um passo de treino BPE e o que ele produz
card: tokenization-decoding
kind: concept
level: 1
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [screen, coding]
tags: [bpe, merge-table, training, pair-counting, determinism]
minutes: 6
lessons: [phases/10-llms-from-scratch/01-tokenizers, phases/19-capstone-projects/30-bpe-tokenizer-from-scratch, phases/05-nlp-foundations-to-advanced/19-subword-tokenization]
manuals: []
practice: [bpe-merge-step]
cheatsheet: [tokenization]
related: [tokenization-decoding/why-subword-tokens]
updated: 2026-11-03
---

Explique passo a passo uma etapa de treinamento de byte-pair encoding em um corpus pequeno e diga o que o artefato treinado realmente é.

## Short answer

Comece com cada palavra dividida em símbolos base, bytes ou caracteres. Conte todo par adjacente no corpus, ponderado pela frequência com que cada palavra aparece, faça o merge do par mais frequente em um novo símbolo com o próximo id livre, reescreva todas as ocorrências e repita até o vocabulário atingir o tamanho alvo. O artefato é a lista ordenada de merges; o vocabulário decorre dela, e a mesma lista aplicada na mesma ordem é o que a codificação usa depois.

## Full answer

### Um passo trabalhado

Corpus: "lower" 5 vezes, "lowest" 2 vezes, "newest" 6 vezes.

```text
l o w e r      (x5)
l o w e s t    (x2)
n e w e s t    (x6)

pair counts: (w,e): 13   (e,s): 8   (s,t): 8   (l,o): 7   (o,w): 7   (n,e): 6   (e,r): 5
merge (w,e) -> we

l o we r       (x5)
l o we s t     (x2)
n e we s t     (x6)
```

Reconte, e o próximo passo vê (we,s) e (s,t) empatados em 8. A implementação da lição desempata ordenando pelo próprio par, de modo que duas execuções sobre o mesmo corpus produzem a mesma tabela. Após passos suficientes "west" existe como um único símbolo.

### Os três fatos que o loop codifica

1. A ponderação por frequência faz os pares de palavras comuns vencerem cedo.
2. Uma pré-divisão em espaços em branco e pontuação mantém os merges dentro de uma palavra. Um marcador de fim de palavra também mantém "low" como palavra inteira distinta de "low" como início de "lower".
3. A lista de merges é ordenada. A codificação aplica merges na ordem de treinamento, então a ordem faz parte do artefato.

### Nível de byte

Com bytes como base, os primeiros 256 ids são os valores de byte e o merge k recebe id 256 mais k. O custo de um passo é linear no corpus como uma lista de sequências de símbolos, e as sequências encolhem conforme os merges entram, então um milhão de palavras para dez mil ids roda em segundos.

### O que você entrega

A tabela de merges e a tabela de tokens especiais. O vocabulário de strings de bytes pode ser reconstruído a partir delas.

## Follow-ups

- **Level 1:** Por que ponderar pares pela frequência da palavra em vez de contar cada palavra distinta uma vez? Expected: os merges devem servir o texto que o modelo verá, e palavras comuns aparecem muitas vezes.
- **Level 2:** Por que um empate na contagem de pares precisa ser resolvido de forma determinística? Expected: duas execuções de treino no mesmo corpus devem produzir a mesma tabela, ou o mesmo texto receberia ids diferentes.
- **Level 2:** O que acontece com o comprimento codificado de uma frase quando o vocabulário alvo cresce de 300 para 600? Expected: ele cai, porque mais merges cobrem pedaços maiores; essa curva é a curva de compressão.
- **Level 3:** Por que dividir o corpus em palavras antes de contar pares? Expected: sem isso, merges cruzam fronteiras de palavras e o vocabulário se enche de frases inteiras que não generalizam.

## Wrong answers

- "O BPE escolhe o par que forma o pedaço mais significativo." Ele escolhe o par mais frequente; significado é um efeito colateral, e a variante baseada em verossimilhança é um algoritmo diferente.
- "O vocabulário é o artefato; a lista de merges pode ser descartada." A codificação precisa dos merges em ordem; o vocabulário sozinho não diz como dividir texto novo.
- "Todos os merges são escolhidos de uma vez a partir das contagens iniciais de pares." Cada merge altera as contagens, então o loop reconta após cada passo.

## Taught in

A [lição de tokenizers](../../../phases/10-llms-from-scratch/01-tokenizers/) trabalha o exemplo, o [capstone de BPE](../../../phases/19-capstone-projects/30-bpe-tokenizer-from-scratch/) constrói o loop com desempates determinísticos, e a [lição de subpalavras](../../../phases/05-nlp-foundations-to-advanced/19-subword-tokenization/) nomeia os três fatos.
