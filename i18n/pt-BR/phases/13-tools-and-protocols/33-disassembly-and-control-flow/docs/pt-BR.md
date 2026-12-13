# Desmontagem e fluxo de controle: dos bytes a um grafo verificável

> Uma listagem de desmontagem é uma afirmação sobre quais bytes são instruções, e esta lição constrói o decodificador e o grafo que verificam a afirmação.

**Tipo:** Construção
**Linguagens:** Python, TypeScript, C, assembly x86-64
**Pré-requisitos:** Fase 13 · 32 (ELF do zero)
**Tempo:** ~150 minutos

## Objetivos de aprendizagem

- Decodificar o subconjunto de instruções x86-64 nas fixtures de ledger a partir das regras do Intel SDM Volume 2, Capítulo 2.
- Provar o decodificador contra `llvm-objdump -d` em cada instrução de cada compilação de fixture.
- Executar uma varredura linear (linear sweep) e uma descida recursiva (recursive descent) sobre os mesmos bytes e explicar onde cada uma erra.
- Cortar instruções em blocos básicos e construir um grafo de fluxo de controle (CFG) com arestas tipadas.
- Calcular dominadores imediatos com o algoritmo iterativo de Cooper, Harvey e Kennedy, e encontrar laços a partir de arestas de retorno (back edges).
- Recuperar os alvos de um salto indireto a partir das entradas de relocação que apontam para sua tabela.

## O problema

Você compilou `ledger.c` em `-O0` e perguntou a um agente o que `grade` faz. O agente chamou um desmontador, leu a listagem e respondeu que a função termina em `jmpq *%rax` sem alvo conhecido. Em seguida, escreveu pseudocódigo com um único `return 0`.

Você abre o mesmo objeto no `llvm-objdump -d` e vê quatro blocos após o salto que armazenam 4, 3, 2 e 1. A listagem os tinha o tempo todo. Nada na listagem diz como a execução chega a eles, então a ferramenta os tratou como código morto.

Uma listagem responde apenas a uma pergunta: quais bytes formam qual instrução. Ela não diz quais instruções executam, em que ordem ou a partir de onde. Para respondê-las você precisa de mais três estruturas: os bytes que o fluxo de controle pode alcançar, os blocos básicos e as arestas entre eles.

O rea 6.5.0 não tem desmontador próprio. Para análise profunda, seu README pede que você traga Ghidra, Hopper ou IDA. Para inspeção offline, o rea também pode chamar um GNU objdump ou um Rizin que você instalar. Seu grafo de chamadas para em alvos não resolvidos: "Callers/callees contain only resolved functions.... Targetless computed flow remains unknown.". Esta lição constrói a parte que produz esses fatos, para que você possa julgá-los quando uma ferramenta os relatar.

```figure
re-33-sweep-vs-descent
```

## O formato de instrução tem uma regra por campo

O Intel SDM Volume 2, Figura 2-1 dá a ordem dos bytes de cada instrução. Primeiro vêm prefixos opcionais, depois um a três bytes de opcode, depois um byte ModRM opcional e um byte SIB opcional. Um deslocamento (displacement) de 0, 1, 2 ou 4 bytes segue, depois um imediato de 0, 1, 2 ou 4 bytes. A instrução inteira tem no máximo 15 bytes (SDM 2.3.11). O AMD APM Volume 3, Capítulo 1, Seções 1.1 a 1.7 descrevem o mesmo formato em menos páginas e são uma boa verificação cruzada.

Cada campo decide o que o próximo campo significa. Um decodificador é, portanto, uma cadeia de pequenas decisões, e cada decisão tem uma frase no manual por trás dela.

### Prefixos vêm em quatro grupos

O SDM 2.1.1 lista os prefixos legados. O Grupo 1 guarda `F0` lock e os prefixos de repetição `F2` e `F3`. O Grupo 2 guarda as seis substituições de segmento (`2E` é `%cs`) e as dicas de desvio. O Grupo 3 é `66`, a substituição de tamanho de operando. O Grupo 4 é `67`, a substituição de tamanho de endereço.

O manual diz que um prefixo de cada grupo pode ser usado. Compiladores emitem mais. O preenchimento de alinhamento em `ledger-x86_64-O0.o` no deslocamento `0xf2` lê `66 66 66 66 66 2e 0f 1f 84 00 00 00 00 00`, cinco cópias de `66` em sequência. O `llvm-objdump` imprime isso como `nopw %cs:(%rax,%rax)` e o decodificador que você constrói faz o mesmo. O decodificador coleta todo byte de prefixo que vê e pergunta depois quais importaram.

`66` tem um segundo trabalho. Para instruções SSE ele é um prefixo obrigatório que seleciona o opcode, então `66 0f ef c0` é `pxor %xmm0, %xmm0` e não algo de 16 bits. `F3 0f 6f` é `movdqu`. O decodificador primeiro busca o par de prefixo obrigatório e segundo byte de opcode. Somente quando esse par não tem entrada é que `66` significa um operando de 16 bits.

### REX adiciona quatro bits e deve ficar ao lado do opcode

O SDM 2.2.1 define REX como um byte de `40` a `4F` com o formato `0100WRXB`. `W` seleciona um operando de 64 bits. `R` estende o campo reg do ModRM. `X` estende o campo index do SIB. `B` estende o campo r/m do ModRM, o campo base do SIB ou o registrador no byte de opcode (Tabela 2-4). REX deve vir logo antes do opcode ou dos bytes de escape, e um REX seguido por um prefixo legado é ignorado.

Em `48 89 e5` o byte `48` é REX com `W` definido. O opcode `89` é `MOV r/m, r`, e ModRM `e5` seleciona `%rsp` para `%rbp`. Remova o REX e os mesmos bytes são `movl %esp, %ebp`.

REX também muda os nomes dos registradores de byte. Com qualquer REX presente, codificações 4 a 7 selecionam `%spl`, `%bpl`, `%sil` e `%dil` em vez de `%ah`, `%ch`, `%dh` e `%bh`. O decodificador mantém duas tabelas por esse motivo.

### Opcodes vivem em dois mapas

