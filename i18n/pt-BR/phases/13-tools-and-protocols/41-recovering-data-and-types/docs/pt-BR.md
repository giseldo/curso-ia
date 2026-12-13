# Recuperando Dados e Tipos: Structs, Arrays, Objetos C++ e DWARF

> Um descompilador imprime `a->balance` quando tem uma tabela de tipos e `*(int *)(param_1 + 4)` quando não tem. Esta lição constrói a tabela a partir dos acessos, lê a tabela real do DWARF 5 e mostra onde as duas concordam.

**Tipo:** Construção
**Linguagens:** Python, TypeScript, C, C++, assembly x86-64
**Pré-requisitos:** Phase 13 · 33 (disassembly and control flow), Phase 13 · 34 (lifting to pseudocode)
**Tempo:** ~140 minutos

## Objetivos de aprendizagem

- Ler um acesso a membro de struct como registrador base mais deslocamento, e um acesso a array como base mais índice vezes passo (stride), a partir das regras de endereçamento do Intel SDM.
- Aplicar as regras de alinhamento System V à mão em `struct account` e explicar cada byte de preenchimento (padding).
- Construir um passo de recuperação de tipos que transforma os acessos em uma listagem em deslocamentos de campo, larguras, tipos, um stride e um tamanho, com a evidência para cada um.
- Escrever um leitor DWARF 5 para `.debug_info`, `.debug_abbrev`, `.debug_str_offsets` e `.debug_addr` de um objeto relocável, e compará-lo com `llvm-dwarfdump`.
- Comparar o layout recuperado com o layout DWARF e nomear cada diferença como evidência ausente, acesso mesclado ou tipo não provável.
- Ler uma vtable do Itanium C++, seu typeinfo e seus nomes mangled a partir de relocações, e resolver uma chamada virtual para um slot.

## O problema

Você compilou `account.c` sem `-g` e perguntou a um agente o que `bump` faz. O agente enviou o objeto ao Ghidra 12.1.4 e obteve isto de volta:

```c
void bump(long param_1,int param_2)
{
  *(int *)(param_1 + 4) = param_2 + *(int *)(param_1 + 4);
  return;
}
```

O mesmo código-fonte compilado com `-g` dá isto no mesmo descompilador:

```c
int bump(account *a,int by)
{
  a->balance = by + a->balance;
  return a->balance;
}
```

As instruções são idênticas em ambos os objetos. A diferença é uma tabela de tipos. Com a tabela o descompilador sabe que o primeiro parâmetro aponta para uma estrutura de 32 bytes cujo campo no deslocamento 4 é um `int` de 4 bytes chamado `balance`. Sem ela o descompilador sabe apenas que algo de 8 bytes de largura chegou em `%rdi` e que 4 bytes em `+4` foram lidos e escritos.

Tudo nessa tabela tem uma origem. O deslocamento 4 vem do byte de deslocamento de `addl 0x4(%rax), %ecx`. A largura 4 vem do sufixo `l`. O nome vem de uma entrada `DW_TAG_member` em `.debug_info`. Esta lição constrói ambas as metades: um passo que recupera o que as instruções provam, e um leitor que decodifica o que o compilador registrou. A lacuna entre eles é o que um nome de tipo custa.

```figure
re-41-struct-recovery
```

## Um acesso a membro é um deslocamento

O Intel SDM Volume 1, seção 3.7.5, define o endereço efetivo como `Offset = Base + (Index * Scale) + Displacement`, com escala de 1, 2, 4 ou 8 e deslocamento de 8, 16 ou 32 bits. A seção 3.7.5.1 adiciona a forma de modo 64 bits `RIP + Displacement`. Um acesso a membro de struct usa a primeira forma sem índice: o registrador base guarda o endereço do objeto e o deslocamento é o deslocamento do membro. Um acesso a array adiciona o termo de índice, e a escala ou uma multiplicação separada carrega o tamanho do elemento.

Pegue `bump` em `-O0`. A listagem de `llvm-objdump -d -r` lê:

```text
       4: 48 89 7d f8                  	movq	%rdi, -0x8(%rbp)
       e: 48 8b 45 f8                  	movq	-0x8(%rbp), %rax
      12: 03 48 04                     	addl	0x4(%rax), %ecx
      15: 89 48 04                     	movl	%ecx, 0x4(%rax)
```

Decodifique `03 48 04` com as regras da lição 33. `03` é `ADD r32, r/m32`. ModRM `48` é `01 001 000`: `mod = 01` significa um operando de memória com deslocamento de 8 bits, `reg = 001` é `%ecx`, `r/m = 000` é `%rax`. O byte de deslocamento é `04`. A instrução lê 4 bytes em `%rax + 4` e os soma em `%ecx`. O sufixo `l` que `llvm-objdump` imprime é o tamanho do operando, portanto o campo tem 4 bytes de largura. O `%rax` veio do slot de frame em `-0x8(%rbp)`, e esse slot recebeu `%rdi`, o primeiro argumento inteiro sob a convenção de chamada System V. Três fatos decorrem disso: o primeiro parâmetro é um ponteiro, o objeto para o qual aponta tem um campo de 4 bytes no deslocamento 4 e `bump` lê e escreve esse campo.

Nada nesses bytes diz `int`, `balance` ou `struct account`. Nada diz qual é o tamanho do objeto. Os 28 bytes restantes da struct são invisíveis para `bump`.

## As regras de layout System V

A psABI x86-64, seção 3.1.2, dá três regras para agregados. "Estruturas e uniões assumem o alinhamento do seu componente mais estritamente alinhado. Cada membro é atribuído ao menor deslocamento disponível com o alinhamento apropriado. O tamanho de qualquer objeto é sempre um múltiplo do alinhamento do objeto." A Figura 3.1 do mesmo documento dá os tamanhos e alinhamentos escalares: `char` 1 e 1, `short` 2 e 2, `int` 4 e 4, `double` 8 e 8, qualquer ponteiro 8 e 8.

Aplique as regras à struct em `account.c`:

```c
struct account {
    char kind;
    int balance;
    short code;
    double rate;
    const char *label;
};
```

| Membro | Tamanho | Alinhamento | Menor deslocamento que cabe | Padding antes |
|---|---|---|---|---|
| `kind` | 1 | 1 | 0 | 0 |
| `balance` | 4 | 4 | 4 | 3 (bytes 1 a 3) |
| `code` | 2 | 2 | 8 | 0 |
| `rate` | 8 | 8 | 16 | 6 (bytes 10 a 15) |
| `label` | 8 | 8 | 24 | 0 |

O último membro termina em 32. O alinhamento mais estrito é 8, e 32 é múltiplo de 8, portanto o tamanho é 32 sem padding final. Nove bytes dos 32 são padding, e a psABI diz "O conteúdo de qualquer padding é indefinido".

A ordem dos membros decide o tamanho. Os mesmos cinco membros como `double, pointer, int, short, char` preenchem os deslocamentos 0, 8, 16, 20, 22 e terminam em 23, que arredonda para cima para 24. `sysv_layout()` em `code/main.py` aplica as três regras e produz ambos os resultados. O módulo `ctypes` do Python aplica as mesmas regras por meio da convenção do compilador hospedeiro, e `ctypes.sizeof`, `ctypes.alignment` e o `.offset` de cada campo dão 32, 8 e `0, 4, 8, 16, 24` para a mesma struct. O próprio programa imprime a terceira cópia quando você compila e executa nesta máquina:

```text
sizeof 32 align 8
kind 0 balance 4 code 8 rate 16 label 24
sum 315 tag -3 projected 318.75 label_length 7
```

