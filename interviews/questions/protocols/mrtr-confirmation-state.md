---
id: mrtr-confirmation-state
title: Confirme uma exclusão sem sessão
card: protocols
kind: design
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [mcp, elicitation, mrtr, request-state, replay, confirmation]
minutes: 12
lessons: [phases/13-tools-and-protocols/12-mcp-roots-and-elicitation, phases/13-tools-and-protocols/15-mcp-security-tool-poisoning]
manuals: []
practice: []
cheatsheet: [mcp-tasks-elicitation-apps, mcp-security-auth]
related: [protocols/roots-are-not-a-sandbox, protocols/header-body-mismatch-order]
updated: 2026-11-03
---

Uma ferramenta que apaga notas, `notes_delete`, encontra três notas que batem com o título que o usuário informou. Projete o fluxo de confirmação sob a revisão atual do MCP: como o servidor pede ao usuário para escolher uma e confirmar, como a resposta volta e o que impede um cliente de responder a uma pergunta diferente ou reproduzir uma confirmação com argumentos alterados.

## Short answer

O servidor responde com um resultado tipado `input_required` que embute uma requisição de formulário `elicitation/create` listando os três ids candidatos e um booleano `confirm`, além de um `requestState` protegido por integridade. O cliente exibe o formulário e tenta novamente o `tools/call` original com um novo id de requisição, ecoando `requestState` e `inputResponses`. O servidor assina o estado sobre o principal, o método, um digest dos argumentos, o conjunto candidato, a fase e uma expiração, verifica o eco, checa se o id escolhido estava no conjunto assinado, reautoriza o workspace e recheca contenção, e consome um nonce de uso único em um registro compartilhado anti-replay antes de apagar.

## Full answer

### A primeira resposta

```json
{
  "resultType": "input_required",
  "inputRequests": {
    "delete_choice": {
      "method": "elicitation/create",
      "params": {
        "mode": "form",
        "message": "Choose one matching note and confirm deletion.",
        "requestedSchema": {
          "type": "object",
          "properties": {
            "note_id": {"type": "string", "enum": ["note-3", "note-7", "note-14"]},
            "confirm": {"type": "boolean"}
          },
          "required": ["note_id", "confirm"]
        }
      }
    }
  },
  "requestState": "integrity-protected-delete-state"
}
```

Um servidor atual não envia requisição JSON-RPC reversa. A requisição embutida é completa, com `method` e `params`, e sua chave precisa bater com a entrada em `inputResponses` na nova tentativa.

### Capacidades são checadas nesta requisição

O servidor pode embutir um formulário apenas quando o `clientCapabilities` da requisição atual suportar. `{"elicitation": {}}` e `{"elicitation": {"form": {}}}` ambos suportam modo formulário. Uma declaração apenas URL não suporta, e o servidor retorna `-32021` com `data.requiredCapabilities` igual a `{"elicitation":{"form":{}}}`. Uma declaração de uma requisição anterior nunca conta.

### Modo formulário tem limites

A raiz é um objeto com campos primitivos planos ou enums suportados. Use-o para escolher entre candidatos, confirmar uma operação destrutiva ou coletar preferências não sensíveis. Nunca colete senhas, chaves de API ou credenciais de pagamento nele, porque elas passariam pelo cliente e poderiam chegar a logs ou ao contexto do modelo. O modo URL existe para esse fluxo externo.

### Três desfechos, três comportamentos

| Ação | Significado | Comportamento do servidor |
|---|---|---|
| `accept` | o usuário enviou o formulário | valide o conteúdo e continue |
| `decline` | o usuário recusou | retorne uma recusa completa e sem erro; consome o nonce sem apagar |
| `cancel` | o usuário dispensou ou não pôde concluir | pare com segurança; o estado continua retentável até expirar |

Nunca leia conteúdo ausente como consentimento, e nunca transforme uma recusa em um prompt repetido.

### O que o estado assinado vincula

O estado guarda o principal autenticado, o método de origem, um digest de `workspaceUri` e `title`, os ids de nota permitidos exibidos no formulário, a fase da operação e uma expiração curta. Na nova tentativa o servidor verifica a assinatura, valida a resposta contra o schema, checa se `note_id` está no conjunto candidato assinado, reautoriza o workspace, recheca contenção e só então faz a mutação. Um título alterado não consegue reutilizar o estado original.

### Por que HMAC sozinho não basta

Um estado válido pode ser reproduzido dentro da sua expiração. Armazene e consome um nonce exatamente uma vez em um registro anti-replay compartilhado por toda instância de handler, e segure a reivindicação atômica enquanto a exclusão roda. Um banco de dados acopla a reivindicação e a mutação em uma transação. Valide antes de reivindicar: uma resposta malformada ou um cancelamento não reivindica nada.

## Follow-ups

- **Level 3:** O cliente declara apenas `{"elicitation": {"url": {}}}`. O que o servidor faz? Expected: retorna `-32021` com a capacidade de formulário exigida em `data`; ele não deve embutir um modo que a requisição atual não declarou.
- **Level 3:** O usuário dispensa o diálogo. Qual ação, e o que acontece com o estado? Expected: `cancel`; nada sofre mutação e o estado permanece retentável até expirar, ao contrário de `decline`, que é terminal.
- **Level 4:** Duas instâncias do servidor compartilham o armazenamento de notas. Como impedir ambas de executar uma mesma confirmação? Expected: um registro compartilhado anti-replay com reivindicação atômica de nonce acoplada à mutação; o teste da lição roda dois objetos de servidor contra um mesmo estado.
- **Level 4:** Uma nota sai do workspace depois que o formulário foi exibido. O que pega isso? Expected: a checagem ao vivo do registro e a rechecagem de contenção antes da mutação, não o estado assinado sozinho.

## Wrong answers

- "Mantenha a lista de candidatos na memória do servidor chaveada pela conexão." Não há sessão, e a nova tentativa pode cair em qualquer instância. Os candidatos trafegam dentro do estado assinado.
- "O host validou o formulário, então o servidor pode confiar no conteúdo." O cliente controla tudo o que envia. O servidor valida o schema e o conjunto candidato novamente.
- "Peça a senha do usuário no formulário como confirmação." O modo formulário não deve carregar segredos. Um fluxo externo de credencial usa modo URL e vincula o usuário do navegador ao mesmo principal.

## Taught in

A [lição de roots e elicitation](../../../phases/13-tools-and-protocols/12-mcp-roots-and-elicitation/) constrói esse fluxo com um armazenamento de replay, e a [lição de segurança](../../../phases/13-tools-and-protocols/15-mcp-security-tool-poisoning/) trata `requestState` como entrada hostil.
