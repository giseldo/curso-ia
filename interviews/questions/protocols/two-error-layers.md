---
id: two-error-layers
title: Um erro de protocolo não é um erro de ferramenta
card: protocols
kind: concept
level: 1
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [screen, coding]
tags: [mcp, json-rpc, iserror, output-schema, tools]
minutes: 6
lessons: [phases/13-tools-and-protocols/07-building-an-mcp-server, phases/13-tools-and-protocols/28-mcp-tool-contracts-and-content]
manuals: []
practice: []
cheatsheet: [mcp-server-build]
related: [protocols/tool-resource-or-prompt]
updated: 2026-11-03
---

Seu servidor MCP tem uma ferramenta `route_report` que lê um relatório de uma fonte upstream. Um revisor lê o handler e encontra duas coisas. Quando a fonte upstream está fora do ar, o handler retorna um erro JSON-RPC. Quando um cliente envia um nome de ferramenta que o servidor não conhece, o handler retorna um resultado com `isError: true`. Isso está na ordem certa?

## Short answer

Não, ambos os casos estão invertidos. Um erro JSON-RPC significa que a requisição não pôde ser despachada de jeito nenhum: nome de ferramenta desconhecido, envelope malformado, metadados de requisição ausentes ou cursor inválido. Um resultado completo com `isError: true` significa que uma chamada válida chegou à ferramenta e a ferramenta reporta uma falha sobre a qual o modelo pode agir, como uma fonte indisponível neste momento.

## Full answer

### Duas camadas, dois públicos

| Camada | Use para | Quem repara |
|---|---|---|
| `error` JSON-RPC | o envelope ou os parâmetros do método são inválidos | o cliente ou o desenvolvedor |
| resultado com `isError: true` | a ferramenta rodou e reporta uma falha acionável | muitas vezes o modelo, mudando argumentos ou esperando |

Um modelo consegue ler "fonte do relatório indisponível" e tentar mais tarde ou avisar o usuário. Ele não consegue reparar um servidor que rejeitou uma requisição bem-formada como falha de ferramenta, porque não sabe que a requisição nunca rodou.

### O output schema continua valendo

Uma vez que um servidor publica um `outputSchema`, todo resultado completo se compromete com `structuredContent` em conformidade. A flag `isError` classifica o desfecho. Ela não dispensa o contrato. Portanto modele a falha dentro do schema. A falha de exemplo de `route_report` retorna a região solicitada com `accepted: false`, mais texto de erro, mais `isError: true`.

### Códigos errados mandam o sinal errado

Metadados de requisição ausentes são invalid params, `-32602`. Uma versão de protocolo não suportada é `-32022` com `requested` e `supported` nos dados do erro. Um método desconhecido é erro method-not-found. Mantenha esses distintos, porque um cliente lê o código para decidir se corrige a requisição, tenta outra versão ou para.

### Anotações não decidem nada disso

`readOnlyHint`, `destructiveHint`, `idempotentHint` e `openWorldHint` são dicas para apresentação e confirmação. O servidor ainda impõe autorização, e o cliente ainda valida resultados.

## Follow-ups

- **Level 1:** Chega uma requisição sem a versão de protocolo em `params._meta`. Qual código? Expected: `-32602`, invalid params, nunca preenchido a partir de uma chamada anterior.
- **Level 2:** A ferramenta publica um output schema. Um resultado de erro precisa bater com ele? Expected: sim; todo resultado completo, incluindo `isError: true`, precisa retornar `structuredContent` em conformidade.
- **Level 2:** Por que o host valida `structuredContent` em vez de confiar no descritor? Expected: um servidor pode violar o próprio schema, um modelo não consegue reparar isso, então o cliente valida antes do uso pelo modelo.
- **Level 3:** Uma chamada de ferramenta válida tem um argumento que falha no schema de entrada. Qual camada? Expected: parâmetros do método são inválidos, então erro JSON-RPC; o modelo em TypeScript do projeto final em vez disso retorna resultado completo com `isError: true` sem invocar o executor, então nomeie sua escolha e aplique em todo lugar.

## Wrong answers

- "Retorne `isError` para tudo para o modelo sempre receber texto." Um envelope malformado então parece falha de ferramenta, e o modelo tenta de novo uma requisição que nunca pode rodar.
- "Uma ferramenta desconhecida é falha de ferramenta." A chamada nunca chegou a uma ferramenta, então é um erro de despacho na camada de protocolo.
- "Um resultado de erro pode pular o output schema." A flag classifica o desfecho, e o contrato publicado continua valendo.

## Taught in

A [lição de servidor](../../../phases/13-tools-and-protocols/07-building-an-mcp-server/) nomeia as duas camadas, e a [lição de contratos de ferramentas](../../../phases/13-tools-and-protocols/28-mcp-tool-contracts-and-content/) vincula resultados de erro ao output schema.
