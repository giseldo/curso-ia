# Autorização MCP: CIMD, Vinculação de Emissor, PKCE e Step-Up

> Uma requisição MCP remota é stateless, mas sua autorização não é anônima. Vincule cada credencial ao emissor que a criou e cada token ao recurso que o recebe.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13 · 09 (transportes), Fase 13 · 15 (segurança)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Descobrir servidores de autorização por meio de metadados de recurso protegido.
- Preferir Client ID Metadata Documents em vez do Dynamic Client Registration obsoleto.
- Declarar o `application_type` correto quando um caminho de compatibilidade DCR for inevitável.
- Validar o `iss` da resposta de autorização e isolar credenciais por emissor.
- Usar PKCE, indicadores de recurso, validação de audiência e escopos incrementais.
- Enviar requisições autorizadas do MCP 2026-07-28 sem sessões de protocolo.

## O problema

Um servidor MCP remoto pode ler registros privados, gravar em sistemas externos ou acionar trabalhos custosos. A autenticação informa quem apresentou uma credencial. A autorização também precisa responder:

- Qual servidor de autorização emitiu a credencial?
- Para qual recurso MCP o token se destina?
- Qual cliente e URI de redirecionamento concluíram o fluxo?
- Quais operações o usuário aprovou?
- Esta requisição exata ainda se encaixa nessa aprovação?

O perfil de autorização 2026-07-28 endurece o registro de clientes e o tratamento de emissores. Ele prefere Client ID Metadata Documents, torna obsoleto o Dynamic Client Registration, exige o `application_type` correto no DCR, valida respostas de emissor RFC 9207 e proíbe a reutilização de credenciais entre emissores.

Essas regras complementam o núcleo stateless. Elas não restauram um handshake de núcleo ou `Mcp-Session-Id`.

## O conceito

### Conheça os três papéis

- **Cliente MCP:** envia requisições em nome de um proprietário de recurso.
- **Servidor de recursos MCP:** aceita o token de acesso e serve o endpoint MCP.
- **Servidor de autorização:** autentica o proprietário do recurso, coleta consentimento e emite tokens.

O servidor de recursos e o servidor de autorização podem ser operados juntos, mas mantenha seus identificadores e responsabilidades de validação separados.

### A autorização se aplica ao HTTP

A especificação de autorização MCP se aplica a transportes baseados em HTTP. Um servidor stdio local roda sob o limite de confiança do processo e do sistema operacional. Não adicione um fluxo OAuth falso de navegador ao stdio apenas por simetria.

Para Streamable HTTP remoto, envie o bearer token no cabeçalho `Authorization` em cada requisição. Nunca o coloque na URL.

### Comece pelos metadados de recurso protegido

O servidor de recursos publica metadados RFC 9728:

```json
{
  "resource": "https://notes.example.com/mcp",
  "authorization_servers": ["https://auth.example.com"],
  "scopes_supported": ["notes:delete", "notes:read", "notes:write"]
}
```

O cliente começa pela URL do recurso MCP, busca este documento, seleciona um servidor de autorização anunciado e então busca os metadados OAuth ou OpenID Connect desse servidor.

Preserve o caminho do recurso ao construir a URL well-known da RFC 9728. Para o recurso `https://notes.example.com/mcp`, esta lição usa `https://notes.example.com/.well-known/oauth-protected-resource/mcp`. Remover o sufixo `/mcp` pode selecionar metadados para um recurso protegido diferente na mesma origem.

Não adivinhe o servidor de autorização a partir de um hostname. Não siga um emissor descoberto a partir de um corpo de erro não validado. Mantenha uma política para quais emissores o cliente está disposto a confiar.

### Verifique os metadados do servidor de autorização

Os metadados devem expor endpoints e controles suportados:

```json
{
  "issuer": "https://auth.example.com",
  "authorization_endpoint": "https://auth.example.com/authorize",
  "token_endpoint": "https://auth.example.com/token",
  "code_challenge_methods_supported": ["S256"],
  "authorization_response_iss_parameter_supported": true,
  "client_id_metadata_document_supported": true
}
```

Exija `S256` para PKCE. Registre a string exata do emissor. Esse valor exato se torna a chave para o registro e o armazenamento de tokens.

### Siga a prioridade de registro

Use informações de cliente pré-registradas quando o cliente já tiver um relacionamento explícito com o emissor selecionado. Caso contrário, prefira Client ID Metadata Documents quando o servidor de autorização anunciar suporte. Use DCR apenas como fallback de compatibilidade obsoleto e, em seguida, solicite informações do cliente se nenhum desses mecanismos estiver disponível.

