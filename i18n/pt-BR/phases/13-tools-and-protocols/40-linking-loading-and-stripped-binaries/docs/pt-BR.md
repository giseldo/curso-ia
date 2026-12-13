# Linkediting, Carregamento e Binários Stripped: PLT, GOT, Imports, Fixups e Identificação de Funções

> Um programa linkado chama funções que ele não contém. Esta lição lê as tabelas que o link editor escreveu para essas chamadas em três formatos, segue uma chamada até o slot que o carregador preenche e encontra as funções de uma compilação depois que seus nomes se foram.

**Tipo:** Construção
**Linguagens:** Python, TypeScript, C, assembly x86-64 e arm64
**Pré-requisitos:** Phase 13 · 32 (ELF from scratch), 33 (disassembly and control flow), 38 (calling conventions)
**Tempo:** ~160 minutos

## Objetivos de aprendizagem

- Decidir, a partir de um registro de relocação e das tabelas de símbolos, o que o link editor faz com ele: uma distância fixa, uma entrada PLT com um slot GOT ou uma relocação dinâmica.
- Ler a seção dinâmica, a PLT e a GOT de um executável ELF independente de posição (PIE) e seguir uma chamada através delas usando as fórmulas da psABI.
- Ler um objeto COFF (cabeçalho de arquivo de 20 bytes, entradas de seção de 40 bytes, símbolos de 18 bytes, relocações de 10 bytes) e os diretórios de importação, exportação e relocação de base de uma imagem PE32+.
- Decodificar uma cadeia de chained fixups Mach-O palavra por palavra e comparar cada palavra com `dyld_info`.
- Dizer o que `strip` remove e o que sobrevive em cada formato, e executar o programa stripped para provar que ele ainda funciona.
- Recuperar os inícios de função de uma compilação arm64 stripped com `LC_FUNCTION_STARTS`, varreduras de prólogo e alvos de chamada, pontuar cada método contra a tabela de símbolos do gêmeo não-stripped e nomear as funções com uma assinatura no formato FLIRT.

## O problema

Você linkou `main.c` contra `libledger.dylib` e perguntou a um agente qual função `main` chama em `0x1000005a0`. O agente fez disassembly da instrução e leu `bl 0x100000694`. Esse endereço contém doze bytes: `adrp x16`, `ldr x16, [x16, #0x38]`, `br x16`. O agente seguiu o load até `0x100004038`, leu os oito bytes `00 00 00 00 00 00 10 80` e relatou uma chamada através de um ponteiro corrompido para o espaço do kernel.

Em seguida você fez strip da compilação estática do mesmo programa e perguntou quantas funções ele tem. O agente executou `nm`, viu um único nome, `__mh_execute_header`, e respondeu uma.

Ambas as respostas leram o arquivo como se ele fosse o processo em execução. A palavra em `0x100004038` é um chained fixup. O bit 63 diz bind, doze bits dizem onde está o próximo fixup e os bits inferiores dizem qual import vincular. O dyld substitui a palavra pelo endereço de `_puts` antes de `main` executar. O arquivo stripped perdeu sua tabela de símbolos e manteve `LC_FUNCTION_STARTS`, que lista todos os cinco inícios de função em nove bytes.

Esta lição constrói cinco leitores em Python de biblioteca padrão. Um leitor COFF para nossos próprios objetos e um leitor PE32+ para os diretórios de importação, exportação e relocação de base. Um leitor Mach-O para load commands, stubs, a tabela indireta de símbolos, a cadeia de chained fixups e a trie de exportações, conferido palavra por palavra contra `dyld_info`. Um leitor ELF para a seção dinâmica, a PLT e a GOT, além de um planejador que diz o que um link PIE dos nossos objetos criaria. Um localizador de funções para uma compilação stripped com quatro métodos e uma pontuação para cada um. Um construtor de assinaturas no formato FLIRT, com bytes de relocação em wildcard e um CRC16 da cauda.

Apenas Mach-O faz link nesta máquina. Os executáveis arm64 e a dylib foram linkados, stripped e executados. Os objetos ELF e COFF foram compilados aqui com `clang -target`, e não há link editor ELF ou PE instalado, portanto as duas imagens linkadas nesses formatos foram escritas byte a byte a partir das especificações por dois scripts Python na pasta de fixtures. `llvm-objdump` os lê, assim como a sonda de bibliotecas. Eles não foram executados, e o texto informa onde isso importa.

```figure
re-40-call-through-three-formats
```

## O que o link editor faz com uma relocação

A Lição 32 leu registros de relocação e a lição 33 aplicou `S + A - P` a um `lea`. Um registro nomeia um lugar `P`, um tipo, um símbolo `S` e um addend `A`. A Tabela 4.9 da psABI x86-64 dá uma fórmula por tipo, com `L` para o lugar da entrada PLT do símbolo, `G` para seu deslocamento na GOT, `GOT` para o endereço da GOT e `B` para a base de carga da imagem. Três resultados cobrem nossos objetos.

O link editor grava o valor no campo e o registro desaparece. `R_X86_64_PC32` contra um símbolo definido nas entradas é esse caso. A distância entre dois bytes de uma mesma imagem nunca muda, qualquer que seja o endereço de carga.

O link editor cria uma entrada PLT e um slot GOT. `R_X86_64_PLT32` contra uma função indefinida é esse caso. A chamada recebe `L + A - P`, a distância até a entrada. A entrada salta através do slot. Um registro `R_X86_64_JUMP_SLOT` em `.rela.plt` diz ao linker dinâmico para preencher o slot.

O link editor mantém uma relocação para o carregador. `R_X86_64_64` é um endereço absoluto de oito bytes, e um executável independente de posição não conhece seu endereço até ser carregado. O registro vira `R_X86_64_RELATIVE` com fórmula `B + A` em `.rela.dyn`.

`main-x86_64-O1.o` tem 18 registros: 14 em `.text`, 2 em `.data.rel.ro` e 2 em `.rodata`. `plan_dynamic_link()` em `code/main.py` aplica as três regras a eles junto com `ledger-x86_64-O1.o`:

| Registro | Contagem | Decisão | Por quê |
|---|---|---|---|
| `R_X86_64_PC32` para `.rodata`, `.L.str`, `fns`, a tabela em `.rodata` | 16 | no lugar | o símbolo está definido nas entradas |
| `R_X86_64_PLT32` para `percent_change`, `grade`, `total`, `grade_label` | 4 | direto, sem PLT | definido em `ledger-x86_64-O1.o`, então o link editor reduz PLT32 para PC32 |
| `R_X86_64_PLT32` para `puts` duas vezes e `printf` duas vezes | 4 | entrada PLT e slot GOT | indefinido, fornecido por uma biblioteca compartilhada |
| `R_X86_64_64` para `grade` em `fns[]` | 2 | `R_X86_64_RELATIVE` | um campo absoluto em um PIE |

Dois imports dão uma `.plt` de 48 bytes (PLT0 mais duas entradas de 16), uma `.got.plt` de 40 bytes (três slots reservados mais dois) e uma `.rela.plt` de 48 bytes. Os dois registros relativos dão uma `.rela.dyn` de 48 bytes. Esses números vêm da especificação aplicada aos nossos registros. O `tiny-dyn-x86_64` construído à mão implementa a parte de PLT desse plano para os mesmos dois imports, e seus tamanhos batem com o plano.

O compilador escreve `PLT32` em toda chamada, definida ou indefinida, desde o binutils 2.31 (H.J. Lu, 2018-02-13) e LLVM 7.0.0 (D43383, 2018-02-20). O link editor decide. Um `PLT32` em um objeto portanto diz "uma chamada", e não diz nada sobre a existência ou não de uma entrada PLT. Mais dois tipos aparecem em outras compilações. `R_X86_64_GOTPCRELX` e `R_X86_64_REX_GOTPCRELX` (`G + GOT + A - P`) pedem um slot GOT sem PLT, que `-fno-plt` produz e que o link editor pode relaxar para um `lea` ou `call` direto quando o símbolo é local (Apêndice B da psABI). `R_X86_64_32` e `R_X86_64_32S` não comportam um endereço em um PIE e o link falha. Nenhum dos dois tipos ocorre nos nossos dois objetos.

## A seção dinâmica, a PLT e a GOT

O capítulo 5 da gABI diz que um executável que participa de linkedição dinâmica tem um cabeçalho de programa `PT_INTERP`, que deve preceder qualquer segmento carregável, e um `PT_DYNAMIC`, que cobre a seção `.dynamic`. A seção é um array de pares `Elf64_Dyn`, uma tag com sinal e um valor, terminado por `DT_NULL`.

`tiny-dyn-x86_64` tem 5.184 bytes escritos por `build_tiny_dyn_elf.py` a partir da gABI e da psABI. Sua seção dinâmica contém doze pares em `0x1000`:

