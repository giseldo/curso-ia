# Reconstruir e provar igualdade: testes diferenciais, comparação de bytes e o ciclo de evidências

> Passar nos seus testes prova concordância apenas nos seus testes, então igualdade exige uma grade que alcance todas as bordas e bytes que coincidam depois do mascaramento de relocação.

**Tipo:** Construção
**Linguagens:** Python, C, TypeScript
**Pré-requisitos:** Fase 13 · 34 (elevação para pseudocódigo), Fase 13 · 35 (evidência, confiança e incógnitas)
**Tempo:** ~110 minutos

## Objetivos de aprendizagem

- Escrever uma reconstrução a partir da listagem de instruções e nomear o registro de evidência de onde ela veio.
- Construir uma grade de entradas com uma classe por risco: guarda de zero, valores negativos, divisão com truncamento, overflow de 32 bits e uma armadilha de divisão.
- Executar o original e a reconstrução no mesmo programa e registrar cada célula, inclusive uma armadilha (trap).
- Recompilar a reconstrução com as flags originais e comparar os bytes da função depois de mascarar os campos de relocação.
- Ler as constantes para as quais uma relocação aponta e compará-las, para que um literal errado não passe.
- Conduzir o servidor MCP do rea a partir de um pequeno cliente stdio e registrar cada passo com seu id de evidência.
- Emitir um registro de prova fail-closed cujo id é um hash sobre suas afirmações e seus vínculos de evidência.

## O problema

Você pediu ao rea o dossiê da função `percent_change` no nosso fixture `ledger-x86_64-O1.o`. O Ghidra 12.1.4 devolveu pseudocódigo, e o agente escreveu este C a partir dele:

```c
int percent_change(int before, int after) {
    if (before == 0) return 0;
    return (int)(((long)after - before) * 100 / before);
}
```

Quatro testes passam: `(100, 150)` dá 50, `(200, 100)` dá -50, `(0, 5)` dá 0, `(50, 100)` dá 100. O agente também reconstruiu `grade` como quatro `if` em 90, 80, 70 e 60. Mais seis testes passam. O relatório diz "verificado".

Esse relatório não responde a nenhuma destas perguntas:

- O que o original retorna quando `(after - before) * 100` não cabe em 32 bits?
- O que o original retorna para uma nota 110?
- A reconstrução compila para os mesmos 16 bytes do original?
- Quando duas funções compiladas têm os mesmos bytes, as relocações delas apontam para as mesmas constantes?
- De qual registro de evidência a reconstrução veio, e o agente leu a listagem ou o pseudocódigo?
- Que status a prova recebe em um host sem compilador C?

Todo alvo nesta lição é um programa que nós escrevemos e compilamos. As regras de escopo e legalidade da lição 32 valem sem alteração.

```figure
re-36-prove-equal
```

## O que a evidência diz

O loop do agente em `code/main.py` fez seis chamadas ao rea 6.5.0 via stdio. A execução gravada está em `code/fixtures/runs/agent-run.json`. O servidor respondeu a `initialize` com a versão de protocolo `2025-11-25`. Três chamadas devolveram registros de Evidence:

| Passo | Ferramenta | Tempo | Id de evidência |
|---|---|---|---|
| 2 | `analyze_function percent_change` | 6,31 s | `ev_e88b10dc0c6400e51bb6f7fdc3eaea8d2c97cc02463f0db3e6afeefc273197cd` |
| 3 | `analyze_function grade` | 0,02 s | `ev_67b6d3f992eaf49a2e16de084b6ebfdd9884e8c5c7f75e175b7bb20f4f748ce1` |
| 4 | `read_bytes 0x1000b4, 20` | 0,00 s | `ev_c26146cfedf4c1ee146d8ff00cfa9a5d3f5335bdd9c97ccf4e1af5f6ea3ed6bc` |

A primeira chamada pagou pela importação e pela análise automática do Ghidra. Cada registro carrega `confidence: "observed"`, `authority: "shipped-artifact"` e o SHA-256 do objeto, `9a4a8082ba5e285a732552981a6935e0c5255725664f380e37c44ebfb04d803f`. O Ghidra carrega o objeto relocável com `.text` em `0x100000`, então `percent_change` fica em `0x100000` e `grade` em `0x100010`.

O pseudocódigo de `percent_change` é de onde veio o `long`:

```c
undefined1  [16] percent_change(int param_1,int param_2,ulong param_3)
{
  long lVar1;
  undefined1 auVar3 [16];
  if (param_1 != 0) {
    lVar1 = (long)((param_2 - param_1) * 100);
    auVar3._0_8_ = lVar1 / (long)param_1 & 0xffffffff;
    auVar3._8_8_ = lVar1 % (long)param_1 & 0xffffffff;
    return auVar3;
  }
  ...
}
```

O decompilador viu `cltd` e `idivl` escreverem tanto `edx` quanto `eax` e modelou um valor de retorno de 16 bytes com uma divisão de 64 bits. A listagem no mesmo registro diz algo mais simples:

```
0x100000: TEST EDI, EDI
0x100002: JZ 0x0010000d
0x100004: SUB ESI, EDI
0x100006: IMUL EAX, ESI, 0x64
0x100009: CDQ
0x10000a: IDIV EDI
0x10000c: RET
0x10000d: XOR EAX, EAX
0x10000f: RET
```

Toda operação tem 32 bits de largura. `IMUL EAX, ESI, 0x64` multiplica em 32 bits e mantém a metade baixa. `CDQ` estende o sinal de `eax` para `edx`, e `IDIV EDI` divide o par de 64 bits por um divisor de 32 bits. Uma reconstrução que siga a listagem é `100 * (after - before) / before` em `int`.

O registro de `grade` tem o mesmo formato. O pseudocódigo nomeia uma tabela, `*(uint *)(&DAT_001000b4 + (ulong)uVar2 * 4)`, e uma expressão padrão ilegível construída a partir de `0x66666667`. A listagem mostra a divisão por 10 como `IMUL RAX, RAX, 0x66666667`, `SAR RCX, 0x22`, `SHR RAX, 0x3f`, `ADD ECX, EAX`. Depois `ADD ECX, -0x6`, `CMP ECX, 0x4` e `JA` mantêm as dezenas de 6 a 10. `XOR EAX, EAX` antes da comparação é o valor padrão 0. `LEA RCX, [0x1000b4]` e `MOV EAX, dword ptr [RCX + RAX*0x4]` leem uma tabela de cinco entradas de 4 bytes.

O passo 4 leu esses 20 bytes: `01000000 02000000 03000000 04000000 04000000`. A tabela é `1, 2, 3, 4, 4` para as dezenas 6, 7, 8, 9, 10. Esse é o `switch` em `ledger.c`, com `case 10` e `case 9` compartilhando o valor 4.

As duas provas nas próprias páginas de evidência do rea começaram pela listagem e por `read_bytes` de constantes. O primeiro pseudocódigo do DX-Ball era `FUN_00406400(void)` sem entrada na pilha, e a visão de instruções o corrigiu. Leia a listagem primeiro. Cite o id do registro e só então escreva o C.

## Escreva os candidatos

A pasta `code/fixtures/candidates/` guarda oito reconstruções, uma função por arquivo. Quatro seguem a listagem ou compilam para o mesmo código. Quatro são plausíveis e erradas, ou erradas de um modo que um teste escrito à mão encontra.

| Arquivo | Fonte | O que faz |
|---|---|---|
| `percent_change_mul_first.c` | `100 * (after - before) / before` | a listagem em C |
| `percent_change_split.c` | `(after * 100 - before * 100) / before` | texto diferente, mesmos bytes depois que o clang faz o folding |
| `percent_change_wide.c` | `(int)(((long)after - before) * 100 / before)` | o `long` do pseudocódigo, divide antes de dar a volta (wrap) |
| `percent_change_div_first.c` | `(after - before) / before * 100` | divide primeiro, então o arredondamento difere |
| `grade_switch.c` | `switch (score / 10)` com os cinco casos | a fonte original |
| `grade_table.c` | `unsigned slot = score / 10 - 6; slot < 5 ? points[slot] : 0` | a listagem em C |
| `grade_thresholds.c` | `if (score >= 90) return 4; ...` | sem limite superior na faixa mais alta |
| `grade_case10_wrong.c` | `case 10: return 3;` | uma entrada da tabela errada |

Cada arquivo compila com o comando do fixture, `clang -target x86_64-unknown-linux-gnu -O1 -fno-asynchronous-unwind-tables -c`. Os objetos compilados estão commitados ao lado das fontes para que os testes rodem em um host sem clang.

## Perna um: executar e comparar

A definição de teste diferencial de McKeeman, de 1998, exige "dois ou mais sistemas comparáveis" alimentados com "casos de teste gerados mecanicamente", e trata um resultado diferente, um travamento ou uma falha como candidato a bug. Ele nomeou a parte difícil: "O problema mais feio nos testes é avaliar o resultado de um teste." Aqui, a função original é o oráculo. Não precisamos saber a resposta certa. Precisamos que o original e a reconstrução não discordem em lugar nenhum de uma grade que alcance todos os riscos.

### Projete a grade

`input_grid()` em `code/main.py` constrói 92 células. Para `percent_change`, ela pega todos os pares de dez valores de `before` e sete valores de `after`:

```
before: 0, 1, -1, 3, -3, 7, 100, -100, 2147483647, -2147483648
after:  0, 5, -5, 105, 536870911, 2147483647, -2147483648
```

Para `grade`, ela pega 22 notas: os dois lados de cada borda de faixa, negativos, 0, 110 e os dois limites de `int`. `classify()` etiqueta cada célula. Overflow tem 32 células, negativo 17, fronteira 14, simples 12 e guarda de zero 7. Truncamento negativo tem 5, arredondamento 2, além do switch 2 e armadilha 1.

Cada classe existe por um motivo. As células de guarda de zero checam o desvio `TEST EDI, EDI`. As células negativas checam a divisão com truncamento: C e `idiv` arredondam em direção a zero, então `-9 / 10` é 0 e `-10 / 10` é -1. As células de arredondamento checam que a multiplicação acontece antes da divisão, então `(105 - 100) * 100 / 100` é 5 e não 0. As células de overflow fazem `(after - before) * 100` exceder 32 bits. A única célula de armadilha faz o produto com wrap ser igual a `INT_MIN` com `before` igual a -1.