### Prefira Client ID Metadata Documents

Um Client ID Metadata Document fornece ao servidor de autorização uma URL HTTPS que é tanto o identificador do cliente quanto a localização de seus metadados:

```json
{
  "client_id": "https://client.example.com/oauth/metadata.json",
  "client_name": "Notes desktop client",
  "application_type": "native",
  "redirect_uris": ["http://127.0.0.1:8765/callback"],
  "grant_types": ["authorization_code"],
  "response_types": ["code"]
}
```

O servidor de autorização busca e valida o documento. O `client_id` deve ser uma URL HTTPS com um caminho, e o valor dentro do documento deve ser exatamente igual a essa URL. Os campos obrigatórios do documento são `client_id`, `client_name` e `redirect_uris`. `application_type` aparece neste exemplo, mas não é um requisito do CIMD. Seu novo uso obrigatório é especificamente o caminho DCR.

Trate a busca do documento como uma operação sensível a SSRF. Resolva e valide o destino, rejeite endereços loopback, privados, link-local e outros não permitidos, verifique novamente após redirecionamentos e alterações de DNS, limite redirecionamentos, bytes e tempo, exija JSON e faça cache apenas de acordo com controles de cache HTTP validados. Trate `client_name` e outros campos de exibição como texto não confiável.

O CIMD elimina a necessidade de gerar um novo identificador dinâmico a cada primeiro contato. Ele não remove a validação de URI de redirecionamento, a política de emissor ou o consentimento do usuário.

### DCR é um caminho de compatibilidade

O Dynamic Client Registration continua disponível para servidores de autorização mais antigos, mas é obsoleto para novas implementações MCP.

Ao usar DCR, declare `application_type`:

```json
{
  "client_name": "Notes desktop client",
  "application_type": "native",
  "redirect_uris": ["http://127.0.0.1:8765/callback"],
  "grant_types": ["authorization_code"],
  "response_types": ["code"]
}
```

- Clientes desktop, mobile, de linha de comando e loopback usam `native`.
- Aplicações de navegador hospedadas remotamente usam `web` e redirecionamentos HTTPS remotos.

Omitir o campo pode usar `web` por padrão em uma implementação de registro OpenID Connect e fazer com que um redirecionamento loopback legítimo falhe.

Mantenha o código DCR atrás de uma decisão explícita de fallback. Não faça fallback silencioso após uma falha arbitrária de validação CIMD. Isso poderia transformar uma falha de segurança em um caminho de registro mais fraco.

### Vincule credenciais ao emissor

Armazene o material de registro emitido pelo emissor sob o emissor exato:

```text
issuer_credentials[issuer] = pre_registered_or_dcr_client
tokens[(issuer, resource)] = access_token
```

Se a descoberta de recurso protegido mudar de `https://auth-one.example` para `https://auth-two.example`, reavalie a confiança. Nunca envie o client secret do primeiro emissor, o DCR client id, o registration access token, o refresh token ou o access token para o segundo. Clientes pré-registrados e DCR devem usar credenciais emitidas para o novo emissor.

Um client id CIMD é diferente porque é uma URL HTTPS auto-hospedada, não uma credencial emitida por um servidor de autorização. A mesma URL CIMD é portável: um novo emissor confiável busca e valida o documento sem novo registro DCR. Respostas de autorização e tokens ainda são validados e armazenados sob o novo emissor.

### Código de autorização com PKCE

O fluxo interativo é:

1. Gerar um `code_verifier` de alta entropia.
2. Derivar o `code_challenge` S256.
3. Enviar a requisição de autorização com `client_id`, `redirect_uri`, `scope`, `code_challenge` e `resource` exatos.
4. Receber uma resposta de autorização contendo `code` e, quando fornecido, `iss`.
5. Validar `iss` em relação ao emissor exato registrado antes de usar qualquer campo da resposta.
6. Trocar o código com `code_verifier`, o mesmo URI de redirecionamento e o mesmo `resource`.
7. Armazenar o token resultante sob `(issuer, resource)`.

O parâmetro `resource` da RFC 8707 aparece tanto nas requisições de autorização quanto nas de token. Ele identifica a URI canônica do servidor MCP.

### Valide `iss` exatamente

A RFC 9207 evita que uma resposta de autorização de um emissor seja confundida com uma resposta de outro.

