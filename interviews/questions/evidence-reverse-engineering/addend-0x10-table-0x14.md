---
id: addend-0x10-table-0x14
title: A tabela começa em 0x14 e o addend diz 0x10
card: evidence-reverse-engineering
kind: code-reading
level: 2
roles: [applied-ai-engineer, agentic-ai-engineer]
rounds: [coding, screen]
tags: [reverse-engineering, elf, relocation, symbol-table, file-offset]
minutes: 8
lessons: [phases/13-tools-and-protocols/32-program-anatomy-elf-from-scratch, phases/13-tools-and-protocols/33-disassembly-and-control-flow]
manuals: []
practice: []
cheatsheet: [re-from-scratch-tools]
related: []
updated: 2026-11-03
---

De um objeto realocável: o símbolo `grade` tem `st_value 0x10`, `st_size 46`, seção `.text`; `.text` tem `sh_offset 0x40` e `sh_addr 0`. A tabela de realocação guarda um registro no offset `0x36`, tipo `R_X86_64_PC32`, símbolo `.rodata`, addend `0x10`, e a instrução em `0x33` é `leaq (%rip), %rcx` cujos últimos quatro bytes são zero. Responda a três perguntas: quais bytes do arquivo formam `grade`, o que os bytes zero se tornam e por que o addend é `0x10` quando a tabela de retornos começa em `.rodata+0x14`.

## Short answer

O offset no arquivo de uma função é `sh_offset + st_value - sh_addr`, aqui `0x40 + 0x10`, portanto `grade` são os 46 bytes no offset de arquivo `0x50`, e `st_value` sozinho é um offset dentro da seção, não um lugar no arquivo. Os bytes zero são o campo de deslocamento de um operando relativo a RIP; o link-editor escreve `S + A - P` neles, o valor do símbolo mais o addend menos o endereço do campo. O processador soma esse campo ao endereço da próxima instrução, `0x3a`, que fica quatro bytes após o campo, então o alvo final é `.rodata + 0x10 + 4 = .rodata + 0x14`; o addend carrega o offset do alvo menos os quatro bytes entre o campo e o fim da instrução.

## Full answer

### Tabelas que apontam para tabelas

Apenas o cabeçalho ELF tem uma posição fixa no arquivo. Toda outra estrutura é encontrada por um offset armazenado em outra estrutura: `e_shoff` nomeia a tabela de cabeçalhos de seção, `sh_offset` nomeia os bytes de uma seção, `st_value` é um offset dentro da seção nomeada por `st_shndx`, enquanto `sh_addr` é zero em um objeto. Os tamanhos importam tanto quanto os inícios: `grade` termina no offset `0x3e` de `.text`, e os dois bytes `66 90` depois dele são um `nop` que o compilador adicionou para que a próxima função comece em uma fronteira de 16 bytes. Eles não pertencem a nenhum símbolo, um desmontador para em `st_size` e uma comparação de bytes os mascara.

### Três resultados de realocação

| Tipo | Fórmula | O que o link-editor faz |
|---|---|---|
| `R_X86_64_PC32` para um símbolo definido | `S + A - P` | escreve a distância e o registro some |
| `R_X86_64_PLT32` para uma função indefinida | `L + A - P` | cria uma entrada PLT e um slot GOT quando o símbolo permanece preemptível; quando o link vincula o símbolo, escreve a distância direta |
| `R_X86_64_64` em uma imagem independente de posição | `S + A` | mantém um registro relativo para o loader |

A mesma compensação aparece em todo operando relativo a RIP nas fixtures: uma chamada a `grade` carrega `grade-0x4` pelo mesmo motivo. As cinco words em `.rodata+0x14` leem `1, 2, 3, 4, 4`, que é como o compilador transformou o `switch` em uma tabela de valores de retorno em `-O1`.

### A tabela de saltos em -O0 usa a mesma aritmética

No objeto não otimizado, cada byte da tabela é zero e os alvos existem apenas como cinco registros em `.rela.rodata`. Aplique `S + A - P` à entrada `k` no offset `4k`: o valor armazenado é `.text + A - (.rodata + 4k)`, o código soma `.rodata` de volta, logo o alvo é `.text + A - 4k`. A entrada 0 é `0x91`, a entrada 1 é `0x8c - 4 = 0x88`, a entrada 2 é `0x7f`, e as entradas 3 e 4 são ambas `0x76`, o caso compartilhado.

### Quando os cabeçalhos de seção somem

Um linker pode remover a tabela de cabeçalhos de seção e `e_shoff` se torna zero; uma ferramenta que percorre seções não vê nada. O loader nunca olhou para eles: `PT_LOAD` mapeia um endereço para um offset de arquivo com `p_offset + (address - p_vaddr)`. Um endereço linkado também não é um endereço em tempo de execução, pois um executável independente de posição carrega em uma base que o kernel escolhe, e o offset no arquivo é a coordenada estável.

## Follow-ups

- **Level 2:** O que são os dois bytes logo após `grade`, e a quem pertencem? Expected: preenchimento de alinhamento, um `nop`, sem dono de símbolo; `st_size` é a condição de parada.
- **Level 3:** No objeto `-O0`, os bytes da tabela de saltos são todos zero. Onde estão os alvos? Expected: nos cinco registros de realocação; o alvo é igual ao addend menos `4k`, e o código soma a base da tabela de volta.
- **Level 3:** O executável está sem cabeçalhos de seção. Como encontrar os bytes por trás de um endereço? Expected: pelo cabeçalho de programa `PT_LOAD`, `p_offset + (address - p_vaddr)`.
- **Level 4:** Um descompilador mostra a tabela sob um nome `DAT_` em um endereço absoluto. Concilie isso com `.rodata+0x14`. Expected: ele posicionou o objeto em sua própria base e aplicou a realocação; subtraia a base que ele deu a `.rodata` e o offset é `0x14`.

## Wrong answers

- "`grade` está no offset de arquivo `0x10`." Esse é `st_value`, um offset dentro de `.text`; o offset no arquivo soma `sh_offset`.
- "A tabela começa em `0x10` porque o addend diz isso." O addend compensa os quatro bytes até o fim da instrução; o alvo é `0x14`.
- "A instrução é `lea 0(%rip)`." Os zeros são um espaço reservado que o link-editor preenche; o registro de realocação nomeia o operando.

## Taught in

A [lição do leitor ELF](../../../phases/13-tools-and-protocols/32-program-anatomy-elf-from-scratch/) deriva o offset de arquivo e o addend manualmente, e a [lição de desmontagem](../../../phases/13-tools-and-protocols/33-disassembly-and-control-flow/) aplica a mesma fórmula à tabela de saltos.