Yang, Chen, Eide e Regehr construíram o Csmith para gerar programas sem comportamento indefinido. Uma discordância de oráculo sobre comportamento indefinido é ruído, nunca um relatório de bug. Overflow com sinal é indefinido em C. Nosso oráculo é um objeto compilado com um comportamento fixo, então as células de overflow estão no escopo. A lição é saber quais células se apoiam no padrão e quais se apoiam nos bytes compilados.

### O driver e a armadilha

`code/driver.c` lê uma célula por linha da entrada padrão e imprime as entradas, o resultado do original e o resultado da reconstrução. `build_harness()` compila o candidato com `-Dpercent_change=cand_percent_change -Dgrade=cand_grade`, de modo que as duas versões são ligadas em um único programa com nomes diferentes. Em um host Linux x86-64, o original é o próprio objeto do fixture. Em qualquer outro host, é `ledger.c` compilado nativamente, e o relatório registra `original_kind: fixture-source`.

O driver instala um handler de `SIGFPE` com `sigsetjmp` e `siglongjmp`. Para `before = -1` e `after = 536870911`, a diferença é 536870912 e o produto de 32 bits dá a volta para -2147483648. Em x86-64, `idiv` com esse dividendo e divisor -1 levanta a exceção de erro de divisão. O quociente não cabe em 32 bits (Intel SDM Volume 2, IDIV). O handler transforma isso no valor registrado `trap`.

Em AArch64, `sdiv` não tem armadilha e retorna -2147483648 para os mesmos operandos. Nossa execução em um Mac arm64 registrou exatamente isso. O oráculo depende da arquitetura, e o relatório diz qual rodou.

### Resultados

`prove_behaviour(PLAUSIBLE)` constrói a reconstrução com `long` e a reconstrução com limiares. Os dez casos ingênuos passam. A grade falha em 28 células:

| Função | Entradas | Classe | Original | Reconstrução |
|---|---|---|---|---|
| `percent_change` | 3, 2147483647 | overflow | -133 | -1431655899 |
| `percent_change` | 100, 2147483647 | overflow | -101 | 2147483547 |
| `percent_change` | 2147483647, 5 | overflow | 0 | -99 |
| `grade` | 110 | além do switch | 0 | 4 |
| `grade` | 2147483647 | além do switch | 0 | 4 |

Todas as 26 falhas de `percent_change` são células de overflow com `|before| > 1`. Para `before` igual a 1 ou -1, o quociente de 64 bits trunca de volta para o valor com wrap, então essas células concordam por acaso. O `grade` com limiares falha porque o switch original não tem caso para dezenas de 11 em diante, e `110 / 10` é 11.

`prove_behaviour(EQUAL)` constrói `percent_change_mul_first.c` e `grade_switch.c`. Todas as 92 células concordam. `percent_change_div_first.c` falha em dois dos quatro casos ingênuos, o único caso que um teste escrito à mão encontra.

`oracle_disagreements()` verifica uma segunda coisa. `percent_change_model()` e `grade_model()` são modelos em Python da listagem, com `wrap32()` para a multiplicação de 32 bits e `idiv32()` para a regra da arquitetura. O relatório compara o modelo com o original observado em cada célula. Zero discordâncias significa que o modelo e o binário concordam em todas as células. O modelo é evidência derivada e a execução é evidência observada. O relatório as mantém em campos separados.

## Perna dois: recompilar e comparar

Comportamento em uma grade é uma perna. A segunda pergunta se a reconstrução, compilada com o mesmo compilador e as mesmas flags, produz os mesmos bytes. O projeto DX-Ball reportou "63 bytes coincidentes" para seu helper. O projeto TH04 reportou uma coincidência de 2.139 bytes. Cada um usou o compilador de sua própria época. O rea em si não consegue fazer isso. Seu `compare_functions` faz diff de linhas do texto do provedor e anexa a limitação "Assembly is opaque provider text; relocation normalization is unavailable."

### Leia o objeto

`ElfObject` em `code/main.py` lê um objeto relocável ELF64 com `struct.unpack_from`. Ele checa o magic, a classe de 64 bits, dados little-endian, `e_machine` 62 e `e_type` 1. Depois percorre os cabeçalhos de seção, a tabela de strings, `.symtab` e toda seção `.rela`. No fixture, `percent_change` começa no offset 0 de `.text` com tamanho 16 e `grade` em `0x10` com tamanho 46. `total` começa em `0x40` com tamanho 31 e `grade_label` em `0x60` com tamanho 63.

Os 16 bytes de `percent_change` são `85 ff 74 09 29 fe 6b c6 64 99 f7 ff c3 31 c0 c3`. A função não tem relocações. `grade` tem uma: offset `0x26` dentro da função, tipo `R_X86_64_PC32`, símbolo `.rodata`, addend `0x10`. Ela pertence ao `leaq` de 7 bytes no offset `0x23`, cujos últimos quatro bytes são o campo de deslocamento.

