# Além do Código Nativo: Bytecode Python, JVM, .NET e WebAssembly

> Um arquivo de bytecode é um programa mais as notas do compilador sobre ele, e esta lição constrói os leitores que mostram quais notas cada contêiner preserva.

**Tipo:** Construção
**Linguagens:** Python, TypeScript, Java, C#, texto WebAssembly
**Pré-requisitos:** Phase 13 · 32 (ELF from scratch), 33 (disassembly and control flow)
**Tempo:** ~150 minutos

## Objetivos de aprendizagem

- Ler o cabeçalho `.pyc` de 16 bytes da PEP 552 e fazer unmarshal do objeto de código sem o módulo `marshal`, para arquivos escritos por quatro versões do interpretador.
- Analisar um arquivo class da JVM pelo Capítulo 4 da JVMS: constant pool, campos, métodos, o atributo `Code` e as tabelas que `javac -g` adiciona.
- Fazer disassembly dos opcodes da JVM em `Ledger.class` e provar a listagem contra `javap -c` em quatro compilações do mesmo código-fonte.
- Ler um módulo WebAssembly seção por seção, decodificar cada corpo de função e provar o resultado contra `wasm-objdump -d`.
- Percorrer os metadados ECMA-335 de um assembly .NET a partir do diretório de dados PE até as linhas `MethodDef` e o CIL de cada método, conferido contra a biblioteca leitora que o ILSpy usa.
- Medir, para uma função em cinco contêineres, quais nomes, tipos e estrutura de controle cada formato preserva e quais perde.

## O problema

Você compilou `ledger.py` e encontrou `ledger.cpython-314.pyc` em `__pycache__`. Perguntou a um agente o que o arquivo contém. O agente executou um descompilador. A ferramenta imprimiu `Unsupported opcode` e uma linha que dizia `# WARNING: Decompyle incomplete`. O agente concluiu que o arquivo estava ofuscado.

O arquivo não estava ofuscado. Seus dois primeiros bytes são `2b 0e`, a palavra little-endian 3627. Esse é o número que o CPython 3.14 escreve, e as tabelas de opcodes do descompilador param na 3.13. A ferramenta estava desatualizada. O agente não leu o cabeçalho, então não conseguiu perceber a diferença.

A Lição 33 mostrou o que o código nativo perde: nomes de parâmetros, tipos e o `switch` que virou uma tabela de saltos. Contêineres de bytecode perdem menos, e cada um perde algo diferente. Um pyc preserva todo nome de variável e nenhum tipo. Um arquivo class preserva tipos e só preserva nomes locais quando você pede. Um módulo Wasm preserva a estrutura de controle e descarta nomes a menos que uma seção customizada os carregue. Um assembly .NET preserva nomes de parâmetros em uma tabela e deixa nomes locais para um arquivo separado. Você não pode julgar a saída de um descompilador em nenhum deles até saber quais notas o contêiner tinha de partida.

Esta lição constrói quatro leitores na biblioteca padrão do Python. Cada um lê o contêiner a partir do seu primeiro byte, lista uma função e é conferido contra a própria ferramenta do formato em fixtures que você compilou. A última seção coloca `grade` de `ledger` lado a lado em todos os cinco contêineres.

```figure
re-43-five-containers
```

## O cabeçalho pyc são quatro palavras

A PEP 552 define o cabeçalho como quatro palavras de 32 bits. A primeira é o número mágico. A segunda é um campo de bits. Bit 0 ligado significa que o arquivo é baseado em hash. Bit 1 ligado significa `check_source`: o interpretador calcula o hash do código-fonte na importação e compara. Com o bit 0 desligado, as palavras três e quatro são o mtime do código-fonte e o tamanho do código-fonte. Com o bit 0 ligado, elas guardam um SipHash de 64 bits do código-fonte.

O número mágico vive em `Include/internal/pycore_magic_number.h`. Sua regra desde a 3.11 é que o Python 3.n começa em 2900 + 50n, e cada mudança de bytecode dentro de um ciclo de lançamento soma um. O token armazenado é o número de 16 bits seguido por `\r\n`, portanto um pyc aberto em modo texto recebe um mágico errado. Os valores finais são 3495 para 3.11, 3531 para 3.12, 3571 para 3.13, 3627 para 3.14 e 3666 para 3.15. O Python 3.15.0 foi lançado em 2026-10-09 e não está instalado na máquina que construiu estas fixtures, portanto seu número vem do arquivo de cabeçalho e não de um arquivo aqui.

As fixtures guardam dois arquivos pyc por interpretador. `compile_pyc.py` os escreveu com `py_compile.compile(..., dfile="ledger.py")` para que o nome de arquivo armazenado seja `ledger.py` e não o caminho da máquina de compilação. Os primeiros 16 bytes dos arquivos 3.14:

```text
checked-hash   2b 0e 0d 0a  03 00 00 00  c7 16 c7 fc c5 1d 81 01
timestamp      2b 0e 0d 0a  00 00 00 00  8d 60 cf 6a  f1 01 00 00
```

Leia o cabeçalho timestamp palavra por palavra. `03 00 00 00` ou `00 00 00 00` é a palavra de flags. `8d 60 cf 6a` é 0x6acf608d = 1791975565, o mtime de `ledger.py` quando o arquivo foi compilado. `f1 01 00 00` é 497, o tamanho do código-fonte. O arquivo checked-hash carrega flags 3 e oito bytes de hash no lugar. Os quatro interpretadores concordam em tudo no cabeçalho, exceto na palavra mágica:

| Interpretador | Bytes mágicos | Palavra | Bytes do arquivo | Bytes de `grade.co_code` | Instruções de `grade` |
|---|---|---|---|---|---|
| 3.11.14 | `a7 0d 0d 0a` | 3495 | 1054 | 80 | 31 |
| 3.12.12 | `cb 0d 0d 0a` | 3531 | 937 | 62 | 26 |
| 3.13.12 | `f3 0d 0d 0a` | 3571 | 943 | 70 | 26 |
| 3.14.6 | `2b 0e 0d 0a` | 3627 | 965 | 96 | 35 |

`read_pyc_header()` em `code/main.py` retorna esses campos e nomeia a versão a partir da palavra. `importlib.util.MAGIC_NUMBER` dá os mesmos quatro bytes para o interpretador em execução. `python3 code/main.py compare` compila o código-fonte com todo `python3.11` a `python3.15` encontrado no `PATH`. Para cada um ele imprime o cabeçalho que nosso leitor vê ao lado dos fatos que o interpretador relata sobre si mesmo.

## Marshal escreve o objeto de código campo por campo

