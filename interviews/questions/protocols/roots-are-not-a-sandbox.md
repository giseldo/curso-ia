---
id: roots-are-not-a-sandbox
title: Um root é uma dica, não uma permissão
card: protocols
kind: concept
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [ml-depth, design-review]
tags: [mcp, roots, authorization, path-containment, scope]
minutes: 8
lessons: [phases/13-tools-and-protocols/12-mcp-roots-and-elicitation]
manuals: []
practice: []
cheatsheet: [mcp-security-auth]
related: [protocols/mrtr-confirmation-state]
updated: 2026-11-03
---

Um servidor MCP de sistema de arquivos lê a lista Roots do cliente uma vez e trata qualquer caminho sob um root como autorizado para exclusão. O cliente anuncia um diretório de workspace. Chegam dois pedidos de exclusão: um para um diretório irmão cujo nome começa com o nome do workspace, e outro que alcança o diretório pai por meio de um segmento ponto-ponto codificado. O que há de errado com esse design e como você o substitui?

## Short answer

Roots eram orientação informativa, nunca autorização e nunca um sandbox, e a revisão atual os deprecia. Uma checagem de prefixo de string aceita as duas rotas maliciosas, porque ambas começam com o texto do workspace. Substitua o root por um argumento explícito `workspaceUri` ou uma URI de recurso, depois imponha três camadas: autorize o principal para aquele workspace, normalize a URI e cheque contenção por componentes de caminho, e rode o servidor sob um sandbox de sistema operacional.

## Full answer

### O que roots eram

Revisões anteriores deixavam um cliente anunciar Roots e enviar `notifications/roots/list_changed`. Um root dizia ao servidor onde o usuário estava trabalhando. Ele não restringia o que o processo do servidor podia ler, não autorizava o chamador e não criava nenhuma fronteira de sistema operacional. A revisão atual deprecia `roots/list` para novos designs.

### As substituições explícitas

| Situação | Substituição |
|---|---|
| escopo varia por chamada | um argumento de ferramenta `workspaceUri` ou `directory` |
| a operação já aponta para um recurso | a URI do recurso |
| uma implantação é dona de um workspace fixo | configuração do servidor |
| código não pode escapar | um sandbox de processo ou sistema de arquivos enjaulado |

O modelo consegue enxergar e repetir um handle explícito. Escopo oculto de sessão é mais difícil de inspecionar, reproduzir, auditar e rotear.

### Três camadas, sempre

1. Autorização: este principal autenticado pode usar este workspace?
2. Contenção: o alvo normalizado permanece dentro da fronteira do workspace?
3. Sandbox: o sistema operacional consegue parar um servidor comprometido mesmo assim?

### Por que a checagem de prefixo falha

```text
allowed:   file:///work/notes
attacker:  file:///work/notes-evil/secret.md
traversal: file:///work/notes/%2e%2e/private.md
```

As duas rotas maliciosas começam com o texto permitido. Normalize segmentos codificados por porcentagem primeiro, depois compare componentes de caminho. Recheque a contenção imediatamente antes da mutação, porque um alvo pode se mover depois que a requisição foi validada. Um servidor real de sistema de arquivos também precisa de política de links simbólicos e tratamento de caminho específico de plataforma.

### O adaptador de migração

Se um par ainda precisar de `roots/list` durante a janela de depreciação, o servidor embute essa requisição em um resultado MRTR `input_required`. Ele nunca envia uma requisição reversa ao vivo. Rotule o adaptador como legado e nunca deixe uma lista legada de roots contornar a autorização do servidor.

## Follow-ups

- **Level 2:** Quando fixar o caminho via config do servidor é a troca certa? Expected: quando uma implantação é dona de um workspace fixo; escopo por chamada pertence a um argumento `workspaceUri`.
- **Level 3:** Por que validar novamente os limites do caminho logo antes de apagar? Expected: o registro ao vivo pode sair do workspace entre validação e mutação, e uma corrida não pode apagar o alvo errado.
- **Level 3:** Por que apenas contenção lexical não barra um escape por symlink? Expected: um link dentro da fronteira resolve para um caminho fora dela, então a camada de sistema de arquivos precisa de política de symlink e resolução do caminho real.
- **Level 4:** Um par legado fixado ainda envia `roots/list`. Como atendê-lo sem enfraquecer o handler moderno? Expected: um adaptador isolado que embute a requisição em requisições de entrada MRTR, rotulado como legado, com autorização e contenção ainda impostas no servidor.

## Wrong answers

- "O cliente declarou o root, então o servidor pode confiar no escopo." Um root é uma dica autodeclarada. Autorização vem do principal autenticado e da política do servidor.
- "Cheque `startswith` na URI permitida." Um diretório irmão e uma travessia codificada ambos passam. Normalize, depois compare componentes de caminho.
- "Um sandbox de sistema operacional torna a checagem de autorização desnecessária." O sandbox é a terceira camada para um processo comprometido. Ele não decide qual principal pode tocar em qual workspace.

## Taught in

A [lição de roots e elicitation](../../../phases/13-tools-and-protocols/12-mcp-roots-and-elicitation/) define a regra das três camadas e mostra ambos os caminhos hostis falhando na contenção.
