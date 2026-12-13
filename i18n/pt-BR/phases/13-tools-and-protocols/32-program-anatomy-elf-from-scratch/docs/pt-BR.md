# Anatomia de programas: um leitor ELF do zero

> Um programa compilado é um conjunto de tabelas que apontam umas para as outras. Um leitor que você escreveu produz uma saída que você pode verificar byte a byte.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript, C (apenas fixture)
**Pré-requisitos:** Fase 0 · 01 (Ambiente de desenvolvimento) com clang instalado, Python 3.10 ou posterior, aritmética hexadecimal
**Tempo:** ~120 minutos

## Objetivos de aprendizagem

- Enunciar a regra de autorização para cada alvo nesta trilha e os quatro limites de 17 U.S.C. 1201(f).
- Ler o cabeçalho ELF, a tabela de cabeçalhos de seção e ambas as tabelas de strings com `struct.unpack`.
- Decodificar entradas `.symtab` e registros `.rela` com os nomes da gABI e da psABI x86-64.
- Retornar os bytes exatos de uma função nomeada e mapear cada deslocamento (offset) de arquivo para a estrutura que o possui.
- Ler cabeçalhos de programa e mapear um endereço virtual para um deslocamento de arquivo através de `PT_LOAD`.
- Ler os comandos de carga de um objeto Mach-O e nomear a ideia ELF à qual cada um corresponde.

## Antes de começar: autorização e a lei

Todo alvo nas lições 32 a 36 é um programa que você escreveu e compilou. O código-fonte é `code/fixtures/ledger.c`, quatro funções curtas em C. Você possui o código-fonte, o comando do compilador e os arquivos objeto que ele produziu. Não há licença para ler, nenhuma proteção para contornar e nenhum terceiro cujo código você abra. A trilha nunca cobre proteções de software, verificações de licença ou programas que não são seus.

A regra existe porque a lei trata a desmontagem (disassembly) como cópia. Em *Sega Enterprises Ltd. v. Accolade, Inc.*, 977 F.2d 1510 (9th Cir. 1992), a corte decidiu que cópias intermediárias feitas durante a desmontagem são cópias sob o Copyright Act. Em seguida, decidiu que "quando a desmontagem é a única maneira de obter acesso às ideias e aos elementos funcionais incorporados em um programa de computador protegido por direitos autorais e quando há uma razão legítima para buscar esse acesso, a desmontagem é um uso justo (fair use) da obra protegida, como questão de direito."

O segundo caso é *Sony Computer Entertainment, Inc. v. Connectix Corp.*, 203 F.3d 596 (9th Cir. 2000). A Connectix copiou a BIOS do PlayStation enquanto construía um emulador, e a corte considerou essas cópias uso justo. Ambos os casos protegeram o estudo. Nenhum protegeu código copiado no produto final.

Dois estatutos definem os limites. 17 U.S.C. 1201(f) permite que uma pessoa que "obteve legalmente o direito de usar uma cópia de um programa de computador" contorne um controle de acesso "com o único propósito de identificar e analisar os elementos do programa necessários para alcançar a interoperabilidade de um programa de computador criado de forma independente com outros programas". Quatro limites se acumulam: uma cópia lícita, o propósito de interoperabilidade, elementos que ainda não estavam "prontamente disponíveis" e análise que não seja infratora por outros motivos. A Seção 1201(f) é uma exceção apenas à regra anti-contorno. A questão da cópia permanece com o uso justo.

Na União Europeia, o Artigo 5(3) da Diretiva 2009/24/EC cobre o estudo. Uma pessoa com direito de usar uma cópia pode "observar, estudar ou testar o funcionamento do programa a fim de determinar as ideias e os princípios subjacentes a qualquer elemento do programa". O direito se aplica ao carregar, exibir, executar, transmitir ou armazenar o programa.

O Artigo 6 permite a descompilação sem autorização do titular quando for "indispensável para obter as informações necessárias para alcançar a interoperabilidade de um programa de computador criado de forma independente". As condições correspondem à 1201(f). Um licenciado realiza os atos, a informação não estava prontamente disponível e os atos permanecem dentro das partes necessárias. O Artigo 6(2) proíbe usar o resultado para qualquer outro objetivo ou para um programa substancialmente semelhante em expressão. O Artigo 8 torna nulas e sem efeito as cláusulas contratuais contrárias ao Artigo 6 ou ao Artigo 5(3).

| Fonte | O que permite | Condições |
|---|---|---|
| 17 U.S.C. 1201(f) | Contornar um controle de acesso para analisar um programa | Cópia lícita, propósito de interoperabilidade, informação não prontamente disponível, sem infração |
| Diretiva 2009/24/EC Art. 5(3) | Observar, estudar e testar um programa em execução | Direito de usar a cópia, atos dentro do carregamento e execução normais |
| Diretiva 2009/24/EC Art. 6 | Descompilação | Licenciado, propósito de interoperabilidade, informação não prontamente disponível, restrito às partes necessárias |
| *Sega v. Accolade* | Desmontagem como uso justo | A única maneira de alcançar as ideias e elementos funcionais, uma razão legítima |
| *Sony v. Connectix* | Cópias intermediárias durante engenharia reversa | Um produto final não infrator |

Estas notas vêm dos estatutos e das decisões, e não são aconselhamento jurídico. Quando um alvo futuro não for seu, obtenha autorização por escrito antes de abrir o arquivo e mantenha a autorização junto às suas evidências. A Seção 2.1 do manual Engenharia Reversa 101 traz as citações completas e os casos do TJUE.

## O problema

Você compilou `ledger.c` e executou `llvm-objdump -t` no objeto. A saída lista `percent_change` no valor `0000000000000000` com tamanho `0000000000000010`. Quais 16 bytes do arquivo de 1.768 bytes são essa função? A listagem também mostra `R_X86_64_PC32 .rodata+0x10` no deslocamento `0x36`, e os quatro bytes nesse ponto do arquivo são zero. O que eles se tornarão e por que o adendo (addend) é `0x10` quando a tabela começa em `0x14`?