O byte 16 de toda fixture é `e3`. Isso é `0x80 | ord('c')`: o código de tipo marshal para um objeto de código com `FLAG_REF` ligado, que diz ao leitor para lembrar do objeto para referências `r` posteriores. A documentação do marshal diz que o formato é não documentado de propósito e que objetos de código não são compatíveis entre versões. Ambas as afirmações são verdadeiras, e o formato ainda é pequeno o suficiente para ler. `Python/marshal.c` lista os códigos de tipo: `N` None, `i` um int de 32 bits, `s` bytes, `z` e `Z` strings ASCII curtas, `(` e `)` tuplas, `c` um objeto de código, `r` uma referência reversa. Contêineres reservam seu slot de referência antes dos seus filhos, portanto o leitor faz o mesmo.

`w_complex_object()` escreve um objeto de código em ordem fixa. Para 3.11 a 3.15 é `argcount`, `posonlyargcount`, `kwonlyargcount`, `stacksize`, `flags` como ints de 32 bits, depois `code`, `consts`, `names`, `localsplusnames`, `localspluskinds`, `filename`, `name`, `qualname` como objetos, depois `firstlineno`, depois `linetable` e `exceptiontable`. Decodifique o objeto de código do módulo do arquivo 3.14 à mão a partir do byte 17:

```text
00 00 00 00   argcount 0
00 00 00 00   posonlyargcount 0
00 00 00 00   kwonlyargcount 0
01 00 00 00   stacksize 1
00 00 00 00   flags 0
f3 22 00 00 00   tipo 's' com FLAG_REF, 34 bytes de co_code seguem
80 00  52 06  74 00  52 01  17 00  74 01 ...
```

Os bytes de código são dois por instrução: `80 00` é `RESUME 0`, `52 06` é `LOAD_CONST 6`, `74 00` é `STORE_NAME 0` e `17 00` é `MAKE_FUNCTION`. A listagem 3.14 nas fixtures imprime as mesmas cinco instruções em nível de módulo. Depois de `code` vêm as constantes, que guardam os quatro objetos de código aninhados, e depois delas `names`: `('LABELS', 'percent_change', 'grade', 'total', 'grade_label')`.

`Unmarshaller` em `code/main.py` lê esse layout e o mais antigo que 3.9 e 3.10 usavam, onde `nlocals`, `varnames`, `freevars` e `cellvars` eram campos separados. Ele constrói um `CodeObject` com os mesmos nomes de atributo que o objeto real tem. `varnames` filtra `localsplusnames` pelo bit `CO_FAST_LOCAL` de `localspluskinds`. Para `grade` em cada um dos quatro arquivos ele retorna `('score', 'bucket')`, `firstlineno` 10 e um `linetable` não vazio. O teste `test_unmarshaller_agrees_with_the_running_interpreter` compara cada campo com `marshal.loads()` no arquivo que o interpretador em execução escreveu. Os outros três arquivos são legíveis pelo nosso código e ilegíveis por `marshal` sob este interpretador.

## Quatro interpretadores, quatro bytecodes para grade

A documentação de `dis` traz um aviso em toda versão: bytecode é um detalhe de implementação do CPython e nenhuma garantia é feita de que permaneça igual. As fixtures mostram o que isso significa para onze linhas de Python. `python3.1N -m dis ledger.py` foi capturado para cada interpretador.

Em 3.11 `grade` começa assim:

```text
 11           2 LOAD_FAST                0 (score)
              4 LOAD_CONST               1 (10)
              6 BINARY_OP                2 (//)
             10 STORE_FAST               1 (bucket)
 12          12 LOAD_FAST                1 (bucket)
             14 LOAD_CONST               2 (9)
             16 COMPARE_OP               5 (>=)
             22 POP_JUMP_FORWARD_IF_FALSE     2 (to 28)
```

`BINARY_OP` fica no deslocamento 6 e a próxima instrução em 10. Os dois bytes entre elas são uma entrada de cache inline da PEP 659, o interpretador adaptativo especializador. `COMPARE_OP` em 16 é seguido por 22, portanto ele possui duas entradas de cache. Os caches ficam ocultos a menos que você passe `show_caches=True`. A 3.12 substitui `LOAD_CONST` mais `RETURN_VALUE` por `RETURN_CONST`, renomeia o salto para `POP_JUMP_IF_FALSE` e encolhe `grade` de 80 para 62 bytes. A 3.13 imprime rótulos `L1` a `L4` em vez de deslocamentos e dá à CLI `-C` para caches e `-O` para deslocamentos. A 3.14 remove `RETURN_CONST` novamente, adiciona `LOAD_SMALL_INT` e `LOAD_FAST_BORROW` e insere `NOT_TAKEN` após cada salto condicional:

```text
 12         20       LOAD_FAST_BORROW         1 (bucket)
            22       LOAD_SMALL_INT           9
            24       COMPARE_OP             188 (bool(>=))
            26       CACHE                    0 (counter: 0)
            28       POP_JUMP_IF_FALSE        3 (to L1)
            30       CACHE                    0 (counter: 0)
            32       NOT_TAKEN
```

A listagem `-C -O` mostra 13 entradas `CACHE` dentro de `grade`: cinco após `BINARY_OP`, uma após cada `COMPARE_OP`, uma após cada `POP_JUMP_IF_FALSE`. A fixture adaptativa mostra para que servem os caches. Após 200 chamadas, `dis.dis(grade, adaptive=True)` imprime `RESUME_CHECK` e `COMPARE_OP_INT` onde a listagem simples tinha `RESUME` e `COMPARE_OP`, e `total` mostra `FOR_ITER_LIST`, `BINARY_OP_ADD_INT` e `JUMP_BACKWARD_NO_JIT`. As formas especializadas vivem nos mesmos bytes `co_code`. Um pyc nunca as contém, porque a especialização acontece em memória.

É por isso que os descompiladores têm tetos de versão. uncompyle6 3.9.3 declara que aceita bytecode do Python 1.0 ao 3.8. decompyle3 3.9.3 lê 3.7 e 3.8. xdis 6.3.0, o disassembler multi-versão por trás de ambos, lê até a 3.13. pycdc tem tabelas de opcodes até `python_3_13.cpp` em seu arquivo de build, e em um opcode desconhecido imprime `Unsupported opcode` e marca a saída como incompleta. PyLingual reivindica todas as versões lançadas desde a 3.6 e usa interpretadores de 3.8 a 3.15 para recompilar e verificar sua própria saída. Para um arquivo 3.14, os três primeiros recusam ou falham, e apenas os dois últimos se aplicam. Leia a palavra mágica antes de escolher uma ferramenta.

## O arquivo class guarda um dicionário de si mesmo

A JVMS Java SE 25, seção 4.1, dá o layout como uma estrutura: `magic`, `minor_version`, `major_version`, `constant_pool_count`, o constant pool, `access_flags`, `this_class`, `super_class`, interfaces, fields, methods, attributes. O mágico é `0xCAFEBABE`. Uma máquina virtual Java SE 25 aceita versões principais 45 até 69, e uma menor de 65535 marca um arquivo de preview-feature. Os primeiros dez bytes de `Ledger-g.class` são `ca fe ba be 00 00 00 41 00 5e`: major 65 é Java 21, e `0x5e` = 94 é a contagem do constant pool. `Ledger-jdk25.class`, compilado pelo javac 25.0.2 a partir do mesmo código-fonte, começa `ca fe ba be 00 00 00 45`: major 69.

