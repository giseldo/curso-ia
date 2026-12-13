# Elevação para pseudocódigo: IR, SSA e estruturação do zero

> A saída de um descompilador é uma afirmação com uma derivação oculta. Quando você constrói a derivação por conta própria, cada linha dessa saída se torna algo que você pode verificar.

**Tipo:** Construção
**Linguagens:** Python, C
**Pré-requisitos:** Fase 13 · 32 (ELF do zero), Fase 13 · 33 (desmontagem e fluxo de controle)
**Tempo:** ~150 minutos

## Objetivos de aprendizagem

- Elevar instruções x86-64 decodificadas para uma pequena IR com flags explícitas, cargas, armazenamentos, desvios, chamadas e retornos.
- Transformar slots de frame em variáveis locais e registradores de argumento System V em parâmetros.
- Construir SSA mínima com funções phi nas fronteiras de dominância, depois substituir, simplificar e remover código morto.
- Recuperar `if`, `if` com `else`, `while` e `do while` a partir do grafo de fluxo de controle com pós-dominadores e arestas de retorno.
- Explicar a multiplicação por `0x66666667` como uma divisão por 10 e provar a identidade.
- Ler o pseudocódigo do Ghidra para as mesmas funções linha por linha e nomear a instrução, ou o palpite, por trás de cada diferença.

## O problema

Você pediu ao rea o pseudocódigo de `percent_change` em `ledger-x86_64-O1.o`. O Ghidra 12.1.4 respondeu em cerca de dez segundos:

```c
undefined1  [16] percent_change(int param_1,int param_2,ulong param_3)

{
  long lVar1;
  undefined1 auVar2 [16];
  undefined1 auVar3 [16];
  
  if (param_1 != 0) {
    lVar1 = (long)((param_2 - param_1) * 100);
    auVar3._0_8_ = lVar1 / (long)param_1 & 0xffffffff;
    auVar3._8_8_ = lVar1 % (long)param_1 & 0xffffffff;
    return auVar3;
  }
  auVar2._8_8_ = 0;
  auVar2._0_8_ = param_3;
  return auVar2 << 0x40;
}
```

O código-fonte tem quatro linhas. Ele recebe dois valores `int` e retorna um `int`. O Ghidra relata um valor de retorno de 16 bytes e um terceiro parâmetro que o código-fonte não tem. Os dezesseis bytes de código de máquina estão corretos, e o Ghidra decodificou cada um deles corretamente. A assinatura é um palpite, e nada no texto a marca como tal.

O rea retorna esse texto como o resultado `procedure_pseudo_code` e anexa uma limitação ao registro. A limitação diz "Pseudocode is Ghidra decompiler output, not original source and not text-equivalent to Hopper output". A ferramenta `compare_functions` faz o diff do pseudocódigo como linhas de texto. Seu próprio registro de dimensão diz "Assembly is opaque provider text" e que a normalização de relocação está indisponível. O rea não consegue olhar para dentro do texto, e nem um agente que apenas o lê.

O registro DX-Ball do rea mostra o custo. O primeiro resultado do descompilador foi `FUN_00406400(void)` chamando `__ftol()`. A visão de instruções mostrou uma entrada de pilha e uma expressão x87. O agente só continuou porque as duas visões discordavam.

Esta lição constrói a derivação que o descompilador esconde. Você parte das 56 instruções que a lição 33 decodificou, eleva-as para uma IR, renomeia em SSA, simplifica e estrutura. Depois você coloca seu pseudocódigo ao lado do do Ghidra para `percent_change`, `grade` e `total`, e justifica cada diferença. Os testes compilam sua saída com o clang e a executam contra o código-fonte sobre uma grade de entradas.

```figure
lifting-stages-percent-change
```

## A fixture e o oráculo

`code/fixtures/ledger.c` é a fixture compartilhada desta parte do curso:

```c
int percent_change(int before, int after) {
    if (before == 0) return 0;
    return (after - before) * 100 / before;
}

int grade(int score) {
    switch (score / 10) {
    case 10:
    case 9: return 4;
    case 8: return 3;
    case 7: return 2;
    case 6: return 1;
    default: return 0;
    }
}

int total(const int *values, int count) {
    int sum = 0;
    for (int i = 0; i < count; i++) sum += values[i];
    return sum;
}
```

`grade_label` também está no arquivo e no objeto, e a demonstração a eleva também. As três funções acima são as que esta lição testa.

O objeto foi compilado com `clang -target x86_64-unknown-linux-gnu -O1 -fno-asynchronous-unwind-tables -c ledger.c`. O objeto `-O0` fica ao lado dele para a seção de slots de pilha. `code/fixtures/README.md` lista ambos os comandos, o SHA-256 de cada objeto e o comando rea que produziu as fixtures do Ghidra. A compilação é reproduzível byte a byte no toolchain fixado.

O oráculo para o decodificador é `llvm-objdump -d -r`. Seu texto para ambos os objetos está comitado como `ledger-x86_64-O1.objdump.txt` e `ledger-x86_64-O0.objdump.txt`. Um teste analisa esses arquivos e compara cada instrução por endereço, por bytes e por texto AT&T. Isso cobre todas as 56 instruções em `-O1` e todas as instruções em `-O0`. Quando `llvm-objdump` está instalado no caminho fixado, um segundo teste o executa ao vivo e compara novamente.

Aqui está `percent_change` como o oráculo a imprime:

```text
0000000000000000 <percent_change>:
       0: 85 ff                        	testl	%edi, %edi
       2: 74 09                        	je	0xd <percent_change+0xd>
       4: 29 fe                        	subl	%edi, %esi
       6: 6b c6 64                     	imull	$0x64, %esi, %eax
       9: 99                           	cltd
       a: f7 ff                        	idivl	%edi
       c: c3                           	retq
       d: 31 c0                        	xorl	%eax, %eax
       f: c3                           	retq
```

## Estágio 1: bytes para instruções

A lição 33 construiu o decodificador. Esta lição mantém uma cópia pequena para que o código execute por conta própria. A cópia cobre exatamente os opcodes que o clang emitiu para `ledger.c` em `-O0` e `-O1`. Para qualquer outra coisa ela lança `DecodeError` com o endereço e o byte de opcode.

O decodificador segue a ordem de bytes do Intel SDM, Volume 2, seção 2.1. Prefixos vêm primeiro, depois o opcode, depois ModR/M, depois SIB, depois o deslocamento, depois o imediato. A seção 2.2.1 acrescenta o prefixo REX, um byte de `0x40` a `0x4F`, que deve ficar diretamente antes do opcode. REX.W seleciona um operando de 64 bits, REX.R estende o campo `reg`, REX.X estende o índice SIB e REX.B estende `r/m` ou a base SIB. A seção 2.1.3 define os três campos ModR/M `mod`, `reg` e `r/m`, e os três campos SIB `scale`, `index` e `base`. No modo de 64 bits, `mod = 00` com `r/m = 101` significa um deslocamento de 32 bits relativo à próxima instrução (seção 2.2.1.6).

