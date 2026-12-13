---
id: a2a-tck-score-reading
title: Quão conforme é um servidor que pontua 66.7 por cento
card: protocols
kind: estimate
level: 4
roles: [agentic-ai-engineer, ai-evaluation-reliability-engineer, ai-developer-relations-engineer]
rounds: [ml-depth, design-review]
tags: [a2a, conformance, tck, testing, evidence]
minutes: 12
lessons: []
manuals: [a2a-101#s-conformance-testing, a2a-101#s-ref-errors]
practice: []
cheatsheet: [a2a]
related: [protocols/a2a-version-header-missing]
updated: 2026-11-03
---

Você roda o kit oficial de conformidade A2A contra o seu servidor duas vezes. A primeira execução pontua 32.3 por cento. Após uma mudança de duas linhas no cliente JSON-RPC do próprio kit, a segunda execução pontua 66.7 por cento: 62 PASS, 31 FAIL, 11 SKIPPED e 25 NOT TESTED de 129 requisitos. Seu gerente pergunta quão conforme está o servidor. Estime o número real e defenda cada ajuste que você fizer.

## Short answer

Nenhuma das porcentagens mede o servidor isoladamente. A primeira execução perdeu 63 de 85 registros JSON-RPC porque o kit enviou POST para a URL do card com uma barra no final, o que é defeito do kit. Na segunda execução, 21 das falhas são skips dentro do corpo do teste que a versão tagueada do kit registra como FAIL, então pela regra da branch main a execução lê 62 PASS, 10 FAIL e 32 SKIPPED, ou 86.1 por cento, e dessas dez falhas três pertenciam ao servidor: as rotas REST de push ausentes e, em nível SHOULD, os ausentes `Cache-Control` e `ETag` no card.

## Full answer

### Como o kit pontua

O kit é um projeto pytest. Ele lê o card, constrói um cliente por entrada de `supportedInterfaces` e roda cada teste em cada binding declarado. Um teste MUST é uma falha rígida, um teste SHOULD é uma falha esperada e um teste MAY é pulado quando o card não tem a capacidade. As porcentagens contam apenas PASS e FAIL. Todos os 72 registros gRPC foram pulados porque o servidor não tem interface gRPC, e isso está certo, não é perda.

### Execução um: um defeito do kit

A especificação posiciona a interface em `url`. O kit anexou uma barra, o servidor respondeu 404 e 63 registros falharam por um único motivo. Corrigir o cliente do kit, não o servidor, moveu a pontuação.

### Execução dois: separe as falhas

| Grupo | Contagem | De quem |
|---|---|---|
| skips dentro do corpo de um teste, gravados como FAIL na tag | 21 | do kit; `main` os registra como SKIPPED |
| requisitos de push que passam em HTTP+JSON e falham em JSON-RPC | maioria do resto | do kit; ele envia `task_id` em snake_case, onde a especificação exige camelCase |
| rotas REST de push ausentes embora o card declarasse `pushNotifications` | 1 | do servidor; todo binding declarado precisa oferecer as mesmas operações |
| `Cache-Control` e `ETag` ausentes no card | 2 | do servidor, em nível SHOULD |

Após a correção no servidor, os seis registros de push HTTP+JSON passam, e cada requisito ainda aparece como FAIL por causa do lado JSON-RPC.

### Onde o kit diverge da especificação

O kit espera HTTP `409` para `TaskNotCancelableError`, `415` para `ContentTypeNotSupportedError`, `502` para `InvalidAgentResponseError` e gRPC `UNIMPLEMENTED` para três erros. A tabela canônica diz `400`, `400`, `500` e `FAILED_PRECONDITION`. Um servidor que segue a especificação falha nessas checagens. Ele também exige `application/json` no REST onde a especificação diz que `application/a2a+json` deve ser usado, e faz asserção rígida em testes SHOULD e MAY de cache.

### O que o kit nunca testa

Cinco comportamentos que dividem os SDKs nunca rodam: o verbo de subscribe no REST, paginação além de uma chamada, um `append` para um artefato desconhecido, a tarefa de outro chamador e um `messageId` reenviado. O conjunto NOT TESTED também cobre autorização dentro da tarefa, TLS, assinaturas de card e o cabeçalho de versão do cliente. Esses ficam por sua conta testar.

### A estimativa

Diga isto: um defeito MUST, encontrado e corrigido; duas lacunas SHOULD no cache do card; uma leitura por requisito de 86.1 por cento pela regra da branch main, com as falhas restantes atribuíveis ao cliente do próprio kit, e uma lista explícita de comportamentos não testados com seus próprios testes ao lado. Entregue `compatibility.json`, não a porcentagem.

## Follow-ups

- **Level 3:** Por que as porcentagens deixam de fora as linhas SKIPPED e NOT TESTED? Expected: essas linhas não carregam veredito, então uma porcentagem sobre elas premiaria um card que declara poucas capacidades.
- **Level 4:** Os requisitos de push passam em um binding e falham no outro. Como você classifica isso? Expected: um defeito do kit, porque os nomes de campo JSON precisam estar em camelCase e o kit envia `task_id`; mantenha o requisito como aprovado no seu próprio registro com a evidência.
- **Level 4:** O que a única falha real ensinou sobre cards? Expected: uma flag de capacidade é uma promessa para todo binding declarado, então o lado REST precisava das quatro rotas de push que o card anunciava.
- **Level 4:** Quais checagens você adiciona que faltam no kit? Expected: escopo de dono nas tarefas, um `messageId` reenviado, `append` em artefato desconhecido, o verbo REST de subscribe e paginação com o token retornado.

## Wrong answers

- "Reporte a segunda porcentagem como o índice de conformidade." Ela conta skips do kit como falhas e os parâmetros snake_case do kit como bugs seus.
- "Reporte conformidade total depois de corrigir as rotas ausentes." As duas lacunas SHOULD continuam lá, e um quarto dos requisitos nunca foi testado.
- "O kit é a especificação." Ele diverge da tabela canônica de erros em seis pontos; a especificação vence, e o próprio README do kit chama SHOULD de falha esperada.

## Taught in

A [seção de testes de conformidade](../../../manuals/a2a-101/sections/7-3-conformance-testing.md) registra ambas as execuções, e a [referência de erros](../../../manuals/a2a-101/sections/r-4-errors.md) coloca a tabela de status do kit ao lado da canônica.
