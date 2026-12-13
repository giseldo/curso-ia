---
id: conformance-score-of-32-percent
title: Uma pontuação de conformidade de 32.3 por cento
card: scenarios
kind: incident
level: 4
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer, forward-deployed-ai-engineer]
rounds: [design-review, debugging]
tags: [a2a, conformance, tck, test-defects, binding-equivalence, release-gate]
minutes: 30
lessons: [phases/14-agent-engineering/26-failure-modes-agentic]
manuals: []
practice: []
cheatsheet: [a2a]
related: [scenarios/task-not-found-in-two-bindings]
updated: 2026-11-03
system:
  version: A2A 1.0.1 com o kit de captura do manual (os agentes test-runner, code-reviewer e deployer)
  model: nenhum modelo; os agentes são fixtures determinísticas
  hardware: uma máquina, localhost, sem rede
source:
  - manuals/a2a-101/research/tck-run.md
  - manuals/a2a-101/research/tck-summary.txt
  - manuals/a2a-101/sections/7-3-conformance-testing.md
  - manuals/a2a-101/sections/5-5-errors.md
  - manuals/a2a-101/sections/4-6-push-notification-configs.md
---

## Situation

O servidor A2A de uma equipe está pronto para o primeiro release. O gate de release executa o kit oficial de conformidade, `a2a-tck` na tag `1.0.0.alpha2`, contra o servidor e exige uma pontuação de aprovação. O painel mostra compatibilidade geral de 32.3 por cento, e o gate está vermelho. O líder de engenharia abre um chamado com o título "corrigir as 63 checagens JSON-RPC com falha" e pede uma estimativa a você.

O servidor sob teste é o agente `test-runner` do kit. Seu card declara uma interface JSON-RPC e uma HTTP+JSON, streaming e notificações push, e nenhum gRPC. Você tem o registro de duas execuções contra ele no mesmo dia: a primeira com o TCK como publicado, e a segunda após uma alteração de duas linhas no cliente JSON-RPC do próprio TCK, repetida contra o servidor depois de uma correção. Seu trabalho é dizer quais falhas pertencem ao servidor, quais pertencem ao kit de testes e o que o gate deve ler.

## Evidence

- [os números das duas execuções, de compatibility.json e pytest](evidence/two-runs.txt)
- [por que existe uma segunda execução: onde o TCK enviou suas requisições JSON-RPC](evidence/why-run-2.txt)
- [duas regras de contabilização do TCK que mudam como os números são lidos](evidence/two-accounting-facts.txt)
- [os dez requisitos que falham em uma asserção real, por classe](evidence/the-ten-real-failures.txt)
- [os requisitos de push após a correção, veredito por binding](evidence/push-rows.txt)
- [o único defeito que a execução encontrou no servidor e sua correção](evidence/the-kit-defect.txt)
- [onde o TCK diverge da especificação, em ordem de efeito](evidence/departures-in-order.txt)

## Questions

1. Qual causa única explica a maior parte da primeira execução, e de quem é o defeito?
2. Após a segunda execução, por que a maioria dos requisitos com falha restantes ainda não diz nada sobre o servidor?
3. Dos requisitos que falham em uma asserção real, quantos são do servidor e em qual nível?
4. Os requisitos de push passam em um binding e falham no outro. O que o TCK registra para cada um e por quê?
5. Qual foi o único defeito real, qual regra ele quebra e como a correção foi verificada?
6. Escreva a regra de release: o que o gate lê e o que ele faz com uma falha pertencente ao kit de testes?

## Walkthrough