Um opcode de um byte é o caso comum. `0F` escapa para o mapa de dois bytes, e `0F 38` ou `0F 3A` escapam para mapas de três bytes que as fixtures nunca usam (SDM 2.1.2). Alguns opcodes usam o campo reg do ModRM como três bits adicionais de opcode, escrito `/digit` no manual. `83 /7` é `cmp` com um imediato de 8 bits, `83 /5` é `sub` e `FF /4` é o `jmp` indireto.

O decodificador em `code/main.py` cobre os opcodes nos quatro objetos de fixture mais alguns vizinhos. A lista inclui as oito formas aritméticas, `mov`, `lea`, `movslq`, `movzbl`, `imul`, os deslocamentos, `test` e `idiv`. Continua com `push`, `pop`, `call`, `ret`, os dezesseis saltos condicionais, o `nop` multibyte e cinco opcodes SSE2. Qualquer outro opcode lança `DecodeError` com o endereço e o motivo. Um decodificador que adivinha é pior do que um que para.

### ModRM e SIB selecionam os operandos

O SDM 2.1.3 divide ModRM em `mod` (bits 7:6), `reg` (5:3) e `r/m` (2:0). `mod = 11` significa que r/m é um registrador. `mod = 00`, `01` e `10` significam memória sem deslocamento, deslocamento de 8 bits ou deslocamento de 32 bits. `r/m = 100` significa que um byte SIB segue. SIB divide-se em `scale` (7:6), `index` (5:3) e `base` (2:0), e um index de `100` significa nenhum registrador de índice.

Duas linhas especiais na Tabela 2-2 importam no modo de 64 bits. `mod = 00` com `r/m = 101` não é `(%rbp)`. É um deslocamento de 32 bits relativo à próxima instrução (SDM 2.2.1.6). `mod = 00` com base SIB `101` é um deslocamento de 32 bits sem registrador base.

Pegue `8d 44 08 fa` de `grade` em `-O0`. O opcode `8D` é `lea`. ModRM `44` é `01 000 100`: um deslocamento de 8 bits, reg `%eax` e um SIB segue. SIB `08` é `00 001 000`: escala 1, índice `%rcx`, base `%rax`. O byte de deslocamento `fa` é -6. O texto AT&T é `leal -0x6(%rax,%rcx), %eax`, que calcula `score / 10 - 6`, o índice do switch.

### O deslocamento é onde o editor de vinculação escreve

`48 8d 0d 00 00 00 00` é `leaq (%rip), %rcx`. Os quatro bytes zero são o campo de deslocamento de um operando relativo a RIP. Em um objeto relocável eles são espaços reservados. A entrada em `.rela.text` no deslocamento `0x69` diz `R_X86_64_PC32 .rodata-0x4`. A psABI (Tabela 4.9) define `R_X86_64_PC32` como `S + A - P`: o endereço do símbolo mais o adendo menos o endereço do campo.

O processador soma o campo ao endereço da próxima instrução, então o alvo final é `S + A + (end - P)`. Para este `lea` o campo são os últimos quatro bytes, então `end - P` é 4 e o alvo é `.rodata + (-4) + 4 = .rodata + 0x0`. O adendo de -4 compensa esses quatro bytes antecipadamente. Todo operando relativo a RIP nas fixtures carrega esse -4 dentro de seu adendo, então `.rodata+0x10` no `lea` de `-O1` significa `.rodata+0x14`.

O decodificador registra o deslocamento do campo de displacement dentro de cada instrução. `resolve_reference()` busca esse deslocamento na tabela de relocação e relata onde o operando apontará após a vinculação. Essa única função é o que transforma `leaq (%rip), %rcx` em "a tabela em `.rodata+0x0`".

### Imediatos têm no máximo 32 bits, com uma exceção

O SDM 2.2.1.5 diz que imediatos permanecem com no máximo 32 bits no modo de 64 bits e têm sinal estendido. A exceção é `MOV r64, imm64` (`B8+r` com `REX.W`), que a sintaxe AT&T chama de `movabsq`. O decodificador lê imediatos de 8 bits como com sinal para aritmética (`83 c1 fa` é `addl $-0x6, %ecx`) e como sem sinal para contagens de deslocamento e seletores de embaralhamento (`pshufd $0xee`). Essa divisão corresponde ao que `llvm-objdump` imprime.

Desvios próximos (near branches), `push` e `pop` assumem por padrão um operando de 64 bits e ignoram `66` (SDM 2.2.1.7). É por isso que o decodificador os nomeia `pushq`, `popq`, `callq` e `retq` sem ler um prefixo de tamanho de operando.

## Decodifique uma instrução à mão e depois verifique

Antes de confiar no código, decodifique `48 69 c0 67 66 66 66` de `grade` no papel.

1. `48` está entre `40` e `4F`, então é REX com `W = 1`. O tamanho do operando é 64 bits.
2. `69` é `IMUL r, r/m, imm32`.
3. `c0` é ModRM `11 000 000`: forma de registrador, reg `%rax`, r/m `%rax`.
4. Os próximos quatro bytes são o imediato, little-endian: `0x66666667`.
5. A ordem AT&T é imediato, origem, destino: `imulq $0x66666667, %rax, %rax`.

São sete bytes, e o `llvm-objdump` imprime o mesmo texto. A constante é a recíproca que permite ao clang dividir por 10 com uma multiplicação e o `sarq $0x22` que segue, que desloca por 34. Você encontrará esse par novamente na lição 34, onde o lifter o transforma de volta em `score / 10`.

O decodificador faz esses cinco passos em `Decoder.decode()`, `_State.modrm()` e `_State.finish()`. Leia-os nessa ordem e relacione cada ramo à seção do SDM nomeada em sua docstring.

## Varredura linear (Linear Sweep)

Schwarz, Debray e Andrews descrevem a varredura linear na Seção 3.1 de "Disassembly of Executable Code Revisited" (WCRE 2002). Comece no primeiro byte da seção de código, decodifique uma instrução, continue no byte seguinte a ela e pare no fim. O `objdump` funciona assim, e o `llvm-objdump` também.