O rea responde perguntas de layout com `inspect_binary_layout`, e essa ferramenta existe apenas em Linux x64 com pwntools 4.15.0 por trás de `REA_PWNTOOLS_PYTHON`. Neste Mac ela está ausente. `address_to_file_offset` precisa de uma sessão Ghidra e de uma cópia completa dos bytes originais do arquivo com SHA-256 correspondente. `inspect_artifact` lista o que um contêiner guarda por caminho e hash de conteúdo. Ele nunca abre as tabelas dentro de um arquivo objeto. Então você escreve o leitor por conta própria em cerca de 950 linhas de Python com `struct.unpack` e sem dependências. Os testes comparam cada tabela com o texto do `llvm-objdump` capturado uma vez nas fixtures.

```figure
elf-byte-map
```

## O arquivo são tabelas que apontam para tabelas

A gABI System V, capítulo 4, Figura 4-1, desenha duas visões de um arquivo. A visão de vinculação (linking view) tem um cabeçalho ELF, uma tabela de cabeçalhos de programa opcional, seções e uma tabela de cabeçalhos de seção obrigatória. A visão de execução tem um cabeçalho ELF, uma tabela de cabeçalhos de programa obrigatória, segmentos e uma tabela de cabeçalhos de seção opcional. A gABI acrescenta uma frase que governa todo o leitor: "Only the ELF header has a fixed position in the file". Toda outra estrutura é encontrada por um deslocamento armazenado em outra estrutura.

A gABI também fixa os tipos escalares e diz que "ELF uses no bit-fields". `Elf64_Addr` e `Elf64_Off` têm 8 bytes, `Elf64_Half` tem 2, `Elf64_Word` tem 4 e `Elf64_Xword` tem 8. A psABI x86-64, seção 4.1.1, exige `ELFCLASS64`, `ELFDATA2LSB`, `e_machine` `EM_X86_64` (62) e `e_flags` 0. Little-endian com larguras fixas significa que `struct.unpack` com prefixo `<` lê cada registro em uma chamada.

Os primeiros 64 bytes de `ledger-x86_64-O1.o`:

```text
00000000: 7f45 4c46 0201 0100 0000 0000 0000 0000  .ELF............
00000010: 0100 3e00 0100 0000 0000 0000 0000 0000  ..>.............
00000020: 0000 0000 0000 0000 2804 0000 0000 0000  ........(.......
00000030: 0000 0000 4000 0000 0000 4000 0b00 0100  ....@.....@.....
```

Leia-os contra a página "ELF Header" da gABI. `e_ident` são os 16 bytes `7f 45 4c 46` (o número mágico), classe 2 (64 bits), dados 1 (little-endian), versão 1, OS ABI 0 (System V) e preenchimento (padding).

Em seguida, `e_type` `0x0001` é `ET_REL`, um objeto relocável. `e_machine` `0x003e` é 62, `EM_X86_64`. `e_entry` é zero porque um objeto não tem ponto de entrada. `e_phoff` é zero porque um objeto não tem cabeçalhos de programa. `e_shoff` é `0x428`, o deslocamento de arquivo da tabela de cabeçalhos de seção. A última linha guarda `e_ehsize` `0x40`, `e_phentsize` 0, `e_phnum` 0, `e_shentsize` `0x40`, `e_shnum` `0x0b` (11 cabeçalhos) e `e_shstrndx` `0x0001`.

O leitor transforma essa linha em uma chamada:

```python
fields = struct.unpack_from("<HHIQQQIHHHHHH", data, 16)
```

A string de formato é a figura da gABI lida da esquerda para a direita: duas meias-palavras, uma palavra, três valores de 8 bytes, uma palavra e seis meias-palavras. O leitor recusa um arquivo cujo número mágico, classe ou ordem de bytes difira, e recusa valores `e_shentsize` ou `e_phentsize` que não sejam 64 e 56. Uma largura errada tornaria todo deslocamento posterior errado, então a verificação fica no topo.

## Cabeçalhos de seção e duas tabelas de strings

Cada cabeçalho de seção é um `Elf64_Shdr` de 64 bytes (gABI Figura 4-8): `sh_name`, `sh_type`, `sh_flags`, `sh_addr`, `sh_offset`, `sh_size`, `sh_link`, `sh_info`, `sh_addralign` e `sh_entsize`. A string de formato é `<IIQQQQIIQQ`. `sh_name` é um deslocamento na seção cujo índice é `e_shstrndx`, e o nome termina no primeiro byte zero. Neste objeto `e_shstrndx` é 1, e o clang nomeou essa seção `.strtab`, então uma tabela serve tanto aos nomes das seções quanto aos nomes dos símbolos.

O leitor imprime os 11 cabeçalhos do objeto -O1:

```text
Idx Name             Type         Flags   Offset     Size       Addr Link Info Align
  0                  NULL                    0x0      0x0        0x0    0    0     0
  1 .strtab          STRTAB                0x368     0xbe        0x0    0    0     1
  2 .text            PROGBITS     AX        0x40     0x9f        0x0    0    0    16
  3 .rela.text       RELA         I        0x2a8     0x48        0x0   10    2     8
  4 .rodata          PROGBITS     A         0xe0     0x50        0x0    0    0     8
  5 .rela.rodata     RELA         I        0x2f0     0x78        0x0   10    4     8
  6 .rodata.str1.1   PROGBITS     AMS      0x130      0xa        0x0    0    0     1
  7 .comment         PROGBITS     MS       0x13a     0x2f        0x0    0    0     1
  8 .note.GNU-stack  PROGBITS              0x169      0x0        0x0    0    0     1
  9 .llvm_addrsig    LLVM_ADDRSIG E        0x368      0x0        0x0   10    0     1
 10 .symtab          SYMTAB                0x170    0x138        0x0    1    9     8
```

O índice 0 é o cabeçalho nulo reservado. `.text` guarda 159 bytes de código no deslocamento de arquivo `0x40`, logo após o cabeçalho, com flags `A` (alocado em memória) e `X` (executável). `.rodata` guarda 80 bytes de dados somente leitura. `.rodata.str1.1` guarda as cinco strings de rótulo `F\0D\0C\0B\0A\0`, 10 bytes, com flags `M` (mesclável) e `S` (strings).

`.comment` guarda o carimbo do compilador de 47 bytes `\0Apple clang version 17.0.0 (clang-1700.6.3.2)\0`. `.llvm_addrsig` tem tipo `0x6fff4c03`, dentro do intervalo específico do sistema operacional `SHT_LOOS` a `SHT_HIOS` que a gABI reserva, e o `ELF.h` do LLVM o nomeia. Sua flag `E` é `SHF_EXCLUDE`, então um linker a descarta.