| Bytes de opcode | Forma | Exemplo da fixture |
|---|---|---|
| `01 29 31 39 85 89` | `op Ev, Gv` | `29 fe` `subl %edi, %esi` |
| `03 2b 3b 8b 8d` | `op Gv, Ev` | `03 04 97` `addl (%rdi,%rdx,4), %eax` |
| `63` com REX.W | `movsxd Gv, Ev` | `48 63 c7` `movslq %edi, %rax` |
| `69` e `6b` | `imul Gv, Ev, imm` | `48 69 c0 67 66 66 66` |
| `83 /0 /5 /7` | `add sub cmp Ev, imm8` | `83 c1 fa` `addl $-0x6, %ecx` |
| `c1 /5 /7` | `shr sar Ev, imm8` | `48 c1 f9 22` `sarq $0x22, %rcx` |
| `f7 /7` | `idiv Ev` | `f7 ff` `idivl %edi` |
| `ff /0 /4` | `inc Ev`, `jmp Ev` | `48 ff c2` `incq %rdx` |
| `70` a `7f`, `eb`, `e8` | `jcc rel8`, `jmp rel8`, `call rel32` | `74 09` `je 0xd` |
| `99`, `c3`, `90`, `0f 1f` | `cltd`, `retq`, `nop` | `66 0f 1f 44 00 00` `nopw (%rax,%rax)` |

O `leaq (%rip), %rcx` em `grade+0x23` tem sete bytes com deslocamento zero. O objeto carrega uma relocação `R_X86_64_PC32 .rodata+0x10` no deslocamento `0x36`, o campo de displacement. O lifter a resolve no estágio 3.

## Estágio 2: blocos e dominadores

Um bloco básico é uma sequência de instruções com uma entrada no topo e uma saída na base. Essa é a definição de Allen (1970), e todo artigo de descompilador a reutiliza. `build_blocks()` coleta líderes: a entrada da função, todo alvo de salto dentro da função e todo endereço após um salto ou retorno. Cada bloco recebe sucessores a partir de sua última instrução. Um salto condicional tem dois sucessores e um `jmp` tem um. Um `ret` não tem nenhum, e um bloco que termina em uma instrução comum cai direto para o próximo líder.

`total` em `-O1` tem cinco blocos:

| Bloco | Instruções | Sucessores |
|---|---|---|
| `0x40` | `testl %esi, %esi` depois `jle 0x5c` | `0x5c`, `0x44` |
| `0x44` | `movl %esi, %ecx`, `xorl %edx, %edx`, `xorl %eax, %eax`, `nopw` | `0x50` |
| `0x50` | `addl (%rdi,%rdx,4), %eax`, `incq %rdx`, `cmpq %rdx, %rcx`, `jne 0x50` | `0x50`, `0x5b` |
| `0x5b` | `retq` | saída |
| `0x5c` | `xorl %eax, %eax` depois `retq` | saída |

`immediate_dominators()` é o algoritmo iterativo de Cooper, Harvey e Kennedy (2001). Ele percorre os blocos em pós-ordem reversa e interseciona os dominadores dos predecessores processados até nada mudar. Em grafos deste tamanho ele termina em duas passagens. Para `total` ele diz que `0x44` domina `0x50`. Também diz que `0x50` domina a si mesmo através da aresta de retorno, que é como o estágio 8 encontra o laço.

A mesma função executa mais duas vezes. `dominance_frontiers()` a usa para SSA no estágio 5. `post_dominators()` a executa no grafo invertido com um nó de saída virtual para encontrar junções no estágio 8.

## Estágio 3: elevando para uma pequena IR

A IR tem seis tipos de instrução (statement): `Assign`, `Store`, `Branch`, `Jump`, `IndirectJump` e `Return`. Expressões são constantes, variáveis, operações binárias com uma largura, conversões (`sext`, `zext`, `trunc`) e cargas (`Load`). Mais cinco formas existem apenas para serem simplificadas depois: `Flags`, `Cond`, `Concat`, `SignFill` e `Symbolic`.

Registradores são variáveis nomeadas por sua família de 64 bits. Uma escrita em `%eax` é um `Assign` para `rax` com largura 32, e uma leitura de `%eax` é uma leitura de `rax` na largura 32. No modo de 64 bits uma escrita de 32 bits estende com zeros para o registrador completo, então uma leitura posterior de 64 bits do mesmo valor é um `zext`. O lifter não conhece a definição alcançante, então ele registra a largura de leitura e deixa a SSA inserir a conversão no estágio 5.

| Instrução | Instruções IR |
|---|---|
| `subl %edi, %esi` | `flags = cmp(esi, edi)` depois `esi = esi - edi` |
| `testl %edi, %edi` | `flags = test(edi, edi)` |
| `je 0xd` | `if je(flags) goto 0xd else goto 0x4` |
| `xorl %eax, %eax` | `eax = 0` |
| `cltd` | `edx = signfill(eax)` |
| `idivl %edi` | `dividend = edx:eax`, `eax = dividend / edi`, `edx = dividend % edi` |
| `movslq %edi, %rax` | `rax = sext64(edi)` |
| `sarq $0x22, %rcx` | `rcx = rcx >>s 34` |
| `shrq $0x3f, %rax` | `rax = rax >>u 63` |
| `addl (%rdi,%rdx,4), %eax` | `flags = add(eax, load32(rdi + rdx * 4))` depois `eax = eax + load32(rdi + rdx * 4)` |
| `leaq (%rip), %rcx` com sua relocação | `rcx = &.rodata+0x14` |
| `pushq %rbp`, `movq %rsp, %rbp`, `subq $0x10, %rsp`, `popq %rbp` | nada, escrituração de frame |
| `retq` | `return rax` |

### Flags são uma variável

Toda instrução que define os códigos de condição escreve uma variável chamada `flags`, e todo salto condicional a lê. Um `cmp a, b` escreve `cmp(a, b)`, um `test a, b` escreve `test(a, b)`, e `sub` escreve a mesma forma `cmp` como efeito colateral. Um `jcc` torna-se `Branch(Cond(cc, flags), target, fallthrough)`. O código de condição decide o operador de comparação quando os dois se encontram no estágio 6:

| Código | Após `cmp(a, b)` | Após `test(a, a)` |
|---|---|---|
| `je` | `a == b` | `a == 0` |
| `jne` | `a != b` | `a != 0` |
| `jl`, `jge`, `jle`, `jg` | `<`, `>=`, `<=`, `>` com sinal | comparação com sinal com 0 |
| `jb`, `jae`, `jbe`, `ja` | `<`, `>=`, `<=`, `>` sem sinal | comparação sem sinal com 0 |

`xorl %eax, %eax` é elevado diretamente para `eax = 0`. As flags que ele define são escritas como flags de estilo `add` que nenhum salto na fixture lê. O idioma `xor` importa em `grade`, onde o Ghidra o perdeu.

### cltd e idiv

