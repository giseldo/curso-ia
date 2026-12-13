---
id: which-side-failed-the-engine-or-the-input
title: Qual lado falhou, a engine ou a entrada
card: scenarios
kind: incident
level: 2
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer]
rounds: [debugging, screen]
tags: [errors, mcp, reverse-engineering, retries, agents]
minutes: 20
lessons: [phases/14-agent-engineering/26-failure-modes-agentic]
manuals: []
practice: []
cheatsheet: []
related: [scenarios/an-empty-list-is-not-none]
updated: 2026-11-03
system:
  version: rea 6.7.0 at 27dc42d with the Ghidra provider
  model: no model; the fixtures are the ledger binaries built at -O1 and -O2
  hardware: um Mac aarch64
source:
  - manuals/reverse-engineering-101/capture/out/00-commands.txt
  - manuals/reverse-engineering-101/capture/out/04-inspect-binary-layout.json
  - manuals/reverse-engineering-101/capture/out/10-mcp-session.txt
  - manuals/reverse-engineering-101/capture/out/10-mcp-13-analyze-function-missing.json
  - manuals/reverse-engineering-101/capture/out/10-mcp-server.log
  - manuals/reverse-engineering-101/sections/r-3-errors.md
  - manuals/reverse-engineering-101/sections/8-1-the-rea-mcp-server.md
---

## Situation

Um time envolve o rea em um pipeline de agente que analisa binários durante a noite. O wrapper tem uma única regra para falhas: em qualquer chamada com falha, feche o alvo, pare o processo Java, abra o alvo de novo e tente novamente. O log da noite mostra que a engine foi reiniciada onze vezes, cada reinício seguido pela mesma falha, e a importação do alvo foi paga novamente a cada vez. Duas falhas aparecem no log, e o wrapper as tratou da mesma forma.

A primeira veio da linha de comando no Mac que roda o pipeline: uma inspeção de layout de um arquivo objeto saiu com código 1. A segunda veio da sessão MCP: `analyze_function` retornou um erro para um nome de procedimento que o agente havia digitado. Você tem o registro do comando, os dois envelopes de erro, o índice da sessão e o log do servidor. Diga o que foi cada falha e escreva a regra de retry que o wrapper deveria ter tido.

## Evidence

- [a chamada CLI que saiu com 1](evidence/layout-call-exit-1.txt)
- [o envelope completo daquela chamada](evidence/capability-unavailable.txt)
- [três chamadas consecutivas da sessão MCP](evidence/session-around-the-error.txt)
- [o erro decodificado da chamada MCP](evidence/invalid-request-envelope.txt)
- [o final do objeto diagnostics](evidence/diagnostics-tail.txt)
- [o log do servidor em torno da chamada com falha](evidence/server-log-around-the-error.txt)

## Questions

1. Ambos os envelopes têm os mesmos cinco campos. Quais dois campos decidem o que fazer em seguida, antes de ler a mensagem?
2. A primeira falha diz que um perfil suporta apenas Linux x64. O que estava errado: o host, o arquivo ou a engine, e qual é a próxima chamada correta?
3. A segunda falha é `retryable: true`. O que um retry com os mesmos argumentos retornaria, e o que precisa mudar?
4. Como o objeto diagnostics diz que o processo Ghidra estava saudável quando a chamada falhou?
5. Nomeie os códigos para os quais reiniciar a engine é a resposta correta.

## Walkthrough

