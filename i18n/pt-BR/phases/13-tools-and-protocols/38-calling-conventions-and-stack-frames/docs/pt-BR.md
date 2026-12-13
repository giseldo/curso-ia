# Convenções de chamada e stack frames: System V, Windows x64 e AArch64

> Uma desmontagem mostra quais registradores uma função lê. Só a ABI diz o que esses registradores significam, e a ABI é escolhida pelo cabeçalho do objeto, então esta lição lê primeiro o cabeçalho e depois confere cada registrador com a regra que o colocou ali.

**Tipo:** Construção
**Linguagens:** Python, TypeScript, C, assembly x86-64 e AArch64
**Pré-requisitos:** Fase 13 · 32 (ELF do zero), Fase 13 · 33 (desmontagem e fluxo de controle)
**Tempo:** ~140 minutos

## Objetivos de aprendizagem

- Escolher a convenção de chamada a partir do cabeçalho do objeto: ELF x86-64 é a psABI System V, COFF AMD64 é Microsoft x64, ELF AArch64 é AAPCS64, Mach-O arm64 é a variante da Apple.
- Decodificar o prólogo de uma função byte a byte para cada ABI e colocar cada registrador salvo, o endereço de retorno e o frame pointer em seu offset a partir do stack pointer de entrada.
- Inferir os registradores de parâmetro de uma função a partir dos registradores que ela lê antes de escrever, e os slots de argumentos na pilha a partir das cargas acima do stack pointer de entrada.
- Distinguir as sequências independentes de registradores do System V dos slots posicionais do Microsoft x64, e ambos dos contadores NGRN e NSRN do AAPCS64.
- Conferir cada inferência com a assinatura do código-fonte, com a regra da especificação e com os próprios dados de unwind do compilador em `.pdata`, `.xdata` e `.eh_frame`.
- Comparar como Ghidra, IDA, Binary Ninja, radare2, rizin e angr nomeiam e recuperam os mesmos fatos, e registrar onde a saída deles discorda do código-fonte.

## O problema

Você compilou `convention.c` para Linux x86-64 em `-O2` e pediu ao radare2 6.2.4 os argumentos de `eight_args`. Ele respondeu com sete: `rdi`, `rsi`, `rdx`, `r8`, `r9`, `rsp+0x8` e `rsp+0x10`. O código-fonte C tem oito parâmetros. Os bytes leem `%rcx` exatamente uma vez, em `leaq (%rdx,%rcx), %rax`, e a recuperação de variáveis da ferramenta não contou um registrador que só aparece dentro de um endereço.

Depois você abriu a build Windows do mesmo arquivo no rizin 0.9.1. Ele reportou a convenção como `amd64` e encontrou `r8`, `rcx`, `rdx` e três slots de pilha. O objeto é COFF, então a convenção é Microsoft x64, o quarto argumento em registrador é `r9` e há quatro slots de pilha. As duas ferramentas perdem registradores diferentes no mesmo código-fonte.

Uma listagem é uma sequência de instruções. Uma convenção de chamada é um contrato que vive fora da listagem: quais registradores carregam argumentos, quais o callee deve preservar, onde ficam o endereço de retorno e os argumentos de pilha, e o que o caller deve deixar acima do stack pointer. Quatro documentos definem os contratos que importam aqui. A psABI System V AMD64 (versão 1.0, build datada de 12 de março de 2025), seções 3.2.1 a 3.2.3. As páginas da convenção de chamada, do uso de pilha e do prólogo e epílogo do Microsoft x64 (datas das páginas de 2018-12-17 a 2025-03-19). A AAPCS64 da Arm, versão 2025Q4 (23 de janeiro de 2026), seções 6.1 a 6.9. As notas de plataforma arm64 da Apple. Esta lição lê essas regras, as aplica a um arquivo C compilado de três formas e constrói o analisador que transforma uma listagem em uma lista verificada de localizações de parâmetros, registradores salvos e offsets de frame.

```figure
re-38-three-frames
```

## Um cabeçalho escolhe o livro de regras

`convention.c` tem doze funções: `leaf_add`, `eight_args`, `mixed`, `by_value`, `big_ret`, `sum_varargs`, `keeps` e cinco chamadores de funções `extern` com os mesmos formatos. As structs usam `long long`, porque `long` tem 4 bytes no alvo MSVC e 8 bytes nos outros, e uma struct que muda de tamanho muda de convenção. O Apple clang 17.0.0 o compilou sete vezes a partir desta máquina: `-target x86_64-unknown-linux-gnu`, `x86_64-pc-windows-msvc` e `aarch64-unknown-linux-gnu` em `-O0` e `-O2`, e `arm64-apple-macos` em `-O2`. Nenhum header de Linux ou Windows está instalado, então o arquivo declara o que precisa e inclui apenas o `stdarg.h` e o `stddef.h` do próprio clang.

`describe_object()` em `code/main.py` lê o número mágico de 4 bytes e um campo de máquina e nomeia o contrato:

| Cabeçalho | Campo | Valor | Livro de regras |
|---|---|---|---|
| `7f 45 4c 46` ELF | `e_machine` no offset 0x12 | 62 | psABI System V AMD64 |
| `64 86` COFF | `Machine` no offset 0 | 0x8664 | Microsoft x64 |
| `7f 45 4c 46` ELF | `e_machine` | 183 | AAPCS64 |
| `cf fa ed fe` Mach-O 64 | `cputype` no offset 4 | 0x0100000c | AAPCS64 com diferenças da Apple |

Os três contratos discordam em quase toda linha da tabela a seguir. Cada valor é citado do documento nomeado na linha de cabeçalho, e cada um é conferido por um teste contra os fixtures.

| Regra | psABI System V | Microsoft x64 | AAPCS64 |
|---|---|---|---|
| Argumentos inteiros | `%rdi %rsi %rdx %rcx %r8 %r9`, próximo registrador livre | `RCX RDX R8 R9`, por posição | `x0` a `x7`, por NGRN |
| Argumentos de ponto flutuante | `%xmm0` a `%xmm7`, próximo registrador livre | `XMM0` a `XMM3`, por posição | `v0` a `v7`, por NSRN |
| Resultado inteiro | `%rax`, depois `%rdx` | `RAX` | `x0`, depois `x1` |
| Resultado de ponto flutuante | `%xmm0`, depois `%xmm1` | `XMM0` | `v0` |
| Resultado grande demais para registradores | endereço passado em `%rdi` "as if it were the first argument", retornado em `%rax` | ponteiro em `RCX`, argumentos deslocados para a direita, retornado em `RAX` | endereço em `x8`, `x0` a `x7` intocados |
| Callee-saved | `%rbp %rbx %r12` a `%r15` | `RBX RBP RDI RSI RSP R12` a `R15`, `XMM6` a `XMM15` | `r19` a `r29`, `SP`, 64 bits baixos de `v8` a `v15` |
| Primeiro argumento de pilha na entrada | `8(%rsp)` | `40(%rsp)`, acima de um shadow store de 32 bytes | `0(sp)` |
| Abaixo do stack pointer | red zone de 128 bytes | "considered volatile" | sem red zone (Apple: 128 bytes) |
| Alinhamento na chamada | `(%rsp + 8)` múltiplo de 16 na entrada | alinhado a 16 bytes fora do prólogo e do epílogo | `SP mod 16 = 0` |
| Marcador variádico | `%al` guarda um limite superior de registradores vetoriais usados | floats duplicados no registrador inteiro | nenhum em registradores; a Apple usa slots de pilha de 8 bytes |

