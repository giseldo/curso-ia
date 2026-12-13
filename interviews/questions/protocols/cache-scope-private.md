---
id: cache-scope-private
title: Cache compartilhado na frente de notas privadas
card: protocols
kind: tradeoff
level: 2
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [mcp, caching, cache-scope, ttl, resources]
minutes: 8
lessons: [phases/13-tools-and-protocols/10-mcp-resources-and-prompts, phases/13-tools-and-protocols/07-building-an-mcp-server]
manuals: []
practice: []
cheatsheet: [mcp-server-build]
related: [protocols/tool-resource-or-prompt]
updated: 2026-11-03
---

Um servidor de notas quer colocar cache compartilhado diante dele, então seus resultados de `resources/read` carregam escopo público e uma dica de frescor de cinco minutos. Um revisor de segurança contesta. Qual é o risco, qual escopo e frescor você escolhe para a nota de um usuário e o que você faz com um resultado que nunca deve ser armazenado?

## Short answer

Um escopo público deixa um cache compartilhado entregar a nota de um usuário para outro usuário que peça a mesma URI. Conteúdo vinculado a um usuário recebe `cacheScope: "private"`, que amarra a entrada ao contexto de credencial solicitante, e um frescor curto como um minuto. O MCP define apenas `public` e `private`, então um resultado com segredo ou que muda rápido recebe `private` com `ttlMs: 0`, e o host aplica uma regra mais estrita de no-store na própria política de cache.

## Full answer

### Dois escopos, uma regra

| Escopo | Significado | Uso típico |
|---|---|---|
| `public` | pode ser reutilizado entre usuários quando a autorização permitir | um catálogo público de prompts |
| `private` | vinculado ao usuário ou contexto de credencial solicitante | conteúdo de nota pertencente ao usuário |

As dicas descrevem frescor e compartilhamento. Elas nunca substituem autorização. O servidor ainda autoriza cada leitura, e uma resposta em cache não pode cruzar contextos de autorização.

### Quais resultados carregam dicas

`tools/list`, `resources/list`, `prompts/list`, `resources/templates/list`, `resources/read` e `server/discover` são cacheáveis e incluem `ttlMs` e `cacheScope`. Um resultado renderizado de `prompts/get` é completo, mas não é um dos resultados cacheáveis. Um padrão seguro é `ttlMs: 0` com `cacheScope: "private"`.

### Escolhendo o frescor

Escolha o TTL pela taxa de mudança do dado e pelo estrago da desatualização. Um catálogo público de prompts pode viver por minutos. Uma leitura de nota privada pode usar um minuto. Os exemplos da lição usam `300000` para uma lista de recursos, `600000` para uma lista de prompts e `3600000` para descoberta.

### Chaves e determinismo

Uma chave de cache precisa incluir toda dimensão da requisição que muda a visibilidade: tenant, usuário, escopo, locale e cursor de paginação. Se um cache compartilhado não conseguir expressar essas dimensões com segurança, use `private` com TTL zero e uma política de no-store no nível do host. Resultados de lista também precisam de ordenação determinística, para que resultados iguais gerem chaves de cache estáveis e contexto estável para o modelo.

### A troca

Um cache compartilhado economiza trabalho em catálogos públicos e não custa nada em segurança ali. Em conteúdo privado, ele compra alguns milissegundos e arrisca um vazamento entre usuários que nenhum TTL consegue encurtar até zero. Faça cache do catálogo, não da nota.

## Follow-ups

- **Level 2:** Por que `resources/list` precisa retornar uma ordenação estável? Expected: para que respostas equivalentes produzam chaves de cache estáveis e contexto estável para o modelo, e as UIs do host não fiquem pulando entre atualizações.
- **Level 2:** Um cliente recebe uma lista em cache e quer saber quando ela muda. O que ele faz? Expected: abre `subscriptions/listen` com a categoria de mudança de lista e refaz a busca após a expiração ou após um evento.
- **Level 3:** `tools/list` difere por principal por causa da autorização por usuário. Qual escopo usar? Expected: `private`; visibilidade de ferramenta por usuário não deve ficar atrás de um cache público compartilhado.
- **Level 4:** O time propõe `cacheScope: "no-store"`. O que você responde? Expected: esse valor não existe no MCP; retorne `private` com `ttlMs: 0` e aplique no-store na política de cache do host.

## Wrong answers

- "Um TTL curto torna o escopo público seguro." O escopo decide quem pode compartilhar uma entrada, e o TTL decide por quanto tempo. Um segundo de compartilhamento ainda vaza a nota.
- "As dicas de cache são a autorização." São dicas de frescor e compartilhamento. O servidor autoriza cada leitura por conta própria.
- "Apenas listas de ferramentas precisam de dicas de cache." Leituras de recursos e descoberta também carregam, e uma leitura específica de usuário é onde o escopo privado mais importa.

## Taught in

A [lição de recursos e prompts](../../../phases/13-tools-and-protocols/10-mcp-resources-and-prompts/) trata dicas de cache como parte da corretude, e a [lição de servidor](../../../phases/13-tools-and-protocols/07-building-an-mcp-server/) lista quais resultados as carregam.
