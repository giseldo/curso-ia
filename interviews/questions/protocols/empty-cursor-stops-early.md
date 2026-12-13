---
id: empty-cursor-stops-early
title: O loop de paginação que para duas páginas antes
card: protocols
kind: code-reading
level: 2
roles: [agentic-ai-engineer, ai-developer-relations-engineer]
rounds: [coding, debugging]
tags: [mcp, pagination, cursor, tools-list, code-reading]
minutes: 7
lessons: [phases/13-tools-and-protocols/28-mcp-tool-contracts-and-content]
manuals: []
practice: []
cheatsheet: [mcp-client-transports]
related: [protocols/two-error-layers]
updated: 2026-11-03
---

Um cliente coleta a lista de ferramentas de um servidor MCP com este loop:

```python
tools = []
cursor = None
while True:
    result = call("tools/list", cursor=cursor)
    tools.extend(result["tools"])
    if not result.get("nextCursor"):
        break
    cursor = result["nextCursor"]
```

Contra um servidor o cliente vê só a página inicial, e o trace registra um único pedido. Leia o código e encontre o bug. Depois cite mais duas coisas que um cliente nunca deve fazer com um cursor.

## Short answer

O loop testa o cursor por veracidade (truthiness), e uma string vazia é um cursor válido. O servidor retornou `""` após sua primeira página, o teste leu isso como falso e o loop parou antes da segunda requisição. Pare apenas quando `nextCursor` estiver ausente ou for `null`, e envie o valor de volta exatamente como recebido. Um cliente também nunca deve decodificar um cursor nem comparar dois cursors para ordenação.

## Full answer

### A única decisão que cabe ao cliente

```python
if result.get("nextCursor") is None:
    break
cursor = result["nextCursor"]
```

O servidor escolhe o tamanho da página e o formato do cursor. O servidor de exemplo na lição retorna deliberadamente `""` após a primeira página, e o trace correto é uma requisição sem cursor seguida de uma requisição com o cursor `""`.

### Cursors são opacos

Não decodifique um cursor, não o incremente, não o compare com um cursor anterior nem infira um número de página a partir dele. Um servidor pode assinar um cursor, vinculá-lo a uma versão do catálogo ou mapeá-lo para estado privado. Isso é detalhe do servidor e pode mudar sem aviso. Um cursor inválido retorna invalid params do JSON-RPC, `-32602`.

### Por que o bug importa

A lista de ferramentas é o primeiro gate do pipeline de contrato: descobrir, admitir, invocar, executar, consumir. Um cliente que descarta as últimas páginas expõe um catálogo parcial ao modelo e pode perder o descritor que deveria admitir ou rejeitar. A descoberta precisa ser determinística e completa antes de a admissão começar.

## Follow-ups

- **Level 2:** Chega uma página com `nextCursor` presente e um array `tools` vazio. Você continua? Expected: sim; continue sempre que `nextCursor` estiver presente e não for `null`.
- **Level 2:** Um cursor parece base64. O cliente pode decodificá-lo para pular páginas? Expected: não; o valor é opaco, e o servidor pode assiná-lo ou vinculá-lo a uma versão do catálogo.
- **Level 3:** O que um servidor deve colocar em um cursor para que um cliente não possa usá-lo mal? Expected: um token assinado ou mapeado no servidor, vinculado a uma versão do catálogo quando necessário, com valor inválido ou obsoleto rejeitado como `-32602`.
- **Level 4:** Qual evidência prova descoberta paginada completa para um gateway? Expected: o trace de páginas, os conjuntos de descritores admitidos e rejeitados, e uma checagem de que chamadas repetidas dão a mesma ordem lógica.

## Wrong answers

- "Uma string vazia significa sem mais páginas." Ela é um cursor válido. Apenas ausência ou `null` encerra o loop.
- "Faça parse do cursor para calcular o número da página." O formato pertence ao servidor e pode ser assinado ou estado privado.
- "Compare o novo cursor com o antigo para detectar loop." Clientes não devem comparar cursors para ordenação.

## Taught in

A [lição de contratos de ferramentas](../../../phases/13-tools-and-protocols/28-mcp-tool-contracts-and-content/) mostra o trace de cursor de duas requisições e a regra do cursor opaco.
