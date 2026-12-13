# Evidência, confiança e desconhecidos na análise de binários

> Uma descoberta sobre um programa compilado é um registro com um hash, uma confiança, uma autoridade e uma lista do que ela não consegue mostrar.

**Tipo:** Construção
**Linguagens:** Python, C, TypeScript
**Pré-requisitos:** Fase 13 · 32 (ELF do zero), Fase 13 · 33 (desmontagem e fluxo de controle), Fase 13 · 34 (elevação para pseudocódigo)
**Tempo:** ~105 minutos

## Objetivos de aprendizagem

- Construir um registro de evidência modelado no `Evidence` do rea com confiança observada, derivada e inferida.
- Calcular IDs de hash de conteúdo que permanecem os mesmos quando o arquivo se move para outra pasta.
- Registrar o que cada provedor não consegue mostrar como limitações que viajam com o registro.
- Recusar-se a afirmar um resultado até que uma execução observada da função o sustente.
- Manter desconhecidos residuais como registros versionados ligados por uma cadeia de hashes.
- Fazer cache de respostas de provedores sob uma chave exata e recusar uma reprodução obsoleta.

## O problema

Você pergunta a um agente o que `grade` em `ledger-x86_64-O1.o` retorna para uma pontuação de 55. O agente chama o rea, lê o pseudocódigo do Ghidra e responde 0. Um revisor pergunta como o agente sabe. O agente tem um bloco de texto que o Ghidra imprimiu. Para o caminho padrão, esse texto lê `uVar1 = -(param_1 >> 0x1f) ^ (uint)((ulong)((long)param_1 * 0x66666667) >> 0x3f);`. Os bytes naquele ponto dizem `xor eax, eax`.

