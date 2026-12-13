---
id: observed-derived-inferred
title: Três palavras para uma frase sobre grade(55)
card: evidence-reverse-engineering
kind: concept
level: 1
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer, applied-ai-engineer]
rounds: [screen, ml-breadth]
tags: [reverse-engineering, evidence, confidence, authority, decompiler]
minutes: 6
lessons: [phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns]
manuals: [reverse-engineering-101#s-the-evidence-record]
practice: []
cheatsheet: [reverse-engineering]
related: []
updated: 2026-11-03
---

Um agente pede `grade` a um descompilador, lê o ramo padrão do pseudocódigo e relata "grade(55) retorna 0, observed". A linha do pseudocódigo é `uVar1 = -(param_1 >> 0x1f) ^ (uint)((ulong)((long)param_1 * 0x66666667) >> 0x3f);` e os bytes naquele ponto são `xor eax, eax`. Qual das três palavras de confiança pertence a cada afirmação escondida nessa frase?

## Short answer

Confiança é uma de três palavras e nunca um número: `observed` é um fato lido de bytes ou de uma execução, `derived` é um fato computado a partir de registros observados, e `inferred` é uma expectativa que nenhuma observação ainda declara. O registro é observed sobre o que o descompilador imprimiu, com autoridade `shipped-artifact`, porque o arquivo em disco foi a fonte. Que o valor padrão é 0 é derived, a partir do `xor` da listagem e da expressão, que é sempre 0 e nunca diz 0. Que `grade(55)` retorna 0 quando a função executa permanece inferred até que um registro `execute_function` com autoridade `controlled-replay` concorde com isso.

## Full answer

### Os dois enums

| Valor | Significado |
|---|---|
| `observed` | lido de bytes ou de uma execução |
| `derived` | computado a partir de registros observados |
| `inferred` | uma expectativa que nenhuma observação declara |
| `shipped-artifact` | o arquivo em disco foi a fonte |
| `controlled-replay` | uma execução que você controlou produziu o fato |
| `analyst-inference` | seu próprio julgamento |
| `historical-reference` | uma árvore ou documento mais antigo |
| `external-service` | um serviço fora do arquivo e do host |

Quando um produtor não diz nada, o registro recebe `observed` e `shipped-artifact`. Leia `observed` com cuidado: em um dossiê de função isso significa que a ferramenta registrou o que o descompilador retornou, com os bytes como autoridade. Não significa que o pseudocódigo seja o código-fonte do programa.

### As duas confusões que custam mais caro

A primeira trata o pseudocódigo como uma observação de comportamento. Ele é uma observação do que o descompilador imprimiu. A expressão acima e a instrução ambas produzem 0 para toda entrada, e o agente não sabia disso; ele confiou no texto porque uma ferramenta o produziu. A segunda trata uma lista vazia como prova de ausência. Cobertura ausente é unknown, não ausência.

### Como uma afirmação muda de estado

Uma afirmação passa de inferred para sustentada apenas por meio de execuções observadas: `pass` quando toda entrada tem uma execução concordante e nenhuma discorda, `fail` quando qualquer execução discorda, `unknown` quando algumas entradas têm execuções e outras não, `unsupported` quando nenhuma entrada tem execução. Uma execução de um build do host do mesmo código-fonte conta, com a limitação de que o objeto em si nunca rodou. Essa frase viaja junto com a afirmação, porque um relatório que a descarta perdeu informação de que o leitor precisa.

## Follow-ups

- **Level 1:** Por que confiança é uma palavra em vez de uma probabilidade? Expected: as três palavras nomeiam o tipo de suporte, e um número esconderia qual tipo era.
- **Level 2:** Um binário compilado desse código para o host roda e bate com o previsto. A afirmação sobre o objeto x86-64 é observed? Expected: sim, com a limitação de que um build do host rodou e o objeto não; é a observação mais forte sem um emulador.
- **Level 2:** Qual autoridade uma execução sob seu próprio harness recebe? Expected: `controlled-replay`, em oposição a `shipped-artifact` para uma leitura do arquivo.
- **Level 3:** A assinatura do descompilador diz que a função retorna 16 bytes e recebe um terceiro parâmetro. Qual palavra? Expected: inferência do provedor; o dossiê marca a confiança do tipo de retorno como baixa, e o registro deve dizer isso.

## Wrong answers

- "É observed porque uma ferramenta produziu." O texto da ferramenta é observed; o comportamento que ele descreve é derived ou inferred.
- "Dê a isso uma confiança de noventa por cento." Confiança é uma categoria com três valores, não um número.
- "A expressão é um bug do descompilador." Ela é correta e ilegível; duas grafias de um bit se cancelam, e a instrução diz isso em dois bytes.

## Taught in

A [lição de evidência](../../../phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns/) constrói um livro-razão com as três palavras e cinco autoridades, e a [seção do registro de evidência](../../../manuals/reverse-engineering-101/sections/5-1-the-evidence-record.md) mostra os campos em um dossiê gravado.