| Tag | Número | Valor | Significado |
|---|---|---|---|
| `DT_NEEDED` | 1 | `libc.so.6` | um deslocamento na tabela de strings, `0xb`, a biblioteca a carregar |
| `DT_HASH` | 4 | `0x1a0` | a tabela hash SysV |
| `DT_STRTAB` | 5 | `0x188` | `.dynstr` |
| `DT_SYMTAB` | 6 | `0x140` | `.dynsym`, 24 bytes por entrada |
| `DT_STRSZ` | 10 | `0x15` | 21 bytes de strings |
| `DT_SYMENT` | 11 | `0x18` | 24 |
| `DT_PLTGOT` | 3 | `0x10c0` | `.got.plt` |
| `DT_PLTRELSZ` | 2 | `0x30` | dois registros de 24 bytes |
| `DT_PLTREL` | 20 | 7 | os registros são `DT_RELA` |
| `DT_JMPREL` | 23 | `0x1b8` | `.rela.plt` |
| `DT_FLAGS_1` | `0x6ffffffb` | `0x08000000` | `DF_1_PIE`, uma tag GNU |
| `DT_NULL` | 0 | 0 | fim |

A gABI explica por que `DT_JMPREL` é separada: ela "contém o endereço das entradas de relocação associadas exclusivamente à procedure linkage table. Separar essas entradas de relocação permite que o linker dinâmico as ignore durante a inicialização do processo, se o lazy binding estiver habilitado." `DF_BIND_NOW` em `DT_FLAGS`, `DF_1_NOW` em `DT_FLAGS_1` ou `LD_BIND_NOW` no ambiente desligam o lazy binding e o linker dinâmico as processa na inicialização.

### PLT0 e a entrada para puts

A seção 5.2 da psABI mostra os dois formatos na Figura 5.2. Aqui estão os bytes do nosso arquivo:

```text
     1f0: ff 35 d2 0e 00 00    pushq  0xed2(%rip)      # 0x10c8 = GOT+8
     1f6: ff 25 d4 0e 00 00    jmpq   *0xed4(%rip)     # 0x10d0 = GOT+16
     1fc: 0f 1f 40 00          nopl   (%rax)

     200: ff 25 d2 0e 00 00    jmpq   *0xed2(%rip)     # 0x10d8 = GOT+24, o slot de puts
     206: 68 00 00 00 00       pushq  $0x0             # índice 0 em DT_JMPREL
     20b: e9 e0 ff ff ff       jmp    0x1f0            # PLT0
```

Faça a aritmética uma vez. O deslocamento relativo a RIP é relativo à próxima instrução. `0x1f6 + 0xed2 = 0x10c8`, que é `.got.plt + 8`. `0x1fc + 0xed4 = 0x10d0`, que é `.got.plt + 16`. `0x206 + 0xed2 = 0x10d8`, o quarto slot. `0x210 - 0x20 = 0x1f0`, PLT0. Toda entrada tem 16 bytes, então a entrada para `exit` começa em `0x210`, empilha `$0x1` e lê `0x10e0`.

A GOT reserva três slots. psABI 5.2: a entrada zero guarda o endereço de `_DYNAMIC`, e "as entradas um e dois na global offset table também são reservadas". Nossa `.got.plt` lê `0x1000, 0, 0, 0x206, 0x216`. A glibc preenche o slot um com seu `struct link_map` e o slot dois com `_dl_runtime_resolve` quando carrega o arquivo. O slot três guarda `0x206` no arquivo, que é o `pushq` dentro de `puts@plt`. psABI: o slot "inicialmente ... guarda o endereço da instrução pushq seguinte".

Portanto a primeira chamada executa `call 0x200`, `jmpq *0x10d8` cai em `pushq $0`, `jmp 0x1f0` empilha GOT+8 e salta através de GOT+16 para o resolvedor, que lê o registro 0 de `DT_JMPREL`, `R_X86_64_JUMP_SLOT puts`, procura `puts` em `libc.so.6`, grava seu endereço em `0x10d8` e salta para lá. A segunda chamada executa `call`, `jmpq *0x10d8`, e chega direto. Drepper escreve que "a sobrecarga para todas as chamadas exceto a primeira é, portanto, 'apenas' um salto indireto". A nota de rodapé da psABI sobre `%r11` explica uma escolha de registrador da lição 38: ele é um registrador temporário (scratch) para que "código na PLT não precise salvar nenhum registrador na pilha".

O ponto de chamada em `.text` lê `e8 d4 ff ff ff` em `0x227`, e `0x22c - 0x2c = 0x200`. `llvm-objdump` imprime `callq 0x200 <puts@plt>` para ele e nomeia a entrada a partir do registro `.rela.plt`, que é como `plt_entries()` também a nomeia.

### O que o arquivo não tem

O arquivo não tem `PT_GNU_RELRO`. Jakub Jelinek propôs RELRO na lista do binutils em 2004-01-06: mover as seções escritas apenas durante a relocação para o início do segmento gravável, de modo que o linker dinâmico possa marcá-las como somente leitura com `mprotect` depois. O script padrão do GNU ld coloca `.init_array`, `.fini_array`, `.data.rel.ro`, `.dynamic` e `.got` lá dentro, e mantém apenas os três slots reservados de `.got.plt` dentro, 24 bytes, porque os outros slots são escritos de forma preguiçosa (lazy). Isso é RELRO parcial. `-z now` define `DF_BIND_NOW` e move toda a `.got.plt` para dentro, RELRO completo, porque nada é escrito após a inicialização. O `_dl_protect_relro` da glibc chama `mprotect(start, end - start, PROT_READ)` no intervalo alinhado à página. `-fno-plt` vai um passo além no lado do compilador: chamadas passam por `jmpq *name@GOTPCREL(%rip)`, lazy binding é impossível e o manual do GCC diz que "todos os símbolos externos são resolvidos em tempo de carga".

O arquivo também não tem seções de versão. Um link real contra `libc.so.6` adiciona `.gnu.version`, um `Elfxx_Half` por entrada de `.dynsym`, e `.gnu.version_r`, um `Verneed` para cada biblioteca com registros `Vernaux` para cada nome de versão. `printf@GLIBC_2.2.5` significa: a entrada de `printf` em `.gnu.version` guarda um índice, o `Vernaux` cujo `vna_other` é igual a esse índice tem `vna_name` "GLIBC_2.2.5", sob o `Verneed` cujo `vn_file` é "libc.so.6". O índice 0 é local, 1 é global e o bit 15 (`VERSYM_HIDDEN`, `0x8000`) oculta uma versão do link editor.

A tabela hash é uma `DT_HASH` SysV com um bucket e uma cadeia de três entradas, 24 bytes. O linker dinâmico precisa de `DT_HASH` ou `DT_GNU_HASH` para procurar símbolos no arquivo. Este arquivo não exporta nada e não foi executado aqui, portanto não foi verificado se a glibc aceita uma tabela de um único bucket.

### .dynsym, .symtab e strip

A gABI torna `.dynsym` e `.dynstr` seções alocadas e `.symtab` e `.strtab` seções não alocadas. O linker dinâmico lê o primeiro par e nunca o segundo. Drepper: "A tabela de símbolos normal não é usada em tempo de execução e, portanto, não é necessário removê-la de um binário. Ela não tem impacto no desempenho."

GNU `strip --strip-all` remove `.symtab`, `.strtab`, `.debug_*` e `.comment`. Toda seção alocada permanece: `.interp`, `.dynsym`, `.dynstr`, `.gnu.hash`, `.gnu.version*`, `.rela.dyn`, `.rela.plt`, `.plt`, `.text`, `.rodata`, `.eh_frame`, `.init_array`, `.dynamic`, `.got`, `.got.plt`, `.data`, `.bss` e as notas. Cabeçalhos de seção permanecem a menos que você adicione `--strip-section-headers` (binutils 2.41) ou execute `llvm-strip --strip-sections`. `--strip-debug` mantém os símbolos. `--only-keep-debug` grava o arquivo de debug que `--add-gnu-debuglink` nomeia a partir do arquivo stripped, com um CRC32 em `.gnu_debuglink`, e `ld --build-id` grava `.note.gnu.build-id` para que um depurador possa parear os dois.

## O objeto COFF

`clang -target x86_64-pc-windows-msvc -O1 -fno-asynchronous-unwind-tables -c` produziu `main-x86_64.obj` e `ledger-x86_64.obj`. A página do formato PE define o objeto: um cabeçalho de arquivo de 20 bytes, sem cabeçalho opcional, uma tabela de seções de entradas de 40 bytes, uma tabela de símbolos de registros de 18 bytes e registros de relocação de 10 bytes por seção.

`CoffObject` em `code/main.py` lê todos os quatro. O cabeçalho de arquivo diz máquina `0x8664`, 10 seções, 37 registros de símbolo, `SizeOfOptionalHeader` 0. A tabela de seções nomeia `.text`, `.data`, `.bss`, seis seções chamadas `.rdata` e `/16`. Um nome que começa com `/` é um deslocamento decimal na tabela de strings, que começa com seu próprio tamanho de quatro bytes; `/16` resolve para `.llvm_addrsig`, que é o nome que `llvm-objdump -h` imprime.