Essa compilação nativa é arm64. O Arm AAPCS64 estabelece as mesmas regras de agregados em sua seção 5.10.1, e o documento arm64 da Apple mantém esses cinco tamanhos escalares, portanto os números concordam entre os dois alvos. Os objetos x86-64 da lição são compilados com `-target x86_64-unknown-linux-gnu` para que o leitor ELF da lição 33 e o leitor DWARF abaixo funcionem neles.

## Leia o resto da struct à mão

`bump` enxerga um campo. As outras quatro funções em `account.c` enxergam o resto, e cada uma mostra uma forma de instrução diferente. Todos os endereços abaixo são de `account-x86_64-O0-g.objdump.txt`.

`sum_balances` indexa um array da struct:

```text
      51: 48 8b 45 f8                  	movq	-0x8(%rbp), %rax
      55: 48 63 4d ec                  	movslq	-0x14(%rbp), %rcx
      59: 48 c1 e1 05                  	shlq	$0x5, %rcx
      5d: 48 01 c8                     	addq	%rcx, %rax
      60: 8b 40 04                     	movl	0x4(%rax), %eax
```

`%rax` é `list`, `%rcx` é `i` estendido com sinal para 64 bits e `shlq $0x5` o multiplica por 32. Após o `addq`, `%rax` é `list + 32 * i`, e o load lê 4 bytes no deslocamento 4 do elemento `i`. A contagem de deslocamento é o único lugar neste objeto onde o tamanho da struct aparece como um número. O loop que contém essas instruções vai de `0x49` até o `jmp 0x49` em `0x72`.

`tag` lê dois campos estreitos:

```text
      8c: 0f be 00                     	movsbl	(%rax), %eax
      98: 0f bf 48 08                  	movswl	0x8(%rax), %ecx
```

`movsbl` carrega um byte no deslocamento 0 e o estende com sinal, portanto o campo em 0 é um inteiro com sinal de 1 byte. `movswl` carrega dois bytes no deslocamento 8 com extensão de sinal, portanto o campo em 8 é um inteiro com sinal de 2 bytes. Em `-O1` o primeiro acesso vira `cmpb $0x6c, (%rdi)`, que ainda diz 1 byte no deslocamento 0 e não diz nada sobre o sinal.

`projected` lê um ponto flutuante:

```text
      cc: f2 0f 2a 40 04               	cvtsi2sdl	0x4(%rax), %xmm0
      d5: f2 0f 59 40 10               	mulsd	0x10(%rax), %xmm0
```

`cvtsi2sdl` converte um inteiro de 32 bits com sinal da memória para um double, o que confirma que o deslocamento 4 guarda um inteiro de 4 bytes com sinal. `mulsd` multiplica por um double da memória, portanto o deslocamento 16 guarda um valor de ponto flutuante de 8 bytes.

`label_length` lê um ponteiro e depois o segue:

```text
      f3: 48 8b 40 18                  	movq	0x18(%rax), %rax
      f7: 48 63 4d f4                  	movslq	-0xc(%rbp), %rcx
      fb: 80 3c 08 00                  	cmpb	$0x0, (%rax,%rcx)
```

O `movq` lê 8 bytes no deslocamento 24. Por si só isso é um inteiro de 8 bytes ou um ponteiro. O `cmpb` usa o valor carregado como base de um operando de memória. Um valor que é usado como endereço é um ponteiro. O `cmpb` lê 1 byte no índice `%rcx` a partir dele, e em `-O1` o ponteiro avança com `leaq 0x1(%rcx), %rcx` dentro do loop, portanto os elementos apontados ficam 1 byte distantes.

Junte as cinco funções e a struct é `{ i8 em 0, i32 em 4, i16 em 8, f64 em 16, pointer em 24 }` com um stride de 32. As lacunas de 1 a 3 e de 10 a 15 são exatamente o padding que as regras da psABI previram. O que as instruções não dizem: os nomes dos membros, que o ponteiro é `const char *`, o tipo declarado do byte com sinal em 0, que o código-fonte grafa `char`, e que as cinco funções recebem o mesmo tipo. A última afirmação vem de `main`, que passa um objeto de frame para todas as cinco. Em `-O0` os pontos de chamada tornam isso visível: `leaq -0x70(%rbp), %rdi` seguido por `addq $0x20, %rdi` antes de `callq bump`, e `addq $0x40, %rdi` antes de `callq tag`. Os deslocamentos 0, `0x20` e `0x40` são três elementos de um array, e o `memcpy` de `0x60` bytes que o preenche são 96 bytes, que são três elementos de 32.

## O passo

`trace_function()` em `code/main.py` percorre as instruções de uma função em ordem de endereço e mantém um pequeno estado abstrato. Um holder é um registrador de 64 bits ou um slot de frame como `-0x8(%rbp)`. Cada holder tem um de três valores. Um `Pointer` é uma raiz mais um deslocamento constante mais um conjunto de strides, onde um stride registra que um múltiplo desconhecido daquela quantidade de bytes foi somado. Um `Index` é um inteiro de valor desconhecido que é múltiplo de uma escala. Qualquer outra coisa não é nada.

O estado começa com os seis registradores de argumento System V guardando `Pointer("param0", 0)` até `Pointer("param5", 0)`. Então cada instrução aplica uma regra:

- Um `movq` entre um registrador de 64 bits e um slot de frame copia o valor. Uma escrita de 32 bits ou mais estreita em um registrador o torna um `Index` com escala 1.
- Um `leaq` com base ponteiro produz um ponteiro com o deslocamento somado, e com um registrador de índice adiciona `scale * index_scale` aos strides. Um `leaq` cuja base é `%rbp` ou `%rsp` nomeia um objeto de frame, que é como `main` passa `rows`.
- `shlq $n` em um `Index` multiplica sua escala por `2^n`, e `imulq $k` multiplica por `k`.
- `addq` de um ponteiro e um índice mantém o ponteiro e adiciona a escala do índice aos strides. `addq $k` a um ponteiro move seu deslocamento e também é registrado como um incremento daquele registrador.
- Uma chamada torna todo registrador caller-saved desconhecido, e os registradores de argumento que guardam ponteiros são registrados como um ponto de chamada.
- Qualquer operando de memória cujo registrador base guarda um ponteiro vira um `Access` com a raiz e o deslocamento do ponteiro, a largura e o tipo vindos do mnemônico e uma flag de store.

Largura e tipo vêm apenas do mnemônico. `access_width()` mapeia os sufixos `b`, `w`, `l` e `q` para 1, 2, 4 e 8 bytes, `movsbl` e `movswl` para loads estreitos com sinal, `movzbl` para sem sinal, as instruções SSE escalares `sd` e `ss` para floats de 8 e 4 bytes, `cvtsi2sdl` para uma origem inteira com sinal de 4 bytes e a família `movaps` de 16 bytes para um vetor. `leaq` e as formas `nop` não são acessos.

```python
if memory.base in FRAME_REGISTERS:
    return Pointer(f"frame({memory.base}{format_signed(memory.displacement) if memory.displacement else ''})", 0)
base = env.get(memory.base)
if not isinstance(base, Pointer):
    return Unknown
strides = set(base.strides)
if memory.index is not None:
    index_value = env.get(memory.index)
    strides.add((index_value.scale if isinstance(index_value, Index) else 1) * memory.scale)
return Pointer(base.root, base.offset + memory.displacement, frozenset(strides), base.origin)
```

Um load de 8 bytes através de um ponteiro produz um novo ponteiro cuja raiz nomeia o campo de onde veio, como `param0->0x18`. Quando esse valor é usado mais tarde como base, ou avançado com `leaq`, o campo de onde veio é marcado como um ponteiro provado. Essa é a regra que transforma o deslocamento 24 de "8 bytes" em "ponteiro".

### Quatro tipos de evidência de stride

`infer_layout()` mescla os acessos de cada função testemunha e coleta o stride de quatro fontes, cada uma com a instrução que a produziu.

