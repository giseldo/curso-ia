---
id: fail-closed-proof-record
title: Um registro de prova que fica unknown sem compilador
card: evidence-reverse-engineering
kind: design
level: 4
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [system-design, design-review]
tags: [reverse-engineering, proof, verification, evidence, fail-closed]
minutes: 15
lessons: [phases/13-tools-and-protocols/36-rebuild-and-prove-equal, phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns]
manuals: [reverse-engineering-101#s-verify-reconstruction, reverse-engineering-101#s-a-proof-harness-outside-rea]
practice: []
cheatsheet: [reverse-engineering]
related: [evidence-reverse-engineering/byte-match-is-not-source, evidence-reverse-engineering/hazard-grid-estimate]
updated: 2026-11-03
---

Projete o registro de prova para uma função reconstruída aceito pelo registro de obrigações. O validador interno da ferramenta avalia afirmações declaradas contra registros de comparação, e sua limitação fixa diz "Pass means every declared claim passed; it does not establish global implementation equivalence"; sua regra de prontidão diz que nada mais fraco que pass soma para pass. Seu host de CI não tem compilador C. Diga o que o seu registro contém, como seu id é formado, quais afirmações ele pode ou não carregar da ferramenta e qual status ele recebe nesse host.

## Short answer

Emita um registro de evidência próprio, já que nenhuma ferramenta pública o emite, e dê a ele `predicate_type: rea.reconstruction-proof`, `operation: verify_reconstruction_obligations`, `confidence: observed`, `authority: controlled-replay` e um `normalized_result` com `passed`, `status` e uma lista de afirmações, cada uma `behavioral` ou `structural-function` com seu status e os ids `ev_` dos dossiês da função nos quais ela se apoia, repetidos em `evidence_links`. O id é `ev_` mais o SHA-256 do registro sem seu id sobre JSON compacto com chaves ordenadas. A agregação é fail-closed: `fail` vence, depois `unknown`, e uma lista vazia de afirmações é `unknown`. O validador da ferramenta só consegue avaliar uma afirmação `structural-function` como mesmo texto do provedor em uma dimensão, portanto comportamento e bytes vêm das suas próprias duas etapas; em um host sem compilador as afirmações comportamentais ficam `unknown`, e o registro diz `unknown` mesmo quando ambas as afirmações de bytes passam.

## Full answer

### Por que o pass da ferramenta não basta

Uma afirmação `structural-function` nomeia uma de nove dimensões de um registro `compare_functions`, e o verificador calcula seu status em uma ordem fixa: qualquer limitação a torna `unknown`, um `changed` observado a torna `fail`, um `unknown` observado ou uma incógnita residual aberta a torna `unknown`, caso contrário `pass`. A execução gravada enviou quatro afirmações e obteve dois passes e duas falhas. As afirmações `total` falharam embora ambos os builds tenham vindo da mesma linha de código-fonte, porque `-O2` desenrolou o loop em 62 instruções onde `-O1` tinha 13; texto diferente não significa comportamento diferente. O inverso também vale: um rebuild com uma constante errada em uma tabela de consulta imprime o mesmo texto de assembly, então uma afirmação de texto pode passar em uma função errada. Nada na ferramenta executa ou compila uma função.

### As duas etapas que você executa

A etapa um compila o original e o candidato em um programa sob nomes diferentes, executa uma grade com uma classe por risco e registra cada célula, incluindo uma armadilha. A etapa dois recompila o candidato com as flags originais, mascara os campos de realocação, compara os registros de realocação pela forma e lê as constantes para as quais apontam. Cada etapa produz uma afirmação por função, e cada afirmação vincula os registros de dossiê da função que cobre. A afirmação comportamental sem um compilador é `unknown`, não ignorada e não aprovada.

### Autoridade e id

`authority` é `controlled-replay`, porque a prova vem de um harness que você executou e não apenas do arquivo objeto; `shipped-artifact` afirmaria que o arquivo por si só sustenta a igualdade, o que não é verdade. O id não exclui nada além de si mesmo: adicionar uma afirmação ou uma execução altera o conteúdo e o id, portanto uma prova produzida depois em um host com compilador é um novo registro, e ambos são mantidos. Nenhuma ferramenta pública emite esse registro; o livro-razão de obrigações espera por ele, e você o emite.

### Acionando o verificador

O verificador da ferramenta é uma das 65 ferramentas MCP sem comando de CLI, então um cliente stdio envia `initialize`, a notificação initialized e `tools/call`. Ambos os dossiês e o registro de comparação precisam estar na mesma conexão, porque o verificador lê o pacote da conexão, e um fechamento limpa os registros retidos; exporte o pacote antes de fechar.

### A regra de prontidão, copiada

Um resultado de estágio de fail, unknown, unsupported, truncated ou skipped nunca soma para pass. Essa frase é a função de agregação.

## Follow-ups

- **Level 3:** Por que a autoridade é `controlled-replay` e não `shipped-artifact`? Expected: o fato veio de uma execução e de uma recompilação que você controlou; o arquivo sozinho não consegue mostrar equivalência entre duas funções.
- **Level 4:** O verificador aprovou ambas as afirmações de `percent_change` enquanto o status geral da comparação era `unknown`. Como? Expected: cada afirmação lê sua própria dimensão; a dimensão unknown era `references`, e a incógnita residual que ela abriu nomeia apenas `overall` e `references`.
- **Level 4:** Um compilador aparece no host de CI na semana seguinte. O que acontece com o registro? Expected: as afirmações comportamentais rodam de novo e passam, o conteúdo muda, logo um novo id é emitido e o registro `unknown` anterior é mantido como histórico.

## Wrong answers

- "Um pass do verificador prova que o rebuild é igual ao original." Sua própria limitação diz o contrário; ele comparou texto do descompilador em uma dimensão.
- "Marque as afirmações comportamentais como aprovadas no CI já que os bytes coincidiram." Nada mais fraco que pass soma para pass; uma execução ausente é `unknown`.
- "Mantenha o mesmo id após adicionar os resultados da execução." O id é um hash de conteúdo; um registro alterado é um novo registro.

## Taught in

A [lição de rebuild](../../../phases/13-tools-and-protocols/36-rebuild-and-prove-equal/) emite o registro e sua agregação fail-closed, a [seção de verificação](../../../manuals/reverse-engineering-101/sections/7-1-verify-reconstruction.md) mostra as quatro afirmações avaliadas e a regra de prontidão, e a [seção do harness de prova](../../../manuals/reverse-engineering-101/sections/7-2-a-proof-harness-outside-rea.md) executa as duas etapas.
