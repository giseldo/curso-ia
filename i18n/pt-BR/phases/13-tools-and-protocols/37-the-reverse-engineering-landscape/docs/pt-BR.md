# O panorama da engenharia reversa: história, famílias de ferramentas e como um decompilador é construído

> Cinco ferramentas leem o mesmo objeto e dão quatro endereços, três contagens de blocos e duas respostas para um único switch, e esta lição constrói o harness que mostra qual é qual.

**Tipo:** Construção
**Linguagens:** Python, TypeScript, C, assembly x86-64, Java (um script do Ghidra)
**Pré-requisitos:** Fase 13 · 32 (ELF do zero), Fase 13 · 33 (desmontagem e fluxo de controle), Fase 13 · 34 (elevação para pseudocódigo)
**Tempo:** ~150 minutos

## Objetivos de aprendizagem

- Situar as principais ferramentas da área em uma linha do tempo datada de 1973 a 2026 e nomear a família a que cada uma pertence.
- Nomear os oito estágios de um decompilador e o termo que Ghidra, Binary Ninja, Hex-Rays, radare2, rizin e angr usam para cada estágio.
- Elevar uma instrução para ESIL, RzIL, P-code e VEX e explicar quais delas escrevem flags de forma eager e quais armazenam um thunk.
- Reduzir os endereços de cinco ferramentas a um único offset de `.text` e provar a redução em uma função.
- Construir um harness de comparação que lê saídas de ferramentas capturadas e reporta a concordância em inícios de instrução, blocos, arestas e inícios de função.
- Nomear, a partir de evidência capturada, onde cada ferramenta inventa código, perde código ou para em um salto indireto.

## O problema

Você pede a um agente que resuma o que três ferramentas de engenharia reversa dizem sobre `grade` em `ledger-x86_64-O1.o`. O agente executa cada ferramenta, lê três listagens e reporta que a função está em `0x08000050` em uma ferramenta, `0x400010` em outra e `0x100010` na terceira. Ele conclui que as ferramentas discordam sobre onde a função está.

As ferramentas concordam. O objeto é relocável e não tem endereço de carga, então cada ferramenta escolhe um. Subtraia o endereço que cada ferramenta deu a `.text` e todas as respostas são `0x10`. O agente comparou endereços brutos porque nada lhe disse o que o endereço significava em cada ferramenta.

Mais tarde, o mesmo agente lê `grade` na build `-O0` e reporta 3, 8, 8 e 9 blocos básicos em quatro ferramentas. Os quatro números são reais. Uma ferramenta parou em `jmp rax`. Duas ferramentas leram a tabela de saltos através de suas relocações. Uma ferramenta dividiu um bloco no salto para posicionar um rótulo. Uma contagem de blocos sem a razão por trás é um número sem afirmação.

Esta lição é o mapa de que você precisa antes de confiar em qualquer um desses números. As lições 32 a 36 construíram um decodificador, um lifter, um registro de evidência e uma reconstrução. A segunda metade da trilha as coloca ao lado das ferramentas que as pessoas usam. Para isso, você precisa da história da área, das famílias em que as ferramentas se enquadram, do pipeline que todo decompilador executa e de um harness que compara o que as ferramentas dizem sobre objetos que você mesmo compilou.

```figure
re-37-field-map
```

## Cinquenta e três anos em passos datados

A área é mais antiga que a maioria de suas ferramentas. Cada data abaixo tem uma fonte primária em Leitura complementar.

### 1973 a 1991: primeiro depuradores, depois desmontadores

As primeiras teses de decompilação são de 1973. Hollander, em Stanford, e Housel, em Purdue, as escreveram, e ambas são conhecidas hoje por citações. As ferramentas práticas do período eram depuradores. Maranzano e Bourne escreveram o tutorial do `adb` nos Bell Labs em 1977, e o depurador foi distribuído com o UNIX V7 em 1979. O `DEBUG` de Tim Paterson, com um desmontador de 8086, foi distribuído no PC-DOS 1.00 em agosto de 1981. O GDB de Richard Stallman entrou em distribuição em 1986. O SoftICE colocou um depurador de kernel sob o DOS em 1987.

Os desmontadores em lote vieram em seguida. O Sourcer, da V Communications em 1988, fazia múltiplas passadas sobre um programa DOS e escrevia uma listagem comentada. O GNU binutils começou com snapshots sem numeração em 1988, e o `objdump` carrega um copyright de 1990. Ilfak Guilfanov escreveu a primeira linha do IDA em janeiro de 1991 e lançou o IDA 0.1 como shareware em 20 de maio de 1991.

### 1991 a 2009: desmontadores interativos e os primeiros decompiladores

Cristina Cifuentes concluiu "Reverse Compilation Techniques" na QUT em julho de 1994. Seu decompilador, o `dcc`, levava programas DOS i80286 para C, e seu artigo de 1995 com Gough estabeleceu as fases que todo decompilador posterior manteve. O REC veio em 1997 e o Boomerang em 2002, o primeiro decompilador de código aberto, sob licença BSD.

O IDA se tornou um produto comercial na DataRescue em 1996, ganhou um SDK de plugins em 1999 e passou para a Hex-Rays, fundada em 2005. O Hex-Rays Decompiler 1.0 foi lançado em 17 de setembro de 2007. No mesmo ano, Mike Van Emmerik submeteu "Static Single Assignment for Decompilation", a tese que colocou o SSA no centro do fluxo de dados dos decompiladores. "Structural Comparison of Executable Objects" (2004), de Halvar Flake, iniciou a família de diffing, e o BinDiff foi posto à venda em agosto de 2004.

O radare começou em fevereiro de 2006 como um editor hexadecimal forense com offsets de 64 bits. O radare2, a reescrita modular sob LGPL-3.0, teve seu primeiro lançamento em 7 de março de 2009.

### 2009 a 2019: frameworks e representações intermediárias

O LLDB foi anunciado como subprojeto do LLVM em 8 de junho de 2010. O BAP, a Binary Analysis Platform com sua linguagem intermediária BIL, apareceu no CAV 2011. O Google adquiriu a zynamics, criadora do BinDiff, em 1º de março de 2011. O Hopper apareceu na Mac App Store por volta do fim de 2011. Matt Godbolt iniciou o Compiler Explorer em 2012 para que um programador de C++ pudesse ver o assembly que um compilador produzia.

O angr recebeu sua primeira linha de código em agosto de 2013. O artigo do Phoenix (Schwartz, Lee, Woo, Brumley, USENIX Security 2013) mostrou estruturação que preserva a semântica com 40 instruções `goto` em 8.676 funções. O DREAM (Yakdan e outros, NDSS 2015) removeu as instruções `goto` com estruturação independente de padrões. A Vector 35 foi fundada em 14 de janeiro de 2015, e o Binary Ninja foi posto à venda em 23 de julho de 2016 com seu Low Level IL e uma API Python. O angr foi lançado publicamente em 2015 e ficou em terceiro lugar no DARPA Cyber Grand Challenge em agosto de 2016. O BinDiff passou a ser gratuito em março de 2016. O Cutter 1.0 deu ao radare2 uma GUI em Qt em dezembro de 2017. Em 2018, Guilfanov apresentou "Decompiler internals: microcode" na Recon, a primeira descrição pública da IR do Hex-Rays.

### 2019 a 2026: decompiladores abertos e a virada para a pesquisa

