---
id: tokenizer-roundtrip-specials
title: Tokenizador em bytes com tokens especiais protegidos
card: coding
kind: take-home
level: 4
roles: [applied-ai-engineer, ai-data-engineer, inference-engineer]
rounds: [coding, take-home]
tags: [bpe, special-tokens, round-trip, pre-tokenization]
minutes: 45
lessons: [phases/19-capstone-projects/30-bpe-tokenizer-from-scratch, phases/10-llms-from-scratch/02-building-a-tokenizer]
manuals: []
practice: [bpe-merge-step]
cheatsheet: [tokenization]
related: [coding/bpe-train-loop, coding/bpe-merge-no-overlap]
updated: 2026-11-03
---

Projete e implemente um tokenizador para um pequeno modelo de linguagem: treine-o em um corpus, codifique texto novo, decodifique ids de volta e reserve dois tokens especiais para fronteiras de documento e padding. Declare as garantias que a suíte de testes precisa fixar, e explique como os tokens especiais sobrevivem tanto ao treino quanto à inferência sem nunca serem mesclados.

## Short answer

Os símbolos base são os 256 bytes brutos, então toda entrada tem codificação antes de qualquer merge e a decodificação sempre termina em bytes. O treino roda em chunks pré-tokenizados que nunca contêm as strings especiais, logo nenhum merge pode produzir ou consumir um id especial. Na inferência um casador divide o texto nas strings especiais primeiro, mapeia cada uma para seu id reservado e roda a tabela de merges no texto entre elas na ordem de treino. A suíte fixa a ida e volta em texto não visto, em texto com caracteres multi-byte e em texto que contém uma string especial literal com a flag desligada.

## Full answer

### O pipeline

1. Normalize o texto para uma única forma Unicode para que a mesma palavra visível receba os mesmos bytes.
2. Divida nas strings especiais quando o chamador permitir, e mapeie cada casamento para seu id reservado.
3. Pré-tokenize o texto restante em chunks nas fronteiras de espaços e pontuação.
4. Aplique a tabela de merges aos bytes de cada chunk na ordem de treino, com substituição sem sobreposição da esquerda para a direita.
5. Concatene os ids.

A decodificação reverte os passos dois a cinco: expanda cada id para seus bytes, onde um id mesclado expande para os bytes de seus dois pais e um id especial reservado expande para os bytes UTF-8 de sua string, e decodifique a string de bytes. A normalização não é reversível. Um acento decomposto volta como caractere composto, então a ida e volta só é exata para texto que já está na forma normalizada.

### Por que pré-tokenização

Sem a divisão, merges cruzam fronteiras de palavras e o vocabulário se enche de frases comuns que não generalizam. A divisão mantém merges dentro de uma palavra. As fronteiras de chunk também impedem um merge de atravessar o fim de uma palavra e o início da seguinte na inferência, mantendo treino e inferência consistentes.

### Tokens especiais

Os ids após o bloco de bytes são reservados manualmente. O loop de treino nunca vê as strings especiais, porque o corpus é dividido e as strings são removidas antes da contagem de pares, então nenhum alvo de merge pode ser um id especial e nenhum merge pode incluir um. Na inferência o codificador recebe uma flag. Com a flag desligada, os caracteres de uma string especial são bytes comuns e tokenizam como tal. Com a flag ligada, a string exata mapeia para seu id reservado e não sofre nenhum merge. O casador tenta strings especiais mais longas primeiro para que uma string que contém outra seja casada por inteiro.

### As garantias a fixar

| Garantia | Teste |
|---|---|
| Ida e volta em texto não visto | codificar e decodificar devolve os bytes exatos da entrada normalizada |
| Caracteres multi-byte | uma frase com emoji de quatro bytes faz ida e volta |
| String especial literal, flag desligada | a string decodifica de volta como texto, não como fronteira |
| String especial, flag ligada | exatamente um id, o reservado, aparece |
| Ordem de merges | a mesma lista de merges gera os mesmos ids em codificações repetidas |
| Faixa reservada | nenhum merge na tabela tem id especial como pai ou filho |

### A curva de compressão

O número de ids para uma frase separada cai conforme o orçamento de merges cresce. Treinar com vocabulário alvo de 300 e depois de 600 ids no corpus da lição mostra a queda diretamente; essa curva é a medição que justifica o tamanho do vocabulário.

## Follow-ups

- **Level 3:** Por que os primeiros 256 ids são reservados para bytes em vez de para os caracteres do corpus? Expected: qualquer entrada, inclusive texto em escritas que o corpus nunca teve, pode então ser codificada sem token desconhecido.
- **Level 4:** Onde marcadores de template de chat se encaixam nesse design? Expected: são tokens especiais como o token de fronteira, casados exatamente antes dos merges, com ids fixos nos quais o modelo foi treinado; um template errado coloca a entrada fora da distribuição de treino.
- **Level 4:** Como você protege um modelo em produção contra um tokenizador que deriva? Expected: faça hash da tabela de merges e do mapa de tokens especiais, e verifique o hash no pipeline antes do treino e antes do serving; uma tabela diferente decodifica ids diferentes.

## Wrong answers

- "Adicione os tokens especiais ao corpus para que o modelo os aprenda." Então eles podem ser mesclados com vizinhos e deixam de ser ids únicos.
- "Case strings especiais depois dos merges." Os merges já dividiram a string em pedaços de bytes, então o casador nunca a vê.
- "Decodifique buscando uma string por id em um dicionário." Ids são bytes, e um caractere multi-byte pode estar dividido entre ids; concatene os bytes primeiro e depois decodifique.

## Taught in

A [lição de BPE do zero](../../../phases/19-capstone-projects/30-bpe-tokenizer-from-scratch/) traz o piso de bytes, os especiais reservados e os testes de ida e volta, a [lição de tokenizador em produção](../../../phases/10-llms-from-scratch/02-building-a-tokenizer/) adiciona normalização, pré-tokenização e casamento exato de strings especiais, e a [prática de BPE](../../../practice/bpe-merge-step/) é o passo de merge dentro dela.
