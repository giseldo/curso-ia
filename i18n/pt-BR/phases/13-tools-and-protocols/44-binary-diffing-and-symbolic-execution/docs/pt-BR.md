# Diffing Binário e Execução Simbólica: Casando Funções e Resolvendo Entradas

> Uma correspondência entre duas funções é uma afirmação feita por uma assinatura com uma qualidade, e uma entrada resolvida é um modelo de uma condição de caminho; esta lição constrói ambos e os confere contra radiff2, Ghidra, angr e z3.

**Tipo:** Construção
**Linguagens:** Python, C, assembly x86-64, Java (um script do Ghidra)
**Pré-requisitos:** Phase 13 · 33 (disassembly and control flow), 34 (lifting to pseudocode), 36 (rebuild and prove equal)
**Tempo:** ~150 minutos

## Objetivos de aprendizagem

- Construir cinco assinaturas de função a partir de um objeto e sua listagem: bytes exatos, bytes com campos de relocação mascarados, sequência de mnemônicos, formato do grafo de fluxo e nome do símbolo.
- Executar um comparador guloso em estágios no estilo do BinDiff, onde uma assinatura casa apenas quando é única nos dois lados, e registrar o estágio e a qualidade por trás de cada correspondência.
- Reproduzir o caso em que duas funções idênticas byte a byte falham em um correlator de bytes em imagens carregadas e passam após o mascaramento, com a aritmética de relocação que explica os quatro bytes alterados.
- Reproduzir as razões de similaridade do radiff2 a partir da distância de Levenshtein e explicar por que uma razão só aparece quando a comparação usa os 82 bytes que o radare2 alcançou.
- Enumerar os caminhos de uma função sobre uma pequena IR, carregar uma condição por caminho e resolver cada folha para entradas com uma busca limitada.
- Medir a explosão de caminhos em um loop com limite simbólico e comparar as contagens, classes e modelos com angr 10.0.3 e z3 5.1.0.

## O problema

Você recompilou `ledger.c` em `-O2` e perguntou a um agente se algo mudou desde a compilação `-O1`. O agente executou um differ e relatou que `grade` foi modificada, porque seus bytes diferem nos dois programas carregados. Em seguida gastou seu orçamento explicando uma mudança que não existe. Os 46 bytes de `grade` são idênticos nos dois arquivos objeto. O differ comparou imagens após a relocação, e `.rodata` fica `0x70` bytes adiante no programa `-O2`, portanto um deslocamento em `grade` cresceu em `0x70`.

Na mesma tarde você perguntou qual pontuação faz `grade` retornar 4. O agente leu o pseudocódigo e respondeu "90". Essa é uma resposta. A função retorna 4 para toda pontuação de 90 a 109, e a pergunta não tinha limite, portanto a resposta do agente foi uma amostra onde você precisava de um conjunto.

Ambas as falhas vêm da mesma lacuna. Uma correspondência e uma entrada resolvida são, cada uma, uma afirmação com um método por trás. Esta lição constrói os dois métodos em Python de biblioteca padrão e executa as ferramentas de produção ao lado deles. Onde as ferramentas e o código concordam você tem duas derivações. Onde discordam você tem um endereço, um byte ou um limite para examinar.

```figure
re-44-matches-and-paths
```

## Uma assinatura de função é uma afirmação com qualidade

Flake formulou o diffing binário em 2004 como a construção de um isomorfismo entre os conjuntos de funções de dois executáveis semelhantes. Dullien e Rolles o estenderam em 2005 para blocos básicos e instruções. A página de conceitos do BinDiff descreve a estratégia que surgiu desse trabalho. Calcule um atributo para cada função nos dois lados. Um valor que aparece exatamente uma vez de cada lado é uma correspondência. Um valor que aparece mais de uma vez é ambíguo e é refinado com o próximo atributo dentro daquela classe de equivalência. Um valor sem contraparte permanece não casado. Após cada passagem, os chamadores e callees das novas correspondências formam pequenos conjuntos onde o próximo atributo provavelmente será único, e o processo se repete com o próximo atributo.

Cada algoritmo de casamento carrega uma qualidade. A página classifica o casamento de hash de bytes brutos de função e o casamento de hash de nome como muito bons, o índice MD do grafo de fluxo e o casamento por assinatura de primos (cada mnemônico um pequeno primo, produto sobre a função) como bons, referências de strings como médias e contagem de loops ou sequência de endereços como fracas. A confiança de uma correspondência é a qualidade média dos algoritmos que a produziram, ponderada por uma sigmoide. A similaridade de função é cerca de 25% de arestas do grafo de fluxo casadas, 15% de blocos básicos casados, 10% de instruções casadas e 50% a diferença no índice MD do grafo de fluxo, multiplicado pela confiança.

Esta lição mantém cinco desses atributos e a única regra que importa: único nos dois lados ou sem correspondência. Ela descarta o índice MD, porque a página de conceitos o nomeia sem uma fórmula, e usa uma sequência simples de graus em seu lugar. Os rótulos de qualidade permanecem, porque uma correspondência só é tão boa quanto o fato mais fraco que a produziu.

## Cinco assinaturas de um registro de função

O differ lê duas coisas por objeto. O ELF fornece bytes, tamanhos de símbolos e registros `.rela.*`. A listagem de `llvm-objdump -d` fornece fronteiras de instruções e mnemônicos, e a lição 33 provou um decodificador igual a essa listagem em cada instrução desses objetos. `function_record()` verifica se os bytes de cada instrução listada igualam os bytes do objeto naquele endereço e levanta erro caso contrário. Uma listagem obsoleta é uma fixture alterada.

Pegue `grade` em `ledger-x86_64-O1.o`. O símbolo diz deslocamento 0x10 e tamanho 46, portanto o registro cobre 0x10 a 0x3e e exclui o `nop` de dois bytes que alinha a próxima função.

A assinatura de bytes exatos é o SHA-256 dos 46 bytes. A assinatura de bytes mascarados zera todo campo de relocação primeiro. Há um campo: o registro `R_X86_64_PC32 .rodata+0x10` no deslocamento 0x36, com quatro bytes de largura, o deslocamento do `leaq (%rip), %rcx` em 0x33. Em um objeto RELA esses quatro bytes já guardam zero, portanto as duas assinaturas concordam em todas as funções de todos os objetos aqui. A máscara existe para a próxima seção.

A assinatura de mnemônicos faz o hash da sequência de 14 mnemônicos:

```text
movslq imulq movq sarq shrq addl addl xorl cmpl ja movl leaq movl retq
```

A assinatura de formato do grafo de fluxo vem dos blocos básicos e arestas tipadas da lição 33, restritos aos blocos que a entrada consegue alcançar. `grade` em `-O1` tem três blocos e três arestas. O bloco 0x10 termina em `ja 0x3d` com uma aresta tomada e uma aresta fallthrough, o bloco 0x31 cai para 0x3d e 0x3d retorna. A sequência de graus lista (entrada, saída) por bloco em ordem ordenada, portanto a assinatura lê `3b 3e [0/2,1/1,2/0]`. Para `grade` em `-O0` o registro resolve o salto indireto através das cinco entradas `.rela.rodata` exatamente como a lição 33 fez, o que dá oito blocos e onze arestas com quatro arestas `table`.

A assinatura de nome é o nome do símbolo. É o fato mais forte quando existe e nada quando a compilação é stripped.

Mais um campo acompanha para o caso de patch adiante. Quando uma função tem uma relocação `lea` para `.rodata`, uma verificação de limites e um load indexado, `referenced_table()` lê a tabela do jeito que a lição 36 fez: o `cmpl $0x4` antes de `ja` dá cinco entradas e o load `movl (%rcx,%rax,4), %eax` dá quatro bytes cada. Para `grade` em `-O1` a tabela em `.rodata+0x14` lê `1, 2, 3, 4, 4`.

## O comparador guloso

`match_functions()` executa os estágios em ordem. Para cada estágio ele agrupa as funções ainda não casadas de cada lado pela assinatura daquele estágio e aceita todo valor que tenha exatamente uma função de cada lado. A correspondência registra o estágio, a qualidade do estágio, toda outra assinatura que também concorda e uma razão de similaridade.

```python
for stage in order:
    for signature, candidates in left_groups.items():
        partners = right_groups.get(signature, [])
        if len(candidates) != 1 or len(partners) != 1:
            continue
        a, b = candidates[0], partners[0]
        agreeing = [s.id for s in STAGES if a.signatures()[s.id] == b.signatures()[s.id]]
        matches.append(Match(a, b, stage, agreeing, radare2_ratio(a.raw, b.raw), data_equal))
```

A ordem da lição executa os quatro estágios estruturais primeiro e os nomes por último, de modo que os estágios estruturais sejam testados e os nomes os avaliem depois. Para `-O1` contra `-O2`:

| Função | Estágio | Assinaturas concordantes | Similaridade |
|---|---|---|---|
| `percent_change` | bytes exatos | todas as cinco | 1.000 |
| `grade` | bytes exatos | todas as cinco | 1.000 |
| `total` | nome | apenas nome | 0.171 |
| `grade_label` | bytes exatos | todas as cinco | 1.000 |

`total` cresceu de 31 bytes e 13 instruções para 140 bytes e 41 instruções, porque o clang vetorizou o loop com SSE2 e manteve um loop de resto escalar. Seu formato passou de cinco blocos e cinco arestas para dez blocos e treze arestas. Nada estrutural sobrevive, e apenas o símbolo liga os dois.

Para `-O0` contra `-O1` a mesma ordem produz uma correspondência errada:

| Função em -O0 | Casada em -O1 | Estágio | Nomes concordam |
|---|---|---|---|
| `percent_change` | `grade_label` | formato do grafo de fluxo | não |
| `grade` | `grade` | nome | sim |
| `total` | `total` | nome | sim |
| `grade_label` | não casada | | |

`percent_change` em `-O0` é um diamante de quatro blocos: uma entrada que desvia em `before == 0`, dois braços e uma junção que retorna. Sua sequência de graus é `0/2, 1/1, 1/1, 2/0`. `grade_label` em `-O1` tem `grade` inlined e o mesmo diamante ao redor da verificação de limites. O formato é único nos dois lados e a regra o aceita. O rótulo de qualidade média é o aviso, e o estágio de nome, executado depois, o contradiz. A falsa correspondência também consome `grade_label` à direita, portanto os pares reais `percent_change` e `grade_label` permanecem não casados.

A ordem do BinDiff executa o casamento de nomes como segundo estágio quando existem nomes reais, e `BINDIFF_ORDER` no código faz o mesmo. Com essa ordem todas as quatro funções `-O0` casam com suas versões `-O1` por nome, que é o resultado que o Ghidra relata abaixo. A lição mantém ambas as ordens na demo para que a falha fique visível. Um formato de grafo de fluxo de quatro nós é o formato de todo `if` e `else` que se junta antes do retorno.

## Bytes idênticos, operando relocado

O Ghidra aplica relocações quando importa um objeto. Seu correlator de bytes portanto compara imagens carregadas, e a lição 36 mascarou campos de relocação por esse motivo. `load_image()` reproduz a importação. Ele percorre as seções alocadas na ordem do cabeçalho, alinha cada uma ao seu `sh_addralign` e as dispõe a partir de 0x100000. Depois aplica cada registro: `S + A - P` escrito como valor com sinal de 32 bits para `R_X86_64_PC32` e `R_X86_64_PLT32`, `S + A` como 64 bits para `R_X86_64_64`.

O layout concorda com o Ghidra 12.1.4 em todo início de seção em ambos os programas, o que a suíte de testes verifica contra a saída capturada do Version Tracking:

| Seção | Programa `-O1` | Programa `-O2` |
|---|---|---|
| `.text` | 0x100000, 159 bytes | 0x100000, 271 bytes |
| `.rodata` | 0x1000a0 | 0x100110 |
| `.rodata.str1.1` | 0x1000f0 | 0x100160 |

`.text` é 112 bytes mais longo em `-O2`, o crescimento de `total`, portanto `.rodata` começa 0x70 bytes adiante. `grade` fica em 0x100010 em ambos os programas. Seu `leaq` no deslocamento 0x33 tem seu campo de deslocamento em 0x36 e termina em 0x3a. O addend da relocação 0x10 mais os 4 usuais coloca a tabela em `.rodata+0x14`.

Na imagem `-O1`: `0x1000a0 + 0x14 - 0x10003a = 0x7a = 122`. Na imagem `-O2`: `0x100110 + 0x14 - 0x10003a = 0xea = 234`. Os bytes do campo são `7a 00 00 00` em uma imagem e `ea 00 00 00` na outra. Um byte de 46 difere, a razão de Levenshtein é 0,978 e o estágio de bytes exatos falha. O estágio de bytes mascarados zera o campo e passa. `grade_label` moveu-se pelos mesmos 0x70 que sua tabela, portanto seus deslocamentos permaneceram iguais e ele passa em bytes exatos em ambas as visões.