O Ghidra 9.0 foi lançado pela NSA na RSA Conference em 5 de março de 2019 sob Apache-2.0, com o código-fonte completo no GitHub um mês depois. O angr 8.19.2.4 adicionou um decompilador preliminar no mesmo ano. O Binary Ninja 2.0 lançou seu decompilador High Level IL em 20 de maio de 2020. O Rizin foi anunciado como fork do radare2 em 8 de dezembro de 2020, e a equipe do Cutter migrou para ele. O IDA Freeware 7.6 adicionou um decompilador x64 na nuvem em maio de 2021.

O BinDiff 8 teve o código aberto sob Apache-2.0 em 25 de setembro de 2023. O SAILR (Basque e outros, USENIX Security 2024) tornou-se o estruturador padrão do angr e defendeu que apenas instruções `goto` espúrias devem ser removidas, porque o Linux 6.1 tem 3.754 delas no seu código-fonte. O Binary Ninja 4.0 adicionou uma edição Free em fevereiro de 2024, e o IDA 9.0 adicionou o `idalib` para uso headless. Os artigos sobre decompiladores aprendidos vão do SLaDe (2023) ao LLM4Decompile (2024) e ao DecompileBench (2025), e a dois estudos de 2026 sobre legibilidade assistida por agentes e sobre decompiladores que recompilam mais e preservam menos.

As versões que esta lição executou são as atuais em 14 de outubro de 2026: Ghidra 12.1.4 (21 de setembro de 2026), radare2 6.2.4 (5 de outubro de 2026), rizin 0.9.1 (29 de junho de 2026) e angr 10.0.3 (10 de outubro de 2026). Binary Ninja 6.0 "Krypton" (3 de setembro de 2026) e IDA 9.4 (13 de julho de 2026) são as ferramentas fechadas atuais. Esta lição não as executou.

## As famílias de ferramentas

Uma ferramenta pertence a uma família pelo que produz. As famílias se sobrepõem em um mesmo programa, e é na sobreposição que começa a maior parte da confusão.

### Desmontadores

Uma varredura linear (linear sweep) decodifica do primeiro byte de uma seção de código até o último. O `objdump -d` do GNU e o `llvm-objdump -d` funcionam assim, e nenhum constrói um grafo de fluxo de controle. O `objdump` do GNU trata símbolos como fronteiras de instrução e varre entre eles. O binutils 2.47 (26 de julho de 2026) é GPL-3.0-or-later. O LLVM 23.1.3 é Apache-2.0 com a exceção do LLVM. As Command Line Tools da Apple distribuem o `llvm-objdump` como "Apple LLVM version 17.0.0", e essa é a cópia que esta lição capturou.

Um desmontador interativo executa descida recursiva a partir de entradas conhecidas, adiciona heurísticas para inícios de função e mantém um banco de dados. IDA Pro (módulos de processador, filas de autoanálise, assinaturas FLIRT), Ghidra (`Disassembler` mais os analisadores do Auto Analysis), Binary Ninja (descida recursiva, depois varredura linear sobre regiões desconhecidas), Hopper, radare2 e rizin (`aa`, `aaa`, `af`), com Cutter e iaito como GUIs, estão todos nesta família. Andriesse e outros (USENIX Security 2016) mediram nove deles em binários gerados por compilador. A precisão de instruções ficou próxima de 100 por cento, e a primitiva difícil eram os inícios de função, com taxas de falso negativo de 20 por cento ou mais.

### Decompiladores

Decompiladores comerciais: o Hex-Rays Decompiler (doze famílias de alvo, de x86 a RISC-V), o HLIL do Binary Ninja com sua renderização Pseudo C e a visão de pseudocódigo do Hopper. Decompiladores abertos: o decompilador do Ghidra, um motor em C++ sob Apache-2.0 que r2ghidra e rz-ghidra reutilizam como plugin e que o pypcode reutiliza como lifter; o decompilador do angr sobre AIL com estruturação SAILR sob BSD-2-Clause; r2dec e jsdec em JavaScript; Boomerang e `dcc` como história. O radare2 também tem um `pdc` embutido, "pseudo disassembler output in C-like syntax". O rizin não tem decompilador embutido. O comando `pdc` não existe no rizin 0.9.1, e `pdg` precisa do plugin rz-ghidra.

### Depuradores

GDB (1986) com os front-ends GEF e pwndbg, LLDB (2010), WinDbg com Time Travel Debugging (2017), OllyDbg (congelado em 2014), x64dbg (GPL-3.0, 2014), o Ghidra Debugger com seus conectores Python, o depurador do Binary Ninja e os depuradores embutidos do radare2 e do rizin. A lição 42 usa dois deles nas suas próprias builds.

### Frameworks de análise binária

angr (IR VEX, execução simbólica, `CFGFast` e `CFGEmulated`, decompilador), BAP (BIL, OCaml), Dyninst, Jakstab e ByteWeight são os frameworks que Andriesse nomeou. O Ghidra é uma biblioteca por meio do PyGhidra, o Binary Ninja por meio de `import binaryninja` e o IDA por meio do `idalib`.

### Bibliotecas de formato e de motor

O LIEF 1.0.0 (12 de julho de 2026, Apache-2.0) analisa ELF, PE, Mach-O, COFF e os formatos Android. O CLE, "CLE Loads Everything", é o loader do angr. O Capstone 5.0.9 (28 de maio de 2026, BSD-3-Clause) decodifica; o Keystone 0.9.2 (GPL-2.0) monta; o Unicorn 2.1.4 (GPL-2.0) emula. O radare2 6.2.4 embute o Capstone 5, e o rizin 0.9.1 inclui Capstone, Zydis e tree-sitter.

### Ferramentas de diffing e visualizadores do lado do compilador

BinDiff 8 (Apache-2.0) com seu plugin BinExport 12 para IDA Pro, Binary Ninja e Ghidra; Diaphora 3.4.3 (11 de outubro de 2026, AGPL-3.0) como plugin do IDA; `radiff2` e `rz-diff`. O Compiler Explorer (BSD-2-Clause) mostra o assembly que um compilador emite para um fragmento de código-fonte, que é a direção direta de tudo o mais nesta lista. A lição 44 usa a família de diffing.

### Versões, licenças e o que esta lição executou

| Ferramenta | Versão lida em 2026-10-14 | Licença | Entrada headless | Executada aqui |
|---|---|---|---|---|
| Ghidra | 12.1.4 | Apache-2.0 | `analyzeHeadless`, `pyghidra.start()` | sim, nos quatro objetos |
| radare2 | 6.2.4 | LGPL-3.0 | `r2 -qc '<cmds>' file`, `rabin2` | sim |
| rizin | 0.9.1 | LGPL-3.0 | `rizin -qc '<cmds>' file`, `rz-bin` | sim |
| angr | 10.0.3 | BSD-2-Clause | `angr.Project` em Python | sim |
| llvm-objdump | Apple LLVM 17.0.0 | Apache-2.0 com exceção do LLVM | `llvm-objdump -d -r` | sim |
| Binary Ninja | 6.0 "Krypton" | comercial; edição Free para uso não comercial | `binaryninja.load()` com licença Commercial, Ultimate ou headless | não, somente documentação |
| IDA Pro | 9.4 | assinatura comercial; IDA Free para x86 e x86-64 não comercial | `idat`, `ida -A -S`, `idalib` | não, somente documentação |
| Hopper | 6.6.0 | comercial, perpétua | nenhuma documentada | não, somente documentação |
| Cutter | 2.5.0 | GPL-3.0 | GUI sobre o rizin | não |