`cltd` preenche `%edx` com o bit de sinal de `%eax`. `idivl %edi` divide o par de 64 bits `%edx:%eax` por `%edi`, coloca o quociente em `%eax` e o resto em `%edx`. O lifter escreve o par em um temporário chamado `dividend` primeiro. A instrução do resto então lê o `%eax` antigo e não o quociente novo. Na SSA a metade superior aparece como `signfill` da metade inferior. O simplificador reduz o par à metade inferior, e a divisão se torna um `/` de 32 bits.

### Slots de pilha em -O0

Em `-O0` o clang mantém cada variável local no frame. `percent_change` armazena `%edi` em `-0x8(%rbp)` e `%esi` em `-0xc(%rbp)`, depois os lê de volta para cada uso. O lifter observa `pushq %rbp` seguido por `movq %rsp, %rbp`. Após esse prólogo, um operando de memória com base `%rbp`, sem índice e um deslocamento torna-se uma variável chamada `local_<hex>`. `-0x8(%rbp)` é `local_8`, `-0xc(%rbp)` é `local_c`.

As instruções de frame em si não produzem IR, e tampouco `subq` e `addq` em `%rsp`. Qualquer outro operando de memória permanece um `Load` ou `Store`.

### Relocações

O `leaq (%rip), %rcx` em `grade` tem deslocamento zero no arquivo. A relocação no deslocamento `0x36` diz `R_X86_64_PC32 .rodata+0x10`. O linker escreverá `S + A - P` no campo. `S` é o endereço de `.rodata`, `A` é o adendo `0x10` e `P` é o endereço do campo. A instrução então calcula `next_ip + disp = (P + 4) + S + A - P = S + A + 4`.

O lifter aplica a mesma aritmética sem um linker. O deslocamento alvo é o adendo mais a distância do campo até o fim da instrução, `0x10 + 4 = 0x14`. A IR diz `rcx = &.rodata+0x14`, e a tabela lá guarda os cinco valores `int` `1, 2, 3, 4, 4`.

## Estágio 4: parâmetros a partir da convenção de chamada

A psABI System V AMD64, seção 3.2.3, passa argumentos da classe INTEGER em `%rdi`, `%rsi`, `%rdx`, `%rcx`, `%r8`, `%r9`, nessa ordem. O resultado retorna em `%rax` e depois em `%rdx`. A seção 3.2.1 diz que `%rbp`, `%rbx` e `%r12` até `%r15` pertencem ao chamador (caller) e devem ser preservados. Todo o resto pertence ao chamado (callee).

`collect_params()` aplica uma regra: um registrador de argumento que é lido antes de qualquer escrita na função é um parâmetro. O registrador mais alto desse tipo fixa a contagem, então uma função que lê `%rsi` e nunca `%rdi` ainda tem dois parâmetros. `percent_change` lê `%edi` e `%esi`, então tem `param_1` e `param_2`. `grade` lê apenas `%edi`. `total` lê `%rdi` como uma base de 64 bits e `%esi` como uma contagem de 32 bits.

Agora o `param_3` do Ghidra tem uma explicação. `idivl` escreve `%rdx`, e a psABI permite um retorno INTEGER de 128 bits em `%rax:%rdx`. Em um arquivo objeto não há chamador para dizer qual é a largura do valor de retorno. O Ghidra manteve ambos os registradores como valor de retorno.

No caminho zero, `xorl %eax, %eax` escreve apenas `%eax`. O Ghidra leu `%rdx` ali como uma entrada da função, e essa entrada tornou-se `param_3`. As instruções estão certas. A assinatura é um palpite sobre as partes que as instruções deixam em aberto.

## Estágio 5: SSA, um nome por definição

Após a elevação, `grade` escreve `rax` quatro vezes e `rcx` três vezes. Cytron, Ferrante, Rosen, Wegman e Zadeck (1991) definem a forma de atribuição única estática (SSA). Cada variável é atribuída exatamente uma vez, e funções phi em pontos de junção selecionam entre as definições que os alcançam. Sua construção tem duas etapas. A seção 5.1 posiciona funções phi usando fronteiras de dominância, e a seção 5.2 renomeia cada definição e uso com uma caminhada sobre a árvore de dominadores. `insert_phis()` e `rename()` seguem essas duas seções.

A listagem SSA de `total` mostra o que a construção produz:

```text
block 0x44 -> 0x50
  ecx_1 = esi_0
  edx_1 = 0
  eax_1 = 0
block 0x50 -> 0x50, 0x5b
  eax_2 = phi(0x44: eax_1, 0x50: eax_3)
  rdx_2 = phi(0x44: edx_1, 0x50: rdx_3)
  flags_2 = phi(0x44: flags_1, 0x50: flags_5)
  flags_3 = add(eax_2, load32(rdi_0 + rdx_2 * 4))
  eax_3 = eax_2 + load32(rdi_0 + rdx_2 * 4)
  flags_4 = inc(rdx_2, 1)
  rdx_3 = rdx_2 + 1
  flags_5 = cmp(zext64(ecx_1), rdx_3)
  if jne(flags_5) goto 0x50 else goto 0x5b
```

A versão 0 de um registrador é seu valor na entrada. `esi_0` e `rdi_0` são os parâmetros. O cabeçalho do laço `0x50` tem dois predecessores, o bloco de preparação e ele mesmo, então toda variável com uma definição no laço recebe um phi ali. O phi `flags_2` já nasce morto. A SSA mínima o coloca porque `flags` tem definições em ambos os predecessores, e o estágio 6 o remove porque nada o lê.

O passo de renomeação também corrige larguras. `edx_1 = 0` é uma definição de 32 bits e `rdx_3 = rdx_2 + 1` é de 64 bits, então o phi `rdx_2` assume a largura maior. A leitura de `%rcx` em `cmpq %rdx, %rcx` é de 64 bits enquanto sua definição `ecx_1 = esi_0` é de 32 bits, então o uso torna-se `zext64(ecx_1)`. Toda conversão no pseudocódigo final vem dessa única regra.

A parte "lite" é a saída da SSA. `coalesce_webs()` junta cada phi com seus argumentos em uma variável, chamada de teia (web), e dá à teia um nome. Isso funciona para os formatos que um compilador emite para essas funções. Pode quebrar em cópias paralelas, onde dois phis em uma junção trocam valores, e a lição não trata esse caso. A seção 7 de Cytron descreve a saída geral por meio de coloração.

## Estágio 6: simplificar, substituir, remover código morto

`optimize()` repete três passagens até nada mudar. O simplificador reescreve expressões de baixo para cima com estas regras:

| Antes | Depois |
|---|---|
| `Cond(je, cmp(a, b))` | `a == b`, e o mesmo para os outros nove códigos |
| `Cond(jle, test(a, a))` | `a <= 0` |
| `x + (-6)` | `x - 6` |
| `trunc32(zext64(x))` onde `x` é 32 bits | `x` |
| `trunc32(a + b)` em operandos de 64 bits | `trunc32(a) + trunc32(b)` |
| `(signfill(x): x) / d` | `x / d` na largura 32 |
| `load32(base + idx * 4)` | `base[idx]` |
| `trunc32(p >>s 34) + trunc32(p >>u 63)` com `p = sext64(x) * 0x66666667` | `x / 10` |

