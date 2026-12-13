---
id: listing-before-pseudocode
title: Quatro testes passam e o rebuild tem 26 bytes
card: evidence-reverse-engineering
kind: debug
level: 2
roles: [agentic-ai-engineer, applied-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, coding]
tags: [reverse-engineering, decompiler, pseudocode, rebuild, integer-width]
minutes: 8
lessons: [phases/13-tools-and-protocols/34-lifting-to-pseudocode, phases/13-tools-and-protocols/36-rebuild-and-prove-equal]
manuals: [reverse-engineering-101#s-a-proof-harness-outside-rea]
practice: []
cheatsheet: [reverse-engineering]
related: [evidence-reverse-engineering/observed-derived-inferred]
updated: 2026-11-03
---

A partir do pseudocódigo do descompilador, um agente reconstrói `percent_change`. O pseudocódigo lê `undefined1 [16] percent_change(int param_1, int param_2, ulong param_3)` com `lVar1 = (long)((param_2 - param_1) * 100)`. O rebuild é `(int)(((long)after - before) * 100 / before)`, e quatro testes escritos à mão passam. A listagem do mesmo registro lê `IMUL EAX, ESI, 0x64`, `CDQ`, `IDIV EDI`. O que deu errado e qual é a regra?

## Short answer

O retorno de 16 bytes e o terceiro parâmetro são inferência do descompilador, não do programa: `idiv` escreve o par `EDX:EAX`, o caminho zero deixa `EDX` intacto, então o descompilador modelou um resultado de 16 bytes e leu `%rdx` como entrada. A listagem diz que toda operação tem 32 bits de largura, logo o rebuild honesto é `100 * (after - before) / before` em `int`; a versão `long` divide o produto sem wrap e falha em 26 das células de overflow enquanto compila para 26 bytes onde o original tem 16. A regra é ler a listagem antes do pseudocódigo, escrever o rebuild a partir das larguras de operação e citar o id do registro de onde ele veio.

## Full answer

### Instrução ou palpite, linha por linha

| Diferença | Veredicto |
|---|---|
| tipo de retorno `undefined1 [16]` contra `int` | palpite; `idivl` escreve dois registradores e nenhum chamador fixa a largura |
| `param_3` | palpite que decorre do primeiro; `%rdx` é lido no caminho zero apenas porque a largura de retorno foi chutada |
| `lVar1 / (long)param_1 & 0xffffffff` contra `/ param_1` | instrução; `cltd` mais `idivl` é uma divisão de 32 bits com extensão de sinal, e ambos os textos a descrevem |
| `if (param_1 != 0)` primeiro | ordem de instrução; o desvio salta para o retorno zero, e qualquer braço pode ser impresso primeiro |

Uma diferença com uma instrução por trás é uma escolha de apresentação. Uma diferença sem instrução por trás é um palpite, e o palpite pode estar de qualquer lado.

### Por que quatro testes passaram

Os casos ingênuos evitam toda classe difícil. O produto com wrap e o produto sem wrap concordam sempre que `(after - before) * 100` cabe em 32 bits, portanto um teste que nunca cruza essa linha vê duas funções iguais. Em uma grade com células de overflow, o rebuild com `long` falha em 26 células, cada uma com `|before| > 1`; para `before` igual a 1 ou -1 o quociente de 64 bits trunca de volta para o valor com wrap e os dois concordam por acaso.

### O tamanho avisou primeiro

Compilado com as flags originais, o rebuild com `long` tem 26 bytes: `movslq`, `imulq`, `cqto` e `idivq` substituíram as formas de 32 bits. Tamanho é um diagnóstico e nunca uma aceitação, e a listagem já havia mostrado as larguras antes de qualquer compilação.

### O que a pesquisa diz sobre esse padrão

Um estudo de 2026 sobre sistemas de descompilação encontrou candidatos que passaram em todos os testes de um benchmark e ainda divergiram em entradas de fuzzing. O modelo de refinamento mais forte elevou a taxa de build de 75 para 90 por cento enquanto a taxa de correspondência comportamental caiu de 74 para 62 por cento, e a causa foram campos, tipos, callees e guardas inventados que substituíram as incógnitas visíveis que um descompilador deixa em seu texto. O rebuild com `long` é um tipo inventado.

## Follow-ups

- **Level 2:** Por que os quatro testes não pegaram isso? Expected: nenhum deles fez o produto exceder 32 bits, e as duas versões concordam em todo lugar onde o produto cabe.
- **Level 3:** Quais entradas expõem a diferença e quais a escondem por acaso? Expected: células de overflow com `|before| > 1` falham; `before` de 1 ou -1 concordam porque o quociente largo trunca para o valor com wrap.
- **Level 3:** O que o tamanho de 26 bytes disse antes de qualquer execução? Expected: formas de instrução mais largas substituíram as de 32 bits, então o candidato computa em uma largura diferente da listagem.
- **Level 4:** Como a descoberta sobre modelos de refinamento muda a leitura de um pseudocódigo limpo? Expected: uma assinatura limpa está certa pelo motivo errado quando preenche uma incógnita; mantenha a forma feia e honesta e registre o que nenhuma instrução sustenta.

## Wrong answers

- "O descompilador está quebrado; ignore a saída dele." As instruções dele estavam certas; apenas as partes que as instruções deixam abertas foram chutadas, e a listagem no mesmo registro é a correção.
- "O `& 0xffffffff` é um bug do descompilador." Ele descreve corretamente o truncamento de uma divisão com extensão de sinal.
- "Dez testes passam, pode publicar." Uma grade com células de overflow, negativo, arredondamento e armadilha é o teste; os dez casos evitaram todo risco.

## Taught in

A [lição de lifting](../../../phases/13-tools-and-protocols/34-lifting-to-pseudocode/) preenche a tabela de diferenças, a [lição de rebuild](../../../phases/13-tools-and-protocols/36-rebuild-and-prove-equal/) executa a grade, e a [seção do harness de prova](../../../manuals/reverse-engineering-101/sections/7-2-a-proof-harness-outside-rea.md) registra as 26 células que falham e o candidato de 26 bytes.