As colunas `sh_link` e `sh_info` são os ponteiros entre tabelas. `.rela.text` tem `sh_info` 2 e `sh_link` 10: ela corrige (patches) a seção 2 e obtém seus símbolos da seção 10. `.symtab` tem `sh_link` 1, a tabela de strings para nomes de símbolos, e `sh_info` 9, o índice do primeiro símbolo não local. `sh_addr` é zero em todas as linhas porque um objeto ainda não tem endereços. O linker os atribui.

Duas regras da gABI permitem ao leitor desenhar um mapa completo do arquivo. As seções "are contiguous and do not overlap", e um arquivo "may contain inactive space". O leitor ordena cada estrutura por deslocamento e preenche os buracos:

```text
     0x0 +64    header   ELF header
    0x40 +159   section  .text
    0xdf +1     gap      inactive space
    0xe0 +80    section  .rodata
   0x130 +10    section  .rodata.str1.1
   0x13a +47    section  .comment
   0x169 +7     gap      inactive space
   0x170 +312   section  .symtab
   0x2a8 +72    section  .rela.text
   0x2f0 +120   section  .rela.rodata
   0x368 +190   section  .strtab
   0x426 +2     gap      inactive space
   0x428 +704   table    section header table
```

As três lacunas totalizam 10 bytes, e cada uma é alinhamento. `.rodata` tem `sh_addralign` 8, então começa em `0xe0` em vez de `0xdf`. `.symtab` tem alinhamento 8, então sete bytes ficam sem uso após `.comment`. A própria tabela de cabeçalhos de seção está alinhada a 8.

Seções do tipo `SHT_NOBITS` não ocupam nenhum byte no arquivo, então o mapa as ignora. Nada neste objeto tem esse tipo. Uma `.bss` em um programa vinculado tem, e um leitor que confia em `sh_size` ali lê além do arquivo.

## Símbolos: ligação, tipo, seção, valor, tamanho

Um `Elf64_Sym` tem 24 bytes (gABI Figura 4-18): `st_name`, `st_info`, `st_other`, `st_shndx`, `st_value`, `st_size`, formato `<IBBHQQ`. `st_info` empacota dois campos: a ligação (binding) nos quatro bits superiores e o tipo nos quatro inferiores. A gABI nomeia as ligações `STB_LOCAL` 0, `STB_GLOBAL` 1, `STB_WEAK` 2, e os tipos `STT_NOTYPE` 0, `STT_OBJECT` 1, `STT_FUNC` 2, `STT_SECTION` 3, `STT_FILE` 4. Os dois bits inferiores de `st_other` guardam a visibilidade, aqui `STV_DEFAULT` 0 em todo lugar.

```text
Idx            Value   Size Bind   Type    Section          Name
  0              0x0      0 LOCAL  NOTYPE  *UND*
  1              0x0      0 LOCAL  FILE    *ABS*            ledger.c
  2              0x0     20 LOCAL  OBJECT  .rodata          labels.rel
  3              0x0      0 LOCAL  SECTION .rodata          .rodata
  4              0x2      2 LOCAL  OBJECT  .rodata.str1.1   .L.str.1
  5              0x4      2 LOCAL  OBJECT  .rodata.str1.1   .L.str.2
  6              0x6      2 LOCAL  OBJECT  .rodata.str1.1   .L.str.3
  7              0x8      2 LOCAL  OBJECT  .rodata.str1.1   .L.str.4
  8              0x0      0 LOCAL  SECTION .rodata.str1.1   .rodata.str1.1
  9              0x0     16 GLOBAL FUNC    .text            percent_change
 10             0x10     46 GLOBAL FUNC    .text            grade
 11             0x40     31 GLOBAL FUNC    .text            total
 12             0x60     63 GLOBAL FUNC    .text            grade_label
```

O índice 0 é o símbolo indefinido reservado. `st_shndx` nomeia a seção que define o símbolo, com três valores reservados: `SHN_UNDEF` 0, `SHN_ABS` `0xfff1` para o nome do arquivo e `SHN_COMMON` `0xfff2`. Símbolos de seção têm nome vazio, então `llvm-objdump` imprime o próprio nome da seção para eles, e o leitor faz o mesmo. A regra da gABI de que "all symbols with STB_LOCAL binding precede the weak and global symbols" aparece como as nove primeiras linhas, e `.symtab` registrou 9 em `sh_info` por essa razão.

Em um objeto relocável `st_value` é um deslocamento dentro da seção do símbolo, porque `sh_addr` é zero. O deslocamento de arquivo de uma função é, portanto, `sh_offset + st_value - sh_addr`, e seu comprimento é `st_size`:

```python
section = elf.sections[symbol.st_shndx]
file_offset = section.sh_offset + (symbol.st_value - section.sh_addr)
code = elf.data[file_offset : file_offset + symbol.st_size]
```

Para `percent_change` isso é `0x40 + 0`, e os 16 bytes são `85 ff 74 09 29 fe 6b c6 64 99 f7 ff c3 31 c0 c3`. Os tamanhos importam tanto quanto os inícios. `grade` termina no deslocamento `0x3e` de `.text`. Os dois bytes `66 90` que seguem são um `nop` que o compilador adicionou para que `total` comece em `0x40`, um limite de 16 bytes. Esses dois bytes não pertencem a nenhum símbolo. A lição 33 usa `st_size` como condição de parada para um desmontador, e a lição 36 os mascara antes de comparar uma reconstrução.

## Relocações: o que os bytes zero significam

Um `Elf64_Rela` tem 24 bytes (gABI Figura 4-23): `r_offset`, `r_info` e um `r_addend` com sinal, formato `<QQq`. A gABI divide `r_info` com duas macros: `ELF64_R_SYM(i)` é `i >> 32` e `ELF64_R_TYPE(i)` é `i & 0xffffffff`. Em um arquivo relocável `r_offset` é um deslocamento dentro da seção nomeada pelo `sh_info` da tabela. Os nomes de tipos e fórmulas vêm da psABI x86-64, Tabela 4.9. Ali `S` é o valor do símbolo, `A` o adendo, `P` o local sendo corrigido e `L` a entrada da PLT. `R_X86_64_64` é `S + A`, `R_X86_64_PC32` é `S + A - P` e `R_X86_64_PLT32` é `L + A - P`.