```python
def linear_sweep(code: bytes, start: int = 0, end: int | None = None) -> SweepResult:
    position = start
    while position < end:
        try:
            instruction = decode(code[:end], position)
        except DecodeError:
            undecodable.append((position, code[position]))
            position += 1
            continue
        instructions.append(instruction)
        position = instruction.end
```

O método tem um modo de falha, e a Figura 1 do artigo o mostra. Bytes que são dados são decodificados como instruções, e o decodificador então perde os limites reais das instruções por um tempo. No x86 o decodificador geralmente se ressincroniza dentro de poucos bytes, o que torna o erro difícil de ver. A detecção ocorre apenas em um opcode inválido, e a conclusão do artigo é que esses algoritmos "fail silently".

A varredura também é o oráculo desta lição. O decodificador deve concordar com `llvm-objdump -d` em cada instrução de cada fixture, e o `llvm-objdump` é ele próprio uma varredura linear. O texto capturado vive em `code/fixtures/*.objdump.txt`. O teste analisa cada linha em endereço, bytes e texto, descarta os comentários após `#` e compara. Os quatro objetos guardam 86, 56, 84 e 11 instruções, 237 no total, e o decodificador corresponde a todas elas.

## Descida recursiva (Recursive Descent)

A Seção 3.2 do mesmo artigo chama o segundo método de travessia recursiva. Comece em um ponto de entrada conhecido e decodifique até uma transferência de controle. Para um salto direto, continue no alvo. Para um desvio condicional, continue tanto no alvo quanto na próxima instrução, e para uma chamada, continue após ela, porque o chamado retorna. Para um retorno, pare. Mantenha um conjunto de endereços visitados para que a caminhada termine.

```python
if instruction.flow == "branch":
    worklist.append(instruction.target)
    address = instruction.end
elif instruction.flow == "indirect-jump":
    table = resolver(instruction, instructions) if resolver else None
    if table is None:
        unresolved.append(instruction)
        break
```

O modo de falha é o oposto. Um salto indireto não tem alvo em seus bytes. A caminhada para ali, e todo bloco alcançável apenas através do salto permanece desconhecido. A Figura 2 do artigo mostra um segundo perigo: um conjunto de alvos derivado de relocações que aponta para o meio de uma instrução. A descida em `main.py` registra esse caso como um conflito e para aquele caminho, de modo que a sobreposição fique visível em vez de ser silenciosamente decodificada duas vezes.

Andriesse e outros mediram nove desmontadores em 981 binários gerados por compilador (USENIX Security 2016). Dados inline e código sobreposto eram mais raros na saída real de compiladores do que a literatura assumia, e a primitiva difícil era a recuperação de limites de função. Guarde ambas as descobertas em mente. A armadilha na próxima seção é rara na saída de compiladores. O salto indireto em `grade` é comum.

## Uma fixture onde a varredura erra e a descida acerta

`code/fixtures/sweep-trap.s` são 24 bytes de assembly escrito à mão com uma tabela de quatro bytes dentro do corpo da função. A função indexa a tabela com `movzbl (%rcx,%rax), %eax` e salta sobre ela.

```asm
lookup:
        movslq  %edi, %rax
        leaq    .Ltable(%rip), %rcx
        movzbl  (%rcx,%rax), %eax
        jmp     .Ldone
.Ltable:
        .byte   0x31, 0xc0, 0x90, 0x48
.Ldone:
        addl    $1, %eax
        retq
```

Compile-o com `clang -target x86_64-unknown-linux-gnu -c sweep-trap.s`. Os quatro bytes da tabela foram escolhidos para que decodifiquem como instruções plausíveis. `31 c0` é `xorl %eax, %eax`. `90` é `nop`. `48` é um prefixo REX, então a varredura o junta com os três bytes do `addl $1, %eax` real e imprime `addq $0x1, %rax`. A saída capturada do `llvm-objdump` mostra exatamente isso:

```text
       e: eb 04                        	jmp	0x14 <lookup+0x14>
      10: 31 c0                        	xorl	%eax, %eax
      12: 90                           	nop
      13: 48 83 c0 01                  	addq	$0x1, %rax
      17: c3                           	retq
```

Nada nesta listagem parece quebrado. Todo byte decodificou, todo mnemônico é real e o `retq` está presente. A listagem ainda está errada de três maneiras. O salto em `0xe` mira `0x14`, e nenhuma instrução na listagem começa em `0x14`. A instrução que realmente executa em `0x14` é um `addl` de 32 bits, e a listagem mostra um `addq` de 64 bits um byte antes. Os quatro bytes da tabela aparecem como código.

A descida recursiva a partir do símbolo `lookup` decodifica seis instruções, segue o salto para `0x14` e relata `addl $0x1, %eax`. Ela não reivindica nenhum dos quatro bytes da tabela e nenhum dos oito bytes de preenchimento antes de `plus_one`. `trap_report()` em `main.py` imprime a comparação:

```json
"linearSweep": {
  "instructions": 9,
  "atJumpTarget": {"starts": "0x13", "text": "addq\t$0x1, %rax", "startsAtTarget": false},
  "claimedDataBytes": 4,
  "claimedPaddingBytes": 8
},
"recursiveDescent": {
  "instructions": 6,
  "atJumpTarget": "addl\t$0x1, %eax",
  "claimedDataBytes": 0,
  "claimedPaddingBytes": 0
}
```

O teste `test_sweep_and_objdump_share_the_same_mistake` afirma que `llvm-objdump` imprimiu `addq $0x1, %rax` em `0x13`. O oráculo é uma varredura linear e herda seu ponto cego. A concordância com o oráculo verifica o decodificador, e a descida verifica quais instruções executam.

## Blocos básicos

Allen definiu o bloco básico em "Control Flow Analysis" (1970). É uma sequência de instruções na qual se entra apenas pela primeira instrução e da qual se sai apenas pela última. Yakdan e outros o reformulam para descompilação na Seção II.A.2 de "No More Gotos" (NDSS 2015), com o nó cabeçalho como a entrada da função.

