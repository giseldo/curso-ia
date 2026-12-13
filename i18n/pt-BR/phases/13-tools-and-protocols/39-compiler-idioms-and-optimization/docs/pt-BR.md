# Idiomas de Compilador: O Que a Otimização Faz com Seu Código e Como Ler de Volta

> Um compilador otimizador substitui construções do código-fonte por formatos de instrução mais baratos. Cada formato tem uma derivação, e esta lição constrói o reconhecedor que executa a derivação ao contrário e a verifica contra o código-fonte.

**Tipo:** Construção
**Linguagens:** Python, TypeScript, C, assembly x86-64, assembly AArch64
**Pré-requisitos:** Phase 13 · 33 (disassembly and control flow), Phase 13 · 34 (lifting to pseudocode), Phase 13 · 38 (calling conventions)
**Tempo:** ~150 minutos

## Objetivos de aprendizagem

- Derivar o número mágico e o deslocamento (shift) para divisão por qualquer constante com o limite de Granlund-Montgomery, e recuperar o divisor a partir das constantes que o clang emitiu.
- Nomear as cinco maneiras pelas quais o LLVM reduz um `switch` e ler a contagem de entradas, a localização da tabela e as entradas a partir do objeto.
- Ler um loop vetorizado como lanes, acumuladores, elementos por iteração, máscara de trip-count, redução e loop de resto.
- Reconhecer tail calls, callees inlined, selects sem desvio (branchless) e loops que viraram `memset` ou `memcpy`.
- Relatar cada idioma com suas instruções de evidência e sua forma-fonte decodificada, em x86-64 e em AArch64, de `-O0` até `-O3`.
- Comparar o resultado com o que Ghidra, angr, radare2, rizin e lldb mostram para os mesmos bytes.

## O problema

Você compilou `idioms.c` com `-O2` e perguntou a um agente o que `div7u` faz. O agente leu `imulq $0x24924925, %rax, %rax` e respondeu que a função multiplica por 613566757, faz deslocamento e soma. Cada palavra é verdade. A função calcula `x / 7`.

O mesmo objeto contém um `switch` com sete casos que não tem nenhum salto, um `switch` com cinco casos que é uma tabela de saltos (jump table), um `switch` com dois casos que é um `sete` e um `cmovne`, e um loop sobre `n` inteiros que processa oito inteiros por iteração em dois registradores `xmm` e depois termina o restante em um segundo loop. Em `-O0` o mesmo código-fonte produziu `divl`, tabelas de saltos de sete entradas e um único loop escalar. Em `-O1` o switch de sete casos virou uma tabela de valores e o loop vetorial ainda não existia.

Esses formatos são idiomas. Um compilador emite cada um deles a partir de uma regra que você pode ler no código-fonte dele, e cada um pode ser decodificado de volta para a construção de origem. A decodificação é aritmética, e aritmética pode ser verificada. A Lição 34 provou um deles, a multiplicação por `0x66666667`. Esta lição constrói o reconhecedor para todos eles, executa-o em 18 compilações do nosso próprio código e verifica todos os 373 relatos contra o código-fonte em C.

```figure
re-39-idioms-by-level
```

## Um idioma é um formato com uma derivação

Um idioma é uma sequência de instruções que o compilador emite para uma construção do código-fonte. Três coisas o tornam reconhecível. Ele tem um formato fixo, os operandos carregam constantes que a derivação prevê e o formato difere do que um programador escreveria à mão.

O reconhecedor em `code/main.py` opera sobre o texto de `llvm-objdump -d -r`, que a lição 33 estabeleceu como oráculo para fronteiras de instruções. Ele analisa cada função em instruções com endereço, bytes, mnemônico, operandos e a linha de relocação que a segue. Ele lê o arquivo objeto para duas coisas apenas: os bytes de `.rodata`, onde vivem as tabelas de valores, e as entradas de `.rela.rodata`, onde vivem os alvos das tabelas de saltos antes da linkedição.

Cada detecção é um registro `Idiom` com um `kind`, uma forma-fonte decodificada `source`, uma lista de endereços `evidence`, um dicionário `detail` e uma flag `verified`. A flag vem do código-fonte em C. `parse_source()` lê `idioms.c`, encontra cada função e extrai os divisores após `/` e `%`, os multiplicadores após `*`, os casos de `switch` e seus valores, os operadores `? :`, os loops `for` e os callees. Um idioma de divisão é verificado quando seu divisor está na lista de divisões da função. Uma tabela de consulta (lookup table) é verificada quando suas entradas correspondem aos valores dos casos, a menos de um fator constante. Uma tail call é verificada quando o callee é chamado no código-fonte. O relatório de demonstração termina com uma lista `unverified`, e a suíte de testes afirma que a lista está vazia para todas as 18 compilações.

Decodificar exige nomes. O reconhecedor executa um pequeno avaliador simbólico sobre os blocos básicos de cada função, na ordem da listagem, com os nomes dos parâmetros vindos do código-fonte nos registradores de argumento das convenções System V e AAPCS64 da lição 38. Slots de pilha são rastreados pelo texto do operando para que código `-O0` seja lido através de seus spills. Na entrada de cada bloco os estados dos predecessores são mesclados e, onde diferem, um nome atribuído por um idioma anterior vence sobre uma constante. É assim que `cmovll %edx, %eax` em `digest` é lido de volta como `sum % 10 < 5 ? sum % 10 : 5`: o idioma do loop nomeou o acumulador `sum`, o idioma da divisão nomeou seu quociente `sum / 10` e o idioma do módulo nomeou seu resultado `sum % 10`. O código-fonte escreve `rem > 5 ? 5 : rem`. Ambas as expressões dão o menor entre `rem` e 5, e concordam em `rem == 5`.

## Divisão por uma constante

Granlund e Montgomery, "Division by Invariant Integers using Multiplication" (PLDI 1994), substituem `n / d` por uma multiplicação e um deslocamento. Escolha um deslocamento `s` e um multiplicador `m = ceil(2^s / d)`. Então `floor(n * m / 2^s)` é igual a `floor(n / d)` para todo `n` no intervalo quando o erro `e = m * d - 2^s` é pequeno o suficiente. Para `n` sem sinal de 32 bits o limite é `e <= 2^(s - 32)`. Para `n` com sinal com `|n| < 2^31` o limite é `e <= 2^(s - 31)`, e uma correção de sinal soma 1 quando `n` é negativo, porque o floor arredonda para o lado errado em quocientes negativos.

`magic_numbers(d, bits, signed)` em `main.py` busca `s` de 32 para cima e retorna o primeiro par que satisfaz o limite. Essa busca reproduz toda constante que o clang emitiu nas fixtures.

### 10 sem sinal à mão

`2^35 / 10 = 3435973836.8`. O teto é `3435973837 = 0xCCCCCCCD`. O erro é `0xCCCCCCCD * 10 - 2^35 = 2`, e o limite em `s = 35` é `2^3 = 8`. Em `s = 34` o erro seria 6 contra um limite de 4, portanto 35 é o menor deslocamento. Confira com `n = 123`: `123 * 3435973837 = 422624781951`, e `422624781951 >> 35 = 12`.

O clang emite exatamente isso para `div10u` em `-O2` no x86-64:

```text
       0: 89 f9                        	movl	%edi, %ecx
       2: b8 cd cc cc cc               	movl	$0xcccccccd, %eax
       7: 48 0f af c1                  	imulq	%rcx, %rax
       b: 48 c1 e8 23                  	shrq	$0x23, %rax
```

`0x23` é 35. O `movl %edi, %ecx` faz zero-extend do argumento de 32 bits para um registrador de 64 bits, que é a forma sem sinal. O reconhecedor lê o multiplicador do `movl $imm` que alimenta o `imulq` de dois operandos, lê o deslocamento e chama `divisor_from_magic(0xCCCCCCCD, 35)`. Essa função testa `2^35 // m = 10` e 11, e aceita 10 porque `magic_numbers(10)` devolve o mesmo multiplicador e deslocamento.

Em AArch64 a mesma função é `mov w8, #0xcccd; movk w8, #0xcccc, lsl #16; umull x8, w0, w8; lsr x0, x8, #35`. A constante chega em duas metades de 16 bits, a multiplicação é `umull` e o deslocamento é escrito em decimal. O reconhecedor monta as metades e relata o mesmo divisor.

### 7 sem sinal à mão, com a correção por soma

`2^35 / 7 = 4908534052.57`. O teto é `4908534053 = 0x124924925`, que precisa de 33 bits. O erro é 3 contra um limite de 8, portanto o deslocamento é 35, e nenhum deslocamento menor funciona. Uma multiplicação de 32 bits não comporta o multiplicador, então o compilador multiplica pelos 32 bits inferiores `0x24924925` e soma o dividendo de volta em uma sequência fixa:

```text
      32: 48 69 c0 25 49 92 24         	imulq	$0x24924925, %rax, %rax
      39: 48 c1 e8 20                  	shrq	$0x20, %rax
      3d: 29 c7                        	subl	%eax, %edi
      3f: d1 ef                        	shrl	%edi
      41: 01 f8                        	addl	%edi, %eax
      43: c1 e8 02                     	shrl	$0x2, %eax
```

Leia como `t = (n * 0x24924925) >> 32`, depois `q = (((n - t) >> 1) + t) >> 2`. O deslocamento total é `32 + 1 + 2 = 35`. Com `n = 100`: `t = 14`, `(100 - 14) >> 1 = 43`, `43 + 14 = 57`, `57 >> 2 = 14`. O reconhecedor detecta a cauda `sub`, `shr`, `add`, `shr` após um deslocamento de 32 bits, soma `2^32` de volta ao multiplicador e recupera 7. `evaluate_division()` executa exatamente essa sequência e o teste a compara com `n // 7` nos valores de borda de 32 bits. A forma AArch64 é `sub w9, w0, w8; add w8, w8, w9, lsr #1; lsr w0, w8, #2`, uma instrução mais curta porque a soma deslocada é uma única instrução.

### 3 com sinal à mão

`2^32 / 3 = 1431655765.33`, teto `1431655766 = 0x55555556`, erro 2, e o limite com sinal em `s = 32` é `2^1 = 2`. O limite vale sem folga, portanto o deslocamento é 32 e o clang usa `shrq $0x20`. Com `n = -7`: o produto é `-10021590362`, o deslocamento aritmético por 32 dá `-3`, o bit de sinal está ligado, então a correção soma 1 e o resultado é `-2`, que é `-7 / 3` em C. As fixtures com sinal `div10s` e `div3s` carregam ambas a correção como `shrq $0x3f` em uma cópia do produto seguida de `addl`.

### O que as constantes não são

O multiplicador sozinho não nomeia nenhum divisor. `0x66666667` com deslocamento 34 é 10. O mesmo multiplicador com deslocamento 33 é 5, como mostrou a lição 34. O reconhecedor, portanto, sempre pareia o multiplicador com o deslocamento total, e o campo `clangMatchesAlgorithm` registra que o par é o que a busca produz. Potências de dois nunca usam a multiplicação. `magic_numbers()` as recusa, porque o compilador emite um deslocamento com viés de sinal em vez disso, e `mod8s` na próxima seção mostra esse formato.

### O idioma pertence ao seletor de instruções

Em `-O0`, `div10u` é `movl $0xa, %ecx; xorl %edx, %edx; divl %ecx`. `div10s` é `cltd; idivl %ecx`. No mesmo objeto, `digest` divide a soma do loop por 10 com `imulq $0x66666667`. Uma única flag explica a diferença. A fixture `idioms-x86_64-nofastisel-O0.o` foi compilada com `-O0 -mllvm -fast-isel=false`, e nela toda divisão é a multiplicação, incluindo `div10u` com `movl $0xcccccccd, %ecx; imulq %rcx, %rax; shrq $0x23`. A divisão em hardware é a escolha do seletor rápido de instruções em `-O0`. A multiplicação é o lowering do SelectionDAG, que é o que `UnsignedDivisionByConstantInfo` e `SignedDivisionByConstantInfo` do LLVM produzem. O bloco de `digest` que contém a divisão também contém um `switch`, e esse bloco foi para o SelectionDAG. O reconhecedor relata ambas as formas, `hardware idivl` e `magic multiply`, e a figura mostra a função mista de `-O0`.

## Módulo segue o quociente

`x % d` é `x - (x / d) * d`. O compilador calcula o quociente com o idioma acima, multiplica de volta e subtrai. Em x86-64 a multiplicação de volta por 10 é `addl %ecx, %ecx; leal (%rcx,%rcx,4), %ecx`, que é `2 * q * 5`. Em AArch64 é uma única instrução, `msub w0, w8, w9, w0`, que calcula `w0 - w8 * w9` com `w9 = 10`. O reconhecedor segue o registrador do quociente através de cópias, rastreia o fator acumulado por `add`, `lea`, `shl` e `imul` e aceita um `sub` quando o fator é igual ao divisor.

Quando o mesmo quociente também alimenta outra expressão, ambos os idiomas permanecem no relatório. Em `-O1` o compilador calcula `sum / 10` uma vez em `digest` e o usa para o índice do `switch` e para o módulo. Em x86-64 ele até combina o quociente duas vezes, `leal (%rax,%rsi), %edi` para o módulo e `addl %esi, %eax` para o switch. O reconhecedor relata uma divisão e um módulo e marca o quociente como compartilhado. Um relatório que perdesse a divisão aqui tornaria o índice do `switch` ilegível.

Módulo com sinal por uma potência de dois tem seu próprio formato, porque o quociente nunca é calculado:

```text
      92: 8d 48 07                     	leal	0x7(%rax), %ecx
      95: 85 ff                        	testl	%edi, %edi
      97: 0f 49 cf                     	cmovnsl	%edi, %ecx
      9a: 83 e1 f8                     	andl	$-0x8, %ecx
      9d: 29 c8                        	subl	%ecx, %eax
```

Para um `x` negativo o código aplica viés de 7 antes de mascarar, de modo que o truncamento arredonda em direção a zero como C exige. O valor mascarado é `x` arredondado para um múltiplo de 8, e a subtração deixa `x % 8`. AArch64 faz isso com `negs w8, w0; and w9, w0, #0x7; and w8, w8, #0x7; csneg w0, w9, w8, mi`: mascara tanto `x` quanto `-x`, depois escolhe e nega conforme o sinal. O Ghidra nomeia sua regra para isso `RuleSignMod2nOpt`, com o resumo "Convert INT_SREM forms: `(V + (sign >> (64-n)) & (2^n-1)) - (sign >> (64-n)) => V s% 2^n`".