O objeto -O1 tem oito registros:

```text
  .rela.text       0x36 R_X86_64_PC32          .rodata+0x10
  .rela.text       0x84 R_X86_64_PC32          .rodata+0x24
  .rela.text       0x93 R_X86_64_PC32          .rodata-0x4
  .rela.rodata      0x0 R_X86_64_PC32          .rodata.str1.1
  .rela.rodata      0x4 R_X86_64_PC32          .L.str.1+0x4
  .rela.rodata      0x8 R_X86_64_PC32          .L.str.2+0x8
  .rela.rodata      0xc R_X86_64_PC32          .L.str.3+0xc
  .rela.rodata     0x10 R_X86_64_PC32          .L.str.4+0x10
```

Desmonte o primeiro. O deslocamento `0x36` fica dentro de `grade`, que vai de `0x10` a `0x3e`. A instrução em `0x33` é `48 8d 0d 00 00 00 00`, um `lea` de um endereço relativo a RIP, e seu deslocamento de quatro bytes fica em `0x36`. O processador soma o deslocamento ao endereço da próxima instrução, `0x3a`.

O compilador quer que o resultado seja `.rodata + 0x14`, onde começa uma tabela de cinco entradas de valores de 32 bits `1, 2, 3, 4, 4`. Então o valor armazenado deve ser `(.rodata + 0x14) - 0x3a`. A fórmula `S + A - P` com `P = 0x36` dá `.rodata + A - 0x36`. Igualando os dois, temos `A = 0x14 - 4 = 0x10`. O adendo carrega o deslocamento do alvo menos os quatro bytes entre o deslocamento e o fim da instrução.

Essa tabela é como o clang compilou o `switch` em `grade` em -O1. O código calcula `score / 10` com uma multiplicação por `0x66666667` e dois deslocamentos (shifts), subtrai 6, compara com 4 e indexa a tabela. O objeto ELF -O1 não guarda símbolo para a tabela. A referência é o símbolo da seção `.rodata` mais um adendo, e apenas a compilação arm64 do mesmo código-fonte a nomeia `l_switch.table.grade`. O segundo registro, em `0x84` em `grade_label`, aponta para uma segunda tabela de valores de 8 bytes em `.rodata + 0x28`. O terceiro, em `0x93`, aponta para `.rodata + 0x0`, o início de `labels.rel`.

Os cinco registros `.rela.rodata` preenchem `labels.rel`. Cada entrada fica no deslocamento `4i` e recebe o adendo `4i`, então `S + A - P` se reduz ao endereço da string menos a base da tabela. `grade_label` lê uma entrada com `movslq`, soma a base da tabela de volta e tem o ponteiro. O primeiro registro nomeia o símbolo de seção `.rodata.str1.1` com adendo 0 porque a string `F` é o primeiro byte dessa seção. Os outros nomeiam `.L.str.1` a `.L.str.4`, os rótulos locais do compilador para `D`, `C`, `B` e `A`.

O mesmo código-fonte compila para três tabelas diferentes em três níveis de otimização. O leitor mostra a diferença sem um desmontador:

| Compilação | Onde `labels` vive | Como `grade` seleciona | Como `grade_label` alcança `grade` |
|---|---|---|---|
| -O0 | `.data`, cinco ponteiros de 8 bytes, cinco registros `R_X86_64_64` | Uma tabela de saltos em `.rodata`: cinco registros `R_X86_64_PC32` apontando para `.text` | Uma chamada com `R_X86_64_PLT32 grade-0x4` |
| -O1 | `.rodata` como `labels.rel`, cinco entradas relativas de 32 bits | Uma tabela de valores em `.rodata+0x14`, um `R_X86_64_PC32` | Inline (embutida), sem chamada |
| -O2 | Mesmo que -O1 | Mesmo que -O1 | Inline, `total` cresce para 140 bytes |

Em -O0 o `switch` é uma tabela de saltos real cujas cinco entradas apontam de volta para `.text` em `+0x91`, `+0x8c`, `+0x87`, `+0x82` e `+0x86`. A chamada para `grade` carrega o mesmo adendo `-0x4` pelo mesmo motivo que o `lea`. Em -O1 o otimizador viu que cada case retorna uma constante e substituiu os saltos por uma tabela de resultados. A lição 33 decodifica ambos os formatos.

## Cabeçalhos de programa: a visão do carregador

Um objeto relocável não tem cabeçalhos de programa, então `e_phnum` é 0. Um executável ou objeto compartilhado os tem, e o carregador (loader) não lê mais nada. Um `Elf64_Phdr` tem 56 bytes (gABI Figura 5-1): `p_type`, `p_flags`, `p_offset`, `p_vaddr`, `p_paddr`, `p_filesz`, `p_memsz`, `p_align`, formato `<IIQQQQQQ`. A gABI fixa três regras para entradas `PT_LOAD`. Elas aparecem em ordem crescente de `p_vaddr`, e um `p_memsz` maior que `p_filesz` significa preenchimento com zeros. `p_vaddr` é congruente a `p_offset` módulo `p_align`.

Todo alvo nesta trilha é um programa que você construiu, e nenhum linker neste Mac produz um executável Linux a partir de `ledger.o`. Portanto, a fixture `tiny-x86_64` vem de `code/fixtures/build_tiny_elf.py`, que grava 736 bytes com `struct.pack`. O arquivo guarda um cabeçalho ELF, dois cabeçalhos de programa, um `_start` de 36 bytes, um `.rodata` de 3 bytes, uma tabela de símbolos e seis cabeçalhos de seção. `_start` escreve `ok\n` no descritor de arquivo 1 e sai com status 42. No Linux x86-64 ele executa. Aqui ele é uma fixture para o caminho dos cabeçalhos de programa.

```text
Program headers:
  PT_LOAD          r-x offset=0x0 vaddr=0x400000 filesz=0x2e0 memsz=0x2e0 align=0x1000
  PT_GNU_STACK     rw- offset=0x0 vaddr=0x0 filesz=0x0 memsz=0x0 align=0x10

entry 0x4000b0 is file offset 0xb0 through PT_LOAD
```

O único `PT_LOAD` mapeia o arquivo inteiro de 736 bytes em `0x400000`. O leitor mapeia um endereço para um deslocamento de arquivo encontrando o `PT_LOAD` que o contém e calculando `p_offset + (address - p_vaddr)`. Para o ponto de entrada isso é `0 + (0x4000b0 - 0x400000) = 0xb0`, o início de `.text`.

