---
id: an-empty-list-is-not-none
title: Uma lista vazia que um agente leu como nenhuma
card: scenarios
kind: incident
level: 3
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, design-review]
tags: [evidence, coverage, unknowns, reverse-engineering, agents]
minutes: 25
lessons: [phases/14-agent-engineering/26-failure-modes-agentic]
manuals: []
practice: []
cheatsheet: []
related: [scenarios/plausible-is-not-equal, scenarios/exit-zero-was-not-a-pass]
updated: 2026-11-03
system:
  version: rea 6.7.0 em 27dc42d com o provedor Ghidra
  model: nenhum modelo; as fixtures são os binários ledger compilados com -O1 e -O2
  hardware: um Mac aarch64
source:
  - manuals/reverse-engineering-101/capture/out/10-mcp-09-analyze-function-percent-change-O1.json
  - manuals/reverse-engineering-101/capture/out/11-inspect-evidence-bundle-O1.json
  - manuals/reverse-engineering-101/sections/5-2-residual-unknowns-and-coverage.md
  - manuals/reverse-engineering-101/sections/4-6-analyze-function-and-pseudocode.md
---

## Situation

Um agente de código investiga o executável arm64 `ledger-arm64-O1` por meio do servidor MCP rea, com o provedor Ghidra por trás. Sua tarefa é uma revisão de segurança da divisão em `_percent_change`. O agente chama `analyze_function` uma vez e escreve no relatório: "A função é uma folha. Ela não chama nada, portanto a divisão não pode alcançar um callback ou um handler." Um revisor pergunta de onde vem essa frase. O agente aponta para uma linha do dossiê, o array `callees`, que está vazio.

O revisor não aceita a linha como prova e pede que você diga o que o dossiê estabelece e o que não estabelece. Você tem o dossiê, a linha do mesmo registro no resumo do bundle e as páginas do manual que descrevem ambos. O relatório vence em uma hora, e a frase sobre a função folha é a base em que o restante da revisão se apoia.

## Evidence

- [o array callees do dossiê](evidence/the-callees-line.txt)
- [o array unresolved_calls do mesmo dossiê](evidence/unresolved-calls.txt)
- [o bloco relationship_coverage do registro](evidence/the-coverage-block.txt)
- [as dez limitações do registro](evidence/the-limitations.txt)
- [as contagens de value_flow do mesmo registro no resumo do bundle](evidence/value-flow-counts.txt)
- [o cabeçalho do resumo do bundle](evidence/bundle-summary-head.txt)
- [a faceta assembly do mesmo dossiê](evidence/the-assembly-facet.txt)

## Questions

1. O array callees está vazio. Cite dois estados diferentes do mundo que produzem essa mesma linha.
2. Qual campo do registro informa o quão completo é o conjunto de callees, e o que o valor dele cobre?
3. A lista de limitações é longa. Qual delas qualifica o array callees, e como ela muda a frase do relatório?
4. O resumo do bundle reporta contagens para o fluxo de valores. Por que o rea garante um zero ali e não garante um array vazio no dossiê?
5. Qual evidência no mesmo registro define se a função faz alguma chamada? Escreva a frase que o relatório deveria trazer no lugar.
6. Se nenhuma faceta definisse a questão, o que você registraria e o que encerraria a dúvida?

## Walkthrough