A construção é uma varredura em duas passagens sobre as instruções decodificadas, ordenadas por endereço. A primeira passagem coleta líderes. Um líder é a entrada, um alvo de desvio ou salto, um alvo de tabela ou a instrução após qualquer transferência de controle. A segunda passagem inicia um novo bloco em cada líder e em cada lacuna na sequência de endereços.

```python
for instruction in self.instructions:
    if instruction.address in leaders or current is None or current.end != instruction.address:
        current = Block(instruction.address, [])
        self.blocks[instruction.address] = current
    current.instructions.append(instruction)
```

As arestas seguem da última instrução de cada bloco. Um retorno não tem sucessor. Um salto tem um, marcado `jump`. Um desvio condicional tem dois, marcados `taken` e `fallthrough`. Uma instrução comum no fim de um bloco cai direto (fall through) para o próximo bloco, o que acontece quando a próxima instrução é um alvo de desvio. Um salto indireto tem os alvos de sua tabela, marcados `table`, ou nenhum, e o bloco é registrado em `unresolved`.

Mais dois fatos saem da mesma varredura. Um bloco que a entrada não pode alcançar é inalcançável, e a varredura sobre `grade` em `-O0` produz cinco deles. Um bloco cujo endereço inicial cai dentro de uma instrução da listagem de outro método é o caso de sobreposição da armadilha.

## O grafo de fluxo de controle de total

`total` em `-O1` tem 31 bytes e 13 instruções:

```text
      40: 85 f6                        	testl	%esi, %esi
      42: 7e 18                        	jle	0x5c <total+0x1c>
      44: 89 f1                        	movl	%esi, %ecx
      46: 31 d2                        	xorl	%edx, %edx
      48: 31 c0                        	xorl	%eax, %eax
      4a: 66 0f 1f 44 00 00            	nopw	(%rax,%rax)
      50: 03 04 97                     	addl	(%rdi,%rdx,4), %eax
      53: 48 ff c2                     	incq	%rdx
      56: 48 39 d1                     	cmpq	%rdx, %rcx
      59: 75 f5                        	jne	0x50 <total+0x10>
      5b: c3                           	retq
      5c: 31 c0                        	xorl	%eax, %eax
      5e: c3                           	retq
```

Os líderes são `0x40` (entrada), `0x44` (após o `jle`), `0x50` (alvo do `jne`), `0x5b` (após o `jne`) e `0x5c` (alvo do `jle`). Cinco blocos, cinco arestas:

| De | Para | Tipo | Por quê |
|---|---|---|---|
| `0x40` | `0x44` | fallthrough | `jle` não tomado, contagem é positiva |
| `0x40` | `0x5c` | taken | contagem é zero ou negativa, retorna 0 |
| `0x44` | `0x50` | fallthrough | o `nopw` é alinhamento dentro do bloco, a execução passa por ele |
| `0x50` | `0x50` | taken | `jne 0x50`, o laço |
| `0x50` | `0x5b` | fallthrough | saída do laço, retorna a soma |

O `nopw` de seis bytes em `0x4a` é preenchimento para que a cabeça do laço em `0x50` fique em um limite de 16 bytes. Ele é alcançável, então pertence ao bloco `0x44`. O `nop` de um byte em `0x5f` após o último `retq` também é preenchimento, e nada o alcança. A varredura sobre a função cria um sexto bloco para ele, e `unreachable()` o lista.

Em `-O2` a mesma função tem 140 bytes com dois laços. O corpo SSE2 em `0x80` soma oito valores por passagem com `paddd`, e o restante escalar executa em `0xc0`. O CFG tem duas arestas de retorno, `0x80 -> 0x80` e `0xc0 -> 0xc0`, e a suíte de testes verifica ambas.

## Dominadores com o algoritmo iterativo

Um bloco `d` domina um bloco `b` quando todo caminho da entrada até `b` passa por `d`. O dominador imediato de `b` é o dominador de `b` mais próximo de `b`. A noção remonta a Prosser (1959) através de Allen (1970), e é a estrutura de que a lição 34 precisa para posicionar `if` e `while` corretamente.

Cooper, Harvey e Kennedy escreveram "A Simple, Fast Dominance Algorithm" (2001). Eles argumentam que a formulação de fluxo de dados, executada em pós-ordem reversa (reverse postorder) com uma representação compacta, supera Lengauer-Tarjan (1979) em grafos com menos de cerca de mil nós. O artigo diz que seu propósito é "not to present a new algorithm". Ele mostra que algoritmos simples podem vencer na prática e são boas ferramentas de ensino. O CFG de uma função quase nunca tem mil nós.

```python
def intersect(first: int, second: int) -> int:
    while first != second:
        while number[first] > number[second]:
            first = idom[first]
        while number[second] > number[first]:
            second = idom[second]
    return first

changed = True
while changed:
    changed = False
    for start in order[1:]:
        processed = [p for p in self.predecessors(start) if p in idom]
        candidate = processed[0]
        for other in processed[1:]:
            candidate = intersect(other, candidate)
        if idom.get(start) != candidate:
            idom[start] = candidate
            changed = True
```

`number` guarda a posição em pós-ordem reversa de cada bloco, com a entrada em 0. `intersect` caminha dois dedos subindo a árvore de dominadores atual até se encontrarem. O artigo escreve a comparação com números em pós-ordem e `<`. Este código usa números em pós-ordem reversa, então a comparação é `>`. Todo o resto segue o pseudocódigo do artigo.

Para `total` em `-O1` o resultado é `idom(0x44) = 0x40`, `idom(0x50) = 0x44`, `idom(0x5b) = 0x50` e `idom(0x5c) = 0x40`. A aresta `0x50 -> 0x50` é uma aresta de retorno porque seu alvo domina sua origem, e uma aresta de retorno marca um laço (Allen 1970). `back_edges()` a retorna. O teste `test_dominators_on_a_hand_built_diamond_with_a_loop` executa o mesmo código em uma sequência de 16 bytes com um ponto de junção, de modo que `intersect` vê dois predecessores.

## A tabela de saltos em grade em -O0

Em `-O0` o clang compila o `switch` em `grade` para o idioma de tabela de saltos independente de posição:

```text
      5d: 83 e8 04                     	subl	$0x4, %eax
      60: 77 38                        	ja	0x9a <grade+0x6a>
      62: 48 8b 45 f0                  	movq	-0x10(%rbp), %rax
      66: 48 8d 0d 00 00 00 00         	leaq	(%rip), %rcx
		0000000000000069:  R_X86_64_PC32	.rodata-0x4
      6d: 48 63 04 81                  	movslq	(%rcx,%rax,4), %rax
      71: 48 01 c8                     	addq	%rcx, %rax
      74: ff e0                        	jmpq	*%rax
```

Leia-o como quatro fatos. O `subl $0x4` seguido por `ja` é uma verificação de limites: índices acima de 4 vão para o caso padrão em `0x9a`, então a tabela tem cinco entradas. O `leaq` com sua relocação coloca o endereço da tabela em `%rcx`, e a seção anterior mostrou que esse endereço é `.rodata+0x0`. O `movslq` carrega uma entrada de 32 bits com sinal escalada por 4. O `addq` soma a base da tabela, então cada entrada é a distância da tabela até o seu bloco de caso.

No arquivo objeto todo byte da tabela é zero. Os alvos existem apenas como relocações em `.rela.rodata`:

```text
RELOCATION RECORDS FOR [.rodata]:
OFFSET           TYPE                     VALUE
0000000000000000 R_X86_64_PC32            .text+0x91
0000000000000004 R_X86_64_PC32            .text+0x8c
0000000000000008 R_X86_64_PC32            .text+0x87
000000000000000c R_X86_64_PC32            .text+0x82
0000000000000010 R_X86_64_PC32            .text+0x86
```

Aplique `S + A - P` à entrada `k` no deslocamento `4k`. O valor armazenado é `.text + A - (.rodata + 4k)`, e o código soma `.rodata + 0` a ele, então o alvo é `.text + A - 4k`. A entrada 0 é `0x91 - 0 = 0x91`, a entrada 1 é `0x8c - 4 = 0x88` e a entrada 2 é `0x87 - 8 = 0x7f`. As entradas 3 e 4 são `0x82 - 12 = 0x76` e `0x86 - 16 = 0x76`. Os casos 6, 7, 8, 9 e 10 de `score / 10` vão para os blocos que armazenam 1, 2, 3, 4 e 4. Isso corresponde ao código-fonte C linha por linha, incluindo o caso compartilhado para 9 e 10.

`recover_table()` faz essa aritmética. `jump_table_resolver()` casa o idioma de trás para frente a partir do `jmpq`. Ele encontra o `addq` que criou o registrador, o `movslq` que o carregou, o `leaq` que criou a base e o `ja` limitador. A descida então empilha os quatro alvos distintos e continua. Um executável vinculado tem valores finais na tabela e nenhuma relocação. A mesma função então lê as entradas de 32 bits com sinal e soma o endereço da tabela, e `evidence` registra qual caminho produziu os alvos.

Os números para `grade` em `-O0`, de `python3 code/main.py cfg code/fixtures/ledger-x86_64-O0.o grade`:

| Método | Instruções | Blocos | Arestas | Bytes | O que está errado |
|---|---|---|---|---|---|
| varredura linear | 34 | 9 | 7 | 118 código + 10 preenchimento | 5 blocos inalcançáveis, nenhuma aresta para os quatro blocos de caso, preenchimento decodificado como `nopw` |
| descida recursiva | 25 | 3 | 2 | 82 código | 36 bytes de código nunca alcançados, `jmpq *%rax` em `0x74` não resolvido |
| descida com a tabela | 33 | 8 | 11 | 118 código | nada |

Com a tabela, a árvore de dominadores está completa. O `idom` de cada bloco de caso é `0x62`, o bloco com o salto. O `idom` de `0xa1` é a entrada `0x30`, porque o caminho padrão de `0x9a` alcança `0xa1` sem passar por `0x62`.

## O que o otimizador fez com grade em -O1

Você verá `grade` descrita como um switch que compila para uma tabela de saltos. Os bytes dizem algo mais específico. Em `-O1` e `-O2` não há nenhum salto indireto em `grade`:

```text
      2c: 83 f9 04                     	cmpl	$0x4, %ecx
      2f: 77 0c                        	ja	0x3d <grade+0x2d>
      31: 89 c8                        	movl	%ecx, %eax
      33: 48 8d 0d 00 00 00 00         	leaq	(%rip), %rcx
		0000000000000036:  R_X86_64_PC32	.rodata+0x10
      3a: 8b 04 81                     	movl	(%rcx,%rax,4), %eax
      3d: c3                           	retq
```

O adendo de relocação `0x10` mais o 4 habitual coloca a tabela em `.rodata+0x14`. A carga é um `movl` simples, e os bytes lá são `01 00 00 00 02 00 00 00 03 00 00 00 04 00 00 00 04 00 00 00`. O compilador substituiu os cinco blocos de caso por uma tabela dos cinco valores de retorno. Há uma relocação, uma tabela e uma verificação de limites. O fluxo de controle são três blocos e três arestas com um desvio condicional. `find_value_tables()` relata isso como uma `value-table` com entradas `[1, 2, 3, 4, 4]` e `evidence: "bytes"`.

`grade_label` em `-O2` vai um passo além. O array `labels` de cinco ponteiros de string tornou-se uma tabela de cinco deslocamentos de 32 bits em `.rodata+0x0`. Cada entrada carrega uma relocação `R_X86_64_PC32` contra a seção de strings, e a função soma o endereço da tabela à entrada que carrega. `recover_table()` lê essas cinco relocações e retorna os deslocamentos `0, 2, 4, 6, 8` em `.rodata.str1.1`, que guardam `F`, `D`, `C`, `B` e `A`. A mesma aritmética que recupera uma tabela de saltos recupera uma tabela de dados relativa, porque ambas são `S + A - P` em um deslocamento conhecido.

A lição das duas compilações é nomear o que os bytes mostram. Uma tabela de saltos muda o grafo de fluxo de controle. Uma tabela de valores muda uma carga. Chamar ambos de "o switch" esconde a diferença que a lição 34 tem que reconstruir.