A edição Free do Binary Ninja decompila apenas x86, x86-64, ARMv7 e AArch64 e não tem API. O IDA Free não tem IDAPython, SDK nem `idalib`, e seu decompilador roda na nuvem. Toda afirmação sobre essas duas ferramentas nesta lição vem da documentação e das notas de lançamento, e a figura as marca como não executadas.

## O pipeline do decompilador, estágio por estágio

Cifuentes nomeou as fases em 1994: análise sintática, análise semântica, geração de código intermediário, geração do grafo de fluxo de controle, análise de fluxo de dados, análise de fluxo de controle e geração de código. Ela as dividiu em um front end dependente da máquina, um meio independente de máquina e de linguagem e um back end dependente da linguagem. Todo decompilador desde então mantém essa forma e renomeia as partes. A tabela abaixo dá os oito estágios que esta lição usa e o nome que cada ferramenta lhes dá. A figura mostra a mesma tabela com as colunas de ferramenta selecionáveis.

| Estágio | Ghidra | Binary Ninja | Hex-Rays / IDA | radare2 | rizin | angr |
|---|---|---|---|---|---|---|
| Loader | `ElfLoader`, `MachoLoader`, `PeLoader`; `.ldefs` escolhe a linguagem | `BinaryView`, `BinaryViewType` | módulo loader (`LDSC`) | RBin (`rabin2`) | RzBin (`rz-bin`) | CLE (`cle.Loader`, `main_object`) |
| Desmontagem | `Disassembler`; SLEIGH `.slaspec` compilado para `.sla`; analisadores "Disassemble Entry Points", "Function Start Search" | plugin de arquitetura; Recursive Descent, depois fases de varredura linear | módulo de processador (`ana.cpp`, `emu.cpp`, `out.cpp`); filas de autoanálise; FLIRT | plugin RArch para `RAnalOp`; `aa`, `aaa`, `af` | plugin RzAnalysis; `aa`, `aaa`, `af` | blocos do Capstone; busca de início de função do `CFGFast` |
| Recuperação do CFG | "Generate Basic Blocks and the CFG"; `BlockGraph`; "Decompiler Switch Analysis" | `Function`, `BasicBlock`; fase "Control Flow Graph (CFG) Analysis" | `mbl_graph_t`, pronto em `MMAT_LOCOPT` | `afb`, `agf`, `aab` | `afb`, `agf`, `aab` (Nucleus) | `CFGFast`, `CFGEmulated`; `kb.functions`; IRSB |
| Elevação (lifting) | "Generate Raw P-code"; Varnodes em `ram`, `register`, `const`, `unique` | Lifted IL, LLIL, Mapped MLIL, MLIL | microcode (`minsn_t`, `mop_t`); `MMAT_GENERATED` | ESIL (`asm.esil`, `ae`) | RzIL (`aoi`, `aez`) | VEX (`pyvex.lift`, IRSB), depois AIL |
| SSA | `Heritage`, `ActionHeritage`; `MULTIEQUAL`, `INDIRECT` | LLIL SSA, MLIL SSA, HLIL SSA; `HLIL_VAR_PHI` | sem SSA nomeado; fluxo de dados use-def em `MMAT_GLBOPT1` a `3` | nenhum; o ESIL é feito para emulação | nenhum; o RzIL é feito para emulação | `_stage_transform_to_ssa_level0` e `level1`; `SeqNodeDephication` |
| Fluxo de dados e tipos | `ActionDeadCode`, `ActionInferTypes`, o pool de `Rule`; protótipo vindo de `.cspec` | propagação de constantes do MLIL, variáveis e tipos; `analyzeReturns` | "Transform microcode"; `MMAT_CALLS`, `MMAT_GLBOPT`, `MMAT_LVARS`; TIL | `afv`, `afc`, `aaft`; emulação ESIL | `afv`, `afc`, `aft` | `CallingConventionAnalysis`, `VariableRecoveryFast`, `Typehoon` |
| Estruturação | `CollapseStructure`; `BlockIf`, `BlockWhileDo`, `BlockSwitch`, `BlockGoto` | `HLIL_IF`, `HLIL_WHILE`, `HLIL_SWITCH`; AST em `root` | "Generate ctree"; análise estrutural; regiões goto | `pdc`; `pdd` (r2dec); `pdg` (r2ghidra) | `pdg` (rz-ghidra); jsdec | `RegionIdentifier`; `RecursiveStructurer` com `SAILRStructurer` |
| Emissão | "Emit Final C Tokens"; `PrintC`, `ActionNameVars`, `ActionSetCasts` | renderização do HLIL; Pseudo C, Pseudo Rust, Pseudo Python | "Beautify ctree; Print ctree"; `cfunc_t` | texto de `pdc`, `pdd`, `pdg` | texto de `pdg` | `CStructuredCodeGenerator`; `codegen.text` |

### Loader

O loader analisa o contêiner, mapeia as seções e lê símbolos e relocações. Em um objeto relocável, nada tem endereço ainda, então o loader escolhe um. O radare2 e o rizin mapeiam o arquivo em `0x08000000`, o que coloca `.text` em `0x08000040`, porque a seção começa no offset de arquivo `0x40`. O CLE coloca `.text` em `0x400000`. O `ElfLoader` do Ghidra o coloca em `0x100000`. O `llvm-objdump` imprime offsets de seção e nenhuma base.

Os loaders também diferem nas relocações. O Ghidra as processa na importação, e o CLE as aplica. O radare2 imprime um aviso quando abre o objeto: as relocações não foram aplicadas, e `bin.relocs.apply=true` muda isso. O que um loader faz com as relocações decide o que todo estágio seguinte consegue ver, e você encontrará o efeito na tabela de saltos de `-O0` abaixo.

### Desmontagem

A lição 33 construiu os dois métodos. Toda ferramenta da tabela, exceto o `llvm-objdump`, executa descida recursiva e depois adiciona uma busca por inícios de função. A documentação do Binary Ninja nomeia as fases em ordem: Recursive Descent, Call Target Analysis, CFG Analysis como "linear disassembly of the unknown regions" e Tail Call Analysis. O Ghidra executa seus analisadores por prioridade, com "Disassemble Entry Points" e "Function Start Search" no início. O IDA mantém filas de autoanálise, cada uma com uma prioridade, e assinaturas FLIRT para código de biblioteca. O `CFGFast` do angr documenta quatro fontes de inícios de função: símbolos, uma varredura de prólogo, alvos de chamada e uma varredura completa dos bytes restantes. Essa última fonte é onde o angr inventa funções no padding.

### Recuperação do CFG

Cada ferramenta corta blocos como a lição 33 fez, com uma diferença que você vai medir. O angr termina um bloco em um `call`, porque seu IRSB é um bloco de entrada única e múltiplas saídas e uma chamada é uma saída. Ghidra, radare2 e rizin passam direto pela chamada. Em `grade_label` em `-O0`, que chama `grade`, o angr reporta 2 blocos e as outras três reportam 1. As instruções são as mesmas.

### Elevação (lifting)

O Binary Ninja define lifting como "translating from a lower level language to an intermediate language considered higher". As IRs diferem no propósito. P-code e VEX foram feitos para análise e decompilação. ESIL e RzIL foram feitos para emulação, e nenhum tem estágio SSA. O microcode do Hex-Rays começa como código estilo RISC com 72 opcodes e passa por níveis de maturidade de `MMAT_GENERATED` a `MMAT_LVARS`. O Binary Ninja eleva para Lifted IL, depois incorpora as flags a condições no LLIL, e o MLIL "translates registers and memory accesses into variables". A próxima seção coloca quatro dessas IRs lado a lado em uma instrução.