| Tipo | De onde vem | Compilação que mostra |
|---|---|---|
| `scale` | um `Index` com escala acima de 1 alcançou um ponteiro, de `shlq $0x5` ou `imulq` | `-O0`, `shlq $0x5, %rcx` em `0x59` |
| `loop-step` | um incremento de 64 bits do registrador base ou índice dentro de um loop que também contém o acesso | `-O1`, `addq $0x20, %rdx` em `0x24` |
| `offset-delta` | acessos de mesma largura através de um registrador base dentro de um loop, em deslocamentos separados por uma constante | `-O2`, oito loads separados por 32 |
| `call-site` | os deslocamentos nos quais um objeto de frame é passado para as funções testemunhas | `-O0`, `main` passa `rows`, `rows+0x20`, `rows+0x40` |

Um loop é um `jmp` ou desvio condicional para trás, e um incremento só conta quando o intervalo do loop contém tanto o incremento quanto o acesso. Essa regra exclui o `addl $0x1, %eax` que avança `i` em `-O0`, porque é uma soma de 32 bits e porque o acesso não passa por `%eax`. O stride final é o máximo divisor comum de cada valor encontrado. O tamanho é o stride quando o stride é pelo menos tão grande quanto o fim do último campo.

### O loop vetorizado em -O2

Em `-O2` o clang vetoriza `sum_balances`. O corpo do loop de `0x50` a `0xaa` lê oito elementos por passagem:

```text
      3b: 48 8d 87 e4 00 00 00         	leaq	0xe4(%rdi), %rax
      50: 66 0f 6e 50 80               	movd	-0x80(%rax), %xmm2
      55: 66 0f 6e 98 60 ff ff ff      	movd	-0xa0(%rax), %xmm3
      61: 66 0f 6e 90 40 ff ff ff      	movd	-0xc0(%rax), %xmm2
      69: 66 0f 6e a0 20 ff ff ff      	movd	-0xe0(%rax), %xmm4
      7d: 66 0f 6e 10                  	movd	(%rax), %xmm2
      81: 66 0f 6e 58 e0               	movd	-0x20(%rax), %xmm3
      8a: 66 0f 6e 50 c0               	movd	-0x40(%rax), %xmm2
      8f: 66 0f 6e 60 a0               	movd	-0x60(%rax), %xmm4
      a0: 48 05 00 01 00 00            	addq	$0x100, %rax
      aa: 75 a4                        	jne	0x50 <sum_balances+0x40>
```

`%rax` começa em `list + 0xe4`. Os oito deslocamentos colocam os loads nos deslocamentos `0x04, 0x24, 0x44, 0x64, 0x84, 0xa4, 0xc4, 0xe4` a partir de `list`, que são `4, 36, 68, 100, 132, 164, 196, 228`. O incremento é `0x100`, que é 256. Um passo que registra os deslocamentos conforme os vê relata oito campos e uma struct de pelo menos 232 bytes. A listagem está correta e a conclusão está errada.

`fold_unrolled()` aplica uma regra. Dentro de um loop, pegue os acessos de mesma largura através de um registrador base. Seus deslocamentos estão a uma distância `d` uns dos outros, aqui 32. Se o passo do loop é `k * d` e há exatamente `k` deslocamentos distintos, o loop foi desenrolado `k` vezes, e todo acesso é o mesmo acesso a elemento no deslocamento `(offset - lowest) mod d`. Aqui `256 = 8 * 32` com oito deslocamentos, portanto todos os oito loads dobram sobre o deslocamento 4, e a evidência de stride registra `offset-delta 32`, `unrolled 32` e `loop-step 256`. O loop escalar de resto em `0xe0` adiciona `scale 32` de `shlq $0x5, %rdx` e `loop-step 32` de `addq $0x20, %rdx`. O máximo divisor comum de todos os cinco valores é 32.

A figura tem um botão que desliga o dobramento. Com ele desligado, a compilação `-O2` mostra sete campos além do byte 32 e nenhum tamanho. Esse estado é o que um leitor vê quando confia no deslocamento sem o loop.

## DWARF 5 a partir dos bytes

A compilação `-g` de `account.c` carrega oito seções de debug. `.debug_info` tem 493 bytes, `.debug_abbrev` 179, `.debug_str` 230, `.debug_str_offsets` 124, `.debug_addr` 112, `.debug_line` 312, `.debug_line_str` 12 e `.debug_frame` 264. A introdução do padrão DWARF 5 lista `.debug_str_offsets`, `.debug_addr` e `.debug_line_str` como novidades na Versão 5. O leitor em `code/main.py` precisa das cinco primeiras.

### O cabeçalho da unidade

A seção 7.5.1.1 do padrão dá o cabeçalho completo da unidade de compilação: `unit_length`, `version`, `unit_type`, `address_size` e `debug_abbrev_offset`. Os primeiros doze bytes de `.debug_info` são:

```text
e9 01 00 00   unit_length = 0x1e9 = 489
05 00         version = 5
01            unit_type = DW_UT_compile
08            address_size = 8
00 00 00 00   debug_abbrev_offset = 0
```

O byte `unit_type` é novo na Versão 5, e o padrão diz isso na mesma seção. O comprimento conta os bytes depois dele mesmo, portanto a próxima unidade começaria em `4 + 489 = 493`, o fim da seção. `llvm-dwarfdump --debug-info` imprime os mesmos cinco valores na sua linha `Compile Unit:`, e o primeiro teste analisa essa linha e compara.

### Abreviações

A seção 2.1 diz que cada entrada de informação de debug "consiste em uma tag identificadora e uma série de atributos". A entrada em si armazena apenas um código de abreviação. O código seleciona uma declaração em `.debug_abbrev` (seção 7.5.3) que nomeia a tag, diz se filhos seguem e lista cada atributo com sua forma. Este objeto tem 14 declarações. Duas importam aqui:

```text
[12] DW_TAG_structure_type  DW_CHILDREN_yes
     DW_AT_name              DW_FORM_strx1
     DW_AT_byte_size         DW_FORM_data1
     DW_AT_decl_file         DW_FORM_data1
     DW_AT_decl_line         DW_FORM_data1
[13] DW_TAG_member           DW_CHILDREN_no
     DW_AT_name              DW_FORM_strx1
     DW_AT_type              DW_FORM_ref4
     DW_AT_decl_file         DW_FORM_data1
     DW_AT_decl_line         DW_FORM_data1
     DW_AT_data_member_location  DW_FORM_data1
```

`parse_abbreviations()` lê o código ULEB128, a tag ULEB128, um byte de filhos e depois pares de atributo e forma até um par `0, 0`. A seção 7.5.6 dá as codificações de forma: `data1` é um byte, `ref4` é um deslocamento de 4 bytes relativo à unidade, `strx1` é um índice de 1 byte na tabela de deslocamentos de strings, `sec_offset` e `data4` são 4 bytes, `addrx` é um índice ULEB128 na tabela de endereços, `exprloc` é um comprimento ULEB128 e essa quantidade de bytes e `flag_present` não tem byte algum.

### Decodifique o membro balance à mão

A entrada de estrutura para `account` começa no deslocamento `0x195` com os bytes `0c 15 20 00 03`. O código de abreviação é 12, a estrutura. `DW_AT_name` é o índice de string `0x15`, `DW_AT_byte_size` é `0x20` = 32, `DW_AT_decl_file` é 0 e `DW_AT_decl_line` é 3, que é a linha de `struct account {` no código-fonte.

A segunda entrada de membro começa em `0x1a3` com `0d 10 88 01 00 00 00 05 04`:

1. `0d` é a abreviação 13, um membro.
2. `10` é `DW_AT_name` como `strx1`: índice de string 16.
3. `88 01 00 00` é `DW_AT_type` como `ref4`: deslocamento `0x188` a partir do início da unidade, que é a entrada `DW_TAG_base_type` chamada `int`.
4. `00` é `DW_AT_decl_file` e `05` é `DW_AT_decl_line`: linha 5 de `account.c`.
5. `04` é `DW_AT_data_member_location`: deslocamento 4.

A seção 5.7.6 diz que uma entrada de membro "pode ter ou um atributo DW_AT_data_member_location ou um atributo DW_AT_data_bit_offset" e que uma constante inteira "é o deslocamento em bytes a partir do início da entidade contêiner". Esse byte é o mesmo número que o deslocamento em `addl 0x4(%rax), %ecx`, e `compare_layouts()` é a função que coloca os dois lado a lado.

### Strings e endereços passam por duas tabelas

O índice de string 16 não é um deslocamento em `.debug_str`. O leitor pega `DW_AT_str_offsets_base` da entrada da unidade, que é 8, e lê a entrada de 4 bytes em `8 + 4 * 16` em `.debug_str_offsets`. Essa entrada guarda o deslocamento de `"balance"` em `.debug_str`. A mesma indireção vale para endereços. A entrada para `sum_balances` começa com os bytes `07 07`: abreviação 7, um subprograma, depois `DW_AT_low_pc` como `addrx` índice 7. A entrada de 8 bytes em `8 + 8 * 7` em `.debug_addr` é `0x30`, o endereço da função em `.text`. As seis primeiras entradas dessa tabela são os endereços dos seis literais de string.

Em um objeto relocável nenhuma das duas tabelas guarda seus valores finais. Toda entrada em `.debug_str_offsets` é zero no arquivo, e `.rela.debug_str_offsets` guarda 29 relocações `R_X86_64_32` contra `.debug_str` com o deslocamento real no addend. `.debug_addr` tem 13 relocações `R_X86_64_64` contra `.text` e `.rodata.str1.1`. `.debug_info` tem quatro relocações próprias: o deslocamento de abreviação, `DW_AT_str_offsets_base` como `.debug_str_offsets+0x8`, `DW_AT_stmt_list` e `DW_AT_addr_base` como `.debug_addr+0x8`. `ElfObject.relocated()` aplica `S + A` para os tipos de 32 bits e 64 bits antes de o leitor analisar uma seção. Um símbolo de seção tem valor 0 em um arquivo objeto, portanto o campo recebe o addend. `llvm-dwarfdump` faz a mesma resolução, razão pela qual sua saída mostra nomes e endereços com todo índice resolvido.

### Tipos, funções e localizações

`DwarfInfo.type_name()` segue referências `DW_AT_type`. O membro `label` aponta para um `DW_TAG_pointer_type`, que aponta para um `DW_TAG_const_type`, que aponta para o tipo base `char`, portanto o nome se compõe para `const char *`. `type_size()` retorna `DW_AT_byte_size` para tipos base e estruturas, 8 para um ponteiro e contagem vezes tamanho do elemento para um array. `type_kind()` reduz o `DW_AT_encoding` de um tipo base para `int` com sinal, ou `float`, e um tipo ponteiro para `pointer`, que é o vocabulário que a comparação usa.

`DwarfInfo.functions()` lê seis entradas `DW_TAG_subprogram`. `bump` vai de `0x0` a `0x21`, que é `DW_AT_low_pc` mais o comprimento `DW_AT_high_pc`. Sua base de frame é `DW_OP_reg6 RBP`, e seu parâmetro `a` tem a expressão de localização `91 78`: `DW_OP_fbreg` com o valor SLEB128 `0x78`, que é -8. Esse é o slot de frame `-0x8(%rbp)` no qual a listagem armazenou `%rdi` no endereço `0x4`. A informação de debug e as instruções descrevem o mesmo slot de dois lados.

## Compare os dois layouts

`compare_layouts()` percorre os membros DWARF e procura um campo inferido no mesmo deslocamento. Um membro sem campo é `no-evidence`. Um campo de tamanho diferente é `size-mismatch`. Um membro ponteiro cujo campo nunca foi desreferenciado é `pointer-unproven`. Um tipo que discorda, como um float onde as instruções usaram aritmética inteira, é `kind-mismatch`. Campos inferidos que começam dentro de um membro ou dentro de padding são `unexpected`. O tamanho compara o stride com `DW_AT_byte_size`.

Os números para as três compilações, a partir de `python3 code/main.py`:

| Compilação | Acessos através do primeiro parâmetro | Campos | Evidência de stride | Membros casados | Tamanho |
|---|---|---|---|---|---|
| `-O0` | 11 | 5 | `scale 32`, `call-site 32`, `call-site 64` | 5 de 5 | 32, bate |
| `-O1` | 9 | 5 | `loop-step 32` | 5 de 5 | 32, bate |
| `-O2` | 17 | 5 após dobramento, 12 antes | `offset-delta 32`, `unrolled 32`, `loop-step 256`, `scale 32`, `loop-step 32` | 5 de 5 | 32, bate |

As lacunas inferidas são os bytes 1 a 3 e 10 a 15 em toda compilação, e esses são exatamente os bytes de padding do layout DWARF. Todo campo inferido fica em um múltiplo do seu próprio tamanho, que é o que as regras da psABI exigem, e `natural_alignment_ok()` registra isso.

Adicione as funções uma por vez e o quadro muda. Com `bump` sozinha o layout é um campo no deslocamento 4, o tamanho é desconhecido e o limite inferior é 8. `sum_balances` adiciona o stride. `tag` adiciona os deslocamentos 0 e 8. `projected` adiciona o float em 16. `label_length` adiciona o ponteiro em 24 e prova que é um ponteiro. `main` adiciona os pontos de chamada em `-O0` e não adiciona nada em `-O1` e `-O2`, porque o compilador fez inline de cada chamada. A figura avança por essa ordem para cada compilação.

Três coisas permanecem fora de alcance. Os nomes não estão nas instruções. O qualificador `const` não está nas instruções. O tipo apontado de `label` é apenas "elementos separados por 1 byte" a partir do `leaq 0x1(%rcx), %rcx` no loop da string, o que é consistente com `char` e com `unsigned char` e `_Bool`. Em `-O1` o sinal do byte no deslocamento 0 é desconhecido, porque `cmpb $0x6c, (%rdi)` compara sem estender. O passo relata `int8` ali e `i8` em `-O0`, onde `movsbl` estende com sinal. Esses são os fatos que a lição 35 registra como desconhecidos.

## Objetos C++

`shapes.cpp` define `Shape` com um destrutor virtual, uma `area()` virtual pura e uma `name()` virtual, e `Rect`, que deriva de `Shape` e adiciona dois membros `int`. A Itanium C++ ABI governa como o clang dispõe esses objetos em x86-64 Linux.

### Nomes mangled

A seção 5.1.2 da ABI diz "um nome é mangled prefixando `_Z` a uma codificação de seu nome". O objeto tem 19 desses símbolos. `_ZNK4Rect4areaEv` lê-se como `_Z`, depois `N` para um nome aninhado, `K` para uma função membro const, `4Rect` e `4area` como nomes-fonte prefixados por comprimento, `E` para fechar o nome aninhado e `v` para uma lista de parâmetros vazia. `llvm-cxxfilt` imprime `Rect::area() const`. `_Z8describeRK5Shapei` é `describe(Shape const&, int)`: `R` é uma referência, `K` é const, `5Shape` é a classe, `i` é `int`. Os nomes especiais na seção 5.1.4 são `_ZTV` para uma vtable, `_ZTI` para typeinfo e `_ZTS` para a string de nome do typeinfo. Construtores e destrutores são `C1`, `C2`, `D0`, `D1` e `D2`, portanto `_ZN4RectD0Ev` e `_ZN4RectD2Ev` ambos imprimem como `Rect::~Rect()`: o destrutor que deleta e o destrutor de objeto-base compartilham um nome-fonte.