## O que rea e Ghidra dão a você aqui

O rea 6.5.0 com o provedor Ghidra 12.1.4 retorna o texto Listing de uma função a partir de `procedure_assembly` como uma string. `inspect_native_instruction` retorna os bytes, comprimento, texto do decodificador, tokens de operando, referências tipadas e fluxo de uma instrução, com o retorno classificado a partir do p-code. `xrefs` retorna os endereços de origem únicos ordenados de `ReferenceManager.getReferencesTo` do Ghidra. `analyze_function` carrega o CFG e o `body` da função. `procedure_info` dá o corpo como intervalos inclusivos e avisa que "Gaps and shared tails must not be treated as owned bytes".

Cada um desses fatos é a descida recursiva do Ghidra mais seus analisadores, serializada. O perfil de análise do rea fixa versões de contrato para `instruction_flow_evidence`, `function_references` e `jump_table_evidence`. Um resultado, portanto, nomeia as regras que o produziram. O que ele não pode fazer é mostrar seu trabalho. Quando o Ghidra não encontra a tabela, o fluxo é "unknown", e os blocos de caso ficam ausentes de callers, callees e do CFG.

Agora você tem o trabalho. Execute `python3 code/main.py cfg` no mesmo objeto e compare inícios de bloco, contagens de arestas e a tabela recuperada com o que o provedor retorna. Onde eles concordam você tem duas derivações independentes. Onde eles diferem você tem um endereço específico para olhar, que é o que a lição 35 registra como um desconhecido (unknown).

Uma nota sobre o decodificador como programa. O Capstone 6.0.0-Alpha10 (2026-07-21) corrigiu leituras e escritas fora dos limites sob CVE-2026-55893 e CVE-2026-55894, e o 5.0.9 (2026-05-28) retroportou correções de CVE. Um decodificador lê bytes que não escreveu. O limite de 15 bytes, a verificação de truncamento em `_Cursor.byte()` e a recusa em adivinhar um opcode desconhecido protegem `main.py` de entradas para as quais não foi construído.

## Construa na prática

Execute a demonstração:

```bash
cd phases/13-tools-and-protocols/33-disassembly-and-control-flow
python3 code/main.py
npx tsx code/main.ts
```

A saída é um relatório JSON. Para cada objeto de fixture ele dá a concordância com o oráculo. Para cada função ele dá contagens de instruções, blocos e arestas sob os três métodos. Também lista blocos inalcançáveis, saltos indiretos não resolvidos, arestas de retorno, dominadores imediatos e quaisquer tabelas. Termina com a comparação da armadilha.

Formato esperado:

```json
{
  "fixtures": {
    "ledger-x86_64-O0.o": {
      "oracle": "86/86 instructions agree with llvm-objdump",
      "functions": {
        "grade": {
          "range": "0x30-0xa6",
          "paddingBytes": 10,
          "linearSweep": {"instructions": 34, "blocks": 9, "edges": 7, "unreachableBlocks": ["0x76", "0x7f", "0x88", "0x91", "0xa6"], "...": "..."},
          "recursiveDescent": {"instructions": 25, "blocks": 3, "edges": 2, "unresolvedIndirectJumps": ["0x74"], "...": "..."},
          "recursiveDescentWithTables": {"instructions": 33, "blocks": 8, "edges": 11, "...": "..."},
          "tables": [{"kind": "jump-table", "table": ".rodata+0x0", "count": 5, "entries": ["0x91", "0x88", "0x7f", "0x76", "0x76"], "evidence": "relocation", "...": "..."}]
        }
      }
    }
  },
  "sweepTrap": {"...": "..."}
}
```

Leia `code/main.py` nesta ordem:

1. `ElfObject` lê cabeçalhos de seção, símbolos e entradas `.rela.*`, e `symbolize()` nomeia um endereço da maneira que `llvm-objdump` faz.
2. `Decoder.decode()` lê prefixos e REX, depois despacha no mapa de opcode de um ou dois bytes.
3. `_State.modrm()` lê ModRM, SIB e o deslocamento, e registra o deslocamento do campo de displacement.
4. `resolve_reference()` aplica `S + A - P` à relocação em um campo de deslocamento ou imediato.
5. `linear_sweep()` e `recursive_descent()` são os dois métodos, cada um com sua falha registrada.
6. `recover_table()` e `jump_table_resolver()` leem uma tabela através de suas relocações ou de seus bytes.
7. `ControlFlowGraph` constrói líderes, blocos e arestas tipadas, e `dominators()` é o algoritmo iterativo.
8. `analyze_function()` executa cada método em uma função e `compare_with_oracle()` verifica o decodificador.

Existem mais dois comandos. `python3 code/main.py disasm FILE.o` imprime uma listagem com o alvo de relocação após cada instrução que tiver um. `python3 code/main.py cfg FILE.o FUNCTION` imprime a análise de uma função.

## Use na prática

Use os três métodos nesta ordem em um novo objeto.

1. Execute a comparação com o oráculo primeiro. Um decodificador que discorda de `llvm-objdump` em uma instrução simples tem um bug, e toda estrutura posterior o herda.
2. Execute a descida recursiva a partir de cada símbolo de função e leia `unresolved`. Cada entrada é um salto ou chamada indireta cujos alvos você não tem.
3. Para cada salto não resolvido, procure o idioma da tabela e a relocação que aponta para ela. Se o idioma não corresponder, leia os bytes antes do salto e anote o que você vê. Essa nota é o primeiro desconhecido na lição 35.
4. Compare a varredura e a descida byte a byte. Bytes que apenas a varredura reivindica são preenchimento ou dados. Bytes que nenhuma reivindica são inalcançáveis ou pertencem a uma função que você não encontrou.
5. Construa o CFG a partir da descida com tabelas recuperadas e leia as arestas de retorno. Cada uma é um laço que a lição 34 transformará em `while` ou `for`.

Mantenha os arquivos de texto do oráculo junto aos objetos. Quando você mudar para uma nova versão de compilador, recapture-os, porque uma listagem alterada é uma fixture alterada.