Os 37 registros incluem registros auxiliares. Um símbolo de seção (classe de armazenamento 3) carrega um que guarda o comprimento da seção, a contagem de relocações, um checksum e uma seleção COMDAT. Cinco das seções `.rdata` têm seleção 2, "any", e guardam um literal de string cada sob um nome mangled do MSVC: `??_C@_04JDDJEAHN@even?$AA@` é a string "even". O link editor mantém uma cópia de cada. O último registro é `.file` com o registro auxiliar "main.c". `llvm-objdump -t` imprime estes como `[ 0]`, `AUX scnlen ...`, `[ 2]`, e assim por diante, pulando os índices auxiliares, e o teste compara nossos pares de índice e nome com esse texto.

As relocações: 14 `IMAGE_REL_AMD64_REL32` em `.text` e 4 `IMAGE_REL_AMD64_ADDR64` em `.rdata`. `REL32` é "o endereço relativo de 32 bits a partir do byte seguinte à relocação". Isso é `R_X86_64_PC32` com o `-4` embutido: o registro ELF carrega addend `-4` porque o registro tem um campo de addend, e o registro COFF não tem nenhum. `ledger-x86_64.obj` tem três `REL32` em `0x36`, `0x84` e `0x93`, e `ledger-x86_64-O1.o` da lição 32 tem seus três `R_X86_64_PC32` nos mesmos três deslocamentos. O código é o mesmo, e os formatos diferem apenas em onde o quatro é escrito. `ADDR64` é um endereço absoluto de oito bytes, a tabela `labels` de ponteiros de string, e vira uma relocação de base na imagem, assim como `R_X86_64_64` vira `R_X86_64_RELATIVE`.

| | ELF `Elf64_Rela` | Relocação COFF | Mach-O `relocation_info` |
|---|---|---|---|
| tamanho do registro | 24 bytes | 10 bytes | 8 bytes |
| campos | offset, tipo e símbolo em `r_info`, addend | offset, índice do símbolo, tipo | endereço, depois uma palavra de 32 bits com symbolnum:24, pcrel:1, length:2, extern:1, type:4 |
| addend | explícito | nenhum, vive no campo | nenhum, ou um registro `ARM64_RELOC_ADDEND` antes do real |
| a chamada para `puts` | `R_X86_64_PLT32 puts-0x4` | `IMAGE_REL_AMD64_REL32 puts` | `ARM64_RELOC_BRANCH26 _puts` |

## A imagem PE: imports, exports e relocações de base

`tiny-x86_64.exe` tem 2.560 bytes escritos por `build_tiny_pe.py`. Ele tem o mesmo trabalho que o tiny ELF: chamar `puts` e `exit` de `msvcrt.dll`. Ele também exporta um nome e carrega uma relocação de base, de modo que os três diretórios de que esta lição precisa estão todos presentes. `pefile` 2024.8.26 e `llvm-objdump -p` leem ambos o arquivo, e ambas as capturas são fixtures.

Percorra os cabeçalhos. O stub MS-DOS começa com `MZ` e no deslocamento `0x3c` guarda `e_lfanew`, `0x40`. Em `0x40` está a assinatura `PE\0\0`. Em seguida o cabeçalho de arquivo COFF: máquina `0x8664`, 4 seções, `SizeOfOptionalHeader` 240, características `0x22` (imagem executável, large address aware). O cabeçalho opcional começa com o campo `Magic`, `0x20b`, que significa PE32+. `AddressOfEntryPoint` é `0x1000`, `ImageBase` é `0x140000000`, `SectionAlignment` `0x1000`, `FileAlignment` `0x200`, `SizeOfImage` `0x5000`, `Subsystem` 3 (console). `DllCharacteristics` `0x8160` decodifica para `HIGH_ENTROPY_VA 0x0020`, `DYNAMIC_BASE 0x0040`, `NX_COMPAT 0x0100` e `TERMINAL_SERVER_AWARE 0x8000`. Em seguida 16 diretórios de dados com RVA e tamanho. Quatro estão definidos: Export em `0x2080` tamanho `0x4d`, Import em `0x2000` tamanho `0x28`, Base Relocation em `0x4000` tamanho `0xc`, IAT em `0x2040` tamanho `0x18`.

Endereços em uma imagem são RVAs, deslocamentos a partir da base de carga. A tabela de seções os mapeia para deslocamentos de arquivo: `.text` RVA `0x1000` no arquivo `0x200`, `.rdata` RVA `0x2000` em `0x400`, `.data` RVA `0x3000` em `0x600`, `.reloc` RVA `0x4000` em `0x800`. `PeImage.rva_to_offset()` é essa tabela.

### O diretório de importação

No RVA `0x2000` fica um array de descritores de importação de 20 bytes terminado por um descritor zerado. O nosso tem um: Import Lookup Table `0x2028`, timestamp 0, forwarder chain 0, name `0x2068`, Import Address Table `0x2040`. O RVA de nome aponta para "msvcrt.dll". A tabela de lookup guarda entradas de 64 bits terminadas por zero. Bit 63 ligado significa importar por ordinal, com o ordinal nos bits 15 a 0. Bit 63 desligado significa que os bits 30 a 0 são o RVA de uma entrada hint/name: um hint de 16 bits, "um índice na tabela de ponteiros de nomes exportados", depois o nome ASCII. Os nossos são `0x2058` (hint 0, "puts") e `0x2060` (hint 0, "exit").

A especificação diz que a IAT é "idêntica ao conteúdo da import lookup table até que a imagem seja vinculada (bound)". Nossa IAT em `0x2040` guarda os mesmos dois RVAs, e o teste verifica que os 24 bytes em `0x2028` são iguais aos 24 bytes em `0x2040`. "Durante o binding, as entradas na import address table são sobrescritas com os endereços de 32 bits (para PE32) ou 64 bits (para PE32+) dos símbolos que estão sendo importados." O carregador do Windows faz isso antes do ponto de entrada rodar. Não há lazy binding e não há stub. O código alcança o slot diretamente:

```text
    100b: ff 15 2f 10 00 00    call qword ptr [rip + 0x102f]   # 0x1011 + 0x102f = 0x2040, o slot IAT de puts
    1013: ff 15 2f 10 00 00    call qword ptr [rip + 0x102f]   # 0x1019 + 0x102f = 0x2048, o slot IAT de exit
```

`FF /2` é a chamada indireta near. As duas instruções têm os mesmos bytes porque cada uma fica oito bytes após a outra e lê um slot oito bytes após o outro. `iat_calls()` varre a seção de código por `ff 15`, soma seis e o deslocamento e nomeia o slot a partir do diretório de importação.

### O diretório de exportação

No RVA `0x2080` fica a tabela de diretório de exportação de 40 bytes: flags, timestamp, versão, um RVA de nome apontando para "tiny-x86_64.exe", ordinal base 1, 1 entrada na tabela de endereços, 1 ponteiro de nome. Três tabelas seguem. A Export Address Table em `0x20a8` guarda um RVA, `0x1000`. A Export Name Pointer Table em `0x20ac` guarda um RVA para a string "tiny_entry". A Export Ordinal Table em `0x20b0` guarda um índice de 16 bits sem viés, 0. O nome `k` mapeia para a entrada de endereço `ordinals[k]`, e o ordinal exportado é `ordinals[k] + ordinal base`. A especificação acrescenta uma regra que não usamos: uma entrada de endereço que aponta para dentro da seção de exportação é uma string forwarder como `MYDLL.expfunc`, e a tabela de ponteiros de nomes é "ordenada lexicograficamente para permitir buscas binárias".

### Relocações de base

`.reloc` guarda blocos. Cada bloco começa com um RVA de página e um tamanho de bloco, depois entradas de 16 bits com o tipo nos quatro bits superiores e um deslocamento de página nos doze inferiores. Nosso único bloco: página `0x3000`, tamanho 12, entrada `0xa000`, tipo 10, `IMAGE_REL_BASED_DIR64`, deslocamento 0, e uma entrada de preenchimento do tipo 0, `IMAGE_REL_BASED_ABSOLUTE`. Os oito bytes no RVA `0x3000` guardam `0x1400020d0`, a base da imagem mais o RVA da string "linked by hand". Se o carregador colocar a imagem em qualquer outro lugar, ele soma a diferença a esse campo. A especificação: "Arquivos de imagem não contêm relocações COFF ... Uma imagem contém informações de relocação na forma de relocações de base na seção .reloc (a menos que a imagem tenha o atributo IMAGE_FILE_RELOCS_STRIPPED)." `/DYNAMICBASE` fica ligado por padrão no `link.exe` atual, portanto imagens carregam `.reloc` e `DYNAMIC_BASE`.