`Demangler` em `code/main.py` cobre esse subconjunto mais os códigos de tipos embutidos da seção 5.1.5.2 e as substituições `S_` da seção 5.1.10. O teste o executa em todos os 19 nomes e compara com a saída capturada de `llvm-cxxfilt --no-strip-underscore`. A flag importa no macOS, onde a ferramenta remove um sublinhado inicial por padrão e então falha ao reconhecer `Z8describe...`.

### A vtable a partir de suas relocações

A seção 2.5.2 da ABI lista os componentes de uma tabela virtual em ordem: deslocamentos de chamada virtual, deslocamentos de base virtual, deslocamento para o topo (offset to top), o ponteiro de typeinfo e então os ponteiros de função virtual. O ponto de endereço (address point), o valor que o vptr de um objeto guarda, é o endereço do primeiro ponteiro de função (seção 2.6.2). `Rect` não tem bases virtuais, portanto sua tabela é deslocamento para o topo, typeinfo e funções.

O símbolo `_ZTV4Rect` tem 0x30 bytes, seis slots de 8 bytes. No objeto todo byte é zero. O conteúdo está em `.rela.data.rel.ro._ZTV4Rect`:

```text
0000000000000008 R_X86_64_64              _ZTI4Rect
0000000000000010 R_X86_64_64              _ZN4RectD2Ev
0000000000000018 R_X86_64_64              _ZN4RectD0Ev
0000000000000020 R_X86_64_64              _ZNK4Rect4areaEv
0000000000000028 R_X86_64_64              _ZNK4Rect4nameEv
```

O slot 0 guarda o deslocamento para o topo, que é 0 e não precisa de relocação. O slot 1 é o typeinfo. O ponto de endereço está em `+16`. A partir dali, o slot 0 é o destrutor de objeto completo, o slot 1 é o destrutor que deleta, o slot 2 é `area`, o slot 3 é `name`. `read_vtable()` lê o tamanho do símbolo, as relocações em seu intervalo e o zero no deslocamento 0. A tabela de `Shape` tem o mesmo formato com `__cxa_pure_virtual` no slot 2, que é a função de runtime que uma chamada virtual pura alcança.

### RTTI

A seção 2.9.4 descreve `std::type_info` como um vptr seguido por um ponteiro para o nome de tipo mangled, e lista as classes derivadas. `_ZTI4Rect` tem três relocações: `_ZTVN10__cxxabiv120__si_class_type_infoE+0x10`, `_ZTS4Rect` e `_ZTI5Shape`. A primeira é a vtable de `__si_class_type_info`, a classe que a ABI usa para um tipo com uma única base pública não virtual no deslocamento zero, e o `+0x10` é o ponto de endereço daquela vtable. A segunda aponta para a string `4Rect`, que é o nome de tipo mangled, e `name()` em um `type_info` retorna exatamente essa string. A terceira é a base. `_ZTI5Shape` usa `__class_type_info` e não tem ponteiro de base. `read_typeinfo()` retorna esses três fatos.

### A chamada virtual

`describe` em `-O0` faz uma chamada virtual:

```text
       f: 48 8b 7d f8                  	movq	-0x8(%rbp), %rdi
      13: 48 8b 07                     	movq	(%rdi), %rax
      16: ff 50 10                     	callq	*0x10(%rax)
```

O primeiro `movq` carrega o ponteiro do objeto. O segundo lê 8 bytes no deslocamento 0 do objeto, que é o vptr, porque a ABI o coloca primeiro em uma classe com funções virtuais. O `callq` passa por `0x10` além do vptr, e `0x10 / 8` é o slot 2. `find_virtual_calls()` casa o padrão e relata ambos os candidatos: `Rect::area() const` de `_ZTV4Rect` e `__cxa_pure_virtual` de `_ZTV5Shape`. Qual deles executa depende do objeto, razão pela qual a chamada é indireta.

O DWARF registra o mesmo slot. As entradas `DW_TAG_subprogram` para `area` em ambas as classes carregam `DW_AT_vtable_elem_location (DW_OP_constu 0x2)`, `name` carrega o slot 3 e os destrutores carregam o slot 0. `Rect` é uma `DW_TAG_structure_type` de 16 bytes com uma entrada `DW_TAG_inheritance` para `Shape` no deslocamento 0 e membros `w` em 8 e `h` em 12. `Shape` tem 8 bytes com um membro artificial `_vptr$Shape`. Duas derivações independentes dão o slot 2 para `area`: a tabela de relocações e as entradas de debug.

Em `-O1` o objeto não tem vtable alguma. `main` constrói `Rect` como uma variável local, então o compilador resolveu `r.name()` e `describe(r, 2)` em tempo de compilação e fez inline deles. Nada pega o endereço da tabela, portanto a tabela não é emitida. `describe` ainda contém `movq (%rdi), %rax` e `callq *0x10(%rax)`, porque seu parâmetro pode ser qualquer `Shape`. Uma vtable ausente é um fato sobre um arquivo objeto, e o teste `test_the_optimised_object_keeps_the_call_pattern_but_drops_the_vtables` verifica ambas as metades.

A ABI da Microsoft difere em cada um desses detalhes. Nomes decorados começam com `?` e codificam a convenção de chamada, portanto `void test(void)` compilado como C++ `__cdecl` é `?test@@ZAXXZ`. O localizador RTTI fica em `vfptr[-1]` como um `_RTTICompleteObjectLocator`, e os símbolos são `??_7` para uma vftable e `??_R4` para o localizador. A própria documentação da Microsoft diz que não há "nenhum padrão para nomeação C++ entre fornecedores de compiladores". As fixtures desta lição são apenas Itanium.

## Como as ferramentas apresentam tipos recuperados

Cada linha abaixo que nomeia uma saída foi produzida nesta máquina e capturada em `code/fixtures/tools/`. Linhas para ferramentas que não estão instaladas aqui descrevem sua documentação e dizem isso.

| Ferramenta | Versão, licença | Onde vivem os tipos | Nas nossas fixtures |
|---|---|---|---|
| Ghidra | 12.1.4, 2026-09-21, Apache-2.0 | Data Type Manager com tipos embutidos, definidos pelo usuário e derivados; arquivos `.gdt`; tipos usados por um programa são copiados para ele | Com DWARF: `/DWARF/account.c/account size=32 align=8` e `a->balance = by + a->balance;`. Sem: `*(int *)(param_1 + 4)` com `long param_1`, `tag(char *param_1)` e `*(char **)(param_1 + 0x18)` |
| IDA Pro | 9.4, 2026-07-13, comercial; IDA Free é não comercial com descompilador em nuvem apenas para x86 | Janela Local Types, bibliotecas de tipos `.til`, importação de DWARF e PDB em uma pasta `dwarf` ou `pdb` | Não instalado. Apenas documentação |
| Binary Ninja | 6.0, 2026-09-03, comercial com edição Free | Edição de tipos, importação e exportação de headers, arquivos de tipos, info de debug de DWARF e PDB, bibliotecas de tipos, tipos de plataforma | Não instalado. Apenas documentação |
| radare2 | 6.2.4, 2026-10-05, LGPLv3 | `ts`, `tsc`, `afvd` | `ts` e `tsc account` não imprimiram nada para o objeto relocável com `bin.dbginfo=true`; `pdf` mostra `mov dword [rax + 4], ecx` com comentários de linha de código-fonte do DWARF |
| rizin | 0.9.1, 2026-06-29, núcleo LGPL | `ts`, `tsc`, `afvd` | `tsc account` imprimiu `struct account { char kind; int balance; short code; double rate; const char *label; };` a partir do DWARF; a compilação sem `-g` lista apenas seus tipos de header empacotados |
| lldb | lldb-1703.0.236.21 | `image lookup -t` | `byte-size = 32` e o texto completo de `compiler_type` a partir do objeto ELF |
| gdb | não instalado aqui | `ptype /o` imprime "os deslocamentos e tamanhos dos campos em uma struct" com buracos marcados | Apenas documentação |
| pyelftools | 0.33, domínio público | API Python sobre `.debug_info` | Um script de 43 linhas imprime os mesmos cinco membros e `unit version 5` |
| llvm-dwarfdump | Apple LLVM 17.0.0 | `--debug-info`, `--debug-abbrev`, `--debug_str_offsets` | O oráculo para todo teste do leitor |