## System V: duas sequências independentes de registradores e uma red zone

A psABI 3.2.3 classifica cada eightbyte de cada argumento como INTEGER, SSE ou MEMORY e depois atribui registradores a partir de duas listas que não interagem. "INTEGER" pega "the next available register of the sequence %rdi, %rsi, %rdx, %rcx, %r8 and %r9". SSE pega `%xmm0` a `%xmm7`. "If there are no registers available for any eightbyte of an argument, the whole argument is passed on the stack", e os argumentos em memória "are pushed on the stack in reversed (right-to-left) order".

`eight_args(a, b, c, d, e, f, g, h)` em `-O2` tem 27 bytes:

```text
      10: 48 01 fe                     	addq	%rdi, %rsi
      13: 48 8d 04 0a                  	leaq	(%rdx,%rcx), %rax
      17: 48 01 f0                     	addq	%rsi, %rax
      1a: 4c 01 c0                     	addq	%r8, %rax
      1d: 4c 01 c8                     	addq	%r9, %rax
      20: 48 03 44 24 08               	addq	0x8(%rsp), %rax
      25: 48 03 44 24 10               	addq	0x10(%rsp), %rax
      2a: c3                           	retq
```

Seis registradores, depois duas cargas em `8(%rsp)` e `16(%rsp)`. A Figura 3.3 da psABI coloca "memory argument eightbyte 0" em `16(%rbp)` quando `%rbp` é a base do frame, o que equivale a `8(%rsp)` na entrada, antes de qualquer push. `g` está em 8, `h` em 16.

`mixed(int i, double d, long long l, float f)` mostra as duas listas. Os inteiros ocupam `%edi` e `%rsi`, o primeiro e o segundo registradores INTEGER. O double e o float ocupam `%xmm0` e `%xmm1`, o primeiro e o segundo registradores SSE. A primeira instrução é `cvtsi2sd %edi, %xmm2`, e `%xmm2` é um registrador temporário que a função escreve antes de ler. Um analisador que trate o destino de `cvtsi2sd` como leitura inventa um terceiro argumento de ponto flutuante. O radare2 fez exatamente isso e reportou `mixed` como `(double arg1, double arg2, double arg3)` em `xmm0`, `xmm1`, `xmm2`.

`by_value(struct pair p)` passa uma struct de 16 bytes como dois eightbytes INTEGER em `%rdi` e `%rsi`, e a retorna da mesma forma: `leaq 0x1(%rdi), %rax; leaq -0x1(%rsi), %rdx; retq`. `big_ret(long long seed)` retorna 32 bytes, que é a classe MEMORY, e a psABI diz "the caller provides space for the return value and passes the address of this storage in %rdi as if it were the first argument". `seed` vai para `%rsi`, e a função começa com `movq %rdi, %rax` porque "On return %rax will contain the address that has been passed in by the caller in %rdi".

A red zone é a outra assinatura do System V. psABI 3.2.2: "The 128-byte area beyond the location pointed to by %rsp is considered to be reserved and shall not be modified by signal or interrupt handlers." Em `-O0`, `eight_args` é `pushq %rbp; movq %rsp, %rbp` e depois seis stores de `-0x8(%rbp)` a `-0x30(%rbp)` sem nenhum `subq`. Os stores ficam 48 bytes abaixo do stack pointer. A build `-O2` de `sum_varargs` aloca 88 bytes com `subq $0x58, %rsp` e depois escreve a register save area de `-0x58(%rsp)` até `-0x80(%rsp)`: 128 bytes abaixo do stack pointer, a red zone inteira. Compile o mesmo arquivo com `-mno-red-zone` e `leaf_add` ganha um `pushq %rax` e um `addq $0x8, %rsp` para guardar seus 8 bytes de locais acima do stack pointer.

Chamadas variádicas adicionam um registrador. "%al is used as hidden argument to specify the number of vector registers used", um limite superior de 0 a 8. `call_varargs` o define com `xorl %eax, %eax` em `-O2` e `movb $0x0, %al` em `-O0`. `sum_varargs` o lê primeiro: `testb %al, %al; je` pula oito saves `movaps %xmmN` quando nenhum registrador vetorial foi usado.

## Microsoft x64: posições, um shadow store e nenhuma red zone

As regras da Microsoft são posicionais. "Integer arguments are passed in registers RCX, RDX, R8, and R9. Floating point arguments are passed in XMM0L, XMM1L, XMM2L, and XMM3L." e "Any floating-point and double-precision arguments in the first four parameters are passed in XMM0 - XMM3, depending on position." O mesmo `mixed` chega como `%ecx`, `%xmm1`, `%r8`, `%xmm3`: o slot 0 é um int, então `RCX`; o slot 1 é um double, então `XMM1`; o slot 3 é um float, então `XMM3`. `XMM0` e `XMM2` ficam vazios.

O caller também precisa deixar espaço. "The caller must always allocate sufficient space to store four register parameters, even if the callee doesn't take that many parameters." As páginas chamam isso de shadow store ou home addresses, e os quatro slots são "effectively owned by the called function". Na entrada, `0(%rsp)` é o endereço de retorno, `8(%rsp)` a `39(%rsp)` são os quatro homes, e o primeiro argumento de pilha está em `40(%rsp)`. `eight_args` em `-O2` lê `0x28(%rsp)`, `0x30(%rsp)`, `0x38(%rsp)`, `0x40(%rsp)`: 40, 48, 56, 64.

O lado do caller mostra a aritmética. `call8` em `-O2` é `subq $0x48, %rsp` e depois stores de 5, 6, 7, 8 em `0x20(%rsp)` a `0x38(%rsp)` antes de `movl $1, %ecx` e companhia. 72 bytes são 32 para o shadow store, 32 para quatro argumentos de pilha e 8 para que o endereço de retorno fique em uma fronteira de 16 bytes. `call_varargs` tem apenas argumentos em registradores e ainda assim aloca `subq $0x28, %rsp`: 32 para o shadow store e 8 para alinhamento. `keeps` faz push de três registradores não voláteis (24 bytes) e depois `subq $0x20, %rsp`, para que `ext` encontre seu shadow store de 32 bytes abaixo do endereço de retorno.

Structs seguem sua própria regra. "Any argument that doesn't fit in 8 bytes, or isn't 1, 2, 4, or 8 bytes, must be passed by reference." e "16-byte arguments are passed by reference." Portanto, `by_value` recebe um ponteiro para uma cópia em `%rdx`, depois de um ponteiro de resultado oculto em `%rcx`: "the caller must allocate memory for the return value and pass a pointer to it as the first argument. The remaining arguments are then shifted one argument to the right." `call_pair` constrói a cópia em `0x20(%rsp)` com `movaps`, passa `leaq 0x20(%rsp), %rdx`, passa o buffer de resultado com `leaq 0x38(%rsp), %rcx` e lê `.b` de volta de `0x40(%rsp)`.