Esse é o cálculo por trás de `address_to_file_offset` do rea. Para um alvo Ghidra, essa ferramenta retorna `{address, file_offset}`. O provedor Hopper também retorna `provider_file_offset` e `image_base_file_offset`. A ferramenta precisa de uma cópia original completa do arquivo, e o SHA-256 dessa cópia deve corresponder ao alvo. A documentação de `inspect_binary_layout` do rea acrescenta uma linha a guardar: "A linked address is not a runtime address". Um executável independente de posição carrega em uma base que o kernel escolhe, e o deslocamento de arquivo é a única coordenada estável.

Os cabeçalhos de programa também explicam por que um executável com símbolos removidos (stripped) ainda executa. Um linker pode remover a tabela de cabeçalhos de seção inteiramente, e `e_shoff` se torna zero. Uma ferramenta que percorre seções então não vê nada. O carregador nunca olhou para elas.

## As mesmas ideias em Mach-O

A Apple não publica especificação em prosa para Mach-O. Os cabeçalhos no código-fonte do XNU são a especificação: `EXTERNAL_HEADERS/mach-o/loader.h`, `nlist.h` e `reloc.h`. A fixture `ledger-arm64-O1.o` é o mesmo `ledger.c` compilado com `clang -target arm64-apple-macos -O1 -fno-asynchronous-unwind-tables -c`.

Um `mach_header_64` tem 32 bytes: `magic`, `cputype`, `cpusubtype`, `filetype`, `ncmds`, `sizeofcmds`, `flags`, `reserved`. O mágico é `0xfeedfacf`, `MH_MAGIC_64`. `cputype` é `0x0100000c`, `CPU_TYPE_ARM64`. `filetype` é 1, `MH_OBJECT`. `ncmds` é 5 e `sizeofcmds` é 616: os comandos de carga ocupam os 616 bytes após o cabeçalho, e cada um começa com `{cmd, cmdsize}`. A flag `0x2000` é `MH_SUBSECTIONS_VIA_SYMBOLS`.

```text
Load commands:
  0 LC_SEGMENT_64                cmdsize=472 at 0x20
  1 LC_BUILD_VERSION             cmdsize=24 at 0x1f8
  2 LC_LINKER_OPTIMIZATION_HINT  cmdsize=16 at 0x210
  3 LC_SYMTAB                    cmdsize=24 at 0x220
  4 LC_DYSYMTAB                  cmdsize=80 at 0x238
```

`LC_SEGMENT_64` (0x19) é a resposta do Mach-O a ambas as tabelas ELF. Seu `segment_command_64` tem `segname`, `vmaddr`, `vmsize`, `fileoff`, `filesize`, `maxprot`, `initprot`, `nsects` e `flags`. Em seguida, `nsects` registros do tipo `section_64`, de 80 bytes cada, seguem no mesmo comando. O comentário em `loader.h` sobre `MH_OBJECT` diz que as seções vivem "in one unnamed segment with no segment padding". A fixture mostra isso: um segmento com nome vazio, `fileoff` 648, `filesize` 456 e cinco seções.

```text
  Idx Section                    Addr   Size Offset Reloff Nreloc Type
    1 __TEXT,__text               0x0   0xd0    648   1104      6 S_REGULAR
    2 __DATA,__const             0xd0   0x28    856   1152      5 S_REGULAR
    3 __TEXT,__cstring           0xf8    0xa    896      0      0 S_CSTRING_LITERALS
    4 __TEXT,__const            0x108   0x40    912      0      0 S_REGULAR
    5 __LD,__compact_unwind     0x148   0x80    976   1192      4 S_REGULAR
```

Cada seção nomeia seu segmento pai em `segname`, então duas seções chamadas `__const` são distintas porque uma é `__DATA,__const` e a outra `__TEXT,__const`. Relocações são por seção através de `reloff` e `nreloc`, onde o ELF tem uma seção `.rela.X` separada por alvo.

Cada `relocation_info` tem 8 bytes. Um `r_address` com sinal vem primeiro. Um campo de 32 bits segue, empacotado como `r_symbolnum` (24 bits), `r_pcrel` (1), `r_length` (2), `r_extern` (1) e `r_type` (4). Os seis registros de `__text` são três pares de `ARM64_RELOC_PAGE21` e `ARM64_RELOC_PAGEOFF12`, um par por referência de tabela. Um `adrp` mais `add` em arm64 faz o que um `lea` em x86-64 faz, então cada referência precisa de dois registros. Os cinco registros de `__DATA,__const` são `ARM64_RELOC_UNSIGNED` com `r_length` 3, então cada um corrige um ponteiro absoluto de 8 bytes.

Em -O1 a compilação arm64 manteve `labels` como ponteiros simples onde a compilação x86-64 fez uma tabela relativa.

`LC_SYMTAB` (0x2) guarda `symoff` 1240, `nsyms` 17, `stroff` 1512, `strsize` 176, e 1512 mais 176 é 1688, o tamanho do arquivo. Cada `nlist_64` tem 16 bytes: `n_strx`, `n_type`, `n_sect`, `n_desc`, `n_value`. `n_type` é um campo de bits. `N_TYPE` (máscara `0x0e`) igual a `N_SECT` (`0xe`) significa definido na seção cujo ordinal baseado em 1 é `n_sect`. `N_EXT` (`0x01`) marca um símbolo externo.

`nlist_64` não tem campo de tamanho. Para obter os 24 bytes de `_percent_change` o leitor pega o endereço do próximo símbolo na mesma seção, `_grade` em `0x18`. Símbolos C carregam um `_` inicial aqui, então a função é `_percent_change`.

`LC_DYSYMTAB` (0xb) registra a mesma regra de locais-primeiro que o `sh_info` do ELF: `ilocalsym` 0, `nlocalsym` 13, `iextdefsym` 13, `nextdefsym` 4. `LC_BUILD_VERSION` (0x32) registra `platform` 1 (macOS), `minos` 26.0 e `sdk` 26.2 como inteiros empacotados `XXXX.YY.ZZ`. Esse comando é o motivo pelo qual a fixture arm64 é comitada como bytes. Uma compilação em um Mac com outro SDK produz um arquivo diferente.

O `compare_formats` do leitor coloca os dois arquivos lado a lado:

| Ideia | ELF, `ledger-x86_64-O1.o` | Mach-O, `ledger-arm64-O1.o` |
|---|---|---|
| Identidade do arquivo | `e_ident` `7f 45 4c 46`, classe 64, dados LSB | `magic` `0xfeedfacf` |
| Máquina | `e_machine` 62, `EM_X86_64` | `cputype` `0x100000c`, `CPU_TYPE_ARM64` |
| Tipo de arquivo | `e_type` 1, `ET_REL` | `filetype` 1, `MH_OBJECT` |
| Onde ficam as tabelas | `e_shoff` `0x428`, 11 cabeçalhos de seção | 5 comandos de carga, 616 bytes após o cabeçalho |
| O código | `.text` em `0x40`, tamanho `0x9f`, flags `AX` | `__TEXT,__text` em 648, tamanho `0xd0`, no segmento sem nome |
| Nomes de símbolos | `.symtab` (seção 10), nomes em `.strtab` via `sh_link` 1 | `LC_SYMTAB` `symoff` 1240, `nsyms` 17, nomes em `stroff` 1512 |
| Tamanho do símbolo | `st_size`: `percent_change` tem 16 bytes | Sem campo: próximo símbolo menos este, 24 bytes |
| Relocações | `.rela.text`, 3 registros, `R_X86_64_PC32` | `__text` `reloff` 1104, 6 registros, `PAGE21` e `PAGEOFF12` |
| Bytes da função | `percent_change`: 16 bytes em `0x40` | `_percent_change`: 24 bytes em `0x288` |

O rea lê Mach-O através de `inspect_macho`, que executa `otool -h -l`, `nm -gjU`, `dyld_info -imports -exports` e `dwarfdump --uuid` via `xcrun`. Seu leitor não precisa de nenhum deles e lê os mesmos `symoff` e `stroff` que `otool -l` imprime. A ferramenta `open_binary` do rea detecta ELF, MZ, PE e Mach-O fino ou universal a partir dos bytes mágicos. Ela também lê `e_machine` no deslocamento 18 por conta própria. Isso são os primeiros 20 bytes do que você construiu aqui. Para um arquivo sem cabeçalho, você informa `format: raw-binary`, a arquitetura e o endereço de entrada. O provedor Ghidra recusa um binário universal e pede uma fatia reduzida (thinned slice). Seu leitor faz o mesmo quando vê `0xcafebabe`.

## Construa na prática

Execute o leitor da biblioteca padrão:

```bash
cd phases/13-tools-and-protocols/32-program-anatomy-elf-from-scratch
python3 code/main.py
npx tsx code/main.ts
```

A demonstração lê `ledger-x86_64-O1.o` e imprime seu cabeçalho, seções, símbolos, relocações e mapa de deslocamentos de arquivo. Em seguida, imprime as quatro strings de bytes das funções, lê `ledger-arm64-O1.o` e imprime a tabela de comparação. Termina com os cabeçalhos de programa de `tiny-x86_64`. Linhas esperadas:

```text
percent_change: 16 bytes at file offset 0x40: 85 ff 74 09 29 fe 6b c6 64 99 f7 ff c3 31 c0 c3
grade: 46 bytes at file offset 0x50: 48 63 c7 48 69 c0 67 66 66 66 ...
entry 0x4000b0 is file offset 0xb0 through PT_LOAD
```

Passe um caminho para ler um arquivo: `python3 code/main.py code/fixtures/ledger-x86_64-O0.o`. O leitor escolhe ELF ou Mach-O pelos quatro primeiros bytes.

Leia `code/main.py` nesta ordem:

1. `ElfFile._read_header()` verifica o mágico, classe, ordem de bytes e tamanhos de entrada, depois desempacota o cabeçalho.
2. `ElfFile._read_sections()` e `read_cstring()` leem a tabela de cabeçalhos de seção e resolvem nomes através de `e_shstrndx`.
3. `ElfFile._read_symbols()` divide `st_info`, resolve nomes através de `sh_link` e mantém legíveis os índices de seção reservados.
4. `ElfFile._read_relocations()` percorre cada seção `SHT_RELA`, divide `r_info` e nomeia tipos da Tabela 4.9.
5. `ElfFile.function_span()` e `function_bytes()` transformam um símbolo em um intervalo de arquivo e nos bytes dentro dele.
6. `ElfFile.file_offset_map()` ordena cada estrutura por deslocamento e preenche o espaço inativo.
7. `ElfFile._read_program_headers()` e `address_to_file_offset()` lidam com executáveis.
8. `MachOFile` lê o cabeçalho, os comandos de carga, `LC_SEGMENT_64` com suas seções, `LC_SYMTAB`, `LC_BUILD_VERSION` e relocações por seção.
9. `compare_formats()` nomeia a mesma ideia em ambos os arquivos com os valores lidos de cada um.

## Use na prática

Importe o leitor a partir de lições posteriores com `from main import ElfFile` após adicionar o diretório `code` desta lição ao `sys.path`. A lição 33 pede a ele `function_bytes` e `relocations_for(".text")`. A lição 35 registra sua saída como evidência observada. A lição 36 pede a ele os deslocamentos de relocação para mascarar antes de uma comparação de bytes.

Compile seu próprio C em um objeto com o mesmo comando `clang -target x86_64-unknown-linux-gnu -c` e execute o leitor nele. Adicione um nome de relocação apenas quando a psABI x86-64 Tabela 4.9 o listar. Adicione um tipo de seção apenas quando a gABI ou o toolchain produtor o documentar. Quando o leitor encontra um valor para o qual não tem nome, ele imprime o número em hexadecimal em vez de adivinhar.

## Laboratório interativo

### Lab A: o cabeçalho à mão

A partir do diretório `code`, abra o Python:

```bash
cd phases/13-tools-and-protocols/32-program-anatomy-elf-from-scratch/code
python3 -q
```

Execute:

```python
import struct
from main import ElfFile, FIXTURES
data = (FIXTURES / "ledger-x86_64-O1.o").read_bytes()
data[:4], data[4], data[5]
struct.unpack_from("<HHIQQQIHHHHHH", data, 16)
elf = ElfFile(data)
elf.header.e_shoff, elf.header.e_shnum, elf.sections[elf.header.e_shstrndx].name
```