Uma imagem PE não tem tabela de símbolos para fazer strip. O `PointerToSymbolTable` do cabeçalho de arquivo "deve ser zero para uma imagem porque informações de depuração COFF estão obsoletas", e os nomes vivem em um PDB separado. O que sobrevive em toda imagem é o diretório de importação, o diretório de exportação e, para código de 64 bits, `.pdata`, cujas entradas `RUNTIME_FUNCTION` nomeiam o início e o fim de toda função que aloca pilha ou chama outra função. Funções folha ficam ausentes dela.

## A imagem Mach-O: Load Commands, Stubs e a Tabela Indireta de Símbolos

`ledger_main` é o executável arm64 linkado. `otool -h` imprime 19 load commands e flags `0x00200085`. `MH_NOUNDEFS 0x1`, `MH_DYLDLINK 0x4`, `MH_TWOLEVEL 0x80` e `MH_PIE 0x200000` somam esse valor. Os 19 comandos são quatro `LC_SEGMENT_64` (`__PAGEZERO`, `__TEXT`, `__DATA_CONST`, `__LINKEDIT`), dois `LC_LOAD_DYLIB` (`@rpath/libledger.dylib` depois `/usr/lib/libSystem.B.dylib`), e um de cada de `LC_DYLD_CHAINED_FIXUPS`, `LC_DYLD_EXPORTS_TRIE`, `LC_SYMTAB`, `LC_DYSYMTAB`, `LC_LOAD_DYLINKER`, `LC_UUID`, `LC_BUILD_VERSION`, `LC_SOURCE_VERSION`, `LC_MAIN`, `LC_RPATH`, `LC_FUNCTION_STARTS`, `LC_DATA_IN_CODE` e `LC_CODE_SIGNATURE`. `MachoFile.command_names()` retorna a mesma lista na mesma ordem que `otool -l`.

`__TEXT` começa em `0x100000000`. `__text` tem 256 bytes em `0x100000558`, `main` e nada mais, porque as quatro funções de ledger vivem na dylib. `__stubs` tem 84 bytes em `0x100000658`, sete stubs de doze bytes. `__DATA_CONST` começa em `0x100004000` com `__got`, 64 bytes, oito slots de ponteiro de seção tipo `S_NON_LAZY_SYMBOL_POINTERS`, e `__const`, 32 bytes, as tabelas `fns[]` e `names[]` de `main.c`.

### Um stub, à mão

O stub para `_puts` fica em `0x100000694`:

```text
    30 00 00 90    adrp x16, 0x100004000
    10 1e 40 f9    ldr  x16, [x16, #0x38]
    00 02 1f d6    br   x16
```

`0x90000030` é `adrp`. O registrador são os cinco bits inferiores, 16. `immlo` são os bits 30 a 29, 0. `immhi` são os bits 23 a 5, 1. O valor é `immhi << 2 | immlo = 4`, em páginas de 4.096 bytes, portanto a página alvo é a página da instrução, `0x100000000`, mais `0x4000`. `0xf9401e10` é `ldr` com um deslocamento de 12 bits sem sinal escalado por 8: os bits 21 a 10 são 7, vezes 8 é `0x38`, então o load lê `0x100004038`. `0xd61f0200` é `br x16`. O stub arm64 no código-fonte do ld64 é exatamente esse `StubAtom` de três instruções.

Qual nome pertence ao slot vem da tabela indireta de símbolos. `LC_DYSYMTAB` aponta para 15 índices na tabela de símbolos. Uma seção de stubs diz em `reserved1` onde começa sua sequência de índices e em `reserved2` qual o tamanho de cada stub (12). Uma seção de ponteiros usa `reserved1` e oito bytes por slot. `__stubs` começa no índice 0 e `__got` no índice 7, portanto o stub 5 mapeia para a entrada 10 da tabela de símbolos, `_puts`, e o slot 7 de `__got` mapeia para a mesma entrada. `otool -Iv` imprime ambas as sequências, e `indirect_table()` reproduz cada linha.

### Namespace em dois níveis

`nm -m` imprime `(undefined) external _puts (from libSystem)` e `(undefined) external _grade (from libledger)`. A biblioteca vem do próprio registro de símbolo. `nlist.h` define `GET_LIBRARY_ORDINAL(n_desc)` como os bits 15 a 8 de `n_desc`, 1 para o primeiro `LC_LOAD_DYLIB`, 2 para o segundo, `0xfe` para busca dinâmica, `0xff` para o executável. `ld(1)`: "Com -two_levelnamespace (o padrão), o linker só procura símbolos nas dylibs da linha de comando e registra em qual dylib eles foram encontrados." `nm_lines()` renderiza os doze registros a partir de `n_type`, `n_sect`, `n_desc` e `n_value`, e o teste compara sua saída linha por linha com o `nm -m` capturado. Relinke com `-Wl,-flat_namespace` e leia `otool -h` para ver o bit `MH_TWOLEVEL` desaparecer.

## Chained Fixups, byte a byte

`LC_DYLD_CHAINED_FIXUPS` é um `linkedit_data_command`: `dataoff 0x8000`, `datasize 208`. Os 208 bytes seguem `fixup-chains.h`.

O cabeçalho tem sete campos de 32 bits: `fixups_version 0`, `starts_offset 32`, `imports_offset 80`, `symbols_offset 112`, `imports_count 8`, `imports_format 1` (`DYLD_CHAINED_IMPORT`), `symbols_format 0` (sem compressão). `llvm-objdump --macho --chained-fixups` imprime esses sete valores e o teste os compara.

No deslocamento 32, `dyld_chained_starts_in_image`: `seg_count 4` e quatro deslocamentos, um por segmento, zero para segmentos sem fixups. Apenas `__DATA_CONST` tem um. Seu `dyld_chained_starts_in_segment` lê `size 24`, `page_size 0x4000`, `pointer_format 6` (`DYLD_CHAINED_PTR_64_OFFSET`, "o alvo é deslocamento de VM"), `segment_offset 0x4000`, `max_valid_pointer 0`, `page_count 1` e um `page_start` igual a 0. `DYLD_CHAINED_PTR_START_NONE`, `0xffff`, significaria uma página sem fixups.

A cadeia começa no deslocamento de arquivo `0x4000 + 0`. Cada palavra de 64 bits carrega duas coisas: o que escrever ali e onde está a próxima palavra.

```text
  dyld_chained_ptr_64_bind    ordinal:24  addend:8  reserved:19  next:12  bind:1 = 1
  dyld_chained_ptr_64_rebase  target:36   high8:8   reserved:7   next:12  bind:1 = 0
```

Leia a primeira palavra, `0x8010000000000000`. O bit 63 está ligado, um bind. `next` são os bits 62 a 51, `0x002`, em unidades de 4 bytes, portanto o próximo fixup está 8 bytes adiante. O ordinal é 0. Leia a décima segunda palavra em `0x4058`, `0x00000000000006db`. Bit 63 desligado, um rebase. `next` é 0, o fim da cadeia. O alvo é `0x6db`, um deslocamento de VM, e a base da imagem `0x100000000` o torna `0x1000006db`, a string "odd" em `__cstring`. A palavra antes dela, `0x00100000000006d6`, faz rebase de `names[0]` para "even".

A caminhada visita doze palavras: oito binds em `__got` com ordinais 0 a 7, dois binds em `__const` com ordinal 0 (ambas as entradas de `fns[]` apontam para `_grade`) e os dois rebases de `names[]`. `chained_fixups()` retorna-as com seus deslocamentos de arquivo e palavras brutas, e o teste compara os doze pares `(offset, raw)` com `dyld_info -fixup_chain_details`, que imprime `raw: 0x8010000000000000 bind: (next: 002, bindOrdinal: 0x000000)` para a primeira.

A tabela de imports no deslocamento 80 tem oito entradas de 32 bits: `lib_ordinal:8`, `weak_import:1`, `name_offset:23`, com nomes no deslocamento 112. Os ordinais 0 a 3 são `_grade`, `_grade_label`, `_percent_change`, `_total` da biblioteca 1, e 4 a 7 são `___stack_chk_fail`, `___stack_chk_guard`, `_printf`, `_puts` da biblioteca 2. `fixup_rows()` junta as duas tabelas nas linhas que `dyld_info -fixups` imprime, como `__DATA_CONST __got 0x100004038 bind libSystem/_puts`, e o teste compara todas as doze.

Portanto o "ponteiro corrompido" em `0x100004038` é o import 7. O dyld percorre essa cadeia uma vez, na carga, e grava o endereço de `_puts` no slot. A sessão da Apple na WWDC22 colocou assim: "na posição do ponteiro de 64 bits em DATA, alguns dos bits contêm o deslocamento para a próxima localização de fixup. Também empacotado ali há um bit que diz se o fixup é um bind ou um rebase." O Xcode 13 tornou o formato o padrão para um alvo de implantação macOS 12 ou iOS 15, e o Xcode 13.3 o estendeu para macOS 11 e iOS 13.4. Não há lazy binding nesse formato. Todo slot é vinculado antes de `main` executar.

### O layout que ele substituiu