## Laboratório interativo

### Lab A: decodifique no papel, depois verifique

A partir do diretório `code`, abra o Python:

```bash
cd phases/13-tools-and-protocols/33-disassembly-and-control-flow/code
python3 -q
```

Execute:

```python
from main import *
decode(bytes.fromhex("48 8d 0d 00 00 00 00"), 0).text
decode(bytes.fromhex("8d 44 08 fa"), 0).text
decode(bytes.fromhex("66 66 66 66 66 2e 0f 1f 84 00 00 00 00 00"), 0).length
```

Escreva o que você espera antes de cada chamada. Em seguida, remova o `48` da primeira e veja o tamanho do operando mudar. Depois tente `decode(bytes.fromhex("0f 0a"), 0)` e leia o `DecodeError`.

### Lab B: a relocação em um lea

```python
elf = load_fixture("ledger-x86_64-O0.o")
code = elf.section(".text").data
lea = decode(code, 0x66)
lea.displacement_offset
resolve_reference(elf, lea)
```

A referência diz `.rodata+0x0`. Mude o endereço para `0x116` em `grade_label` e leia a referência para `.data`. Em seguida, decodifique o `callq` em `0x10e` e resolva-o. O campo imediato carrega `R_X86_64_PLT32 grade-0x4`, e o alvo resolvido é `0x30`, que é `grade`.

### Lab C: observe os dois métodos discordarem

```python
trap = load_fixture("sweep-trap.o")
text = trap.section(".text").data
[i.text for i in linear_sweep(text, 0, 0x20).instructions]
[i.text for i in recursive_descent(text, [0], 0x20).sorted_instructions()]
```

Conte as instruções em cada lista e encontre a que começa em `0x13`. Em seguida, mude o último byte da tabela em `sweep-trap.s` de `0x48` para `0xe8`, recompile e execute ambos novamente. A varredura agora engole o `addl` e o `retq` em um `callq` com um alvo fora da seção. A função parece não ter retorno.

### Lab D: dominadores à mão

```python
analysis = analyze_function(load_fixture("ledger-x86_64-O1.o"), "total")
analysis.cfg.edges
analysis.cfg.reverse_postorder()
analysis.cfg.dominators()
analysis.cfg.back_edges()
```

Desenhe os cinco blocos no papel e calcule os dominadores antes de olhar o resultado. Em seguida, execute as mesmas quatro linhas em `grade` em `-O0` e explique por que `idom(0xa1)` é `0x30` e não `0x62`.

## Laboratório prático

Adicione um ponto de chamada indireta às fixtures e estenda a análise.

Requisitos:

- Escreva uma função em C que chame através de um ponteiro de função escolhido de um pequeno array. Compile-a em `-O0` e `-O1` e comite os objetos com seu texto `llvm-objdump`.
- Faça o decodificador concordar com o oráculo em ambos os objetos. Adicione opcodes apenas quando uma instrução na fixture precisar deles.
- Estenda `recursive_descent()` para que uma chamada indireta registre o ponto de chamada em `calls` com `None` como alvo e continue após ele.
- Escreva um resolvedor que leia o array de ponteiros de função através de suas relocações e relate os possíveis chamados (callees).
- Adicione o conjunto de chamados ao relatório da função como `indirectCalls` com o tipo de evidência para cada alvo.
- Escreva um teste que falhe quando o resolvedor retornar um alvo que não é um símbolo de função.

Sucesso significa que `python3 code/main.py cfg` nomeia cada possível chamado com a relocação que o prova, e a comparação com o oráculo continua passando em cada objeto.

## Laboratório avaliado

Cinco perguntas sobre as fixtures desta lição. Encontre cada resposta com o código que você construiu e depois escreva-a em `code/lab_answers.json`. Escreva números como números ou como strings hexadecimais como `"0x40"`, e listas como listas JSON.

1. `t1`: instruções que a descida recursiva decodifica em grade em -O1.
2. `t2`: blocos básicos em total em -O1.
3. `t3`: endereço do cabeçalho do laço em total em -O1, como hex.
4. `t4`: em sweep-trap.o, o endereço onde a instrução da varredura linear que cobre 0x14 começa, como hex.
5. `t5`: entradas na tabela de saltos de grade em -O0.

Verifique suas respostas:

```bash
cd phases/13-tools-and-protocols/33-disassembly-and-control-flow
python3 code/lab.py
npx tsx code/lab.ts
```

O verificador calcula cada valor esperado a partir de `code/main.py` nas fixtures comitadas. Ele imprime `PASS`, `FAIL` ou `TODO` para cada tarefa e uma pontuação, e sai com 0 somente quando todas as cinco passam. `python3 code/lab.py my-answers.json` verifica outro arquivo. `code/tests/test_lab.py` prova que o verificador aceita as respostas certas e rejeita uma errada.

### Veja rodando