A substituição direta (forward substitution) move uma definição para seu único uso. A regra tem três condições. O uso está no mesmo bloco. O uso é uma instrução e não um phi. Quando a definição contém uma carga, nenhum armazenamento ou chamada fica entre a definição e o uso. Uma constante ou endereço de seção é substituído em qualquer lugar exceto dentro de um phi, porque um argumento de phi tem que permanecer uma variável para a teia.

A remoção de código morto exclui uma atribuição ou um phi cujo destino não tem uso e cuja expressão não tem chamada. A ordem das passagens importa. Em `percent_change` o resto `edx_2 = dividend_1 % edi_0` está morto, então sai primeiro. Isso deixa `edx_1 = signfill(eax_1)` com um uso, então é substituído em `dividend_1 = edx_1:eax_1`.

A regra do par então reduz `signfill(eax_1):eax_1` para `eax_1`, e a divisão se torna `eax_1 / edi_0`. Agora `eax_1 = esi_1 * 100` tem um uso, e `esi_1 = esi_0 - edi_0` tem um uso, e ambos vão para a instrução de retorno. As definições de `flags` foram substituídas nas condições de desvio e desaparecem. Quatro instruções se tornam uma linha:

```c
return (param_2 - param_1) * 100 / param_1;
```

### A multiplicação por 0x66666667

`grade` divide a pontuação por 10, e o clang não emite `idiv`. Ele emite `imulq $0x66666667, %rax, %rax`, depois `sarq $0x22, %rcx` em uma cópia, depois `shrq $0x3f, %rax`, e então soma os dois. Granlund e Montgomery, "Division by Invariant Integers using Multiplication" (PLDI 1994), descrevem o método. O compilador escolhe um multiplicador `m` e um deslocamento `s`. Para todo `x` no intervalo, `(x * m) >> s` deve ser igual a `x / d`.

Aqui `m = 0x66666667 = 1717986919` e `s = 34`. A aritmética fecha: `2^34 / 10 = 1717986918.4`, e o teto é `1717986919`. O erro é `m * 10 - 2^34 = 6`. Para a identidade valer em todo `int` de 32 bits, o erro vezes `2^31` deve ficar abaixo de `2^34`, então o erro deve ser no máximo 8. Seis é no máximo oito, então `(x * m) >> 34` é igual a `floor(x / 10)` para todo `int` não negativo.

Para `x` negativo, o piso arredonda para longe de zero enquanto C arredonda em direção a zero. `shrq $0x3f` extrai o bit de sinal do produto, que é 1 exatamente quando `x` é negativo. Somá-lo corrige o arredondamento.

`magic_divisor(m, s)` testa um par candidato. Ele calcula `d` como o quociente inteiro de `2^s` por `m` e tenta `d` e `d + 1`. Aceita um `d` apenas quando `m` é igual ao teto de `2^s / d` e o limite de erro se mantém. O mesmo multiplicador com `s = 33` dá `d = 5`, o que está correto, porque `0x66666667` também é o teto de `2^33 / 5`. Um teste verifica a identidade contra `c_div(x, 10)` em 2.406 valores incluindo ambas as extremidades do intervalo de `int`.

Com o reconhecimento ligado, `grade` lê `ecx_1 = param_1 / 10 - 6;`. Com o reconhecimento desligado, a demonstração imprime a forma bruta:

```c
rax_1 = (long)param_1 * 0x66666667;
ecx_1 = (int)(rax_1 >> 34) + (int)((unsigned long)rax_1 >> 63) - 6;
```

Ambas compilam e ambas calculam os mesmos valores. Mantenha o interruptor. Quando você lê código de um compilador que não estudou, a forma bruta é a honesta.

## Estágio 7: tipos a partir do uso

Código de máquina tem larguras e não tem tipos. `infer_types()` transforma três tipos de evidência em tipos C. Uma teia cujas definições têm 32 bits de largura é `int`, e uma teia de 64 bits é `long`. Uma teia que é a base de um acesso a elemento `base[idx]` com elementos de 4 bytes é `int *`. O tipo ponteiro se espalha ao longo de cópias e phis, então `local_8 = param_1` em `-O0` torna ambos `int *`. O tipo de retorno é a largura do valor nas instruções `return`.

O resultado para `total` é `int total(int *param_1, int param_2)`. O Ghidra escreveu `int total(long param_1,uint param_2)`. Ambos são consistentes com as instruções. O lifter usou a carga escalada como evidência de ponteiro. O Ghidra manteve a largura do registrador e escreveu o acesso como `*(int *)(param_1 + uVar2 * 4)`. Nenhum consegue ver `const`, e nenhum consegue distinguir `int *` de `unsigned *`.

Lee, Avgerinos e Brumley (TIE, NDSS 2011) formulam a recuperação de tipos como resolução de restrições sobre um reticulado (lattice). O resultado é um limite superior e um inferior em vez de um palpite. Noonan, Loginov e Cok (Retypd, PLDI 2016) adicionam polimorfismo e recursão. Eles relatam 98% de revocação em anotações `const` de ponteiros a partir de idiomas que o compilador deixa para trás. Esta lição usa as duas regras mais baratas dessa linha de trabalho e nomeia o que elas não conseguem ver.

A aritmética sem sinal é mantida nas expressões e não nos tipos das variáveis. `ja` após `cmpl $0x4, %ecx` imprime como `(unsigned int)ecx_1 > 4`, e `shrq` imprime como `(unsigned long)rax_1 >> 63`. As variáveis permanecem com sinal para que o leitor veja o valor do registrador e o único lugar onde a instrução o trata como sem sinal.

## Estágio 8: estruturação a partir do grafo

Cifuentes (1994), capítulo 6, casa regiões do grafo com as formas de uma linguagem de alto nível. Laços vêm primeiro (6.6.1), depois condicionais de duas vias (6.6.2), depois condicionais de n vias (6.6.3). Yakdan, Eschweiler, Gerhards-Padilla e Smith (NDSS 2015) seguem o outro caminho. Eles derivam a condição sob a qual cada nó executa e constroem a estrutura a partir dessas condições, sem formas fixas. Sua motivação é uma medição. O Hex-Rays em uma amostra produziu 1.571 instruções `goto` em 49.514 linhas, uma a cada 32 linhas, e sua estruturação não produziu nenhuma em 1.530 funções do coreutils.

`structure()` é um membro pequeno da primeira família. Ele precisa de dois fatos do estágio 2. O pós-dominador imediato de um bloco que termina em um `Branch` é a junção da condicional. Uma aresta de retorno é uma aresta para um bloco que domina sua origem. O laço natural é o conjunto de blocos que alcançam a origem da aresta de retorno sem passar pelo cabeçalho.

Para um `Branch` com junção `j`:

- Se `j` for o alvo do salto, emita `if (!cond) { fallthrough region }` e continue em `j`.
- Se `j` for o fallthrough, emita `if (cond) { target region }` e continue em `j`.
- Se `j` for a saída da função, ambos os braços retornam. Emita o braço menor como `if (cond) {... }` e o outro braço depois dele, sem `else`. Esse é o retorno antecipado em `percent_change` e `total`.
- Caso contrário, emita `if (cond) { target } else { fallthrough }` e continue em `j`. Esse é `percent_change` em `-O0`, onde ambos os braços armazenam `local_4` e se encontram no epílogo.