1. **Leia code, category e retryable primeiro.** Todo erro do rea carrega `code`, `category`, `message`, `retryable` e `remediation`. O código é o discriminador, um de vinte. A categoria é uma de dez e nomeia o tipo de problema. A flag diz se a mesma chamada pode ter sucesso depois. A mensagem é para uma pessoa. Um wrapper desvia pelos dois primeiros campos e pela flag, nunca pelo texto da mensagem.
2. **Leia a falha da CLI.** O registro de comando mostra `inspect-binary-layout` no arquivo objeto, saída 1 após 0.6 s. O envelope tem código `capability_unavailable`, categoria `unsupported_provider` e `retryable: false`. Os detalhes nomeiam o provedor `pwntools-elf` e a operação. Esse provedor roda em uma plataforma, Linux x64, e o pipeline roda em um Mac. A engine nunca rodou. A próxima chamada certa é outro provedor ou outro host, e o manual usa `inspect-macho` como ferramenta de layout nesta máquina. Nenhum reinício consegue mudar um provedor que não roda aqui.
3. **Leia a falha MCP.** O índice da sessão mostra a chamada anterior e a posterior ambas concluídas no mesmo alvo aberto, e a chamada com falha levou 4 ms. O erro decodificado tem código `invalid_request`, categoria `invalid_input` e `retryable: true`. O único item em details diz que o nome do procedimento é desconhecido. A flag significa que uma chamada corrigida pode ter sucesso na mesma conexão. Um retry com o mesmo nome retorna o mesmo erro, então o argumento precisa mudar, e `list_procedures` dá os nomes que existem.
4. **Leia os diagnósticos.** `failure_output` guarda stdout e stderr que o Ghidra escreveu durante a requisição com falha: ambos vazios, com `complete: true`. O código remoto é `not_found`. Uma saída vazia e completa com um código remoto diz que a engine respondeu à pergunta e a resposta foi não. O log do servidor concorda: duas linhas no nível 40, uma para a camada bridge e outra para a camada server, com duração de 2.73 ms, e a linha seguinte é `close_binary` com status `ok`. A engine estava saudável antes, durante e depois.
5. **Posicione o reinício.** Um reinício responde a outra família de códigos: `provider_unavailable`, `provider_timeout` e um `execution_failure` cujos diagnósticos mostram saída incompleta. O manual nomeia `provider_timeout` como o código de uma primeira chamada apoiada pelo Ghidra que passa do prazo de inicialização de 330,000 ms, e `target_unavailable` como o código de toda ferramenta de provedor antes de `open_binary`. Nenhum deles apareceu nessas duas falhas.

## Resolution

Nenhuma das falhas era da engine. A primeira era um provedor que não roda no host, não passível de retry, corrigida por outra ferramenta. A segunda era um argumento errado, passível de retry depois que o argumento muda, e o processo Ghidra continuou de pé e atendeu a próxima chamada na mesma sessão. Os onze reinícios não compraram nada e custaram uma importação cada.

O wrapper agora lê `category` e `retryable` antes de qualquer outra coisa. `unsupported_provider` e `unsupported_target` roteiam para outro provedor ou host e param. `invalid_input` corrige o argumento a partir de uma listagem e tenta novamente uma vez. `unavailable`, `timeout` e um `execution_failure` com saída incompleta reiniciam a engine, com um limite na contagem. Todo o resto é reportado a uma pessoa com a mensagem e a remediação. Após a mudança, a noite seguinte rodou sem nenhum reinício, e as duas falhas viraram uma linha cada no relatório.

## Wrong turns

- "Saída 1 significa que a engine caiu; reinicie." O envelope diz `unsupported_provider`, não passível de retry. O provedor nunca iniciou, e um reinício não inicia nada novo.
- "retryable é true, então tente a mesma chamada de novo." A flag diz que a chamada pode ter sucesso depois, após a entrada mudar. O mesmo nome desconhecido recebe a mesma resposta.
- "Faça match no texto da mensagem para decidir o desvio." Mensagens são escritas para pessoas e podem mudar entre versões. O código, a categoria e a flag são o contrato.
- "Qualquer linha de nível 40 no log do servidor significa que a bridge está doente." Ambas as linhas registram uma requisição com falha que concluiu em 2.73 ms, e a linha seguinte registra uma chamada bem-sucedida na mesma conexão.

## Generalize

Um envelope de erro é uma resposta tipada, e uma política de retry que ignora seu tipo transforma toda falha na mais cara. Leia o discriminador e a flag retryable, mantenha uma tabela de categoria para ação e olhe os diagnósticos para provar que a engine estava viva antes de reiniciá-la. A correção mais barata para a maioria das falhas é uma entrada alterada, e a mais cara é uma partida a frio, então a política precisa separá-las.

## Taught in

A [referência de erros de Reverse Engineering 101](../../../manuals/reverse-engineering-101/sections/r-3-errors.md#the-shape-every-rea-error-has) lista os cinco campos e os vinte códigos, a [página de dossiê](../../../manuals/reverse-engineering-101/sections/4-6-analyze-function-and-pseudocode.md#a-name-that-does-not-exist) lê o erro de nome desconhecido e suas linhas de log, a [página do servidor MCP](../../../manuals/reverse-engineering-101/sections/8-1-the-rea-mcp-server.md#the-startup-deadline-against-the-client-default) dá o prazo de inicialização e a recuperação que um timeout merece, e a [lição de modos de falha](../../../phases/14-agent-engineering/26-failure-modes-agentic/) nomeia erros em cascata como o modo em que uma resposta errada dispara mais chamadas.