Em `-O0` o AArch64 escreve módulo como `sdiv w9, w8, w10; mul w9, w9, w10; subs w0, w8, w9`. O reconhecedor aceita essa forma também e relata `hardware sdiv + mul + subs`.

## Cinco maneiras de reduzir um switch

O LLVM decide o formato de um `switch` em dois lugares. `SimplifyCFG::simplifySwitchLookup` roda em `-O1` e acima e transforma um switch cujos casos todos produzem constantes em uma tabela de valores, quando há pelo menos três casos e o alvo consegue construir tabelas de consulta. Seus tipos de tabela são `SingleValueKind`, `LinearMapKind`, `BitMapKind` e `ArrayKind`. O pipeline `-O0` nunca executa esse passo. Os switches restantes chegam a `SwitchLowering::findJumpTables` na seleção de instruções, que constrói uma tabela de saltos quando o cluster tem pelo menos `min-jump-table-entries` entradas, 4 por padrão, e é denso o suficiente: `NumCases * 100 >= Range * MinDensity` com `jump-table-density` 10 para funções normais e 40 sob `-Os`. O que sobra vira uma busca binária sobre as constantes dos casos, com `splitWorkItem` escolhendo o pivô. As fixtures guardam uma função para cada resultado.

| Função | Código-fonte | `-O0` x86-64 | `-O2` x86-64 | `-O2` AArch64 |
|---|---|---|---|---|
| `linear_switch` | casos 0 a 6 retornam 10 a 70 | jump table, 7 entradas | mapa linear `10*k + 10`, padrão -1 | `madd` e `csinv` |
| `table_switch` | casos 0 a 6 retornam 10 a 60 depois 71 | jump table, 7 entradas | tabela de consulta em `.rodata+0x28` | tabela de consulta em `.rodata+0x0` |
| `call_switch` | casos 0 a 4 chamam um de cinco ponteiros | jump table, 5 entradas | jump table, 5 entradas | árvore de comparação, pivô 1 |
| `sparse_switch` | casos 1, 100, 10000, 1000000, 100000000 | cadeia de comparações | árvore de comparação, pivô 9999 | árvore de comparação, pivô 9999 |
| `two_cases` | casos 3 e 4 retornam 7 e 9 | cadeia de comparações | cadeia de selects `k != 3 ? (k == 4)*9 : 7` | dois `csel` |

### A tabela de consulta, lida do objeto

`table_switch` em `-O2`:

```text
      d0: b8 ff ff ff ff               	movl	$0xffffffff, %eax
      d5: 83 ff 06                     	cmpl	$0x6, %edi
      d8: 77 0c                        	ja	0xe6 <table_switch+0x16>
      da: 89 f8                        	movl	%edi, %eax
      dc: 48 8d 0d 00 00 00 00         	leaq	(%rip), %rcx
		00000000000000df:  R_X86_64_PC32	.rodata+0x24
      e3: 8b 04 81                     	movl	(%rcx,%rax,4), %eax
      e6: c3                           	retq
```

A verificação de limites `cmpl $6; ja` significa 7 entradas válidas. O addend da relocação `0x24` mais os 4 bytes do campo relativo a RIP coloca a tabela em `.rodata+0x28`, a regra que a lição 33 derivou. Os bytes ali são `0a 00 00 00 14 00 00 00 ...`, então as entradas são `[10, 20, 30, 40, 50, 60, 71]`, e são iguais aos valores dos casos no código-fonte. O assembler nomeou essa tabela `.Lswitch.table.table_switch` no arquivo `.s`, com um comentário `@switch.table.table_switch`. No objeto permanecem apenas a relocação e os bytes. Não há nenhum salto, portanto o grafo de fluxo de controle tem três blocos.

A forma AArch64 monta o endereço da tabela com `adrp x8` e `add x8, x8, #0x0`, cada um carregando sua própria relocação para `.rodata`, e carrega com `ldr w0, [x8, w0, uxtw #2]`. O reconhecedor lê o addend a partir da relocação de `add`.

### O mapa linear, sem tabela nenhuma

`linear_switch` retorna `10 * (k + 1)` para `k` de 0 a 6. `simplifySwitchLookup` detecta a relação afim e emite aritmética:

```text
      b0: 83 ff 07                     	cmpl	$0x7, %edi
      b3: 8d 04 bf                     	leal	(%rdi,%rdi,4), %eax
      b6: 8d 4c 00 0a                  	leal	0xa(%rax,%rax), %ecx
      ba: b8 ff ff ff ff               	movl	$0xffffffff, %eax
      bf: 0f 42 c1                     	cmovbl	%ecx, %eax
```

O avaliador lê `leal (%rdi,%rdi,4)` como `5*k`, `leal 0xa(%rax,%rax)` como `10*k + 10` e o `cmovb` após `cmpl $7` como `k < 7 ? 10*k + 10 : -1`. O reconhecedor então verifica a fórmula contra cada caso do código-fonte e marca o idioma como verificado. O AArch64 alcança a mesma expressão com `madd w8, w0, w8, w9` e `csinv w0, w8, wzr, lo`, onde `csinv` com `wzr` produz `-1` no caminho padrão.

### A tabela de saltos, lida das relocações

`call_switch` em `-O2` é o formato que a lição 33 recuperou em `grade` em `-O0`: `cmpl $4; ja`, um `leaq` para `.rodata-0x4`, um `movslq` de uma entrada de 4 bytes, `addq` e `jmpq *%rax`. As cinco entradas são relocações em `.rela.rodata`, e `target = addend - 4k` dá `0x10c, 0x107, 0x10e, 0x110, 0x109`, cinco blocos distintos em que cada um faz tail-jump através de um ponteiro de função. A fixture `dispatch` escala isso para 16 casos: 16 entradas de relocação em x86-64 e, em AArch64, uma tabela comprimida de 16 bytes individuais lidos com `ldrb w11, [x9, x8]`, escalados por 4 com `add x10, x10, x11, lsl #2` e baseados em um `adr` do primeiro bloco de caso. O reconhecedor decodifica `[0x24, 0x74, 0x54, ...]` da tabela de bytes e relata `compressed: true`.

### O mesmo switch em quatro níveis

`digest` contém um switch sobre `sum / 10` com casos 6 a 10 e valores 1, 2, 4, 8, 8, e depois multiplica o resultado por 16. Em x86-64 ele é uma tabela de saltos em `-O0`, uma tabela de consulta em `-O1` com entradas `[16, 32, 64, 128, 128]` e uma tabela de saltos novamente em `-O2` e `-O3` cujos quatro blocos de caso armazenam `0x10`, `0x20`, `0x40`, `0x80`. De `-O1` em diante a multiplicação por 16 moveu-se para dentro dos casos. Em `-O0` os casos armazenam 1, 2, 4 e 8, e a multiplicação permanece após o switch. Para a tabela de consulta em `-O1` o reconhecedor compara as entradas com os valores do código-fonte, encontra uma razão constante e relata `foldedFactor: 16`. Em AArch64 a forma `-O2` é uma árvore de comparação com um pivô em 8, testes de igualdade para 6, 7 e 8, e um teste de intervalo `sub w9, w9, #9; cmp w9, #2; b.hs` que cobre os casos 9 e 10 em duas instruções. O reconhecedor relata `rangeTests: [[9, 10]]`.