O constant pool é onde o arquivo class guarda seu próprio dicionário. A entrada `#13` na compilação `-g` é um `Methodref` que aponta para a classe `#8` e nome-e-tipo `#14`. Seguir os índices dá `Ledger.grade:(I)I`, que é exatamente o que `javap -v` imprime após `//`. O descritor `(I)I` é um parâmetro `int` e um resultado `int`. `([I)I` em `total` diz que o parâmetro é um array de `int`. Todo método, campo e classe que o código toca tem tal entrada, e o verificador na seção 4.10 recusa um arquivo cujas instruções discordem delas. A classe `ClassFile` em `code/main.py` lê todas as 17 tags de constante da tabela 4.4 e trata um `Long` ou `Double` como dois slots. Ela levanta erro em uma tag desconhecida e em bytes após o último atributo.

Atributos ficam pendurados na classe, em cada campo, em cada método e no próprio atributo `Code`. A JVMS diz que a máquina virtual deve ignorar atributos que não conhece, razão pela qual tabelas de debug podem ser adicionadas ou descartadas sem alterar o corpo de um método. O manual do javac diz que `-g` gera toda informação de debug incluindo variáveis locais, que o padrão gera números de linha e o arquivo-fonte apenas, e que `-g:none` não gera nada. As três compilações medem isso:

| Compilação | Bytes | Contagem do constant pool | `LineNumberTable` | `LocalVariableTable` | `SourceFile` | Bytes de código de `grade` |
|---|---|---|---|---|---|---|
| `javac -g` | 1832 | 94 | 7 métodos | 6 métodos | sim | 50 |
| `javac` | 1581 | 82 | 7 métodos | nenhuma | sim | 50 |
| `javac -g:none` | 1404 | 79 | nenhuma | nenhuma | não | 50 |

Os 50 bytes de código de `grade` são idênticos nos três arquivos, e o teste verifica isso. O que `-g` adiciona para `grade` é uma linha `LocalVariableTable`: início 0, comprimento 50, slot 0, nome `score`, descritor `I`. Sem ela um descompilador vê o slot 0 do tipo `int` e tem que inventar um nome. `StackMapTable` permanece em toda compilação porque o verificador precisa dela, e o atributo `BootstrapMethods` permanece porque `main` concatena strings através de `invokedynamic`.

## Decodifique tableswitch à mão

O Capítulo 6 da JVMS define cada instrução como um byte de opcode e os operandos que esse opcode nomeia. Deslocamentos de desvio são valores com sinal de 16 bits relativos ao endereço do opcode de desvio, o que difere de x86-64, onde o deslocamento é relativo à próxima instrução. `tableswitch` e `lookupswitch` começam com zero a três bytes de preenchimento para que seus operandos de 32 bits comecem em um endereço múltiplo de quatro.

Os bytes de `grade` a partir do pc 4 em `Ledger-g.class`:

```text
aa                 tableswitch em pc 4
00 00 00           preenchimento até pc 8
00 00 00 2c        default: 4 + 44 = 48
00 00 00 06        low 6
00 00 00 0a        high 10
00 00 00 2a        case 6:  4 + 42 = 46
00 00 00 28        case 7:  4 + 40 = 44
00 00 00 26        case 8:  4 + 38 = 42
00 00 00 24        case 9:  4 + 36 = 40
00 00 00 24        case 10: 4 + 36 = 40
```

Trinta e seis bytes, uma instrução e todo o `switch (score / 10)` com seu caso compartilhado para 9 e 10. A compilação nativa do mesmo `switch` na lição 33 precisou de uma verificação de limites, um `lea`, um `movslq`, um `add`, um salto indireto e cinco relocações em outra seção. Aqui os alvos estão na instrução, e também o fato de que pertencem juntos.

`disassemble_jvm()` cobre todos os 202 opcodes definidos com suas larguras de operando, segue a regra de preenchimento e renderiza operandos do jeito que `javap` faz. `compare_with_javap()` analisa o texto capturado de `javap -c -p`, incluindo o bloco multi-linha `tableswitch`, e verifica deslocamento, mnemônico e operando para cada instrução. Todas as quatro compilações concordam em 108 de 108 instruções. O teste `test_branch_offsets_are_relative_to_the_branch_instruction` verifica `ifne` no pc 1 caindo em 6, `if_icmpge` em 13 caindo em 33 e `goto` em 30 voltando para 10.

O radare2 6.2.4, compilado do código-fonte para estas lições, lê o mesmo arquivo. `rabin2 -I` relata `arch java`, `lang java 21`, `linenum true` e `lsyms true`, que é a leitura dele da versão e das duas tabelas de debug. `pd 14 @ sym.Ledger.grade` imprime o `tableswitch` com setas para seus cinco alvos. Ele também imprime `Unable to parse code attribute: 2` neste arquivo, o que é uma limitação que a própria ferramenta nomeia e um motivo para manter `javap` como oráculo. Descompiladores para esse formato são maduros em comparação com Python. O CFR 0.152 tem licença MIT. Procyon 0.6.0 e Vineflower 1.12.0 são Apache-2.0, e o Vineflower é um fork do Fernflower com suporte a Java 21. O próprio Fernflower vive dentro do repositório IntelliJ Community. O JADX 1.5.6 cobre o formato Android DEX, e o JD-GUI teve seu último lançamento em 2019. Harrand, Soto-Valero, Monperrus e Baudry mediram oito deles em 2020. O melhor produziu saída sintaticamente correta para 84% das classes e semanticamente equivalente para 78%. Seu meta-descompilador recuperou 37,6% das classes que nenhuma ferramenta isolada tratou. Tipos, nomes e pilhas verificadas tornam o formato descompilável. Eles não tornam nenhum descompilador completo.

## Um módulo Wasm é uma lista de seções

A especificação principal define um módulo como o preâmbulo `00 61 73 6d 01 00 00 00`, a string `\0asm` e versão 1, seguido por seções. Cada seção é um byte de id, um tamanho `u32` em LEB128 e seu conteúdo. Ids 1 a 13 são as seções conhecidas, cada uma no máximo uma vez e em ordem. Id 0 é uma seção customizada com um nome, permitida em qualquer lugar. Todos os inteiros são LEB128, então `e4 00` é 100 e `80 08` é 1024. `wasm-objdump -h` em `ledger.wasm` lista sete seções, e `WasmModule` encontra as mesmas sete com os mesmos deslocamentos de payload:

| Seção | Payload | Contagem | O que guarda para ledger |
|---|---|---|---|
| Type | 10 a 26 | 3 | `(i32) -> nil`, `(i32, i32) -> i32`, `(i32) -> i32` |
| Import | 28 a 39 | 1 | `env.log` com tipo 0 |
| Function | 41 a 46 | 4 | índice de tipo para cada função definida |
| Memory | 48 a 51 | 1 | uma página, sem máximo |
| Export | 53 a 110 | 5 | `memory` e os quatro nomes de função |
| Code | 113 a 271 | 4 | corpos de 23, 63, 44 e 23 bytes |
| Data | 273 a 290 | 1 | `F\0D\0C\0B\0A\0` no deslocamento 1024 |

A divisão entre as seções Function e Code existe para que um navegador possa começar a compilar antes que o arquivo inteiro chegue. Cada entrada de código é um tamanho, um vetor de declarações locais e uma expressão. Para `grade` o vetor de locais é `01 7f`: um grupo de um `i32`. Esse é `bucket`, com seu tipo e sem seu nome.

O fluxo de controle é estruturado por construção. A especificação diz que desvios só podem ter como alvo construções `block`, `loop` ou `if` envolventes. Rótulos são indexados por profundidade de aninhamento. `br_table` executa um desvio indireto através de um operando que indexa uma lista de rótulos. Decodifique o switch de `grade` no deslocamento de arquivo `0xa3`:

```text
0e                  br_table
0b                  11 rótulos seguem
04 04 04 04 04 04   buckets 0 a 5: rótulo 4, o bloco mais externo, retorna 0
03 02 01 00         buckets 6, 7, 8, 9: rótulos 3, 2, 1, 0
00                  bucket 10: rótulo 0, compartilhado com 9
04                  rótulo padrão 4
```

Cada rótulo é uma profundidade. Rótulo 0 é o `block` mais interno, e o código após seu `end` é `i32.const 4` seguido por `br 4` para fora do bloco de resultado. As seis instruções `block` antes da tabela, os onze rótulos e as cinco instruções `br` após ela são o `switch` inteiro, e um validador rejeita qualquer desvio que saia da estrutura. `disassemble_wasm()` rastreia a profundidade para que a listagem indente como `wasm-objdump`, cobre todo opcode de um byte de `unreachable` a `i64.extend32_s` e casa com o `wasm-objdump -d` capturado em 77 de 77 instruções para ambas as compilações.

Nomes são a única coisa que um módulo simples descarta. `wasm-objdump` ainda imprime `<grade>` porque a seção Export mapeia essa string para o índice de função 2, e o leitor faz o mesmo. Nomes locais não existem em lugar nenhum no arquivo de 290 bytes. `wat2wasm --debug-names` adiciona uma seção customizada chamada `name` com subseções para o nome do módulo, nomes de funções e nomes locais. O arquivo cresce para 425 bytes. O leitor encontra `{0: 'score', 1: 'bucket'}` para a função 2 e `{0: 'values', 1: 'count', 2: 'sum', 3: 'i'}` para a função 3. `wasm-strip` remove a seção novamente. O repositório tool-conventions descreve mais dois portadores. DWARF pode ser embutido como seções customizadas `.debug_*`. Uma seção customizada `sourceMappingURL` pode apontar para um source map cujos números de coluna são deslocamentos de bytes no binário.

O ferramental se moveu durante 2026. wabt 1.0.42, lançado em 2026-09-15, removeu `wasm-decompile`, e a compilação Homebrew nesta máquina tem exatamente as onze ferramentas restantes. wasm-tools 1.261.0 fornece `print`, `objdump` e `demangle`. Binaryen version_133 fornece `wasm-dis`. O radare2 6.2.4 também lê o módulo. Seu `rabin2 -I` diz `arch wasm`. Seu símbolo para `grade` começa em `0x8e`, onde começa o vetor de locais, enquanto `wasm-objdump` rotula a função em `0x8b`, onde começa seu campo de tamanho. Sua listagem usa os mnemônicos mais antigos `get_local`, `set_local` e `brtable 11 4 4 ...` com a contagem de rótulos impressa. Os bytes são os mesmos nas três ferramentas e as grafias diferem, portanto uma comparação deve nomear a ferramenta com a qual foi capturada. A pesquisa para esta lição não encontrou nenhum módulo de processador WebAssembly no diretório de processadores do Ghidra, e essa listagem não foi lida na íntegra. O plugin de terceiros ghidra-wasm-plugin v2.4.0 mira o Ghidra 12.0. A especificação em si é um documento vivo. A página W3C para `wasm-core-2` é um Candidate Recommendation Draft de 13 de outubro de 2026 cujo resumo descreve o lançamento 3.0, e o rascunho dos editores carrega a mesma data.

## Metadados ECMA-335 são o próprio banco de dados do programa

Um assembly .NET é um arquivo PE. `LedgerNet.dll` começa com `MZ`, tem três seções chamadas `.text`, `.rsrc` e `.reloc`, e declara máquina `0x14c` porque o compilador emitiu código neutro de plataforma. O diretório de dados 14 do cabeçalho opcional, o CLR Runtime Header, aponta para o RVA `0x2008`. ECMA-335 II.25.3.3 define os 72 bytes ali:

```text
48 00 00 00   Cb 72
02 00 05 00   MajorRuntimeVersion 2, MinorRuntimeVersion 5
78 21 00 00   MetaData RVA 0x2178
84 07 00 00   MetaData size 1924
01 00 00 00   Flags: COMIMAGE_FLAGS_ILONLY
05 00 00 06   EntryPointToken 0x06000005, linha 5 de MethodDef, que é Main
```

A raiz de metadados no RVA `0x2178` começa com a assinatura `42 53 4a 42`, que lê `BSJB`, depois versão 1.1 e a string `v4.0.30319`. Cinco cabeçalhos de stream seguem: `#~` no deslocamento `0x6c`, depois `#Strings`, `#US`, `#GUID` e `#Blob`. II.24.2 diz que cada tipo de stream ocorre no máximo uma vez. O stream `#~` começa com um byte `HeapSizes`, zero aqui, então todo índice de string, GUID e blob tem dois bytes de largura, e uma máscara `Valid` de 64 bits que nomeia as tabelas presentes. Quatorze bits estão ligados:

| Tabela | Id | Linhas | Tamanho da linha | O que as linhas dizem |
|---|---|---|---|---|
| Module | 0x00 | 1 | 10 | o nome do módulo e seu GUID |
| TypeRef | 0x01 | 21 | 6 | `System.Object`, `System.Console`, mais 19 |
| TypeDef | 0x02 | 4 | 14 | `<Module>`, `Ledger` e dois auxiliares do compilador |
| Field | 0x04 | 2 | 6 | `Labels` e um inicializador de array estático |
| MethodDef | 0x06 | 6 | 14 | os cinco métodos e `.cctor` |
| Param | 0x08 | 5 | 6 | `before`, `after`, `score`, `values`, `score` |
| MemberRef | 0x0a | 16 | 6 | 12 construtores de atributo e os 4 métodos que `Main` chama |
| CustomAttribute | 0x0c | 12 | 6 | atributos que o compilador e o SDK adicionam |
| StandAloneSig | 0x11 | 3 | 2 | as três assinaturas de variáveis locais |
| Assembly, AssemblyRef, ClassLayout, FieldRva, NestedClass | | 1, 2, 1, 1, 1 | | identidade, referências, layout |