### SSA

A tese de Van Emmerik lista o que o SSA traz a um decompilador: propagação de expressões, identificação de parâmetros e retornos sem suposição de ABI, análise de preservação, análise de tipos como problema esparso de fluxo de dados e a análise de saltos e chamadas indiretos. O Ghidra chama sua construção de SSA de `Heritage` e adiciona duas operações que existem somente no grafo, `MULTIEQUAL` para o phi e `INDIRECT` para efeitos colaterais. O Binary Ninja expõe uma forma SSA em todo nível de IL. O angr tem dois estágios de SSA dentro de `Clinic`. O Hex-Rays não nomeia uma forma SSA e faz fluxo de dados use-def em seus passes de otimização global. ESIL e RzIL não têm nenhum.

### Fluxo de dados e tipos

O principal loop de simplificação do Ghidra executa "Eliminate Dead Code", "Propagate Local Types" e "Perform Term Rewriting" até nada mudar, com a reescrita feita por um pool de objetos `Rule`. O Hex-Rays transforma o microcode, detecta argumentos de chamada em `MMAT_CALLS` e aloca variáveis locais em `MMAT_LVARS`. O angr executa `CallingConventionAnalysis`, `VariableRecoveryFast` e `Typehoon`, uma implementação da inferência de tipos polimórfica de Noonan, Loginov e Cok. A lição 41 trata deste estágio.

### Estruturação

O `CollapseStructure` do Ghidra procura subgrafos que casam com uma estrutura, colapsa-os em um nó e, quando trava, remove uma aresta e a marca como não estruturada. O Hex-Rays reduz o CFG a `if`, `while`, `do` e `switch` e deixa o resto como regiões goto. O angr identifica regiões de entrada única e saída única e as estrutura com o `SAILRStructurer` por padrão, com `PhoenixStructurer` e `DreamStructurer` como alternativas. A lição 34 escreveu um estruturador à mão.

### Emissão

O Ghidra emite tokens C por meio do `PrintC` com um pretty-printer de Oppen depois de `ActionNameVars` e `ActionSetCasts`. O Hex-Rays embeleza e imprime a ctree. O Binary Ninja renderiza o HLIL como Pseudo C, Pseudo Rust ou Pseudo Python. O angr devolve `codegen.text`. O radare2 imprime `pdc`, `pdd` ou `pdg`.

## Uma instrução em quatro IRs

Pegue `48 83 ec 10`, `subq $0x10, %rsp`. Decodifique-a no papel com as regras da lição 33.

1. `48` é REX com `W = 1`. O operando tem 64 bits.
2. `83` é o opcode aritmético do grupo 1 com um imediato de 8 bits. O campo reg do ModRM escolhe a operação.
3. `ec` é o ModRM `11 101 100`. `mod = 11` é a forma de registrador. `reg = 101` é `/5`, que é `sub`. `r/m = 100` é `%rsp`.
4. `10` é o imediato, 16.

Quatro lifters receberam esses quatro bytes. Os fixtures guardam os comandos exatos e o texto completo.

O ESIL do radare2 6.2.4 é uma string separada por vírgulas de 30 tokens:

```text
16,0x8000000000000000,-,!,16,rsp,-=,63,$o,^,of,:=,63,$s,sf,:=,$z,zf,:=,$p,pf,:=,64,$b,cf,:=,4,$b,af,:=
```

É uma máquina de pilha. `16,rsp,-=` subtrai no local. Cada flag é então escrita com um operador interno: `$o` overflow, `$s` sinal, `$z` zero, `$p` paridade, `$b` empréstimo (borrow).

O RzIL do rizin 0.9.1 é uma S-expression com 14 efeitos `set`:

```text
(seq (set op1 (var rsp)) (set op2 (bv 64 0x10)) (set sub (- (var op1) (var op2))) (set rsp (var sub))
     (set _result (var sub)) (set pf (! (lsb (let _val (cast 8 false (var _result)) ...))))
     (set zf (is_zero (var _result))) (set sf (msb (var _result))) ... (set cf (|| ...)) (set of (|| ...)) (set af (|| ...)))
```

Cada flag é uma expressão booleana sobre bitvectors. Só a flag de paridade é um `let` de quatro níveis.

O P-code da especificação SLEIGH `x86:LE:64:default` via pypcode 4.0.1 são nove operações depois do `IMARK`:

```text
CF = RSP < 0x10
OF = sborrow(RSP, 0x10)
RSP = RSP - 0x10
SF = RSP s< 0x0
ZF = RSP == 0x0
unique[58300:8] = RSP & 0xff
unique[58400:1] = popcount(unique[58300:8])
unique[58500:1] = unique[58400:1] & 0x1
PF = unique[58500:1] == 0x0
```

Transferências de registrador com temporários no espaço `unique`. As flags são calculadas na própria instrução, de forma eager, e `CF` e `OF` são calculadas antes que a subtração sobrescreva `RSP`.

O VEX do pyvex 10.0.3 são sete instruções depois do `IMark`:

```text
t2 = GET:I64(offset=48)
t0 = Sub64(t2,0x0000000000000010)
PUT(offset=144) = 0x0000000000000008
PUT(offset=152) = t2
PUT(offset=160) = 0x0000000000000010
PUT(offset=168) = 0x0000000000000000
PUT(offset=48) = t0
```

Nenhuma flag aparece. O VEX nomeia registradores pelo seu offset no estado do guest, e o offset 48 é `rsp`. Os offsets 144 a 168 são `cc_op`, `cc_dep1`, `cc_dep2` e `cc_ndep`. O lifter armazena o código de operação 8, que é a subtração de 64 bits, e os dois operandos. Um desvio posterior que lê uma flag a calcula a partir do thunk. É por isso que `pcode.writesFlags` é verdadeiro e `vex.computesFlags` é falso no relatório do harness, e por isso o VEX é o mais curto dos quatro.

Os mesmos quatro lifters em `48 63 c7`, `movslq %edi, %rax`, a primeira instrução de `grade` em `-O1`, dão 5 tokens ESIL (`32,edi,~,rax,=`), 1 `set` do RzIL, 1 operação P-code (`RAX = sext(EDI)`) e 4 instruções VEX. Nenhum lifter escreve uma flag, porque a instrução não tem nenhuma. A própria listagem do Ghidra dessa instrução, capturada pelo script headless, imprime a mesma operação como `(register, 0x0, 8) INT_SEXT (register, 0x38, 4)`: o offset de registrador 0 é `RAX`, o offset `0x38` é `RDI` e os tamanhos são 8 e 4 bytes.

`83 f9 04`, `cmpl $0x4, %ecx`, da checagem de limites em `grade`, dá 30 tokens ESIL, 13 efeitos `set` do RzIL, 10 operações P-code e 7 instruções VEX com `cc_op` 7, a subtração de 32 bits. Nada escreve `%ecx`. As duas larguras de subtração que você encontrará no VEX são 7 para 32 bits e 8 para 64 bits, e o tradutor que você constrói carrega essa tabela.

## Quatro bases de endereço para uma função