Duas flags movem essas fronteiras. `-fno-jump-tables` transforma `table_switch`, `call_switch` e o switch de `digest` em árvores de comparação em x86-64, com pivôs 2 e 4 para a função de sete casos. Em AArch64, `-mllvm -min-jump-table-entries=4` deixa `call_switch` como uma árvore de comparação, portanto nesse alvo a contagem de entradas não foi o fator decisivo para um switch de cinco casos com chamadas indiretas. A fixture `idioms-arm64-jt4-O2.o` registra essa execução.

O GCC coloca ambas as decisões em `tree-switch-conversion.cc`, com as classes `jump_table_cluster`, `bit_test_cluster`, `switch_decision_tree` e `switch_conversion`. Seu `-ftree-switch-conversion` fica ligado em `-O2`, `-fjump-tables` e `-fbit-tests` em `-O1`, e o limiar da tabela de saltos vem de `case-values-threshold`, cujo padrão é o valor da máquina. Não há GCC instalado nesta máquina, portanto esses nomes vêm do código-fonte e do manual do GCC, e o Compiler Explorer é onde você os verifica.

## Loops: vetorizados, desenrolados ou substituídos

O vetorizador de loops do LLVM fica ligado em `-O2`, `-O3` e `-Os`, e desligado em `-O0` e `-O1`, uma regra que remonta ao LLVM 3.4 em janeiro de 2014. `sum_n` em `-O2` mostra cada parte do formato:

```text
     1f6: 83 fe 07                     	cmpl	$0x7, %esi
     1f9: 77 09                        	ja	0x204 <sum_n+0x14>
     206: 81 e2 f8 ff ff 7f            	andl	$0x7ffffff8, %edx
     230: f3 0f 6f 14 37               	movdqu	(%rdi,%rsi), %xmm2
     235: 66 0f fe c2                  	paddd	%xmm2, %xmm0
     239: f3 0f 6f 54 37 10            	movdqu	0x10(%rdi,%rsi), %xmm2
     23f: 66 0f fe ca                  	paddd	%xmm2, %xmm1
     243: 48 83 c6 20                  	addq	$0x20, %rsi
     24a: 75 e4                        	jne	0x230 <sum_n+0x40>
     24c: 66 0f fe c8                  	paddd	%xmm0, %xmm1
     250: 66 0f 70 c1 ee               	pshufd	$0xee, %xmm1, %xmm0
     262: 66 0f 7e c8                  	movd	%xmm1, %eax
     270: 03 04 97                     	addl	(%rdi,%rdx,4), %eax
     279: 75 f5                        	jne	0x270 <sum_n+0x80>
```

A guarda `cmpl $7; ja` envia contagens abaixo de 8 para o loop escalar. A máscara `andl $0x7ffffff8` arredonda a contagem para baixo até um múltiplo de 8. O corpo carrega 32 bytes por iteração em dois acumuladores `xmm`, quatro lanes de 32 bits cada, portanto o fator de vetorização é 4 e o fator de intercalação (interleave) é 2. Após o loop, `paddd`, dois `pshufd`, mais dois `paddd` e `movd` reduzem as oito lanes a um inteiro. O loop em `0x270` é o resto escalar para os últimos 0 a 7 elementos. O reconhecedor encontra o loop pela sua aresta de retorno (back edge), vê os registradores SIMD, lê a contagem de lanes em `paddd`, conta acumuladores distintos, divide o passo `0x20` por 4 e relata `4 lanes x 2 accumulators = 8 elements per iteration`, com a máscara, a guarda, a redução e o loop de resto como campos. O AArch64 faz o mesmo com `ldp q2, q3`, dois `add v.4s`, `addv s0, v0.4s` e `fmov w8, s0`.

Uma contagem fixa de iterações remove o loop. `sum4` é um `movdqu`, a redução e `movd`, sem nenhuma aresta de retorno. `poly8` não pode vetorizar, porque cada iteração depende do acumulador anterior, então o compilador o desenrola oito vezes: oito loads nos deslocamentos 0 até `0x1c` a partir de `%rdi`, cada um seguido por um deslocamento de 5 e uma subtração que calculam `acc * 31`. O reconhecedor conta os loads em deslocamentos consecutivos a partir de uma mesma base e relata `loop unrolled by 8, no back edge`. Em AArch64 os mesmos loads chegam como quatro pares `ldp`.

Desligue o vetorizador com `-fno-vectorize -fno-slp-vectorize` e `sum_n` vira um loop escalar desenrolado por 8, com oito `addl k(%rdi,%rdx,4), %eax` e `addq $8`, mais um loop de resto. `sum4` vira quatro somas. O reconhecedor relata `unrolled loop` com `copies: 8` e `indexStep: 8` para o primeiro e `copies: 4` para o segundo.

A Lição 33 encontrou duas arestas de retorno em `total` em `-O2` e as chamou de dois loops. Esta lição as nomeia: um corpo vetorial e um resto escalar do mesmo loop do código-fonte. Uma aresta de retorno só é um loop quando seu alvo consegue alcançá-la novamente. `is_loop()` verifica isso, porque `digest` em AArch64 contém desvios para trás para um bloco padrão compartilhado que não são loops, e a primeira versão do reconhecedor os contou como loops vetoriais.

### Loops que viram chamadas de biblioteca

`LoopIdiomRecognize` transforma um loop que grava zero em cada byte em uma chamada a `memset`, a partir de `-O1`. `fill` em `-O2` é `testl %esi, %esi; jle; movl %esi, %edx; xorl %esi, %esi; jmp memset@PLT`. A chamada é um salto de cauda (tail jump) com a relocação `R_X86_64_PLT32 memset-0x4`, e o `retq` da função fica apenas no caminho vazio. O reconhecedor relata `store loop recognized as memset(...)` e o verifica contra o loop do código-fonte, porque o código-fonte nunca nomeia `memset`.

`copy16` chama `memcpy` com constante 16, e o backend x86 a expande inline como `movups (%rsi), %xmm0; movups %xmm0, (%rdi)`, dentro de seu limite de 8 stores por `memcpy`. Em `-O0` a mesma chamada são dois pares `movq` de 8 bytes. Com `-fno-builtin` a chamada permanece uma chamada, `jmp memcpy@PLT` com `movl $0x10, %edx`, e `fill` mantém seu loop, que o vetorizador então transforma em um loop de dois stores `movups` de 16 bytes por iteração. O reconhecedor relata `vectorized store loop: 2 x 16-byte stores = 32 bytes per iteration` para essa compilação.

## Chamadas que desaparecem ou viram saltos

`tail_caller` retorna `tail_target(x + 1)`. Em `-O0` é `addl $0x1, %edi; callq tail_target@PLT; addq $0x10, %rsp; popq %rbp; retq`. Em `-O2` é `incl %edi; jmp tail_target@PLT` e nada mais. O frame do chamador sumiu e o callee retorna para o chamador do chamador. Em AArch64 o salto é `b tail_target` com `R_AARCH64_JUMP26`. O reconhecedor trata um `jmp` ou `b` que carrega uma relocação de chamada como uma tail call. A descida recursiva da lição 33 deve tratá-lo como uma saída de função, porque o alvo fica fora da função.