A saída do Ghidra sem DWARF mostra as mesmas duas regras em ação. Seu descompilador atribuiu `char *` ao parâmetro de `tag` porque a função compara um byte através dele, e `char **` ao campo em `0x18` porque `label_length` desreferencia o valor carregado e compara bytes. Essas são as mesmas duas regras que o passo nesta lição aplica: largura pela instrução, ponteiro pela desreferência. A documentação do descompilador do Ghidra diz que varnodes de p-code "não têm necessariamente um tipo de dado associado a eles" e que o descompilador "por fim atribui um tipo de dado formal" por propagação. A opção "Infer constant pointers" estende a mesma propagação para constantes. O Ghidra 12.1 adicionou recuperação de bitfields ao descompilador, o que as fixtures desta lição não exercitam.

A tabela feita à mão é a outra metade da história. O Data Type Manager do Ghidra, Local Types do IDA, arquivos de tipos do Binary Ninja e `td` do rizin permitem todos que você digite a struct a partir do layout recuperado e observe o descompilador re-renderizar. O passo diz a você o que digitar e quais campos você está chutando.

rea 6.5.0 com seu provedor Ghidra retorna o texto do descompilador como um registro. Tudo na linha do Ghidra se aplica a ele, e o registro carrega os nomes dos tipos sem a evidência que os produziu. Executar `python3 code/main.py infer` na mesma listagem dá a você essa evidência.

## Pesquisa em inferência de tipos

O passo aqui é a metade de geração de restrições de um sistema de inferência de tipos, restrita a uma struct alcançada a partir de um parâmetro. A área foi mais longe.

- TIE (Lee, Avgerinos, Brumley, NDSS 2011) formulou a reconstrução de tipos como geração e resolução de restrições sobre uma IR binária, mediu conservadorismo e precisão e comparou contra um descompilador comercial em 87 programas do coreutils.
- Retypd (Noonan, Loginov, Cok, PLDI 2016) adicionou subtipagem, polimorfismo e tipos recursivos, e relatou reconstrução de anotações `const` de ponteiro com 98% de recall. Existe uma implementação open-source sob o nome da GrammaTech.
- OSPREY (Zhang e outros, IEEE S&P 2021) trata cada posição de memória como uma variável aleatória e infere os tipos mais prováveis.
- DIRTY (Chen e outros, USENIX Security 2022) e ReSym (Xie e outros, CCS 2024) pós-processam a saída do descompilador com modelos aprendidos, e o ReSym relata 72,9% de precisão em layouts completos de structs.
- RecStruct (Chen e outros, USENIX Security 2026) recupera structs aninhadas sem um descompilador, com execução simbólica insensível ao fluxo e union-find sobre slots de pilha.

A struct na pilha é a primeira coisa que o passo desta lição pula. Em `-O1`, `main` mantém `rows` na pilha e o código inlined lê `0x24(%rsp)`, `0x40(%rsp)`, `0x48(%rsp)`, `0x30(%rsp)` e `0x38(%rsp)`. Esses deslocamentos módulo 32 são 4, 0, 8, 16 e 24: a mesma struct, sem parâmetro para semear. O Laboratório Prático pede que você a recupere.

## Construa na prática

Execute a demo:

```bash
cd phases/13-tools-and-protocols/41-recovering-data-and-types
python3 code/main.py
npx tsx code/main.ts
```

A saída é um único relatório JSON com cinco partes. `dwarf` guarda o cabeçalho da unidade, as estruturas e as funções do objeto `-O0`. `oracles` guarda o layout das regras psABI, o layout `ctypes`, o layout DWARF, a execução nativa e uma flag `agree`. `builds` guarda os acessos, o layout inferido e a comparação para cada um dos três objetos. `cxx` guarda os nomes demangled, ambas as vtables, ambos os registros de typeinfo, a chamada virtual e os slots DWARF. `tools` lista as saídas capturadas das ferramentas.

Formato esperado:

```json
{
  "dwarf": {"unit": {"unitLength": 489, "version": 5, "unitType": "DW_UT_compile", "addressSize": 8, "abbrevOffset": 0}, "...": "..."},
  "oracles": {"agree": true, "psabiRules": {"size": 32, "align": 8, "...": "..."}, "...": "..."},
  "builds": {
    "O0": {"layout": {"stride": 32, "size": 32, "gaps": [1, 2, 3, 10, 11, 12, 13, 14, 15], "...": "..."}, "comparison": {"matches": 5, "members": 5, "...": "..."}},
    "O1": {"...": "..."},
    "O2": {"...": "..."}
  },
  "cxx": {"virtualCalls": [{"slot": 2, "candidates": {"Shape": "__cxa_pure_virtual", "Rect": "_ZNK4Rect4areaEv"}, "...": "..."}], "...": "..."}
}
```

Leia `code/main.py` nesta ordem:

1. `ElfObject` lê seções, símbolos e relocações, e `relocated()` aplica `S + A` a uma seção de debug.
2. `parse_abbreviations()` e `DwarfInfo._parse_unit()` leem o cabeçalho, a tabela de abreviações e as entradas, depois resolvem `strx` e `addrx` através das duas tabelas.
3. `DwarfInfo.struct_layouts()` e `functions()` transformam entradas em registros `StructLayout` e `FunctionInfo`, com `type_name()`, `type_size()` e `type_kind()`.
4. `parse_listing()`, `parse_memory()` e `access_width()` leem o texto de `llvm-objdump`.
5. `trace_function()` é a máquina de estados abstrata, e `fold_unrolled()` e `infer_layout()` transformam acessos em um layout.
6. `compare_layouts()` produz as linhas de status, e `sysv_layout()` e `ctypes_layout()` são os outros dois oráculos.
7. `Demangler`, `read_vtable()`, `read_typeinfo()` e `find_virtual_calls()` cobrem a metade C++.

Existem mais quatro comandos. `python3 code/main.py dwarf FILE.o` imprime as estruturas e funções de qualquer objeto relocável DWARF 5. `python3 code/main.py infer LISTING.txt [FILE.o]` executa o passo em uma listagem e, com um objeto, compara contra o DWARF dele. `python3 code/main.py demangle NAME...` e `python3 code/main.py vtable FILE.o` cobrem a metade C++.

## Use na prática

Em um novo objeto que você mesmo compilou:

1. Capture `llvm-objdump -d -r` do objeto e mantenha-o ao lado do objeto. O passo lê esse texto.
2. Execute `python3 code/main.py infer` na listagem. Leia primeiro a linha de testemunhas: ela nomeia as funções cujo primeiro parâmetro foi usado como base de memória. Se uma função estiver faltando, seu parâmetro nunca alcançou um operando de memória, ou alcançou por um caminho que o passo não rastreia.
3. Leia cada campo com sua contagem de acessos. Um acesso é uma testemunha. Registre um campo com uma única testemunha como inferido.
4. Leia a evidência de stride. Uma entrada `call-site` ou `scale` é forte. Uma única entrada `loop-step` sem nenhum outro tipo é fraca, porque um loop desenrolado relata o passo de vários elementos. Se `unrolled` aparecer, confira o dobramento à mão.
5. Se existir uma compilação `-g`, execute a comparação e leia toda linha que não seja `match`. Uma linha `no-evidence` nomeia um membro que nenhuma função tocou. Uma linha `unexpected` nomeia um acesso que o passo não conseguiu posicionar.
6. Digite o layout no gerenciador de tipos da sua ferramenta como uma struct e registre quais campos, nomes e tipos são palpites.