Para um cabeçalho de laço:

- Se o cabeçalho termina em um `Branch` com um sucessor fora do laço, emita `while (cond) { body }`. `total` em `-O0` tem essa forma: o cabeçalho compara `local_14` com `local_c` e sai em `jge`.
- Se o cabeçalho também for o bloco com a aresta de retorno, ou o latch sair em vez disso, emita `do { body } while (cond);`. `total` em `-O1` tem essa forma: o bloco `0x50` soma, incrementa, compara e salta para si mesmo.

Um `IndirectJump` encerra um bloco sem sucessores. `grade` em `-O0` é uma tabela de saltos real, `jmpq *%rax` através de cinco deslocamentos relativos em `.rodata+0x0`, e a lição 33 resolve esses alvos. Aqui o lifter imprime uma nota em vez disso. Quatro blocos em `0x76`, `0x7f`, `0x88` e `0x91` são alcançados apenas através do salto indireto e não foram elevados. O laboratório prático adiciona o `switch`.

### O que -O1 fez com o switch

Em `-O1` o clang não manteve uma tabela de saltos para `grade`. Ele calculou `score / 10 - 6` e comparou o resultado com 4 como um número sem sinal. Depois carregou o valor de retorno de uma tabela de cinco entradas de `int` em `.rodata+0x14`. A comparação sem sinal é uma instrução que cobre tanto `score / 10 < 6` quanto `score / 10 > 10`. Uma diferença negativa é um valor sem sinal grande, então ela falha na mesma verificação.

A tabela guarda `1, 2, 3, 4, 4` para os quocientes 6 a 10. O `switch` com cinco instruções `return` tornou-se um `if` e uma leitura de array. O lifter emite exatamente isso, e nomeia a tabela `lookup_14` segundo seu deslocamento de seção.

O comprimento da tabela é uma heurística. `table_values()` lê do início da tabela até o próximo deslocamento `.rodata` que alguma relocação `.text` referencia, ou até o fim da seção. Neste objeto o próximo deslocamento referenciado é `0x28`, a tabela de `grade_label`, então `lookup_14` tem `(0x28 - 0x14) / 4 = 5` entradas. A comparação sem sinal contra 4 concorda. O Ghidra também não sabe o comprimento. Ele escreveu `*(uint *)(&DAT_001000b4 + (ulong)uVar2 * 4)`, um endereço de byte mais um deslocamento, e deixou os cinco valores para o leitor consultar.

## Lado a lado com o Ghidra

A demonstração imprime cada par. O texto do Ghidra vem de `code/fixtures/ghidra/*.json`, os registros Evidence que o rea retornou em 2026-10-14. O comando foi `npx -y rea-agents@6.5.0 decompile ledger-x86_64-O1.o <function> --provider ghidra --format json`. Cada registro carrega `confidence: observed` e `authority: shipped-artifact`. O texto é observado. As afirmações dentro do texto são derivadas, e os registros não dizem quais.

### percent_change

```text
lifter                                         | ghidra
-----------------------------------------------+-----------------------------------------------
int percent_change(int param_1, int param_2)   | undefined1  [16] percent_change(int param_1,int param_2,ulong param_3)
{                                              | {
  if (param_1 == 0) {                          |   long lVar1;
    return 0;                                  |   undefined1 auVar2 [16];
  }                                            |   undefined1 auVar3 [16];
  return (param_2 - param_1) * 100 / param_1;  |   if (param_1 != 0) {
}                                              |     lVar1 = (long)((param_2 - param_1) * 100);
                                               |     auVar3._0_8_ = lVar1 / (long)param_1 & 0xffffffff;
                                               |     auVar3._8_8_ = lVar1 % (long)param_1 & 0xffffffff;
                                               |     return auVar3;
                                               |   }
                                               |   auVar2._8_8_ = 0;
                                               |   auVar2._0_8_ = param_3;
                                               |   return auVar2 << 0x40;
                                               | }
```

| Diferença | Instrução ou palpite |
|---|---|
| Tipo de retorno `undefined1 [16]` contra `int` | Palpite. `idivl` escreve `%rax` e `%rdx`, e nenhum chamador fixa a largura do retorno. Ambos os registradores foram mantidos. |
| `param_3` | Palpite que decorre do primeiro. No caminho zero apenas `%eax` é escrito, então `%rdx` é lido como entrada. |
| `lVar1 / (long)param_1 & 0xffffffff` contra `/ param_1` | Instrução. `cltd` mais `idivl` é uma divisão de 64 bits de um valor de 32 bits com sinal estendido, truncada para 32 bits. Ambos os textos a descrevem. O nosso reduziu o par com a regra `signfill`. |
| `lVar1 % (long)param_1` mantido | Segue do tipo de retorno. O resto em `%rdx` está morto na nossa análise e vivo na do Ghidra. |
| `if (param_1 != 0)` com o caso zero depois dele | Ordem das instruções. `je 0xd` salta para o retorno zero. O Ghidra colocou o braço calculado primeiro, nós colocamos o braço menor primeiro. Ambos estão corretos. |
| `return auVar2 << 0x40` | Palpite. Um valor de 16 bytes com `param_3` na metade inferior, deslocado para a metade superior, é como o descompilador expressa `%rax = 0` com `%rdx` desconhecido. |

A versão reparada em `code/fixtures/ghidra/ledger-x86_64-O1.ghidra-repaired.c` edita apenas esta função, e o teste a compara com o código-fonte sobre 81 pares de entrada.

### grade

```text
lifter                                         | ghidra
-----------------------------------------------+-----------------------------------------------
static const int lookup_14[5] = {1, 2, 3, 4, 4}; | uint grade(int param_1)
int grade(int param_1)                         | {
{                                              |   uint uVar1;
  int eax_1;                                   |   uint uVar2;
  int ecx_1;                                   |   
                                               |   uVar2 = param_1 / 10 - 6;
  ecx_1 = param_1 / 10 - 6;                    |   uVar1 = -(param_1 >> 0x1f) ^ (uint)((ulong)((long)param_1 * 0x66666667) >> 0x3f);
  eax_1 = 0;                                   |   if (uVar2 < 5) {
  if ((unsigned int)ecx_1 <= 4) {              |     uVar1 = *(uint *)(&DAT_001000b4 + (ulong)uVar2 * 4);
    eax_1 = lookup_14[(unsigned long)(unsigned int)ecx_1]; |   }
  }                                            |   return uVar1;
  return eax_1;                                | }
}                                              |
```

