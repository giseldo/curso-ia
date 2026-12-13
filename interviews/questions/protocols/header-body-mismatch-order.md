---
id: header-body-mismatch-order
title: O gateway que autorizou leitura e rodou exclusão
card: protocols
kind: debug
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [debugging, system-design]
tags: [mcp, streamable-http, headers, gateway, validation-order]
minutes: 10
lessons: [phases/13-tools-and-protocols/06-mcp-fundamentals, phases/13-tools-and-protocols/09-mcp-transports, phases/13-tools-and-protocols/15-mcp-security-tool-poisoning]
manuals: []
practice: []
cheatsheet: [mcp-gateways-operations, mcp-security-auth]
related: [protocols/post-only-streamable-http, protocols/descriptor-pin-rug-pull]
updated: 2026-11-03
---

Um gateway na frente de um servidor MCP autoriza cada `tools/call` lendo o cabeçalho `Mcp-Name` e conferindo contra o papel do chamador. O servidor de origem atrás dele executa `params.name` do corpo JSON. Um atacante envia `Mcp-Name: notes.read` com um corpo cujo `params.name` é `notes.delete`. O gateway também rejeita um `MCP-Protocol-Version` não suportado antes de olhar qualquer outra coisa. Explique o que acontece e dê a ordem de validação que você colocaria em produção.

## Short answer

O gateway aprova uma leitura enquanto a origem executa uma exclusão, porque dois componentes decidem a partir de dois campos diferentes. Entregue uma única ordem fixa: valide os tipos do JSON-RPC e dos metadados, compare todo cabeçalho espelhado com o corpo, e só depois de provar a igualdade verifique se a versão casada é suportada. Uma divergência é HTTP `400` com `-32020` mesmo quando um dos dois valores de versão não é suportado, para que a requisição morra antes de um backend ser escolhido, um papel ser checado ou um token de rate limit ser gasto.

## Full answer

### Os cabeçalhos espelho

| Cabeçalho | Precisa ser igual a |
|---|---|
| `MCP-Protocol-Version` | `params._meta.io.modelcontextprotocol/protocolVersion` |
| `Mcp-Method` | o `method` do JSON-RPC |
| `Mcp-Name` | `params.name`, ou `params.uri` para `resources/read` |

Nomes de cabeçalho não diferenciam maiúsculas de minúsculas. Valores de cabeçalho diferenciam. Um nome não ASCII ou inseguro trafega como o sentinela `=?base64?{value}?=`, e o servidor o decodifica antes da comparação.

### A ordem e os códigos

1. Faça parse de um envelope. Confirme que `jsonrpc` é `"2.0"`, que existe um `id` em uma requisição (uma notificação não tem), que `method` é string e `params` é objeto.
2. Exija a string de versão e o objeto de capacidades em `params._meta`. Metadados ausentes ou malformados dão `-32602`.
3. Compare cada cabeçalho espelhado com o corpo. Uma divergência é HTTP `400` com `-32020`, mesmo quando um valor não é suportado.
4. Com a igualdade estabelecida, rejeite uma versão casada porém não suportada com HTTP `400` e `-32022`, com data exatamente `{"supported":["2026-07-28"],"requested":"<actual>"}`.
5. Cheque capacidades exigidas, rotacione por `method`, valide argumentos específicos do método.
6. Autentique e autorize a operação concreta antes de seu handler rodar.
7. Retorne um resultado completo com identidade do servidor, e então descarte os metadados com escopo de requisição.

Um método desconhecido é HTTP `404` com `-32601`. Uma notificação não tem `id` e não recebe corpo JSON-RPC; uma aceita recebe `202` com corpo vazio.

### Por que a ordem importa

Cada passo deixa uma evidência distinta: entrada malformada, confusão de cabeçalho, negociação de versão, falha de capacidade, autorização e falha de handler permanecem separados. Checar suporte de versão antes da igualdade de cabeçalho mistura duas classes e deixa um cabeçalho forjado alcançar uma decisão. Validar a rota antes da política fecha a brecha em que um componente autoriza o corpo enquanto outro roteia pelo cabeçalho.

### O que o gateway faz após a validação

A autorização ainda vem do principal autenticado e da política de recurso, não do cabeçalho e não de `clientCapabilities`. A sequência é: autenticar a credencial de transporte, validar versão, cabeçalhos e formato, checar compatibilidade de capacidades, então autorizar o principal contra o verbo exato, recurso e argumentos normalizados, e só então executar ou pedir entrada do usuário.

## Follow-ups

- **Level 3:** Cabeçalho e corpo ambos dizem versão `2027-01-01`. Qual é a resposta? Expected: HTTP `400` com `-32022` e data `{"supported":["2026-07-28"],"requested":"2027-01-01"}`.
- **Level 3:** `Mcp-Name` carrega uma URI de recurso com caracteres não ASCII. Como o servidor compara? Expected: o cliente envia o sentinela exato base64 UTF-8, e o servidor o decodifica antes de comparar com `params.uri`.
- **Level 4:** Por que validar a divergência antes de descontar cota de rate limit? Expected: uma requisição rejeitada não deve custar nada e deve deixar sua própria evidência; caso contrário, um atacante gasta cota ou aciona política contra o objeto errado.
- **Level 4:** A requisição do atacante também carrega um token bearer válido. Isso muda o desfecho? Expected: não; a validação na rede falha primeiro, e autenticação diz quem enviou uma requisição malformada, não que ela pode rodar.

## Wrong answers

- "Confie no cabeçalho, porque o gateway roteia por ele." O corpo é o que executa. Os dois precisam ser provados iguais antes de qualquer um servir para decisão.
- "Cheque o suporte à versão primeiro para clientes ruins falharem rápido." Uma divergência precisa retornar `-32020` mesmo quando uma versão não é suportada; o suporte só é checado após a igualdade.
- "Valores de cabeçalho não diferenciam maiúsculas de minúsculas como os nomes." Valores diferenciam, e um nome que muda a caixa é outro nome.

## Taught in

A [lição de fundamentos](../../../phases/13-tools-and-protocols/06-mcp-fundamentals/) traz a ordem do ciclo de vida, a [lição de transportes](../../../phases/13-tools-and-protocols/09-mcp-transports/) define os cabeçalhos espelhados e a [lição de segurança](../../../phases/13-tools-and-protocols/15-mcp-security-tool-poisoning/) posiciona o roteamento antes da política.
