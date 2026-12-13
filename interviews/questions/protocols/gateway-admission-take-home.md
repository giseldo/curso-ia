---
id: gateway-admission-take-home
title: Construa o gate de admissão de um gateway MCP
card: protocols
kind: take-home
level: 4
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [take-home, coding]
tags: [mcp, gateway, admission, pagination, x-mcp-header, take-home]
minutes: 60
lessons: [phases/13-tools-and-protocols/15-mcp-security-tool-poisoning, phases/13-tools-and-protocols/28-mcp-tool-contracts-and-content, phases/19-capstone-projects/13-mcp-server-with-registry]
manuals: []
practice: [tool-call-parser]
cheatsheet: [mcp-gateways-operations, mcp-security-auth]
related: [protocols/descriptor-pin-rug-pull, protocols/empty-cursor-stops-early, protocols/header-body-mismatch-order]
updated: 2026-11-03
---

Take-home. Construa o módulo de admissão de um gateway MCP. Ele recebe os resultados de `tools/list` de vários servidores e produz um conjunto admitido, um conjunto rejeitado e uma trilha de auditoria. Ele precisa paginar cada lista por completo, fixar cada descritor, qualificar nomes antes de mesclar, rejeitar um descritor que espelha um parâmetro sensível em um cabeçalho ou coloca `x-mcp-header` em qualquer lugar que não seja uma propriedade direta de nível superior, validar resultados estruturados contra output schemas no caminho de invocação e emitir registros de auditoria dos cabeçalhos contendo nomes e nunca valores. Descreva seu design, os testes que você entrega e a evidência que um revisor deve esperar.

## Short answer

Execute os cinco gates em ordem e mantenha-os separados. Descubra com um loop de cursor opaco que para apenas quando `nextCursor` está ausente ou `null`; admita cada descritor contra um digest canônico do descritor inteiro, uma travessia completa da árvore de schema para `x-mcp-header` e uma política de nomes sensíveis; qualifique cada ferramenta como `<server>.<tool>` antes da mesclagem; e valide `structuredContent` contra o schema de saída publicado antes que qualquer coisa chegue ao modelo. Os testes provam que um descritor rejeitado não bloqueia ferramentas válidas, que um cursor de string vazia continua, que uma anotação sob `oneOf`, `items` ou `$ref` é rejeitada e que um `inputSchema` alterado falha no pin. A evidência é o trace de páginas, os conjuntos admitidos e rejeitados, o registro de digests e os eventos de auditoria redigidos.

## Full answer

### Módulos

| Módulo | Responsabilidade |
|---|---|
| `discover` | loop de cursor opaco por servidor; registra toda requisição como trace de páginas |
| `admit` | digest canônico, travessia de schema, política de cabeçalho, alarme do scanner |
| `namespace` | nomes qualificados, mapeamento de backend, política de colisão |
| `consume` | validação de argumento antes de invocar, validação de resultado antes do uso pelo modelo |
| `audit` | nomes de cabeçalho, categorias de rejeição, digests; sem valores |

### Regras de admissão

1. Canonicalize o descritor com chaves ordenadas e separadores compactos, faça o hash e armazene o digest sob o nome qualificado com evidência do publicador e horário de aprovação. Uma chave desconhecida vai para quarentena. Um digest alterado é um rug pull e vai para quarentena até reaprovação.
2. Percorra toda a árvore de `inputSchema`. `x-mcp-header` é válido apenas em um membro direto de `inputSchema.properties`, com tipo string, integer ou boolean, um nome de cabeçalho token não vazio e único sem distinção de maiúsculas/minúsculas, e valores inteiros dentro da faixa segura do JavaScript. Rejeite-o sob um objeto aninhado, um ramo `oneOf`, `items`, um alvo de `$ref` ou qualquer schema de saída.
3. Rejeite um descritor cuja propriedade espelhada se chame `password`, `secret`, `token`, `api_key` ou `authorization`.
4. Rode o scanner estático para tags de papel, sobrescritas de instrução, ocultação, acesso a segredos e destinos obscuros. Trate um alerta como evidência de revisão, não como veredito.
5. Um descritor sem objeto de schema de entrada é rejeitado; uma ferramenta sem argumentos declara `{"type": "object", "additionalProperties": false}`.
6. Armazene o namespace verificado do publicador e a identidade ao vivo de `server/discover` junto ao registro aprovado. Em uma atualização posterior, coloque em quarentena um servidor cujo namespace ou identidade ao vivo divirja, mesmo quando todo digest de descritor ainda bater.