1. **Leia as duas execuções.** A execução 1 pontuou 32.3 por cento: 30 requisitos passaram, 63 falharam, 11 foram pulados e 25 não foram testados, de 129. No transporte JSON-RPC, 12 registros passaram, 63 falharam e 10 foram pulados, de 85. A execução 2 pontuou 66.7 por cento: 62 passaram, 31 falharam, 11 pulados, 25 não testados, e o transporte JSON-RPC marcou 66, 29 e 7 de 102 registros. Todos os 72 registros gRPC foram pulados em ambas as execuções, porque o card não declara interface gRPC. O servidor não mudou entre as duas pontuações, além da correção de push, e essa correção não alterou nenhum veredito.
2. **Leia por que a execução 2 existe.** O cliente JSON-RPC do TCK faz POST para `/` em um cliente HTTP cuja base é a URL da interface. A biblioteca anexa uma barra à base, então toda requisição foi para a URL do card mais uma barra final. O servidor roteia JSON-RPC na URL exata e responde 404 com "No such path". 63 dos 85 registros JSON-RPC na execução 1 falham ou são pulados por esse único motivo. O próprio servidor de referência do TCK declara sua interface na raiz do host, onde as duas URLs são iguais, então o kit nunca encontra o próprio defeito. A especificação exige que uma interface declare sua URL, e nada exige que um servidor também responda na URL com barra. A mudança de duas linhas substitui `/` pela URL base, e cada um desses registros passa.
3. **Leia a contabilização.** A tag registra um skip levantado dentro do corpo de um teste como falha. O branch main do TCK corrigiu isso e explicou por quê: registrar como falha deturparia o resultado. Na execução 2, 21 dos 31 requisitos com falha são esses skips, a maioria vinda de um pré-requisito que espera um agente que estacione uma tarefa em estado input-required, o que `test-runner` nunca faz. Com a regra do main, a execução lê 62 aprovados, 10 falhos, 32 pulados, 25 não testados: 86.1 por cento no geral e 89.4 por cento nos requisitos MUST. A segunda regra: a entrada por transporte é o último registro gravado, então um requisito pode mostrar aprovação em um transporte ao lado de um veredito de falha.
4. **Leia os dez.** Nenhum falha por conta do servidor no nível MUST. Sete são do TCK: um erro de content-type obrigatório contado como falha, duas checagens de substring de content-type que querem `application/json` onde a especificação prefere `application/a2a+json`, um teste que envia um corpo não-JSON e espera -32005 onde a especificação dá -32700, o `task_id` em snake_case na criação de push, e um MAY que o teste asserta. Dois vêm da história do agente de exemplo do TCK, que espera saídas fixas que este agente não produz. Dois são omissões SHOULD que o servidor documenta: sem `Cache-Control` e sem `ETag` no card.
5. **Leia as linhas de push.** Seis requisitos de push mostram `http_json=PASS`, `jsonrpc=FAIL` e o veredito FAIL, porque um requisito falha quando qualquer transporte falha. O lado JSON-RPC falha porque o TCK envia `task_id` onde a regra camelCase da especificação dá `taskId`. O servidor lê `taskId`, não encontra tarefa e responde -32001. O cliente HTTP+JSON envia camelCase e passa. `PUSH-GET-002` passou em JSON-RPC pelo mesmo motivo errado: o servidor respondeu não encontrado para qualquer id de configuração, então o teste nunca verificou uma real.
6. **Leia o defeito.** Antes da correção, o binding HTTP+JSON não servia nenhuma rota sob `tasks/{id}/pushNotificationConfigs`, enquanto o card declarava ambos os bindings com notificações push ligadas. A seção 5.1 da especificação diz que todos os protocolos suportados devem fornecer o mesmo conjunto de operações. A execução registrou isso como `PUSH-CREATE-001` falhando em HTTP+JSON com "404 Method not found" e cinco skips dependentes. A correção adicionou as quatro rotas REST atrás da mesma guarda de capacidade. A repetição da execução 2 virou seis registros HTTP+JSON para aprovado e elevou a contagem do pytest de 113 para 119, e oito checagens manuais cobriram criar, obter, listar, id ausente, excluir, obter após excluir, excluir de novo e tarefa desconhecida.
7. **Leia as divergências.** Oito, em ordem de efeito: a barra final, os parâmetros snake_case, a substring de content-type, o erro esperado ausente em um requisito, o corpo não-JSON, asserções rígidas em testes SHOULD e MAY, o skip registrado como falha, e códigos de status latentes de 409, 415 e 502 onde a especificação diz 400, 400 e 500. Duas das oito estão corrigidas no branch main do TCK.

## Resolution

Os 32.3 por cento mediram como o TCK montava uma URL, e os 66.7 por cento mediram como ele contava um skip. Por requisito, o servidor não quebra nenhum MUST. Seu único defeito real, encontrado pela segunda execução, foram as rotas de push ausentes em HTTP+JSON, e a correção é verificada por seis registros e oito checagens manuais. Duas omissões SHOULD permanecem e estão documentadas. A regra de release lê `compatibility.json` por requisito, nunca a porcentagem. Ela classifica todo não-aprovado como do servidor, do TCK, do agente de exemplo, não suportado por design ou não testado. Ela bloqueia apenas em uma falha MUST que seja do próprio servidor, acompanha as omissões SHOULD e reporta cada defeito do TCK upstream com a checagem de rede que o comprova. Também mantém uma lista do que o TCK não testa nessa tag, entre eles equivalência de bindings, assinaturas de card e escopo de proprietário, e a equipe testa isso por conta própria.

## Wrong turns

- "Corrija as 63 falhas." 63 registros falham por um motivo que mora no cliente de testes, e nenhuma regra exige que um servidor responda na URL com barra. Uma mudança de duas linhas no TCK remove todas elas.
- "Renomeie os parâmetros JSON-RPC para snake_case para as checagens de push passarem." A especificação exige camelCase, e o próprio cliente HTTP+JSON do TCK envia camelCase e passa. O servidor quebraria a especificação para satisfazer o kit.
- "Envie application/json para as checagens de content-type passarem." A especificação prefere `application/a2a+json`, e as implementações se dividem. Aceite ambos ao ler e continue enviando o que a especificação prefere.
- "Libere o release quando a porcentagem atingir um limiar." A porcentagem conta apenas PASS e FAIL. A regra de skip sozinha move de 66.7 para 86.1 sem nenhuma mudança no servidor, então um limiar mede a versão do TCK.
- "As checagens de push passam em HTTP+JSON, logo a equivalência de bindings está coberta." Os quatro requisitos de equivalência não são testados nessa tag. O defeito foi pego por acidente em um teste de push, e a próxima lacuna não será.

## Generalize

Uma pontuação de conformidade é uma medição, e o instrumento tem seus próprios defeitos. Antes de agir sobre o número, leia por requisito, separe as falhas do instrumento das falhas do sujeito, execute de novo após corrigir o instrumento e pergunte o que o instrumento não mede de forma alguma. O único defeito real aqui estava na lacuna entre dois bindings, um lugar que o kit não testou.

## Taught in

A [página de testes de conformidade de A2A 101](../../../manuals/a2a-101/sections/7-3-conformance-testing.md) registra essas duas execuções e a tabela de divergências, a [página de erros](../../../manuals/a2a-101/sections/5-5-errors.md) e a [página de notificações push](../../../manuals/a2a-101/sections/4-6-push-notification-configs.md) trazem as regras por trás das linhas de content-type e push, e a [lição de modos de falha](../../../phases/14-agent-engineering/26-failure-modes-agentic/) alerta que monitoramento que olha apenas para o número principal perde as falhas que importam.