`twice_sum` chama `leaf_add`. Em `-O0` a chamada está lá, `callq leaf_add@PLT`. A partir de `-O1` o corpo de `leaf_add`, `leal (%rdi,%rsi), %eax`, aparece dentro de `twice_sum` e nenhuma chamada permanece. Em `-O0` o clang marca toda função como `optnone` e `noinline` e executa apenas o always-inliner. O reconhecedor sabe pelo código-fonte que `twice_sum` chama `leaf_add`, não encontra nenhuma chamada ou tail jump para ela e então procura o formato do corpo do callee no chamador: o mnemônico e os operandos de origem sem o destino, de modo que `add w8, w1, w0` no chamador AArch64 casa com `add w0, w1, w0` no callee. Uma correspondência é a evidência.

`dispatch` combina ambos: uma tabela de saltos de 16 entradas em que cada caso é `movl %esi, %edi; jmp fN@PLT`. O reconhecedor relata um switch e 16 tail calls, todas verificadas contra as 16 chamadas no código-fonte.

## Desvios que viraram movimentações de dados

`clamp_max` é `movl %esi, %eax; cmpl %esi, %edi; cmovgl %edi, %eax`. O avaliador nomeia `%edi` como `a` e `%esi` como `b`, registra a comparação e lê o `cmovg` como `a > b ? a : b`, que é o texto do código-fonte. `abs_int` é `movl %edi, %eax; negl %eax; cmovsl %edi, %eax` e é lido como `-x < 0 ? x : -x`; o AArch64 escreve como `cmp w0, #0; cneg w0, w0, mi` e é lido como `x < 0 ? -x : x`. `is_pos` é `xorl %eax, %eax; testl %edi, %edi; setg %al`, que é lido como `(x > 0)`. Estes são `-fif-conversion` na terminologia do GCC e seleção de `cmov` na do LLVM. O passo `X86CmovConversion` do LLVM pode transformar um `cmov` de volta em desvios quando julgar isso lucrativo, razão pela qual o mesmo código-fonte pode exibir qualquer um dos formatos dentro de um loop.

Em `-O0` nada disso existe. `clamp_max` é uma comparação, um `jle`, dois stores no mesmo slot e um load. O reconhecedor não relata nada para ela em `-O0` e relata `branchless select` a partir de `-O1`, o que é um dos fatos que a figura torna visível.

`mul9` é um único `leal (%rdi,%rdi,8), %eax`, e o reconhecedor relata `strength reduction` com `x * 9`, porque o código-fonte multiplica por 9. Ele só faz isso quando o código-fonte tem o fator; um `lea` que escala um índice de tabela não é uma multiplicação.

## Dois recursos de hardening que parecem idiomas

O protetor de pilha (stack protector) é um recurso do compilador, e deixa um formato que um agente de outra forma lerá como lógica do programa. `canary.c` compilado com `-fstack-protector-strong` para x86-64 Linux dá:

```text
       7: 64 48 8b 04 25 28 00 00 00   	movq	%fs:0x28, %rax
      10: 48 89 44 24 40               	movq	%rax, 0x40(%rsp)
      26: 64 48 8b 0c 25 28 00 00 00   	movq	%fs:0x28, %rcx
      2f: 48 3b 4c 24 40               	cmpq	0x40(%rsp), %rcx
      34: 75 05                        	jne	0x3b <with_canary+0x3b>
      3b: e8 00 00 00 00               	callq	0x40 <plain_leaf>
		000000000000003c:  R_X86_64_PLT32	__stack_chk_fail-0x4
```

`%fs:0x28` é `stack_guard` em `tcbhead_t` da glibc, no deslocamento de byte 40, e `getIRStackGuard` do LLVM nomeia esse slot para glibc, bionic e Fuchsia. O prólogo copia a guarda acima do buffer, o epílogo compara e o caminho de falha chama `__stack_chk_fail`. Em AArch64 Linux a guarda vem da global `__stack_chk_guard` através da GOT com `adrp` e `ldr`, e a falha é `bl __stack_chk_fail`. O reconhecedor relata a origem da guarda, o slot, a comparação e a chamada de falha. `plain_leaf`, que não tem array, não tem canário sob `strong`, que protege funções com arrays, `alloca` ou variáveis locais com endereço obtido. As notas de pesquisa também registram a forma do MSVC sob `/GS`, um cookie misturado com `%rsp` e verificado por `__security_check_cookie`; não existe linker MSVC nesta máquina, portanto esse formato é descrito apenas a partir da saída assembly do compilador.

`-fcf-protection=full` coloca `endbr64`, bytes `f3 0f 1e fa`, como a primeira instrução de toda função. É uma landing pad para desvios indiretos em processadores com imposição de fluxo de controle (CET), e executa como um `nop` em outros lugares. Os padrões de início de função x86-64 do Ghidra incluem as variantes prefixadas por `endbr64` de `push rbp; mov rbp, rsp` por esse motivo. O reconhecedor relata isso como `cet landing pad`, para que uma função que começa com quatro bytes incomuns não seja confundida com dados.

## O que os descompiladores dobram (fold)

Todo descompilador da lição 37 executa algumas dessas derivações como regras de reescrita. O descompilador do Ghidra as nomeia em `ruleaction.cc`. `RuleDivOpt` é "Convert INT_MULT and shift forms into INT_DIV or INT_SDIV", com as formas `sub( (zext(V)*c), d) >> e => V / (2^n/(c-1)) where n = d*8 + e` e a variante com sinal com `sext` e `s>>`. `RuleModOpt` é "Simplify expressions that optimize INT_REM and INT_SREM". `RuleDivTermAdd` trata a correção por soma, `RuleSignDiv2` transforma `(V + -1*(V s>> 31)) s>> 1` em `V s/ 2`, e `RulePositiveDiv` transforma uma divisão com sinal de valores com bits de sinal limpos na versão sem sinal. A Lição 37 capturou o Ghidra 12.1.4 em `grade` da lição 33 em `-O1`, e a saída lê `uVar2 = param_1 / 10 - 6;`. A divisão foi dobrada (folded).

A entrada para essas regras é visível sem Java. O pypcode 4.0.1 do venv faz lifting com a mesma especificação SLEIGH que o Ghidra usa, e `code/fixtures/idioms-x86_64-O2.lifts.json` contém o P-code bruto para `div10s`: 112 entradas para sete instruções, das quais 7 são os marcadores `IMARK` que abrem cada instrução, entre elas `RAX = RAX * unique[95a00:8]` após `unique[95a00:8] = sext(0x66666667)`, `RCX = RCX >> unique[d1a00:4]` e `RAX = RAX s>> unique[c5c00:4]`. O `shrq` carrega 41 operações e o `sarq` carrega 40, e a maioria delas calcula as flags. `RuleDivOpt` casa a multiplicação e os dois deslocamentos nesse fluxo, e a eliminação de código morto remove as flags que nada lê.