Não há red zone. "All memory beyond the current address of RSP is considered volatile: The OS, or a debugger, may overwrite this memory during a user debug session, or an interrupt handler." O `leaf_add` de `-O0` precisa de 8 bytes de locais e os obtém com `pushq %rax` na entrada e `popq %rcx` antes de `retq`, duas instruções de um byte em vez de um `subq` e um `addq`. A página de uso de pilha define a folha que pode fazer isso: "A leaf function is one that does not require a function table entry. It can't make changes to any nonvolatile registers, including RSP".

Callees variádicos fazem home de seus registradores. "For vararg or unprototyped functions, any floating point values must be duplicated in the corresponding general-purpose register." `sum_varargs` em `-O2` armazena `%rdx`, `%r8`, `%r9` em `0x18(%rsp)`, `0x20(%rsp)`, `0x28(%rsp)` depois de um `pushq %rax`, que são os offsets de entrada 16, 24, 32: os homes do segundo, terceiro e quarto parâmetros em registrador. Seu `va_list` é `leaq 0x18(%rsp), %rax`, o home de `%rdx`, o primeiro argumento sem nome.

## AAPCS64 e o que a Apple muda

A AAPCS64 6.8.2 percorre uma lista de regras com dois contadores. C.9: um argumento integral "is copied to the least significant bits in x[NGRN]" e NGRN incrementa. C.1 faz o mesmo para argumentos de ponto flutuante com NSRN. C.12: um composto de no máximo `8 - NGRN` double-words é "copied into consecutive general-purpose registers". C.13 define "The NGRN is set to 8" assim que um argumento vai para a pilha, de modo que nada volta aos registradores depois. `eight_args` usa `x0` a `x7` e nunca toca na pilha. `mixed` é `w0`, `d0`, `x1`, `s1`. `by_value` é `x0` e `x1` na entrada e na saída.

6.9 diz que um resultado que seria passado em registradores "is returned in the same registers", caso contrário "The address of the memory block shall be passed as an additional argument to the function in x8". `big_ret` escreve `str x0, [x8]`, `stur q0, [x8, #0x8]`, `str x9, [x8, #0x18]` e nunca escreve `x0`. `call_big` faz `mov x8, sp`, e `seed` permanece em `x0`, porque 6.9 acrescenta "there is no requirement for the callee to preserve the value stored in x8" e `x8` não é um dos registradores de argumento.

6.1.1: "A subroutine invocation must preserve the contents of the registers r19-r29 and SP." 6.4.5.2: em uma interface pública "SP mod 16 = 0". A pilha é full-descending e "No thread is permitted to access (for reading or for writing) the inactive region" abaixo dela, então o `leaf_add` de `-O0` no Linux emite `sub sp, sp, #0x10` para 8 bytes de locais onde o System V usou a red zone.

6.4.6 define o frame record: "a frame record of two 64-bit values on the stack ... The lowest addressed double-word shall point to the previous frame record and the highest addressed double-word shall contain the value passed in LR on entry to the current function." e "The location of the frame record within a stack frame is not specified." O clang mostra as duas posições neste único arquivo. `keeps` em `-O2` no Linux coloca o record na base com `stp x29, x30, [sp, #-0x30]!; mov x29, sp`. A mesma função em `-O0` o coloca no topo com `sub sp, sp, #0x20; stp x29, x30, [sp, #0x10]; add x29, sp, #0x10`.

As notas arm64 da Apple mantêm os registradores e o alinhamento e mudam o frame, a red zone e as chamadas variádicas. "The frame pointer register (x29) must always address a valid frame record. Some functions, such as leaf functions or tail calls, may opt not to create an entry in this list." A build da Apple de `keeps` salva `x22, x21, x20, x19` primeiro e coloca o record no topo: `stp x29, x30, [sp, #0x20]; add x29, sp, #0x20`. "The platforms reserve register x18. Don't use this register." "The ARM64 red zone consists of the 128 bytes immediately below the stack pointer", e o clang ainda emitiu `sub sp, sp, #0x10` para a folha de `-O0`, então o compilador não a usa por padrão. Argumentos variádicos são atribuídos "to the appropriate number of 8-byte stack slots" e "the type va_list is an alias for char*". `call_varargs` na Apple armazena 10, 20, 30 em `[sp]`, `[sp, #8]`, `[sp, #0x10]` e passa apenas `w0`; a build Linux passa `w1`, `w2`, `w3` e faz tail call com `b extva`. O `sum_varargs` da Apple lê `add x8, sp, #0x10`, o stack pointer do caller, como seu `va_list`; o `sum_varargs` do Linux salva `x1` a `x7` e `q0` a `q7` em um frame de 224 bytes e inicializa os campos da estrutura `__gr_offs` com -56 e `__vr_offs` com -128 com um único `mov x8, #-0x38; movk x8, #0xff80, lsl #32`.

Os símbolos também diferem. O Mach-O prefixa todo símbolo C com `_`, então a listagem mostra `_keeps` e a primeira função aparece sob o rótulo privado `ltmp0`. O analisador renomeia rótulos pela tabela de símbolos.

## Decodifique um prólogo à mão, três vezes

`keeps(int n)` chama `ext(i)` em um loop e mantém `n`, `i` e `acc` através da chamada, então toda ABI precisa salvar registradores. Leia os primeiros bytes da build `-O2` para cada alvo.

System V, 4 bytes:

1. `55` é `push r64` com o registrador nos três bits baixos: `50 + 5`, `%rbp`. Profundidade 8, `%rbp` salvo no offset de entrada -8.
2. `41 56`: `41` é REX com `B` ligado, `56` é `50 + 6`. REX.B estende 6 para 14: `pushq %r14` em -16.
3. `53` é `50 + 3`: `pushq %rbx` em -24.

Três pushes são 24 bytes. O endereço de retorno soma 8, e 32 é múltiplo de 16, então o `callq ext` dentro do loop fica alinhado sem um `subq`. Não há `movq %rsp, %rbp`, portanto esta build não tem frame pointer. O corpo usa `%rbp` como registrador callee-saved que guarda `acc` (`xorl %ebp, %ebp`, `addl %eax, %ebp`). O epílogo é o espelho: `5b 41 5e 5d c3`.

Microsoft x64, 7 bytes:

1. `56` é `pushq %rsi` em -8. `57` é `pushq %rdi` em -16. `53` é `pushq %rbx` em -24. Os três são não voláteis aqui, e `RDI` e `RSI` eram registradores de argumento no System V.
2. `48 83 ec 20`: REX.W, opcode `83 /5` com imediato de 8 bits, o ModRM `ec` é `11 101 100`: `subq $0x20, %rsp`. Profundidade 56.

56 mais o endereço de retorno dá 64, alinhado. Os 32 bytes são o shadow store devido a `ext`. A página de epílogo permite apenas "an add RSP,constant or lea RSP,constant[FPReg], followed by a series of zero or more 8-byte register pops and a return or a jmp", e os bytes são `48 83 c4 20 5b 5f 5e c3`.

AArch64, 16 bytes em quatro words, little-endian:

1. `a9bd7bfd` é `stp` com pre-index. Os bits 31:30 `10` selecionam registradores de 64 bits, os bits 25:23 `011` selecionam pre-index, o bit 22 é 0 para store. imm7 nos bits 21:15 é `1111010`, que é -6, escalado por 8: -48. Rt2 em 14:10 é 30, Rn em 9:5 é 31 (`sp`), Rt em 4:0 é 29. `stp x29, x30, [sp, #-0x30]!`: o stack pointer cai 48, `x29` vai para -48 e `x30` para -40.
2. `f9000bf5` é `str` com offset de 12 bits sem sinal escalado por 8: imm12 em 21:10 é 2, Rn é `sp`, Rt é 21. `str x21, [sp, #0x10]`, offset de entrada -32.
3. `910003fd` é `add` imediato: imm12 é 0, Rn é `sp`, Rd é 29. `mov x29, sp`: o frame pointer aponta para o record em -48.
4. `a9024ff4` é `stp` com offset com sinal: imm7 é 4, escalado para 32. Rt2 é 19, Rt é 20. `stp x20, x19, [sp, #0x20]`: `x20` em -16, `x19` em -8.

O frame tem 48 bytes: `x29` em 0, `x30` em 8, `x21` em 16, 8 bytes de padding em 24, `x20` em 32, `x19` em 40. A word mais baixa do record aponta para o record anterior e a word seguinte guarda LR, como a 6.4.6 exige. `cmp w0, #0x1` fica entre o primeiro e o segundo store; o scheduler o moveu para o prólogo, e o analisador tolera uma comparação ou uma instrução aritmética entre operações de pilha.

## O compilador escreveu os mesmos fatos duas vezes

O parse de um prólogo é uma derivação. O compilador emite uma segunda para o unwinder, e as duas devem concordar.

No Windows, a segunda derivação é `.pdata` e `.xdata`. Compile o objeto `-O2` sem `-fno-asynchronous-unwind-tables` e `llvm-objdump -h` mostra `.xdata` de 0x34 bytes e `.pdata` de 0x48 bytes. 0x48 é 72, seis entradas `RUNTIME_FUNCTION` de 12 bytes com três relocações `IMAGE_REL_AMD64_ADDR32NB` cada. As seis são `sum_varargs`, `keeps`, `call8`, `call_varargs`, `call_pair` e `call_big`. As outras seis funções são folhas, e a página de tratamento de exceções diz "If the search doesn't find a function table entry, the code is assumed to be part of a leaf function, and RSP directly addresses the return pointer."

Os bytes de `.xdata` para `keeps` são `01 07 04 00 07 32 03 30 02 70 01 60`. `UNWIND_INFO` começa com Version em 3 bits e Flags em 5 bits: versão 1, sem flags. SizeOfProlog é 7, CountOfCodes é 4, FrameRegister e FrameOffset são 0. Cada `UNWIND_CODE` é um offset no prólogo e um byte de opcode e info. `07 32`: no offset 7, op 2 é `UWOP_ALLOC_SMALL`, info 3 significa `3 * 8 + 8 = 32` bytes. `03 30`: op 0 é `UWOP_PUSH_NONVOL`, o registrador 3 é `rbx`. `02 70`: `rdi`. `01 60`: `rsi`. Os códigos são armazenados na ordem inversa da execução, e nomeiam os mesmos três pushes e a mesma alocação de 32 bytes que os bytes `56 57 53 48 83 ec 20`. A entrada de `sum_varargs` é `01 01 01 00 01 02 00 00`: um prólogo de 1 byte com um código, `UWOP_ALLOC_SMALL` de 8 bytes. É assim que o unwinder enxerga `pushq %rax`: uma alocação, porque `%rax` é volátil e nada está sendo salvo.

No Linux, a segunda derivação é `.eh_frame`, que a psABI 4.2.4 define e a seção 6.4 do DWARF 5 codifica. `llvm-dwarfdump --eh-frame` no objeto relocável imprime um FDE por função e resolve as relocações `R_X86_64_PC32`, então os intervalos são utilizáveis. Para `keeps`:

```text
  DW_CFA_def_cfa_offset: +16
  DW_CFA_def_cfa_offset: +24
  DW_CFA_def_cfa_offset: +32
  DW_CFA_offset: RBX -32
  DW_CFA_offset: R14 -24
  DW_CFA_offset: RBP -16
```

A CFA é o stack pointer antes da chamada, 8 acima do stack pointer de entrada, então `RBP -16` é o offset de entrada -8, `R14 -24` é -16, `RBX -32` é -24, e o maior offset de CFA, 32, é o frame de 24 bytes mais o endereço de retorno. O FDE de AArch64 para `keeps` diz `DW_CFA_def_cfa: W29 +48` com `W29 -48`, `W30 -40`, `W21 -32`, `W20 -16`, `W19 -8`. Ali a CFA é o próprio stack pointer de entrada, então os offsets são os offsets de frame sem conversão, e a CFA é definida a partir de `x29` enquanto o frame record está ativo. `eh_frame_cross_check()` executa essa comparação para todos os 12 FDEs dos dois objetos. Uma entrada exigiu cuidado: `call8` no System V faz push de dois argumentos de saída no meio do corpo, então seu maior offset de CFA é 32 enquanto o frame do prólogo é 8, e a checagem compara o stack pointer mais profundo que o corpo alcança, 24, mais 8.

## Como as ferramentas chamam isso

Toda ferramenta da área tem uma estrutura de dados para a convenção de chamada e um passe que atribui uma a uma função. Os nomes diferem e as lacunas diferem. As ferramentas fechadas são descritas a partir de sua documentação; as abertas foram executadas nos fixtures e sua saída está capturada ao lado dos objetos.

**Ghidra 12.1.4 (Apache-2.0).** As regras vivem em arquivos de especificação do compilador, `.cspec`, ao lado da linguagem SLEIGH. `x86-64-gcc.cspec` declara um `<default_proto>` chamado `__stdcall`, "Derived from System V Application Binary Interface AMD64 Architecture Processor Supplement April 2016", com listas `<pentry>` para `XMM0_Qa` a `XMM7_Qa` e `RDI, RSI, RDX, RCX, R8, R9`, uma entrada de pilha no offset 8, uma regra `join_dual_class` para tipos de até 16 bytes, saídas `XMM0_Qa, XMM1_Qa, RAX, RDX` e `hidden_return` para o resto. `x86-64-win.cspec` declara `__fastcall` com quatro elementos `<group>` que emparelham `XMM0_Qa` com `RCX`, `XMM1_Qa` com `RDX` e assim por diante, que é a regra posicional, uma entrada de pilha no offset 40, `convert_to_ptr` para structs de 3, 5, 6 ou 7 bytes com o comentário "only structs of size 8,16,32,64 bits can be packed to register", `unaffected` listando `RBX RBP RDI RSI RSP R12` a `R15` e `XMM6` a `XMM15`, e um `localrange` de pilha 8 a 39, que é o shadow store. `AARCH64.cspec` declara `__cdecl` cuja primeira entrada é `x8` com `storage="hiddenret"`, depois `q0` a `q7` e `x0` a `x7`, `convert_to_ptr` para structs de 17 bytes ou mais, e `killedbycall` incluindo `x8` com o comentário "indirect result location register, which is not reflected in the pentry list". O estágio final do decompilador se chama "Establish Function's Prototype"; os analisadores são "Call Convention ID" e "Decompiler Parameter ID"; a opção de programa "Prototype Evaluation" escolhe o modelo padrão.

