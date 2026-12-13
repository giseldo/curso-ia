---
id: sweep-trap-addq-at-0x13
title: Todo byte decodificado, e o salto cai dentro da instrução
card: evidence-reverse-engineering
kind: debug
level: 2
roles: [applied-ai-engineer, agentic-ai-engineer]
rounds: [debugging, coding]
tags: [reverse-engineering, disassembly, linear-sweep, recursive-descent, oracle]
minutes: 8
lessons: [phases/13-tools-and-protocols/33-disassembly-and-control-flow, phases/13-tools-and-protocols/37-the-reverse-engineering-landscape]
manuals: []
practice: []
cheatsheet: [re-from-scratch-tools]
related: [evidence-reverse-engineering/addend-0x10-table-0x14]
updated: 2026-11-03
---

Uma função de 24 bytes guarda uma tabela de quatro bytes `31 c0 90 48` dentro de seu corpo e salta sobre ela com `jmp 0x14`. `llvm-objdump -d` imprime `xorl %eax, %eax`, `nop` e `addq $0x1, %rax` em `0x13`; todo byte é decodificado e um `retq` está presente. Nomeie as três formas pelas quais essa listagem está errada, diga qual método acerta e por que a ferramenta de referência compartilha o erro, e diga o que a concordância entre seu decodificador e essa ferramenta prova e o que não prova.

## Short answer

A listagem está errada três vezes: o salto em `0xe` tem como alvo `0x14` e nenhuma instrução na listagem começa ali; a instrução que executa em `0x14` é um `addl $0x1, %eax` de 32 bits, enquanto a listagem mostra um `addq` de 64 bits um byte antes porque o último byte `48` da tabela foi engolido como um prefixo REX; e os quatro bytes da tabela aparecem como código. A descida recursiva a partir do símbolo segue o salto, decodifica seis instruções, lê `addl` no alvo e não reivindica nenhum byte de tabela ou preenchimento. `llvm-objdump` é em si uma varredura linear, logo herda o ponto cego da varredura: a concordância com ele verifica o decodificador nas fronteiras de instrução, e apenas a descida verifica quais instruções executam.

## Full answer

### Dois métodos, falhas opostas

Uma varredura linear começa no primeiro byte da seção de código, decodifica uma instrução, continua no byte seguinte e para no fim; dados dentro do código são decodificados como instruções e, em x86, o decodificador geralmente se ressincroniza em poucos bytes, razão pela qual o erro é difícil de ver e se diz que o método falha silenciosamente. A descida recursiva começa em uma entrada conhecida, segue saltos diretos e ambos os braços de um condicional, continua após uma chamada, para em um retorno e mantém um conjunto de visitados. Sua falha é a oposta: um salto indireto não tem alvo em seus bytes, então a caminhada para ali e todo bloco alcançável apenas por ele permanece desconhecido, que é o que acontece em `jmpq *%rax` no `grade` não otimizado.

### A armadilha sob cinco ferramentas

O harness de comparação relata a varredura com 8 inícios de instrução no intervalo da armadilha, com inícios extras em `0x10`, `0x12` e `0x13` e um início ausente em `0x14`. Três construtores de grafo relatam 6 inícios, 2 blocos e 1 aresta, e deixam `0x10` a `0x14` sem reivindicar. Um framework também inventa uma função nos bytes da tabela, duas instruções em um bloco de quatro bytes, de modo que o byte REX em `0x13` não pertence a nenhuma instrução. A última descoberta é a útil: nenhum construtor de grafo decodifica de `0x10` a `0x14`, então esses bytes ficam dentro de uma função e são dados.

### Para que serve o oráculo

O decodificador deve concordar com `llvm-objdump -d` em toda instrução de toda fixture, e ele concorda, em 86, 56, 84 e 11 instruções, 237 no total. Essa concordância prova que o decodificador lê prefixos, opcodes, ModRM, SIB, deslocamentos e imediatos do jeito que o manual diz. Não prova nada sobre alcançabilidade, porque o oráculo nunca perguntou. Uma medição de nove desmontadores em 981 binários gerados por compilador encontrou dados inline mais raros do que a literatura supunha e inícios de função como a primitiva difícil; a armadilha é rara na saída de compilador, e o salto indireto é comum.

### Contabilidade de bytes

Compare os dois métodos byte a byte. Bytes que apenas a varredura reivindica são preenchimento, dados, código atrás de um salto indireto ou código de uma função sem entrada conhecida. A varredura decodifica a seção inteira, então esses são os bytes a contabilizar. Bytes que a descida reivindica são os que ela alcança a partir daquela entrada; isso é alcançabilidade, não prova de que executam.

## Follow-ups

- **Level 2:** Troque o byte final da tabela de `48` por `e8` e recompile. O que a varredura imprime? Expected: um `callq` que engole o `addl` e o `retq`, com um alvo fora da seção; a função parece não ter retorno.
- **Level 3:** Por que a descida para em `jmpq *%rax` no `grade` não otimizado, e o que corrige isso? Expected: nenhum alvo está nos bytes; o resolvedor lê as cinco realocações da tabela e empurra quatro alvos distintos.
- **Level 3:** O que "falhar silenciosamente" significa em termos operacionais? Expected: o decodificador se ressincroniza em poucos bytes e não detecta nada a menos que acerte um opcode inválido, então uma listagem errada parece completa.
- **Level 4:** Como você classifica bytes que a descida não reivindica? Expected: preenchimento, dados, código atrás de um salto indireto ou parte de uma função sem entrada conhecida; contabilize cada byte como um desses ou como alcançado pela descida.

## Wrong answers

- "A ferramenta de referência está certa porque é a referência." Ela é uma varredura; é o oráculo para decodificação, não para alcançabilidade.
- "Use apenas a descida." Ela para em saltos indiretos e deixa código alcançável desconhecido até que uma tabela seja recuperada.
- "Todo byte foi decodificado, então a listagem está completa." Uma listagem diz quais bytes formam qual instrução, não quais instruções executam.

## Taught in

A [lição de desmontagem](../../../phases/13-tools-and-protocols/33-disassembly-and-control-flow/) constrói ambos os métodos e a fixture da armadilha, e a [lição de panorama](../../../phases/13-tools-and-protocols/37-the-reverse-engineering-landscape/) executa cinco ferramentas sobre ela e contabiliza cada byte.