Antes que o harness possa comparar qualquer coisa, ele precisa concordar consigo mesmo sobre onde uma função está. Faça a aritmética uma vez à mão para `grade` em `ledger-x86_64-O1.o`.

| Ferramenta | Endereço de `.text` | Endereço de `grade` | Offset |
|---|---|---|---|
| `llvm-objdump` | `0x0` | `0x10` | `0x10 - 0x0 = 0x10` |
| radare2, rizin | `0x08000040` | `0x08000050` | `0x08000050 - 0x08000040 = 0x10` |
| angr | `0x400000` | `0x400010` | `0x400010 - 0x400000 = 0x10` |
| Ghidra | `0x100000` | `0x100010` | `0x100010 - 0x100000 = 0x10` |

A tabela de símbolos diz que `grade` está em `.text + 0x10` com tamanho 46. Todas as ferramentas concordam depois que a base é removida. O harness lê a base de cada captura: `iSj` no radare2 e no rizin, a entrada da seção `.text` na captura do angr, o bloco de memória `.text` na captura do Ghidra e zero para a varredura. O teste `test_every_tool_places_grade_at_offset_0x10_from_its_own_base` fixa esse fato.

## Onde as ferramentas concordam e onde se dividem

O harness em `code/main.py` lê as capturas, reduz cada endereço e compara. Estes são os números que ele reporta, e os testes afirmam cada um deles.

### O caso de concordância: ledger em -O1

Quatro funções, 56 instruções na varredura, 54 dentro dos símbolos e 2 no padding. Toda ferramenta reporta os mesmos inícios de instrução em toda função: 9, 14, 13 e 18. Os quatro construtores de grafo reportam 3, 3, 5 e 4 blocos e 2, 3, 5 e 4 arestas, e os conjuntos de arestas são idênticos, par a par, entre radare2, rizin, angr e Ghidra. Os cinco blocos e cinco arestas de `total` são os que a lição 33 desenhou à mão.

A única diferença está no padding. Os 3 bytes entre funções (`66 90` depois de `grade`, `90` depois de `total`) são decodificados pela varredura, que não tem razão para parar, e pelo angr, que cria `sub_40003e` e `sub_40005f` sem símbolo. Radare2, rizin e Ghidra não reivindicam nenhum deles.

### O caso vetorizado: ledger em -O2

`total` tem 41 instruções em 10 blocos com 13 arestas, em cada um dos quatro construtores de grafo. O loop SSE2 e o loop escalar do restante, da lição 33, são cortados da mesma forma em todo lugar. O angr de novo adiciona duas funções no padding.

### A tabela de saltos: grade em -O0

Aqui as ferramentas se dividem, e a divisão é a lição.

| Ferramenta | Blocos | Arestas | O que a captura diz |
|---|---|---|---|
| radare2 | 3 | 2 | o bloco em `0x62` não tem sucessor; os bytes `0x76` a `0x9a` nunca são alcançados; faltam 8 inícios de instrução |
| rizin | 8 | 11 | o bloco em `0x62` carrega um `switch_op` com 5 casos e 4 alvos distintos |
| angr | 8 | 7 | os blocos dos casos existem, e a transferência em `0x62` vai para um nó de destino irresolúvel |
| Ghidra | 9 | 12 | o rótulo `switchD` em `0x74` divide o bloco; quatro fluxos `COMPUTED_JUMP` para `0x76`, `0x7f`, `0x88`, `0x91` |

Todas as quatro decodificaram as mesmas 33 instruções quando as alcançaram. O radare2 parou em `jmp rax` e deixou 36 bytes sem reivindicar, e o harness nomeia esse intervalo como código perdido. Rizin e Ghidra encontraram os quatro alvos distintos que a lição 33 leu das cinco relocações em `.rela.rodata`. O angr lista os blocos dos casos dentro de `grade` e ainda assim não tem aresta do bloco do salto até eles; sua captura registra a transferência em `0x62` como levando a um nó de destino irresolúvel, e seu decompilador imprimiu um `goto` computado. O Ghidra tem um bloco e uma aresta a mais que o rizin para o mesmo fluxo de controle porque sua análise de switch colocou um rótulo no `jmp rax` e o modelo de blocos inicia um novo bloco em um rótulo.

O grafo da lição 33 tinha 8 blocos e 11 arestas. O rizin o reproduz exatamente. O ponto é perceber que 9 e 11 e 7 e 2 não são quatro medidas de código encontrado. São quatro respostas para até onde uma ferramenta seguiu um salto indireto e onde escolheu cortar.

### Dados em código: sweep-trap

`lookup` tem 24 bytes, com os 4 bytes de tabela `31 c0 90 48` em `0x10`. A varredura reporta 8 inícios de instrução nesse intervalo. O harness lista suas diferenças em relação à maioria: inícios extras em `0x10`, `0x12` e `0x13`, e um início faltando em `0x14`. Esse é o `addq $0x1, %rax` da lição 33 um byte adiantado. Radare2, rizin e Ghidra reportam 6 inícios, 2 blocos, 1 aresta, e deixam `0x10` a `0x14` sem reivindicar. O angr reporta os mesmos 2 blocos e 1 aresta para `lookup` e depois inventa `sub_400010` sobre os bytes da tabela: 2 instruções em um bloco de 4 bytes que termina em `0x14`, onde começa o segundo bloco de `lookup`, de modo que o byte REX em `0x13` não pertence a nenhuma instrução. A última constatação do harness para este objeto é que nenhum construtor de grafo decodifica `0x10` a `0x14`, então esses bytes ficam dentro de uma função e são dados.

### Inventado e perdido, por ferramenta

Nos quatro objetos, o harness nomeia 9 funções que o angr inventa sem símbolo, todas no padding ou na tabela armadilha. Ele nomeia um intervalo que o radare2 perde, os 36 bytes de casos de `grade` em `-O0`. Nomeia 9 intervalos que a varredura linear decodifica e que nenhum construtor de grafo trata como código: as oito lacunas de padding mais a tabela armadilha. Não nomeia nenhuma função perdida em nenhuma ferramenta.

## Três decompiladores em grade

Três das ferramentas capturadas emitem texto parecido com C para `grade` em `-O1`. A fonte é `switch (score / 10)` com cinco casos, compilada para uma checagem de limites e uma tabela de valores de retorno.

Ghidra 12.1.4:

```c
uint grade(int param_1)
{
  uint uVar1;
  uint uVar2;

  uVar2 = param_1 / 10 - 6;
  uVar1 = -(param_1 >> 0x1f) ^ (uint)((ulong)((long)param_1 * 0x66666667) >> 0x3f);
  if (uVar2 < 5) {
    uVar1 = *(uint *)(&DAT_001000b4 + (ulong)uVar2 * 4);
  }
  return uVar1;
}
```

angr 10.0.3:

```c
extern unsigned int g_4000b4[4];

unsigned int grade(int a0)
{
    unsigned int v1;  // ecx
    unsigned int v2;  // eax

    v1 = (unsigned int)((long long)(a0 * 1717986919) >> 0x22) + (unsigned int)(a0 * 1717986919 >> 63) - 6;
    v2 = 0;
    if (v1 <= 4)
        v2 = g_4000b4[v1];
    return v2;
}
```

radare2 6.2.4, `pdc`:

```c
void sym.grade (int64_t arg1) {
    rax = edi
    rax = rax * 0x66666667
    rcx = rax
    rcx >>= 0x22
    rax >>>= 0x3f
    ecx += eax
    ecx += 0xfffffffa
    eax = 0
    v = ecx - 4
    if (((unsigned) v) <= 0) {
        eax = ecx
        rcx = rip
        eax = dword [rcx + rax*4]
    }
    return
}
```