| Diferença | Instrução ou palpite |
|---|---|
| `param_1 / 10 - 6` em ambos | Instrução. Ambos reconheceram o idioma `0x66666667`. |
| `uVar1 = -(param_1 >> 0x1f) ^ (uint)(... >> 0x3f)` contra `eax_1 = 0` | Instrução `xorl %eax, %eax` em `grade+0x1a`. O registrador é zero. O Ghidra expressou o `xor` como o sinal de `param_1` ou-exclusivo o bit de sinal do produto, duas grafias do mesmo bit, e não as cancelou. O valor é 0 para todo `int`, e o teste prova isso em 141 pontuações. Um leitor que confia no texto acredita que o padrão depende da pontuação. |
| `uVar2 < 5` contra `(unsigned int)ecx_1 <= 4` | Instrução `cmpl $0x4, %ecx` depois `ja`. Mesma condição. O Ghidra tipou `uVar2` como `uint`, nós convertemos no uso. |
| `*(uint *)(&DAT_001000b4 + (ulong)uVar2 * 4)` contra `lookup_14[...]` | Instrução mais relocação. O Ghidra carregou o objeto com `.rodata` em `0x001000a0`, então `0x001000b4` é `.rodata + 0x14`. Ele aplicou a relocação e manteve um endereço de byte. Nós nomeamos a tabela e lemos seus cinco valores. |
| Retorno `uint` contra `int` | Palpite de ambos os lados. As instruções dizem apenas 32 bits. |

### total

```text
lifter                                         | ghidra
-----------------------------------------------+-----------------------------------------------
int total(int *param_1, int param_2)           | int total(long param_1,uint param_2)
{                                              | {
  int eax_1;                                   |   int iVar1;
  int ecx_1;                                   |   ulong uVar2;
  long rdx_1;                                  |   
                                               |   if (0 < (int)param_2) {
  if (param_2 <= 0) {                          |     uVar2 = 0;
    return 0;                                  |     iVar1 = 0;
  }                                            |     do {
  ecx_1 = param_2;                             |       iVar1 = iVar1 + *(int *)(param_1 + uVar2 * 4);
  rdx_1 = 0;                                   |       uVar2 = uVar2 + 1;
  eax_1 = 0;                                   |     } while (param_2 != uVar2);
  do {                                         |     return iVar1;
    eax_1 = eax_1 + param_1[rdx_1];            |   }
    rdx_1 = rdx_1 + 1;                         |   return 0;
  } while ((unsigned long)(unsigned int)ecx_1 != rdx_1); | }
  return eax_1;                                |
}                                              |
```

| Diferença | Instrução ou palpite |
|---|---|
| `int *param_1` contra `long param_1` | Inferência do nosso lado a partir de `addl (%rdi,%rdx,4), %eax`. O Ghidra manteve a largura. |
| `uint param_2` e `(int)param_2` contra `int param_2` | O Ghidra escolheu sem sinal porque `cmpq %rdx, %rcx` compara a contagem estendida com zeros. Nós mantivemos `int` e convertemos na comparação. |
| `do { } while` em ambos | Instrução `jne 0x50` do bloco para si mesmo. O compilador rotacionou o laço. O objeto `-O0` mantém o `while`. |
| `ecx_1 = param_2` mantido contra `param_2 != uVar2` | Nossa regra de substituição fica dentro de um bloco. A cópia `movl %esi, %ecx` está no bloco de preparação e a comparação está no laço, então a variável permanece. O Ghidra a propagou. |
| `(unsigned long)(unsigned int)ecx_1` | Instrução. `movl %esi, %ecx` estende com zeros, e a comparação de 64 bits lê o registrador completo. |

O teste de comportamento compila o texto do Ghidra para `grade` e `total` inalterado. Ele adiciona duas linhas `typedef` e uma definição de `DAT_001000b4` a partir dos vinte bytes em `.rodata+0x14`. Ambas as funções correspondem ao código-fonte sobre a grade.

## O que a pesquisa diz sobre ler pseudocódigo

O LLM4Decompile (EMNLP 2024) mediu o Ghidra sozinho em 20,12% de reexecutabilidade no HumanEval-Decompile. Cerca de uma em cada cinco funções recompilou e passou nas asserções que acompanham o benchmark. Refinar a saída do Ghidra com seu modelo de 6,7B elevou isso para 52,74%. O DecompileBench (Findings of ACL 2025) executou seis descompiladores industriais e seis abordagens de LLM em 23.400 funções de 130 programas. As saídas de LLM liam-se melhor e tiveram 52,2% menos corretude funcional.

Liu, Raff e Micinski (arXiv 2609.05370, setembro de 2026) explicam a lacuna. Eles usaram 300 funções de biblioteca do GitHub e 287 funções baseadas em CVEs. O modelo de refinamento mais forte elevou a taxa de compilação do Ghidra de 75% para 90%, enquanto a taxa de correspondência comportamental caiu de 74% para 62%. Candidatos que passaram em todos os testes do benchmark ainda divergiram em entradas de fuzzing. Isso aconteceu em 4,9% dos casos em oito sistemas, e em até 13% para um sistema. Até um décimo das vulnerabilidades divulgadas desapareceu do código refinado.

A causa que eles rastreiam é simples. Campos, tipos, chamados e guardas inventados substituíram os desconhecidos visíveis que o descompilador havia deixado no texto.

Esse é o motivo pelo qual o lifter imprime `(unsigned long)(unsigned int)ecx_1` em vez de um nome mais bonito. Ele imprime uma nota em vez de um `switch` para o salto não resolvido, e `lookup_14` em vez de um rótulo que um modelo inventaria. Cada linha tem uma derivação que você pode ler em `code/main.py`. O `undefined1 [16]` do Ghidra é feio e honesto. O `int percent_change(int, int)` limpo de um modelo de refinamento está certo pelo motivo errado. O mesmo modelo produzirá uma assinatura errada e limpa na próxima função.

## Construa na prática

Execute a demonstração:

```bash
cd phases/13-tools-and-protocols/34-lifting-to-pseudocode
python3 code/main.py
```

A demonstração decodifica todas as quatro funções do objeto `-O1` e compara cada instrução com o texto `llvm-objdump` comitado. Para `percent_change`, `grade` e `total` ela imprime a IR antes da SSA, a listagem SSA com funções phi e o pseudocódigo ao lado do texto do Ghidra. Depois imprime `grade` com reconhecimento de divisão desligado, as versões `-O0` de `percent_change`, `total` e `grade_label`, e um resumo:

```json
{
  "functions": ["grade", "grade_label", "percent_change", "total"],
  "instructions": 56,
  "blocks": {"percent_change": 3, "grade": 3, "total": 5, "grade_label": 4},
  "phis": {"percent_change": 0, "grade": 1, "total": 2, "grade_label": 1},
  "objdumpDifferences": 0
}
```

Leia `code/main.py` nesta ordem:

1. `read_object()` lê cabeçalhos de seção, a tabela de símbolos e as seções `.rela` de um objeto relocável ELF64.
2. `decode_one()` e `render_att()` decodificam uma instrução e a imprimem da forma que `llvm-objdump` faz.
3. `build_blocks()`, `immediate_dominators()` e `dominance_frontiers()` constroem os fatos do grafo.
4. `lift_insn()` transforma uma instrução em instruções IR e resolve relocações.
5. `insert_phis()` e `rename()` constroem a SSA e inserem conversões de largura.
6. `make_simplifier()`, `substitute_once()` e `remove_dead_code()` executam dentro de `optimize()`.
7. `collect_params()`, `coalesce_webs()` e `infer_types()` nomeiam e tipam as teias.
8. `structure()` com `post_dominators()` e `natural_loops()` emite o corpo C.
9. `lift_function()` amarra os estágios juntos e `lift_all()` eleva um objeto inteiro com assinaturas de chamados.