### Mascare e depois compare os registros

Em um objeto RELA, o addend vive no registro de relocação, e os quatro bytes do campo são zero. O candidato `grade_switch.o` também guarda zero ali. Uma comparação simples de bytes passa enquanto as duas relocações nomeiam lugares diferentes. `mask_relocations()` zera o campo nos dois lados de qualquer forma, para que o mesmo método valha para objetos REL e para Mach-O, onde o campo carrega o addend.

Depois, `prove_bytes()` compara os registros de relocação por offset, tipo e seção de destino. O original diz `.rodata+0x10` e o candidato diz `.rodata-0x4`. O addend difere porque o objeto candidato não tem uma tabela `labels.rel` na frente da sua tabela do switch. Um addend diferente é um offset diferente, não uma função diferente.

### Leia as constantes para as quais a relocação aponta

Para um campo relativo ao PC que termina sua instrução, a CPU soma o endereço da próxima instrução, então o destino é símbolo mais addend mais 4. No original isso é `.rodata+0x14`, e no candidato é `.rodata+0x0`. `read_table()` lê cinco entradas de 4 bytes ali. Ambas contêm `1, 2, 3, 4, 4`.

A contagem cinco vem da listagem: `CMP ECX, 0x4` com `JA` admite índices de 0 a 4, e `[RCX + RAX*0x4]` lê 4 bytes por índice. `CLAIMS` em `code/main.py` registra esse formato para `grade` e registra zero relocações para `percent_change`.

Esta etapa existe por causa de um bug que o projeto TH08 documentou. Sua comparação antiga "replayed the target address into the instruction's relocation field, then compared instruction bytes without checking the floating-literal data at that address. Source `0.0` could therefore appear exact against target `128.0`." A correção auditou 1.548 referências a literais de ponto flutuante e corrigiu mais doze. `grade_case10_wrong.c` é a nossa versão desse bug. Seus 46 bytes de código são iguais aos do original, seu registro de relocação tem o mesmo formato, e sua tabela é `1, 2, 3, 4, 3`. Só a checagem de constantes o reprova.

### Resultados

| Candidato | Tamanho | Bytes mascarados | Registros de relocação | Tabela | Status |
|---|---|---|---|---|---|
| `percent_change_mul_first` | 16 vs 16 | iguais | nenhum | nenhuma | passa |
| `percent_change_split` | 16 vs 16 | iguais | nenhum | nenhuma | passa |
| `percent_change_wide` | 16 vs 26 | tamanho difere | nenhum | nenhuma | falha |
| `percent_change_div_first` | 16 vs 18 | tamanho difere | nenhum | nenhuma | falha |
| `grade_switch` | 46 vs 46 | iguais | mesmo formato | `1,2,3,4,4` em ambos | passa |
| `grade_table` | 46 vs 46 | iguais | mesmo formato | `1,2,3,4,4` em ambos | passa |
| `grade_thresholds` | 46 vs 39 | tamanho difere | 1 vs 0 | nenhuma | falha |
| `grade_case10_wrong` | 46 vs 46 | iguais | mesmo formato | `1,2,3,4,4` vs `1,2,3,4,3` | falha |

Dois resultados merecem um segundo olhar. `percent_change_split.c` tem texto-fonte diferente e bytes idênticos, porque o clang trata overflow com sinal como indefinido e faz o folding de `after * 100 - before * 100` em uma única multiplicação. `grade_table.c` também coincide byte a byte, então o compilador chegou à mesma tabela a partir de um índice de array e de um `switch`. Uma coincidência de bytes prova que este compilador, com estas flags, produziu o mesmo código a partir do candidato. Não prova que o candidato é o texto-fonte original.

Tamanho é um diagnóstico, não um critério de aceitação. As páginas de evidência do rea registram um candidato de 1.825 bytes com o comprimento certo e 467 bytes diferentes. A reconstrução `wide` tem 26 bytes porque `movslq`, `imulq`, `cqto` e `idivq` substituíram as formas de 32 bits. A listagem já tinha nos dito a largura antes de qualquer compilação.

## O loop do agente sobre o rea

Sessenta e cinco das ferramentas MCP do rea não têm comando de CLI, e `verify_reconstruction` é uma delas. `McpStdioClient` em `code/main.py` é o menor cliente que as alcança. Ele inicia `npx -y rea-agents@6.5.0 mcp`, escreve uma requisição JSON-RPC por linha no stdin e lê um objeto JSON por linha do stdout em uma thread. Envia `initialize` com a versão de protocolo `2025-11-25`, depois `notifications/initialized`, depois `tools/call`. O prazo padrão por chamada é 330 s, o mesmo número que o rea permite para um cold start do Ghidra.

`agent_loop()` faz as seis chamadas e registra cada uma:

```json
{
  "step": 2,
  "tool": "analyze_function",
  "arguments": {"procedure": "percent_change"},
  "seconds": 6.31,
  "is_error": false,
  "evidence_id": "ev_e88b10dc0c6400e51bb6f7fdc3eaea8d2c97cc02463f0db3e6afeefc273197cd",
  "confidence": "observed",
  "authority": "shipped-artifact",
  "limitations": ["Resolved reference metadata identifies computed, indirect, external, call, jump, and data edges; unresolved targetless flows remain unknown, and function classifications distinguish thunks and externals.", "..."],
  "result_sha256": "..."
}
```