`ledger_main_nochain` é o mesmo link com `-Wl,-no_fixup_chains`. Ele tem `LC_DYLD_INFO_ONLY` em vez disso, com quatro tabelas codificadas em bytes: rebase 8 bytes, bind 72, lazy bind 120, export 64. Ele também tem três seções que o arquivo encadeado não tem: `__TEXT,__stub_helper` (108 bytes), uma `__got` de apenas 16 bytes guardando `___stack_chk_guard` e `dyld_stub_binder` e `__DATA,__la_symbol_ptr` (56 bytes, sete slots). `dyld_info -fixups` lista sete linhas `lazy-bind` e sete rebases que apontam cada slot preguiçoso para seu próprio trampolim em `__stub_helper`. O trampolim empilha um índice e salta para `dyld_stub_binder`, que resolve o nome e grava o slot. Essa é a PLT e a GOT da seção anterior em formatos Mach-O: `__la_symbol_ptr` é `.got.plt`, `__stub_helper` é PLT0 e o `pushq $index` e `dyld_stub_binder` é `_dl_runtime_resolve`. `code/main.py` relata os deslocamentos e seções desse arquivo e não decodifica os opcodes de bind; o laboratório prático pede isso.

### A trie de exportações

`LC_DYLD_EXPORTS_TRIE` é uma árvore de prefixos. Cada nó é um tamanho terminal uleb128, depois, se for não nulo, flags uleb128 e um deslocamento uleb128, depois um byte de contagem de filhos e, para cada filho, uma aresta de string e um deslocamento de nó uleb128. `exports_trie()` a percorre. Em `libledger.dylib` ela retorna `_percent_change 0x410`, `_grade 0x428`, `_total 0x464`, `_grade_label 0x498`, os quatro deslocamentos que `dyld_info -exports` imprime. No executável ela retorna `__mh_execute_header`, `_fns` e `_main`.

## O que strip deixa

O `strip(1)` da Apple diz que sem opções em um executável linkado dinamicamente ele se comporta como `-u -r`: salva símbolos indefinidos e símbolos referenciados dinamicamente. `-x` remove símbolos locais. `-N` remove toda a tabela de símbolos e a tabela de strings. "Para bibliotecas compartilhadas dinâmicas, o nível máximo de stripping é geralmente -x", porque "apenas símbolos globais são usados pelo processo de linkedição dinâmica".

Observado nas nossas fixtures. `strip ledger_main` levou `LC_SYMTAB` de 12 para 10 registros e removeu `_main`, `_fns` e `_names`. Os oito imports indefinidos permanecem, porque o dyld precisa dos nomes deles para fazer bind, e `__mh_execute_header` permanece porque é `REFERENCED_DYNAMICALLY`. O décimo registro é um stab do tipo `N_OPT` chamado `radr://5614542`, que as ferramentas da Apple gravam para que a tabela nunca fique vazia; `nm` não o imprime. O programa stripped imprime as mesmas três linhas que o original e sai com 0. `LC_FUNCTION_STARTS` ainda tem um início, `main`.

`strip libledger.dylib` sem opções foi além do `-x` usual da página de manual: `LC_SYMTAB` tem 0 registros e `nm` imprime "no symbols". A trie de exportações ainda lista as quatro funções nos mesmos deslocamentos, porque o dyld faz bind pela trie e nunca por `LC_SYMTAB`. `LC_FUNCTION_STARTS` ainda lista quatro inícios. O Lab C linka um `main.c` novo contra a dylib stripped para mostrar que o link editor também é atendido pela trie.

| O quê | ELF após `--strip-all` | Imagem PE | Mach-O após `strip` |
|---|---|---|---|
| tabela de símbolos estática | sumiu | nunca presente em uma imagem | nomes locais e definidos sumiram, imports indefinidos ficam |
| nomes que o carregador vincula | `.dynsym` e `.dynstr` ficam | diretório de importação fica | imports ficam em `LC_SYMTAB` e na tabela de imports encadeados |
| nomes exportados | `.dynsym` fica | diretório de exportação fica | trie de exportações fica |
| inícios de função | FDEs de `.eh_frame`, a menos que compilado sem unwind tables | `.pdata` para funções não folha | `LC_FUNCTION_STARTS` fica |
| informação de debug | `.debug_*` sumiu | no PDB, nunca na imagem | no dSYM, nunca na imagem |
| cabeçalhos de seção ou load command | ficam a menos que `--strip-section-headers` | ficam | ficam |

## Encontrando funções sem símbolos

`static-arm64-O2` linka `main-arm64-O2.o` e `ledger-arm64-O2.o` em um executável com cinco funções em `__text`. `nm -n` do arquivo não-stripped é a verdade de referência (ground truth): `_main` em `0x100000500` (244 bytes), `_percent_change` em `0x1000005f4` (24), `_grade` em `0x10000060c` (60), `_total` em `0x100000648` (248), `_grade_label` em `0x100000740` (72). `static-arm64-O2.stripped` não tem nenhum símbolo `N_SECT` dentro de `__text`. `FunctionFinder` executa quatro métodos nele e `score()` compara cada lista com a verdade.

### LC_FUNCTION_STARTS

O comando aponta para nove bytes em `__LINKEDIT`: `80 0a f4 01 18 3c f8 01 00`. O formato são deltas uleb128, o primeiro a partir do endereço de `__TEXT`. `80 0a` é `0x500`, então o primeiro início é `0x100000500`. `f4 01` é `0xf4`, então `0x1000005f4`. `18` dá `0x10000060c`, `3c` dá `0x100000648`, `f8 01` dá `0x100000740` e `00` encerra a lista. Cinco de cinco, sem falsos positivos, em `-O0` e em `-O2`. O link editor grava essa tabela para o unwinder e para o relatório de crash, e `strip` não toca nela. O Ghidra a lê no analisador "Mach-O Function Starts", `dyld_info -function_starts` a imprime e o LIEF a expõe como `function_starts`.

### Varreduras de prólogo

Os padrões de início AARCH64 do Ghidra começam com `fd 7b bf a9`, que é `stp x29, x30, [sp, #-0x10]!`. Nos nossos arquivos ele encontra 0 de 5 em ambos os níveis. O clang emite `sub sp, sp, #N` primeiro e depois `stp x29, x30, [sp, #M]` com deslocamento positivo, portanto a forma pré-indexada nunca ocorre. Uma máscara para `sub sp, sp, #imm`, `(word & 0xff0003ff) == 0xd10003ff`, encontra 5 de 5 em `-O0`, onde toda função tem um frame, e 1 de 5 em `-O2`, onde `percent_change`, `grade`, `total` e `grade_label` são funções folha sem frame algum. `percent_change` começa com `cbz w0, ...`. Uma varredura de prólogo relata o que o compilador escolheu emitir, e a lição 38 mostrou com que frequência isso é nada.

Nenhuma varredura produziu falso positivo aqui, porque o programa é pequeno. Padrões de um byte como o `55` de `push rbp` em x86-64 aparecem dentro de outras instruções, razão pela qual os arquivos de padrão x86-64 do Ghidra pareiam um pós-padrão como `55 48 89 e5` com um pré-padrão como `ret` ou `nop` que precisa encerrar a função anterior.

### Alvos de chamada

Todo `bl` em `__text` nomeia um início de função, porque um `bl` para o meio de uma função é algo que um compilador não emite para C. A codificação é `0x94000000` com um deslocamento de palavra com sinal de 26 bits. O `bl` em `0x1000005a0` lê `3d 00 00 94`: `0x3d` é 61, vezes 4 é `0xf4`, portanto o alvo é `0x100000694`. Em `ledger_main` esse é o stub de `_puts`. Na compilação estática, `call_targets()` coleta os alvos dentro de `__text`, descarta os que caem em `__stubs` e adiciona a entrada de `LC_MAIN`, porque nada chama `main`. Cinco de cinco em ambos os níveis. O Nucleus (Andriesse, Slowinska, Bos, 2017) constrói sua detecção de funções sobre essa ideia para código gerado por compilador, e Andriesse e outros mediram em 2016 que fronteiras de funções são a parte difícil do disassembly, mais difíceis do que fronteiras de instruções.

## Uma assinatura no formato FLIRT

A Hex-Rays descreve o FLIRT em sua documentação: um padrão são "os primeiros 32 bytes de uma função onde todos os bytes variantes estão marcados", os bytes variantes vêm de fixups e referências externas, padrões vivem em uma árvore e além do padrão "calculamos o CRC16 dos bytes começando na posição 33 até o primeiro byte variante" e guardamos esse comprimento. Duas funções com o mesmo padrão e CRC são diferenciadas por um byte de cauda em uma posição onde diferem, depois pelos nomes que referenciam. Uma colisão que nada separa é "resolvida por inteligência natural". Funções menores que quatro bytes sem referências externas são excluídas, e "o arquivo de assinatura não contém nenhum byte das bibliotecas originais, exceto os nomes das funções".