**IDA Pro e IDA Free (Hex-Rays, comercial; versão atual 9.4, build 9.4.260714).** O tipo da função é uma declaração C definida por SetType, e "IDA will use the type information to comment the disassembly with the information about function arguments." Localizações que nenhuma convenção padrão produz são escritas na convenção própria do IDA: `int __usercall func@<ebx>(int x, int y@<esi>)` coloca o resultado em `EBX` e `y` em `ESI`, e `@<^12.4>` nomeia uma localização de pilha por offset e tamanho. `__userpurge` é o mesmo com limpeza de pilha pelo callee. A mesma página lista `__spoils` para o conjunto sobrescrito, `__hidden`, `__return_ptr` e `__struct_ptr` para os argumentos implícitos que esta lição recupera à mão. A ação "Decompile as call" do decompilador aceita um protótipo `__usercall` para uma instrução. O IDA Free suporta apenas x86 e x86-64.

**Binary Ninja 6.0 "Krypton" (Vector 35, comercial, com uma edição Free que decompila x86, x86_64, ARMv7 e AArch64).** Uma `Platform` "contains all information related to the execution environment of the binary, mainly the calling conventions used, the operating system, and the architecture", e a lista inclui `linux-x86_64`, `windows-x86_64`, `linux-aarch64` e `mac-aarch64`, cada uma com um `default_calling_convention`. Uma `CallingConvention` tem `int_arg_regs`, `float_arg_regs`, `callee_saved_regs`, `caller_saved_regs`, `int_return_reg`, `high_int_return_reg`, `float_return_reg` e duas flags que codificam diretamente as diferenças desta lição: `arg_regs_share_index`, "When True, the Nth argument consumes the Nth slot of both the integer and float register lists regardless of its type", e `stack_reserved_for_arg_regs`, "the shadow/home space used by the Windows x64 calling convention". `eligible_for_heuristics`, `required_arg_regs` e `required_clobbered_regs` guiam sua detecção heurística de convenção. Os tipos de plataforma são headers C em `types/platform/`, um por nome de plataforma.

**radare2 6.2.4 (LGPL-3.0, executado aqui).** `afcl` lista as convenções que o plugin de arquitetura conhece: `amd64 amd64syscall dlang golang golang_abi0 ms p9 reg swift` para x86-64 e `arm64 dlang golang p9 reg swift` para AArch64. `afc` reporta a convenção da função atual, `afcr` imprime `cc.amd64.arg0: rdi` até `arg5: r9` e `ret0: rax`, e os perfis são arquivos SDB chamados `cc-ARCH-BITS.sdb`. O radare2 escolheu `amd64` para o objeto ELF e `ms` para o objeto COFF, que é a divisão correta. `afv` lista argumentos e variáveis, e `afs` imprime uma assinatura. No objeto Linux `-O2`, `afv` encontrou sete argumentos para `eight_args` e deixou `rcx` de fora; no objeto Windows encontrou `rcx, rdx, r8` e quatro slots de pilha e deixou `r9` de fora. Os dois registradores ausentes aparecem só dentro de um `lea`. Em `mixed`, ele reportou `double arg1 @ xmm0, arg2 @ xmm1, arg3 @ xmm2` no Linux e nenhum argumento no Windows. Em AArch64 encontrou `x0` a `x7` para `eight_args`, e para `big_ret` listou `x0` e `double arg2 @ d1` onde a função lê `x8` e carrega uma constante em `q1`. Toda assinatura de `afs` começa com `void`, porque o tipo de retorno não é inferido. Em `-O0`, onde todo argumento é armazenado no frame, `afv` encontrou os oito argumentos de `eight_args` com `rbp+0x10` e `rbp+0x18` para o par de pilha.

**rizin 0.9.1 (LGPL-3.0, executado aqui) e Cutter 2.5.0.** `afcl` lista `amd64 amd64syscall ms reg swift`. `afc` retornou `amd64` para o objeto COFF, então o perfil Microsoft existe e não foi selecionado pelo formato. `afi` listou sete argumentos para `eight_args` no Linux, de novo sem `rcx`, e no Windows `r8, rcx, rdx` com três slots de pilha, sem `r9` e sem o slot em `0x40`. `afv` não existe; o comando de listagem é `afvl`. O Cutter é o front end gráfico sobre o rizin.

**angr 10.0.3 (BSD-2, executado aqui).** `CFGFast` seguido de `CompleteCallingConventions(recover_variables=True)` define `function.calling_convention` como `SimCCSystemVAMD64`, `SimCCMicrosoftAMD64` ou `SimCCAArch64`, pelo formato do binário, e `function.prototype` como uma assinatura. Ele recuperou todos os oito argumentos de `eight_args` nos três alvos, o ponteiro oculto de `big_ret` em x86-64 como `(BOT*, long long) -> BOT*`, a struct por referência do `by_value` do Windows como `(BOT*, BOT*) -> BOT*` e o `sum_varargs` variádico do System V como `(long long, ...)`. Suas lacunas são diferentes das do radare2: `mixed` voltou como `(long long, long long, double, float)` no System V e no AArch64, os registradores certos na ordem errada, porque a lista de inteiros é impressa antes da lista de floats; o `big_ret` de AArch64 voltou como `(long long) -> double`, então a convenção de `x8` foi perdida e os stores vetoriais foram lidos como resultado; e o `sum_varargs` de AArch64 voltou com 16 parâmetros, toda a register save area.

**Outras.** O Hopper 6.6.0 é um desmontador e decompilador comercial para macOS e Linux; seu tratamento de convenções não foi executado nem documentado para esta lição. lldb 1703 e gdb mostram o frame ativo com `frame info` e `register read`, que é a visão dinâmica da lição 42 dos mesmos offsets. O Compiler Explorer mostra as três listagens lado a lado a partir do código-fonte, que é a forma mais rápida de confirmar uma regra antes de procurá-la nos bytes.

| Conceito | Ghidra | IDA | Binary Ninja | radare2 / rizin | angr | esta lição |
|---|---|---|---|---|---|---|
| O objeto da convenção | `prototype` em um `.cspec` | palavra-chave de convenção de chamada no tipo da função | `CallingConvention` em uma `Platform` | nome de `afc`, `cc-ARCH-BITS.sdb` | subclasse de `SimCC` | `expected_locations(abi, name)` |
| Padrão por alvo | `<default_proto>` por cspec | configuração do compilador | `Platform.default_calling_convention` | `afc=`, `anal.cc` | por formato | `describe_object()` |
| Registradores de argumento | lista `<pentry>`, `<group>` para posicional | `@<reg>` em `__usercall` | `int_arg_regs`, `float_arg_regs`, `arg_regs_share_index` | `cc.NAME.argN` | `ARG_REGS`, `FP_ARG_REGS` | `INT_ARG_REGS`, `FLOAT_ARG_REGS` |
| Shadow store | `localrange` pilha 8 a 39 | implícito | `stack_reserved_for_arg_regs` | `cc.ms.argn=stack` | `STACKARG_SP_DIFF` | `STACK_ARG_BASE[WIN64] = 40` |
| Ponteiro de resultado oculto | `hidden_return`, `storage="hiddenret"` | `__return_ptr`, `__hidden` | tipo de retorno grande demais para `int_return_reg` | não modelado | `BOT*` como primeiro argumento | `HIDDEN_RETURN_REG` |
| Callee-saved | `<unaffected>` | `__spoils` lista o oposto | `callee_saved_regs` | perfil | `CALLEE_CLEANUP` e arquitetura | `CALLEE_SAVED` |
| Atribuir uma a uma função | analisador "Call Convention ID", "Establish Function's Prototype" | usuário ou biblioteca de tipos | detecção heurística com `required_arg_regs` | `afc`, `afva`, `aaft` | `CallingConventionAnalysis` | read-before-write mais o livro de regras |