Um tamanho de linha não é armazenado em lugar nenhum. II.22 dá um tipo para cada coluna, e II.24.2.6 dá a regra de dimensionamento. Um índice de heap tem dois ou quatro bytes conforme `HeapSizes`. Um índice de tabela simples tem dois bytes enquanto essa tabela tiver menos de 65536 linhas. Um índice codificado que pode apontar para n tabelas com b bits de tag tem dois bytes enquanto cada uma dessas tabelas tiver menos de 2^(16-b) linhas. `CliAssembly` calcula os 14 tamanhos de linha a partir dessas regras e das contagens de linhas. O dump de `System.Reflection.Metadata` nas fixtures relata os mesmos tamanhos e os mesmos deslocamentos de tabela, que é como o teste prova a aritmética.

III.1.9 define o token: o byte alto é a tabela, os três bytes baixos são a linha baseada em 1. `0x06000002` é a linha 2 de `MethodDef`. Essa linha tem RVA `0x2060`, nome `Grade` e um blob de assinatura `00 01 08 08`: convenção de chamada padrão, um parâmetro, retorno `int32`, parâmetro `int32`. Sua `ParamList` aponta para a linha 3 de `Param`, cujo nome é `score`. A tabela Param é o motivo pelo qual o ILSpy consegue imprimir `Grade(int score)` de uma compilação release stripped. No RVA `0x2060` o corpo do método começa com um cabeçalho fat:

```text
13 30         flags 0x13: fat, init locals; tamanho 3 dwords
02 00         MaxStack 2
2d 00 00 00   CodeSize 45
01 00 00 11   LocalVarSigTok 0x11000001
```

A linha 1 de `StandAloneSig` guarda `07 01 08`: `LOCAL_SIG`, uma local, `int32`. A local tem um tipo e nenhum nome. A ECMA-335 mantém nomes locais no formato de intercâmbio de debug da Partição V, e o SDK .NET os grava em um PDB. Esta fixture foi compilada com `DebugType` none, portanto nenhuma tabela e nenhum arquivo carrega o nome `bucket`. `PercentChange` tem um cabeçalho tiny em vez disso: seu primeiro byte `3a` é `0x0e << 2 | 2`, um corpo de 14 bytes sem locais e uma pilha padrão de 8.

Os 45 bytes de código de `Grade` decodificam com a tabela de opcodes da Partição III. `switch` é o opcode `0x45` seguido por uma contagem `u32` e essa quantidade de alvos `int32` relativos à instrução após a tabela:

```text
IL_0000: 02           ldarg.0
IL_0001: 1f 0a        ldc.i4.s 10
IL_0003: 5b           div
IL_0004: 0a           stloc.0
IL_0005: 06           ldloc.0
IL_0006: 1c           ldc.i4.6
IL_0007: 59           sub
IL_0008: 45 05 00 00 00 08 00 00 00 06 00 00 00 04 00 00 00 02 00 00 00 02 00 00 00
                      switch (IL_0029, IL_0027, IL_0025, IL_0023, IL_0023)
IL_0021: 2b 08        br.s IL_002b
IL_0023: 1a 2a        ldc.i4.4, ret
```

O compilador subtraiu 6 antes do `switch`, portanto o caso 6 é o primeiro alvo. `disassemble_cil()` renderiza tokens através das tabelas: `ldsfld Labels`, `call Grade`, `call System.Console::WriteLine` e `ldstr ' '` do heap `#US`. O oráculo para tudo isso é `MetaDump`, um programa C# curto nas fixtures construído sobre `System.Reflection.Metadata`, a biblioteca dentro do ILSpy. Ele imprime a contagem de linhas, o tamanho e o deslocamento de cada tabela, o RVA, a assinatura, os nomes de parâmetros e os bytes IL de cada método e os 226 campos de `System.Reflection.Emit.OpCodes`. `compare_with_metadump()` concorda em todas as 246 verificações. A tabela em tempo de execução tem 218 opcodes mais oito marcadores `prefix`. A tabela da lição tem 219 entradas porque inclui `no.` de III.2.2, que a tabela Emit nunca teve.

Ferramentas para o formato: ILSpy 11.0 (MIT, lançado em 2026-08-12) roda no macOS através de sua compilação desktop Avalonia. `ilspycmd` 11.1.0.9782 imprime IL com `-il` e seleciona um método por token com `-m 0x06000002`. dnSpyEx 6.6.0 continua o dnSpy apenas no Windows. O disassembler IL `ildasm` é distribuído como pacotes NuGet em vez de dentro do SDK. O radare2 6.2.4 também lê os metadados: `rabin2 -I` diz `arch cil` e `class PE32`, e `is` lista `Ledger.Grade(int:score):int` com o nome do parâmetro e ambos os tipos tirados das tabelas Param e de assinatura. Ele não tem disassembler CIL nesta compilação. Esta fixture foi compilada com .NET SDK 8.0.205 porque esse é o SDK instalado na máquina de compilação. .NET 10 é o atual desde 2025-11-11 e escreve as mesmas estruturas ECMA-335.

## O que cada contêiner preserva

Coloque `grade` de todos os cinco contêineres em uma tabela. Cada linha vem de `python3 code/main.py keeps`, que executa os leitores sobre as fixtures:

| Contêiner | Bytes do corpo | Nome da função | Nomes de parâmetros | Tipos de parâmetros e retorno | Nomes locais | Números de linha | Fluxo de controle |
|---|---|---|---|---|---|---|---|
| Objeto ELF, clang -O0 | 118 | `grade` em `.symtab` | nenhum | nenhum | nenhum | nenhum, sem seções `.debug_*` | 5 saltos e 1 salto indireto através de uma tabela de relocação |
| CPython 3.14 pyc | 96 | `co_qualname` | `score` | nenhum | `bucket` | `co_linetable`, primeira linha 10 | 4 pares de comparação e `POP_JUMP_IF_FALSE` |
| Classe JVM, `javac -g` | 50 | constant pool | `score` em `LocalVariableTable` | `(I)I` | nenhum além do parâmetro | `LineNumberTable`, 6 linhas | 1 `tableswitch` |
| WebAssembly | 63 | seção Export | apenas com uma seção name | `(i32) -> i32` | apenas com uma seção name | nenhum | 6 blocos aninhados, 1 `br_table`, 4 `br` |
| Assembly .NET | 45 | `MethodDef` | `score` em `Param` | `static int32(int32)` | nenhum, tipos apenas em `StandAloneSig` | nenhum sem um PDB | 1 `switch`, 1 `br.s` |

