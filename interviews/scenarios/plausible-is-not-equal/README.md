---
id: plausible-is-not-equal
title: Uma função reconstruída plausível, mas não igual
card: scenarios
kind: incident
level: 4
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, ml-depth, design-review]
tags: [reverse-engineering, verification, decompiler, evidence, agents]
minutes: 30
lessons: [phases/14-agent-engineering/26-failure-modes-agentic]
manuals: []
practice: []
cheatsheet: []
related: [scenarios/an-empty-list-is-not-none, scenarios/exit-zero-was-not-a-pass]
updated: 2026-11-03
system:
  version: rea 6.7.0 at 27dc42d with the Ghidra provider
  model: no model; the fixtures are the ledger binaries built at -O1 and -O2
  hardware: um Mac aarch64
source:
  - manuals/reverse-engineering-101/capture/out/10-mcp-22-verify-reconstruction.json
  - manuals/reverse-engineering-101/capture/out/17-harness.txt
  - manuals/reverse-engineering-101/capture/out/17-harness-execute-plausible.json
  - manuals/reverse-engineering-101/capture/out/17-harness-execute-equal.json
  - manuals/reverse-engineering-101/capture/out/17-harness-bytes.json
  - manuals/reverse-engineering-101/sections/7-1-verify-reconstruction.md
  - manuals/reverse-engineering-101/sections/7-2-a-proof-harness-outside-rea.md
---

## Situation

Um agente recebe a tarefa de reconstruir duas funções da fixture `ledger` a partir do pseudocódigo do Ghidra, `percent_change` e `grade`, para que o time possa descartar o arquivo objeto original. Ele escreve `percent_change` com o `long` que o descompilador ofereceu e `grade` como quatro comparações de limiar. Ele executa os dez testes escritos à mão do harness da lição, e todos os dez passam. Em seguida, chama `verify_reconstruction` sobre dois registros `compare_functions` que cobrem os builds `-O1` e `-O2`, vê duas afirmações passarem e duas falharem, e reporta: "percent_change está verificado como igual; total mudou entre builds, então o compilador o quebrou."

A liderança do time lê o relatório e faz duas perguntas. O que uma afirmação aprovada nessa ferramenta prova sobre uma função, e o que uma reprovada prova? E qual teste decide se as funções reconstruídas são iguais às originais? Você tem o registro de verificação, as notas do harness e as saídas do harness para dois pares candidatos.

## Evidence

- [o status da verificação, o resumo e a primeira afirmação](evidence/verify-status-and-first-claim.txt)
- [a afirmação de assembly de total](evidence/total-assembly-claim.txt)
- [o que é o harness e o que ele executou](evidence/the-harness.txt)
- [o par do agente na grade, início e primeira divergência](evidence/plausible-pair.txt)
- [as duas células de grade que a reconstrução por limiar errou](evidence/plausible-grade-misses.txt)
- [o par igual na mesma grade](evidence/equal-pair.txt)
- [uma reconstrução com uma entrada errada na tabela na comparação de bytes](evidence/wrong-constant-passes-bytes.txt)

## Questions

1. Uma afirmação passou com `observed_status: "unchanged"`. O que foi comparado, e o que inalterado significa aqui?
2. As afirmações de `total` falharam embora ambos os builds venham de uma única linha de código-fonte. Uma afirmação reprovada diz que a função mudou seu comportamento?
3. Todos os dez testes ingênuos passaram para o par do agente. Quantas das 92 células da grade ele errou, e a quais classes de risco pertencem as falhas?
4. Qual par concorda em cada célula, e em que mais esse par precisa passar antes de você chamá-lo de igual?
5. Um candidato com uma entrada errada na tabela tem bytes mascarados iguais e relocações correspondentes. Qual verificação o pega?
6. Escreva a regra de aceitação para uma função reconstruída, em ordem.

## Walkthrough