## Construa na prática

Execute a demo:

```bash
cd phases/13-tools-and-protocols/38-calling-conventions-and-stack-frames
python3 code/main.py
npx tsx code/main.ts
```

A saída é um relatório JSON. Para cada um dos sete objetos, ele nomeia o formato, a máquina e a ABI, e para cada uma das doze funções dá os bytes do prólogo, os registradores salvos com offsets de entrada, o tamanho do frame, o frame pointer, os registradores de parâmetro, os offsets dos argumentos de pilha, os spills, o registrador de retorno ou ponteiro oculto, as profundidades de chamada e os registradores e stores de saída dos callers. Toda função termina com suas checagens: a regra, o valor esperado pela assinatura, o valor observado nos bytes e se concordam. O relatório termina com as duas checagens cruzadas de unwind e as capturas das ferramentas. Nas 84 análises de função, rodam 489 checagens e todas as 489 concordam.

Formato esperado:

```json
{
  "objects": {
    "convention-x86_64-windows-O2": {
      "format": "COFF", "machine": "AMD64", "abi": "Microsoft x64", "checks": "73/73 agree",
      "functions": {
        "keeps": {
          "prologue": ["56  pushq %rsi", "57  pushq %rdi", "53  pushq %rbx", "48 83 ec 20  subq $0x20, %rsp"],
          "frameBytes": 56,
          "savedRegisters": [{"register": "rsi", "entryOffset": -8}, {"register": "rdi", "entryOffset": -16}, {"register": "rbx", "entryOffset": -24}],
          "parameterRegisters": ["rcx"],
          "returnRegisters": ["rax"],
          "calls": [{"callee": "ext", "depth": 56}],
          "checks": [{"rule": "Microsoft x64: the caller must always allocate ...", "expected": "at least 32 bytes ...", "observed": [56], "agree": true}, "..."]
        }
      }
    }
  },
  "sehCrossCheck": ["..."],
  "ehFrameCrossCheck": {"...": "..."}
}
```

Leia `code/main.py` nesta ordem:

1. `describe_object()` lê o cabeçalho ELF, COFF ou Mach-O e a tabela de símbolos e devolve a ABI e a lista de funções.
2. `parse_listing()` divide o texto de `llvm-objdump -d -r` em funções, guarda o alvo de relocação de toda chamada e salto e remove comentários com o marcador da sintaxe correta: `#` para AT&T, `//` e `;` para AArch64, onde `#` introduz um imediato.
3. `effect_x86()` e `effect_arm()` transformam uma instrução em leituras, leituras de endereço, escritas, cargas, stores e um delta do stack pointer. O último operando AT&T é o destino; o primeiro operando AArch64 é o destino, exceto em stores, comparações e desvios. `lea` lê um endereço e não carrega nada. O destino de `mov`, `cvtsi2sd`, `setcc` e do idioma de zero `xor r, r` é apenas escrita. Uma chamada escreve todo o conjunto volátil. Um store com pre-index move `sp` antes do acesso e uma carga com post-index o move depois.
4. `analyze_function()` percorre o corpo uma vez até o primeiro `ret` ou salto de cauda. Ele rastreia a profundidade do stack pointer abaixo de seu valor de entrada, de modo que um operando de memória `disp(%rsp)` está no offset de entrada `disp - depth` e `disp(%rbp)` está em `frame_pointer + disp`. Registra registradores da classe de argumento lidos antes de serem escritos, cargas no primeiro offset de argumento de pilha da ABI ou acima, stores de registradores de argumento no frame, acessos abaixo do stack pointer atual e a profundidade em cada chamada.
5. `_return_registers()` mantém um registrador de resultado quando seu último acesso antes da saída é uma escrita. Uma leitura como operando de dados elimina o candidato; uma leitura como base de endereço não, e é isso que mantém `rax` vivo em `big_ret` no Microsoft x64, onde `movq %rcx, %rax` é seguido de stores através de `(%rax)`.
6. `expected_locations()` aplica os três livros de regras a uma assinatura C: as duas listas do System V com classes de eightbyte, os slots posicionais da Microsoft com structs por referência e os contadores da AAPCS64 com `x8` para resultados acima de 16 bytes.
7. `run_checks()` compara os dois e adiciona as regras de frame: registradores callee-saved escritos devem ser salvos, `(rsp + 8) % 16 == 0` ou `sp % 16 == 0` em cada chamada, 32 bytes de shadow em cada chamada Microsoft, nenhum acesso abaixo do stack pointer na Microsoft e na AAPCS64 e no máximo 128 bytes no System V, e um epílogo que espelha o prólogo com o stack pointer de volta ao seu valor de entrada.
8. `seh_cross_check()` e `eh_frame_cross_check()` leem os dados de unwind dos objetos compilados sem `-fno-asynchronous-unwind-tables` e os comparam com o parse do prólogo.

Existem mais três comandos. `python3 code/main.py analyze convention-x86_64-windows-O2 keeps` imprime uma função. `python3 code/main.py object FILE` imprime o veredito do cabeçalho. `python3 code/main.py seh` imprime o `UNWIND_INFO` decodificado de toda função que tem um.

## Use na prática

Use o analisador nesta ordem em um novo objeto que você construiu.

1. Execute `python3 code/main.py object FILE.o` e anote a ABI que ele nomeia. Se o cabeçalho e o seu comando de build discordarem, pare; um dos dois está errado.
2. Capture `llvm-objdump -d -r FILE.o` ao lado do objeto e execute a análise. Leia os bytes do prólogo e os registradores salvos antes de qualquer outra coisa, e compare o tamanho do frame com os pushes e o `sub`.
3. Leia os registradores de parâmetro e os offsets de pilha contra a assinatura do seu código-fonte. Um registrador que a assinatura não explica é um ponteiro oculto, um marcador variádico ou um registrador temporário que o analisador confundiu com um argumento. O último caso é um bug na tabela de efeitos. Corrija-o com uma regra geral para aquela instrução.
4. Leia as checagens que discordam, se houver. Cada uma nomeia a regra em que se apoia, então a primeira coisa a conferir é a regra, depois os bytes, depois o analisador.
5. Quando o objeto tem dados de unwind, execute a checagem cruzada. Duas derivações que concordam são a evidência mais forte que esta lição produz.
6. Quando outra ferramenta está instalada, capture a saída dela com o comando exato e compare. Onde concorda, você tem três derivações. Onde difere, você tem um registrador específico e uma instrução específica para examinar, e isso é uma constatação para a lição 35.