O angr 10.0.3 rodou no nosso objeto `-O2`, e `idioms-x86_64-O2.angr.json` guarda sua saída de descompilador para 20 funções. Ele dobra a forma sem sinal: `div10u` é `return a0 / 10;`. Ele não dobra a forma com sinal: `div10s` é `v1 = a0 * 1717986919; return ((long long)(v1) >> 0x22) + (v1 >> 63);` e `mod10s` é `a0 - (...) * 2 * 5`. Para `div7u` ele imprime `(a0 / 7 + ((a0 * 6 / 7 & 0xffffffff) >> 1 & 0xffffffff) & 0xffffffff) >> 2`, onde os termos da correção sobrevivem como aritmética. Ele dobra `mul9` para `a0 * 9`, `linear_switch` para `(a0 < 7 ? a0 * 10 + 10 : 0xffffffff)`, `clamp_max` para `((int)a1 < (int)a0 ? a0 : a1)`, `is_pos` para `a0 > 0` e `fill` para `return memset(a0, 0, a1);`. Ele imprime `table_switch` como um load `*(int *)(4 * a0 + 4195400)` sem os valores, `sum_n` com intrínsecos `_mm_add_epi32` e `_mm_shuffle_epi32`, e `tail_caller` como `tail_target(); return;` com o argumento perdido. Em `digest` a tabela de saltos vira `goto *((void *)(...))` com a aritmética da tabela escrita por extenso.

radare2 6.2.4 e rizin 0.9.1, compilados do código-fonte para o cache de pesquisa, foram executados no mesmo objeto. O `pdc` do radare2 imprime `div10s` como `rax = rax * 0x66666667; rcx >>>= 0x3f; rax >>= 0x22; eax += ecx`, pseudo-C em nível de registrador sem dobramento, e `table_switch` como `eax = dword [rcx + rax*4]` com um comentário `RELOC 32 .rodata` no `lea`. O rizin não tem descompilador embutido; seu `aoi` imprime o RzIL do `imul` como um produto de 128 bits. O lldb-1703.0.236.21 carrega o objeto ELF e seu `disassemble -n div10s` imprime as mesmas sete instruções que o `llvm-objdump`, porque ambos usam o disassembler do LLVM. O Capstone 5.0.7 decodifica os mesmos bytes e relata grupos como `ret` e `mode64`; ele é um decodificador, e um idioma nunca está na saída de um decodificador. IDA Pro e Binary Ninja não foram executados aqui. Suas documentações descrevem os estágios em que essa reescrita acontece, otimização de microcode e os passes de MLIL para HLIL, e esta lição não faz nenhuma afirmação sobre quais idiomas eles dobram.

O Compiler Explorer é a ferramenta para a direção direta. Cole `idioms.c`, escolha uma entrada de compilador como "x86-64 clang 18.1.0" ou "ARM64 GCC 14.2.0" e defina as flags. O serviço lista cerca de 1.050 entradas de compiladores C e tem uma API: `GET /api/compilers/c` retorna os identificadores e `POST /api/compiler/<id>/compile` retorna o assembly como JSON. O artigo de Matt Godbolt de 2019 na ACM Queue percorre os idiomas de divisão, contagem de população, condicional encadeada e somatório com essa ferramenta. Use-o para saída do GCC, que esta máquina não consegue produzir, e compare os limiares de tabela de saltos do GCC e os padrões de vetorização em `-O2` a partir do GCC 12 com a saída do clang nas fixtures.

## Construa na prática

Execute a demo:

```bash
cd phases/13-tools-and-protocols/39-compiler-idioms-and-optimization
python3 code/main.py
npx tsx code/main.ts
```

A saída é um único relatório JSON. Para cada uma das 18 compilações ele lista cada função e seus idiomas, com tipo (`kind`), forma-fonte (`source`), endereços de evidência (`evidence`), verificação e os campos de detalhe. Ele termina com uma matriz de tipos por compilação, a comparação de `-O2` versus `-O3` para ambas as arquiteturas e a lista `unverified`.

Formato esperado:

```json
{
  "builds": {
    "idioms-x86_64-O2": {
      "arch": "x86_64", "level": "O2", "flags": "x86_64",
      "functions": {
        "div7u": [{"kind": "division", "source": "x / 7", "evidence": ["0x30", "0x32", "0x39", "0x3d", "0x3f", "0x41", "0x43"], "verified": true, "form": "magic multiply with add fix-up", "magic": "0x24924925", "effectiveMagic": "0x124924925", "shift": 35, "...": "..."}],
        "table_switch": [{"kind": "switch", "source": "switch (k) as lookup table", "table": ".rodata+0x28", "entries": 7, "values": [10, 20, 30, 40, 50, 60, 71], "...": "..."}],
        "sum_n": [{"kind": "vector loop", "lanes": 4, "accumulators": 2, "elementsPerIteration": 8, "...": "..."}]
      }
    }
  },
  "kindMatrix": {"idioms-x86_64-O2": {"division": 5, "modulo": 3, "switch": 6, "vector loop": 3, "...": "..."}},
  "sameCodeAtO2AndO3": {"x86_64": {"identical": true}, "arm64": {"identical": false, "differences": ["..."]}},
  "unverified": []
}
```

Leia `code/main.py` nesta ordem:

1. `parse_listing()` transforma o texto de `llvm-objdump -d -r` em funções, instruções e relocações anexadas para ambas as arquiteturas.
2. `ElfFile` lê seções, símbolos e entradas `.rela.*`, e `words()` lê entradas de tabela.
3. `magic_numbers()`, `divisor_from_magic()` e `evaluate_division()` são a derivação de Granlund-Montgomery para frente, para trás e como sequência de instruções.
4. `parse_source()` extrai do arquivo C as construções de que a verificação precisa.
5. `Evaluator` é o passo simbólico bloco a bloco que nomeia registradores e slots de pilha.
6. `find_divisions()` e `find_modulos()` casam as formas de multiplicação, deslocamento, correção, multiplicação de volta e potência de dois.
7. `find_switches()` classifica tabelas de saltos, tabelas de consulta, mapas lineares, cadeias de select, árvores de comparação e cadeias de comparação.
8. `find_vector_loops()`, `find_unrolled_loops()`, `find_tail_calls()`, `find_inlined_calls()`, `find_selects()`, `find_memory_builtins()`, `find_stack_protector()`, `find_cet()` e `find_strength_reduction()` cobrem o restante.
9. `analyze_function()` executa-os em ordem, alimentando o nome do resultado de cada idioma no próximo passo do avaliador.

Existem mais três comandos. `python3 code/main.py scan FILE.objdump.txt [FUNCTION]` executa o reconhecedor em uma listagem, com o objeto e o arquivo C correspondente encontrados ao lado dela. `python3 code/main.py magic DIVISOR [signed]` imprime o multiplicador, o deslocamento, o erro e se a identidade vale nos valores de borda. `python3 code/main.py figure-data` imprime os dados que a figura incorpora.

## Use na prática

Use o reconhecedor nesta ordem em um novo objeto que você compilou.