Os registros de Evidence completos ficam armazenados sob seus ids no mesmo arquivo. O pseudocódigo e a listagem de onde veio a reconstrução fazem parte do fixture. `table_address()` encontra o operando `LEA` na listagem de `grade` e o entrega a `read_bytes`. `open_binary`, `get_evidence_bundle` e `close_binary` não devolvem registro de Evidence e são gravados com id nulo.

`run_agent(live=True)` conduz o rea quando `npx` está no path e `GHIDRA_INSTALL_DIR` nomeia um diretório. Caso contrário, reproduz o fixture e avisa isso no stderr. Os testes vão um passo além. `code/tests/fake_rea_server.py` é um servidor substituto que responde a cada `tools/call` com o registro gravado para a mesma ferramenta e os mesmos argumentos. O cliente e o loop rodam contra ele a cada execução de teste, sem rea, Ghidra ou Java instalados.

### O que o verificador do rea pode e não pode dizer

`verify_reconstruction`, do rea, recebe afirmações que apontam para Evidence de comparação e devolve pass, fail ou unknown por afirmação. Sua limitação fixa diz "Pass means every declared claim passed; it does not establish global implementation equivalence." Uma afirmação sobre uma função compara texto do provedor vindo de `compare_functions`. Uma afirmação comportamental compara duas capturas de processo gravadas vindas de `compare_process_captures`. Quando um registro de origem tem cobertura de chamadas incompleta, uma afirmação sobre chamadas é `unknown`. Nada dentro do rea compila uma função reconstruída nem a executa sobre a sua grade de entradas. As duas pernas desta lição são a parte que o rea deixa para você.

O livro de obrigações do rea espera um registro de prova com `predicate_type: "rea.reconstruction-proof"`, `operation: "verify_reconstruction_obligations"`, `confidence: "observed"` e `normalized_result.passed === true`. Nenhuma ferramenta pública do rea emite um. `build_proof()` em `code/main.py` o produz:

```json
{
  "predicate_type": "rea.reconstruction-proof",
  "operation": "verify_reconstruction_obligations",
  "confidence": "observed",
  "authority": "controlled-replay",
  "normalized_result": {
    "passed": true,
    "status": "pass",
    "claims": [
      {"claim_id": "percent_change.behaviour", "kind": "behavioral", "status": "pass", "evidence_ids": ["ev_e88b10dc..."]},
      {"claim_id": "grade.behaviour", "kind": "behavioral", "status": "pass", "evidence_ids": ["ev_67b6d3f9..."]},
      {"claim_id": "percent_change.bytes", "kind": "structural-function", "status": "pass", "evidence_ids": ["ev_e88b10dc..."]},
      {"claim_id": "grade.bytes", "kind": "structural-function", "status": "pass", "evidence_ids": ["ev_67b6d3f9..."]},
      {"claim_id": "grade.referenced-constants", "kind": "structural-function", "status": "pass", "evidence_ids": ["ev_67b6d3f9..."]}
    ]
  },
  "evidence_links": ["ev_e88b10dc...", "ev_67b6d3f9..."],
  "evidence_id": "ev_..."
}
```

O id é `ev_` mais o SHA-256 do registro sem o id, sobre JSON compacto com chaves ordenadas. `aggregate()` é fail-closed: `fail` vence, depois `unknown`, e uma lista de afirmações vazia é `unknown`. Em um host sem compilador C, as duas afirmações de comportamento são `unknown`, então o registro diz `unknown` mesmo quando as duas afirmações de bytes passam. `authority` é `controlled-replay`, porque a prova vem do nosso próprio harness e não apenas do arquivo objeto.

## O que a pesquisa diz

Liu, Raff e Micinski mediram oito sistemas de decompilação em nove configurações em 2026. Candidatos que passaram em todos os testes incluídos no benchmark ainda divergiram em entradas geradas por fuzzing. A taxa foi de 4,9 por cento no geral e de até 13 por cento para um sistema. Em 300 funções de bibliotecas do GitHub e 287 funções fundamentadas em CVEs, o modelo de refinamento mais forte elevou a taxa de build do Ghidra de 75 por cento para 90 por cento. Sobre as mesmas funções, a taxa de correspondência comportamental caiu de 74 por cento para 62 por cento. Eles rastrearam a causa até campos, tipos, callees e guardas inventados que substituíram as incógnitas visíveis que um decompilador tradicional deixa para trás.

Nosso `percent_change_wide.c` é um desses tipos inventados. O pseudocódigo ofereceu um `long`, a reconstrução o manteve, e o resultado compilou, passou em dez testes e falhou em 26 células de overflow. A reconstrução com limiares de `grade` é uma guarda inventada. Ambas contariam como reexecutáveis pela métrica do LLM4Decompile, que recompila a saída e roda as asserções do benchmark. O pseudo-C do próprio Ghidra passou em 20,12 por cento dessas asserções no HumanEval-Decompile.