Quando `iss` estiver presente, compare-o com o emissor registrado sem dobramento de maiúsculas/minúsculas (case folding), alterações de barra final, remoção de porta padrão ou normalização de percent-encoding. Em caso de incompatibilidade, não aja sobre o código nem exiba detalhes de erro controlados por invasores dessa resposta.

Um servidor de autorização que inclui `iss` anuncia `authorization_response_iss_parameter_supported: true`. Clientes atuais ainda validam um `iss` presente mesmo quando esse anúncio está ausente.

### Valide a audiência no servidor MCP

O servidor de recursos aceita apenas tokens emitidos para si mesmo:

```text
token.issuer == configured_authorization_server
token.audience == canonical_mcp_resource
```

Tokens inválidos, expirados, de emissor errado ou de audiência errada recebem 401. O servidor MCP não deve aceitar nem repassar um token destinado a outro serviço.

### Solicite o menor escopo atual

Comece com o escopo necessário agora. Se uma ferramenta posterior exigir mais, o servidor retorna 403 com um desafio de escopo autoritativo:

```text
WWW-Authenticate: Bearer error="insufficient_scope",
  scope="notes:delete",
  resource_metadata="https://notes.example.com/.well-known/oauth-protected-resource/mcp"
```

O cliente explica a nova permissão, obtém consentimento, executa um novo fluxo de autorização com o conjunto de escopos combinado e tenta novamente a requisição MCP com um novo id JSON-RPC.

Não presuma que o escopo desafiado seja um subconjunto de `scopes_supported`. O desafio é autoritativo para a operação atual.

### Autorização e o protocolo MCP stateless

Uma chamada de ferramenta autorizada ainda carrega o envelope de requisição atual completo:

```text
POST /mcp
Authorization: Bearer <access-token>
MCP-Protocol-Version: 2026-07-28
Mcp-Method: tools/call
Mcp-Name: notes.delete
```

```json
{
  "jsonrpc": "2.0",
  "id": 12,
  "method": "tools/call",
  "params": {
    "name": "notes.delete",
    "arguments": {"id": "note-7"},
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {},
      "io.modelcontextprotocol/clientInfo": {
        "name": "oauth-lesson-client",
        "version": "1.0.0"
      }
    }
  }
}
```

O token autoriza o principal. Os metadados da requisição negociam o comportamento do protocolo. Nenhum substitui o outro.

Valide a transmissão em uma ordem fixa: tipos JSON-RPC e de metadados, igualdade entre cabeçalho e corpo, e então suporte ao protocolo. Uma incompatibilidade de roteamento ou cabeçalho de versão retorna HTTP 400 com `-32020`. Se cabeçalho e corpo concordarem em uma versão não suportada, retorne HTTP 400 com `-32022` e `data` exatamente `{"supported":["2026-07-28"],"requested":"<actual>"}`. Um método desconhecido retorna HTTP 404 com `-32601`.

Todo erro de requisição, incluindo 401 token inválido e 403 escopo insuficiente, é um envelope de erro JSON-RPC com o `id` da requisição original. Informações estruturadas de recuperação pertencem ao campo opcional `data` do erro; `WWW-Authenticate` permanece um cabeçalho de resposta HTTP. Uma notificação não tem `id`, portanto não recebe corpo JSON-RPC. Uma notificação HTTP aceita retorna 202 com corpo vazio.

O servidor implementa `server/discover` e anuncia ferramentas, portanto também implementa o método obrigatório `tools/list`. Seus descritores de ferramenta têm nomes estáveis, descrições e valores `inputSchema` com raiz de objeto. A lista é determinística e retorna `resultType`, metadados de identidade do servidor, um `ttlMs` limitado e `cacheScope`. A descoberta e uma lista de ferramentas independente de usuário podem ficar disponíveis antes da autorização. Aplique política normal e cache privado se qualquer um deles variar por principal.

### Sem repasse de token

Um servidor MCP não deve encaminhar o token de acesso MCP do cliente para uma API downstream. Obtenha um token downstream separado com a audiência certa ou use um design explícito de troca de tokens. A validação de audiência só funciona quando os serviços recusam tokens emitidos para outra entidade.

### Refresh tokens

Refresh tokens são opcionais. Quando emitidos, armazene-os confidencialmente e indexe-os por emissor e recurso. Não presuma que existam. Faça a rotação deles quando o servidor de autorização suportar rotação e detecte a reutilização de valores invalidados.