`signatures_from_object()` constrói isso a partir de `ledger-arm64-O2.o` e `main-arm64-O2.o`, do jeito que o FLAIR constrói a partir dos objetos de uma biblioteca. Todo registro `relocation_info` cobre uma palavra de quatro bytes, e esses bytes ficam variantes. O layout de linha `.pat`, documentado no parser do rizin, é o padrão, o comprimento do CRC, o CRC16, o comprimento da função, `:0000` e o nome, e `^offset name` para cada nome referenciado:

```text
A00000342800004B890C8052087D091B000DC01AC0035FD6 00 0000 0018 :0000 _percent_change
E8CC8C52C8CCAC72087C289B09FD7FD308FD62930801090B081900511F110071 04 9AAF 003C :0000 _grade ^0000 l_switch.table.grade ^0001 l_switch.table.grade
E8CC8C52C8CCAC72087C289B09FD7FD308FD62930801090B081900511F110071 04 9AAF 0048 :0000 _grade_label ^0000 l_switch.table.grade_label ^0001 l_switch.table.grade_label ^0002 _labels ^0003 _labels
```

`_percent_change` tem 24 bytes, portanto seu padrão é a função inteira e o comprimento do CRC é 0. `_grade` tem 60 bytes com sua primeira relocação no byte 36, portanto o CRC cobre quatro bytes. O CRC16 é o que os parsers públicos de `.pat` usam: polinômio `0x8408`, valor inicial `0xffff`, complemento e depois troca dos dois bytes. Seu valor para a string ASCII "123456789" é `0x6e90`, e o teste fixa isso.

`match_signatures()` testa cada assinatura em cada início de função da compilação stripped, padrão primeiro, depois CRC. Em `-O0` todas as cinco funções recebem seus nomes e nada colide. Em `-O2` as duas linhas acima colidem. `grade_label` fez inline de `grade`, então as duas funções compartilham seus primeiros 36 bytes e os quatro bytes do CRC. Ambas as assinaturas casam em `0x10000060c` e em `0x100000740`. A cauda as separa: no byte 44 `_grade` tem `20` e `_grade_label` tem `28`, que é `ldr w0, [x9, w8, uxtw #2]` contra `ldr x8, [x9, w8, uxtw #3]`, e os comprimentos são 60 contra 72. O relatório registra ambas as colisões e o byte que as decidiu. Cinco de cinco nomeadas, em ambos os níveis.

O teste `test_object_bytes_equal_linked_bytes_outside_relocated_words` verifica a premissa: todo byte não variante de cada função de objeto é igual ao byte no mesmo deslocamento no executável linkado, portanto o link editor alterou apenas as palavras relocadas. `_total` não tem relocação e nenhum byte variante.

### O que as ferramentas fazem com a mesma ideia

O IDA Pro 9.4 envia assinaturas FLIRT por processador e a ferramenta `sigmake` para construí-las; o IDA Free cobre apenas x86 e x86-64 e é para uso não comercial. O Lumina é um servidor que indexa metadados de função por um md5 da função e pula funções abaixo de 32 bytes. O Ghidra 12.1.4 (Apache-2.0) tem o Function ID: um hash completo sobre mnemônicos e modos de endereçamento que é "robusto contra mudanças devidas à linkedição" e um hash específico que adiciona operandos constantes, pontuado por instrução casada, com funções pai e filho como desempate; seus bancos enviados cobrem apenas bibliotecas do Visual Studio, e você popula o seu a partir dos seus próprios binários. O Binary Ninja 6.0 Krypton (comercial, com edição Free) usa WARP (Apache-2.0): o GUID da função é um UUIDv5 sobre os GUIDs dos blocos básicos, cada um um UUIDv5 sobre os bytes do bloco após zerar "todas as instruções relocáveis" e descartar NOPs, com funções chamadas, chamadoras e adjacentes como restrições. O BinDiff 8 (Apache-2.0) casa funções entre dois binários com uma ordem fixa de passos, de correspondência de hash passando por índices MD de grafo de fluxo até correspondência de sequência de chamadas, e pondera a similaridade a partir de arestas, blocos, instruções e o índice MD do grafo de fluxo casados. O Diaphora 3.4.3 (AGPL-3.0, apenas IDA) adiciona o produto de pequenos primos, onde cada mnemônico mapeia para um primo e uma função é o produto, uma impressão digital de multiconjunto independente de ordem. O radare2 6.2.4 (LGPL-3.0) tem zignatures (`zg`, `z/`, `zb`) e lê arquivos `.sig` FLIRT com `zfs`; o rizin 0.9.1 (LGPL-3.0) cria `.pat` ou `.sig` de um binário aberto com `Fc` e aplica um com `Fs`.

IDA e Binary Ninja são fechados e são descritos aqui a partir de sua documentação. radare2 e rizin não estão instalados nesta máquina, e seus comandos são citados de seus livros e códigos-fonte. As ferramentas que rodaram nestas fixtures são `clang`, `ld`, `llvm-objdump`, `otool`, `nm`, `strip` e `dyld_info` das Command Line Tools, e LIEF 1.0.0, pyelftools 0.33 e pefile 2024.8.26 através da sonda. O LIEF leu todos os formatos aqui, incluindo os objetos COFF, que ele suporta desde a versão 0.17.0, e relatou dez bindings e dois rebases em `ledger_main`, os mesmos doze fixups. O pyelftools leu apenas os arquivos ELF. O pefile recusou `main-x86_64.obj` com `PEFormatError: 'DOS Header magic not found.'` e leu a imagem tiny.

## Construa na prática

Execute a demo:

```bash
cd phases/13-tools-and-protocols/40-linking-loading-and-stripped-binaries
python3 code/main.py
npx tsx code/main.ts
```

A saída é um único relatório JSON com cinco partes. `elf` guarda as contagens de relocação dos dois objetos, o plano de link e a seção dinâmica, PLT e GOT de `tiny-dyn-x86_64`. `coff` guarda as seções, relocações, funções e nomes indefinidos dos dois objetos. `pe` guarda os cabeçalhos, diretórios, imports, exports, relocações de base e chamadas IAT de `tiny-x86_64.exe`. `macho` guarda `ledger_main` com seus stubs, chained fixups, linhas de fixup e exports, o layout legado de `ledger_main_nochain`, a dylib e os dois relatórios de strip. `identification` guarda a verdade, os quatro métodos com pontuações e as assinaturas com suas colisões, em `-O0` e `-O2`.

Formato esperado:

```json
{
  "elf": {"linkPlan": {"pltSymbols": ["puts", "printf"], "sizes": {".plt": 48, ".got.plt": 40, ".rela.plt": 48, ".rela.dyn": 48}, "...": "..."}, "tiny-dyn-x86_64": {"...": "..."}},
  "coff": {"main-x86_64.obj": {"...": "..."}},
  "pe": {"imports": [{"dll": "msvcrt.dll", "iat": "0x2040", "...": "..."}], "...": "..."},
  "macho": {"ledger_main": {"flags": "0x200085", "fixupRows": ["__DATA_CONST __got 0x100004000 bind libledger/_grade", "..."], "...": "..."}, "strip": {"...": "..."}},
  "identification": {"O2": {"methods": {"functionStarts": {"recall": "5/5"}, "prologueSub": {"recall": "1/5"}, "...": "..."}, "correctNames": 5}}
}
```

Leia `code/main.py` nesta ordem:

1. `ElfFile` lê cabeçalhos, seções, ambas as tabelas de símbolos e relocações, e `dynamic_entries()`, `jump_slots()`, `plt_entries()` e `plt0()` leem a imagem linkada.
2. `plan_dynamic_link()` aplica a Tabela 4.9 e a seção 5.2 aos registros de relocação de objetos relocáveis.
3. `CoffObject` lê o cabeçalho de arquivo, a tabela de seções, símbolos de 18 bytes com seus registros auxiliares e relocações de 10 bytes.
4. `PeImage` lê o stub MS-DOS, a assinatura PE, o cabeçalho opcional, os diretórios de dados, as seções e os diretórios de importação, exportação e relocação de base, e `iat_calls()` decodifica `ff 15`.
5. `MachoFile` lê load commands, segmentos, registros `nlist`, a tabela indireta de símbolos, stubs, chained fixups, a trie de exportações e relocações de objeto.
6. `FunctionFinder` executa os quatro localizadores de início e `score()` compara cada um com a verdade.
7. `signatures_from_object()` e `match_signatures()` constroem e aplicam as assinaturas no formato FLIRT.
8. As funções `parse_*` leem o texto capturado das ferramentas com o qual os testes comparam.

Mais comandos: `python3 code/main.py elf FILE`, `coff FILE`, `pe FILE` e `macho FILE` imprimem um relatório. `python3 code/main.py plan OBJECT...` imprime o plano de link para qualquer conjunto de objetos ELF. `python3 code/main.py functions STRIPPED UNSTRIPPED OBJECT...` pontua os localizadores e as assinaturas em outro par das suas próprias compilações.