O DecompileBench mediu 23.400 funções de 130 programas reais. Encontrou métodos com LLM 52,2 por cento abaixo dos decompiladores industriais em correção funcional, com pontuações de compreensibilidade mais altas.

As três provas que o campo usa são as três pernas que você pode construir. Phoenix e DREAM recompilam a saída e rodam os testes do programa original. McKeeman e Csmith rodam entradas geradas contra o original, mantendo as entradas dentro do comportamento definido. Ramos e Engler checam duas funções C com execução simbólica limitada, o que prova igualdade em todos os caminhos explorados até um tamanho de entrada. Esta lição constrói as duas primeiras. A terceira é o laboratório prático do livro de evidências da lição 35, para quando uma grade é pequena demais para merecer confiança.

## Construa na prática

Execute o harness só com a biblioteca padrão:

```bash
cd phases/13-tools-and-protocols/36-rebuild-and-prove-equal
python3 code/main.py
npx tsx code/main.ts
```

Com o clang no path, a demo compila os dois pares de candidatos e roda 92 células para cada um. Ela recompila oito candidatos, reproduz a execução do agente e emite o registro de prova. Sem o clang, lê os objetos commitados e reporta as afirmações de comportamento como `unknown`.

Formato esperado em um Mac arm64:

```json
{
  "host": "aarch64 Darwin",
  "originalKind": "fixture-source",
  "gridCells": 92,
  "plausible": {"naivePassed": true, "gridMismatches": 28, "oracleDisagreements": 0},
  "equal": {"naivePassed": true, "gridMismatches": 0, "oracleDisagreements": 0},
  "legTwo": {
    "percent_change_mul_first": {"status": "pass", "reasons": []},
    "percent_change_wide": {"status": "fail", "reasons": ["size 16 vs 26 bytes"]},
    "grade_case10_wrong": {"status": "fail", "reasons": ["referenced constants differ: [1, 2, 3, 4, 4] vs [1, 2, 3, 4, 3]"]}
  },
  "agentRun": {"mode": "replayed fixture", "server": {"name": "rea", "version": "6.5.0", "protocolVersion": "2025-11-25"}},
  "proof": {"status": "pass", "evidence_id": "ev_..."}
}
```

Leia `code/main.py` nesta ordem:

1. `wrap32()`, `c_div()`, `idiv32()` e as duas funções `*_model()` guardam a semântica de inteiros da listagem.
2. `input_grid()` e `classify()` constroem e etiquetam as 92 células.
3. `build_harness()` e `execute()` compilam um programa a partir do original, dos candidatos renomeados e de `driver.c`, e depois rodam as células.
4. `prove_behaviour()` devolve o relatório da perna um com divergências e discordâncias do modelo.
5. `ElfObject` lê cabeçalhos, símbolos e registros `.rela`. `mask_relocations()` e `read_table()` preparam a comparação.
6. `prove_bytes()` devolve o relatório da perna dois com tamanhos, intervalos mascarados, formato das relocações e tabelas.
7. `McpStdioClient` e `agent_loop()` conduzem o rea e registram cada passo.
8. `build_proof()` e `aggregate()` emitem o registro fail-closed.

## Use na prática

Para provar que uma nova função é igual, repita estes passos:

1. Busque `analyze_function` para a função e registre o id de evidência. Leia a listagem antes do pseudocódigo.
2. Escreva o candidato a partir das larguras de operação da listagem. Mantenha o nome da função original.
3. Liste toda multiplicação, soma, subtração e divisão na listagem. Adicione entradas à grade que façam cada uma dar a volta (wrap) na sua largura.
4. Adicione os dois lados de toda constante de comparação na listagem. Para `grade`, eram 6 e 4 depois da subtração.
5. Adicione todo divisor que possa gerar trap no alvo e registre qual arquitetura rodou a grade.
6. Rode as duas pernas e leia os motivos antes do status.
7. Guarde o registro de prova ao lado do candidato. Seus `evidence_links` dizem a um leitor em quais registros a afirmação se apoia.

Rode as duas pernas de novo após qualquer atualização do compilador. Uma coincidência de bytes é uma declaração sobre um compilador com um conjunto de flags.

## Laboratório interativo

### Laboratório A: o modelo e a execução

A partir do diretório `code`, abra o Python:

```bash
cd phases/13-tools-and-protocols/36-rebuild-and-prove-equal/code
python3 -q
```

Execute:

```python
from main import *
percent_change_model(3, INT_MAX)
percent_change_model(-1, 536870911, "x86_64")
percent_change_model(-1, 536870911, "aarch64")
report = prove_behaviour(PLAUSIBLE)
report.naive_passed, len(report.mismatches), report.mismatches[0]
```

A primeira chamada dá -133, o produto com wrap dividido por 3. A segunda dá `'trap'` e a terceira dá -2147483648. O relatório mostra dez casos ingênuos aprovados e 28 células da grade reprovadas. Compare `report.oracle_disagreements` com uma lista vazia.

### Laboratório B: leia o objeto