Leia os três contra o pipeline. A reescrita de termos do Ghidra dobrou a multiplicação por `0x66666667` e o deslocamento de 34 de volta em `param_1 / 10`, que é o idioma da lição 34. O angr elevou os mesmos bytes e deixou a aritmética como `a0 * 1717986919 >> 0x22`. O `pdc` do radare2 é emulação ESIL mais sintaxe de pseudocódigo: nomes de registradores, sem variáveis, sem tipos, e a checagem de limites impressa como `<= 0` depois de uma subtração sem sinal. O Ghidra tipou a carga da tabela por meio de `DAT_001000b4`; o angr declarou `g_4000b4[4]`, quatro elementos onde a fonte tem cinco. Nem o Ghidra nem o angr recuperaram a enumeração de casos, porque em `-O1` não sobra nenhum switch nos bytes. Em `-O0`, onde a tabela de saltos existe, o Ghidra imprimiu `switch(param_1 / 10)` com casos 6 a 10 e um default, e o angr imprimiu um `goto` computado.

O rizin não tem decompilador próprio, e a captura registra que o `pdc` não existe lá. O HLIL do Binary Ninja e a ctree do Hex-Rays são as duas saídas que esta lição não pôde capturar.

## Construa na prática

Execute a demo:

```bash
cd phases/13-tools-and-protocols/37-the-reverse-engineering-landscape
python3 code/main.py
npx tsx code/main.ts
```

A saída é um relatório JSON. Ele abre com as versões das ferramentas registradas no momento da captura e com as ferramentas presentes na sua máquina, que podem estar todas ausentes. Depois, para cada um dos quatro objetos, dá as extensões dos símbolos, as lacunas de padding, a base que cada ferramenta usou, os inícios de função que cada ferramenta encontrou ou inventou e, para cada função, a concordância de inícios de instrução, contagens de blocos, contagens de arestas e as arestas que cada ferramenta não tem. Termina com a contabilidade de bytes por ferramenta, as notas das próprias ferramentas, uma lista de constatações em frases simples e a seção de IR: a saída do tradutor para as três instruções ao lado das contagens medidas nas elevações capturadas.

Formato esperado:

```json
{
  "captureTools": {"llvm-objdump": "Apple LLVM version 17.0.0", "radare2": "radare2 6.2.4 ...", "rizin": "rizin 0.9.1 ...", "angr": "10.0.3", "ghidra": "12.1.4"},
  "localTools": {"radare2": "absent", "...": "..."},
  "fixtures": {
    "ledger-x86_64-O0.o": {
      "bases": {"llvm-objdump": "0x0", "radare2": "0x8000040", "angr": "0x400000", "ghidra": "0x100000", "...": "..."},
      "functions": {"grade": {"blocks": {"radare2": 3, "rizin": 8, "angr": 8, "ghidra": 9}, "edges": {"radare2": 2, "rizin": 11, "angr": 7, "ghidra": 12}, "...": "..."}},
      "findings": ["radare2 never reaches bytes 0x76-0x9a inside grade that the other graph builders decode", "..."]
    }
  },
  "ir": {"translator": [{"text": "subq $0x10, %rsp", "flags": {"pcodeLike": "eager", "vexLike": "thunk"}, "...": "..."}], "observed": {"...": "..."}}
}
```

Leia `code/main.py` nesta ordem:

1. `read_text_symbols()` lê os cabeçalhos de seção e os símbolos `STT_FUNC` de `.text`. A tabela de símbolos é a única verdade de referência que o harness tem, e `TextSection.gaps()` deriva o padding a partir dela.
2. `parse_objdump()`, `parse_r2_family()`, `parse_angr()` e `parse_ghidra()` transformam cada uma uma captura em um `ToolView`: uma base, as instruções como offset para comprimento e um `FunctionView` por função com blocos, arestas e qualquer texto decompilado. Cada parser conhece o vocabulário de uma ferramenta e nada mais.
3. `majority()` e `ranges()` são os dois auxiliares que toda comparação usa.
4. `function_report()` compara inícios de instrução contra a maioria dos construtores de grafo, depois contagens de blocos, depois conjuntos de arestas, e lista o que cada ferramenta não tem.
5. `byte_report()` contabiliza cada byte como código dentro de um símbolo, padding, sem reivindicação, inventado ou perdido, e nomeia os bytes dentro de símbolos que nenhum construtor de grafo decodifica.
6. `findings()` transforma isso em frases, e `compare()` monta um relatório por objeto.
7. `decode_small()`, `to_pcode_like()` e `to_vex_like()` são o tradutor: três codificações em forma de registrador, um estilo eager, um estilo thunk.
8. `observed_ir()` mede as elevações capturadas, e `figure_data()` monta a linha do tempo, a tabela de estágios e a evidência que a figura mostra.

Existem mais três comandos. `python3 code/main.py compare FIXTURE.o` imprime o relatório de um objeto. `python3 code/main.py ir 4883ec10` imprime as duas formas do tradutor para uma instrução. `python3 code/main.py figure-data` imprime os dados embutidos na figura.

As capturas foram feitas uma vez por `code/fixtures/capture_tools.py`, que registra cada comando e versão em `captures.json`. O harness e os testes nunca iniciam uma ferramenta. Se você tem as ferramentas, execute o script de captura para atualizar os arquivos e leia o README dos fixtures para o ambiente de que ele precisa.

## Use na prática

Use o harness em um novo objeto nesta ordem.

1. Construa o objeto você mesmo e guarde o comando do compilador. Leia a tabela de símbolos antes de abrir qualquer ferramenta, para saber quantas funções existem e onde está o padding.
2. Capture cada ferramenta uma vez em modo headless. Guarde a saída bruta e o comando exato ao lado do objeto. Uma discordância que você não consegue reler não é uma constatação.
3. Confira a base. Escolha uma função e confirme que toda ferramenta a coloca no mesmo offset depois de subtrair seu endereço de `.text`. Se uma não colocar, pare e descubra o que essa ferramenta carregou.
4. Compare primeiro os inícios de instrução. Se os construtores de grafo discordam aqui, o restante da comparação trata de decodificação e não de análise.
5. Compare blocos e arestas, e leia as notas de cada ferramenta antes de julgar uma contagem. Um `switch_op`, um `COMPUTED_JUMP` ou um nó de destino irresolúvel explica a maior parte das diferenças.
6. Contabilize os bytes. Padding que uma ferramenta reivindica é uma heurística em ação. Bytes de símbolo que uma ferramenta deixa são uma caminhada interrompida. Bytes de símbolo que nenhum construtor de grafo reivindica são dados.
7. Anote quais ferramentas você não executou. Uma descrição vinda de documentação é útil e é um tipo de evidência diferente de uma captura.

## Laboratório interativo

### Laboratório A: uma função, quatro bases

A partir do diretório `code`, abra o Python:

```bash
cd phases/13-tools-and-protocols/37-the-reverse-engineering-landscape/code
python3 -q
```

Execute:

```python
from main import *
views = load_views("ledger-x86_64-O1.o")
{tool: hex(view.base) for tool, view in views.items()}
{tool: hex(view.functions["grade"].start + view.base) for tool, view in views.items()}
```

