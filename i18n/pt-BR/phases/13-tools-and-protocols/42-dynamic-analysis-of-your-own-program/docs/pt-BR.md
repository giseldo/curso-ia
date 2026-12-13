# Análise Dinâmica do Seu Próprio Programa: Depuradores, Traces e Confirmação de Afirmações Estáticas

> Um breakpoint atingido é uma observação sobre uma execução de uma compilação. Esta lição constrói o harness que transforma essas observações em veredictos confirmado, refutado e não observado sobre as afirmações que as lições estáticas fizeram.

**Tipo:** Construção
**Linguagens:** Python, TypeScript, C, assembly arm64, linguagem de comandos do lldb
**Pré-requisitos:** Phase 13 · 33 (disassembly and control flow), Phase 13 · 35 (evidence, confidence, and unknowns)
**Tempo:** ~130 minutos

## Objetivos de aprendizagem

- Explicar o que um depurador precisa do sistema operacional no Linux (`ptrace`) e no macOS (portas de tarefa Mach e portas de exceção), e por que um shell em sandbox não consegue iniciar um processo depurado.
- Definir breakpoints de software por nome e por endereço de listagem, definir um watchpoint de hardware e ler os limites que o processador impõe a ambos.
- Conduzir o lldb em modo batch a partir do Python com um stop hook que registra registradores, memória e variáveis de frame a cada parada, e analisar a transcrição de volta para uma linha do tempo.
- Verificar afirmações estáticas das lições 32, 33, 34 e 41 contra essa linha do tempo: registradores de argumento, deslocamentos de campo de struct, qual aresta um desvio condicional seguiu e quais chamadas aconteceram.
- Executar o mesmo plano contra uma compilação `-O2`, ler breakpoints que resolvem e nunca são atingidos e dizer o que isso prova e o que não prova.
- Salvar e carregar um arquivo core, e nomear o que um core de estilo stack deixa de fora.
- Mapear os conjuntos de comandos do gdb e do lldb, e posicionar `strace`, `ltrace`, `bpftrace`, `dtrace` e `rr` no sistema operacional certo com suas versões e licenças.
- Declarar os fatos de assinatura de código do macOS que permitem ao lldb depurar um binário que você mesmo compilou, e as duas condições sob as quais ele recusa.

## O problema

A Lição 41 leu `struct account` do DWARF e disse que `balance` fica no deslocamento 4. A Lição 33 construiu o grafo de fluxo de controle de `classify` e disse que o primeiro desvio vai para o bloco `return -1` quando o saldo é negativo. A Lição 32 disse que os dois primeiros argumentos chegam em `x0` e `x1`. Cada uma dessas frases foi derivada de bytes. Nenhuma delas foi observada.

Um agente então lê o mesmo programa e relata "main chama `bump`, `classify` e `sum_balances`". A tabela de símbolos lista os três, então a frase parece segura. Você compila o programa em `-O2`, define um breakpoint em cada função e executa. O processo imprime suas quatro linhas e sai. Todo breakpoint relata `hit count = 0`.

O agente não estava errado sobre o código-fonte. Ele estava errado sobre a compilação sobre a qual foi questionado. O compilador fez inline das três chamadas e dobrou `sum_balances(rows, 3)` na constante 315. A única maneira de saber isso para este binário nesta máquina é executá-lo sob um depurador e olhar.

Esta lição constrói um harness que faz essa inspeção. Ele compila `account.c`, lê a listagem, planeja uma sessão lldb, executa e avalia cada afirmação estática contra o que as paradas mostram. A avaliação tem três resultados. `confirmed` significa que uma parada mostrou que a afirmação é verdadeira para esta execução. `refuted` significa que uma parada mostrou que é falsa. `not-observed` significa que nenhuma parada pôde testá-la, e o registro diz por quê. A Lição 35 então armazena cada veredicto como um registro `observed` com autoridade `controlled-replay`.

```figure
re-42-run-timeline
```

## Um depurador são três serviços de sistema e uma tabela

Um depurador faz quatro coisas com um processo cujo código ele não possui. Ele para o processo, lê e escreve seus registradores, lê e escreve sua memória e é avisado quando o processo para novamente. O kernel fornece cada uma dessas coisas como um serviço, e os serviços diferem por sistema operacional.

No Linux o serviço é `ptrace(2)`. A página de manual diz que ele "fornece um meio pelo qual um processo (o tracer) pode observar e controlar a execução de outro processo". `PTRACE_TRACEME` permite que um filho anuncie que seu pai vai rastreá-lo, `PTRACE_ATTACH` anexa a um processo não relacionado, `PTRACE_PEEKDATA` lê "uma palavra no endereço addr na memória do tracee", `PTRACE_GETREGS` lê os registradores e `PTRACE_SINGLESTEP` executa uma instrução. O módulo Yama limita o attach: `/proc/sys/kernel/yama/ptrace_scope` no padrão 1 significa "o processo alvo deve ser descendente do chamador", 2 significa que apenas um administrador pode anexar e 3 significa que ninguém pode.

No macOS `ptrace` é uma interface menor. O manual da Apple lista `PT_TRACE_ME`, `PT_ATTACHEXC`, `PT_STEP`, `PT_CONTINUE` e `PT_KILL`, e diz que com `PT_ATTACHEXC` "sinais do filho vão para o pai como exceções Mach". Memória e registradores não passam por `ptrace` de jeito nenhum. O `debugserver` do lldb chama `task_for_pid()` para obter uma porta de tarefa Mach para o processo, depois `task_set_exception_ports()` para que breakpoints cheguem como mensagens de exceção. O daemon de sistema `taskgated` decide quem pode chamar `task_for_pid`.

Você pode ver o custo desse design em uma transcrição que esta lição guarda. O shell da sessão roda sob um sandbox Seatbelt. O mesmo plano que produz onze paradas fora do sandbox produz isto dentro dele:

```text
(lldb) run
error: process exited with status -1 (attach failed ((os/kern) invalid address))
```

O processo foi criado e depois não pôde ser adotado. O erro é sobre os direitos do depurador, e não diz nada sobre o programa. O harness o registra como uma falha de lançamento, com zero paradas e nenhum veredicto.

A tabela é a tabela de breakpoints. O depurador lembra qual byte de instrução ele substituiu em qual endereço, para poder devolver o original quando você continua, e conta os acertos por localização. `breakpoint list` imprime essa tabela, e o harness a lê ao final de toda execução.

## Breakpoints: um byte ou uma palavra substituída

Um breakpoint de software é uma instrução na qual o processador dispara uma armadilha (trap), escrita sobre os primeiros bytes da instrução em que você quer parar. Em x86-64 isso é `INT3`, opcode `CC`, com um byte de comprimento, que o manual da Intel descreve como "destinado a chamar o tratador de exceção de debug". Em arm64 é `BRK #imm16`, uma instrução de quatro bytes cuja exceção "registra a exceção em ESR_ELx, usando o valor EC 0x3C". O manual da Arm acrescenta que o endereço de retorno preferido é a própria instrução `BRK`, razão pela qual uma parada relata o endereço da instrução substituída e não o da seguinte.

O lldb define breakpoints por nome, por arquivo e linha ou por endereço. Por nome ele pula o prólogo:

```text
(lldb) breakpoint set -n bump
Breakpoint 1: where = account-O0`bump + 12 at account.c:13:19, address = 0x00000001000004bc
```

`bump + 12` é a quarta instrução. As três antes dela são `sub sp, sp, #0x10`, `str x0, [sp, #0x8]` e `str w1, [sp, #0x4]`, a configuração de frame que a tabela de linhas DWARF atribui à linha de abertura da função. Na parada, `x0` e `x1` ainda guardam os argumentos, porque o prólogo apenas os copiou.

Por endereço, o lldb precisa saber a qual módulo o endereço pertence. Um `breakpoint set -a 0x100000504` puro antes de o processo existir é um endereço de carga sem seção por trás, e em um primeiro teste ficou `unresolved` durante toda a execução com `hit count = 0`. A forma que o harness usa nomeia o módulo:

```text
(lldb) breakpoint set -a 0x100000504 -s account-O0
Breakpoint 4: address = 0x0000000100000504
```

Com `-s` o número é um endereço de arquivo dentro de `account-O0`, o lldb soma o slide de carga e, após a execução, a localização lê `resolved, hit count = 2`. A listagem da lição 33 dá endereços de arquivo, portanto essa é a forma que conecta uma listagem estática a uma parada dinâmica.

### Decodifique o desvio à mão

O primeiro desvio condicional em `classify` em `-O0` é a palavra `36f800a8` em `0x1000004f0`, que `llvm-objdump` imprime como `tbz w8, #0x1f, 0x100000504`. Decodifique-a pela codificação Arm A64 de `TBZ`.

1. O bit 31 é `b5`, o bit alto do número do bit. É 0.
2. Os bits 30 a 25 são `011011`, o grupo test-and-branch. O bit 24 é 0, o que seleciona `TBZ` e não `TBNZ`.
3. Os bits 23 a 19 são `b40`, os cinco bits inferiores do número do bit: `11111` = 31. Com `b5` = 0 o bit testado é o 31, o bit de sinal de um valor de 32 bits.
4. Os bits 18 a 5 são `imm14`: `00000000000101` = 5. O deslocamento do desvio é `imm14 * 4` = 20 = `0x14`, portanto o alvo é `0x1000004f0 + 0x14 = 0x100000504`.
5. Os bits 4 a 0 são `Rt`: `01000` = 8, portanto o registrador é `w8`.

`w8` foi carregado uma instrução antes por `ldr w8, [x8, #0x4]`, que é `a->balance` no deslocamento 4. `TBZ` desvia quando o bit é zero. O desvio é tomado quando o bit de sinal está limpo, o que é `balance >= 0`. O código-fonte escreveu `if (a->balance < 0) return -1;`, portanto o compilador inverteu a condição: a aresta tomada pula o bloco `return -1`, e o fall-through em `0x1000004f4` entra nele. A afirmação estática que o harness carrega é, portanto, uma afirmação de aresta com um predicado: tomada quando `a->balance >= 0`, fall-through caso contrário. O lift do segundo desvio funciona da mesma forma. `subs w8, w8, #0xc8` calcula `balance - 200` e `b.le 0x100000524` é tomado quando isso é no máximo zero, o que é `balance <= 200`.

## Watchpoints são de hardware e poucos

Um watchpoint para o processo quando a memória em um endereço é acessada. Ele não pode ser uma instrução substituída, porque qualquer instrução em qualquer lugar pode fazer o acesso. Processadores portanto carregam um pequeno conjunto de comparadores de endereço. Em x86-64 eles são os registradores de debug: `DR0` até `DR3` guardam "os endereços de até 4 breakpoints", e `DR7` habilita cada um e define sua condição (execução, escrita ou leitura-escrita) e seu comprimento (1, 2, 4 ou 8 bytes). Em arm64 os pares são `DBGWVR<n>_EL1`, que "guarda o endereço virtual de dados usado para correspondência de watchpoint", e `DBGWCR<n>_EL1` para os controles, e o manual da Arm diz "Uma implementação pode incluir entre 2-64 watchpoints".

O lldb relata o número que lhe foi dado:

```text
(lldb) watchpoint set variable a->balance
Watchpoint created: Watchpoint 1: addr = 0x16fdfe00c size = 4 state = enabled type = m
(lldb) watchpoint list
Number of supported hardware watchpoints: 4
```

Quatro nesta máquina. O endereço vigiado `0x16fdfe00c` é `x0 + 4`: o ponteiro da struct na parada de `bump` mais o deslocamento DWARF de `balance`. `size = 4` é o `int`. `type = m` significa modificar. Quando os slots acabam o lldb recusa o próximo watchpoint, e como uma região que não é alinhada ou não é potência de dois pode consumir dois slots, o número de watchpoints que você pode definir pode ser menor que quatro.

Watchpoints de dados relatam após o acesso. O manual da Intel diz "uma instrução que escreve memória sobrescreve os dados originais antes que a exceção de debug gerada por um breakpoint de dados seja gerada", e o lldb mantém o valor antigo em seu próprio cache para imprimir ambos:

```text
Watchpoint 1 hit:
old value: 250
new value: 255
* thread #1, queue = 'com.apple.main-thread', stop reason = watchpoint 1
    frame #0: 0x00000001000004d0 account-O0`bump(a=0x000000016fdfe008, by=5) at account.c:14:12