## Use na prática

Use os leitores nesta ordem em um programa que você compilou.

1. Leia os cabeçalhos e nomeie o formato e o tipo: objeto relocável, executável ou biblioteca compartilhada. O leitor recusa o que não conhece, e essa recusa é informação.
2. Liste os imports com seus provedores: `DT_NEEDED` e `.dynsym`, o diretório de importação ou a tabela de imports encadeados e `LC_LOAD_DYLIB`. Toda chamada para um nome nessa lista sai da imagem.
3. Siga uma chamada à mão até seu slot. Anote os bytes da chamada, os bytes do stub ou da PLT, o endereço do slot, a palavra no arquivo e o que o carregador escreve ali. Se a palavra no arquivo parecer lixo, decodifique-a como um fixup antes de chamá-la de lixo.
4. Compare a tabela de símbolos com os exports e os inícios de função. Nomes de que o carregador precisa sobrevivem ao `strip`. Nomes de que apenas um depurador precisa não sobrevivem. Diga a qual grupo um nome ausente pertencia.
5. Em uma compilação stripped, execute os localizadores que você puder executar e pontue-os contra o gêmeo não-stripped enquanto ainda tiver um. Prefira as tabelas que o link editor escreveu, `LC_FUNCTION_STARTS`, `.pdata` ou `.eh_frame`, em vez de padrões de bytes, e use alvos de chamada para preencher lacunas.
6. Construa assinaturas a partir dos seus próprios objetos e aplique-as. Registre cada colisão e o byte que a separou. Um nome que duas assinaturas reivindicaram é um desconhecido até que a cauda ou um nome referenciado o decida.

Mantenha o texto capturado das ferramentas junto aos arquivos. Quando o toolchain mudar, recapture, porque uma listagem alterada é uma fixture alterada.

## Laboratório interativo

### Lab A: a PLT à mão

A partir do diretório `code`, abra o Python:

```bash
cd phases/13-tools-and-protocols/40-linking-loading-and-stripped-binaries/code
python3 -q
```

Execute:

```python
from main import *
elf = load_elf("tiny-dyn-x86_64")
[(e.tag_name, e.text) for e in elf.dynamic_entries()]
elf.plt0()
[(e.symbol, hex(e.address), hex(e.slot), hex(e.slot_initial)) for e in elf.plt_entries()]
[hex(w) for w in elf.got_plt_words()]
```

Antes de cada chamada, calcule a resposta a partir dos bytes no texto acima. Em seguida mude `IMPORTS` em `build_tiny_dyn_elf.py` para três nomes, reconstrua e preveja os novos tamanhos de `.plt`, `.got.plt` e `.rela.plt` antes de lê-los.

### Lab B: um chained fixup

```python
exe = load_macho("ledger_main")
stub = next(s for s in exe.stubs() if s.symbol == "_puts")
stub.lines()
raw = int.from_bytes(exe.read(stub.slot, 8), "little")
hex(raw), raw >> 63, (raw >> 51) & 0xfff, raw & 0xffffff
[(i.index, i.name, i.library) for i in exe.chained_fixups()["imports"]]
```

Decodifique a palavra de bind no papel primeiro: o bit de bind, o campo `next` em unidades de quatro bytes, o ordinal. Depois leia a palavra oito bytes adiante e confirme que é o próximo fixup. Depois leia a última palavra da cadeia em `0x100004058` e explique por que seu `next` é zero.

### Lab C: strip e relink

No diretório de fixtures, linke um programa novo contra a dylib totalmente stripped:

```bash
cd phases/13-tools-and-protocols/40-linking-loading-and-stripped-binaries/code/fixtures
clang -target arm64-apple-macos -O1 main.c -L. -lledger.stripped -Wl,-rpath,@executable_path -o /tmp/relinked
nm /tmp/relinked | grep ' U '
dyld_info -exports libledger.stripped.dylib
```

O link tem sucesso com uma biblioteca cuja `LC_SYMTAB` está vazia, porque o link editor lê a trie de exportações. Em seguida execute `python3 ../main.py macho libledger.stripped.dylib` e compare `symtab`, `exports` e `functionStarts`. Depois faça strip da compilação estática com `-N` em vez disso e veja o que `dyld_info -function_starts` ainda imprime.

### Lab D: a colisão

```python
from main import *
stripped = load_macho("static-arm64-O2.stripped")
sigs = signatures_from_object(load_macho("ledger-arm64-O2.o"))
[s.pat_line() for s in sigs]
starts = FunctionFinder(stripped).function_starts()
match_signatures(sigs, stripped, starts)
```

Leia os dois registros de colisão. Depois construa as assinaturas a partir de `ledger-arm64-O0.o`, case-as contra `static-arm64-O0.stripped` e explique pelas linhas `.pat` por que nenhuma colisão ocorre em `-O0`. Depois encurte `PATTERN_LENGTH` para 16 e conte quantas funções colidem.

## Laboratório prático

Decodifique as tabelas legadas de binding e adicione o localizador PE.

Requisitos:

- Decodifique os fluxos de opcodes rebase, bind e lazy bind de `LC_DYLD_INFO_ONLY` de `ledger_main_nochain` em linhas com segmento, seção, endereço, tipo e alvo, e faça-os igualar as 21 linhas no texto capturado de `dyld_info -fixups`.
- Adicione um cabeçalho de programa `PT_GNU_RELRO` e um `DT_FLAGS` com `DF_BIND_NOW` a `build_tiny_dyn_elf.py`, mova `.got.plt` para dentro do intervalo coberto e faça `llvm-objdump -p` mostrar o novo cabeçalho. Diga no README das fixtures qual parte do RELRO completo isso reproduz e qual parte apenas a glibc pode executar.
- Escreva um leitor `.pdata` para uma imagem PE32+ e um localizador de funções que use os endereços de início de `RUNTIME_FUNCTION`. Compile um objeto com `clang -target x86_64-pc-windows-msvc -c` sem `-fno-asynchronous-unwind-tables`, leia suas relocações `.pdata` e diga quais de suas funções são funções folha que a tabela omite.
- Escreva um teste para cada leitor que compare com o texto capturado das ferramentas.

Sucesso significa que `python3 code/main.py macho ledger_main_nochain` imprime as mesmas 21 linhas de fixup que `dyld_info` imprime, o tiny ELF carrega um `PT_GNU_RELRO` que `llvm-objdump` lista e o localizador `.pdata` nomeia as funções que consegue e lista as funções folha que não consegue.

## Artefato da lição

Esta lição inclui `outputs/skill-linking-loading-and-stripped-binaries.md`. Use-o para transformar um programa que você compilou em uma lista dos seus imports com seus provedores, uma chamada rastreada até o slot que o carregador preenche, uma declaração do que `strip` removeu e do que sobreviveu e uma recuperação pontuada de inícios de função e nomes em uma compilação stripped. Ele exige o gêmeo não-stripped como verdade de referência, uma listagem capturada de ferramenta para cada afirmação e um registro de cada colisão.

## Verifique na prática

Execute a demo e a suíte determinística:

```bash
cd phases/13-tools-and-protocols/40-linking-loading-and-stripped-binaries
python3 code/main.py
npx tsx code/main.ts
python3 code/tests/test_main.py
```

A verificação deve provar:

- a seção dinâmica de `tiny-dyn-x86_64` casa com `llvm-objdump -p` tag por tag, e `DT_FLAGS_1` carrega `DF_1_PIE`
- os dois registros `R_X86_64_JUMP_SLOT` casam com `llvm-objdump -R` e nomeiam `puts` e `exit`
- PLT0 empilha GOT+8 e salta através de GOT+16, cada entrada lê seu slot e empilha seu índice e cada slot guarda o endereço do seu próprio `pushq`
- as seções e cabeçalhos de programa do tiny ELF casam com `llvm-objdump -h -p`
- os registros de relocação dos dois objetos ELF casam com `llvm-objdump -r`
- o plano de link encontra dois símbolos PLT, quatro chamadas diretas, duas relocações relativas e os tamanhos da imagem tiny
- a tabela de seções COFF, 37 registros de símbolo com registros auxiliares e relocações casam com `llvm-objdump -h -t -r`, e `/16` resolve para `.llvm_addrsig`
- os três registros COFF `REL32` de `ledger` ficam nos mesmos três deslocamentos ELF `PC32`
- os cabeçalhos PE, `DllCharacteristics` e diretórios de dados casam com `llvm-objdump -p`
- o diretório de importação, entradas hint/name e IAT casam com `llvm-objdump` e `pefile`, e a IAT é igual à tabela de lookup antes do binding
- o diretório de exportação e a relocação de base `DIR64` decodificam, e o ponteiro relocado nomeia a string "linked by hand"
- `ff 15` no RVA `0x100b` resolve para o slot IAT de `puts`
- as flags Mach-O, os 19 nomes de load command e as duas bibliotecas casam com `otool`
- os sete stubs decodificam para os oito slots `__got` e a tabela indireta de símbolos casa com `otool -Iv`
- o cabeçalho de chained fixups casa com `llvm-objdump --macho --chained-fixups`
- a caminhada pela cadeia reproduz todas as doze palavras brutas de `dyld_info -fixup_chain_details`
- as linhas de fixup e a tabela de imports casam com `dyld_info -fixups` e `-imports`
- a trie de exportações casa com `dyld_info -exports` para a dylib e para sua cópia stripped
- `nm_lines()` é igual a `nm -m` para o executável e sua cópia stripped
- `strip` removeu `_main`, `_fns` e `_names`, manteve nove nomes e um stab `radr://5614542` e o programa stripped imprime a mesma saída
- o layout legado tem `LC_DYLD_INFO_ONLY`, sete ponteiros lazy e rebases para `__stub_helper`
- relocações do objeto arm64 casam com `llvm-objdump -r`
- `LC_FUNCTION_STARTS` recupera cinco de cinco em ambos os níveis e é igual a `nm` e `dyld_info -function_starts`
- a varredura `sub sp` encontra cinco de cinco em `-O0` e um de cinco em `-O2`, e a varredura de frame `stp` não encontra nenhum
- alvos `bl` mais a entrada `LC_MAIN` recuperam cinco de cinco
- as assinaturas nomeiam todas as cinco funções em ambos os níveis e registram a colisão de `grade` separada pelo byte 44
- o CRC16 de "123456789" é `0x6e90`, e os oito bytes sob o par de load da GOT de `main` são variantes
- todo byte não variante do objeto é igual ao byte linkado
- a demo e os dados da figura relatam os mesmos endereços, e o módulo do site incorpora os mesmos dados em ES5