A tupla mostra `e_type` 1, `e_machine` 62 e `e_shoff` 1064, que é `0x428`. A última linha mostra que a seção 1, `.strtab`, guarda os nomes das seções.

### Lab B: a tabela de valores por trás do switch

```python
rodata = elf.section_bytes(elf.section(".rodata"))
[int.from_bytes(rodata[i : i + 4], "little") for i in range(0x14, 0x28, 4)]
[int.from_bytes(rodata[i : i + 8], "little") for i in range(0x28, 0x50, 8)]
[r for r in elf.relocations_for(".text") if r.symbol == ".rodata"]
```

Ambas as tabelas leem `1, 2, 3, 4, 4`. Verifique-as contra `ledger.c`: `grade(65)` calcula `65 / 10 - 6 = 0` e lê a entrada 0, que é 1, o valor de `case 6`. `grade(100)` lê a entrada 4, que é 4, o valor compartilhado por `case 10` e `case 9`.

### Lab C: três compilações de um código-fonte

```python
for level in ("O0", "O1", "O2"):
    obj = ElfFile.from_path(FIXTURES / f"ledger-x86_64-{level}.o")
    print(level, [s.name for s in obj.sections if s.name in (".data", ".rodata")])
    print(level, sorted({r.type_name for r in obj.relocations}))
    print(level, {s.name: s.st_size for s in obj.symbols if s.type == "FUNC"})
```

O objeto -O0 tem uma seção `.data` e três tipos de relocação. Os objetos -O1 e -O2 não têm `.data` e têm um tipo. `total` tem 66 bytes em -O0, 31 em -O1 e 140 em -O2.

### Lab D: a mesma função em Mach-O

```python
from main import MachOFile
macho = MachOFile.from_path(FIXTURES / "ledger-arm64-O1.o")
[(c.name, c.cmdsize) for c in macho.load_commands]
macho.function_span("_percent_change")
macho.function_bytes("_percent_change")[:4].hex()
```

O intervalo (span) é de 24 bytes no deslocamento de arquivo 648. Os quatro primeiros bytes são `a0000034`, a forma little-endian da instrução `0x340000a0`, que `llvm-objdump -d` imprime como `cbz w0, 0x14`. Essa é a guarda `before == 0`, o mesmo teste que a compilação x86-64 codifica como `85 ff 74 09`.

## Laboratório prático

Estenda o leitor a um programa vinculado. Em uma máquina Linux x86-64, compile `clang -O1 -shared -fPIC code/fixtures/ledger.c -o libledger.so` e `clang -O1 code/fixtures/ledger.c -o ledger_main` com um `main` que você adicionar, e então execute o leitor em ambos.

Requisitos:

- Leia `.dynsym` com o mesmo layout `Elf64_Sym`, já que `SHT_DYNSYM` é 11 e o registro permanece inalterado.
- Leia `.dynamic` como registros `Elf64_Dyn` de `d_tag` e `d_val`, e nomeie `DT_NEEDED`, `DT_STRTAB`, `DT_SYMTAB`, `DT_RELA` e `DT_JMPREL` a partir da página "Dynamic Section" da gABI.
- Liste os símbolos indefinidos com `st_shndx` `SHN_UNDEF` como as importações, e os registros `R_X86_64_JUMP_SLOT` em `.rela.plt` como os pontos de chamada que os alcançam.
- Mapeie cada segmento `PT_LOAD` para as seções que ele contém, usando a regra da gABI de que "an object file segment contains one or more sections".
- Prove com `address_to_file_offset` que os bytes de cada função definida no objeto compartilhado são os bytes que `function_bytes` retorna.
- Capture o texto de `llvm-objdump -h -t -r -p` e `llvm-objdump -T` para ambos os arquivos em `code/fixtures/` e compare o leitor contra eles nos testes.

Sucesso significa que a lista de importações, o mapa de segmentos e cada intervalo de função concordam com a saída capturada da ferramenta, sem nenhuma ferramenta executada durante os testes.

## Laboratório avaliado

Cinco perguntas sobre as fixtures desta lição. Encontre cada resposta com o código que você construiu e depois escreva-a em `code/lab_answers.json`. Escreva números como números ou como strings hexadecimais como `"0x40"`, e listas como listas JSON.

1. `t1`: e_shoff de ledger-x86_64-O1.o, como um número.
2. `t2`: st_size de percent_change em ledger-x86_64-O1.o.
3. `t3`: deslocamento de arquivo de .text em ledger-x86_64-O1.o, como hex.
4. `t4`: nomes de tipos de relocação em ledger-x86_64-O0.o, ordenados, como uma lista.
5. `t5`: os cinco valores int em .rodata+0x14 em ledger-x86_64-O1.o, como uma lista.

Verifique suas respostas:

```bash
cd phases/13-tools-and-protocols/32-program-anatomy-elf-from-scratch
python3 code/lab.py
npx tsx code/lab.ts
```

O verificador calcula cada valor esperado a partir de `code/main.py` nas fixtures comitadas. Ele imprime `PASS`, `FAIL` ou `TODO` para cada tarefa e uma pontuação, e sai com 0 somente quando todas as cinco passam. `python3 code/lab.py my-answers.json` verifica outro arquivo. `code/tests/test_lab.py` prova que o verificador aceita as respostas certas e rejeita uma errada.

### Veja rodando