```python
obj = ElfObject(ORIGINAL_OBJECT)
grade = obj.function("grade")
grade.size, grade.data[0x26:0x2a].hex(), grade.relocations
read_table(obj, grade.relocations[0], 5, 4)
```

Os bytes do campo são `00000000`. A relocação nomeia `.rodata` com addend `0x10`, e a tabela lê `[1, 2, 3, 4, 4]`.

### Laboratório C: quebre uma constante

```python
report = prove_bytes("grade", CANDIDATES / "grade_case10_wrong.o")
report.masked_equal, report.relocations_match, report.tables_equal, report.reasons()
```

Os bytes coincidem, os registros coincidem, e as tabelas não. Agora edite `grade_case10_wrong.c` para que `case 10` volte a retornar 4, recompile com o comando do fixture e veja o status mudar para `pass`.

### Laboratório D: conduza o rea

Com o rea 6.5.0 e o Ghidra 12.1.4 instalados:

```bash
GHIDRA_INSTALL_DIR=/opt/homebrew/Cellar/ghidra/12.1.4/libexec \
JAVA_HOME=/opt/homebrew/opt/openjdk@21 \
python3 code/main.py --live
GHIDRA_INSTALL_DIR=/opt/homebrew/Cellar/ghidra/12.1.4/libexec \
JAVA_HOME=/opt/homebrew/opt/openjdk@21 \
npx tsx code/main.ts --live
```

O primeiro `analyze_function` leva vários segundos enquanto o Ghidra importa o objeto. Compare os novos ids de evidência com a execução commitada. Os mesmos bytes sob o mesmo perfil de análise dão os mesmos ids, porque o id é um hash de conteúdo que exclui o caminho do arquivo.

## Laboratório prático

Estenda as duas pernas para `total` e `grade_label` do mesmo objeto.

Requisitos:

- Para `total`, a entrada é um array e uma contagem. Construa células com contagem 0, contagem negativa, um elemento e somas que dão a volta em 32 bits.
- Para `grade_label`, a função chama `grade` inline e lê `labels.rel`, uma tabela de cinco offsets relativos de strings com suas próprias relocações em `.rela.rodata`.
- Adicione uma entrada em `CLAIMS` para `grade_label` com duas relocações e uma tabela de cinco entradas de 4 bytes, e compare as strings para as quais as entradas apontam.
- Registre em quais células o modelo e a execução discordam, se houver, e explique cada uma a partir da listagem.
- Adicione uma afirmação por perna por função ao registro de prova e mantenha o agregado fail-closed.

Sucesso significa que o registro de prova lista quatro funções, toda afirmação carrega um id de evidência, e `grade_label` falha quando uma string de rótulo difere.

## Laboratório avaliado

Cinco perguntas sobre os fixtures desta lição. Encontre cada resposta com o código que você construiu e depois escreva-a em `code/lab_answers.json`. Escreva números como números ou como strings hexadecimais como `"0x40"`, e listas como listas JSON.

1. `t1`: percent_change_model(3, 105) em x86_64.
2. `t2`: percent_change_model(0, 5) em x86_64.
3. `t3`: grade_model(100).
4. `t4`: o número de células em input_grid().
5. `t5`: o número de células da grade em que o modelo x86_64 gera trap.

Confira suas respostas:

```bash
cd phases/13-tools-and-protocols/36-rebuild-and-prove-equal
python3 code/lab.py
npx tsx code/lab.ts
```

O verificador calcula cada valor esperado a partir de `code/main.py` nos fixtures commitados. Ele imprime `PASS`, `FAIL` ou `TODO` para cada tarefa e uma pontuação, e sai com 0 somente quando as cinco passam. `python3 code/lab.py my-answers.json` verifica outro arquivo. `code/tests/test_lab.py` prova que o verificador aceita as respostas certas e rejeita uma errada.

### Veja rodando