1. **Separe o array da afirmação.** Um array `callees` vazio diz que o provedor não retornou nenhuma referência de chamada resolvida. Ele não diz que nenhuma chamada existe. Os dois estados que geram a mesma linha são uma função sem chamadas e uma função cujas chamadas o Ghidra não conseguiu resolver para um destino. O agente escolheu um estado sem olhar mais adiante.
2. **Leia a segunda lista vazia.** `unresolved_calls` também está vazio. Isso remove um caso: o Ghidra não viu nenhum ponto de chamada com destino desconhecido. Não remove fluxos computados ou indiretos que nunca chegaram a virar uma referência.
3. **Leia o bloco de cobertura.** `relationship_coverage.status` é `complete`, e seu diagnóstico diz que apenas referências de chamada resolvidas do Ghidra são retornadas, e que chamadas computadas ou indiretas não resolvidas permanecem desconhecidas. Completo significa que o rea retornou todo o conjunto resolvido sem limite de leitura. É uma afirmação sobre a leitura do provedor, não sobre o programa em tempo de execução.
4. **Encontre a limitação aplicável.** A sétima das dez strings diz que os metadados de referência resolvida identificam as arestas que o Ghidra encontrou, e que fluxos sem destino não resolvidos permanecem desconhecidos. O próprio registro diz como ler seus arrays vazios. A regra do manual é a mesma: ausência de cobertura significa desconhecido, não ausente.
5. **Compare com uma contagem que traz uma declaração.** O resumo do bundle mostra o objeto `value_flow` do mesmo registro: `truncated` é falso, e as operações, entradas e arestas omitidas são todas 0. Esses zeros vêm com uma flag que diz que nada foi cortado. O array `callees` não traz essa flag. Um zero com declaração de truncamento é uma contagem. Uma lista vazia sem declaração é uma observação de que nada foi visto.
6. **Leia os contadores de incógnitas.** O cabeçalho do resumo diz que `unknown_revisions` é 0. Esse número significa que nenhuma incógnita havia sido registrada quando o bundle foi exportado. Não significa que a investigação não tenha perguntas em aberto.
7. **Use a faceta observada.** A faceta assembly contém seis instruções: um desvio condicional após comparação com zero, uma subtração, um carregamento da constante, uma multiplicação, uma divisão com sinal e um retorno. Nenhuma delas transfere o controle para outra função. O assembly é o texto da listagem que o Ghidra observou, e é a evidência de que a afirmação de função folha precisa. O array callees era a linha errada para sustentar uma frase verdadeira.

## Resolution

A afirmação no relatório estava certa, e a evidência abaixo dela estava errada. A frase corrigida diz: "O assembly de `_percent_change` tem seis instruções e nenhuma instrução de chamada; o dossiê não reporta nenhum callee resolvido com cobertura completa sobre referências resolvidas, e o registro afirma que fluxos sem destino não resolvidos permanecem desconhecidos." O relatório cita a faceta assembly, o bloco de cobertura e a limitação, e menciona o array `callees` apenas como observação secundária.

A equipe também muda a forma como o agente escreve. Uma regra nas instruções dele agora determina que uma lista vazia seja reportada como "nenhum observado" com o status de cobertura ao lado, nunca como "nenhum". Quando nenhuma faceta observada resolve uma questão, o agente chama `record_unknown` com a pergunta, a autoridade que a encerraria e uma sondagem recomendada. Para uma questão de chamada, seria autoridade `shipped-artifact` e confiança `observed`, a partir do assembly ou de uma captura de processo, como já pedem as incógnitas abertas por `compare_functions`.

## Wrong turns

- "O array callees está vazio e a cobertura está completa, logo a função comprovadamente não chama nada." Completo cobre as referências resolvidas que o Ghidra retornou. A própria limitação do registro diz que fluxos sem destino não resolvidos permanecem desconhecidos.
- "Registre uma incógnita residual e entregue o relatório com a questão em aberto." O mesmo registro traz uma faceta observada que responde à pergunta. Leia todas as facetas antes de abrir uma incógnita.
- "O resumo do bundle diz zero incógnitas, então nada está em aberto." Esse contador reporta as incógnitas que foram registradas. Ele não consegue contar as perguntas que ninguém anotou.
- "Confie no pseudocódigo; ele também não mostra nenhuma chamada de função." O pseudocódigo é uma leitura do descompilador com tipos de baixa confiança, como o mesmo manual mostra para essa função. Cite as instruções, não a interpretação delas.

## Generalize

Uma lista no resultado de uma ferramenta é uma afirmação sobre o que a ferramenta viu, não sobre o que existe. Antes de transformar uma lista vazia em "nenhum", encontre o campo que declara a cobertura dessa lista e a limitação que a qualifica, e prefira uma contagem acompanhada de flag de truncamento a um array sem nada. Quando uma faceta for uma interpretação, procure a faceta que é uma observação da mesma coisa e cite essa. Quando nenhuma observação resolver a pergunta, registre a pergunta por escrito com a evidência que a encerraria.

## Taught in

A [página de cobertura de Reverse Engineering 101](../../../manuals/reverse-engineering-101/sections/5-2-residual-unknowns-and-coverage.md#what-an-empty-list-proves) lê essas mesmas linhas, a [página do dossiê](../../../manuals/reverse-engineering-101/sections/4-6-analyze-function-and-pseudocode.md) lista as dezesseis facetas e mostra as seis instruções, a [lição de modos de falha](../../../phases/14-agent-engineering/26-failure-modes-agentic/) classifica uma afirmação que ultrapassa suas evidências como alucinação de agente, e a [lição 35](../../../phases/13-tools-and-protocols/35-evidence-confidence-and-unknowns/) constrói o registro de incógnitas em Python.