A tabela explica os resultados de descompilador que você verá. A Lição 34 comparou `int total(const int *, int)` com o `int total(long param_1, uint param_2)` que o Ghidra inferiu do código nativo, porque código nativo não preserva nenhuma dessas colunas. Um pyc preserva todo nome e nenhum tipo, e seu fluxo de controle são saltos cujo formato muda a cada lançamento, portanto descompiladores Python quebram por versão e recuperam nomes de graça. Um arquivo class preserva tipos e pilhas verificadas, preserva nomes quando `-g` está ligado e expressa o `switch` como uma instrução. Um módulo Wasm preserva a estrutura por construção, portanto `wasm2wat` é uma ida e volta sem perdas e a única perda são os nomes. Um assembly .NET preserva a descrição mais completa, porque as tabelas de metadados são normativas, e ainda precisa de um PDB para o nome de uma local.

A tabela diz a você com o que o descompilador tinha para trabalhar, e quais de suas saídas copiam um fato armazenado e quais inferem um. Um nome de parâmetro na saída do ILSpy é uma cópia. Um nome local na mesma saída é uma inferência, a menos que um PDB estivesse presente. A Lição 35 registra essa diferença como a autoridade de cada afirmação.

## Construa na prática

Execute a demo:

```bash
cd phases/13-tools-and-protocols/43-bytecode-and-managed-formats
python3 code/main.py
npx tsx code/main.ts
```

A saída é um único relatório JSON. Para cada pyc ela dá ambos os cabeçalhos, os tamanhos do arquivo e de `grade`, a contagem de instruções e nomes de opcodes da listagem capturada e se o interpretador em execução consegue lê-lo. Para cada compilação class ela dá a versão, tamanhos, contagens de tabelas de debug e a concordância com `javap`. Para cada compilação Wasm ela dá seções, tipos, funções, conteúdo da seção name e a concordância com `wasm-objdump`. Para o assembly ela dá o cabeçalho CLI, streams, contagens de linhas das tabelas, métodos e a concordância com System.Reflection.Metadata. Ela termina com a tabela `keeps` e a lista de interpretadores encontrados no `PATH`.

Leia `code/main.py` nesta ordem:

1. `Reader` guarda o cursor e as larguras de inteiro. `uleb()` e `sleb()` são os leitores LEB128 de que Wasm e o heap de blobs do .NET precisam.
2. `read_pyc_header()`, `Unmarshaller` e `PycFile` leem um pyc. `parse_dis_text()` lê as listagens `dis` capturadas para que a comparação entre versões não precise de quatro interpretadores em tempo de teste.
3. `ClassFile` lê o arquivo class e `disassemble_jvm()` decodifica seu código. `parse_javap_code()` e `compare_with_javap()` são a verificação de oráculo.
4. `WasmModule` lê as seções e `disassemble_wasm()` decodifica uma expressão com sua profundidade. `compare_with_wasm_objdump()` é a verificação de oráculo.
5. `CliAssembly` percorre PE, cabeçalho CLI, raiz de metadados, streams e tabelas. `TABLE_SCHEMAS` e `CODED_INDEXES` são II.22 e II.24.2.6 como dados. `disassemble_cil()` decodifica um corpo e `compare_with_metadump()` o verifica.
6. `NativeObject` lê o suficiente de ELF para listar símbolos de função e pega a listagem da lição 33 como seu texto. `what_each_keeps()` e `figure_data()` constroem a comparação.

Existem mais cinco comandos. `python3 code/main.py pyc FILE`, `class FILE`, `wasm FILE` e `dll FILE` imprimem a estrutura e uma listagem de cada função em um arquivo que você passar. `python3 code/main.py compare` compila `ledger.py` com cada interpretador no `PATH` e imprime o que cada um escreveu.

## Use na prática

Use os leitores nesta ordem em um contêiner que você compilou.

1. Leia os primeiros bytes e nomeie o formato. Dois bytes e depois `0d 0a` é um pyc, `ca fe ba be` um arquivo class, `00 61 73 6d` um módulo, `4d 5a` com diretório de dados 14 definido um assembly.
2. Leia o cabeçalho e anote a versão do produtor que ele nomeia. Para um pyc essa é a palavra mágica, para um arquivo class a versão principal, para um assembly as strings de versão do runtime e dos metadados.
3. Confira todo descompilador que você planeja executar contra essa versão antes de rodá-lo. Registre o teto e onde a ferramenta o documenta.
4. Execute o leitor e a própria ferramenta do formato no mesmo arquivo e compare-os linha por linha. Uma divergência é um bug no leitor ou uma mudança na ferramenta, e qualquer um dos dois precisa ser entendido antes que a listagem vire evidência.
5. Preencha a tabela `keeps` para a função que interessa. Marque cada fato como preservado ou perdido e nomeie a tabela, atributo ou seção de onde veio.
6. Só então leia a saída do descompilador. Marque cada nome e tipo nela como cópia de um fato preservado ou como inferência.

Mantenha os arquivos de texto de oráculo junto aos contêineres. Quando um interpretador, JDK, SDK ou versão do wabt mudar, recompile com `build_fixtures.sh` e recapture, porque uma listagem alterada é uma fixture alterada.

## Laboratório interativo

### Lab A: leia o cabeçalho, depois o objeto de código

A partir do diretório `code`, abra o Python:

```bash
cd phases/13-tools-and-protocols/43-bytecode-and-managed-formats/code
python3 -q
```

Execute:

```python
from main import *
pyc = load_pyc("ledger.cpython-311.pyc")
pyc.header.to_dict()
pyc.module.names
pyc.functions()["grade"].varnames
len(pyc.functions()["grade"].code)
```

Anote a palavra mágica antes da primeira chamada. Em seguida carregue `ledger.cpython-314.pyc` e compare os dois comprimentos de `code`. Depois tente `import marshal; marshal.loads(pyc.data[16:])` no arquivo 3.11 sob seu interpretador e leia o erro.

### Lab B: a cadeia do constant pool

```python
cls = load_class("Ledger-g.class")
cls.constant(13)
cls.constant(14)
cls.describe_constant(13)
[row["text"] for row in jvm_listing(cls, "grade")]
```

Siga `#13` até `#8` e `#14`, depois até as entradas `Utf8`, à mão antes de chamar `describe_constant`. Em seguida carregue `Ledger-gnone.class` e chame `cls.method("grade").attribute_names()` em ambos. O array `Code` é o mesmo, os atributos não são.

### Lab C: profundidade e rótulos

```python
module = load_wasm("ledger.wasm")
[(row["depth"], row["text"]) for row in wasm_listing(module, "grade")]
module.function_name(2)
load_wasm("ledger-names.wasm").names["locals"][2]
```