## Laboratório interativo

### Laboratório A: uma instrução, três efeitos

A partir do diretório `code`, abra o Python:

```bash
cd phases/13-tools-and-protocols/38-calling-conventions-and-stack-frames/code
python3 -q
```

Execute:

```python
from main import *
effect(Instruction(0, "48 8d 04 0a", "leaq", "(%rdx,%rcx), %rax"), SYSV)
effect(Instruction(0, "f2 0f 2a d7", "cvtsi2sd", "%edi, %xmm2"), SYSV)
effect(Instruction(0, "a9bd7bfd", "stp", "x29, x30, [sp, #-0x30]!"), AAPCS64)
```

Anote as leituras, as leituras de endereço, as escritas e o delta de pilha que você espera antes de cada chamada. Depois troque `[sp, #-0x30]!` por `[sp], #0x30` com `ldp` e veja o delta passar de `sp_delta` para `post_sp_delta`.

### Laboratório B: o frame de keeps

```python
info, listing = load_fixture("convention-aarch64-linux-O2")
keeps = analyze_function("keeps", listing["keeps"], info.abi)
keeps.saved
keeps.frame_pointer
[c.to_dict() for c in frame_cells(keeps)]
```

Compare os offsets com a decodificação à mão acima. Depois carregue `convention-arm64-macos-O2` e execute as mesmas três linhas; o record vai para -16 e quatro registradores ficam abaixo dele. Depois carregue `convention-x86_64-linux-O2-fp` e leia `saved` de `keeps`: o frame pointer voltou, e também um `pushq %rax` cuja única função é fazer `(rsp + 8)` ser múltiplo de 16 na chamada.

### Laboratório C: read-before-write em mixed

```python
info, listing = load_fixture("convention-x86_64-linux-O2")
mixed = analyze_function("mixed", listing["mixed"], info.abi)
mixed.param_registers
mixed.return_registers
expected_locations(SYSV, "mixed")["parameters"]
expected_locations(WIN64, "mixed")["parameters"]
```

A lista do System V é `rdi, xmm0, rsi, xmm1` e a lista da Microsoft é `rcx, xmm1, r8, xmm3`. Agora carregue o objeto Windows e execute as três primeiras linhas de novo. Depois abra a captura do radare2 para o objeto Linux e encontre `[afv mixed]`: três doubles. Encontre a instrução que explica o terceiro.

### Laboratório D: a segunda opinião do unwinder

```python
for row in seh_cross_check():
    print(row["function"], row["sizeOfProlog"], row["unwindPushes"], row["unwindAllocBytes"], row["agree"])
for row in eh_frame_cross_check("convention-x86_64-linux-O2-eh"):
    print(row["function"], row["cfiSaved"], row["cfiMaxOffset"], row["deepestStack"], row["agree"])
```

Encontre o `pushq %rax` de `sum_varargs` na tabela SEH e explique por que o código de unwind o registra como uma alocação. Depois encontre `call8` na tabela de `.eh_frame` e explique o 32.

## Laboratório prático

Adicione um quarto alvo e um quarto livro de regras.

Requisitos:

- Compile `convention.c` com `-target x86_64-apple-macos -O2` e capture sua listagem. Estenda `describe_object()` para ler o `cputype` 0x01000007 do Mach-O e mapeá-lo para a psABI System V, que a Apple segue em x86-64, com o prefixo de símbolo `_`.
- Verifique que toda função concorda com as checagens do System V. Registre a única diferença que você encontrar nos prólogos: o Darwin mantém o frame pointer em todo nível de otimização.
- Adicione uma build com `-fstack-protector-strong` do objeto Linux x86-64. Estenda a varredura de prólogo para que a carga do canary de `%fs:0x28` e o store abaixo dos locais sejam registrados como uma célula `canary`, e a comparação antes de `ret` como a checagem que protege o epílogo.
- Adicione um teste que falhe quando um store de canary for contado como um argumento derramado (spilled).
- Desenhe à mão o frame de um código no estilo `with_canary` antes de executar o analisador, e guarde o desenho ao lado do teste.

Sucesso significa que `python3 code/main.py` reporta o novo objeto com todas as checagens concordando, e que as células de frame da função protegida mostram o canary entre os locais e os registradores salvos.

## Artefato da lição

Esta lição inclui `outputs/skill-calling-conventions-and-stack-frames.md`. Use-o para transformar um objeto que você construiu, sua listagem e as assinaturas C em localizações de parâmetros, um layout de frame, um registrador de retorno e uma checagem de cada inferência contra a regra em que ela se apoia e contra os dados de unwind do compilador. Ele exige primeiro o veredito de ABI do cabeçalho, proíbe ler destinos de `cvtsi2sd` ou `xor r, r` como leituras e termina com a primeira discordância.

## Verifique

Execute a demo e a suíte determinística:

```bash
cd phases/13-tools-and-protocols/38-calling-conventions-and-stack-frames
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

A verificação deve provar:

- os cabeçalhos ELF, COFF e Mach-O dos sete objetos nomeiam System V, Microsoft x64, AAPCS64 e arm64 da Apple
- a tabela de símbolos de cada objeto lista as mesmas doze funções, com o prefixo `_` do Mach-O e o rótulo `ltmp0` resolvidos
- o parser de listagem mantém `ext` como alvo de chamada e mantém intactos imediatos AArch64 como `#-0x30`
- `leaq (%rdx,%rcx), %rax` lê dois registradores de endereço e não carrega nada; `xorl %eax, %eax` e `cvtsi2sd` são apenas escrita; um `stp` com pre-index move `sp` antes do store e um `ldp` com post-index depois da carga
- `keeps` em `-O2` é `55 41 56 53` no System V com um frame de 24 bytes e sem frame pointer, `56 57 53 48 83 ec 20` no Microsoft x64 com um frame de 56 bytes, e `a9bd7bfd` primeiro no AArch64 com o record em -48
- a build da Apple coloca o record em -16 acima de quatro registradores salvos
- toda função tem um frame pointer em `-O0` no Linux e nenhum em `-O2`, e `-fno-omit-frame-pointer` o traz de volta com um push de alinhamento
- a folha de `-O0` usa 8 bytes de red zone no System V, `pushq %rax` no Microsoft x64 e `sub sp, sp, #0x10` na AAPCS64; `-mno-red-zone` remove o uso da red zone
- todo epílogo espelha seu prólogo e o stack pointer está de volta à entrada
- `eight_args` lê seis registradores e os slots 8 e 16, quatro registradores e os slots 40 a 64, ou `x0` a `x7`, nos dois níveis de otimização
- `mixed` é `rdi, xmm0, rsi, xmm1` no System V e `rcx, xmm1, r8, xmm3` no Microsoft x64, com `xmm0` como resultado nos dois
- a struct de 16 bytes viaja em dois registradores no System V e na AAPCS64 e por referência atrás de um ponteiro oculto no Microsoft x64
- a struct de 32 bytes retorna por `rdi`, `rcx` ou `x8`
- o callee variádico lê `%al`, faz home de `rdx, r8, r9` em 16, 24, 32, salva `x1` a `x7` e `q0` a `q7`, ou lê o stack pointer do caller na Apple
- os callers definem os registradores esperados, armazenam 7 e 8 em 0 e 8 ou 5 a 8 em 32 a 56, zeram `%al` na chamada variádica e passam o endereço do buffer de resultado em `rdi`, `rcx` ou `x8`
- todas as 489 checagens concordam com suas regras
- as seis entradas de `UNWIND_INFO` batem com o parse do prólogo e as folhas não têm nenhuma
- os 24 FDEs batem com os offsets de registradores salvos e o stack pointer mais profundo
- as capturas das ferramentas registram `amd64` e `ms` do radare2, `amd64` do rizin no objeto COFF, o `rcx` ausente, os três doubles e os protótipos do angr
- os dados da figura embutidos no módulo do site são iguais à saída do analisador

