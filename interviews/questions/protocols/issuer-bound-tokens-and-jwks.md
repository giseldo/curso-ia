---
id: issuer-bound-tokens-and-jwks
title: Dois emissores, um servidor de recursos, sem queda
card: protocols
kind: design
level: 4
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [mcp, oauth, cimd, audience, jwks, issuer]
minutes: 15
lessons: [phases/13-tools-and-protocols/16-mcp-security-oauth-2-1, phases/13-tools-and-protocols/18-mcp-auth-production]
manuals: []
practice: []
cheatsheet: [mcp-security-auth]
related: [protocols/header-body-mismatch-order, protocols/descriptor-pin-rug-pull]
updated: 2026-11-03
---

Você implanta um servidor MCP remoto que aceita tokens de dois servidores de autorização, um para equipe interna e outro para parceiros. Projete o registro do cliente, a validação de token por requisição e o tratamento de chaves para que três coisas se mantenham: um token cunhado para um servidor MCP irmão seja recusado, uma rotação de chave de assinatura não cause indisponibilidade e um cliente direcionado a um endpoint de token hostil nunca entregue seu código de autorização.

## Short answer

Publique metadados de recurso protegido RFC 9728 que listem ambos os emissores, e trate essa lista como a allowlist de emissores. Registre um cliente com suas credenciais pré-cadastradas quando houver relação explícita com aquele emissor, caso contrário com um Client ID Metadata Document quando o emissor anunciar suporte, e use registro dinâmico depreciado apenas como fallback explícito com o `application_type` correto. Em toda requisição valide o `iss` fixado, um `aud` igual à URI canônica de recurso deste servidor, `exp` e o escopo de que a ferramenta precisa; responda `401` para token inválido e `403` com `insufficient_scope` para um token válido sem o escopo. Atualize o JWKS de forma agendada e refaça a busca uma vez em um `kid` desconhecido, e faça o cliente registrar o emissor antes de redirecionar e comparar exatamente o `iss` da RFC 9207 na resposta de autorização antes de resgatar o código.

## Full answer

### Descoberta e o gate de implantação

O cliente parte da URL do recurso MCP, busca o documento RFC 9728, seleciona um servidor de autorização anunciado e busca seus metadados RFC 8414. Mantenha o caminho do recurso ao montar a URL well-known: um recurso servido em `/mcp` resolve para `/.well-known/oauth-protected-resource/mcp` no mesmo host. Antes de confiar em um emissor, cheque os metadados mecanicamente: `S256` precisa estar anunciado ou você para, `response_types_supported` é `["code"]` e pelo menos um caminho de registro existe.

### Prioridade de registro

| Caminho | Quando | Observação |
|---|---|---|
| cliente pré-cadastrado | existe relação explícita com aquele emissor | credenciais chaveadas por emissor |
| Client ID Metadata Document | o emissor anuncia suporte | a URL HTTPS com caminho é o `client_id` e o `client_id` do documento é igual a ela |
| registro dinâmico | nenhum dos acima | depreciado; declare `native` ou `web`; nunca um fallback silencioso após falha de CIMD |

Buscar um CIMD é uma operação sensível a SSRF para o emissor. Armazene credenciais emitidas pelo emissor sob o emissor exato e tokens de acesso sob `(issuer, resource)`. Se a descoberta mudar de um emissor para outro, reavalie a confiança e nunca envie o segredo, token de registro ou tokens do primeiro emissor para o segundo. Uma URL CIMD é portável porque é auto-hospedada, não cunhada.

### Validação em toda requisição

```text
token.iss in protected_resource_metadata.authorization_servers
token.aud == canonical MCP resource URI
token.exp in the future
required scope present
```

Um `aud` ausente é rejeição, nunca curinga. O passo a passo de replay: um token para `notes.example.com` apresentado a `tasks.example.com` passa na checagem de emissor e falha na checagem de audiência, e o servidor retorna `401` com `WWW-Authenticate: Bearer error="invalid_token"` e um ponteiro `resource_metadata`. A especificação chama isso de restrição de privilégio de token de acesso. Nunca encaminhe o token de entrada para uma API downstream; obtenha um token downstream separado.

### Rotacione no emissor, atualize no servidor

O emissor rotaciona publicando a próxima chave antes de aposentar a anterior, então duas chaves simultâneas é o estado estacionário. O servidor de recursos apenas atualiza: um job agendado sobrescreve `cache[issuer] = {keys, fetched_at}`, e um token com `kid` desconhecido dispara uma única re-busca síncrona e falha se a chave ainda faltar. Nunca ligue o cache miss a rotacionar-e-cunhar: a nova chave continua não batendo, e valores de `kid` escolhidos por atacante viram negação de serviço por criação de chaves.

### A defesa contra mix-up mora no cliente

Um servidor de autorização hostil pode direcionar um cliente para resgatar o código de um emissor honesto no endpoint de token do atacante. PKCE não impede isso, porque o cliente entrega seu `code_verifier` para qualquer endpoint para onde foi direcionado. O cliente registra o emissor esperado antes de redirecionar e compara o `iss` retornado como string pura, sem dobrar maiúsculas/minúsculas nem normalizar barra ou porta, antes de enviar o código para qualquer lugar.

### Política declarada de falhas

| Falha | Comportamento |
|---|---|
| falha a atualização agendada de JWKS, `kid` conhecido ainda em cache | continue apenas dentro de uma janela declarada de stale-on-error |
| `kid` desconhecido e a única atualização falha | rejeite |
| introspecção indisponível para token opaco | falhe fechado; nunca converta erro de rede em `active: true` |
| metadados do emissor mudam inesperadamente | pare novos registros e aquisições de token |

## Follow-ups

- **Level 3:** Por que uma checagem de token por conexão não basta? Expected: não existe sessão de protocolo; toda requisição carrega seu próprio token bearer e é validada isoladamente.
- **Level 3:** Um aumento de escopo é necessário para uma ferramenta. O que o servidor retorna? Expected: `403` com `WWW-Authenticate: Bearer error="insufficient_scope"` nomeando o escopo e a URL de `resource_metadata`; o cliente obtém consentimento e tenta de novo com um novo id de requisição.
- **Level 4:** Dois aumentos de escopo concorrentes produzem dois tokens com escopos diferentes. Qual o validador usa? Expected: o token apresentado na requisição, nunca uma consulta ao "escopo atual do usuário", o que abriria uma corrida de tempo de checagem.
- **Level 4:** O emissor parceiro muda sua URL de emissor na descoberta. O que o cliente pode reutilizar? Expected: apenas uma URL CIMD portável; credenciais anteriores emitidas pelo emissor, tokens de registro e tokens de acesso são recusados, e o cliente se registra de novo.

## Wrong answers

- "Qualquer token do nosso próprio provedor de identidade serve." Um token cunhado para um servidor irmão passa na checagem de emissor; apenas a checagem de audiência o recusa.
- "Busque o JWKS uma vez na inicialização." O validador rejeita todo token após a próxima rotação até um reinício; atualize em agenda e uma vez em caso de miss.
- "Faça fallback para registro dinâmico quando a validação de CIMD falhar." Uma falha de segurança não deve selecionar um caminho de registro mais fraco; o fallback é uma decisão explícita de configuração.

## Taught in

A [lição de OAuth](../../../phases/13-tools-and-protocols/16-mcp-security-oauth-2-1/) constrói o registro e o fluxo, e a [lição de autenticação em produção](../../../phases/13-tools-and-protocols/18-mcp-auth-production/) adiciona atualização de JWKS, replay de audiência e a tabela de falhas.