Encontre a linha `br_table` e leia sua profundidade. Conte as linhas `end` após ela e case cada uma com um número de rótulo na tabela. Depois abra `ledger.wat` e encontre o `block $six` que o rótulo 3 nomeia.

### Lab D: do token aos bytes

```python
asm = load_assembly("LedgerNet.dll")
asm.method("Grade")
body = asm.method_body(asm.method("Grade")["RVA"])
body.fat, body.max_stack, body.code_size, hex(body.local_signature_token)
asm.token_text(0x11000001)
[row["text"] for row in cil_listing(asm, "GradeLabel")]
```

Calcule o deslocamento de arquivo do RVA `0x2060` a partir do cabeçalho da seção `.text` à mão e compare com `asm.rva_to_offset(0x2060)`. Depois procure `asm.row(0x08, 3)` e encontre onde vive o nome `score`.

## Laboratório prático

Adicione uma quinta linguagem-fonte à comparação, ou um sexto fato à tabela.

Requisitos:

- Escreva uma função com um loop e uma variável local em uma linguagem cujo compilador você tenha, por exemplo Kotlin para um arquivo class ou Rust para um módulo Wasm. Faça commit da saída e da listagem de oráculo com o comando exato em `build_fixtures.sh`.
- Faça o leitor correspondente concordar com o oráculo em cada instrução. Adicione opcodes apenas quando a fixture precisar deles.
- Estenda `what_each_keeps()` com o novo contêiner, e com mais um fato para todo contêiner: se o corpo carrega uma tabela de exceções ou região `try`.
- Adicione o novo contêiner a `figure_data()` e regenere `site/figures-re-43.js`.
- Escreva um teste que falhe quando um leitor relatar um fato como preservado sem nomear a tabela, atributo ou seção que o guarda.

Sucesso significa que `python3 code/main.py keeps` mostra a nova linha com evidência para cada célula, e toda comparação de oráculo continua concordando.

## Artefato da lição

Esta lição inclui `outputs/skill-bytecode-and-managed-formats.md`. Use-o para transformar um contêiner de bytecode em um relatório de cabeçalho, uma listagem conferida de uma função e uma tabela de fatos que marca cada nome, tipo e estrutura como preservado ou perdido. Ele exige a própria ferramenta do formato como oráculo, uma verificação de versão antes de qualquer descompilador e uma declaração de onde cada fato perdido teria vivido.

## Verifique na prática

Execute a demo e a suíte determinística:

```bash
cd phases/13-tools-and-protocols/43-bytecode-and-managed-formats
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

A verificação deve provar:

- os quatro cabeçalhos pyc carregam palavras mágicas 3495, 3531, 3571 e 3627, flags 3 e um hash de 8 bytes, e os arquivos timestamp carregam flags 0, mtime 1791975565 e tamanho 497
- toda palavra mágica de 3.11 e posterior fica no intervalo que a regra `2900 + 50n` dá ao seu lançamento
- o unmarshaller retorna os mesmos nomes, constantes, bytes de código, nomes de variáveis e tabela de linhas que `marshal.loads()` no arquivo que o interpretador em execução escreveu
- todos os quatro arquivos preservam os nomes de módulo, `('score', 'bucket')` para `grade`, primeira linha 10 e `ledger.py` como nome de arquivo
- `grade.co_code` tem 80, 62, 70 e 96 bytes nas quatro versões e as listagens capturadas têm 31, 26, 26 e 35 instruções
- a listagem 3.11 tem `POP_JUMP_FORWARD_IF_FALSE`, 3.12 e 3.13 têm `RETURN_CONST` e 3.14 tem `LOAD_SMALL_INT`, `LOAD_FAST_BORROW` e `NOT_TAKEN`
- a listagem 3.14 `-C -O` mostra 13 entradas de cache em `grade`, cinco delas após `BINARY_OP`, e a listagem adaptativa mostra `COMPARE_OP_INT`
- um cabeçalho sem `0d 0a`, um cabeçalho truncado e um corpo que não é um objeto de código levantam `FormatError`
- uma listagem de instruções existe apenas para o pyc escrito pelo interpretador em execução e casa com a saída capturada de `dis`
- os arquivos class têm major 65 ou 69, tamanhos 1581, 1832, 1404 e 1581 e contagens de constant pool 82, 94, 79 e 82
- a constante `#13` resolve para `Method Ledger.grade:(I)I` e `#47` para `String F`
- o disassembler JVM concorda com `javap -c -p` em 108 de 108 instruções em todas as quatro compilações
- `tableswitch` no pc 4 tem 36 bytes com low 6, high 10, default 48 e alvos 46, 44, 42, 40, 40
- os três níveis de debug alteram contagens de atributos e deixam os 50 bytes de código de `grade` idênticos
- alvos de `ifne`, `if_icmpge` e `goto` são relativos ao opcode de desvio
- um mágico errado, bytes sobrando e um opcode indefinido levantam `FormatError`
- as sete seções Wasm têm os deslocamentos de payload que `wasm-objdump -h` imprime, e a compilação com nomes adiciona uma seção customizada `name` de 293 a 425
- tipos, o import `env.log`, os cinco exports e o segmento de dados em 1024 decodificam como escritos em `ledger.wat`
- o disassembler Wasm concorda com `wasm-objdump -d` em 77 de 77 instruções em ambas as compilações
- `grade` tem 6 blocos aninhados, um `br_table` com rótulos `4 4 4 4 4 4 3 2 1 0 0` e padrão 4 na profundidade 6 e uma local `i32`
- nomes de funções vêm de exports sem seção name e nomes locais apenas com ela
- LEB128 `e4 00` é 100, `7f` é -1, `80 08` é 1024 e tipos de bloco renderizam como `wasm-objdump`
- um preâmbulo errado, versão 2 e um opcode desconhecido levantam `FormatError`
- o assembly é PE32 com máquina `0x14c`, cabeçalho CLI no RVA `0x2008`, runtime 2.5, `ILONLY` e ponto de entrada `0x06000005`
- a versão de metadados é `v4.0.30319`, existem cinco streams e as 14 tabelas têm as contagens e tamanhos de linha que o oráculo relata
- o leitor .NET concorda com System.Reflection.Metadata em 246 de 246 verificações
- `Grade` tem parâmetro `score`, assinatura `static int32(int32)`, um cabeçalho fat com `MaxStack` 2 e 45 bytes de código e uma local `int32` sem nome
- alvos de `switch` CIL, `br.s`, `ldsfld`, `call` e operandos `ldstr` resolvem através das tabelas e heaps
- a tabela de opcodes CIL cobre todo opcode de runtime e adiciona apenas `no.`
- a tabela `keeps` relata o nome do parâmetro em quatro contêineres e em nenhum para código nativo, e tipos em três
- toda linha de oráculo na demo lê n de n
- a figura interativa incorpora os mesmos dados que `figure_data()` produz