1. Capture `llvm-objdump -d -r` do objeto e mantenha o comando exato do compilador ao lado dele. O reconhecedor lê a arquitetura a partir do cabeçalho da listagem.
2. Execute `scan` na listagem e leia primeiro as entradas `unverified`. Cada uma é ou uma construção que o parser do código-fonte não viu, ou um formato que o reconhecedor leu errado, e ambos merecem uma olhada nos endereços de evidência.
3. Para cada divisão, leia o campo `algorithm`. Quando `clangMatchesAlgorithm` é verdadeiro, o compilador escolheu o menor deslocamento válido. Quando é falso, o compilador teve um motivo que você ainda não sabe; anote as constantes.
4. Para cada switch, compare `lowering` entre os níveis que você compilou. Uma tabela que vira árvore, ou uma árvore que vira tabela, marca um limiar que você pode nomear a partir do código-fonte do LLVM.
5. Para cada loop, leia `elementsPerIteration` e `scalarRemainderLoop`, depois confirme que as duas arestas de retorno que a lição 33 relata são um único loop do código-fonte.
6. Execute um descompilador no mesmo objeto, cite o texto dele ao lado de cada idioma e registre quais ele dobrou. Esse registro é a linha de base para a lição 45.

## Laboratório interativo

### Lab A: derive um número mágico, depois encontre-o

A partir do diretório `code`, abra o Python:

```bash
cd phases/13-tools-and-protocols/39-compiler-idioms-and-optimization/code
python3 -q
```

Execute:

```python
from main import *
magic_numbers(10), magic_numbers(10, signed=True)
magic_numbers(7), magic_numbers(7, signed=True)
divisor_from_magic(0x66666667, 34, signed=True), divisor_from_magic(0x66666667, 33, signed=True)
```

Calcule `ceil(2^35 / 10)` no papel antes da primeira chamada. Em seguida adicione uma função `unsigned div13(unsigned x) { return x / 13; }` a uma cópia de `idioms.c`, compile-a em `-O2` com o comando em `build_fixtures.sh` e compare a constante na listagem com `magic_numbers(13)`.

### Lab B: a tabela e a árvore

```python
listing = load_listing("idioms-x86_64-O2.objdump.txt")
elf = load_elf("idioms-x86_64-O2.o")
sources = load_source("idioms.c")
[i.to_dict() for i in analyze_function(listing, "table_switch", elf, sources)]
[i.to_dict() for i in analyze_function(listing, "sparse_switch", elf, sources)]
elf.words(".rodata", 0x28, 7)
```

Mude `71` de volta para `70` em uma cópia de `table_switch`, recompile em `-O2` e observe a tabela de consulta virar um mapa linear. Depois mude um valor de caso para 1000 e observe-a continuar sendo uma tabela `ArrayKind`.

### Lab C: o loop em três configurações

```python
for name in ("idioms-x86_64-O1", "idioms-x86_64-O2", "idioms-x86_64-novec-O2"):
    print(name, [i.source for i in analyze_function(load_listing(name + ".objdump.txt"), "sum_n", load_elf(name + ".o"), sources)])
```

Desenhe à mão o grafo de fluxo de controle de `sum_n` em `-O2`, marque a guarda, a máscara, o corpo vetorial, a redução e o loop de resto e compare com os campos de `detail`.

### Lab D: o quociente compartilhado

```python
for name in ("idioms-x86_64-O1", "idioms-arm64-O1"):
    print([(i.kind, i.source, i.detail.get("sharedQuotient")) for i in analyze_function(load_listing(name + ".objdump.txt"), "digest", load_elf(name + ".o"), sources)])
```

Leia a listagem `-O1` de `digest` e encontre as duas instruções que combinam o quociente com sua correção de sinal em x86-64. Depois explique por que a compilação AArch64 precisa de apenas uma.

## Laboratório prático

Adicione truques de bits às fixtures e estenda o reconhecedor.

Requisitos:

- Escreva funções `popcount`, `ctz` e `rotl` com os builtins do GCC e uma rotação com shift-or, compile-as em `-O2` com e sem `-mpopcnt -mbmi` e faça commit dos objetos com suas listagens.
- Reconheça a sequência de contagem de população `0x55555555`, `0x33333333`, `0x0f0f0f0f`, `0x01010101` que `TargetLowering::expandCTPOP` emite e relate-a como `popcount` com as quatro constantes como evidência.
- Reconheça `rep bsfl` como a codificação `tzcnt`-ou-`bsf` e `roll %cl` como a rotação, e decodifique ambos para o builtin.
- Adicione os novos tipos à verificação de `parse_source()`, de modo que um idioma `popcount` só seja verificado quando o código-fonte chama `__builtin_popcount`.
- Adicione um teste por idioma que leia as constantes da listagem da fixture.

Sucesso significa que `python3 code/main.py` relata os três novos tipos com `verified: true` em ambas as compilações, e a suíte continua relatando uma lista `unverified` vazia.

## Artefato da lição

Esta lição inclui `outputs/skill-compiler-idioms-and-optimization.md`. Use-o para transformar uma listagem, um objeto e seu código-fonte em um relatório de idiomas verificado com uma comparação de descompilador. Ele exige endereços de evidência para cada afirmação, a derivação do número mágico para cada divisão, o tipo de lowering e a origem das entradas para cada switch e uma linha citada do descompilador para cada idioma.

## Verifique na prática

Execute a demo e a suíte determinística:

```bash
cd phases/13-tools-and-protocols/39-compiler-idioms-and-optimization
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

A verificação deve provar:

- o parser de listagem lê 25 funções do objeto `-O2`, mantém os bytes e anexa `R_X86_64_PC32 .rodata+0x24` ao `leaq` em `table_switch`
- o leitor ELF retorna `[10, 20, 30, 40, 50, 60, 71]` de `.rodata+0x28` e dez relocações em `.rela.rodata`
- `magic_numbers` retorna `0xcccccccd` com deslocamento 35, `0x66666667` com 34, `0x124924925` com 35 e a forma de soma, `0x55555556` com 32 e `0xaaaaaaab` com 33
- a identidade vale nos valores de borda de 32 bits para todo divisor de 2 a 64 que não é potência de dois, com e sem sinal
- `divisor_from_magic` recupera 10, 5, 7 e 3 de seus pares e rejeita um par errado
- a sequência de correção por soma calcula `n // 7` exatamente
- as quatro divisões x86-64 relatam o multiplicador, deslocamento, divisor e forma corretos, e as quatro divisões AArch64 decodificam `mov` e `movk`
- `-O0` usa `divl` e `idivl`, `-O0 -fast-isel=false` usa a multiplicação e `digest` em `-O0` mistura os dois
- módulo é reconhecido como multiplicação de volta, `msub`, potência de dois, `sdiv` mais `mul` mais `subs` e `idivl` de hardware
- um quociente compartilhado mantém tanto a divisão quanto o módulo em `-O1`
- os cinco lowerings são classificados em `-O2` em ambas as arquiteturas, com a fórmula, os valores, os alvos, os pivôs e a expressão de select
- switches em `-O0` são tabelas de saltos em x86-64 e cadeias de comparação em AArch64
- o switch de `digest` é uma tabela de saltos, depois uma tabela de consulta com fator dobrado 16, depois uma tabela de saltos com quatro alvos distintos em x86-64 e uma árvore de comparação com o teste de intervalo 9 a 10 em AArch64
- `-fno-jump-tables` produz árvores de comparação, e `dispatch` de 16 casos lê seus alvos de relocações em x86-64 e de uma tabela comprimida de bytes em AArch64
- o loop vetorial relata 4 lanes, 2 acumuladores, 8 elementos por iteração, a máscara, a guarda, a redução e o loop de resto
- loops com contagem fixa são totalmente vetorizados ou totalmente desenrolados, e `-fno-vectorize` desenrola por 8
- `-O1` não tem vetorização, `-O2` e `-O3` são idênticos em x86-64 e em AArch64 diferem apenas em `call_switch`, onde `-O3` tem 17 instruções e `-O2` tem 18
- `-fno-builtin` transforma o loop de store em um loop de store vetorizado e mantém `memcpy` como uma chamada
- tail calls, a substituição por `memset`, a cópia inline de 16 bytes e a cópia de dois moves em `-O0` são reconhecidas
- o callee inlined é encontrado a partir de `-O1` pelo formato do seu corpo
- selects decodificam para `a > b ? a : b`, `-x < 0 ? x : -x`, `(x > 0)` e `sum % 10 < 5 ? sum % 10 : 5`
- o protetor de pilha relata `%fs:0x28`, o slot e `__stack_chk_fail`, e `endbr64` é relatado em toda função da compilação CET
- o parser de código-fonte lê parâmetros de ponteiro de função, os casos de switch, as chamadas e os nomes de acumuladores
- cada idioma em cada compilação é verificado e as matrizes de tipos batem
- a figura interativa incorpora os mesmos dados que a análise produz