Anote os quatro endereços brutos antes de executar a segunda linha e confira-os com a tabela desta lição. Depois troque `grade` por `grade_label` e calcule à mão onde ela fica no Ghidra.

### Laboratório B: a tabela de saltos por quatro lados

```python
report = compare("ledger-x86_64-O0.o")
report["functions"]["grade"]["blocks"]
report["functions"]["grade"]["edgesMissingPerTool"]["radare2"]
report["notes"]["rizin"]
report["notes"]["ghidra"]
report["bytes"]["radare2"]["misses"]
```

Conte as arestas que o radare2 não tem e associe cada uma a uma linha da listagem de `-O0` da lição 33. Depois leia a nota do Ghidra e encontre o rótulo `switchD` na captura do Ghidra.

### Laboratório C: flags eager contra um thunk

```python
translate("48 83 ec 10")["pcodeLike"]
translate("48 83 ec 10")["vexLike"]
translate("83 f9 04")["vexLike"]
{row["name"]: (row["pcode"]["ops"], row["vex"]["statements"]) for row in observed_ir()["instructions"]}
```

Encontre a constante `cc_op` nas duas saídas e explique por que uma é 8 e a outra 7. Depois tente `translate("48 01 c8")` e leia o `TranslateError`.

### Laboratório D: a armadilha sob cinco ferramentas

```python
report = compare("sweep-trap.o")
report["functions"]["lookup"]["instructionStarts"]
report["bytes"]["dataInsideSymbols"]
report["functionStarts"]["angr"]
```

Decodifique no papel os bytes `31 c0 90 48 83 c0 01` como uma varredura faria, e depois como uma descida faria após o `jmp`. Associe suas duas listagens aos inícios extras e faltantes que o harness reporta.

## Laboratório prático

Adicione uma quinta captura e estenda o harness.

Requisitos:

- Escolha uma ferramenta que esta lição não capturou e que você consiga executar na sua máquina: `objdump` do GNU, LIEF com Capstone, uma sessão do Binary Ninja Free exportada à mão ou o Ghidra com um conjunto de analisadores diferente. Capture a saída dela nos quatro objetos com o comando exato e a versão em `captures.json`.
- Escreva um parser que transforme a captura em um `ToolView` com a base da ferramenta, instruções, funções, blocos onde a ferramenta os tem e arestas onde as tem.
- Adicione a ferramenta a `TOOLS` e, se ela constrói um grafo, a `DESCENT_TOOLS`. Execute a demo e leia o que mudou nos conjuntos de maioria.
- Escreva um teste que afirme as contagens de blocos da ferramenta em `ledger-x86_64-O1.o` e um teste que afirme o que ela faz com a tabela armadilha.
- Escreva um parágrafo para a lição que diga, nas palavras da própria ferramenta, como ela chama o loader, o desmontador e o CFG.

Sucesso significa que `python3 code/main.py` reporta a nova ferramenta em `captureTools`, toda função em `ledger-x86_64-O1.o` mantém `allDescentToolsAgree` verdadeiro e as constatações para `sweep-trap.o` dizem o que a nova ferramenta fez com os bytes `0x10` a `0x14`.

## Artefato da lição

Esta lição inclui `outputs/skill-the-reverse-engineering-landscape.md`. Use-o para executar várias ferramentas em um objeto que você construiu, reduzir os endereços delas a uma base e reportar, por função, onde elas concordam em inícios de instrução, blocos e arestas, e quais bytes cada ferramenta inventa ou perde. Ele exige capturas com comandos e versões registrados, uma tabela de símbolos lida do arquivo e uma declaração de quais ferramentas foram descritas somente a partir de documentação.

## Verifique

Execute a demo e a suíte determinística:

```bash
cd phases/13-tools-and-protocols/37-the-reverse-engineering-landscape
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

A verificação deve provar:

- o leitor de ELF encontra quatro símbolos de função em `ledger-x86_64-O1.o` com tamanhos 16, 46, 31 e 63, e duas lacunas de padding
- as capturas de varredura têm 86, 56, 84 e 11 instruções para os quatro objetos
- radare2 e rizin reportam as mesmas instruções, blocos e arestas em `ledger-x86_64-O1.o`, e somente o radare2 tem texto de `pdc`
- o angr marca `sub_40003e` e `sub_40005f` como funções sem símbolo
- os blocos do Ghidra para `total` são os cinco blocos da lição 33 e seus fluxos de chamada não são arestas do grafo
- toda ferramenta coloca `grade` no offset `0x10` depois de sua base ser removida
- toda ferramenta concorda em todo início de instrução em toda função de `ledger-x86_64-O1.o`
- os quatro construtores de grafo reportam 3, 3, 5, 4 blocos e 2, 3, 5, 4 arestas ali, com conjuntos de arestas idênticos
- `total` em `-O2` tem 10 blocos e 13 arestas em todo construtor de grafo
- `grade` em `-O0` tem 3, 8, 8 e 9 blocos e 2, 11, 7 e 12 arestas em radare2, rizin, angr e Ghidra, com as razões nas notas de cada ferramenta
- `grade_label` em `-O0` é um bloco em todo lugar, exceto no angr, que termina um bloco na chamada
- o angr inventa uma função por lacuna de padding mais uma na tabela armadilha, e nenhuma outra ferramenta inventa ou perde uma função
- a varredura ganha os inícios `0x10`, `0x12`, `0x13` e perde `0x14` na armadilha, e nenhum construtor de grafo decodifica `0x10` a `0x14`
- as constatações nomeiam o intervalo perdido no radare2 e toda função inventada no angr
- o manifesto registra uma versão e um comando para os 21 arquivos de captura
- três ferramentas decompilam `grade`, e somente o Ghidra dobra o idioma da divisão
- o tradutor escreve CF, OF, SF, ZF, PF de forma eager em um estilo e um thunk `cc_op` no outro, não escreve registrador para `cmp` e nenhuma flag para `movslq`
- o tradutor recusa formas de memória, outros opcodes, bits REX extras e comprimentos errados
- os números `cc_op` 8 e 7 do tradutor são iguais aos do VEX capturado
- as elevações capturadas dão 9, 1, 10 operações P-code e 7, 4, 7 instruções VEX para as três instruções
- a linha do tempo vai de 1973 a 2026 em ordem, o pipeline tem oito estágios e seis ferramentas com um termo em cada célula, e as duas ferramentas fechadas são marcadas como não executadas
- a figura interativa embute os mesmos dados que o harness produz

## Modos de falha em produção

| Falha | O que o relatório fraco diz | O que o harness deve provar |
|---|---|---|
| Endereços brutos de ferramentas diferentes | "as ferramentas discordam sobre onde está grade" | um único offset depois de cada base ser removida, conferido em uma função |
| Contagem de blocos como medida de código encontrado | "o Ghidra encontrou mais código" | os mesmos inícios de instrução, com o bloco extra explicado por um rótulo |
| Uma ferramenta como oráculo | "o objdump mostra que os bytes da tabela são instruções" | a varredura é uma varredura linear; três construtores de grafo deixam os bytes sem reivindicação |
| Funções de padding contadas como descobertas | "o angr encontrou sete funções a mais" | todas ficam em uma lacuna de padding ou sobre dados, e nenhuma tem símbolo |
| Uma caminhada interrompida reportada como código morto | "os quatro blocos dos casos são inalcançáveis" | 36 bytes perdidos por uma ferramenta e alcançados por três |
| Contagens de arestas comparadas sem as notas | "rizin e Ghidra discordam sobre grade" | os mesmos quatro alvos computados, uma divisão extra em um rótulo |
| A aritmética de um decompilador lida como o programa | "a função multiplica por 1717986919" | o idioma da lição 34, dobrado por uma ferramenta e deixado por outra |
| Uma ferramenta fechada descrita como se tivesse sido executada | "o Binary Ninja reporta cinco blocos" | a figura e a tabela a marcam como somente documentação |
| Capturas sem comandos | "executamos o radare2" | o manifesto com versão, comando e data para todo arquivo |
| Uma IR sem flags lida como uma elevação com perdas | "o VEX descartou as flags" | o thunk em `cc_op`, `cc_dep1`, `cc_dep2`, avaliado no desvio |

## Regra operacional

Capture cada ferramenta uma vez com seu comando e versão, reduza todo endereço a uma base e compare inícios de instrução antes de blocos e blocos antes de arestas. Contabilize cada byte como reivindicado, padding, dado ou perdido. Leia a nota da própria ferramenta antes de julgar sua contagem e diga quais ferramentas você só conhece por leitura.

## Leitura complementar

- [Cifuentes, "Reverse Compilation Techniques", PhD thesis, QUT (1994)](https://eprints.qut.edu.au/36820/)
- [Cifuentes and Gough, "Decompilation of Binary Programs", Software: Practice and Experience (1995)](https://doi.org/10.1002/spe.4380250706)
- [Van Emmerik, "Static Single Assignment for Decompilation", PhD thesis, University of Queensland (2007)](https://espace.library.uq.edu.au/view/UQ:158682)
- [Schwartz, Lee, Woo, Brumley, "Native x86 Decompilation Using Semantics-Preserving Structural Analysis and Iterative Control-Flow Structuring" (USENIX Security 2013)](https://www.usenix.org/conference/usenixsecurity13/technical-sessions/presentation/schwartz)
- [Yakdan et al., "No More Gotos" (NDSS 2015)](https://www.ndss-symposium.org/ndss2015/ndss-2015-programme/no-more-gotos-decompilation-using-pattern-independent-control-flow-structuring-and-semantics/)
- [Basque et al., "Ahoy SAILR! There is No Need to DREAM of C" (USENIX Security 2024)](https://www.usenix.org/conference/usenixsecurity24/presentation/basque)
- [Andriesse et al., "An In-Depth Analysis of Disassembly on Full-Scale x86/x64 Binaries" (USENIX Security 2016)](https://www.usenix.org/conference/usenixsecurity16/technical-sessions/presentation/andriesse)
- [Flake, "Structural Comparison of Executable Objects" (DIMVA 2004)](https://dl.gi.de/items/7f573931-cb51-49ef-a12c-0452a9fb0ea4)
- [Maranzano and Bourne, "A Tutorial Introduction to ADB", Bell Labs (1977)](http://squoze.net/UNIX/v7/files/doc/18_adb.pdf)
- [Stallman, KTH lecture on GDB entering distribution (30 October 1986)](https://www.gnu.org/philosophy/stallman-kth.html)
- [Hex-Rays, "IDA: celebrating 30 years of binary analysis innovation"](https://hex-rays.com/blog/ida-celebrating-30-years-of-binary-analysis-innovation)
- [Guilfanov, "Decompiler internals: microcode", Recon Brussels 2018 (slides)](https://www.recon.cx/2018/brussels/resources/slides/RECON-BRX-2018-Decompiler-internals-microcode.pdf)
- [Hex-Rays, microcode view and maturity levels](https://docs.hex-rays.com/core/decompiler/how-tos/microcode-view)
- [Hex-Rays, IDA 9.4 release notes](https://docs.hex-rays.com/release-notes/9_4)
- [Hex-Rays, IDA Free](https://hex-rays.com/ida-free)
- [Ghidra releases (12.1.4)](https://github.com/NationalSecurityAgency/ghidra/releases)
- [Ghidra P-code reference](https://github.com/NationalSecurityAgency/ghidra/blob/master/GhidraDocs/languages/html/pcoderef.html)
- [Ghidra decompiler source, main work flow and Action classes](https://github.com/NationalSecurityAgency/ghidra/tree/master/Ghidra/Features/Decompiler/src/decompile/cpp)
- [Ghidra analyzeHeadless README](https://github.com/NationalSecurityAgency/ghidra/blob/master/Ghidra/RuntimeScripts/support/analyzeHeadlessREADME.md)
- [Binary Ninja, BNIL overview](https://docs.binary.ninja/dev/bnil-overview.html)
- [Binary Ninja, "Architecture Agnostic Function Detection in Binaries" (2017)](https://binary.ninja/2017/11/06/architecture-agnostic-function-detection-in-binaries.html)
- [Binary Ninja, batch processing and headless licences](https://docs.binary.ninja/dev/batch.html)
- [Binary Ninja 6.0 "Krypton" release post](https://binary.ninja/2026/09/03/binary-ninja-6.0-krypton.html)
- [Binary Ninja Free](https://binary.ninja/free/)
- [radare2 book, ESIL](https://book.rada.re/emulation/esil.html)
- [radare2 book, decompilers](https://book.rada.re/arch/decompile.html)
- [radare2 releases (6.2.4)](https://github.com/radareorg/radare2/releases)
- [rizin, RzIL design notes](https://github.com/rizinorg/rizin/blob/dev/doc/rzil.md)
- [rizin releases (0.9.1)](https://github.com/rizinorg/rizin/releases)
- [Announcing Rizin (8 December 2020)](https://rizin.re/posts/announcing-rizin/)
- [Cutter releases (2.5.0)](https://github.com/rizinorg/cutter/releases)
- [angr documentation, CFG recovery](https://docs.angr.io/en/latest/analyses/cfg.html)
- [angr documentation, the decompiler and its analysis passes](https://docs.angr.io/en/latest/analyses/decompiler.html)
- [angr documentation, intermediate representation (VEX)](https://docs.angr.io/en/latest/advanced-topics/ir.html)
- [angr on PyPI (10.0.3)](https://pypi.org/project/angr/)
- [pypcode on PyPI](https://pypi.org/project/pypcode/)
- [llvm-objdump command guide](https://llvm.org/docs/CommandGuide/llvm-objdump.html)
- [GNU objdump manual](https://sourceware.org/binutils/docs/binutils/objdump.html)
- [LIEF documentation](https://lief.re/doc/stable/index.html)
- [Capstone releases](https://github.com/capstone-engine/capstone/releases)
- [BinDiff releases (v8, open source)](https://github.com/google/bindiff/releases/tag/v8)
- [Diaphora](https://github.com/joxeankoret/diaphora)
- [Hopper Disassembler downloads](https://www.hopperapp.com/download.html)
- [Compiler Explorer](https://github.com/compiler-explorer/compiler-explorer)
- [LLDB announced as an LLVM subproject (2010)](https://blog.llvm.org/2010/06/new-lldb-debugger.html)
- [Boomerang decompiler](https://boomerang.sourceforge.net/)
- [Tan et al., "LLM4Decompile" (EMNLP 2024)](https://aclanthology.org/2024.emnlp-main.203/)
- [Gao et al., "DecompileBench" (Findings of ACL 2025)](https://aclanthology.org/2025.findings-acl.1194/)
- [Liu, Raff, Micinski, "When LLM Decompilers Recompile More and Preserve Less" (2026)](https://arxiv.org/abs/2609.05370)