A máquina [Inside a Decompiler](https://aiengineeringfromscratch.com/inside-a-decompiler) termina com pseudocódigo e o arquiva como inferido: a página não o prova. Esta lição é o passo que transforma essa afirmação em uma verificada.

## Entregue

Esta lição produz `outputs/skill-rebuild-and-prove-equal.md`. Use-o para transformar evidência de função e uma reconstrução candidata em uma prova de duas pernas e um registro de prova. A skill exige a listagem antes do pseudocódigo, uma grade com todas as classes de risco, mascaramento de relocação mais uma checagem de constantes, e um agregado fail-closed.

## Verifique

Execute a demo e a suíte de testes:

```bash
cd phases/13-tools-and-protocols/36-rebuild-and-prove-equal
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

Os 35 testes provam:

- `c_div()` trunca em direção a zero e `wrap32()` segue o complemento de dois
- o modelo dá -133 para `(3, INT_MAX)`, `trap` para a célula de armadilha em x86-64 e -2147483648 em AArch64
- a grade tem 92 células e todas as classes de risco, e os casos ingênuos evitam todas as classes difíceis
- o leitor ELF encontra quatro funções nos offsets e tamanhos registrados
- `percent_change` tem 16 bytes sem relocações e `grade` tem um `R_X86_64_PC32` em `0x26`
- os bytes do campo de relocação são zero e o mascaramento não muda nada neste objeto RELA
- os oito candidatos commitados chegam ao status esperado, com os motivos registrados
- `grade_case10_wrong` passa nos bytes mascarados e falha só na checagem de constantes
- as execuções gravadas da perna um mostram dez aprovações ingênuas, 28 divergências e zero discordâncias do modelo
- com um compilador, os dois pares são reconstruídos e reexecutados com o mesmo resultado
- a execução do agente tem como alvo o objeto commitado por SHA-256, em ordem, com ids `ev_` em todo passo de Evidence
- o registro de `read_bytes` é igual à tabela que o leitor ELF encontra
- o cliente conduz o servidor falso e registra os mesmos ids de evidência da execução real
- um resultado de erro do servidor entra no registro da execução
- `aggregate()` é fail-closed e o id da prova é recalculado a partir do seu conteúdo

## Modos de falha em produção

| Falha | O que o relatório fraco diz | O que o harness deve provar |
|---|---|---|
| A reconstrução mantém o `long` do decompilador | "dez testes passam" | 26 células de overflow diferem do original |
| Limiares substituem um switch | "toda faixa de nota passa" | 110 e acima retornam 0 no original |
| Dividir antes de multiplicar | "a fórmula é algebricamente igual" | células de arredondamento diferem, casos ingênuos falham |
| Célula de armadilha ignorada | "sem falhas" | x86-64 levanta `#DE`, AArch64 retorna `INT_MIN`, o relatório nomeia o host |
| Comparação de bytes sem mascaramento | "bytes iguais" | os registros de relocação nomeiam offsets diferentes |
| Mascaramento sem ler constantes | "bytes iguais depois do mascaramento" | `1,2,3,4,3` difere de `1,2,3,4,4` |
| Tamanho tomado como aceitação | "mesmo comprimento" | bytes diferentes dentro do mesmo comprimento |
| Compilador ou flags diferentes | "bytes diferem, reconstrução errada" | a mesma fonte dá bytes diferentes, então a comparação é nula |
| Modelo tratado como observação | "o modelo concorda" | a execução é observada, o modelo é derivado, as discordâncias são listadas |
| Afirmação sem id de evidência | "verificado" | toda afirmação vincula um registro `ev_` da função que cobre |
| Sem compilador no host de CI | "passou" | as afirmações de comportamento são `unknown` e o agregado é `unknown` |
| Pseudocódigo lido como fonte | "o decompilador diz long" | a listagem mostra `IMUL EAX`, `CDQ`, `IDIV EDI` |

## Regra operacional

Escreva a reconstrução a partir da listagem e nomeie o registro de onde ela veio. Execute-a contra o original sobre uma grade que faça toda grandeza intermediária dar a volta e cruze toda constante de comparação. Recompile-a com as flags originais, mascare os campos de relocação, compare os registros e leia as constantes para as quais eles apontam. Registre cada afirmação com seu id de evidência e deixe uma afirmação não verificada permanecer desconhecida.

## Leitura complementar

- [McKeeman, Differential Testing for Software, Digital Technical Journal 10(1), 1998](https://www.cs.tufts.edu/comp/150FP/archive/bill-mckeeman/DifferentailTesting.pdf)
- [Yang, Chen, Eide, Regehr, Finding and Understanding Bugs in C Compilers, PLDI 2011](https://doi.org/10.1145/1993498.1993532)
- [Ramos, Engler, Practical, Low-Effort Equivalence Verification of Real Code, CAV 2011](https://doi.org/10.1007/978-3-642-22110-1_55)
- [Schwartz, Lee, Woo, Brumley, Native x86 Decompilation Using Semantics-Preserving Structural Analysis, USENIX Security 2013](https://www.usenix.org/conference/usenixsecurity13/technical-sessions/presentation/schwartz)
- [Liu, Raff, Micinski, When LLM Decompilers Recompile More and Preserve Less, arXiv 2609.05370, 2026](https://arxiv.org/abs/2609.05370)
- [Gao et al., DecompileBench, Findings of ACL 2025](https://aclanthology.org/2025.findings-acl.1194/)
- [Tan et al., LLM4Decompile, arXiv 2403.05286, 2024](https://arxiv.org/abs/2403.05286)
- [System V gABI, Chapter 4, Relocation](https://www.sco.com/developers/gabi/latest/ch4.reloc.html)
- [x86-64 psABI repository, relocation types](https://gitlab.com/x86-psABIs/x86-64-ABI)
- [Intel 64 and IA-32 Architectures Software Developer's Manual, Volume 2, IDIV](https://www.intel.com/content/www/us/en/developer/articles/technical/intel-sdm.html)
- [Arm Architecture Reference Manual for A-profile, DDI 0487, SDIV](https://developer.arm.com/documentation/ddi0487/latest)
- [rea 6.5.0 MCP contracts](https://github.com/morluto/rea/blob/rea-agents-6.5.0/docs/mcp-contracts.md)
- [rea 6.5.0 reconstruction obligation ledgers](https://github.com/morluto/rea/blob/rea-agents-6.5.0/docs/reconstruction-obligation-ledgers.md)
