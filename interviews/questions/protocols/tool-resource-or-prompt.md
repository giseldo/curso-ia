---
id: tool-resource-or-prompt
title: Escolha a primitiva MCP por quem a seleciona
card: protocols
kind: concept
level: 1
roles: [agentic-ai-engineer, ai-developer-relations-engineer, forward-deployed-ai-engineer]
rounds: [screen, ml-breadth]
tags: [mcp, tools, resources, prompts, primitives]
minutes: 6
lessons: [phases/13-tools-and-protocols/10-mcp-resources-and-prompts]
manuals: []
practice: []
cheatsheet: [mcp]
related: [protocols/two-error-layers]
updated: 2026-11-03
---

Um time constrói um servidor MCP para um rastreador de projetos. Ele tem cinco capacidades: mostrar os detalhes de uma issue, criar uma issue, um modelo de review de sprint, o documento de política do projeto e fechar uma issue. Um desenvolvedor propõe publicar cada capacidade como ferramenta, recurso e prompt ao mesmo tempo, para que todo cliente a encontre. Qual primitiva você dá a cada capacidade, e por que não todas as três?

## Short answer

Escolha a primitiva a partir de quem faz a escolha. O modelo escolhe uma ferramenta para executar uma operação, então criar e fechar são ferramentas. Um host ou usuário lê conteúdo endereçável em uma URI, então detalhes da issue e a política são recursos, e um usuário inicia um fluxo de mensagens preparado, então o template de revisão é um prompt. Cada superfície extra custa descoberta, autorização, cache, tratamento de erro, testes e documentação, então uma capacidade recebe uma primitiva.

## Full answer

### Três primitivas, três quem escolhe

| Primitiva | Quem escolhe | Intenção | Resultado |
|---|---|---|---|
| Tool | modelo ou aplicação | executar uma operação | resultado estruturado de ação |
| Resource | host, aplicação ou usuário | ler conteúdo em uma URI | conteúdo de texto ou binário |
| Prompt | usuário, pela UI do host | iniciar um fluxo reutilizável de mensagens | uma ou mais mensagens |

### As cinco capacidades

- Detalhes da issue: conteúdo com endereço estável, como `tracker://issues/7`. Um recurso.
- Criar issue: altera estado. Uma ferramenta.
- Template de revisão de sprint: um usuário escolhe de um menu ou comando com barra e preenche argumentos. Um prompt.
- Política do projeto: um documento que o host lê para o contexto. Um recurso.
- Fechar issue: altera estado. Uma ferramenta.

### Por que a publicação tripla está errada

Uma capacidade publicada de três jeitos precisa de três entradas de descoberta, três checagens de autorização, três políticas de cache, três caminhos de erro e três conjuntos de testes. O modelo também enxerga uma ferramenta que não deveria chamar para conteúdo que o host lê. Comece pelo consumidor, depois escreva o handler.

### Regras de design que decorrem disso

- Projete a URI do recurso antes do handler. Faça namespace para o servidor, mantenha-a independente de processo ou conexão, valide antes do acesso ao armazenamento e autorize toda leitura.
- `prompts/get` resolve argumentos em mensagens. O host decide como essas mensagens entram no contexto do modelo e mantém sua própria política acima delas.
- Trate texto de recurso e templates de prompt como saída não confiável do servidor. O host mantém proveniência e trata o conteúdo como dado.

## Follow-ups

- **Level 1:** O que faz uma boa URI de recurso? Expected: estável o bastante para favoritar, com namespace do servidor, independente de id de processo ou conexão, validada antes do acesso ao armazenamento e autorizada em toda leitura.
- **Level 2:** Um cliente quer saber quando o documento de política muda. Qual mecanismo a revisão atual usa? Expected: uma requisição `subscriptions/listen` aberta pelo cliente que nomeia a URI em `resourceSubscriptions`; o evento diz que o recurso mudou, e o cliente o lê de novo com `resources/read`.
- **Level 2:** Um cliente pede `resources/read` para uma URI que não existe. Você retorna um documento vazio? Expected: não, retorne JSON-RPC `-32602`, para que o cliente distinga ausência de um documento vazio válido.
- **Level 3:** Quando publicar um template de recurso em vez de listar toda issue? Expected: quando a lista é grande ou ilimitada; o template diz ao cliente como formar uma URI válida, e o servidor ainda faz parse das variáveis, autoriza e usa consultas tipadas de armazenamento.

## Wrong answers

- "Torne tudo ferramenta para o modelo conseguir alcançar." Conteúdo que um host lê não é uma operação. Ele perde o contrato de URI, as dicas de cache e a superfície controlada pelo usuário.
- "Armazene o template como recurso porque ele mora em um arquivo." Onde o dado é armazenado não decide a primitiva. Um usuário inicia a revisão, então é um prompt.
- "Um prompt é política que o host injeta sem o usuário saber." Prompts existem para seleção explícita do usuário. Política que o host impõe fica no host em prioridade mais alta.

## Taught in

A [lição de recursos e prompts](../../../phases/13-tools-and-protocols/10-mcp-resources-and-prompts/) ordena as três primitivas pela intenção do consumidor e mostra o fluxo de assinatura.