A máquina [Inside a Decompiler](https://aiengineeringfromscratch.com/inside-a-decompiler?program=trap&sweep=linear) executa esta lição como sua bancada de decodificação e quadro de blocos. Este link abre `sweep-trap.o` com varredura linear: a bancada mostra os quatro bytes de dados decodificados como código, e um pino marca o alvo de salto em `0x14` dentro do `addq` em `0x13`. Mude o decodificador para descida recursiva para ver o salto pular os dados.

## Artefato da lição

Esta lição inclui `outputs/skill-disassembly-and-control-flow.md`. Use-o para transformar um objeto e um nome de função em uma listagem verificada, blocos, arestas tipadas, dominadores e cada transferência não resolvida. Ele exige uma comparação com o oráculo, ambos os métodos de desmontagem, contabilidade de bytes, evidência de relocação para cada tabela recuperada e uma declaração do que permaneceu desconhecido.

## Verifique

Execute a demonstração e a suíte determinística:

```bash
cd phases/13-tools-and-protocols/33-disassembly-and-control-flow
python3 code/main.py
npx tsx code/main.ts
python3 code/tests/test_main.py
```

A verificação deve provar:

- o decodificador concorda com `llvm-objdump -d` em todas as 237 instruções dos quatro objetos de fixture
- REX.W seleciona operandos de 64 bits e REX.R e REX.B estendem os campos de registrador
- ModRM e SIB renderizam o operando de memória AT&T, incluindo escala, índice e deslocamento com sinal
- um deslocamento relativo a RIP é registrado com seu deslocamento de campo dentro da instrução
- prefixos legados repetidos e uma substituição de segmento decodificam como o oráculo
- um prefixo `66` obrigatório seleciona o opcode SSE e deixa os registradores em 32 bits
- imediatos de 8 bits têm sinal estendido para aritmética e são sem sinal para contagens de deslocamento
- uma instrução com mais de 15 bytes, uma instrução truncada e um opcode desconhecido lançam `DecodeError`
- `R_X86_64_PC32` em um `lea` resolve para a tabela e `R_X86_64_PLT32` em um `call` resolve para o chamado
- a varredura decodifica a tabela da armadilha como código e não tem instrução no alvo do salto
- a descida nunca reivindica a tabela ou o preenchimento e lê `addl $0x1, %eax` no alvo
- `llvm-objdump` comete o mesmo erro que a varredura na armadilha
- uma entrada dentro de uma instrução é registrada como conflito
- um salto indireto não resolvido para a descida e é listado
- `total` em `-O1` tem cinco blocos, cinco arestas tipadas, uma aresta de retorno e os dominadores imediatos esperados
- um diamante construído à mão com um laço dá os dominadores que o algoritmo define
- `total` em `-O2` tem dois laços
- `grade` em `-O0` produz uma tabela de saltos de cinco entradas a partir de `.rela.rodata` com alvos `0x91, 0x88, 0x7f, 0x76, 0x76`
- sem a tabela `grade` em `-O0` tem três blocos e um salto não resolvido
- `grade` em `-O1` e `-O2` é uma tabela de valores `[1, 2, 3, 4, 4]` sem salto indireto
- `grade_label` em `-O2` lê uma tabela de strings relativa através de cinco relocações
- a figura interativa incorpora os mesmos dados que a análise produz

## Modos de falha em produção

| Falha | O que a ferramenta fraca relata | O que a análise deve provar |
|---|---|---|
| Dados dentro de `.text` | Uma listagem plausível com todo byte decodificado | A descida não reivindica nenhum byte de dados e o alvo do salto inicia uma instrução |
| Preenchimento após o último retorno | Uma instrução `nopw` no fim da função | Os bytes são inalcançáveis a partir da entrada |
| Salto indireto através de uma tabela | "jmp rax" e quatro blocos mortos | Endereço da tabela pela relocação do `lea`, contagem de entradas pela verificação de limites, alvos por `.rela.rodata` |
| Switch transformado em tabela de valores | "uma tabela de saltos com uma relocação" | Uma carga `movl` de `.rodata+0x14`, três blocos, nenhuma transferência indireta |
| Chamada com deslocamento zero | `callq 0x113`, a próxima instrução | `R_X86_64_PLT32 grade-0x4` resolve para `0x30` |
| Decodificador adivinha um opcode desconhecido | Um mnemônico que parece certo | `DecodeError` com o endereço, e a varredura registra o byte |
| Instrução maior que 15 bytes | Uma "instrução" muito longa | O cursor lança exceção antes de ler o byte 16 |
| Desvio para o meio de uma instrução | Duas listagens sobrepostas | Um registro de conflito com ambos os endereços |
| Laço relatado como código linear | Nenhum `while` no pseudocódigo | Uma aresta de retorno cujo alvo domina sua origem |
| Oráculo capturado de um compilador diferente | Testes passam em texto obsoleto | O README da fixture nomeia o compilador e o comando exatos |

## Regra operacional

Decodifique contra um oráculo, percorra o fluxo de controle a partir de entradas conhecidas e contabilize cada byte como reivindicado, preenchimento, dado ou inalcançável. Recupere cada alvo indireto a partir de uma relocação ou de uma tabela para a qual você possa apontar. Registre o restante como desconhecido, com o endereço.

## Leitura adicional

- [Intel 64 and IA-32 Architectures Software Developer's Manual, Volume 2, Chapter 2: Instruction Format](https://www.intel.com/content/www/us/en/developer/articles/technical/intel-sdm.html)
- [AMD64 Architecture Programmer's Manual Volume 3, Chapter 1: Instruction Encoding](https://docs.amd.com/v/u/en-US/24594_3.38_APM_Vol3_PUB)
- [System V Application Binary Interface, AMD64 Architecture Processor Supplement, Table 4.9: Relocation Types](https://gitlab.com/x86-psABIs/x86-64-ABI)
- [Schwarz, Debray, Andrews, "Disassembly of Executable Code Revisited" (WCRE 2002)](https://www2.cs.arizona.edu/~debray/Publications/disasm.pdf)
- [Andriesse et al., "An In-Depth Analysis of Disassembly on Full-Scale x86/x64 Binaries" (USENIX Security 2016)](https://www.usenix.org/conference/usenixsecurity16/technical-sessions/presentation/andriesse)
- [Allen, "Control Flow Analysis" (1970)](https://doi.org/10.1145/800028.808479)
- [Cooper, Harvey, Kennedy, "A Simple, Fast Dominance Algorithm" (2001)](https://www.cs.tufts.edu/~nr/cs257/archive/keith-cooper/dom14.pdf)
- [Lengauer, Tarjan, "A fast algorithm for finding dominators in a flowgraph" (1979)](https://doi.org/10.1145/357062.357071)
- [Capstone 6.0.0-Alpha10 release notes](https://github.com/capstone-engine/capstone/releases/tag/6.0.0-Alpha10)
- Código-fonte do rea 6.5.0 na tag `3b79af2` que esta lição descreve: `README.md`, `docs/ghidra-provider.md`, `docs/ghidra-dos.md`, `docs/reverse-engineering-tools.md`, `bridge/ghidra/ReaGhidraBridge.java`, `src/contracts/officialToolContracts.ts`, `src/ghidra/GhidraAnalysisProfile.ts`.