```

A parada é em `0x1000004d0`, a instrução após `str w8, [x9, #0x4]` em `0x1000004cc`. Uma peculiaridade vale a pena conhecer antes de analisar a saída. Logo após `watchpoint set`, o lldb imprime `Watchpoint 1 hit:` com um valor antigo vazio e `new value: 250`. Essa é a leitura inicial, e o harness ignora um acerto sem valor antigo.

## Passo a passo, Stop Hooks e Modo Batch

A gramática de comandos do lldb é `<noun> <verb> [-options] [arguments]`. Os verbos de passo são `thread step-in` (`s`), `thread step-over` (`n`), `thread step-inst` (`si`), `thread step-inst-over` (`ni`) e `thread step-out` (`finish`). `thread until 12` executa até uma linha. `thread return <expr>` retorna antecipadamente com um valor. O harness não avança passo a passo. Ele para em endereços planejados e deixa um stop hook fazer a leitura:

```text
target stop-hook add -o "register read x0 x1 pc" -o "memory read -s4 -fx -c24 $x0" -o "frame variable -P 1"
```

`-o` pode ser repetido, e os comandos executam em ordem a cada parada. `register read` nomeia os dois registradores de argumento e o contador de programa. `memory read -s4 -fx -c24 $x0` imprime 24 palavras de quatro bytes em hexadecimal a partir do endereço em `x0`, que são 96 bytes, três linhas de `struct account`. `frame variable -P 1` imprime os argumentos e locais e expande ponteiros um nível, de modo que `a` mostra seus cinco campos.

O modo batch é `lldb -b`. O manual diz que `--batch` executa os comandos de `-s`, `-S`, `-o` e `-O` e depois sai, e que se um comando parar "devido a um sinal ou crash, o depurador retornará ao prompt interativo". O harness grava o plano em um arquivo e o passa com `-s`. Uma configuração importa: `settings set interpreter.stop-command-source-on-error false`. Sem ela, o primeiro `continue` após o processo ter saído encerra o arquivo inteiro, e `breakpoint list` nunca roda. Com ela, o lldb imprime `error: Process must be launched.` e prossegue.

Dois fatos sobre o formato da saída decidem como o parser funciona. Primeiro, a saída do hook é impressa conforme o hook roda, e o bloco `Process N stopped` com sua linha `frame #0` é impresso depois. O parser portanto coleta linhas de registradores, memória e variáveis em um bloco pendente e anexa o bloco à próxima linha `frame #0` que encontrar. Um bloco cujo contador de programa está em `dyld` em `_dyld_start` é a parada de entrada antes de o programa rodar, e nenhum `frame #0` nunca o reivindica. Segundo, um breakpoint com `--auto-continue` não relata sua parada de forma alguma, e um stop hook não roda para ele. Uma primeira versão deste harness usou auto-continue e não registrou nada. O plano usa breakpoints simples e um orçamento fixo de comandos `continue` em vez disso.

## O plano vem da listagem

`Plan.commands()` constrói o arquivo de comandos a partir do texto de `llvm-objdump -d` do binário que vai executar. Para `account-O0`:

```text
breakpoint set -n bump
breakpoint set -n classify
breakpoint set -n sum_balances
breakpoint set -a 0x100000504 -s account-O0
breakpoint set -a 0x1000004f4 -s account-O0
breakpoint set -a 0x100000524 -s account-O0
breakpoint set -a 0x100000514 -s account-O0
target stop-hook add -o "register read x0 x1 pc" -o "memory read -s4 -fx -c24 $x0" -o "frame variable -P 1"
run
watchpoint set variable a->balance
watchpoint list
continue
...
breakpoint list
watchpoint list -v
```

Os três breakpoints por nome são as entradas das funções. Os quatro breakpoints por endereço são o alvo e o fall-through de cada desvio condicional que `Listing.conditional_branches()` encontra em `classify`: `tbz` em `0x1000004f0` e `b.le` em `0x100000510`. O watchpoint é definido na primeira parada, que o plano espera que seja `bump`. Dezesseis comandos `continue` seguem, mais do que qualquer execução precisa, e os excedentes falham inofensivamente após a saída. O orçamento não é conhecimento sobre o programa. É um teto.

As afirmações são construídas a partir das mesmas entradas por `claims_for()`:

| Id | Tipo | Afirmação | Origem |
|---|---|---|---|
| `arg-registers` | argument-register | em toda entrada os primeiros argumentos chegam em `x0` e `x1` | lição 32 e AAPCS64 |
| `field-offsets` | field-offset | `struct account` tem 32 bytes com `kind` em 0, `balance` em 4, `code` em 8, `rate` em 16, `label` em 24 | lição 41 e o dump DWARF |
| `branch-1` | branch-taken | `tbz` em `0x1000004f0` vai para `0x100000504` quando `a->balance >= 0`, caso contrário para `0x1000004f4` | arestas da lição 33 e o lift da lição 34 |
| `branch-2` | branch-taken | `b.le` em `0x100000510` vai para `0x100000524` quando `a->balance <= 200`, caso contrário para `0x100000514` | arestas da lição 33 e o lift da lição 34 |
| `calls` | call-edge | `main` chama `bump` uma vez, `classify` três vezes, `sum_balances` uma vez | texto-fonte e `nm` |
| `store-once` | store | `bump` escreve `a->balance` uma vez e o novo valor é o antigo mais `by` | pseudocódigo da lição 34 |
| `stride` | struct-stride | `list[i].balance` fica em `list + 32*i + 4` | lição 41 e a regra de agregados da psABI |
| `output` | behaviour | o programa imprime `class 0 1 -1` e `sum 315` | aritmética do código-fonte |

Os deslocamentos de campo vêm de `struct_layout()`, que lê `DW_TAG_structure_type` com `DW_AT_byte_size (0x20)` e as cinco entradas `DW_TAG_member` com seu `DW_AT_data_member_location` de dentro do dump dSYM. O plano nunca digita o número 4. Ele o lê.

## A execução em -O0: onze paradas

A primeira parada é o breakpoint de `bump`. O hook imprimiu isto antes do bloco de parada:

```text
      x0 = 0x000000016fdfe008
      x1 = 0x0000000000000005
      pc = 0x00000001000004bc  account-O0`bump + 12 at account.c:13:19
0x16fdfe008: 0x00000073 0x000000fa 0x00000009 0x00000000
0x16fdfe018: 0x00000000 0x3ff40000 0x00000719 0x00000001
0x16fdfe028: 0x0000006c 0xffffffd8 0x00000003 0x00000000
0x16fdfe038: 0x00000000 0x40000000 0x00000721 0x00000001
(account *) a = 0x000000016fdfe008 {
  kind = 's'
  balance = 250
  code = 9
  rate = 1.25
  label = 0x0000000100000719 "savings"
}
(int) by = 5
```

Leia as oito palavras da primeira linha contra os deslocamentos DWARF. Palavra 0 no deslocamento 0 é `0x73`, que é `'s'`, o byte `kind`, seguido por três bytes de padding. Palavra 1 no deslocamento 4 é `0xfa` = 250, `balance`. Palavra 2 no deslocamento 8 é `0x9`, `code`, um `short` na metade baixa com dois bytes de padding acima dele. Palavra 3 no deslocamento 12 é padding antes do `double` alinhado a 8 bytes. Palavras 4 e 5 no deslocamento 16 são `0x3ff4000000000000`, que é a codificação IEEE-754 de 1,25. Palavras 6 e 7 no deslocamento 24 são `0x100000719`, o ponteiro `label` para dentro de `__TEXT`. As oito palavras seguintes começam com `0x6c` = `'l'` e `0xffffffd8` = -40: a terceira linha, `loan`, 32 bytes depois. Todo número concorda com `frame variable`, portanto `_check_layout()` registra `field-offsets` como `confirmed` nesta parada, e faz o mesmo novamente em cada uma das onze paradas em que `x0` guarda um ponteiro de struct.

`x0` iguala `a` e `x1` iguala `by`, então `arg-registers` é confirmado nesta entrada. O harness compara apenas os argumentos declarados. Nas paradas de `classify`, `x1` ainda lê `0x5`, uma sobra de `bump`, e `classify` tem um argumento, então nada é comparado contra ele. Um registrador em que nenhum argumento vive é ruído, e a afirmação da lição 32 não diz nada sobre ele.

A segunda parada é o watchpoint, valor antigo 250, novo valor 255, `by` = 5. Um acerto em toda a execução, então `store-once` é confirmado. Depois vêm três ativações de `classify`, cada uma com sua parada de entrada e uma ou duas paradas de aresta:

| Parada | Endereço | Motivo da parada | O que testa |
|---|---|---|---|
| 2 | `0x1000004e8` | breakpoint 2.1 | entrada, `a->balance` = 100, `x0` = `a` |
| 3 | `0x100000504` | breakpoint 4.1 | `tbz` tomado, 100 >= 0, `branch-1` confirmado |
| 4 | `0x100000524` | breakpoint 6.1 | `b.le` tomado, 100 <= 200, `branch-2` confirmado |
| 5 | `0x1000004e8` | breakpoint 2.1 | entrada, `a->balance` = 255 |
| 6 | `0x100000504` | breakpoint 4.1 | `tbz` tomado, 255 >= 0 |
| 7 | `0x100000514` | breakpoint 7.1 | `b.le` fez fall-through, 255 > 200 |
| 8 | `0x1000004e8` | breakpoint 2.1 | entrada, `a->balance` = -40 |
| 9 | `0x1000004f4` | breakpoint 5.1 | `tbz` fez fall-through, -40 < 0 |
| 10 | `0x100000544` | breakpoint 3.1 | entrada de `sum_balances`, `x1` = 3 |

`_check_branches()` agrupa as paradas em ativações, lê o saldo na entrada e para cada parada de aresta calcula o sucessor que o predicado levantado prevê. Cinco paradas de aresta, cinco concordâncias: `branch-1` confirmado três vezes, `branch-2` duas vezes. A parada 5 mostra o saldo como 255, que é o valor que o watchpoint viu ser escrito. A execução é um único programa e a evidência se conecta.

Na parada 10 o hook leu 24 palavras de `list`. `_check_stride()` pega a palavra 1, palavra 9 e palavra 17, que são os deslocamentos 4, 36 e 68: 100, 255 e -40. Ele compara cada um com o saldo que `classify` viu no mesmo endereço, soma-os para 315 e compara a soma com a linha `sum 315` que o programa imprimiu. Então o processo sai com status 0 e `breakpoint list` mostra contagens de acertos de 1, 3, 1 para os nomes e 2, 1, 1, 1 para as quatro arestas. Todas as oito afirmações terminam `confirmed`, com 25 registros por trás delas, 23 deles ligados a uma parada e dois à execução concluída.

## A execução em -O2: zero paradas

O mesmo código-fonte em `-O2` é um programa diferente. `llvm-objdump -d` de `main` tem quatro instruções `bl`, todas para `printf`. No lugar das chamadas ele tem `mov w8, #-0x1`, `mov w8, #0x1`, um zero através de `xzr` e `mov w8, #0x13b`, que é 315. O compilador calculou cada resultado em tempo de compilação. `nm` ainda lista `_bump`, `_classify` e `_sum_balances`, porque são funções externas e as cópias out-of-line precisam existir para que outros objetos as chamem. O dSYM tem entradas `DW_TAG_subprogram` para todas as quatro funções e zero entradas `DW_TAG_inlined_subroutine`, portanto nem mesmo a informação de debug registra o inlining.

O plano para essa compilação tem três breakpoints por nome e nenhum breakpoint de aresta. `classify` em `-O2` tem seis instruções, `ldr`, `cmp`, `cset`, `cmp`, `csinv`, `ret`, sem nenhum desvio condicional nela. As afirmações de aresta da listagem `-O0` não têm endereço neste binário, e o harness não as transporta. Uma afirmação sobre uma aresta pertence à compilação cuja listagem contém a aresta.

A execução:

```text
(lldb) breakpoint set -n bump
Breakpoint 1: where = account-O2`bump at account.c:13:16, address = 0x0000000100000460
(lldb) run
sizeof 32 align 8
offsets 0 4 8 16 24
class 0 1 -1
sum 315
Process 48444 exited with status = 0 (0x00000000)
(lldb) watchpoint set variable a->balance
error: Command requires a process which is currently stopped.
(lldb) breakpoint list
1: name = 'bump', locations = 1, resolved = 1, hit count = 0
```

Cada breakpoint resolveu. O endereço existe, o símbolo existe e o lldb escreveu um `BRK` ali. A contagem de acertos é zero porque nenhuma busca de instrução jamais alcançou o endereço. Os veredictos:

| Afirmação | Veredicto | Registro |
|---|---|---|
| `calls` | refuted | após uma execução completa com status de saída 0, paradas de entrada bump 0, classify 0, sum_balances 0 |
| `output` | confirmed | as quatro linhas e status de saída 0 |
| `arg-registers` | not-observed | nenhuma parada testou, contagens de acertos todas 0 |
| `field-offsets` | not-observed | nenhuma parada testou |
| `store-once` | not-observed | nenhuma parada em bump, então o watchpoint nunca foi definido |
| `stride` | not-observed | nenhuma parada em sum_balances |

Seja exato sobre o que a refutação diz. A afirmação era que `main` chama as três funções neste programa. Para esta compilação e esta execução ele não chama, e o harness verificou que a execução terminou, porque uma contagem de acertos zero antes da saída significaria apenas que a execução ainda não havia chegado à chamada. A afirmação não disse que as funções são código morto, e a execução também não diz isso: elas são exportadas e outro objeto poderia chamá-las. As outras quatro afirmações não são nem confirmadas nem refutadas. A struct ainda tem `balance` no deslocamento 4 nesta compilação, e o DWARF `-O2` diz isso, mas nenhuma parada nesta execução leu memória para mostrá-lo. `not-observed` mantém essa distinção, e a lição 35 mantém o desconhecido em aberto até que uma execução de fato o observe.

## Core Dumps

Um arquivo core é a memória e os registradores do processo gravados em disco, para que o depurador possa ler um programa parado depois que o programa se foi. O `core(5)` da Apple diz "Um pequeno número de sinais que causam terminação anormal de um processo também fazem com que um registro do estado em memória do processo seja gravado em disco", em `/cores/core.pid`, "desde que o processo terminado tivesse permissão de escrita no diretório e o diretório existisse". Nesta máquina `sysctl` relata `kern.coredump: 1` e `kern.corefile: /cores/core.%P`, `/cores` existe com modo `drwxrwxr-t root admin` e o `ulimit -c` do shell é 0. Nenhum core do kernel é gravado até que você aumente o limite com `ulimit -c unlimited`, ou em todo o sistema com `launchctl limit core unlimited`.

O lldb grava um core sob demanda sem um crash. No breakpoint de `bump`:

```text
(lldb) process save-core --style stack account-O0-stack.core
Saving 49152 bytes of data for memory region at 0x16fdf4000

Modified-memory or stack-memory only corefile created.  This corefile may 
not show library/framework/app binaries on a different system, or when 
those binaries have been updated/modified. Copies are not included
in this corefile.  Use --style full to include all process memory.
```

O arquivo tinha 53.248 bytes. Carregá-lo exige o binário ao lado dele:

```text
(lldb) target create "./account-O0" --core "account-O0-stack.core"
(lldb) bt
* thread #1, stop reason = ESR_EC_BRK_AARCH64 (fault address: 0x0)
  * frame #0: 0x00000001000004bc account-O0`bump(a=0x000000016fdfe008, by=5) at account.c:13:19
    frame #1: 0x0000000100000640 account-O0`main at account.c:40:5
    frame #2: 0x000000019a949d54 dyld`start + 7184
(lldb) frame variable *a
(account) *a = (kind = 's', balance = 250, code = 9, rate = 1.25, label = "")
(lldb) frame variable a->label
(const char *) a->label = 0x0000000100000719 ""
```

O backtrace e os campos inteiros estão intactos, porque vivem na pilha que o core salvou. `label` imprime como uma string vazia com seu ponteiro intacto. O ponteiro `0x100000719` está correto; os bytes para os quais ele aponta são o literal `"savings"` no segmento `__TEXT` do executável, e um core de estilo stack não inclui esse segmento. O ponteiro é uma observação. A string não está disponível, e o lldb não a inventa. `--style full` inclui toda a memória do processo, e um core completo deste programa de 34 KB na máquina de pesquisa teve 2,1 GB, porque o processo mapeia o cache compartilhado. O motivo da parada lê `ESR_EC_BRK_AARCH64`: o core registrou a exceção `BRK` que o breakpoint levantou.

No Linux o kernel grava o core de acordo com `/proc/sys/kernel/core_pattern`, um template com `%p` para o PID, `%e` para o nome do comando, `%s` para o sinal e `%t` para o horário, e um `|` inicial canaliza o dump para um programa. Distribuições systemd usam esse pipe para `systemd-coredump`, e `coredumpctl list`, `info`, `dump` e `debug` recuperam o que ele armazenou. `gdb prog core` e `lldb -c core prog` abrem ambos o resultado.

## gdb e lldb lado a lado

Os dois depuradores fazem o mesmo trabalho com palavras diferentes. `COMMAND_MAP` no harness guarda 35 linhas, impressas por `python3 code/main.py commands`. As que esta lição usa:

| Tarefa | gdb | lldb | Alias no lldb |
|---|---|---|---|
| parar em uma função | `break bump` | `breakpoint set -n bump` | `b bump` |
| parar em um endereço em um módulo | `break *0x1000004f0` | `breakpoint set -a 0x1000004f0 -s account-O0` | |
| executar comandos a cada parada | `define hook-stop` ... `end` | `target stop-hook add -o '...'` | |
| listar breakpoints com contagens de acertos | `info breakpoints` | `breakpoint list` | `br l` |
| vigiar uma variável para escritas | `watch a->balance` | `watchpoint set variable a->balance` | `wa s v a->balance` |
| listar watchpoints | `info watchpoints` | `watchpoint list -v` | `wa l -v` |
| ler um registrador | `p $x0` | `register read x0` | |
| ler memória como palavras | `x/8xw 0x16fdfe008` | `memory read -s4 -fx -c8 0x16fdfe008` | `x -s4 -fx -c8 0x16fdfe008` |
| mostrar argumentos | `info args` | `frame variable --no-locals` | |
| avançar uma instrução | `stepi` | `thread step-inst` | `si` |
| executar até a função retornar | `finish` | `thread step-out` | `finish` |
| gravar um arquivo core | `gcore core` | `process save-core --style stack core` | |
| abrir um arquivo core | `gdb account-O0 core` | `lldb -c core account-O0` | |

O `p` do lldb é um alias de `dwim-print`, que imprime uma variável simples pelo caminho de `frame variable` e recorre a `expression` para qualquer outra coisa. `v` é `frame variable`. Prefira `frame variable` em um harness: ele lê localizações DWARF e nunca executa código no processo depurado.

Versões e licenças em 2026-10-14. O lldb carrega o número de versão do LLVM, e o lançamento atual de llvm.org é LLVM 23.1.3 de 2026-10-06, sob a Apache License 2.0 com exceções LLVM. O Homebrew o distribui como a fórmula separada `lldb`. As Command Line Tools nesta máquina trazem `lldb-1703.0.236.21`, numeração própria da Apple, com um Python 3.9.6 embutido, e o lldb da Apple já vem assinado para depurar. O GDB 18.1 foi lançado em 2026-09-25 sob GPL-3.0-or-later. Suas notas de lançamento listam Windows, `.gdb_index`, AArch64 `FPMR` e mudanças em Python `gdb.Corefile`, e nenhuma entrada Darwin. O GDB não tem suporte nativo para processos Apple silicon até a versão 18.1: uma série de 15 patches "Initial AArch64-Darwin support" foi postada em outubro de 2025, e em fevereiro de 2026 um mantenedor traçou a rota para integrá-la passando antes pela atribuição de copyright e pelos patches BFD. A fórmula `gdb` do Homebrew tem bottles arm64 e compila com um `--target=x86_64-apple-darwin20` simulado, e o pull request que as adicionou diz "não é possível depurar binários aarch64-darwin via GDB". Qualquer depurador não-Apple no macOS também precisa de um certificado autoassinado e do entitlement `com.apple.security.cs.debugger`, ou `task_for_pid` falha com "(os/kern) failure (0x5)". O lugar do gdb neste curso é o Linux, onde o Debian stable distribui gdb 16.3 para arm64, e onde vive o `rr`.

## Tracing: o que o programa pediu ao kernel

Um depurador mostra o estado do programa em uma parada. Um tracer mostra os efeitos do programa sobre o sistema sem pará-lo por muito tempo. As ferramentas são por sistema operacional.

| Ferramenta | SO | Versão | Licença | O que registra |
|---|---|---|---|---|
| `strace` | Linux | 7.2, 2026-08-18 | LGPL-2.1-or-later | chamadas de sistema com argumentos e valores de retorno |
| `ltrace` | Linux | 0.7.3 último tarball, snapshots git no Debian | GPL-2.0 | chamadas de bibliotecas dinâmicas |
| `bpftrace` | Linux | v0.27.0, 2026-09-10 | Apache-2.0 | sondas de kernel e usuário via eBPF |
| `dtrace` e `dtruss` | macOS | `Sun D 1.19` no macOS 26.2 | CDDL, do OpenSolaris da Sun | sondas D; `dtruss` imprime chamadas de sistema |

`dtruss` diz em seu manual que "Como isso usa DTrace, apenas usuários com privilégios de root podem executar este comando". O `dtrace(1)` da Apple acrescenta que "Com as configurações padrão da System Integrity Protection, programas D não têm permissão para acessar valores de endereço de kernel ou conteúdo de memória de kernel" e que ações destrutivas não são permitidas sob SIP. `sudo dtruss ./account-O0` nesta máquina não foi executado nesta lição, porque o harness roda sem root, e a lição registra isso como não verificado. Um trace responde a uma pergunta diferente da do harness: "esta execução emitiu um `write` para cada linha `printf`" é uma pergunta de trace, "`x1` guardava 5 em `bump`" é uma pergunta de depurador. Ambas são por execução.

## Gravação e reprodução (Record and Replay)

`rr` grava uma execução uma vez e a reproduz deterministicamente sob o gdb, com execução reversa: defina um watchpoint no valor que interessa e `reverse-cont` executa de volta até a escrita. O projeto se descreve como "Você grava uma falha uma vez, depois depura a gravação, deterministicamente, quantas vezes quiser". A versão atual é 5.9.0 de 2025-02-13, sob licença MIT com um bloco BSD-2-Clause. Ele é exclusivo para Linux. Precisa de contadores de desempenho em hardware para contar desvios, então roda em Intel Nehalem e posteriores, certos núcleos AMD Zen e "certas microarquiteturas AArch64 (por exemplo ARM Neoverse N1 ou a série Apple Silicon M)" sob Linux. Dentro de uma máquina virtual os contadores precisam ser virtualizados, e a wiki do projeto diz "Nenhuma outra virtualização no Mac faz isso também", portanto Docker e Colima nesta máquina não conseguem executá-lo. Pernosco é o serviço comercial construído sobre gravações do rr.

O gdb tem um gravador de software próprio. `record full` grava "um log da execução do processo" com limite padrão de 200.000 instruções, e `record btrace` usa rastreamento de desvios da Intel e "não grava dados". Nenhum dos dois está disponível no lldb. Nesta máquina macOS, a transcrição salva do harness é o registro: o mesmo plano no mesmo binário produz as mesmas paradas na mesma ordem, e os testes de fixture fixam essa ordem.

## O que uma execução prova

Uma execução prova uma entrada em uma compilação. O padrão C define comportamento indefinido como "comportamento, após o uso de uma construção de programa não portável ou errônea ou de dados errôneos, para o qual este documento não impõe requisitos", portanto um programa que estoura um `int` com sinal pode legitimamente imprimir resultados diferentes em `-O0` e `-O2`. A Lição 36 encontrou isso com as células de overflow de `percent_change`. O UBSan transforma a pergunta em uma parada: `-fsanitize=signed-integer-overflow -fsanitize-trap=undefined` faz o overflow "executar uma instrução trap", o que cai no lldb como uma parada com um motivo.

Código otimizado também move o que você quer vigiar. O manual do GDB diz "o otimizador reorganizou seu código; o depurador mostra o que realmente está lá" e que uma variável otimizada para fora da existência é uma que "o GDB nunca vê". O GDB imprime tal valor como `<optimized out>`, e seu código-fonte separa isso de `<unavailable>`: optimized out "não existe de fato no programa", unavailable "existe no programa (em nível de máquina), mas o GDB não tem meios de chegar até ele". O lldb imprime `<variable not available>` quando o contador de programa está fora de todo intervalo da lista de localizações DWARF da variável. Um watchpoint em uma variável local que vive em um registrador nunca dispara, porque um registrador não é memória. A execução `-O2` acima mostra o caso extremo: a função inteira foi dobrada para longe, e o silêncio de um watchpoint que nunca foi definido não prova nada.

O harness portanto grava três tipos de registro e nunca um quarto. Uma parada que testou a afirmação e concordou é `confirmed`. Uma parada que testou e discordou é `refuted`. Uma afirmação que nenhuma parada pôde testar é `not-observed`, com o motivo, e as contagens de acertos dos breakpoints fazem parte desse motivo. O livro-razão da lição 35 aceita os dois primeiros como registros `observed` com autoridade `controlled-replay`, e mantém o terceiro como um desconhecido em aberto.

## Depurando apenas suas próprias compilações no macOS

Em Apple silicon o linker assina para você. O `ld(1)` da Apple diz sobre `-adhoc_codesign`: "O padrão para binários Apple Silicon é serem assinados ad-hoc." `codesign -dvvv account-O0` na fixture imprime:

```text
Format=Mach-O thin (arm64)
CodeDirectory v=20400 size=387 flags=0x20002(adhoc,linker-signed) hashes=9+0 location=embedded
Signature=adhoc
TeamIdentifier=not set
```

`0x20002` é `CS_ADHOC` (`0x2`) mais `CS_LINKER_SIGNED` (`0x20000`), "Assinado automaticamente pelo linker" no cabeçalho de assinatura de código da Apple. `codesign -d --entitlements -` não imprime nada após o nome do executável: o binário não tem entitlements. O lldb o iniciou, atingiu cada breakpoint, definiu um watchpoint de hardware e gravou um core, com `DevToolsSecurity -status` relatando "Developer mode is currently disabled" e System Integrity Protection habilitado.

Dois entitlements controlam quem pode depurar o quê, e ficam em lados opostos. `com.apple.security.cs.debugger` é para o depurador: "Um valor booleano que indica se o app é um depurador e pode anexar a outros processos ou obter task ports". O `debugserver` da Apple carrega a forma privada dele, e `codesign -d --entitlements -` na cópia das Command Line Tools lista `com.apple.private.cs.debugger`, `com.apple.private.set-exception-port`, `com.apple.private.thread-set-state` e `com.apple.private.logging.diagnostic`. `com.apple.security.get-task-allow` é para o alvo. O Xcode o injeta em compilações de debug, remove-o na exportação e a notarização rejeita um binário que ainda o tenha. Os engenheiros da Apple declaram a regra para a recusa: o task port é negado quando o alvo tem o hardened runtime habilitado e não tem `get-task-allow`. Uma compilação simples com `clang` não é hardened e não dispara nenhuma das duas condições. Se você algum dia assinar uma fixture com `codesign --options runtime`, reassine-a com `codesign -s - -f --entitlements get-task-allow.plist` antes de depurar.

Mais três fatos encerram a seção. Primeiro, você pode ver o diálogo "Developer Tools Access needs to take control of another process for debugging to continue" na primeira vez em uma sessão de login; `sudo DevToolsSecurity -enable` remove a senha extra para membros dos grupos `admin` ou `_developer`. Segundo, você não desabilita o SIP para depurar seu próprio código. A Apple diz "Você não precisa desabilitar o SIP para executar e depurar apps a partir do Xcode", e o único componente do SIP que toca depuração é o que `csrutil enable --without debug` relaxa, para processos de outras pessoas. Terceiro, o sandbox Seatbelt nesta sessão bloqueia `task_for_pid` inteiramente, e a fixture `sandbox-O0.lldb.txt` mostra o resultado. Uma execução que não consegue iniciar é um fato do ambiente, e o harness a relata como tal.

Tudo nesta lição se aplica a programas que você compilou. Os mesmos comandos anexariam a outro processo apenas se o dono dele optasse por permitir, e nada aqui ensina como alterar isso.

## Construa na prática

Execute a demo:

```bash
cd phases/13-tools-and-protocols/42-dynamic-analysis-of-your-own-program
python3 code/main.py
npx tsx code/main.ts
```

A saída é um único relatório JSON sobre as transcrições salvas. Para cada compilação ele lista os breakpoints com sua resolução e contagens de acertos, a contagem de watchpoints de hardware, cada parada com seus registradores e argumentos, o status de saída, a saída do programa, os erros que o lldb imprimiu e as afirmações com seus veredictos e os registros de evidência por trás deles. Ele acrescenta a ida e volta do core, os resultados da API Python, a falha do sandbox e quais ferramentas externas estão ausentes nesta máquina.

Formato esperado:

```json
{
  "program": "account.c",
  "variants": {
    "O0": {
      "binary": "account-O0",
      "breakpoints": {"1": {"spec": "name=bump", "address": "0x1000004bc", "resolved": true, "hits": 1}, "...": "..."},
      "hardwareWatchpoints": 4,
      "watchpoints": {"1": {"address": "0x16fdfe00c", "size": 4, "type": "m", "hits": [[250, 255]], "hitCount": 1}},
      "stops": [{"index": 0, "pc": "0x1000004bc", "function": "bump", "kind": "entry", "registers": {"x0": "0x16fdfe008", "x1": "0x5"}, "...": "..."}],
      "exitStatus": 0,
      "claims": [{"id": "arg-registers", "verdict": "confirmed", "confirmed": 5, "refuted": 0, "not-observed": 0, "...": "..."}],
      "evidence": [{"claim": "arg-registers", "verdict": "confirmed", "stop": 0, "observation": "bump: x0 = 0x16fdfe008 and a = 0x000000016fdfe008, x1 = 0x5 and by = 5"}]
    },
    "O2": {"stops": [], "claims": [{"id": "calls", "verdict": "refuted", "...": "..."}], "...": "..."}
  },
  "core": {"savedAt": {"function": "bump", "pc": "0x1000004bc"}, "labelString": "", "...": "..."},
  "types": {"python": "3.9.6", "size": 32, "...": "..."},
  "sandbox": {"stops": 0, "errors": ["process exited with status -1 (attach failed ((os/kern) invalid address))"]},
  "absentTools": ["bpftrace", "gdb", "llvm-objdump", "ltrace", "rr", "strace"]
}
```

Leia `code/main.py` nesta ordem:

1. `Listing` analisa o texto de `llvm-objdump -d` em funções e instruções, e `Function.conditional_branches()` encontra os desvios com seus alvos e fall-throughs.
2. `struct_layout()` lê a estrutura e as entradas de membro do texto de `llvm-dwarfdump`.
3. `lift_condition()` transforma um desvio condicional em um predicado, o passo da lição 34 para `tbz`, `cbz` e as formas de compare-and-branch.
4. `Plan.commands()` grava o arquivo de comandos do lldb a partir da listagem, e `Plan.lldb_command()` é a invocação em batch.
5. `parse_transcript()` percorre a saída em ordem e constrói registros `Stop` com registradores, memória, variáveis e valores de watchpoint, além da tabela de breakpoints e do status de saída.
6. `claims_for()` declara as oito afirmações, e `evaluate()` as avalia parada por parada com as funções `_check_*`.
7. `rollup()` reduz os registros a um veredicto por afirmação, com `refuted` tendo precedência sobre `confirmed`.
8. `capture()` e `capture_extras()` produziram as fixtures, e `live()` repete o loop inteiro em uma compilação nova quando `clang` e `lldb` podem rodar.

Existem mais quatro comandos. `python3 code/main.py plan O0` imprime o arquivo de comandos para uma compilação. `python3 code/main.py commands` imprime a tabela de gdb e lldb. `python3 code/main.py tools` relata quais ferramentas externas estão no `PATH`. `python3 code/main.py live O0` compila `account.c` em um diretório temporário, planeja a partir da nova listagem, executa o lldb e avalia as afirmações contra essa execução. Dentro de um sandbox ele relata que o lldb não conseguiu iniciar o processo, com o erro, e sai com 1.

## Use na prática

Use o harness em um programa seu nesta ordem.

1. Compile-o com `-g` e o nível de otimização que você vai publicar. Mantenha o binário, seu dSYM ou seu DWARF e o texto de `llvm-objdump -d` juntos.
2. Escreva as afirmações antes de executar. Cada uma nomeia uma função, um registrador ou endereço ou deslocamento, um valor ou aresta esperado e a lição ou documento de onde veio. Uma afirmação que você escreve depois de ver a parada descreve a parada e não testa nada.
3. Gere o plano a partir da listagem e leia-o. Todo endereço nele deve rastrear até uma linha na listagem. Se um breakpoint não tiver tal linha, remova-o.
4. Execute uma vez em modo batch e mantenha a transcrição com a linha de comando e a versão do depurador em seu cabeçalho. A transcrição é a evidência. Os veredictos são derivados dela, e qualquer pessoa pode rederivá-los.
5. Avalie. Leia todo registro `not-observed` e seu motivo antes de ler as confirmações. Os motivos dizem quais afirmações precisam de outra entrada, outra compilação ou outro breakpoint.
6. Execute a compilação otimizada com as mesmas afirmações. Espere breakpoints resolvidos com zero acertos onde o compilador fez inline, e mantenha essas afirmações em aberto.
7. Alimente os registros confirmados e refutados no livro-razão da lição 35 como `observed`, autoridade `controlled-replay`, um registro por parada. Deixe os não observados como desconhecidos com as contagens de acertos dos breakpoints anexadas.

## Laboratório interativo

### Lab A: leia uma parada à mão

A partir do diretório `code`, abra o Python:

```bash
cd phases/13-tools-and-protocols/42-dynamic-analysis-of-your-own-program/code
python3 -q
```

Execute:

```python
from main import *
t = load_transcript("session-O0.lldb.txt")
s = t.stops[0]
hex(s.pc), s.function, s.reason, s.registers
[hex(w) for w in s.memory[:8]]
s.struct_pointer().fields
```

Antes da segunda linha, anote qual palavra você espera que guarde 250 e quais duas palavras guardam 1,25. Depois execute `struct.unpack("<d", struct.pack("<II", s.memory[4], s.memory[5]))` e compare. Depois olhe `t.stops[1].watch_hit` e `t.stops[1].pc`, e encontre esse endereço em `account-O0.objdump.txt`: é a instrução após o store.

### Lab B: o desvio e seu sucessor

```python
plan = make_plan("O0")
plan.branches()
classify = plan.listing.function("classify")
[lift_condition(classify, b, "a->balance")[0] for b in plan.branches()]
[(hex(s.pc), s.struct_pointer().field_int("balance")) for s in t.stops_in("classify")]
```

Case cada parada de aresta com sua parada de entrada e decida, antes de olhar a evidência, qual sucessor o predicado prevê. Depois execute `[e.to_dict() for e in evaluate(plan, t, struct_layout(open("fixtures/account-O0.dwarfdump.txt").read(), "account")) if e.claim.startswith("branch")]` e compare.

### Lab C: a execução que nunca parou

```python
o2 = load_transcript("session-O2.lldb.txt")
len(o2.stops), o2.exit_status, o2.hits()
o2.errors[:3]
make_plan("O2").branches()
rollup(evaluate(make_plan("O2"), o2, struct_layout(open("fixtures/account-O2.dwarfdump.txt").read(), "account")))
```

Explique cada `not-observed` com suas próprias palavras, depois abra `account-O2.objdump.txt` e encontre as quatro constantes em `main` que substituíram as chamadas. Depois conte `DW_TAG_inlined_subroutine` em `account-O2.dwarfdump.txt` com `count_tags()`.

### Lab D: quebre a evidência

```python
text = open("fixtures/session-O0.lldb.txt").read().replace("x1 = 0x0000000000000005", "x1 = 0x0000000000000006", 1)
broken = parse_transcript(text)
[e.to_dict() for e in evaluate(plan, broken, struct_layout(open("fixtures/account-O0.dwarfdump.txt").read(), "account")) if e.claim == "arg-registers"][:2]
```

Um registrador editado transforma o primeiro registro `arg-registers` em `refuted` e o resumo junto com ele, enquanto as outras quatro entradas permanecem `confirmed`. Em seguida apague a linha `old value: 250` antes da parada do watchpoint e observe `store-once` cair para `not-observed`. Um avaliador que não pode ser levado a falhar não está avaliando.

Se o lldb puder iniciar um processo no seu shell, termine com `python3 main.py live O0` e `python3 main.py live O2`. Os endereços de pilha serão diferentes das fixtures. Os veredictos não devem mudar.

## Laboratório prático

Estenda o harness com uma afirmação sobre o loop em `sum_balances`.

Requisitos:

- Encontre a aresta de retorno do loop de `sum_balances` na listagem `-O0` com `conditional_branches()` e adicione um breakpoint no cabeçalho do loop.
- Adicione uma afirmação de que o cabeçalho executa `count + 1` vezes para `count` = 3, que é a aresta de retorno da lição 33 mais o teste de saída.
- Estenda o stop hook ou o plano para que o hook leia o slot de pilha do contador do loop em cada parada de cabeçalho, e escreva um `_check_loop()` que registre a sequência de valores do contador.
- Recapture a transcrição com `python3 main.py capture O0` em uma máquina onde o lldb possa iniciar, e reexecute a suíte. O teste do plano falhará até que o arquivo de comandos commitado corresponda ao novo plano, que é exatamente o objetivo desse teste.
- Adicione um teste que edite um valor do contador na transcrição e afirme que a afirmação vira `refuted`.

Sucesso significa que o relatório mostra as paradas de cabeçalho em ordem com seus valores de contador, e a execução `-O2` mantém a nova afirmação `not-observed` com o motivo de que o loop foi vetorizado ou dobrado para longe.

## Artefato da lição

Esta lição inclui `outputs/skill-dynamic-analysis-of-your-own-program.md`. Use-o para transformar um programa que você compilou, sua listagem e uma lista de afirmações estáticas em uma transcrição de depurador salva e um veredicto por afirmação, com a parada que produziu cada veredicto e o motivo para toda afirmação que permaneceu não observada. Ele se aplica ao Claude, Cursor, Codex, OpenClaw, Hermes ou qualquer agente que leia SKILL.md.

## Verifique na prática

Execute a demo e a suíte determinística:

```bash
cd phases/13-tools-and-protocols/42-dynamic-analysis-of-your-own-program
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

A suíte roda sem lldb. Ela lê as transcrições capturadas uma vez em `code/fixtures/`. A verificação deve provar:

- o parser de listagem encontra as quatro funções com seus intervalos e os dois desvios condicionais de `classify` em `-O0` com alvo e fall-through
- o lift de `tbz w8, #0x1f` é `a->balance >= 0` e o lift de `subs` mais `b.le` é `a->balance <= 200`
- `main` em `-O0` chama `bump`, `classify` três vezes e `sum_balances`, e `main` em `-O2` chama apenas `printf`
- mnemônicos `j<cc>` de x86-64 são condicionais e `jmp` e `callq` não são
- o dump DWARF produz uma struct de 32 bytes com membros em 0, 4, 8, 16 e 24
- o DWARF `-O2` tem quatro subprogramas e zero entradas `inlined-subroutine`, e `nm` ainda lista as três funções
- o plano é igual ao arquivo de comandos commitado para ambas as compilações, e o cabeçalho da transcrição registra o comando lldb que a executou
- a transcrição `-O0` tem onze paradas nas funções esperadas, status de saída 0 e as quatro linhas de saída
- a saída do hook é anexada à parada que a segue, com `x1` = 5, memória começando em `x0` e a string do rótulo
- a tabela de breakpoints carrega resolução e contagens de acertos 1, 3, 1, 2, 1, 1, 1
- o watchpoint tem 4 bytes do tipo modify em `x0 + 4`, atingido uma vez com valor antigo 250 e novo valor 255, e quatro slots de hardware são relatados
- a transcrição `-O2` tem zero paradas, três breakpoints resolvidos com zero acertos, nenhum watchpoint e um erro por `continue` não usado
- o lançamento em sandbox falha antes de qualquer parada com o erro de attach
- a ida e volta do core mantém o backtrace e `balance` = 250 e perde a string por trás de `label`
- a API Python lê os cinco campos, o tamanho 32 e os intervalos de função sem um processo
- uma transcrição x86-64 escrita à mão é analisada com `rdi`, `rsi` e `rip`
- toda afirmação é confirmada em `-O0` com registros 5, 11, 3, 2, 1, 1, 1, 1
- a evidência de desvio nomeia o valor, a condição e a aresta
- a evidência de deslocamento de campo decodifica as palavras através do layout DWARF
- as evidências de store e stride carregam o valor antigo e novo e os três saldos das linhas
- a execução `-O2` refuta as arestas de chamada e deixa as outras afirmações não observadas
- um valor de registrador editado é refutado, um acerto de watchpoint deletado vira não observado e `refuted` vence o resumo
- o mapa de comandos tem formas gdb e lldb para toda linha, e a tabela de hardware nomeia quatro registradores de debug x86
- a demo lista ferramentas ausentes em vez de falhar, e o modo live relata a ferramenta ausente pelo nome
- os dados da figura vêm de ambas as sessões e o módulo do site incorpora os mesmos dados

## Modos de falha em produção

| Falha | O que o relatório fraco diz | O que o harness deve provar |
|---|---|---|
| Breakpoint resolvido com zero acertos | "a função roda" ou "a função é morta" | uma execução completa com status de saída, contagens de acertos e o veredicto `refuted` apenas para a aresta de chamada |
| Registrador lido na parada errada | "`x1` = 5 dentro de `classify`" | comparar apenas argumentos declarados na parada de entrada |
| Struct lida sem deslocamentos | uma coluna de palavras hexadecimais | cada palavra mapeada para um `DW_AT_data_member_location` e comparada com `frame variable` |
| Desvio avaliado pelo mnemônico | "`tbz` significa tomado quando negativo" | o predicado levantado a partir da codificação e a parada no sucessor |
| Watchpoint em local residente em registrador | "nenhuma escrita aconteceu" | o watchpoint foi definido em um endereço e foi atingido, ou o registro é `not-observed` |
| Breakpoints auto-continue | uma transcrição limpa sem paradas | breakpoints simples, um stop hook e um orçamento de continue |
| Breakpoint por endereço sem módulo | `unresolved, hit count = 0` | `-s MODULE` para que o endereço da listagem resolva para um endereço de carga |
| Primeiro erro de comando encerra o batch | nenhum `breakpoint list` ao final | `interpreter.stop-command-source-on-error false` |
| Core de estilo stack lido como memória completa | `label = ""` relatado como valor do programa | o estilo do core, o ponteiro e o segmento para o qual aponta |
| Shell em sandbox | "lldb está quebrado" | `attach failed ((os/kern) invalid address)` registrado como fato do ambiente |
| Alvo hardened sem `get-task-allow` | "macOS proíbe depuração" | as duas condições da regra da Apple, e uma reassinatura do seu próprio binário |
| Transcrição descartada após avaliação | veredictos sem origem | o arquivo de transcrição, sua linha de comando e a versão do depurador |

## Regra operacional

Planeje as paradas a partir da listagem, execute uma vez em modo batch, guarde a transcrição e avalie cada afirmação estática em cada parada que puder testá-la. Escreva `confirmed` ou `refuted` apenas a partir de uma parada, escreva `not-observed` com as contagens de acertos e o motivo, e nunca deixe um breakpoint resolvido substituir uma execução. Depure apenas as compilações que você mesmo fez.

## Leitura complementar

- [LLDB Tutorial: command grammar, breakpoints, watchpoints, stop hooks](https://lldb.llvm.org/use/tutorial.html)
- [lldb(1) manual page: --batch, --one-line, --source, --core](https://lldb.llvm.org/man/lldb.html)
- [GDB to LLDB Command Map](https://lldb.llvm.org/use/map.html)
- [LLDB Python Reference: SBTarget, SBFrame, SBValue, and the embedded interpreter](https://lldb.llvm.org/use/python-reference.html)
- [LLDB Caveats: the Python build lldb links against](https://lldb.llvm.org/resources/caveats.html)
- [LLVM 23.1.3 release](https://github.com/llvm/llvm-project/releases/tag/llvmorg-23.1.3)
- [GDB 18.1 release announcement, 2026-09-25](https://sourceware.org/pipermail/gdb-announce/2026/000150.html)
- [GDB manual: Process Record and Replay](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Process-Record-and-Replay.html)
- [GDB manual: Debugging Optimized Code](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Optimized-Code.html)
- [GDB wiki: Permissions on Darwin, code signing a debugger](https://sourceware.org/gdb/wiki/PermissionsDarwin)
- [gdb-patches: Initial AArch64-Darwin support series, October 2025](https://sourceware.org/pipermail/gdb-patches/2025-October/222196.html)
- [Homebrew gdb formula pull request adding arm64 bottles](https://github.com/Homebrew/homebrew-core/pull/209753)
- [ptrace(2), Linux manual page](https://man7.org/linux/man-pages/man2/ptrace.2.html)
- [lldb debugserver MachTask.mm: task_for_pid and task_set_exception_ports](https://github.com/llvm/llvm-project/blob/main/lldb/tools/debugserver/source/MacOSX/MachTask.mm)
- [Intel SDM Volume 2: INT n, INTO, INT3, INT1](https://www.intel.com/content/www/us/en/developer/articles/technical/intel-sdm.html)
- [Intel SDM Volume 3: debug registers DR0 to DR7 (Debug, Branch Profile, TSC, and Resource Monitoring Features)](https://www.intel.com/content/www/us/en/developer/articles/technical/intel-sdm.html)
- [Arm A64 ISA: BRK, Breakpoint instruction](https://developer.arm.com/documentation/ddi0602/latest/Base-Instructions/BRK--Breakpoint-instruction-)
- [Arm A64 ISA: TBZ, Test bit and branch if zero](https://developer.arm.com/documentation/ddi0602/latest/Base-Instructions/TBZ--Test-bit-and-branch-if-zero-)
- [Arm Architecture Reference Manual, D2.9 Watchpoint exceptions](https://developer.arm.com/documentation/ddi0487/latest/)
- [Apple ld(1): -adhoc_codesign](https://keith.github.io/xcode-man-pages/ld.1.html)
- [Apple ld64 LinkEdit.hpp: CS_LINKER_SIGNED](https://github.com/apple-oss-distributions/ld64/blob/59a99ab60399c5e6c49e6945a9e1049c42b71135/src/ld/LinkEdit.hpp)
- [Apple: Debugging Tool Entitlement, com.apple.security.cs.debugger](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.cs.debugger)
- [Apple: Hardened Runtime](https://developer.apple.com/documentation/security/hardened-runtime)
- [Apple: Resolving common notarization issues, the get-task-allow entitlement](https://developer.apple.com/documentation/security/resolving-common-notarization-issues)
- [Apple: Disabling and Enabling System Integrity Protection](https://developer.apple.com/documentation/security/disabling-and-enabling-system-integrity-protection)
- [Apple Developer Forums: debugserver may not get the taskport of a hardened process](https://developer.apple.com/forums/thread/127544)
- [Apple DevToolsSecurity(8)](https://keith.github.io/xcode-man-pages/DevToolsSecurity.8.html)
- [Apple core(5)](https://keith.github.io/xcode-man-pages/core.5.html)
- [Apple Technical Note TN2124: Mac OS X Debugging Magic, core dumps](https://developer.apple.com/library/archive/technotes/tn2124/_index.html)
- [lldb `process save-core` help text](https://github.com/llvm/llvm-project/pull/143126)
- [core(5), Linux manual page](https://man7.org/linux/man-pages/man5/core.5.html)
- [coredumpctl(1)](https://man7.org/linux/man-pages/man1/coredumpctl.1.html)
- [Apple dtrace(1)](https://keith.github.io/xcode-man-pages/dtrace.1.html)
- [Apple dtruss(1m)](https://keith.github.io/xcode-man-pages/dtruss.1m.html)
- [strace releases](https://github.com/strace/strace/releases)
- [ltrace](https://ltrace.org/)
- [bpftrace CHANGELOG](https://github.com/bpftrace/bpftrace/blob/master/CHANGELOG.md)
- [rr project](https://rr-project.org/)
- [rr 5.9.0 release](https://github.com/rr-debugger/rr/releases/tag/5.9.0)
- [rr wiki: Building And Installing, hardware and VM requirements](https://github.com/rr-debugger/rr/wiki/Building-And-Installing)
- [Clang UndefinedBehaviorSanitizer](https://clang.llvm.org/docs/UndefinedBehaviorSanitizer.html)
- [ISO/IEC 9899:2024 working draft N3220, clause 3.5 undefined behavior](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n3220.pdf)
- [DWARF Debugging Information Format Version 5](https://dwarfstd.org/doc/DWARF5.pdf)
- [Procedure Call Standard for the Arm 64-bit Architecture (AAPCS64)](https://github.com/ARM-software/abi-aa/blob/main/aapcs64/aapcs64.rst)
- [System V Application Binary Interface, AMD64 Architecture Processor Supplement](https://gitlab.com/x86-psABIs/x86-64-ABI)