A expressão e a instrução ambas produzem 0 para toda entrada. O agente não sabia disso. Ele confiou no texto porque uma ferramenta o produziu. Um estudo de 2026 executou três agentes em 24 tarefas de engenharia reversa ([NDSS BAR 2026](https://www.ndss-symposium.org/wp-content/uploads/bar2026-58.pdf)). Ele nomeou quatro fraquezas recorrentes: viés de treinamento, excesso de confiança em observações, limites de contexto e persistência de plano. Outro estudo de 2026 plantou texto dentro de binários e descobriu que modelos propuseram a ação insegura plantada em 35 de 40 casos ([arXiv 2607.12507](https://arxiv.org/abs/2607.12507)).

O rea 6.5.0 dá ao agente um vocabulário para isso. Toda chamada de ferramenta bem-sucedida produz um registro `Evidence` com uma `confidence` de `observed`, `derived` ou `inferred`, uma `authority` e uma lista de `limitations`. A skill empacotada diz ao agente: "Every conclusion must distinguish observations, inferences, and unknowns. Cite Evidence IDs, preserve limitations and incomplete coverage, and never imply that static analysis observed execution.".

Três coisas o rea deixa para você. Seus snapshots fazem cache de resultados exatos de consultas, não de análise. Sua verificação aprova uma afirmação quando uma dimensão de comparação está inalterada, e seu próprio comentário diz que uma aprovação "does not establish global implementation equivalence.". Seu livro-razão de obrigações aceita candidatos apenas de grafos JavaScript e gerenciados, então uma função nativa nunca alcança `verified` através dele.

Esta lição constrói a peça faltante em Python simples. Você escreve um livro-razão (ledger) que armazena cada fato sobre a fixture como um registro com um hash de conteúdo. Você faz previsões sobre `percent_change` e `grade`, marca-as como inferidas e as verifica contra execuções de um programa de teste que você mesmo compila. Você importa dois registros reais do rea e o snapshot de onde vieram, e seu livro-razão recalcula cada hash que o rea escreveu.

```figure
re-evidence-ledger
```

## Três palavras para confiança, cinco para autoridade

`confidence` é um enum com três valores, nunca um número. `authority` tem cinco valores. Quando um produtor não diz nada, o rea usa `shipped-artifact` com `observed`.

| Valor | Significado na fixture | Registros nesta lição |
|---|---|---|
| `observed` | Um fato lido de bytes ou de uma execução | as leituras de seção e símbolo do leitor ELF, os dois registros do Ghidra, 17 execuções no host |
| `derived` | Um fato calculado a partir de registros observados | o modelo da tabela de switch, o modelo de divisão, cada mutação de desconhecido |
| `inferred` | Uma expectativa que nenhuma observação afirma ainda | 18 previsões |
| `shipped-artifact` | O arquivo em disco foi a fonte | cada leitura de `ledger-x86_64-O1.o` |
| `controlled-replay` | Uma execução que você controlou produziu o fato | as execuções no host de `harness.c` |
| `analyst-inference` | Seu próprio julgamento | previsões e mutações de desconhecidos |
| `historical-reference` | Uma árvore de código-fonte ou documento mais antigo | nenhum aqui |
| `external-service` | Um serviço fora do arquivo e do host | nenhum aqui |

Duas confusões custam mais tempo. A primeira trata o pseudocódigo como uma observação de comportamento. É uma observação do que o Ghidra imprimiu. A segunda trata uma lista vazia como prova de ausência. A nota de design do rea é estrita: "Missing coverage is unknown, not absence.". O livro-razão em `code/main.py` codifica ambas as regras.

## O registro

Um registro tem exatamente dezesseis campos, e o rea 6.5.0 rejeita qualquer outro campo. `code/main.py` mantém os mesmos nomes do rea, então um registro de qualquer um dos lados valida no outro. O décimo sexto campo, `relationship_coverage`, diz quão completa é uma lista de callers ou callees. Seu valor é `complete`, `partial` ou `unknown`, ou `null` quando a operação não relata relacionamentos de chamada.

| Campo | O que guarda |
| --- | --- |
| `evidence_id` | `ev_` e 64 dígitos hexadecimais, um hash do conteúdo |
| `subject` | `name`, `digest.sha256`, `format`, `architecture`, `local_path` ou `null` |
| `provider` | `id`, `name`, `version` ou `null` |
| `analysis_profile` | as configurações do provedor e seu digest, ou `null`, sempre presente |
| `predicate_type` | uma tag, `rea.analysis` por padrão |
| `operation`, `parameters` | a ferramenta e sua entrada |
| `raw_result`, `normalized_result` | saída do provedor e o resultado canônico |
| `confidence`, `authority` | os enums acima |
| `environment` | `id`, `platform`, `architecture`, `isolation` ou `null` |
| `limitations` | frases simples |
| `relationship_coverage` | `status` `complete`, `partial` ou `unknown` com diagnósticos, ou `null` |
| `locations` | `address`, `address-range`, `artifact-path`, `file-offset`, `file-offset-range` |
| `evidence_links` | os IDs `ev_` nos quais este registro se apoia |

Este é o registro real que o rea escreveu para `grade`, cortado para os campos que importam aqui. O arquivo completo é `code/fixtures/rea-evidence-grade.json`, 37.573 bytes.

```json
{
  "evidence_id": "ev_67b6d3f992eaf49a2e16de084b6ebfdd9884e8c5c7f75e175b7bb20f4f748ce1",
  "subject": {
    "name": "ledger-x86_64-O1.o",
    "digest": { "sha256": "9a4a8082ba5e285a732552981a6935e0c5255725664f380e37c44ebfb04d803f" },
    "format": "elf",
    "architecture": "x86_64",
    "local_path": "/private/tmp/aiefs-re/phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns/code/fixtures/ledger-x86_64-O1.o"
  },
  "provider": { "id": "ghidra", "name": "Ghidra", "version": "12.1.4" },
  "analysis_profile": {
    "provider": { "id": "ghidra", "name": "Ghidra", "version": "12.1.4" },
    "parameters": { "jump_table_evidence": "typed-case-default-blocks-v1", "import_mode": "ephemeral-source-immutable" },
    "digest": "9c7f6b24be69294e61da046e4583e3856cb9e40433b149c1bf8bb534d2fe03ef"
  },
  "operation": "analyze_function",
  "parameters": { "procedure": "grade" },
  "confidence": "observed",
  "authority": "shipped-artifact",
  "environment": null,
  "limitations": [
    "Default-space addresses use lowercase 0x-prefixed hexadecimal; other address spaces use <percent-encoded-space>:0x<hex>.",
    "Resolved reference metadata identifies computed, indirect, external, call, jump, and data edges; unresolved targetless flows remain unknown, and function classifications distinguish thunks and externals."
  ],
  "relationship_coverage": {
    "status": "complete",
    "diagnostics": [
      "Only resolved Ghidra call references are returned; unresolved computed or indirect calls remain unknown, while function classifications distinguish thunks and externals."
    ]
  },
  "locations": [],
  "evidence_links": []
}
```

O objeto `parameters` real do perfil tem 25 chaves. A lista `limitations` real tem dez frases. Mantenha-as. Uma limitação faz parte do conteúdo, então remover uma muda o id, e seu livro-razão então rejeitaria o registro.

Note o que o registro não diz. `environment` é `null` porque o Ghidra leu um arquivo e não executou nada. `locations` está vazio porque esta operação relata endereços dentro de `normalized_result`. `relationship_coverage` tem o status `complete`. Seu diagnóstico diz que apenas referências de chamada resolvidas pelo Ghidra são retornadas, e que chamadas computadas ou indiretas não resolvidas permanecem desconhecidas. Portanto, as listas de callers e callees são completas apenas para chamadas resolvidas.

## O ID é um hash de conteúdo, e o caminho não está nele

O rea calcula `evidence_id` como `ev_` mais SHA-256 sobre o JSON canônico RFC 8785 de uma projeção do registro. A projeção mantém `digest`, `format` e `architecture` do sujeito e descarta `name` e `local_path`. Ela descarta `relationship_coverage` quando seu valor é `null`, para que um registro sem relacionamentos de chamada mantenha o mesmo id de antes da existência do campo. Todo o resto, incluindo `raw_result` e cada limitação, entra no hash.

O RFC 8785 ordena chaves de objeto, remove espaços em branco e fixa as formas de número e string. Para registros cujos números são inteiros, a biblioteca padrão do Python produz os mesmos bytes:

```python
def canonical_json(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
```

`code/main.py` recusa floats antes de fazer o hash, porque o RFC 8785 e o Python imprimem alguns floats de forma diferente. Os dois registros do rea e o snapshot não guardam floats, então a receita reproduz cada hash do rea:

| Valor do rea | Recalculado por `code/main.py` |
|---|---|
| `ev_67b6d3f992eaf49a…` para `grade` | igual |
| `ev_e88b10dc0c6400e5…` para `percent_change` | igual |
| digest do perfil `9c7f6b24be69294e…` sobre `{provider, parameters}` | igual |
| `query_26122aebe9d8abae…` para a entrada de snapshot de `grade` | igual |
| `query_0f95ef38038d3666…` para a entrada de `percent_change` | igual |

Por que excluir o caminho? A mesma observação dos mesmos bytes recebe o mesmo id em qualquer máquina e em qualquer pasta. O `local_path` na listagem acima nomeia uma pasta em um Mac. O id não muda quando você copia a fixture para `/home/you/re`. `rebind_subject_path()` permite mostrar um registro sob um novo caminho. Ele recusa quando `sha256`, `format` ou `architecture` diferem. O rea 6.5.0 faz o mesmo com `rebindEvidenceToTargetPath` quando reproduz um registro de snapshot para um alvo em um novo caminho.

`validate_evidence()` recalcula o id e rejeita uma incompatibilidade com a frase do rea, "Evidence semantic identifier does not match its record". Também rejeita um registro cujo `analysis_profile.provider` difere de seu `provider`. O teste `test_tampered_id_and_mismatched_profile_are_rejected` edita uma linha de pseudocódigo dentro do registro real de `grade` e observa o livro-razão recusá-lo.

## Observe o objeto você mesmo

Antes de qualquer provedor, o livro-razão lê o arquivo. `observe_object()` analisa os cabeçalhos de seção ELF64, `.symtab`, `.strtab` e `.rela.text` com `struct.unpack_from`. Ele escreve um registro `inspect_object` e um registro `read_function_bytes` por símbolo de função. Todos os cinco são `observed` com autoridade `shipped-artifact`, porque a fonte foi o arquivo em disco.

| Registro | Conteúdo | Id |
|---|---|---|
| `inspect_object` | cinco seções com deslocamentos, tamanhos e hashes, quatro funções, três relocações | `ev_645e0a145f28bd5c…` |
| `read_function_bytes percent_change` | 16 bytes em `.text+0x00` | `ev_2572a7d254ad15cb…` |
| `read_function_bytes grade` | 46 bytes em `.text+0x10`, SHA-256 `ffcb75c2a7bb1104…` | `ev_a467c2427bfc0c56…` |
| `read_function_bytes total` | 31 bytes em `.text+0x40` | `ev_b1e845cea2543073…` |
| `read_function_bytes grade_label` | 63 bytes em `.text+0x60` | `ev_c50041be26e6b7f4…` |

`llvm-objdump -t` concorda: `grade` em `0000000000000010` com tamanho `2e`. As três relocações em `.rela.text` são `R_X86_64_PC32` contra `.rodata` nos deslocamentos `0x36`, `0x84` e `0x93`, com adendos `0x10`, `0x24` e `-0x4`. Cada registro carrega uma localização `file-offset-range` e uma limitação: "Section bytes are read from the file on disk. The reader applies no relocation and runs no code."

A lição 32 constrói este leitor por completo. Aqui ele tem 60 linhas, porque esta lição trata do que você registra sobre a leitura.

## Derive a tabela e diga que você a derivou

Os 46 bytes de `grade` contêm quatro padrões que a lição 33 decodificou:

| Bytes | Instrução | Deslocamento em `grade` |
|---|---|---|
| `48 69 c0 67 66 66 66` | `imul rax, rax, 0x66666667` | 3 |
| `48 c1 f9 22` | `sar rcx, 34` | 13 |
| `83 c1 fa` | `add ecx, -6` | 23 |
| `83 f9 04 77 0c` | `cmp ecx, 4` depois `ja` | 28 |

Uma multiplicação por `0x66666667` seguida por um deslocamento de 34 é uma divisão com sinal por 10. O arquivo não guarda nenhum 10. `derive_grade_model()` escreve esse fato como uma limitação: "The divisor 10 is a derivation from the multiplier 0x66666667 and the shift 34. The file holds no 10."

O `add ecx, -6` define o primeiro caso como 6. O `cmp ecx, 4` com um salto sem sinal admite cinco casos, 6 a 10.

O `lea` em `.text+0x33` carrega a relocação com adendo `0x10`. Uma relocação PC32 mede a partir do fim do deslocamento de 4 bytes, então a tabela começa em `.rodata+0x14`. Cinco palavras little-endian ali leem `1, 2, 3, 4, 4`. O switch em `ledger.c` retorna 1 para 60 a 69, 2 para os setenta, 3 para os oitenta e 4 para 90 a 100. O compilador transformou o switch em uma tabela de consulta de valores de retorno.

O registro resultante `ev_605106bff2d9998f…` tem `confidence` `derived`, e seus `evidence_links` nomeiam os dois registros observados nos quais se apoia. Remova o registro de bytes do livro-razão e o registro derivado terá um link pendente. A figura acima mostra esse estado quando você desliga `ev_a467c242…`.

Agora compare com o Ghidra. Seu pseudocódigo para os mesmos bytes:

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

O Ghidra aplicou a relocação e nomeou a tabela `DAT_001000b4`, que é `.rodata+0x14` depois que ele posicionou `.text` em `0x100000`. Ele recuperou a divisão por 10 e os cinco casos. Para o valor padrão ele imprimiu uma expressão que é sempre 0 e nunca diz 0. O p-code em `native_value_flow` marca essas operações `is_dead: true`. O registro é uma observação fiel do Ghidra. O significado que você lê dele é derivado, e o valor que você espera de uma execução é inferido.

O registro de `percent_change` mostra a outra falha. A assinatura do Ghidra lê `undefined1 [16] percent_change(int param_1,int param_2,ulong param_3)`. O código-fonte diz `int percent_change(int before, int after)`. `idiv` escreve `EDX:EAX`, e o caminho zero deixa `EDX` intocado, então o descompilador inferiu um retorno de 16 bytes e um terceiro parâmetro. Seu próprio `native_api.return_type.confidence` para `grade` é `"low"`. Trate uma assinatura recuperada como inferência do provedor, e registre-a dessa maneira.

## Previsões são registros inferidos

Uma previsão é uma afirmação sobre comportamento que nenhuma observação afirmou. `claim_suite()` constrói dezoito delas a partir dos modelos derivados e do código-fonte. `record_prediction()` armazena cada uma como um registro com `confidence` `inferred` e `authority` `analyst-inference`, ligado aos registros nos quais se apoia.

| Afirmação | Valor previsto | Apoia-se em |
|---|---|---|
| `percent_change(12400, 15500)` | 25, de 310000 / 12400 | modelo de divisão `ev_076a9167…` |
| `percent_change(0, 5)` | 0, a guarda de zero | modelo de divisão |
| `percent_change(100, 50)` | -50 | modelo de divisão |
| `percent_change(-7, 3)` | -142, porque `idiv` trunca em direção a zero | modelo de divisão |
| `grade(55)` | 0, índice -1 falha na comparação sem sinal | modelo de tabela `ev_605106bf…` |
| `grade(60)`, `grade(69)` | 1, 1 | modelo de tabela |
| `grade(70)`, `grade(85)` | 2, 3 | modelo de tabela |
| `grade(95)`, `grade(100)`, `grade(105)` | 4, 4, 4 | modelo de tabela |
| `grade(110)`, `grade(-5)` | 0, 0 | modelo de tabela |
| `total(1, 2, 3)`, `total()` | 6, 0 | registro do código-fonte `ev_2f1e6d25…` |
| `grade_label(85)` | `"B"` | registro do código-fonte e modelo de tabela |
| `grade(score)` para 90 a 100 | 4 para todas as onze entradas | modelo de tabela |

`predict()` usa semântica C, não semântica Python. `c_div()` trunca em direção a zero, e `wrap32()` dobra cada intermediário em 32 bits. O `//` do Python arredonda para menos infinito, então `(3 - -7) * 100 // -7` dá -143 e o programa C dá -142. A lição 36 torna essa grade muito maior.

Cada previsão abre um desconhecido residual. O desconhecido pede evidência `observed` com autoridade `controlled-replay` e recomenda uma sonda: `execute_function` na compilação do host. A próxima seção produz essa evidência. A pergunta para a primeira afirmação de grade lê "Does grade(95) == 4 hold when the compiled function runs?"

## Verifique-as contra uma execução

`code/fixtures/harness.c` inclui `ledger.c` e imprime um resultado por invocação. `observe_runs()` o compila com o primeiro de `clang`, `cc` ou `gcc` no seu PATH e executa cada entrada da grade uma vez. Cada execução torna-se um registro:

```json
{
  "operation": "execute_function",
  "parameters": { "function": "grade", "args": [95] },
  "normalized_result": { "result": 4, "stdout": "4\n", "exit_code": 0 },
  "confidence": "observed",
  "authority": "controlled-replay",
  "environment": { "id": "host-process", "platform": "darwin", "architecture": "arm64", "isolation": "process" },
  "limitations": [
    "The run executed a host build of ledger.c, not the x86-64 object. The claim about the object rests on the shared source and on the compiler.",
    "One run observes one input. It proves nothing about other inputs."
  ]
}
```

O sujeito de um registro de execução é o binário do harness, um arquivo Mach-O arm64 neste Mac, com seu próprio SHA-256. O provedor é `course-harness` com a linha de versão do compilador, aqui `Apple clang version 17.0.0 (clang-1700.6.3.2)`. Os `evidence_links` nomeiam o registro do código-fonte `ev_2f1e6d251543d017…`, porque a execução e o objeto compartilham `ledger.c` e nada mais.

Leia a primeira limitação duas vezes. O objeto x86-64 nunca executou nesta máquina. O que executou foi uma segunda compilação do mesmo código-fonte para outra arquitetura. Isso ainda é uma observação, e é a mais forte disponível sem um emulador, então a afirmação passa com essa frase anexada. Um relatório que a omite perdeu informação de que o leitor precisa.

Todas as 17 execuções de entrada única concordaram com as previsões. `code/fixtures/run-evidence.json` guarda esses 17 registros e o registro do código-fonte, exportados com `--record` em 2026-10-13. Quando nenhum compilador está presente, `build_ledger()` importa esse pacote em vez de executar, e o relatório diz isso em seu campo `runs`.

## Regras de promoção

Uma afirmação passa de inferida para suportada apenas através de execuções observadas. `check_claim()` procura registros `execute_function` com a mesma função e argumentos, compara cada resultado com a previsão e conta as entradas cobertas:

| Status | Condição | Livro-razão de conclusão do rea |
|---|---|---|
| `pass` | toda entrada tem uma execução concordante e nenhuma discorda | `pass` |
| `fail` | qualquer execução discorda | `fail` |
| `unknown` | algumas entradas têm execuções, outras não têm nenhuma | `unknown` |
| `unsupported` | nenhuma entrada tem execução | `unsupported` |

`promote_claim()` é a forma estrita. Ele lança `ClaimError` quando qualquer id é `inferred` ou `derived`. Ele lança quando um id nomeia uma execução de outra função ou de outros argumentos. Ele lança quando a lista está vazia e quando as execuções cobrem menos entradas do que a afirmação. O registro de pseudocódigo do Ghidra e o modelo da tabela existem ambos para `grade(55)`, e nenhum deles pode promovê-la. Desligue `ev_7be90c0c…` na figura e observe a afirmação cair para `unsupported` enquanto dois registros sobre `grade` permanecem.

A afirmação de intervalo mostra o caso parcial. Apenas duas de suas onze entradas, 95 e 100, aparecem na grade de execução. `check_claim()` retorna `unknown` com `covered` 2 de 11, e `promote_claim()` recusa com "2 of 11 inputs have observed runs". O livro-razão não arredonda isso para cima.

`completion_ledger()` espelha o `EvidenceCompletionLedger` do rea. Seu id é `ecl_` mais o hash de seus registros, e `complete` é verdadeiro apenas quando `pass` é igual a `total`. A demonstração imprime `ecl_da64933ea13befed…` com `complete: false`, por causa dessa única afirmação de intervalo.

## Desconhecidos são registros com uma cadeia de hashes

O rea armazena um desconhecido residual como um registro estrito. `code/main.py` mantém os mesmos campos e as mesmas invariantes.

O id é `unk_` mais SHA-256 sobre `{domain, question, scope_digest}`, com os espaços em branco da pergunta colapsados para espaços únicos. Dois analistas que fazem a mesma pergunta sobre o mesmo arquivo obtêm o mesmo id. O `scope_digest` é o SHA-256 do objeto.

Cada mudança é uma nova revisão. A revisão 1 tem `previous_revision_digest` `null`. Cada revisão posterior nomeia o `revision_digest` da anterior, e o digest cobre todos os campos exceto ele mesmo. `verify_unknown_chain()` percorre a lista e recalcula cada digest. Ele verifica se cada elo aponta para a revisão anterior. Ele verifica se a evidência de mutação que cada revisão nomeia está no livro-razão.

Cada mutação é ela mesma um registro de evidência, como o rea faz com o provedor `rea-unknown-registry`. O nosso carrega `confidence` `derived`, `authority` `analyst-inference` e nenhum sujeito. Sua limitação lê "A registry mutation records what the analyst decided. It is not proof of the answer."

É por isso que os 81 registros da demonstração incluem 36 registros de mutação derivados: 18 aberturas e 18 atualizações.

Três invariantes são aplicadas em cada revisão:

- Apenas um desconhecido `resolved` carrega uma `resolution`, e apenas a revisão 1 não tem predecessor.
- Um desconhecido `contradicted` nomeia pelo menos um id contraditório, e nenhum id aparece em ambas as listas.
- Uma resolução `verified` nomeia pelo menos um id de evidência com a confiança e a autoridade exigidas.

A terceira regra é onde o livro-razão recusa com mais frequência. As notas de fluxo de trabalho do rea dizem "Only qualifying observed evidence can verify a resolution.". `resolve_unknown()` portanto rejeita o modelo da tabela, rejeita um registro observado com autoridade `shipped-artifact` e aceita o registro de execução `ev_f4ffbe8f922ec7fe…`. A revisão resolvida para `grade(95)` é a revisão 2, e seu `previous_revision_digest` é `ffca840b55a8a188…`, o digest da revisão 1.

`update_unknown()` recebe `expected_revision` e lança `revision-conflict` quando está obsoleta, como faz a ferramenta `update_unknown` do rea. A reação certa é a que as notas do rea dão: reler a revisão atual e decidir novamente.

Um desconhecido permanece aberto após a demonstração: `unk_f2eb0d7f84c80a19…`, "Does grade(score) == 4 for every score from 90 to 100 hold when the compiled function runs?". Seu status é `investigating`, seus ids de suporte incluem as duas execuções, e sua sonda ainda nomeia as nove entradas sem execução.

## Um cache de respostas não é um banco de dados de análise

O rea tem três coisas que parecem um cache. O snapshot de alvo do Ghidra é uma cópia privada da entrada, importada com `-readOnly -deleteProject` e excluída ao fechar. O `AnalysisSnapshotCache` em memória guarda até 10.000 entradas para uma identidade de binário. O arquivo de snapshot guarda `target`, `binding`, `entries`, `workflow_entries` e um `evidence_bundle`.

A chave de cache é `query_` mais SHA-256 sobre `{target, binding, operation, parameters}`. `target` é `{sha256, kind, format, architecture}`, e um alvo `raw-binary` também tem `entry_point`. `binding` é o provedor e todo o perfil de análise, digest incluído. Mude qualquer um dos 25 parâmetros do perfil, por exemplo `jump_table_evidence` de `typed-case-default-blocks-v1` para `v2`, e o digest muda, então toda chave muda.

`code/fixtures/rea-snapshot.json` é o arquivo que o rea escreveu durante as duas execuções, 142.690 bytes. O rea o escreveu com permissões apenas para o proprietário, e a cópia comitada é legível por todos. Ele tem duas entradas e um pacote de evidências com os mesmos dois registros. `AnswerCache.import_snapshot()` recalcula cada `query_id` e recusa o arquivo quando qualquer um difere. Ele recusa um snapshot cujo `target` ou `binding` difere do ativo, com o termo do rea `profile_mismatch`. Ele recusa um snapshot cujo `format_version` não é `course-answer-cache-1`.

Três medições desta máquina. A primeira consulta `grade` levou 8,6 s, com uma importação fresca do Ghidra. A consulta `percent_change` contra o mesmo snapshot levou 8,5 s, porque uma consulta diferente é um cache miss. Uma terceira consulta `grade` levou 2,1 s e retornou o registro idêntico com o `evidence_id` idêntico. A reprodução em memória no rea adiciona a limitação "Loaded from a local REA analysis snapshot; this call did not re-run the provider.". Nosso `lookup()` adiciona uma frase do mesmo tipo, para que um leitor possa distinguir uma reprodução de uma resposta fresca.

Uma mutação encerra o cache. No rea 6.5.0, uma renomeação ou um comentário limpa o cache de snapshot antes que o rea envie a chamada ao provedor. Uma resposta com falha não pode provar que a escrita foi revertida, então uma escrita com falha também interrompe a reprodução. Uma importação de metadados que altera o banco de dados faz o mesmo.

## Por que um agente precisa disso

Um agente que dirige o rea através de MCP vê o registro completo em cada chamada e pode citar `evidence_id` em seu relatório. A pesquisa de 2026 diz onde isso dá errado. O excesso de confiança na saída de ferramentas foi uma das quatro fraquezas no estudo NDSS BAR. No estudo de texto plantado, mostrar o conteúdo binário apenas como dados ainda deixou 15 propostas inseguras de 40, e verificações de proveniência com autorização de ferramenta as removeram. Um terceiro estudo observou um agente dirigir o Ghidra através de MCP ([arXiv 2606.06838](https://arxiv.org/abs/2606.06838)). Em binários com centenas de funções, apenas 10% a 15% receberam análise real antes que o agente produzisse stubs.

O livro-razão responde a cada um desses pontos com um registro, e o agente relata apenas o que o livro-razão guarda. Uma afirmação sem uma execução observada é `unsupported`. Uma afirmação com algumas execuções é `unknown`. Um texto de provedor é `observed` sobre o provedor e nada mais. Dê ao agente o arquivo de skill em `outputs/` e torne o livro-razão o único lugar onde ele escreve conclusões. Isso vale para Claude, Cursor, Codex, OpenClaw, Hermes ou qualquer agente que leia SKILL.md.

## Construa na prática

Execute a demonstração da biblioteca padrão:

```bash
cd phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns
python3 code/main.py
npx tsx code/main.ts
```

A demonstração lê o objeto, importa os dois registros do rea, verifica o snapshot do rea e deriva os dois modelos. Em seguida, registra 18 previsões, abre 18 desconhecidos, compila e executa o harness, verifica cada afirmação e resolve 17 desconhecidos. Formato esperado:

```json
{
  "records": 81,
  "by_confidence": { "observed": 25, "derived": 38, "inferred": 18 },
  "rea_snapshot": { "entries": 2, "replay_hit": true, "stale_profile_refused": true },
  "grade_table": [1, 2, 3, 4, 4],
  "runs": "live: Apple clang version 17.0.0 (clang-1700.6.3.2)",
  "claims": [ { "claim_id": "grade(95)", "status": "pass", "covered": "1/1" }, { "claim_id": "grade(90..100)", "status": "unknown", "covered": "2/11" } ],
  "completion_ledger_id": "ecl_da64933ea13befed9483f8b00447bb3f4ceb74324c01e2515eff03f3af3ca750",
  "complete": false,
  "unknowns": { "resolved": 17, "investigating": 1 }
}
```

Sem um compilador C, `runs` lê `imported 17 recorded run records from run-evidence.json` e o resto é igual.

Leia `code/main.py` nesta ordem:

1. `canonical_json()` e `compute_evidence_id()` guardam a receita de hash e a projeção semântica.
2. `create_evidence()` e `validate_evidence()` constroem e verificam um registro.
3. `EvidenceLedger.record()` e `import_bundle()` armazenam registros e recusam conflitos.
4. `open_unknown()`, `update_unknown()` e `resolve_unknown()` mantêm a cadeia de revisões.
5. `observe_object()` lê o ELF, e `derive_grade_model()` lê a tabela.
6. `claim_suite()`, `predict()` e `record_prediction()` escrevem a camada inferida.
7. `observe_runs()` transforma cada execução do harness em um registro observado.
8. `check_claim()`, `promote_claim()` e `completion_ledger()` aplicam as regras de promoção.
9. `AnswerCache` indexa respostas como os snapshots do rea e recusa as obsoletas.

## Use na prática

Mantenha um livro-razão por alvo e por investigação. Coloque o SHA-256 do alvo em cada sujeito e o digest de escopo da pergunta em cada desconhecido. Quando você mudar de ferramenta, mude o `provider` e deixe os ids divergirem. Quando você recompilar a fixture, o digest do sujeito muda e todo registro antigo torna-se evidência sobre outro arquivo.

Escreva limitações no momento em que você as conhece. O leitor que não aplica relocação diz isso. A execução de uma compilação no host diz isso. O modelo que infere um divisor diz isso. Um registro escrito sem suas limitações parece mais forte do que os fatos permitem, e um leitor posterior não consegue reparar isso.

Trate todo texto de provedor como dado. Strings e pseudocódigo do alvo são texto que o alvo controla. Eles nunca se tornam instruções, e nunca se tornam observações de comportamento. O rea 6.5.0 marca tais resultados com `_meta.provenance.untrusted_content: true`. Suas instruções de servidor dizem ao modelo para tratar o conteúdo do alvo como dado e relatar qualquer pedido nele para executar, instalar, baixar ou enviar algo como uma tentativa de injeção de prompt. O marcador ajuda, mas seu livro-razão ainda deve manter texto do alvo fora das instruções.

## Laboratório interativo

### Lab A: recalcule um id do rea

A partir do diretório `code`, abra o Python:

```bash
cd phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns/code
python3 -q
```

Execute:

```python
from main import *
record = load_evidence_file(FIXTURES / "rea-evidence-grade.json")
record["evidence_id"] == compute_evidence_id(record)
record["subject"]["local_path"] = "/home/you/re/ledger-x86_64-O1.o"
record["evidence_id"] == compute_evidence_id(record)
record["limitations"].pop()
record["evidence_id"] == compute_evidence_id(record)
```

As duas primeiras comparações são verdadeiras. O caminho não está no hash. A terceira é falsa, porque uma limitação é conteúdo.

### Lab B: recuse uma promoção

```python
ledger, report = build_ledger(live_runs=False)
claim = [c for c in claim_suite(ledger.find(operation="derive_switch_model")[0], ledger.find(operation="derive_arithmetic_model")[0], ledger.find(operation="read_source")[0]) if c.claim_id == "grade(55)"][0]
promote_claim(ledger, claim, [ledger.find(operation="derive_switch_model")[0]["evidence_id"]])
```

A chamada lança `ClaimError` e nomeia o id derivado. Agora passe o id da execução:

```python
run = run_records_for(ledger, "grade", [55])[0]
promote_claim(ledger, claim, [run["evidence_id"]])["status"]
```

O status é `pass`, e as `limitations` retornadas carregam a frase da compilação no host.

### Lab C: recuse um snapshot obsoleto

```python
import json
snapshot = json.loads(REA_SNAPSHOT_PATH.read_text())
target, binding = rea_snapshot_binding(snapshot)
AnswerCache(target, binding).import_snapshot(snapshot)
stale = dict(binding["analysis_profile"]["parameters"], jump_table_evidence="typed-case-default-blocks-v2")
AnswerCache(target, {"provider": binding["provider"], "analysis_profile": make_profile(binding["provider"], stale)}).import_snapshot(snapshot)
```

A primeira importação retorna 2. A segunda lança `CacheError` com `profile_mismatch`. Uma string de versão mudou, e o snapshot inteiro é recusado.

### Lab D: quebre a cadeia

```python
unknown_id = [u for u, r in ledger.unknowns.items() if r[-1]["status"] == "investigating"][0]
ledger.verify_unknown_chain(unknown_id)
ledger.unknowns[unknown_id][0]["severity"] = "critical"
ledger.verify_unknown_chain(unknown_id)
```

A primeira chamada retorna 2. A segunda lança `EvidenceIntegrityError`, porque a revisão 1 não corresponde mais ao seu próprio digest e a revisão 2 aponta para um digest que não existe mais.

## Laboratório prático

Feche o desconhecido aberto e adicione um segundo provedor.

Requisitos:

- Estenda `run_grid()` para que as nove entradas faltantes da afirmação de intervalo executem, depois confirme que o desconhecido passa para `resolved` na revisão 3.
- Adicione `llvm-objdump -d` como um segundo provedor com seu próprio objeto `provider` e registre sua listagem de `grade` como `observed`.
- Escreva um registro `derived` que afirme que as duas listagens, do Ghidra e do llvm-objdump, decodificam as mesmas 14 instruções, e ligue ambos.
- Abra um desconhecido para `grade_label(105)` com severidade `high`, já que o índice 4 da tabela lê `labels[4]`, e resolva-o com uma execução.
- Exporte o livro-razão com `export_bundle()`, importe-o em um livro-razão limpo e prove que toda cadeia ainda verifica.

Sucesso significa um relatório no qual cada frase cita um id do pacote e a única afirmação `unknown` desapareceu.

## Laboratório avaliado

Cinco perguntas sobre as fixtures desta lição. Encontre cada resposta com o código que você construiu e depois escreva-a em `code/lab_answers.json`. Escreva números como números ou como strings hexadecimais como `"0x40"`, e listas como listas JSON.

1. `t1`: o id de evidência que compute_evidence_id dá para rea-evidence-grade.json.
2. `t2`: o número de limitações no registro de grade.
3. `t3`: o status de relationship_coverage do registro de grade.
4. `t4`: a confiança e a autoridade do registro de grade, como uma lista de duas strings.
5. `t5`: o SHA-256 do sujeito do registro de grade.

Verifique suas respostas:

```bash
cd phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns
python3 code/lab.py
npx tsx code/lab.ts
```

O verificador calcula cada valor esperado a partir de `code/main.py` nas fixtures comitadas. Ele imprime `PASS`, `FAIL` ou `TODO` para cada tarefa e uma pontuação, e sai com 0 somente quando todas as cinco passam. `python3 code/lab.py my-answers.json` verifica outro arquivo. `code/tests/test_lab.py` prova que o verificador aceita as respostas certas e rejeita uma errada.

### Veja rodando

A máquina [Inside a Decompiler](https://aiengineeringfromscratch.com/inside-a-decompiler?symbols=off) mantém um livro-razão de evidências com quatro bandejas: observado, derivado, inferido e desconhecido. Este link abre a execução com a tabela de símbolos desligada, de modo que o nome e o fim da função são arquivados como desconhecidos e o início é arquivado como inferido.

## Artefato da lição

Esta lição produz `outputs/skill-evidence-ledger.md`. Ela diz a um agente como escrever cada descoberta como um registro com confiança, autoridade, limitações e links. Ela diz ao agente como manter desconhecidos como revisões, e quando uma afirmação é `pass`, `fail`, `unknown` ou `unsupported`.

## Verifique

Execute a demonstração e a suíte determinística:

```bash
cd phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

Os 28 testes provam:

- ambos os valores `evidence_id` do rea, o digest do perfil e ambos os valores `query_id` do snapshot são recalculados a partir do conteúdo
- um caminho alterado mantém o id e uma limitação alterada o altera
- um registro adulterado, um provedor de perfil incompatível, um float e um valor de enum desconhecido são rejeitados
- um registro duplicado retorna `duplicate`, um registro conflitante lança exceção e uma importação de pacote é atômica
- o pacote de execuções gravado importa com 18 registros e sem links pendentes
- um desconhecido abre na revisão 1, recusa um `expected_revision` obsoleto e resolve apenas com evidência `observed` de `controlled-replay`
- uma revisão editada quebra a cadeia
- a promoção recusa evidência inferida, derivada, vazia e não relacionada, e passa com uma execução concordante
- cobertura parcial é `unknown` e uma execução discordante é `fail`
- o cache acerta na chave exata e erra em outros parâmetros
- o cache recusa uma versão de perfil aumentada, um alvo errado, uma versão de formato errada e uma chave adulterada
- o leitor ELF concorda com `llvm-objdump` em deslocamentos, tamanhos, bytes e relocações, e a tabela lê `1, 2, 3, 4, 4`
- as previsões usam divisão C, e as execuções gravadas concordam com todas as 17 afirmações de entrada única
- com um compilador presente, as execuções ao vivo também concordam

## Modos de falha em produção

| Falha | O que o relatório fraco diz | O que o livro-razão exige |
|---|---|---|
| Pseudocódigo lido como comportamento | "grade retorna 0 para pontuações reprovadas" | um registro `execute_function` para essa entrada, ou `unsupported` |
| Assinatura do descompilador confiada | "percent_change retorna 16 bytes" | a assinatura marcada como inferência do provedor com sua confiança `low` |
| Lista vazia lida como ausência | "a função não tem callers" | um status `unknown`, ou um campo de cobertura quando a ferramenta fornecer um |
| Caminho incluído no hash do id | "o registro mudou" após uma cópia | a projeção semântica sem `name` e `local_path` |
| Limitação removida de uma cópia | um registro que parece mais forte que a fonte | incompatibilidade de id e rejeição na importação |
| Grade parcial arredondada para cima | "todas as pontuações a partir de 90 passam" | `unknown` com `covered` 2 de 11 |
| Execução no host apresentada como execução do objeto | "o objeto x86-64 retornou 25" | a limitação de compilação no host carregada na afirmação |
| Desconhecido fechado por uma frase | "resolvido, ver acima" | uma resolução `verified` com ids observados da autoridade exigida |
| Revisão obsoleta sobrescrita | edições de dois analistas colidem | `revision-conflict` e uma releitura |
| Snapshot antigo reproduzido após um lançamento | respostas de um contrato alterado | `profile_mismatch` na importação |
| Cache mantido após uma renomeação | uma reprodução que esconde uma escrita de metadados | invalidação antes do despacho e uma exportação com falha |

## Regra operacional

Registre o que você leu, o que você calculou e o que você espera como três tipos de registro com três palavras. Feche um desconhecido com um id, nunca com uma frase. Reproduza uma resposta apenas sob a chave exata com a qual foi armazenada e recuse-a quando uma string de versão diferir.

## Leitura adicional

- [rea 6.5.0 source, `src/domain/evidence.ts` and `src/domain/residualUnknown.ts`](https://github.com/morluto/rea)
- [RFC 8785, JSON Canonicalization Scheme](https://www.rfc-editor.org/rfc/rfc8785)
- [Ghidra 12.1.4 release](https://github.com/NationalSecurityAgency/ghidra/releases)
- [Agent Failure Patterns in CTF Reverse Engineering, NDSS BAR 2026](https://www.ndss-symposium.org/wp-content/uploads/bar2026-58.pdf)
- [When Binaries Talk Back: Representation-Confusion Attacks on LLM-Assisted Reverse Engineering, arXiv 2607.12507](https://arxiv.org/abs/2607.12507)
- [Agentic decompilation study, arXiv 2606.06838](https://arxiv.org/abs/2606.06838)
- [When LLM Decompilers Recompile More and Preserve Less, arXiv 2609.05370](https://arxiv.org/abs/2609.05370)
- Código-fonte do rea 6.5.0 na tag `3b79af2` que esta lição descreve: `src/domain/evidence.ts`, `.agents/skills/reverse-engineer-anything/SKILL.md`, `docs/cli.md`, `src/domain/reconstructionVerification.ts`, `src/application/ReconstructionObligationCandidates.ts`, `docs/tool-design.md`, `src/domain/evidenceCompletionLedger.ts`, `src/domain/residualUnknown.ts`, `src/application/investigation/UnknownEvidence.ts`, `.agents/skills/reverse-engineer-anything/references/evidence-workflows.md`, `src/application/binary/AnalysisSnapshotCache.ts`, `src/domain/analysisSnapshot.ts`, `src/application/binary/BinarySession.ts`, `src/application/binary/BinarySessionRecords.ts`, `docs/mcp-contracts.md`.