1. **Leia o que o verificador compara.** Esse registro tem `status: "fail"` com duas afirmações estruturais aprovadas e duas reprovadas. A primeira afirmação, `percent-change-assembly`, lê `pass` com status observado `unchanged`. Uma afirmação estrutural obtém seu status de uma dimensão de um registro `compare_functions`, e essa dimensão é um diff linha a linha do texto que o Ghidra imprimiu. Portanto, uma aprovação diz que os dois textos de assembly coincidiram linha por linha, e nada mais. A própria limitação do registro diz que uma aprovação não prova que toda a implementação seja equivalente.
2. **Leia a afirmação reprovada.** `total-assembly` lê `fail` com status observado `changed`. O build `-O2` de `total` tem texto do Ghidra diferente do build `-O1`, porque o otimizador desenrolou o loop. O manual conta 62 instruções onde `-O1` tinha 13. Uma linha de código-fonte, dois textos. Uma afirmação de texto reprovada não diz que o comportamento mudou, e a frase do agente sobre um `total` quebrado não tem suporte.
3. **Leia o que o harness faz.** As notas do harness descrevem duas etapas. A etapa um compila o código-fonte original e cada candidato em um único programa e executa ambos sobre 92 células. A etapa dois compila cada candidato para o alvo original e o compara com o objeto original após mascaramento de relocações. O rea 6.7.0 não tem nenhuma das duas etapas; esta é a parte que o agente precisava rodar e não rodou.
4. **Leia o par do agente na grade.** O par plausível é a reconstrução com `long` de `percent_change` com a reconstrução por limiar de `grade`. `naive_passed` é verdadeiro e a lista de divergências começa de imediato: em `before` 3 e `after` 2147483647 o original retorna -133 e o candidato retorna -1431655899. A contagem do manual no arquivo é 28 das 92 células, sendo 26 delas células de overflow de `percent_change` onde o original faz wrap do produto para 32 bits antes de dividir e a reconstrução com `long` não faz.
5. **Leia as duas células de grade.** A reconstrução por limiar retorna 4 para uma pontuação de 110 e para `INT_MAX`, onde o switch original não tem case e retorna 0. A classe de risco é "além do switch". Dez testes ingênuos nunca alcançaram nenhum dos dois riscos, motivo pelo qual todos passaram.
6. **Leia o par igual.** O par que multiplica primeiro e mantém o switch tem uma lista de divergências vazia e uma lista de discordâncias de oráculo vazia nas mesmas 92 células. Isso é a etapa um aprovada. Ainda não é prova de bytes iguais.
7. **Leia a etapa dois na constante errada.** O candidato `grade_case10_wrong` tem 46 bytes de código iguais ao original após o mascaramento, uma relocação com o mesmo offset, tipo e seção, e o status `fail`. Sua tabela lê 1, 2, 3, 4, 3 contra 1, 2, 3, 4, 4 do original. Somente a leitura através da relocação o pega. Uma reconstrução pode passar na afirmação de texto, passar na comparação de bytes mascarados e ainda assim calcular uma nota diferente.

## Resolution

O relatório é retirado e reescrito. As afirmações de `percent_change` que passaram dizem que o Ghidra imprimiu o mesmo texto para ambos os builds, e as afirmações de `total` que falharam dizem que ele imprimiu texto diferente; nenhuma delas diz algo sobre comportamento, e nada no build `-O2` está quebrado. Os dois candidatos do agente são plausíveis: eles compilam, passam nos dez testes ingênuos e falham em 28 das 92 células da grade. Os candidatos aceitos são o `percent_change` que multiplica primeiro e o `grade` com switch. Eles concordam com o original em todas as 92 células, seus bytes mascarados são iguais aos do original, seus registros de relocação têm o mesmo formato e a tabela que referenciam lê 1, 2, 3, 4, 4 nos dois lados.

A regra de aceitação que o time registra tem quatro passos, e nada mais fraco que uma aprovação em qualquer passo soma uma aprovação final: as afirmações estruturais passam no rea, a etapa um concorda em cada célula da grade em um host nomeado, a etapa dois casa os bytes mascarados e os registros de relocação, e os bytes para os quais cada relocação aponta são lidos e comparados. O host e o compilador são registrados junto à prova, porque a célula de trap retorna um valor neste host arm64 e gera trap em x86-64.

## Wrong turns

- "verify_reconstruction passou para percent_change, então a reconstrução está verificada." As afirmações compararam dois textos do Ghidra de dois builds do original. Elas nunca viram a reconstrução, e passar significa mesmo texto.
- "As afirmações de total falharam, então o compilador mudou o que total calcula." Texto diferente a partir de uma única linha de código-fonte. A falha diz que os textos diferem e para por aí.
- "Dez testes passam, incluindo divisor zero e pontuação negativa, então a reconstrução está certa." Nenhum dos dez alcança uma célula de overflow ou uma pontuação além do último case. A grade tem 92 células por esse motivo.
- "Os bytes mascarados são iguais e a relocação bate, então pule a leitura da tabela." Essa é a única verificação que reprova o candidato com constante errada. Leia os bytes para os quais cada relocação aponta.

## Generalize

Um verificador só consegue avaliar as afirmações para as quais foi construído, e sua aprovação carrega a limitação que ele imprime. Antes de aceitar um veredito, pergunte o que foi comparado contra o quê, e se o artefato que importa para você sequer foi uma entrada. Para uma função reconstruída, igualdade é uma cadeia de verificações, cada uma pegando um defeito que a anterior deixa passar: texto, comportamento em uma grade que alcança todo risco mostrado na listagem, bytes mascarados e os dados para os quais esses bytes apontam. Testes que passam sem alcançar um risco não medem nada sobre ele.

## Taught in

A [página de verificação de Reverse Engineering 101](../../../manuals/reverse-engineering-101/sections/7-1-verify-reconstruction.md#what-a-pass-does-not-prove) lê as quatro afirmações, a [página do harness](../../../manuals/reverse-engineering-101/sections/7-2-a-proof-harness-outside-rea.md#leg-two-recompile-and-compare-bytes) executa ambas as etapas sobre esses candidatos, a [lição 36](../../../phases/13-tools-and-protocols/36-rebuild-and-prove-equal/) constrói o harness e a [lição de modos de falha](../../../phases/14-agent-engineering/26-failure-modes-agentic/) nomeia uma afirmação de sucesso que nenhuma verificação de estado sustenta.