O Ghidra relata a mesma divisão. Em `-O1` contra `-O2`, Exact Function Bytes Match encontrou `percent_change` e `grade_label`, Exact Function Instructions Match encontrou essas duas mais `grade` e Exact Function Mnemonics Match encontrou as mesmas três. O correlator de instruções mascara operandos, o que cobre o deslocamento. A visão de imagem da lição dá correspondências por bytes exatos para exatamente as duas funções que o correlator de bytes do Ghidra encontrou e concordância por bytes mascarados para exatamente as três que seu correlator de instruções encontrou. A suíte de testes afirma ambas as igualdades.

O `compare_functions` do rea 6.5.0 faz diff de linhas do texto do provedor. Na dimensão assembly ele anexa a limitação "relocation normalization is unavailable". O carregador e a máscara nesta lição fornecem essa normalização.

## O que o radiff2 mede

O radare2 6.2.4 traz o `radiff2`. Com `-AC` ele analisa ambos os arquivos e imprime uma linha por função: o tamanho e endereço à esquerda, MATCH ou UNMATCH, uma razão e o tamanho e endereço à direita. As linhas capturadas para nossos objetos:

| Par | `percent_change` | `grade` | `total` | `grade_label` |
|---|---|---|---|---|
| `-O0` vs `-O1` | UNMATCH 0.130435 | UNMATCH 0.426829 | UNMATCH 0.106061 | UNMATCH 0.269841 |
| `-O1` vs `-O2` | MATCH 1.000000 | MATCH 1.000000 | UNMATCH 0.171429 | MATCH 1.000000 |
| `-O1` vs `-O1` | MATCH 1.000000 | MATCH 1.000000 | MATCH 1.000000 | MATCH 1.000000 |

A razão no código-fonte do radare2 é `1 - distance / max(len_a, len_b)`, onde a distância é a distância de Levenshtein entre as duas impressões digitais da função e uma impressão digital é a concatenação dos blocos básicos da função em ordem de endereço. O limiar de correspondência é 0,7. `radare2_ratio()` em `code/main.py` implementa a mesma fórmula sobre os bytes brutos da função e reproduz 0.130435, 0.106061, 0.269841 e 0.171429 até seis casas decimais.

Ele não reproduz 0.426829 para `grade` em `-O0`. Sobre os 118 bytes da função a razão é 0.296610. O radare2 imprime `118` na coluna de tamanho. Sua impressão digital é mais curta. Sem relocações aplicadas ele não consegue resolver a tabela de saltos, portanto sua análise alcança o bloco de entrada, o bloco que termina em `jmpq *%rax`, o caso padrão e o retorno: 82 bytes, os mesmos 82 que a descida recursiva simples da lição 33 reivindicou. A distância de Levenshtein entre esses 82 bytes e os 46 bytes em `-O1` é 47, e `1 - 47/82 = 0.426829`. Com `-e bin.relocs.apply=true` o radare2 encontra todos os 118 bytes e imprime 0.288136, que iguala a razão da lição sobre as imagens relocadas, onde os quatro bytes de deslocamento diferem dos campos zerados do objeto. Duas ferramentas só concordam quando comparam os mesmos bytes, e a coluna de tamanho não diz quais bytes entraram.

`-O` restringe a impressão digital aos bytes de opcode e zera os operandos. As razões de `-O0` versus `-O1` sobem para 0.239130, 0.512195, 0.303030 e 0.523810, e `total` em `-O1` versus `-O2` sobe para 0.192857. Distâncias de arquivo inteiro existem também: `-s` (Myers) relata similaridade 0.956 e distância 162 entre os dois objetos, `-ss` (Levenshtein) 0.927 e 137. Esses números incluem cabeçalhos, tabelas de símbolos e seções de relocação e não dizem nada sobre funções.

## Correlatores de Version Tracking do Ghidra

A ferramenta Version Tracking do Ghidra casa um programa de origem com um programa de destino usando correlatores. Os correlatores de função são Exact Function Bytes Match, Exact Function Instructions Match (operandos mascarados), Exact Function Mnemonics Match e Duplicate Function Instructions Match (1:N e N:M). Correlatores de dados são Exact, Duplicate e Similar Data Match. Correlatores de símbolos casam nomes exatamente, como duplicatas ou por similaridade. Correlatores de referência usam correspondências aceitas para encontrar mais. Funções devem estar definidas no programa de destino, e o comprimento mínimo de função padrão é 10 bytes. O Auto Version Tracking executa Exact Symbol Name, Exact Data, Exact Function Bytes, Exact Function Instructions, Exact Function Mnemonics, Duplicate Function Instructions, depois um correlator de referência, e cria correspondências implícitas para as aceitas. Um correlator BSim foi adicionado na versão 11.2.

A lição capturou os correlatores em modo headless. `capture_ghidra_vt.sh` importa os três objetos para um projeto e executa `ListVersionTrackingMatches.java`, um script curto que estende `AbstractGhidraVersionTrackingScript`, abre os programas de origem e destino por caminho, executa os seis correlatores sem referência na ordem do Auto Version Tracking e imprime uma linha por bloco, função, correlator e correspondência. Todo número nesta seção vem desses dois arquivos de texto.

| Correlator | `-O0` para `-O1` | `-O1` para `-O2` |
|---|---|---|
| Exact Symbol Name Match | 4 funções | 4 funções, 5 itens de dados (`labels.rel`, `.L.str.1` a `.L.str.4`) |
| Exact Data Match | 0 | 0 |
| Exact Function Bytes Match | 0 | 2 (`percent_change`, `grade_label`) |
| Exact Function Instructions Match | 0 | 3 (adiciona `grade`) |
| Exact Function Mnemonics Match | 0 | 3 |
| Duplicate Function Instructions Match | 0 | 0 |

Toda função mudou entre `-O0` e `-O1`, portanto apenas os nomes casaram, que é o resultado que o comparador da lição dá na ordem BinDiff. Toda correspondência imprimiu similaridade 1.000 e confiança 10.000. A página de ajuda descreve os correlatores exatos como similaridade 1.0 e confiança 1.0, portanto a escala da confiança impressa é uma questão em aberto que esta lição registra e não resolve.