## Modos de falha em produção

| Falha | O que a ferramenta fraca reporta | O que a análise deve provar |
|---|---|---|
| Objeto COFF lido como System V | `rdi` e `rsi` como argumentos que a função nunca lê | O cabeçalho diz 0x8664; a convenção é Microsoft x64 |
| Registrador lido só dentro de um `lea` | Sete argumentos para uma função de oito argumentos | Registradores de base e índice são leituras |
| Destino de `cvtsi2sd` contado como leitura | Um terceiro argumento double em `xmm2` | A primeira escrita em `xmm2` é uma escrita; `mixed` tem dois argumentos SSE |
| Slots posicionais lidos como sequências | `xmm0` nomeado como o argumento double no Windows | O slot 1 é `XMM1`, o slot 3 é `XMM3` |
| `push rbp` tomado como frame pointer | Um frame pointer em uma função `-O2` que usa `rbp` como acumulador | Só `mov %rsp, %rbp` depois do push cria um |
| Red zone medida a partir do stack pointer de entrada | 216 bytes "abaixo do stack pointer" | 128 bytes abaixo do stack pointer atual depois de um `sub` de 88 bytes |
| Shadow store tratado como locais | Argumentos de pilha em 8 a 32 | Os argumentos de pilha da Microsoft começam em 40 |
| `lea` tratado como carga | Um argumento de pilha em `0x60(%rsp)` em um callee variádico | `lea` calcula `overflow_arg_area`; não carrega nada |
| Ponteiro oculto lido como argumento normal | `big_ret(void *, long long)` | O ponteiro é usado em stores e copiado para `rax`, `rax`, ou permanece em `x8` |
| CFA mais profunda comparada com o frame do prólogo | Uma divergência em um caller que faz push de argumentos de saída | Compare com o stack pointer mais profundo que o corpo alcança |
| Convenção afirmada pela ISA | `amd64` para um objeto COFF | O formato escolhe o livro de regras, depois a ISA escolhe os registradores |
| Protótipo confiado a partir de uma só ferramenta | Três doubles, ou dezesseis parâmetros variádicos | A assinatura do código-fonte ou uma segunda derivação deve concordar |

## Regra operacional

Leia o cabeçalho antes da primeira instrução e nomeie o livro de regras. Coloque cada registrador salvo e cada argumento em um offset a partir do stack pointer de entrada e confira-o com a regra que o colocou ali e com os dados de unwind que o compilador escreveu para o mesmo frame. Trate o protótipo de uma ferramenta como uma afirmação até que os bytes ou o código-fonte a confirmem.

## Leitura complementar

- [System V Application Binary Interface, AMD64 Architecture Processor Supplement, Version 1.0 (sections 3.2.1 to 3.2.3, 4.2.4)](https://gitlab.com/x86-psABIs/x86-64-ABI)
- [Microsoft x64 calling convention](https://learn.microsoft.com/en-us/cpp/build/x64-calling-convention)
- [Microsoft x64 stack usage](https://learn.microsoft.com/en-us/cpp/build/stack-usage)
- [Microsoft x64 prolog and epilog](https://learn.microsoft.com/en-us/cpp/build/prolog-and-epilog)
- [Microsoft x64 exception handling: RUNTIME_FUNCTION, UNWIND_INFO, UNWIND_CODE](https://learn.microsoft.com/en-us/cpp/build/exception-handling-x64)
- [Arm Procedure Call Standard for the Arm 64-bit Architecture (AAPCS64), release 2025Q4](https://github.com/ARM-software/abi-aa/blob/main/aapcs64/aapcs64.rst)
- [Apple: Writing ARM64 code for Apple platforms](https://developer.apple.com/documentation/xcode/writing-arm64-code-for-apple-platforms)
- [DWARF Debugging Information Format Version 5, section 6.4 Call Frame Information](https://dwarfstd.org/doc/DWARF5.pdf)
- [Clang driver frame-pointer defaults, `useFramePointerForTargetByDefault` in `CommonArgs.cpp`](https://github.com/llvm/llvm-project/blob/main/clang/lib/Driver/ToolChains/CommonArgs.cpp)
- [Clang command line reference: `-fomit-frame-pointer`, `-momit-leaf-frame-pointer`](https://clang.llvm.org/docs/ClangCommandLineReference.html)
- [Fedora 38 change: frame pointers by default](https://fedoraproject.org/wiki/Changes/fno-omit-frame-pointer)
- [Ubuntu 24.04: performance engineering with frame pointers by default](https://ubuntu.com/blog/ubuntu-performance-engineering-with-frame-pointers-by-default)
- [Ghidra compiler specification: `x86-64-gcc.cspec`](https://github.com/NationalSecurityAgency/ghidra/blob/master/Ghidra/Processors/x86/data/languages/x86-64-gcc.cspec)
- [Ghidra compiler specification: `x86-64-win.cspec`](https://github.com/NationalSecurityAgency/ghidra/blob/master/Ghidra/Processors/x86/data/languages/x86-64-win.cspec)
- [Ghidra compiler specification: `AARCH64.cspec`](https://github.com/NationalSecurityAgency/ghidra/blob/master/Ghidra/Processors/AARCH64/data/languages/AARCH64.cspec)
- [Hex-Rays: SetType and the `__usercall` convention](https://docs.hex-rays.com/ida-actions/settype)
- [Hex-Rays: Decompile as call](https://docs.hex-rays.com/ida-actions/hx_userdefinedcall)
- [Binary Ninja API 6.0: `callingconvention` module](https://api.binary.ninja/binaryninja.callingconvention-module.html)
- [Binary Ninja API 6.0: `platform` module](https://api.binary.ninja/binaryninja.platform-module.html)
- [Binary Ninja user documentation: platform types](https://docs.binary.ninja/guide/types/platformtypes.html)
- [The Official Radare2 Book: calling conventions](https://book.rada.re/analysis/calling_conventions.html)
- [The Official Radare2 Book: code analysis](https://book.rada.re/analysis/code_analysis.html)
- [angr documentation: decompiler analysis passes, including calling convention recovery](https://docs.angr.io/en/latest/analyses/decompiler.html)
- [radare2 6.2.4 release](https://github.com/radareorg/radare2/releases/tag/6.2.4)
- [rizin 0.9.1 release](https://github.com/rizinorg/rizin/releases/tag/v0.9.1)