A máquina [Inside a Decompiler](https://aiengineeringfromscratch.com/inside-a-decompiler) executa esta lição como suas duas primeiras estações. O carretel lê o cabeçalho do arquivo objeto que guarda `percent_change`, e o gabinete abre `.text` e lê o símbolo. Desligue Symbols para ver quais fatos a tabela de símbolos carregava.

## Artefato da lição

Esta lição produz `outputs/skill-program-anatomy-elf-from-scratch.md`. Use-o com Claude, Cursor, Codex, OpenClaw, Hermes ou qualquer agente que leia SKILL.md. A skill transforma um objeto ou executável compilado que o usuário construiu em um relatório de layout. O relatório fornece o intervalo de arquivo de cada estrutura, símbolo e relocação, verificado contra a saída capturada da ferramenta.

## Verifique

Execute a demonstração e a suíte determinística:

```bash
cd phases/13-tools-and-protocols/32-program-anatomy-elf-from-scratch
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

A suíte prova:

- cada índice de seção, nome, tamanho, endereço e tipo corresponde ao texto capturado de `llvm-objdump -h` para os três objetos x86-64 e o executável minúsculo
- cada valor de símbolo, ligação, tipo, seção, tamanho e nome corresponde ao texto capturado de `llvm-objdump -t`
- cada deslocamento de relocação, nome de tipo, símbolo e adendo corresponde ao texto capturado de `llvm-objdump -r`, incluindo `R_X86_64_PLT32` e `R_X86_64_64` em -O0
- ambos os cabeçalhos de programa de `tiny-x86_64` correspondem ao texto capturado de `llvm-objdump -p`, e os objetos não têm nenhum
- `percent_change` tem 16 bytes no deslocamento de arquivo `0x40` com os bytes esperados, e toda função fica dentro de `.text`
- o mapa de deslocamentos de arquivo cobre cada byte de cada fixture uma vez, com as três lacunas de alinhamento do objeto -O1 em seus lugares
- o ponto de entrada de `tiny-x86_64` mapeia para o deslocamento de arquivo `0xb0` através de `PT_LOAD`, e um objeto relocável recusa o mapeamento de endereço
- o cabeçalho Mach-O, cada comando de carga, o segmento, as cinco seções, `LC_SYMTAB` e `LC_BUILD_VERSION` correspondem ao texto capturado de `--private-headers`
- os símbolos Mach-O e as 15 relocações correspondem ao texto capturado de `llvm-objdump`, e `_percent_change` tem 24 bytes no deslocamento 648
- um número mágico errado, uma classe de 32 bits, um arquivo big-endian, uma tabela truncada, um binário universal e um arquivo-fonte C lançam `FormatError`
- `build_tiny_elf.py` reproduz o `tiny-x86_64` comitado byte a byte
- o módulo de figura `site/figures-re-32.js` carrega os bytes exatos de `ledger-x86_64-O1.o`

## Modos de falha em produção

| Falha | O que a leitura fraca relata | O que o leitor deve provar |
|---|---|---|
| `st_value` usado como deslocamento de arquivo | "`percent_change` is at 0" | O deslocamento é `sh_offset + st_value - sh_addr`, aqui `0x40` |
| Preenchimento contado como código | "`grade` is 48 bytes" | `st_size` é 46 e o `66 90` depois dele não pertence a nenhum símbolo |
| Nomes de seção lidos da tabela errada | Nomes ilegíveis ou uma exceção | `e_shstrndx` nomeia a tabela, aqui seção 1 |
| `sh_size` confiado para `SHT_NOBITS` | Uma leitura além do fim do arquivo | `.bss` não tem bytes no arquivo e o mapa a ignora |
| Bytes zero lidos como operando | "`lea 0(%rip)`" | O registro `.rela.text` em `0x36` nomeia `.rodata+0x10` |
| Adendo lido como deslocamento alvo | "the table starts at `0x10`" | `S + A - P` com o fim da instrução dá `0x14` |
| Seções percorridas em um executável stripped | "the file has no code" | `PT_LOAD` mapeia todo endereço que o carregador usa |
| Endereço vinculado tratado como endereço em execução | Um deslocamento errado sob uma base aleatória | O deslocamento de arquivo de `PT_LOAD` é a coordenada estável |
| Seção Mach-O buscada apenas por `sectname` | Duas seções `__const` colapsam em uma | `segname,sectname` é o nome |
| Campo de tamanho esperado em `nlist_64` | Uma exceção ou zero bytes | O próximo símbolo na mesma seção encerra a função |
| Binário universal lido como um Mach-O | "magic `0xcafebabe` is unknown" | Recuse-o e peça uma fatia reduzida |
| Objeto arm64 recompilado em outro Mac | "the fixture changed" | `LC_BUILD_VERSION` registra o SDK, então os bytes comitados são a fixture |

## Regra operacional

Leia o cabeçalho em que você pode confiar, siga os deslocamentos que ele guarda e nomeie cada campo a partir da especificação que o define. Mantenha a saída da ferramenta contra a qual você comparou como uma fixture comitada, para que a comparação rode sem a ferramenta. Quando um valor não tiver nome na especificação, imprima o número. O leitor que você pode verificar byte a byte é aquele sobre o qual toda lição posterior se constrói.

## Leitura adicional

- [System V gABI, chapter 4: Object Files](https://www.sco.com/developers/gabi/latest/ch4.intro.html) e as páginas [ELF Header](https://www.sco.com/developers/gabi/latest/ch4.eheader.html), [Sections](https://www.sco.com/developers/gabi/latest/ch4.sheader.html), [Symbol Table](https://www.sco.com/developers/gabi/latest/ch4.symtab.html) e [Relocation](https://www.sco.com/developers/gabi/latest/ch4.reloc.html)
- [System V gABI, chapter 5: Program Header](https://www.sco.com/developers/gabi/latest/ch5.pheader.html) e [Dynamic Linking](https://www.sco.com/developers/gabi/latest/ch5.dynamic.html)
- [System V ABI, AMD64 Architecture Processor Supplement](https://gitlab.com/x86-psABIs/x86-64-ABI), Table 4.9 Relocation Types
- [Apple XNU `loader.h`](https://github.com/apple-oss-distributions/xnu/blob/main/EXTERNAL_HEADERS/mach-o/loader.h), [`nlist.h`](https://github.com/apple-oss-distributions/xnu/blob/main/EXTERNAL_HEADERS/mach-o/nlist.h) e [`reloc.h`](https://github.com/apple-oss-distributions/xnu/blob/main/EXTERNAL_HEADERS/mach-o/reloc.h)
- [17 U.S.C. 1201](https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title17-section1201&num=0&edition=prelim) e [Directive 2009/24/EC](https://eur-lex.europa.eu/eli/dir/2009/24/oj/eng)
- [Sega v. Accolade, 977 F.2d 1510](https://law.resource.org/pub/us/case/reporter/F2/977/977.F2d.1510.92-15655.html) e [Sony v. Connectix, 203 F.3d 596](https://law.resource.org/pub/us/case/reporter/F3/203/203.F3d.596.99-15852.html)
- [rea 6.5.0 `docs/binary-diagnostics.md`](https://github.com/morluto/rea/blob/rea-agents-6.5.0/docs/binary-diagnostics.md) e [`docs/ghidra-provider.md`](https://github.com/morluto/rea/blob/rea-agents-6.5.0/docs/ghidra-provider.md)