## Modos de falha em produção

| Falha | O que a ferramenta fraca relata | O que a análise deve provar |
|---|---|---|
| Um `bl` ou `call` cai em um stub | "chama uma função sem nome em 0x694" | os bytes do stub, o slot que ele carrega e o import que o slot vincula |
| Uma palavra GOT lida do arquivo | "ponteiro corrompido 0x8010000000000007" | bit 63 é bind, `next` é 2, ordinal 7 é `_puts` da biblioteca 2 |
| `PLT32` em um objeto | "toda chamada passa pela PLT" | símbolos definidos são reduzidos a uma distância direta, apenas os indefinidos ganham uma entrada |
| RELRO parcial lido como completo | "GOT é somente leitura" | slots `.got.plt` após os três reservados ficam fora de `PT_GNU_RELRO` sem `-z now` |
| COFF `REL32` comparado com ELF `PC32` | "a compilação Windows tem relocações diferentes" | mesmos deslocamentos, o `-4` vive no addend ELF e no campo COFF |
| IAT lida antes da carga | "imports apontam para strings" | a IAT é igual à tabela de lookup até o carregador fazer bind, e as strings são entradas hint/name |
| Uma dylib stripped | "sem símbolos, nada exportado" | a trie de exportações e `LC_FUNCTION_STARTS` listam cada função |
| `nm` em um executável stripped | "uma função" | `LC_FUNCTION_STARTS` lista cinco inícios, com nove bytes de comprimento |
| Uma varredura de prólogo em `-O2` | "uma função" | quatro funções folha não têm frame; alvos de chamada e a tabela de inícios as encontram |
| Duas funções compartilham 36 bytes | "grade_label é grade" | o byte de cauda em 44 e os comprimentos 60 e 72 separam a colisão |
| Uma ferramenta rodada na compilação de outra máquina | os números neste texto | recapture cada listagem a partir das suas próprias fixtures |

## Regra operacional

Siga toda chamada externa do ponto de chamada até o slot que o carregador preenche, e decodifique a palavra naquele slot conforme o formato a define antes de chamá-la de endereço. Faça strip apenas depois de ter registrado do que o carregador ainda precisa. Recupere inícios de função das tabelas que o link editor escreveu antes de varrer por bytes, pontue cada localizador contra um gêmeo com símbolos e registre cada colisão de assinatura com o byte que a separou.

## Leitura complementar

- [System V gABI, chapter 5: Program Loading and Dynamic Linking](https://www.sco.com/developers/gabi/latest/ch5.dynamic.html)
- [System V Application Binary Interface, AMD64 Architecture Processor Supplement: section 5.2 and Table 4.9](https://gitlab.com/x86-psABIs/x86-64-ABI)
- [Drepper, "How To Write Shared Libraries", version 4.1.2](https://akkadia.org/drepper/dsohowto.pdf)
- [Drepper, "ELF Symbol Versioning"](https://akkadia.org/drepper/symbol-versioning)
- [Jelinek, "Little hardening DSOs/executables against exploits", binutils list, 2004-01-06](https://www.sourceware.org/ml/binutils/2004-01/msg00070.html)
- [Taylor, "Linker relro", 2008](https://www.airs.com/blog/archives/189)
- [binutils commit bd7ab16b: PLT32 for calls, 2018-02-13](https://gnu.googlesource.com/binutils-gdb/+/bd7ab16b4537788ad53521c45469a1bdae84ad4a) and [LLVM D43383](https://reviews.llvm.org/D43383)
- [GNU Binutils: strip](https://sourceware.org/binutils/docs/binutils/strip.html) and [llvm-objcopy](https://llvm.org/docs/CommandGuide/llvm-objcopy.html)
- [Microsoft, PE Format](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format)
- [CALL instruction reference, FF /2](https://www.felixcloutier.com/x86/call)
- [Apple, mach-o/loader.h](https://github.com/apple-oss-distributions/xnu/blob/main/EXTERNAL_HEADERS/mach-o/loader.h) and [mach-o/nlist.h](https://github.com/apple-oss-distributions/xnu/blob/main/EXTERNAL_HEADERS/mach-o/nlist.h)
- [Apple dyld, mach-o/fixup-chains.h](https://github.com/apple-oss-distributions/dyld/blob/main/include/mach-o/fixup-chains.h)
- [Apple ld64, stub_arm64.hpp](https://github.com/apple-oss-distributions/ld64/blob/main/src/ld/passes/stubs/stub_arm64.hpp)
- [Xcode 13 release notes: chained fixups](https://developer.apple.com/documentation/xcode-release-notes/xcode-13-release-notes) and [WWDC22 session 110362, "Link fast: Improve build and launch times"](https://developer.apple.com/videos/play/wwdc2022/110362/)
- [strip(1)](https://keith.github.io/xcode-man-pages/strip.1.html), [ld(1)](https://keith.github.io/xcode-man-pages/ld.1.html), and [dyld(1)](https://keith.github.io/xcode-man-pages/dyld.1.html)
- [Hex-Rays, IDA F.L.I.R.T. Technology: In-Depth](https://docs.hex-rays.com/core/flirt/concepts/ida-f.l.i.r.t.-technology-in-depth) and [Lumina overview](https://docs.hex-rays.com/add-ons/lumina/overview)
- [Ghidra Function ID help](https://github.com/NationalSecurityAgency/ghidra/blob/master/Ghidra/Features/FunctionID/src/main/help/help/topics/FunctionID/FunctionID.html) and [AARCH64 function start patterns](https://github.com/NationalSecurityAgency/ghidra/blob/master/Ghidra/Processors/AARCH64/data/patterns/AARCH64_LE_patterns.xml)
- [Vector 35, WARP](https://github.com/Vector35/warp) and [Binary Ninja WARP guide](https://docs.binary.ninja/guide/warp.html)
- [BinDiff manual](https://www.zynamics.com/bindiff/manual/) and [BinDiff source](https://github.com/google/bindiff)
- [Diaphora](https://github.com/joxeankoret/diaphora)
- [rizin pat.c, the .pat parser](https://github.com/rizinorg/rizin/blob/dev/librz/sign/pat.c), [radare2 flirt.c](https://github.com/radareorg/radare2/blob/master/libr/anal/flirt.c), and [radare2 book: Zignatures](https://book.rada.re/signatures/zignatures.html)
- [Andriesse et al., "An In-Depth Analysis of Disassembly on Full-Scale x86/x64 Binaries" (USENIX Security 2016)](https://www.usenix.org/conference/usenixsecurity16/technical-sessions/presentation/andriesse) and [Andriesse, Slowinska, Bos, "Compiler-Agnostic Function Detection in Binaries" (EuroS&P 2017)](https://danielandriesse.com/papers/eurosp-2017.pdf)
- [Bao et al., ByteWeight (USENIX Security 2014)](https://www.usenix.org/conference/usenixsecurity14/technical-sessions/presentation/bao) and [Shin, Song, Moazzezi, "Recognizing Functions in Binaries with Neural Networks" (USENIX Security 2015)](https://www.usenix.org/conference/usenixsecurity15/technical-sessions/presentation/shin)
- [LIEF changelog](https://lief.re/doc/latest/changelog.html), [pyelftools](https://github.com/eliben/pyelftools), and [pefile](https://github.com/erocarrera/pefile)