Mantenha os três oráculos ao alcance. Quando as regras, `ctypes` e DWARF discordarem em um layout que você escreveu, você encontrou uma struct empacotada (`packed`), um bit-field ou um alvo com regras diferentes.

## Laboratório interativo

### Lab A: decodifique a entrada de membro

A partir do diretório `code`, abra o Python:

```bash
cd phases/13-tools-and-protocols/41-recovering-data-and-types/code
python3 -q
```

Execute:

```python
from main import *
elf = load_object("account-x86_64-O0-g.o")
dwarf = DwarfInfo(elf)
dwarf.header()
elf.section(".debug_info").data[0x1a3:0x1ac].hex(" ")
dwarf.dies[0x1a3].attributes
dwarf.type_name(dwarf.type_of(dwarf.dies[0x1a3]))
```

Decodifique os nove bytes no papel com a abreviação 13 antes de olhar o dicionário. Em seguida leia a seção bruta sem relocações, `elf.section(".debug_str_offsets").data[8:16].hex()`, e a relocada, `elf.relocated(".debug_str_offsets")[8:16].hex()`, e explique a diferença.

### Lab B: rastreie uma função

```python
listing = load_listing("account-x86_64-O0-g.objdump.txt")
trace = trace_function("label_length", listing["label_length"])
[(hex(a.address), a.root, a.offset, a.width, a.kind) for a in trace.accesses]
trace.pointer_uses
trace_function("sum_balances", listing["sum_balances"]).loops
```

Anote, antes de executar, qual acesso prova que o deslocamento 24 é um ponteiro. Depois execute as mesmas linhas na listagem `-O1` e encontre o `leaq 0x1(%rcx), %rcx` em `trace.increments`.

### Lab C: dobre o loop vetorizado

```python
o2 = load_listing("account-x86_64-O2-g.objdump.txt")
trace = trace_function("sum_balances", o2["sum_balances"])
sorted({a.offset for a in trace.accesses})
folded, evidence = fold_unrolled(trace, trace.accesses)
sorted({a.offset for a in folded}), [(e.kind, e.value, e.text) for e in evidence]
```

Depois execute `analyze_build("O2", fold=False)["comparison"]` e conte as linhas `unexpected`. Altere a regra de dobramento para exigir que o passo do loop seja exatamente `k * d` com `k` pelo menos 2, e confirme que o loop `-O1`, com um acesso e passo 32, fica intocado.

### Lab D: a vtable e os nomes

```python
shapes = load_object("shapes-x86_64-O0-g.o")
read_vtable(shapes, "_ZTV4Rect")
read_typeinfo(shapes, "_ZTI4Rect")
demangle("_ZNK4Rect4areaEv"), demangle("_Z8describeRK5Shapei")
find_virtual_calls(load_listing("shapes-x86_64-O0-g.objdump.txt"), [read_vtable(shapes, "_ZTV5Shape"), read_vtable(shapes, "_ZTV4Rect")])
```

Calcule o slot a partir de `callq *0x10(%rax)` no papel, depois confirme contra `DwarfInfo(shapes).struct("Rect").virtual_methods`. Em seguida carregue `shapes-x86_64-O1-g.o` e tente `read_vtable` nele. Leia o `ElfError` e explique por que o símbolo está ausente.

## Laboratório prático

Recupere a struct na pilha em `main` em `-O1`.

Requisitos:

- Estenda `trace_function()` para que uma região de slot de frame possa ser uma raiz. Semeie-a a partir dos stores `movaps` que preenchem `0x0(%rsp)` a `0x5f(%rsp)` vindos de `.data.rel.ro`, que é o inicializador de 96 bytes de `rows`.
- Atribua os acessos inlined `0x24(%rsp)`, `0x40(%rsp)`, `0x48(%rsp)`, `0x30(%rsp)` e `0x38(%rsp)` a essa raiz e relate seus deslocamentos módulo um stride candidato.
- Derive o stride 32 do loop de `0x120` a `0x12c`, onde `%r14` começa em 4 e avança por `0x20` até `0x64`, e mostre que o limite do loop `0x64` é três elementos mais o deslocamento do campo.
- Compare o resultado com o layout DWARF e alcance cinco correspondências, e registre quais tipos permaneceram não provados.
- Adicione um teste que falhe quando a raiz de frame for atribuída a um parâmetro.

Sucesso significa que `python3 code/main.py infer` na listagem `-O1` lista `main` como testemunha com uma raiz de frame, e a comparação mostra cinco correspondências apenas a partir de `main`.

## Artefato da lição

Esta lição inclui `outputs/skill-recovering-data-and-types.md`. Use-o para transformar uma listagem e uma compilação de debug opcional em um layout de struct com evidência por campo, um stride com suas fontes, uma comparação contra DWARF e uma lista do que permaneceu desconhecido. Ele exige a tabela de acessos, a evidência de stride, a verificação de dobramento, o oráculo DWARF quando existir um e uma declaração de nomes e qualificadores que nenhuma instrução consegue fornecer.

## Verifique na prática

Execute a demo e a suíte determinística:

```bash
cd phases/13-tools-and-protocols/41-recovering-data-and-types
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

A verificação deve provar:

- o cabeçalho da unidade, as 14 abreviações e os cinco deslocamentos de membro concordam com `llvm-dwarfdump`
- nomes chegam através da tabela `.debug_str_offsets` relocada e `str_offsets_base` e `addr_base` da unidade são 8
- seis funções carregam os intervalos, `DW_OP_reg6 RBP` e localizações `DW_OP_fbreg` que o dump mostra, e seus endereços baixos igualam os inícios de função da listagem
- um objeto sem `.debug_info` levanta erro, e os decodificadores LEB128 tratam `0x78` como -8
- `pyelftools` e `lldb` imprimem o mesmo layout que o leitor
- as regras psABI, `ctypes`, DWARF e a execução nativa dão deslocamentos `0, 4, 8, 16, 24` e tamanho 32, e a struct reordenada tem 24 bytes
- o parser de listagem lê 13 instruções em `bump`, anexa `R_X86_64_PLT32 bump-0x4` à chamada em `0x194` e encontra o salto para trás em `0x72`
- operandos de memória, larguras, tipos e sinais decodificam a partir do texto AT&T e do mnemônico
- `bump` em `-O0` lê seu ponteiro de volta do slot de frame e faz três acessos no deslocamento 4
- o stride vem de `shlq $0x5` em `-O0`, de `addq $0x20, %rdx` em `-O1` e de oito loads dobrados por um passo de 256 em `-O2`
- `label_length` prova o ponteiro no deslocamento 24 ao desreferenciá-lo
- `main` passa um objeto de frame nos deslocamentos 0, `0x20` e `0x40` em `-O0` e não chama nada além de `printf` em `-O1`
- toda compilação casa cinco de cinco membros com tamanho 32 e lacunas iguais ao padding DWARF
- sem dobramento a compilação `-O2` relata sete campos além do byte 32 e nenhum tamanho
- o demangler reproduz todas as 19 strings de `llvm-cxxfilt`
- ambas as vtables, ambos os registros de typeinfo e a chamada virtual em `0x16` resolvem para o slot 2, e DWARF concorda
- o objeto C++ `-O1` mantém o padrão de chamada e não tem vtable
- as capturas do Ghidra, rizin e radare2 mostram a struct com DWARF e os deslocamentos brutos sem ele
- a figura interativa incorpora os mesmos dados que a análise produz

## Modos de falha em produção

| Falha | O que a ferramenta fraca relata | O que a análise deve provar |
|---|---|---|
| Loop desenrolado | Oito campos espaçados de 32 bytes e uma struct de 232 bytes | Passo do loop 256 iguala 8 vezes o delta de deslocamento 32, portanto um campo no deslocamento 4 |
| Stride lido de um incremento | `sizeof` 256 de `addq $0x100` | O máximo divisor comum de toda fonte de stride, com o `addq $0x20` da cauda escalar |
| Campo de 8 bytes chamado de ponteiro | `void *` no deslocamento 24 | Um acesso posterior usa o valor carregado como base, ou o tipo permanece `int64` |
| Ponteiro chamado de inteiro | `long` no deslocamento 24 | A desreferência em `0xfb`, registrada como prova de ponteiro |
| Comparação estreita | `char` com sinal | `cmpb` não carrega sinal; apenas `movsbl` ou `movzbl` carrega |
| Cinco funções assumidas como compartilhando um tipo | Uma struct sem evidência de aliasing | Pontos de chamada em `main` que passam um objeto de frame, ou uma asserção explícita do analista |
| Strings lidas de `.debug_str` por índice | Nomes corrompidos de um objeto relocável | `str_offsets_base` mais a entrada relocada de `.debug_str_offsets` |
| Endereços lidos como números | `low_pc` de 0 para toda função | `addrx` através da tabela relocada `.debug_addr` |
| Objeto DWARF 4 | Um leitor que analisa o cabeçalho errado | Verificação de versão no segundo campo do cabeçalho; 4 não tem byte `unit_type` |
| Vtable ausente | "a classe não tem funções virtuais" | O objeto `-O1` fez inline de cada chamada; o objeto `-O0` tem a tabela e suas relocações |
| Slot de vtable lido da base errada | Números de slot deslocados por dois | O ponto de endereço fica 16 bytes após o símbolo, depois de offset-to-top e typeinfo |
| Nome mangled sem prefixo | `Z8describeRK5Shapei` deixado como está | `--no-strip-underscore` no macOS, ou um demangler que verifica `_Z` |
| Struct tipada pelo palpite de uma ferramenta | `char *param_1` tomado como o tipo do campo | A largura e a desreferência, escritas como evidência, e o nome marcado como palpite |

## Regra operacional

Recupere um campo a partir de um acesso e um stride a partir de um loop, e anexe a instrução a cada um. Dobre loops desenrolados antes de confiar em um deslocamento além do stride. Leia DWARF através de suas abreviações e suas tabelas relocadas, nunca por índice em uma seção de strings. Compare campo a campo e escreva todo membro sem evidência, todo ponteiro não provado e todo nome como desconhecido. Em um objeto C++, leia a vtable a partir de suas relocações e o slot a partir da chamada, depois use DWARF para confirmar o slot que você leu.

## Leitura complementar

- [System V Application Binary Interface, AMD64 Architecture Processor Supplement, section 3.1.2: Data Representation](https://gitlab.com/x86-psABIs/x86-64-ABI)
- [Procedure Call Standard for the Arm 64-bit Architecture (AAPCS64), section 5.10: Composite Types](https://github.com/ARM-software/abi-aa/blob/main/aapcs64/aapcs64.rst)
- [Writing ARM64 code for Apple platforms](https://developer.apple.com/documentation/xcode/writing-arm64-code-for-apple-platforms)
- [Intel 64 and IA-32 Architectures Software Developer's Manual, Volume 1, section 3.7.5: Specifying an Offset](https://www.intel.com/content/www/us/en/developer/articles/technical/intel-sdm.html)
- [DWARF Debugging Information Format Version 5, sections 2.1, 5.7.6, 7.5.1.1, 7.5.3, 7.5.6](https://dwarfstd.org/doc/DWARF5.pdf)
- [Itanium C++ ABI, sections 2.5 (Virtual Table Layout), 2.9 (Run-Time Type Information), 5.1 (External Names)](https://itanium-cxx-abi.github.io/cxx-abi/abi.html)
- [Microsoft Learn: Decorated names](https://learn.microsoft.com/en-us/cpp/build/reference/decorated-names?view=msvc-170) and [Name Decoration](https://learn.microsoft.com/en-us/cpp/error-messages/tool-errors/name-decoration?view=msvc-170)
- [llvm-dwarfdump command guide](https://llvm.org/docs/CommandGuide/llvm-dwarfdump.html) and [llvm-cxxfilt command guide](https://llvm.org/docs/CommandGuide/llvm-cxxfilt.html)
- [Python ctypes: Structure layout, sizeof, alignment](https://docs.python.org/3/library/ctypes.html)
- [Ghidra Data Type Manager](https://github.com/NationalSecurityAgency/ghidra/blob/master/Ghidra/Features/Base/src/main/help/help/topics/DataTypeManagerPlugin/data_type_manager_description.htm), [Decompiler Concepts](https://github.com/NationalSecurityAgency/ghidra/blob/master/Ghidra/Features/Decompiler/src/main/help/help/topics/DecompilePlugin/DecompilerConcepts.html), [Decompiler Options](https://github.com/NationalSecurityAgency/ghidra/blob/master/Ghidra/Features/Decompiler/src/main/help/help/topics/DecompilePlugin/DecompilerOptions.html), and [Ghidra 12.1.4 release](https://github.com/NationalSecurityAgency/ghidra/releases/tag/Ghidra_12.1.4_build)
- [IDA 9.1 user guide: Types](https://docs.hex-rays.com/9.1/user-guide/types), [IDA 9.4 release post](https://hex-rays.com/blog/ida-9.4-release-a-new-dyld-shared-cache-swift-analysis-new-teams-add-on-and-more-), and [IDA Free](https://hex-rays.com/ida-free)
- [Binary Ninja user guide: Types](https://docs.binary.ninja/guide/types/) and [Binary Ninja 6.0 Krypton](https://binary.ninja/2026/09/03/binary-ninja-6.0-krypton.html)
- [radare2 6.2.4 release](https://github.com/radareorg/radare2/releases/tag/6.2.4) and [rizin v0.9.1 release](https://github.com/rizinorg/rizin/releases/tag/v0.9.1)
- [GDB manual: Examining the Symbol Table, ptype /o](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Symbols.html)
- [pyelftools on PyPI](https://pypi.org/project/pyelftools/)
- [Lee, Avgerinos, Brumley, "TIE: Principled Reverse Engineering of Types in Binary Programs" (NDSS 2011)](https://www.ndss-symposium.org/ndss2011/tie-principled-reverse-engineering-of-types-in-binary-programs/)
- [Noonan, Loginov, Cok, "Polymorphic Type Inference for Machine Code" (PLDI 2016)](https://arxiv.org/abs/1603.05495) and [the retypd repository](https://github.com/GrammaTech/retypd)
- [Zhang et al., "OSPREY: Recovery of Variable and Data Structure via Probabilistic Analysis for Stripped Binary" (IEEE S&P 2021)](https://ieeexplore.ieee.org/document/9519451/)
- [Chen et al., "Augmenting Decompiler Output with Learned Variable Names and Types" (USENIX Security 2022)](https://www.usenix.org/conference/usenixsecurity22/presentation/chen-qibin)
- [Xie et al., "ReSym: Harnessing LLMs to Recover Variable and Data Structure Symbols from Stripped Binaries" (CCS 2024)](https://dl.acm.org/doi/10.1145/3658644.3670340)
- [Chen et al., "RecStruct" (USENIX Security 2026)](https://www.usenix.org/conference/usenixsecurity26/presentation/chen-yuxin)