Program Differences, em Tools, é outra coisa. Ele compara dois programas com o mesmo espaço de endereços em bytes, rótulos, unidades de código, referências, comentários e funções em endereços iguais. É um diff alinhado por endereço e não casa nada que se moveu.

## Diaphora e Binary Ninja, a partir da documentação

Diaphora é um plugin do IDA Pro, lançado inicialmente em 2015 e na versão 3.4.2 em 2026-08-18. É AGPL-3.0 desde a 2.0 e precisa de IDAPython, portanto roda no IDA Home ou IDA Pro e não no IDA Free. Ele exporta cada banco para SQLite e executa suas heurísticas como consultas SQL. Cada heurística tem um nome, uma categoria Best, Partial ou Unreliable, um tipo de razão e flags opcionais como SAME_CPU ou SLOW. Os nomes no código-fonte atual leem-se como os estágios desta lição com mais alguns: hash de bytes, mesmo endereço e mnemônicos, mesmo assembly limpo, produto de pequenos primos de mnemônicos, mesmos nós, arestas, loops e componentes fortemente conexos, hash de ordenação topológica e hashes fuzzy de pseudocódigo que precisam do descompilador Hex-Rays. Suas notas de lançamento mostram o histórico de ajuste: heurísticas lentas só rodam abaixo de cerca de 2.000 funções, e "Same graph" moveu-se para a categoria unreliable. Essa mudança é o diamante de quatro blocos desta lição, visto em escala.

O Binary Ninja 6.0, lançado em 2026-09-03, adicionou Binary Similarity como um framework com provedores e resolvedores. Ele envia BinDiff como provedor estrutural e WARP para correspondências exatas de função que toleram operandos relocáveis, e seu guia diz para usar WARP quando funções casam à parte de instruções relocáveis e BinDiff quando permanecem estruturalmente relacionadas após recompilação. O recurso existe apenas na edição Ultimate. O Binary Ninja não tem instalação via gerenciador de pacotes aqui e não foi executado, portanto este parágrafo vem de sua documentação e nada mais.

O próprio BinDiff é código aberto desde 2023-09-25 sob Apache-2.0, com a v8 como último lançamento. Ele precisa de um disassembler e do plugin BinExport, que suporta IDA Pro 9.4 ou posterior, Binary Ninja e Ghidra. O caminho gratuito para um estudante é Ghidra mais BinExport mais a linha de comando do BinDiff. A lição não o executou, e seu Laboratório Prático pede que você o faça.

## Mesmo código, constante diferente

A Lição 36 guardou uma recompilação candidata de `grade` cuja tabela tem 3 como última entrada, onde a original tem 4. `grade_case10_wrong.o` tem os mesmos 46 bytes de código que `grade` em `-O1`. O comparador os pareia em bytes exatos com todas as assinaturas concordando. A verificação de tabela referenciada lê `1, 2, 3, 4, 4` através de uma relocação e `1, 2, 3, 4, 3` através da outra e relata `dataEqual: false`. As três outras funções `-O1` ficam sem par à esquerda, porque o objeto candidato guarda uma única função.

Esse é o formato da análise de patches. Um differ de funções que para nos bytes diz que nada mudou. Exact Data Match do Ghidra e o casamento por referência de string do BinDiff existem pelo mesmo motivo. A versão da lição é pequena: para cada par casado, compare os bytes para os quais as relocações de cada função apontam, com a contagem vinda da verificação de limites e a largura vinda do load.

## Execução simbólica: caminhos, condições, solvers

King descreveu a execução simbólica em 1976. Entradas viram símbolos. Cada instrução atualiza um armazenamento simbólico. Cada desvio adiciona uma condição ao caminho, e um solver decide se o caminho é viável e produz uma entrada concreta que o segue. Uma função com desvios vira uma árvore de caminhos, e uma folha é um retorno com uma condição anexada.

Baldoni, Coppa, D'Elia, Demetrescu e Finocchi fizeram um levantamento da área em 2018. Sua seção 5 nomeia a explosão de caminhos como o custo central: um executor pode bifurcar em todo desvio, portanto a contagem de estados pode crescer exponencialmente no número de desvios, e um loop cujo limite depende de uma entrada simbólica gera um conjunto ilimitado de caminhos. As mitigações que eles listam são podar caminhos irrealizáveis resolvendo em cada desvio, resumos para funções e loops, fusão de estados e subaproximação. Execução concólica executa o programa concreta e simbolicamente ao mesmo tempo, registra as condições ao longo da execução concreta, nega uma delas e pede ao solver a próxima entrada. DART (2005), CUTE (2005) e SAGE (2008) são os sistemas nomeados.

KLEE (Cadar, Dunbar, Engler, OSDI 2008) é uma máquina virtual simbólica sobre bitcode LLVM, portanto sua entrada é saída de `clang -emit-llvm` e não um binário. Ele traz um modelo de ambiente POSIX e uma biblioteca de replay. Nos 89 programas GNU coreutils ele atingiu 84,5% de cobertura de linha contra 67,7% para os testes dos desenvolvedores e encontrou 56 bugs graves. KLEE 3.2 foi lançado em 2025-12-23 sob a licença NCSA, com LLVM 16 recomendado.

angr trabalha sobre binários. `angr.Project` guarda um carregador CLE que mapeia o objeto e aplica relocações, um lifter que transforma um bloco em VEX IR (`block.vex`) com pypcode como alternativa e uma fábrica para estados. Um `SimState` guarda registradores, memória e um solver. Um `SimulationManager` avança stashes de estados chamados `active`, `deadended`, `found`, `avoided` e `errored`, e `explore(find=..., avoid=...)` o encapsula. Por passo os motores rodam em ordem: falha, syscall, hook, unicorn para dados concretos e VEX como fallback. claripy é o frontend de solver sobre Z3, e no angr 10.0 é uma implementação Rust embutida importada como `from angr import claripy`. angr 10.0.3 foi publicado em 2026-10-10, é BSD-2-Clause e precisa de Python 3.12 ou posterior. Z3 5.1.0, lançado em 2026-08-16 sob MIT, é o solver por trás de angr, Triton e do backend opcional do KLEE.

## Um pequeno executor sobre a IR da lição 34