### Namespacing e mesclagem

Nomes qualificados são os nomes públicos do gateway. Registre o mapeamento de backend separadamente. Ordene antes de mesclar para que a ordem local não dependa do tempo de processo. Nunca deixe a ordem de descoberta decidir uma colisão.

### O caminho de invocação

Valide argumentos antes da chamada. Codifique valores de cabeçalho espelhados como ASCII visível simples ou o sentinela exato base64 UTF-8. Valide `structuredContent` como qualquer valor JSON contra o schema de saída, inclusive resultados com `isError: true`. Audite o nome do cabeçalho e a decisão de codificação, nunca o valor.

### Testes para entregar

- Uma lista de duas páginas cuja primeira página retorna `""` como cursor produz duas requisições.
- Um descritor inseguro é rejeitado e todo descritor válido no mesmo servidor é admitido.
- Uma anotação sob `oneOf`, `items`, um `properties` aninhado ou uma definição `$ref` é rejeitada mesmo quando esse ramo nunca é usado.
- Alterar `inputSchema` sem alterar a descrição falha no pin.
- Um descritor inalterado atrás de uma identidade `server/discover` alterada vai para quarentena.
- Dois servidores que ambos expõem `search` viram dois nomes qualificados e dois digests.
- Um resultado em array passa em um schema de saída array e um objeto falha nele.
- Eventos de auditoria de cabeçalho contêm nomes e nenhum valor, verificados por um teste que busca o valor.

### Evidência para o revisor

O projeto final avalia evidência de admissão: namespace verificado do publicador e identidade ao vivo de `server/discover`, descoberta paginada determinística e completa, validação de descritor antes da exposição ao modelo, saída estruturada validada e metadados de roteamento que preservam fronteiras de autorização. Capture o descritor, o trace de páginas, o conjunto admitido, o conjunto rejeitado com um motivo por descritor, o registro de digests e um resultado validado. Não alegue compatibilidade de gateway apenas a partir de um `tools/call` bem-sucedido.

## Follow-ups

- **Level 3:** Por que não parar a paginação quando o array `tools` de uma página está vazio? Expected: estar vazio é escolha do servidor; continue enquanto `nextCursor` estiver presente e não for `null`.
- **Level 4:** Dois servidores retornam descritores idênticos byte a byte sob nomes diferentes. O que o registro guarda? Expected: duas chaves qualificadas com dois digests; o mesmo digest sob chaves diferentes está tudo bem, e um digest diferente sob a mesma chave é o rug pull.
- **Level 4:** O scanner sinaliza uma frase legítima de aviso em uma descrição. O que acontece? Expected: revisão, não rejeição automática; o scanner é um alarme e um humano aprova o descritor completo.
- **Level 4:** Um descritor passa em todas as checagens e está envenenado desde o primeiro dia. O que pega isso? Expected: nada automático; o design precisa de uma fila de revisão antes do primeiro pin, porque igualdade de hash prova estabilidade e não segurança.

## Wrong answers

- "Faça hash da descrição; schemas raramente mudam." Mudanças de schema e anotação são o rug pull; fixe todo o descritor canônico.
- "Confie na ordem determinística do servidor e pule a ordenação." A ordem local do registro não deve depender do tempo de inicialização do processo; ordene antes de mesclar.
- "Registre valores de cabeçalho em log para facilitar a depuração." Um valor espelhado pode ser dado de roteamento ou, em um descritor ruim, um segredo; audite apenas nomes e categorias de rejeição.

## Taught in

A [lição de envenenamento de ferramentas](../../../phases/13-tools-and-protocols/15-mcp-security-tool-poisoning/) traz o pin e o scanner, a [lição de contratos de ferramentas](../../../phases/13-tools-and-protocols/28-mcp-tool-contracts-and-content/) traz as regras de cabeçalho e cursor, e o [projeto final](../../../phases/19-capstone-projects/13-mcp-server-with-registry/) nomeia a evidência de admissão.