## Use na prática

Para elevar uma função do seu próprio objeto, compile-o com `clang -target x86_64-unknown-linux-gnu -c` e chame `lift_all(read_object(path))`. Quando o decodificador lançar `DecodeError`, leia o byte de opcode da mensagem e encontre-o no mapa de opcodes do SDM. Depois adicione uma entrada às tabelas no topo do arquivo. Quando o lifter lançar erro em um mnemônico, adicione uma regra em `lift_insn()`. Quando o estruturador emitir um `goto`, imprima o grafo com `IrPrinter` e decida qual regra de forma está faltando. Cada adição é pequena e cada uma é verificada contra `llvm-objdump` ou clang pelos testes existentes.

Quando o Ghidra estiver instalado, execute o rea na mesma função e coloque os dois textos lado a lado. Preencha a tabela de diferenças antes de acreditar em qualquer um dos textos. Uma diferença com uma instrução por trás é uma escolha de apresentação. Uma diferença sem instrução por trás é um palpite, e o palpite pode estar de qualquer lado.

## Laboratório interativo

### Lab A: uma função através de cinco estágios

A partir do diretório `code`, abra o Python:

```bash
cd phases/13-tools-and-protocols/34-lifting-to-pseudocode/code
python3 -q
```

Execute:

```python
from main import *
obj = read_object(FIXTURES / "ledger-x86_64-O1.o")
lifted = lift_function(obj, "percent_change")
for insn in lifted.decoded: print(f"0x{insn.address:x}: {insn.raw.hex(' ')}  {insn.att()}")
print(lifted.ir_text)
print(lifted.ssa_text)
print(lifted.pseudocode)
```

Siga `%esi` de `subl %edi, %esi` até `esi_1 = esi_0 - edi_0` até `(param_2 - param_1)`. O byte `fe` é o ModR/M do `subl`, com `mod = 11`, `reg = edi` e `r/m = esi`.

### Lab B: o idioma de divisão

```python
print(lift_function(obj, "grade", recognize_division=False).pseudocode)
print(magic_divisor(0x66666667, 34), magic_divisor(0x66666667, 33), magic_divisor(0x66666667, 31))
```

A primeira linha imprime a multiplicação e os deslocamentos brutos. A segunda imprime `10 5 None`. Descubra por que o mesmo multiplicador divide por 5 com um deslocamento a menos, e por que o deslocamento 31 falha no limite de erro.

### Lab C: um novo objeto para o decodificador

Compile a fixture em `-O2` e eleve-a:

```bash
clang -target x86_64-unknown-linux-gnu -O2 -fno-asynchronous-unwind-tables -c fixtures/ledger.c -o "$TMPDIR/ledger-O2.o"
python3 -c 'from main import *; from pathlib import Path; import os; lift_all(read_object(Path(os.environ["TMPDIR"]) / "ledger-O2.o"))'
```

O decodificador para em `0x56` com `opcode 81 is outside the fixture subset`. O opcode `81` é a forma do grupo 1 com um imediato de 32 bits. A instrução é `andl $0x7ffffff8, %edx`, e o clang a usou no laço vetorizado de `total`. Adicione-a ao lado de `0x83` em `decode_one()`, execute novamente e anote qual opcode o para em seguida. O subconjunto cresce uma entrada por vez, e cada entrada é verificada contra `llvm-objdump`.

### Lab D: o valor padrão do Ghidra em grade

```python
print(ghidra_pseudocode("grade"))
for score in (-25, 0, 59, 60, 100, 115):
    sign = -(score >> 31)
    product_sign = ((score * 0x66666667) & ((1 << 64) - 1)) >> 63
    print(score, sign ^ product_sign)
```

Cada linha imprime 0. A expressão `uVar1` do Ghidra está correta e ilegível, e a instrução `xorl %eax, %eax` diz isso em dois bytes.

## Laboratório prático

Adicione recuperação de `switch` para `grade` em `-O0`.

Requisitos:

- Leia as cinco relocações em `.rela.rodata` de `ledger-x86_64-O0.o`, cada uma `R_X86_64_PC32 .text+offset`, e calcule os cinco alvos de caso a partir da tabela em `.rodata+0x0`.
- Adicione um terminador `Switch` à IR com a expressão de índice, a lista de alvos e o padrão a partir do `ja` antes da carga da tabela.
- Dê ao bloco do switch um sucessor por alvo para que dominadores, pós-dominadores e SSA continuem funcionando.
- Emita `switch (local_10) { case 0:... }` com um `case` por alvo e o epílogo compartilhado após a junção.
- Mantenha a nota para qualquer salto indireto cuja tabela você não consiga limitar.
- Compile o resultado com clang e compare-o com o código-fonte sobre a grade de pontuações nos testes.

Sucesso significa que `grade` em `-O0` e `grade` em `-O1` produzem a mesma saída sobre a grade, com um `switch` e nenhum `goto`.

## Laboratório avaliado

Cinco perguntas sobre as fixtures desta lição. Encontre cada resposta com o código que você construiu e depois escreva-a em `code/lab_answers.json`. Escreva números como números ou como strings hexadecimais como `"0x40"`, e listas como listas JSON.

1. `t1`: parâmetros que a convenção de chamada dá a percent_change em -O1.
2. `t2`: funções phi na forma SSA de total em -O1.
3. `t3`: o divisor que magic_divisor encontra para 0x66666667 com deslocamento 34.
4. `t4`: a última instrução do pseudocódigo de percent_change em -O1, como uma linha de texto.
5. `t5`: o tipo C recuperado de param_1 de total em -O1.

Verifique suas respostas:

```bash
cd phases/13-tools-and-protocols/34-lifting-to-pseudocode
python3 code/lab.py
```

O verificador calcula cada valor esperado a partir de `code/main.py` nas fixtures comitadas. Ele imprime `PASS`, `FAIL` ou `TODO` para cada tarefa e uma pontuação, e sai com 0 somente quando todas as cinco passam. `python3 code/lab.py my-answers.json` verifica outro arquivo. `code/tests/test_lab.py` prova que o verificador aceita as respostas certas e rejeita uma errada.

### Veja rodando