O executor em `code/main.py` usa uma pequena IR com os formatos de instrução da lição 34: `Assign`, `Branch`, `Jump`, `Return`, além do terminador `Switch` que o Laboratório Prático da lição 34 pediu. Expressões são `Const`, `Var`, `Bin` com uma largura, `Cast`, `Load` de uma tabela concreta nomeada e `Not`. As quatro funções da fixture são levantadas à mão no nível que a lição 34 alcança após simplificação, onde a multiplicação por `0x66666667` virou `score / 10`, e cada bloco da IR lista os endereços de instrução de onde veio. `check_ir_against_listing()` afirma que os endereços cobrem a listagem da função exatamente uma vez.

`grade` em `-O0` nessa IR:

```text
0x30: local_8 = score; local_10 = score / 10 - 6; if (local_10 >u 4) goto 0x9a else 0x62
0x62: switch local_10 -> 0x91, 0x88, 0x7f, 0x76, 0x76
0x76: local_4 = 4; goto 0xa1        0x7f: local_4 = 3; goto 0xa1
0x88: local_4 = 2; goto 0xa1        0x91: local_4 = 1; goto 0xa1
0x9a: local_4 = 0                    0xa1: return local_4
```

Os alvos do switch vêm de `jump_table_targets()`, a mesma aritmética de relocação da lição 33, portanto a IR lê a fixture.

`execute()` mantém uma lista de trabalho de estados de caminho. Um estado tem o bloco atual, o traço de blocos, a lista de condições e um ambiente que mapeia cada variável para uma expressão sobre as entradas. `Assign` substitui o ambiente na origem e armazena o resultado. `Branch` substitui na condição, depois pergunta ao solver duas vezes: uma vez com a condição adicionada, outra vez com sua negação. Um lado que o solver não consegue satisfazer é descartado, que é a poda ansiosa que o levantamento descreve. `Switch` agrupa as entradas da tabela por alvo e bifurca uma vez por alvo distinto com a disjunção das igualdades de entrada, que é como o angr também trata um alvo de salto simbólico. `Return` substitui no valor e fecha a folha. Um traço mais longo que o limite de passos marca o caminho como truncado e o interrompe.

Siga o caminho para `return 4` à mão. A entrada atribui `local_10 = score / 10 - 6`. A condição de desvio `local_10 >u 4` é falsa nesse caminho, portanto a lista de condições guarda `!(score / 10 - 6 >u 4)`. As entradas 3 e 4 do switch apontam ambas para 0x76, portanto a bifurcação para 0x76 adiciona `score / 10 - 6 == 3 || score / 10 - 6 == 4`. O bloco 0x76 atribui `local_4 = 4`, salta para 0xa1 e o retorno substitui para `4`. A folha é o par daquela condição com aquele valor.

O solver é `BoundedSearch`. Ele guarda um domínio finito por entrada, enumera o produto dos domínios e avalia cada restrição com semântica C: wraparound de 32 bits, divisão truncada, comparações com e sem sinal e deslocamentos aritméticos ou lógicos. Uma divisão por zero ou um índice de tabela fora da tabela faz aquela atribuição falhar na restrição. Para `score` em -200 a 1200 os cinco caminhos de `grade` custam 44.460 avaliações e alguns milissegundos. Resolver cada folha para o conjunto de entradas dá:

| Folha | Retorna | Condição | Pontuações no limite |
|---|---|---|---|
| 0x76 | 4 | `!(q >u 4) && (q == 3 \|\| q == 4)` | 90 a 109, 20 entradas |
| 0x7f | 3 | `!(q >u 4) && q == 2` | 80 a 89, 10 entradas |
| 0x88 | 2 | `!(q >u 4) && q == 1` | 70 a 79, 10 entradas |
| 0x91 | 1 | `!(q >u 4) && q == 0` | 60 a 69, 10 entradas |
| 0x9a | 0 | `q >u 4` | 1.351 entradas, o restante do limite |

`q` representa `score / 10 - 6`. As mesmas classes saem de `grade` em `-O1`, onde a IR tem dois caminhos, o caminho da tabela retornando `lookup_14[q]` e o caminho padrão retornando 0, e a pergunta vira uma restrição sobre o valor retornado, porque não há bloco de caso a alcançar. A tabela `lookup_14` é lida de `.rodata` do objeto em 0x14.

O limite é a fronteira do método. Uma busca limitada é completa dentro do seu domínio e silenciosa fora dele. Dentro de -200 a 1200 nenhuma pontuação de 60 a 109 retorna 0 e nenhuma pontuação de 110 ou mais retorna um valor diferente de zero. O z3 prova ambos para todas as 2^32 pontuações, e a próxima seção mostra onde os dois métodos retornam testemunhas diferentes.

## Explosão de caminhos medida

`total` em `-O1` é o loop da lição 33: um teste em `count`, um corpo de loop que soma `values[rdx]` e incrementa `rdx` e um `jne` de volta ao corpo enquanto `rdx != rcx`. Na IR `rcx` é `zext64(count)` e `rdx` começa em 0. Cada passagem pela aresta de retorno bifurca em `rdx != count` com `rdx` constante, portanto o caminho para `count = c` executa o corpo `c` vezes e sai. Com `count` limitado de 0 a 2 o executor encontra 3 caminhos. Com 0 a 4 encontra 5, e com 0 a 8 encontra 9. Cada caminho retorna a soma triangular de sua contagem: (0, 0), (1, 1), (2, 3), até (8, 36). O angr relata 3, 5 e 9 estados `deadended` e os mesmos nove pares contagem-e-soma em todos os três níveis de otimização, incluindo `-O2`, cujo loop vetorial precisa de uma contagem de pelo menos 8 e portanto nunca muda a contagem de caminhos nesse intervalo.

Sem limite o executor nunca termina, porque cada contagem de iterações é mais um caminho viável. O teto da lição de 24 blocos por caminho, executado com `count` até 64, retorna 22 caminhos, trunca 2 e nunca inicia os outros 41 dos 65 que existem. O relatório dá esses três números. O custo de resolução cresce também: 33 avaliações no limite 2, 115 no 4, 531 no 8 e 6.900 para a execução com teto.

## angr e z3 nas mesmas perguntas

`capture_angr.py` executou o angr 10.0.3 sobre os três objetos. O CLE carregou cada objeto relocável com o backend ELF em 0x400000, aplicou 13 relocações para `-O0` e 8 para os outros e resolveu os quatro símbolos. Para `grade` com um argumento simbólico de 64 bits, `run()` terminou com 5 estados `deadended` em `-O0` e 2 em `-O1` e `-O2`, em 0,475, 0,408 e 0,318 segundos. Adicionar `eax == v` a cada estado `deadended` e pedir ao solver o mínimo e o máximo com sinal deu 60 a 69, 70 a 79, 80 a 89 e 90 a 109 para `v` de 1 a 4 em todo nível, e -2147483648 a 2147483647 para 0. Ambas as verificações cruzadas deram unsat.