```figure
t3-scope-stepup
```

## Construa na prática

`code/main.py` é um simulador de protocolo e autorização em processo. Ele implementa descoberta de recurso protegido, metadados do servidor de autorização, registro CIMD, fallback DCR restrito por versão, verificações de tipo de aplicação, PKCE, validação de emissor, tokens vinculados a recurso, step-up de escopo, `server/discover`, `tools/list` e uma requisição de ferramenta stateless.

O modelo recebe corpos de requisição já analisados e cabeçalhos de roteamento. Ele não é um adaptador HTTP completo e não analisa `Content-Type` ou `Accept`. Conecte-o ao adaptador Streamable HTTP da Lição 09, que exige `Content-Type: application/json` e um valor `Accept` contendo tanto `application/json` quanto `text/event-stream`.

Execute-o:

```bash
cd phases/13-tools-and-protocols/16-mcp-security-oauth-2-1
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

A saída mostra a descoberta primeiro, registro CIMD, uma leitura comum, dois step-ups de escopo separados e armazenamento de credenciais indexado por emissor.

## Use na prática

Mapeie os objetos do simulador para componentes de produção:

- `ResourceServer.protected_resource_metadata` torna-se o endpoint RFC 9728.
- `AuthorizationServer.metadata` torna-se a descoberta RFC 8414 ou OpenID Connect.
- `Client.enroll` torna-se a resolução CIMD mais um ramo explícito de compatibilidade DCR.
- Credenciais de cliente emitidas pelo emissor e `tokens_by_issuer_resource` tornam-se registros criptografados. Uma URL CIMD pode permanecer portável enquanto seus resultados de autorização permanecem vinculados ao emissor.
- `ResourceServer.handle` torna-se um middleware que valida os cabeçalhos MCP atuais, o token e o escopo da ferramenta antes do despacho, mantendo todo erro de requisição em um envelope JSON-RPC correspondente.

## Entregue

Esta lição entrega `outputs/skill-oauth-scope-planner.md`. Agora ele projeta prioridade de registro, armazenamento de credenciais vinculado ao emissor, tipo de aplicação, PKCE, indicadores de recurso, desafios de escopo e o limite atual de requisição stateless.

## Exercícios

1. Adicione rotação de refresh token e rejeite a reutilização do refresh token anterior.
2. Adicione uma allowlist de emissores. Na mudança de emissor, reutilize apenas uma URL CIMD portável; recuse todas as credenciais e tokens anteriores emitidos pelo emissor.
3. Adicione expiração aos códigos de autorização e confirme que uma troca tardia falha.
4. Construa uma variante de cliente web com um redirecionamento HTTPS remoto e compare seus metadados DCR com os do cliente nativo.
5. Adicione um segundo recurso sob o mesmo emissor. Confirme que seu token de acesso não pode ser usado no primeiro recurso.

## Termos-chave

| Termo | Significado |
|-------|-------------|
| Metadados de recurso protegido | Documento RFC 9728 que identifica o recurso e os servidores de autorização |
| CIMD | Documento de metadados HTTPS cuja URL é o identificador de cliente OAuth |
| DCR | Registro dinâmico de cliente obsoleto mantido para compatibilidade |
| `application_type` | `native` ou `web`, usado para validar regras de URI de redirecionamento |
| PKCE | Verificador e desafio S256 que protegem um código de autorização interceptado |
| `iss` | Identificador de emissor da resposta de autorização RFC 9207 |
| Indicador de recurso | Parâmetro RFC 8707 que vincula uma requisição de token a um recurso MCP |
| Audiência | Recurso para o qual um token é válido |
| Step-up | Novo consentimento e emissão de token para um escopo adicional da operação atual |
| Credenciais vinculadas ao emissor | Registros de inscrição e token isolados pelo emissor exato do servidor de autorização |

## Leitura complementar

- [Especificação de autorização MCP 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
- [RFC 9728: OAuth 2.0 Protected Resource Metadata](https://www.rfc-editor.org/rfc/rfc9728)
- [RFC 8707: Resource Indicators for OAuth 2.0](https://www.rfc-editor.org/rfc/rfc8707)
- [RFC 9207: OAuth 2.0 Authorization Server Issuer Identification](https://www.rfc-editor.org/rfc/rfc9207)
- [Rascunho OAuth Client ID Metadata Document](https://datatracker.ietf.org/doc/draft-ietf-oauth-client-id-metadata-document/)