## Modos de falha em produção

| Falha | O que a ferramenta fraca relata | O que a análise deve provar |
|---|---|---|
| Multiplicação por uma constante ímpar grande | "multiplica por 1717986919" | A constante é `ceil(2^s / d)` para um `d`, o erro satisfaz o limite e o deslocamento é o menor válido |
| Correção por soma após um deslocamento de 32 bits | Cinco instruções aritméticas | O multiplicador tem 33 bits de largura e a cauda é a forma de soma do mesmo método |
| Mesmo multiplicador, deslocamento diferente | O mesmo divisor | O deslocamento seleciona o divisor: 34 é 10, 33 é 5 |
| Módulo com sinal por potência de dois | "soma 7, aplica máscara, subtrai" | O viés arredonda em direção a zero e o resultado é `x % 8` |
| Load indexado de `.rodata` | "uma tabela de saltos" | Uma tabela de consulta de valores, com entradas lidas dos bytes no addend mais 4 |
| Aritmética afim e um `cmov` | "calcula 10k + 10" | Um switch reduzido como mapa linear, verificado contra cada caso do código-fonte |
| Cadeia de comparações com divisões ordenadas | "uma sequência de ifs" | Uma busca binária sobre as constantes dos casos com os pivôs nomeados |
| Desvio para trás para um bloco padrão | "um loop" | O alvo sai da região com um salto incondicional; é uma cauda compartilhada |
| Duas arestas de retorno em uma função | "dois loops" | Um único loop do código-fonte: o corpo vetorial e seu resto escalar |
| `jmp memset@PLT` sem `ret` | "a função não tem retorno" | Uma tail call que retorna através do callee, substituindo um loop de store |
| Callee ausente do grafo de chamadas | "nunca chamado" | Inlined: o formato do corpo do callee aparece no chamador |
| Load de `%fs:0x28` e comparação | "lê dados thread-local" | O canário do protetor de pilha, com o caminho de falha para `__stack_chk_fail` |
| Quatro bytes estranhos no início da função | "dados antes da função" | `endbr64`, a landing pad CET |
| Descompilador mostra aritmética bruta | "a ferramenta está errada" | A ferramenta não aplicou um dobramento; a derivação dá a forma-fonte e a saída citada registra a lacuna |

## Regra operacional

Case o formato, execute a derivação ao contrário e escreva as constantes que a provam. Relate cada idioma com seus endereços de evidência e sua forma-fonte decodificada, verifique cada um contra o código-fonte que você compilou e cite o que cada descompilador imprimiu para os mesmos bytes.

## Leitura complementar

- [Granlund, Montgomery, "Division by Invariant Integers using Multiplication" (PLDI 1994)](https://gmplib.org/~tege/divcnst-pldi94.pdf)
- [Warren, Hacker's Delight, 2nd edition, Chapter 10: Integer Division By Constants](https://www.informit.com/store/hackers-delight-9780321842688)
- [Lemire, Kaser, Kurz, "Faster Remainder by Direct Computation" (2019)](https://arxiv.org/abs/1902.01961)
- [libdivide, header-only division by runtime constants](https://github.com/ridiculousfish/libdivide)
- [LLVM `DivisionByConstantInfo.cpp`](https://github.com/llvm/llvm-project/blob/main/llvm/lib/Support/DivisionByConstantInfo.cpp)
- [LLVM `SwitchLoweringUtils.cpp`](https://github.com/llvm/llvm-project/blob/main/llvm/lib/CodeGen/SwitchLoweringUtils.cpp) and [`TargetLoweringBase.cpp`](https://github.com/llvm/llvm-project/blob/main/llvm/lib/CodeGen/TargetLoweringBase.cpp)
- [LLVM `SimplifyCFG.cpp`, `simplifySwitchLookup`](https://github.com/llvm/llvm-project/blob/main/llvm/lib/Transforms/Utils/SimplifyCFG.cpp)
- [LLVM Auto-Vectorization documentation](https://llvm.org/docs/Vectorizers.html) and [LLVM 3.4 release notes](https://releases.llvm.org/3.4/docs/ReleaseNotes.html)
- [LLVM `LoopIdiomRecognize.cpp`](https://github.com/llvm/llvm-project/blob/main/llvm/lib/Transforms/Scalar/LoopIdiomRecognize.cpp)
- [LLVM `X86CmovConversion.cpp`](https://github.com/llvm/llvm-project/blob/release/20.x/llvm/lib/Target/X86/X86CmovConversion.cpp)
- [LLVM `StackProtector.cpp`](https://github.com/llvm/llvm-project/blob/main/llvm/lib/CodeGen/StackProtector.cpp) and [`X86ISelLoweringCall.cpp`, `getIRStackGuard`](https://github.com/llvm/llvm-project/blob/main/llvm/lib/Target/X86/X86ISelLoweringCall.cpp)
- [glibc `sysdeps/x86_64/nptl/tls.h`, `tcbhead_t`](https://sourceware.org/git/?p=glibc.git;a=blob;f=sysdeps/x86_64/nptl/tls.h)
- [GCC `tree-switch-conversion.cc`](https://github.com/gcc-mirror/gcc/blob/master/gcc/tree-switch-conversion.cc), [GCC Optimize Options](https://gcc.gnu.org/onlinedocs/gcc/Optimize-Options.html), and [GCC 12 release notes](https://gcc.gnu.org/gcc-12/changes.html)
- [Ghidra decompiler `ruleaction.cc`](https://github.com/NationalSecurityAgency/ghidra/blob/master/Ghidra/Features/Decompiler/src/decompile/cpp/ruleaction.cc)
- [angr decompiler documentation](https://docs.angr.io/en/latest/analyses/decompiler.html)
- [radare2 book: decompilers](https://book.rada.re/arch/decompile.html)
- [Compiler Explorer API](https://github.com/compiler-explorer/compiler-explorer/blob/main/docs/API.md)
- [Godbolt, "Optimizations in C++ Compilers: A practical journey", ACM Queue 17(5), 2019](https://queue.acm.org/detail.cfm?id=3372264)
- [Microsoft, `/GS` (Buffer Security Check)](https://learn.microsoft.com/en-us/cpp/build/reference/gs-buffer-security-check)