A forma de alcançar um bloco usou CFGFast em `grade` em `-O0`, que lista os oito blocos que a lição 33 encontrou, depois `explore(find=0x400076)` para o bloco que armazena 4. Ele encontrou um estado com três ainda ativos em 0,47 segundos, com mínimo 90 e máximo 109 no argumento e amostras 91, 93, 94, 97 e 101.

Para `percent_change`, dois estados `deadended` com as restrições `before[31:0] != 0` e `before[31:0] == 0`. Pedir ao estado não nulo por `eax == 50` deu `before = 21055744, after = 332315210` em `-O0`, `40566804, 834296877` em `-O1` e `-24484867, 993934694` em `-O2`. A busca limitada em -16 a 16 responde `before = -10, after = -15`. O z3, questionado da mesma forma sobre a listagem da lição 34, responde `before = -25092599, after = 305712160`. A suíte de testes avalia todos os cinco pares com o avaliador de IR e cada um dá 50. Um modelo prova que uma entrada existe. Ele não é a entrada, e três ferramentas corretas deram três diferentes.

`capture_z3.py` modela a listagem `-O1` de `grade` em bit-vectors de 32 bits com a multiplicação, os dois deslocamentos e a tabela, e faz mais quatro perguntas. A listagem difere do `switch` do código-fonte para algum `score` de 32 bits: unsat em 0,068 segundos, portanto a função compilada iguala o código-fonte em todas as 2^32 entradas. A listagem difere da recompilação por limiares da lição 36: sat em `score` 706346536, onde `score / 10` é 70634653 e o switch cai no padrão enquanto os limiares retornam 4. A mesma diferença restrita de 0 a 109: unsat, razão pela qual a grade da lição 36 não pôde vê-la. Para `percent_change`, `before == 3` com resultado -133 é sat com `after = 1073741823`, a célula de overflow da lição 36, e a busca limitada encontra uma segunda testemunha dentro do seu domínio, `after = -1`, onde `(-1 - 3) * 100 / 3` trunca para -133 sem overflow algum.

## Construa na prática

Execute a demo:

```bash
cd phases/13-tools-and-protocols/44-binary-diffing-and-symbolic-execution
python3 code/main.py
```

A saída é um único relatório JSON. `diffs` guarda as correspondências de arquivo objeto e imagem carregada para `-O0` contra `-O1` e `-O1` contra `-O2`, além do par `-O0` na ordem BinDiff. `toolComparison` coloca o estágio da lição ao lado do veredicto e razão do radiff2 e dos correlatores do Ghidra para cada função. `patch` é o caso `grade_case10_wrong.o`. `radare2Ratios` reproduz os números do radiff2, `gradeRelocationCase` mostra o layout e os dois deslocamentos e `symbolic` guarda os caminhos, classes e contagens de explosão.

Leia `code/main.py` nesta ordem:

1. `ElfObject` lê seções, símbolos e registros `.rela.*`. `parse_listing()` lê o texto de `llvm-objdump`.
2. `jump_table_targets()` e `build_cfg()` dão blocos alcançáveis e arestas tipadas. `FunctionRecord.signatures()` constrói as cinco assinaturas.
3. `load_image()` dispõe as seções alocadas e aplica `S + A - P` e `S + A`.
4. `match_functions()` é o comparador em estágios. `levenshtein()` e `radare2_ratio()` dão a similaridade.
5. `parse_radiff2()` e `parse_ghidra_vt()` leem as saídas capturadas das ferramentas para a comparação.
6. `evaluate()`, `substitute()` e `BoundedSearch` são a semântica de expressões e o solver.
7. `execute()` enumera caminhos. `solve_returns()` pede a cada folha um conjunto de entradas.
8. `grade_ir_o0()`, `grade_ir_o1()`, `percent_change_ir_o1()` e `total_ir_o1()` são os lifts manuais com seus endereços de instrução.

Existem mais três comandos. `python3 code/main.py diff A.o B.o` faz diff de dois objetos cujas listagens ficam ao lado deles, e `--image` faz diff de suas imagens carregadas. `python3 code/main.py paths grade O0` imprime os caminhos e classes de uma função, `paths total 8` o loop com um limite. `python3 code/main.py figure-data` imprime os dados que a figura interativa incorpora.

## Use na prática

Use o differ e o executor nesta ordem em duas compilações do seu próprio programa.

1. Capture uma listagem para cada objeto e deixe `function_record()` verificá-la contra os bytes. Corrija a listagem antes de qualquer outra coisa.
2. Faça o diff dos arquivos objeto primeiro. Leia o estágio de cada correspondência e trate correspondências por formato de grafo de fluxo como sugestões até que uma segunda assinatura concorde.
3. Faça o diff das imagens carregadas. Uma função que cai de bytes exatos para bytes mascarados moveu-se em relação aos seus dados, e a aritmética de deslocamento nomeia a seção que se moveu.
4. Para cada correspondência, compare as tabelas referenciadas. Mesmo código com constantes diferentes é uma função modificada.
5. Execute o estágio de nomes e compare. Quando a compilação tiver símbolos, execute a ordem BinDiff e use o resultado estrutural apenas para avaliar os estágios.
6. Quando uma ferramenta relatar uma razão, descubra quais bytes entraram nela antes de compará-la com a sua.
7. Para a função cujas entradas você quer, escreva a IR com um endereço por instrução, execute `execute()` com um limite em todo contador de loop simbólico e resolva cada folha. Relate o limite junto com o resultado.
8. Execute a mesma consulta pelo angr ou z3 quando estiverem disponíveis e compare os limites das classes. Uma amostra é um modelo.

## Laboratório interativo

### Lab A: cinco assinaturas à mão

A partir do diretório `code`, abra o Python:

```bash
cd phases/13-tools-and-protocols/44-binary-diffing-and-symbolic-execution/code
python3 -q
```

Execute:

```python
from main import *
grade = {r.name: r for r in fixture_records("ledger-x86_64-O1.o")}["grade"]
grade.raw.hex(" ")
grade.masked_bytes() == grade.raw
grade.mnemonics
grade.cfg_shape()
grade.signatures()
```