## Modos de falha em produção

| Falha | O que a ferramenta fraca relata | O que a análise deve provar |
|---|---|---|
| Descompilador mais antigo que o interpretador | `Unsupported opcode`, saída marcada como incompleta ou afirmação de ofuscação | A palavra mágica, o lançamento que ela nomeia e o teto documentado da ferramenta |
| pyc lido com o interpretador errado | `marshal.loads` levanta erro ou retorna lixo | Nosso unmarshaller lê nomes, constantes e tamanhos de qualquer arquivo 3.9 a 3.15, e instruções vêm do `dis` correspondente |
| Opcodes especializados confundidos com o conteúdo do arquivo | `COMPARE_OP_INT` em uma listagem | Um pyc guarda a forma não especializada; a especialização acontece em memória após aquecimento |
| Nomes locais relatados para uma compilação javac padrão | `var1`, `var2` apresentados como nomes do código-fonte | `LocalVariableTable` está presente apenas com `-g`; os 50 bytes de código são idênticos de qualquer forma |
| Alvo de desvio deslocado pelo comprimento da instrução | Uma listagem JVM cujos saltos caem no meio da instrução | Deslocamentos relativos ao opcode de desvio, conferidos contra `javap` |
| Preenchimento do switch ignorado | Um `tableswitch` com padrão errado e casos deslocados | Zero a três bytes de preenchimento até um pc alinhado a 4; 36 bytes para cinco casos |
| Nomes Wasm assumidos como stripped | "sem símbolos" | Exports nomeiam toda função exportada, locais precisam da seção `name`, `wasm-strip` remove apenas essa seção |
| Três ferramentas, três grafias | `get_local` versus `local.get`, uma função em `0x8b` versus `0x8e` | Mesmos bytes, e a listagem com a qual a comparação foi capturada |
| Tamanho de linha de tabela chutado | Toda linha após a primeira tabela lida errado | Tamanhos de linha a partir de `HeapSizes`, contagens de linhas e larguras de índices codificados, iguais aos do oráculo |
| Nomes locais esperados em um assembly release | `V_0` apresentado como o nome do código-fonte | Locais têm tipos em `StandAloneSig` e nomes apenas em um PDB que `DebugType` none não gravou |
| Leitor chuta um opcode ou código de tipo desconhecido | Um mnemônico plausível | `FormatError` com o deslocamento, e a comparação com o oráculo para ali |
| Oráculo capturado de outra compilação | Testes passam em texto obsoleto | `build_fixtures.sh` nomeia cada versão de ferramenta e grava `versions.txt` e `sha256.txt` |

## Regra operacional

Leia o cabeçalho primeiro e nomeie o produtor para o qual ele aponta. Leia o contêiner com um leitor que recusa o que não conhece, e confira sua listagem contra a própria ferramenta do formato no mesmo arquivo. Depois diga, para cada nome e tipo na saída de um descompilador, se o contêiner o armazenou ou se a ferramenta o inferiu.

## Leitura complementar

- [PEP 552: Deterministic pycs](https://peps.python.org/pep-0552/)
- [CPython `Include/internal/pycore_magic_number.h`](https://github.com/python/cpython/blob/main/Include/internal/pycore_magic_number.h)
- [Python `marshal` module documentation](https://docs.python.org/3/library/marshal.html)
- [CPython `Python/marshal.c`](https://github.com/python/cpython/blob/main/Python/marshal.c)
- [Python 3.14 `dis` module documentation](https://docs.python.org/3.14/library/dis.html)
- [PEP 659: Specializing Adaptive Interpreter](https://peps.python.org/pep-0659/)
- [PEP 626: Precise line numbers for debugging and other tools](https://peps.python.org/pep-0626/)
- [PEP 790: Python 3.15 Release Schedule](https://peps.python.org/pep-0790/)
- [uncompyle6 on PyPI](https://pypi.org/project/uncompyle6/), [decompyle3 on PyPI](https://pypi.org/project/decompyle3/), [xdis on PyPI](https://pypi.org/project/xdis/), [pycdc on GitHub](https://github.com/zrax/pycdc), [PyLingual on GitHub](https://github.com/syssec-utd/pylingual)
- [The Java Virtual Machine Specification, Java SE 25, Chapter 4: The class File Format](https://docs.oracle.com/javase/specs/jvms/se25/html/jvms-4.html)
- [The Java Virtual Machine Specification, Java SE 25, Chapter 6: The Java Virtual Machine Instruction Set](https://docs.oracle.com/javase/specs/jvms/se25/html/jvms-6.html)
- [javac manual, Java SE 25](https://docs.oracle.com/en/java/javase/25/docs/specs/man/javac.html) and [javap manual](https://docs.oracle.com/en/java/javase/25/docs/specs/man/javap.html)
- [CFR](https://www.benf.org/other/cfr/), [Procyon](https://github.com/mstrobel/procyon), [Vineflower](https://github.com/Vineflower/vineflower), [Fernflower in intellij-community](https://github.com/JetBrains/intellij-community/tree/master/plugins/java-decompiler/engine), [JADX](https://github.com/skylot/jadx)
- [Harrand, Soto-Valero, Monperrus, Baudry, "Java Decompiler Diversity and its Application to Meta-decompilation" (JSS 2020)](https://arxiv.org/abs/2005.11315)
- [ECMA-335, Common Language Infrastructure, 6th edition (June 2012)](https://ecma-international.org/publications-and-standards/standards/ecma-335/)
- [PE Format, Microsoft Learn](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format)
- [System.Reflection.Metadata.Ecma335.TableIndex](https://learn.microsoft.com/en-us/dotnet/api/system.reflection.metadata.ecma335.tableindex)
- [ILSpy on GitHub](https://github.com/icsharpcode/ILSpy), [ilspycmd on NuGet](https://www.nuget.org/packages/ilspycmd), [dnSpyEx on GitHub](https://github.com/dnSpyEx/dnSpy)
- [WebAssembly Core Specification: Binary Format, Modules](https://webassembly.github.io/spec/core/binary/modules.html) and [Values](https://webassembly.github.io/spec/core/binary/values.html)
- [WebAssembly Core Specification: Custom Sections (name section)](https://webassembly.github.io/spec/core/appendix/custom.html)
- [WebAssembly tool-conventions: Debugging](https://github.com/WebAssembly/tool-conventions/blob/main/Debugging.md)
- [wabt 1.0.42 release notes](https://github.com/WebAssembly/wabt/releases/tag/1.0.42), [wasm-tools](https://github.com/bytecodealliance/wasm-tools), [Binaryen](https://github.com/WebAssembly/binaryen), [ghidra-wasm-plugin](https://github.com/nneonneo/ghidra-wasm-plugin)
- [radare2 on GitHub](https://github.com/radareorg/radare2), version 6.2.4 built from source for this lesson