A máquina [Inside a Decompiler](https://aiengineeringfromscratch.com/inside-a-decompiler?opt=O0) executa esta lição como sua prensa de elevação, pinos de tipo, gabarito de estruturação e impressora, com a IR, SSA e pseudocódigo que `code/main.py` imprime. Este link abre o objeto `-O0`: três slots de pilha tornam-se locais e o gabarito fecha ambas as mandíbulas para o if/else.

## Artefato

Esta lição produz `outputs/skill-lifting-to-pseudocode.md`. Use-o para elevar uma função com uma derivação para cada linha e preencher a tabela de diferenças contra o texto de um descompilador. O artefato exige a desmontagem de referência, as relocações, a convenção de chamada, a verificação de compilação, a comparação de comportamento e um veredito para cada linha divergente.

## Verifique

Execute a demonstração e a suíte determinística:

```bash
cd phases/13-tools-and-protocols/34-lifting-to-pseudocode
python3 code/main.py
python3 -m unittest discover -s code/tests -v
```

A suíte tem 25 testes. A verificação prova:

- o decodificador concorda com o texto `llvm-objdump` comitado em cada instrução de ambos os objetos, e com um `llvm-objdump` ao vivo quando instalado
- REX, ModR/M, SIB e o deslocamento do campo de displacement de `leaq (%rip), %rcx` são decodificados como o SDM descreve
- um opcode fora do subconjunto lança `DecodeError` em vez de adivinhar
- o leitor ELF lista as quatro funções e as três relocações `.text`
- `total` tem cinco blocos, `0x44` domina `0x50` e `0x50` é um cabeçalho de laço consigo mesmo como corpo
- `%rdi` e `%rsi` tornam-se `param_1` e `param_2`, e `param_1` em `total` é `int *`
- `test` e `cmp` com `je`, `jle`, `ja` e `jge` tornam-se `==`, `<=`, `>` sem sinal e `<`
- a SSA coloca duas funções phi vivas no cabeçalho do laço de `total` e nenhuma em `percent_change`
- o pseudocódigo de `percent_change`, `grade` e `total` é igual ao texto esperado
- `grade` lê `param_1 / 10 - 6` com reconhecimento ligado e a multiplicação bruta com reconhecimento desligado
- `0x66666667` com deslocamento 34 divide por 10, com deslocamento 33 divide por 5, e a identidade vale na grade
- slots de pilha em `-O0` tornam-se `local_4`, `local_8`, `local_c`, e o ponteiro de frame nunca aparece
- a tabela em `.rodata+0x14` lê `1, 2, 3, 4, 4` através da relocação
- o salto indireto em `grade` em `-O0` é relatado com seus quatro blocos não elevados
- as fixtures do Ghidra contêm o retorno de 16 bytes, o `param_3`, o `xor` não simplificado e o `long param_1`
- as seis unidades emitidas compilam com `clang -std=c11 -Wall -Werror` para `x86_64-unknown-linux-gnu`
- as funções elevadas, o texto reparado do Ghidra e o código-fonte imprimem as mesmas 232 linhas sobre a grade de entradas

## Modos de falha em produção

| Falha | O que a leitura fraca relata | O que a derivação deve mostrar |
|---|---|---|
| Descompilador alarga o valor de retorno | "retorna uma struct de 16 bytes" | `idivl` escreve `%rdx`, e nenhum chamador fixa a largura |
| Descompilador adiciona um parâmetro | "recebe três argumentos" | O registrador é lido em um caminho apenas porque a largura de retorno foi adivinhada |
| Idioma passa despercebido | "multiplica por uma constante mágica" | O multiplicador é o teto de `2^s / d` e o limite de erro se mantém |
| Idioma é reconhecido e um `xor` é perdido | "o padrão depende da entrada" | `xorl %eax, %eax` escreve zero, duas grafias de um bit se cancelam |
| Ponteiro tipado como inteiro | "recebe um long" | Uma carga escalada de 4 bytes a partir do registrador é evidência de ponteiro |
| Comprimento da tabela desconhecido | "lê além da tabela" | O próximo deslocamento referenciado ou o fim da seção a limita, e a verificação de intervalo concorda |
| Forma do laço mal interpretada | "laço while" | O cabeçalho não tem saída, o latch salta de volta, então é `do while` |
| Salto indireto adivinhado | "switch com cinco casos" | Os alvos vêm de `.rela.rodata`, ou o salto é relatado como não resolvido |
| Substituição através de um armazenamento | "uma expressão" | Um valor carregado movido após um armazenamento ou chamada muda de significado |
| Modelo de refinamento edita o texto | "compila e parece certo" | Taxa de compilação sobe, correspondência de comportamento cai, guardas inventadas substituíram desconhecidos visíveis |
| Decodificador adivinha um opcode desconhecido | "a desmontagem parece boa" | `DecodeError` com o endereço e o byte, depois uma entrada de tabela verificada contra `llvm-objdump` |

## Regra operacional

Trate o pseudocódigo como uma derivação que você ainda não viu. Reproduza-o a partir das instruções com um lifter que você possa ler. Coloque os dois textos lado a lado e escreva a instrução ou o palpite por trás de cada linha que difere. Compile ambos e execute ambos contra o código-fonte quando você o tiver. Uma linha sem uma instrução por trás continua sendo um palpite, não importa quão limpa ela pareça.

## Leitura adicional

- [Intel SDM Volume 2, chapter 2, Instruction Format](https://www.intel.com/content/www/us/en/developer/articles/technical/intel-sdm.html)
- [System V AMD64 psABI, section 3.2, Function Calling Sequence](https://gitlab.com/x86-psABIs/x86-64-ABI)
- [Cytron et al., Efficiently Computing Static Single Assignment Form and the Control Dependence Graph, TOPLAS 1991](https://doi.org/10.1145/115372.115320)
- [Cooper, Harvey, Kennedy, A Simple, Fast Dominance Algorithm, 2001](https://www.cs.tufts.edu/~nr/cs257/archive/keith-cooper/dom14.pdf)
- [Cifuentes, Reverse Compilation Techniques, PhD thesis, QUT 1994](https://eprints.qut.edu.au/36820/)
- [Yakdan et al., No More Gotos, NDSS 2015](https://www.ndss-symposium.org/ndss2015/ndss-2015-programme/no-more-gotos-decompilation-using-pattern-independent-control-flow-structuring-and-semantics/)
- [Granlund, Montgomery, Division by Invariant Integers using Multiplication, PLDI 1994](https://doi.org/10.1145/178243.178249)
- [Lee, Avgerinos, Brumley, TIE, NDSS 2011](https://www.ndss-symposium.org/ndss2011/tie-principled-reverse-engineering-of-types-in-binary-programs/)
- [Noonan, Loginov, Cok, Polymorphic Type Inference for Machine Code, PLDI 2016](https://arxiv.org/abs/1603.05495)
- [LLM4Decompile, EMNLP 2024](https://arxiv.org/abs/2403.05286)
- [DecompileBench, Findings of ACL 2025](https://aclanthology.org/2025.findings-acl.1194/)
- [Liu, Raff, Micinski, When LLM Decompilers Recompile More and Preserve Less, 2026](https://arxiv.org/abs/2609.05370)
- [rea 6.5.0 Ghidra provider notes](https://github.com/morluto/rea/blob/rea-agents-6.5.0/docs/ghidra-provider.md)
- Código-fonte do rea 6.5.0 na tag `3b79af2` que esta lição descreve: `src/domain/functionComparisonDimensions.ts`, `website/evidence/dx-ball-sound-pan.md`.