Anote os quatro bytes no deslocamento 0x26 da função antes de imprimir `grade.raw`. Depois execute as mesmas linhas em `grade` de `ledger-x86_64-O0.o` e conte as arestas `table` em `grade.edges`.

### Lab B: veja a relocação quebrar o hash de bytes

```python
case = grade_relocation_case()
case["layout"]
case["displacements"], case["rodataShift"]
case["objectBytesEqual"], case["imageBytesEqual"], case["maskedImageBytesEqual"]
```

Calcule `0x100110 + 0x14 - 0x10003a` no papel antes de ler `displacements`. Depois mude a base em `load_image()` para 0x400000 e confirme que os deslocamentos não mudam, porque ambos os operandos se movem juntos.

### Lab C: a falsa correspondência e a ordem que a evita

```python
report = diff_fixtures("ledger-x86_64-O1.o", "ledger-x86_64-O2.o")
[(m.left.name, m.right.name, m.stage) for m in report.matches]
report = diff_fixtures("ledger-x86_64-O0.o", "ledger-x86_64-O1.o")
[(m.left.name, m.right.name, m.stage, m.names_agree) for m in report.matches]
report = diff_fixtures("ledger-x86_64-O0.o", "ledger-x86_64-O1.o", stages=BINDIFF_ORDER)
[(m.left.name, m.right.name, m.stage) for m in report.matches]
```

Imprima `records(...)["percent_change"].cfg_shape()` para `-O0` e `grade_label` para `-O1` e leia as duas sequências de graus. Em seguida escreva um sexto estágio que faça hash dos mnemônicos ordenados, de modo que a ordem não importe mais, e veja se ele os separa.

### Lab D: caminhos e o limite

```python
report = grade_paths("O0")
[(p["trace"], p["condition"], p["returns"]) for p in report["paths"]]
report["returns"]["4"]
total_paths(2), total_paths(4), total_paths(8)
total_paths(64, step_limit=24)["truncated"]
```

Mude `SCORE_DOMAIN` para `range(0, 110)` e reexecute `grade_paths("O0")`. A classe para 0 encolhe para 60 entradas e as duas verificações cruzadas continuam valendo. Depois defina o domínio como `range(90, 100)` e leia quais folhas não têm modelo algum.

## Laboratório prático

Execute o BinDiff nas fixtures e compare-o com os três resultados que você já tem.

Requisitos:

- Instale a extensão BinExport no Ghidra 12.1.4 e exporte os três programas ledger. Registre a tag de lançamento do BinExport e a versão do Ghidra.
- Instale a linha de comando do BinDiff 8 e produza os resultados de `-O0` versus `-O1` e `-O1` versus `-O2` com a opção similarity-only.
- Capture a similaridade e confiança por função em `code/fixtures/` com os comandos exatos em `build_fixtures.sh`.
- Estenda `tool_comparison()` com uma coluna `bindiff` e adicione um teste que compare o conjunto casado do BinDiff em `-O1` versus `-O2` com o conjunto de bytes mascarados da lição.
- Escreva um parágrafo que nomeie o algoritmo que o BinDiff usou para `grade` e se ele comparou imagens carregadas.

Sucesso significa que a demo imprime quatro colunas de ferramenta por função e o novo teste declara uma igualdade ou uma diferença explicada.

## Artefato da lição

Esta lição inclui `outputs/skill-binary-diffing-and-symbolic-execution.md`. Use-o para transformar duas compilações e uma função em um diff em estágios com uma qualidade declarada por correspondência, uma explicação de toda função não casada ou alterada e um relatório de caminhos com um conjunto de entradas resolvido por folha e o limite que o produziu.

## Verifique na prática

Execute a demo e a suíte:

```bash
cd phases/13-tools-and-protocols/44-binary-diffing-and-symbolic-execution
python3 code/main.py
python3 -m unittest discover -s code/tests -v
```

A verificação deve provar:

- as tabelas de símbolos dão as quatro funções com tamanhos 46, 118, 66, 39 em `-O0`, 16, 46, 31, 63 em `-O1` e 16, 46, 140, 63 em `-O2`
- os registros `.rela.text` do objeto `-O1` descrevem como `llvm-objdump -r` os imprime
- toda instrução listada está dentro da extensão do seu símbolo e seus bytes igualam o objeto, e um byte alterado levanta erro
- `total` em `-O1` tem cinco blocos, cinco arestas e um auto-loop, e sua string de formato é determinística
- `grade` em `-O0` recupera cinco alvos de tabela de saltos de `.rela.rodata` e tem oito blocos e onze arestas
- sem a tabela, `grade` em `-O0` alcança 82 bytes em quatro blocos
- `percent_change` em `-O0` e `grade_label` em `-O1` têm o mesmo formato de quatro blocos
- hashes exatos e mascarados concordam em toda função de um objeto relocável
- `-O1` e `-O2` compartilham bytes para três funções, `-O0` e `-O1` não compartilham nenhum
- a tabela referenciada de `grade` lê `1, 2, 3, 4, 4` e a da candidata lê `1, 2, 3, 4, 3`
- o carregador posiciona `.text`, `.rodata` e `.rodata.str1.1` onde o Ghidra os posicionou em ambos os programas
- `R_X86_64_PC32` é escrito como `S + A - P` e dá deslocamento 122, e entradas `R_X86_64_64` em `.data` recebem endereços de string
- os bytes de `grade` concordam nos objetos e diferem nas imagens por um deslocamento de 0x70, e o mascaramento restaura a correspondência
- `-O1` versus `-O2` casa três funções em bytes exatos e `total` por nome; a visão de imagem casa `grade` por bytes mascarados com similaridade 1 - 1/46
- a ordem da lição produz uma correspondência falsa de formato de grafo de fluxo em `-O0` versus `-O1`, e a ordem BinDiff casa todas as quatro por nome
- a candidata de patch casa nos bytes e falha nos dados referenciados
- a razão de Levenshtein reproduz 0.130435, 0.106061, 0.269841, 0.171429, 0.426829 sobre 82 bytes, e as razões de bytes relocados que o radiff2 imprime com relocações aplicadas
- o conjunto MATCH do radiff2 iguala o estágio de bytes exatos, e os correlatores de bytes e instruções do Ghidra igualam os conjuntos exato e mascarado da visão de imagem
- o Ghidra encontrou apenas nomes em `-O0` versus `-O1`, com similaridade 1.0 e confiança 10.0 em cada correspondência
- a IR levantada à mão cobre cada instrução listada uma vez, e o avaliador segue semântica C
- `grade` tem cinco caminhos em `-O0` com as condições de switch e dois em `-O1` com as mesmas classes
- as classes limitadas 60 a 69, 70 a 79, 80 a 89, 90 a 109 igualam as do angr em todos os três níveis e as do z3, com 5 e 2 estados `deadended` e o intervalo de alcançar-um-bloco 90 a 109
- as duas verificações cruzadas não têm modelo no limite, no angr ou no z3, e o z3 prova a listagem igual ao switch do código-fonte
- todo modelo de `percent_change` da busca limitada, angr e z3 avalia para o valor solicitado
- `total` dá 3, 5, 9 caminhos com as somas triangulares, o mesmo que o angr, e o teto de passos retorna 22 e trunca 2
- os dados da figura carregam ambas as visões, os números de relocação e cinco folhas com seus conjuntos de entradas, e o módulo do site incorpora os mesmos dados

## Modos de falha em produção

| Falha | O que a ferramenta fraca relata | O que a análise deve provar |
|---|---|---|
| Hash de bytes em uma imagem carregada | "grade modificada" entre duas compilações com código idêntico | O deslocamento do campo, os dois deslocamentos e a mudança de seção; o hash mascarado casa |
| Hash mascarado em um objeto relocável | "mascarar não fez diferença" | Os campos já eram zero; os registros de relocação e as constantes referenciadas carregam a mudança |
| Formato de grafo de fluxo sozinho | Um par confiante de funções não relacionadas | Uma segunda assinatura concorda, ou os nomes contradizem e a correspondência é descartada |
| Nomes antes da estrutura em uma compilação stripped | Nada casa | Os estágios estruturais com suas qualidades, e a lista de não casadas |
| Uma razão comparada entre ferramentas | "radiff2 diz 0,43 e a lição diz 0,30" | Quais bytes cada lado usou na impressão digital; 82 bytes sem relocações, 118 com |
| Mesmo código, constante diferente | "correspondência exata" | A tabela lida através da relocação e a verificação de limites |
| Um modelo relatado como a entrada | "a pontuação é 90" | A classe 90 a 109 com sua contagem, e o limite em que foi encontrada |
| Busca limitada relatada como unsat | "nenhuma entrada dá -133" | Unsat apenas dentro do limite; o z3 encontra 1073741823 fora dele |
| Loop simbólico sem limite | Um timeout | O limite ou o teto, os caminhos retornados, truncados e nunca iniciados |
| Ferramenta fechada descrita como executada | Números sem captura | Um arquivo de captura com o comando e a versão, ou uma frase dizendo apenas documentação |

## Regra operacional

Case em uma assinatura por vez, aceite apenas valores únicos nos dois lados e mantenha o estágio e sua qualidade junto com a correspondência. Faça o diff dos objetos e das imagens carregadas e explique toda função que muda de estágio entre os dois. Enumere caminhos com um solver em cada desvio, limite todo loop simbólico e relate um conjunto de entradas com seu limite. Um único modelo sem limite é uma amostra.

## Leitura complementar

- [BinDiff concepts: matching strategy, algorithms, and quality ratings](https://github.com/google/bindiff/blob/main/docs/concepts.md)
- [BinDiff repository and the v8 open-source release](https://github.com/google/bindiff/releases/tag/v8)
- [BinExport README: IDA Pro, Binary Ninja, and Ghidra exporters](https://github.com/google/binexport)
- [Flake, "Structural Comparison of Executable Objects" (DIMVA 2004) and Dullien, Rolles, "Graph-based comparison of Executable Objects" (SSTIC 2005), shipped in the BinDiff repository](https://github.com/google/bindiff/tree/main/docs/papers)
- [Diaphora README and heuristics source](https://github.com/joxeankoret/diaphora)
- [Ghidra Version Tracking correlators help page](https://github.com/NationalSecurityAgency/ghidra/blob/master/Ghidra/Features/VersionTracking/src/main/help/help/topics/VersionTrackingPlugin/VT_Correlators.html)
- [Ghidra Auto Version Tracking help page](https://www.ghidradocs.com/11.0_PUBLIC/help/VersionTracking/help/topics/VersionTrackingPlugin/VT_AutoVT.html)
- [Ghidra 12.1.4 release](https://github.com/NationalSecurityAgency/ghidra/releases)
- [Binary Ninja 6.0 "Krypton" release notes](https://binary.ninja/2026/09/03/binary-ninja-6.0-krypton.html) and [Binary Similarity user guide](https://docs.binary.ninja/guide/similarity.html)
- [radare2 book: radiff2](https://book.rada.re/tools/radiff2/intro.html) and [radare2 6.2.4 source](https://github.com/radareorg/radare2/releases/tag/6.2.4)
- [King, "Symbolic execution and program testing" (CACM 1976)](https://dl.acm.org/doi/10.1145/360248.360252)
- [Baldoni et al., "A Survey of Symbolic Execution Techniques" (ACM Computing Surveys 2018)](https://dl.acm.org/doi/10.1145/3182657)
- [Cadar, Sen, "Symbolic execution for software testing: three decades later" (CACM 2013)](https://dl.acm.org/doi/10.1145/2408776.2408795)
- [Cadar, Dunbar, Engler, "KLEE: Unassisted and Automatic Generation of High-Coverage Tests for Complex Systems Programs" (OSDI 2008)](https://www.usenix.org/legacy/events/osdi08/tech/full_papers/cadar/cadar.pdf) and [KLEE 3.2 release](https://github.com/klee/klee/releases/tag/v3.2)
- [Shoshitaishvili et al., "SoK: (State of) The Art of War: Offensive Techniques in Binary Analysis" (IEEE S&P 2016)](https://oaklandsok.github.io/papers/shoshitaishvili2016.pdf)
- [angr documentation: loading, simulation managers, and the simulation pipeline](https://docs.angr.io/en/latest/core-concepts/toplevel.html) and [angr 10.0.3 on PyPI](https://pypi.org/project/angr/)
- [Z3 5.1.0 release](https://github.com/Z3Prover/z3/releases/tag/z3-5.1.0)
- [Triton dynamic binary analysis library](https://github.com/JonathanSalwan/Triton)
- [System V Application Binary Interface, AMD64 Architecture Processor Supplement, Table 4.9: Relocation Types](https://gitlab.com/x86-psABIs/x86-64-ABI)
