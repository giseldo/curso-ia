# Autenticação MCP em Produção: Registro e Tokens Vinculados ao Emissor

> A Lição 16 construiu a máquina de estados OAuth 2.1. Esta lição endurece seus limites de produção para o MCP 2026-07-28: Client ID Metadata Documents primeiro, registro dinâmico obsoleto apenas para compatibilidade, validação de emissor na resposta de autorização, credenciais de cliente indexadas por emissor, atualização de JWKS e tokens fixados por audiência em cada requisição stateless.
>
> **Nota da especificação (2026-07-28):** O Dynamic Client Registration está obsoleto em favor de Client ID Metadata Documents. O DCR continua como mecanismo de compatibilidade. Quando usado, o cliente declara o `application_type` correto. Um cliente valida um valor `iss` RFC 9207 presente e nunca reutiliza credenciais entre emissores de servidor de autorização.

**Tipo:** Construção
**Linguagens:** Python (stdlib), TypeScript
**Pré-requisitos:** Fase 13 · 16 (máquina de estados OAuth 2.1), Fase 13 · 17 (gateways)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Descobrir um servidor de autorização por meio de metadados RFC 8414 e verificar o contrato.
- Registrar-se por meio de um Client ID Metadata Document e isolar o DCR obsoleto como fallback.
- Validar `iss` RFC 9207, indexar registros por emissor do servidor de autorização e indexar tokens vinculados a recurso por emissor mais recurso.
- Fazer cache e atualizar chaves JWKS em uma programação para que a verificação de assinatura sobreviva à rotação de chaves.
- Fixar tokens a um único recurso MCP usando indicadores de recurso RFC 8707 e recusar reutilização confused-deputy.
- Escolher validação JWT ou introspecção de token, definir frescor de revogação e falhar com segurança quando dependências de identidade estiverem indisponíveis.
- Separar o servidor de autorização, o servidor de recursos e o cliente para que cada um aplique apenas suas próprias verificações.
- Auditar um servidor de autorização em relação a uma lista de verificação de implantação e recusar registro inseguro ou reutilização de token.

## O problema

O simulador da Lição 16 executa OAuth 2.1 em memória. A produção tem três lacunas operacionais que um simulador apenas em memória não vê.

A primeira lacuna é o registro e o isolamento de credenciais. Uma organização real pode executar centenas de servidores MCP e milhares de clientes MCP. A revisão 2026-07-28 prefere um **Client ID Metadata Document**: o cliente usa uma URL HTTPS com um caminho que ele controla como seu identificador, e o servidor de autorização busca os metadados. O registro dinâmico RFC 7591 permanece apenas como caminho de compatibilidade obsoleto. Quando o DCR é inevitável, a requisição declara o `application_type` correto. O cliente armazena registros sob o emissor do servidor de autorização e tokens de acesso sob o par `(issuer, resource)`. Uma mudança de emissor significa um novo registro, e um recurso diferente significa um token vinculado separadamente à audiência.

A segunda lacuna é a rotação de chaves. A validação JWT depende das chaves de assinatura do servidor de autorização, publicadas como um JSON Web Key Set (JWKS). O servidor de autorização rotaciona essas chaves em uma programação (frequentemente a cada hora, às vezes mais rápido em resposta a incidentes). Um servidor MCP que busca o JWKS uma vez na inicialização valida bem até a janela de rotação — depois cada requisição falha até reiniciar. A produção conecta o JWKS como um valor em cache com um job de atualização que sobrescreve o cache antes que as chaves anteriores expirem, além de uma busca de fallback em caso de cache miss quando chega um token assinado por uma chave mais nova que o cache.

A terceira lacuna é a vinculação de audiência. A Lição 16 introduziu os indicadores de recurso RFC 8707. Em produção, esse indicador se torna uma verificação rígida de claim em cada requisição. O servidor MCP compara `token.aud` com sua própria URL canônica de recurso e rejeita incompatibilidades com HTTP 401. Essa é a única defesa contra um servidor MCP upstream (ou um cliente malicioso segurando um token destinado a um servidor) reproduzindo esse token contra outro servidor na mesma malha de confiança.

Esta lição mapeia cada lacuna para uma peça concreta da superfície. O documento de metadados é um endpoint HTTP. A atualização do cache JWKS é um job agendado mais um cache chave-valor. A validação JWT é uma rotina que o servidor de recursos executa antes de despachar qualquer ferramenta. Mantenha os três papéis separados e cada um aplica apenas as verificações que possui: o servidor de autorização emite e rotaciona chaves, o servidor de recursos faz cache e valida, o cliente descobre e se registra.

## Escopo: Aplicação em Produção Após a Lição 16

A [Lição 16: Segurança MCP com OAuth 2.1](../../16-mcp-security-oauth-2-1/docs/pt-BR.md) é dona da máquina de estados do código de autorização, PKCE, descoberta de recurso protegido, indicadores de recurso e decisões de escopo. Esta lição não define um segundo fluxo OAuth. Ela começa depois que esses contratos existem e pergunta como um servidor de recursos implantado continua aplicando-os durante rotação de chaves, validação de tokens opacos, revogação, falha de dependência, rollout e resposta a incidentes.

O limite de produção é mais estreito e operacional:

- Um caminho JWT verifica um emissor fixado, algoritmo, chave de assinatura, audiência, claims de tempo e escopos em cada requisição enquanto atualiza o JWKS com segurança.
- Um caminho de token opaco chama o endpoint de introspecção autenticado do emissor e valida o estado ativo retornado, audiência ou recurso, expiração, sujeito e escopos.
- A política de revogação define quão rápido uma credencial deve parar de funcionar e qual cache pode atrasar esse fato.
- A política de falha decide o que acontece quando a infraestrutura de descoberta, JWKS, introspecção ou revogação está indisponível.
- A evidência registra quais metadados de emissor, conjunto de chaves ou resposta de introspecção, claims do token, versão de política e motivo de recusa conduziram o resultado sem armazenar o token.

Essa distinção mantém as lições componíveis. A Lição 16 prova o fluxo. A Lição 18 prova que um token permanece confiável, ou é recusado, após atingir um caminho real de requisição MCP.

## O conceito

### RFC 8414 — Metadados do Servidor de Autorização OAuth

Um documento em `/.well-known/oauth-authorization-server` descreve tudo o que um cliente precisa:

```json
{
  "issuer": "https://auth.example.com",
  "authorization_endpoint": "https://auth.example.com/authorize",
  "token_endpoint": "https://auth.example.com/token",
  "jwks_uri": "https://auth.example.com/.well-known/jwks.json",
  "client_id_metadata_document_supported": true,
  "registration_endpoint": "https://auth.example.com/register",
  "authorization_response_iss_parameter_supported": true,
  "response_types_supported": ["code"],
  "grant_types_supported": ["authorization_code", "refresh_token"],
  "code_challenge_methods_supported": ["S256"],
  "scopes_supported": ["mcp:tools.read", "mcp:tools.invoke"],
  "token_endpoint_auth_methods_supported": ["none", "private_key_jwt"]
}
```

Um cliente que recebe uma URL de recurso MCP encadeia a descoberta: `oauth-protected-resource` da RFC 9728 (o documento do servidor de recursos) nomeia o emissor, depois `oauth-authorization-server` (esta RFC) nomeia cada endpoint. O cliente nunca codifica rigidamente uma URL de autorização.

Para um identificador de recurso com caminho, insira o segmento well-known antes desse caminho. Por exemplo, `https://mcp.example.com/team/server` resolve os metadados de recurso protegido em `https://mcp.example.com/.well-known/oauth-protected-resource/team/server`. Anexar `/.well-known/...` após o caminho do recurso é incorreto.

O contrato que você verifica antes de confiar em um IdP para MCP:

- `code_challenge_methods_supported` inclui `S256` (PKCE pela RFC 7636). A especificação é explícita: se este campo estiver **ausente**, o servidor de autorização não suporta PKCE e o cliente **DEVE** se recusar a prosseguir.
- `grant_types_supported` inclui `authorization_code` e rejeita `password` e `implicit`.
- Pelo menos um caminho de registro está disponível: `client_id_metadata_document_supported: true` (CIMD, preferido), um cliente pré-registrado ou `registration_endpoint` (compatibilidade RFC 7591 obsoleta).
- Se `authorization_response_iss_parameter_supported` for true, o cliente exige o `iss` RFC 9207 retornado e o compara exatamente com o emissor registrado antes de redirecionar.
- `response_types_supported` é exatamente `["code"]` para OAuth 2.1.

Se `S256` estiver ausente, o servidor MCP se recusa a implantar contra este IdP — não há modo degradado para PKCE. Se *nenhum* caminho de registro for anunciado e você não tiver um `client_id` pré-registrado, também não poderá se registrar; o manifesto de implantação está errado, não o código.

### RFC 9728 (recapitulação) — Metadados de Recurso Protegido

A Lição 16 cobriu a RFC 9728. A diferença em produção: este documento é o único lugar onde um cliente procura para encontrar os servidores de autorização confiáveis por *este* servidor MCP. Um único servidor MCP pode aceitar tokens de vários IdPs (um para equipe interna, um para parceiros). A RFC 9728 declara esse conjunto; a RFC 8414 documenta o que cada IdP suporta.

```json
{
  "resource": "https://notes.example.com",
  "authorization_servers": ["https://auth.example.com", "https://partners.example.com"],
  "scopes_supported": ["mcp:tools.invoke"],
  "bearer_methods_supported": ["header"],
  "resource_documentation": "https://notes.example.com/docs"
}
```

### Client ID Metadata Documents (o padrão recomendado)

O CIMD inverte o registro de *push* para *pull*. Em vez de pedir ao servidor de autorização para gerar um `client_id`, o cliente usa uma URL HTTPS que controla **como** seu `client_id`. A URL resolve para um documento JSON de metadados; o servidor de autorização o busca sob demanda durante o fluxo OAuth. A confiança é enraizada no DNS: se o operador do servidor confia em `app.example.com`, ele confia no cliente servido a partir de `https://app.example.com/client.json`. Sem ida e volta de registro, sem namespace de `client_id` para esgotar, sem estado por servidor para manter sincronizado.

O documento de metadados que o cliente hospeda:

```json
{
  "client_id": "https://app.example.com/oauth/client.json",
  "client_name": "Example MCP Client",
  "client_uri": "https://app.example.com",
  "application_type": "native",
  "redirect_uris": ["http://127.0.0.1:7333/callback", "http://localhost:7333/callback"],
  "grant_types": ["authorization_code", "refresh_token"],
  "response_types": ["code"],
  "token_endpoint_auth_method": "none"
}
```

O valor de `client_id` no documento **DEVE** ser igual à URL de onde é servido (o servidor de autorização verifica isso; incompatibilidades são rejeitadas). O servidor de autorização anuncia suporte com `client_id_metadata_document_supported: true` em seus metadados RFC 8414.

Para o contrato CIMD atual, `client_id`, `client_name` e um array `redirect_uris` não vazio são obrigatórios. O identificador do cliente é uma URL HTTPS absoluta com um caminho. `application_type` pode ser incluído, mas não é um campo CIMD obrigatório. Não copie o requisito DCR para `application_type` para o caminho CIMD preferido.

Dois fatos de segurança sobre os quais a especificação é direta:

- **SSRF.** O servidor de autorização busca uma URL fornecida por um invasor. Ele deve se defender contra server-side request forgery (sem buscas para endpoints internos/admin).
- **Personificação de localhost.** O CIMD sozinho não impede que um invasor local reivindique a URL de metadados de um cliente legítimo e vincule qualquer redirecionamento `localhost`. O servidor de autorização **DEVE** exibir claramente o hostname do URI de redirecionamento durante o consentimento e **DEVE** alertar sobre redirecionamentos apenas para `localhost`.

Como o CIMD não precisa de estado no servidor, não há registrador para manter como o DCR exige. O lado do cliente é somente leitura: sirva seu documento de metadados a partir de um endpoint HTTPS estático e deixe o servidor de autorização buscá-lo.

Se o operador do servidor de autorização já provisionou um identificador de cliente, use esse registro com escopo de emissor antes de tentar o registro automático. Caso contrário, prefira CIMD. Use DCR obsoleto apenas quando o emissor não puder usar nem pré-registro nem CIMD.

### RFC 7591: registro de compatibilidade obsoleto

O DCR está obsoleto na revisão 2026-07-28. Mantenha-o apenas para servidores de autorização que não conseguem consumir CIMD e onde o pré-registro é impraticável. Um cliente de compatibilidade envia via POST:

```json
POST /register
Content-Type: application/json

{
  "application_type": "native",
  "redirect_uris": ["http://127.0.0.1:7333/callback"],
  "grant_types": ["authorization_code", "refresh_token"],
  "response_types": ["code"],
  "token_endpoint_auth_method": "none",
  "scope": "mcp:tools.invoke",
  "client_name": "Cursor",
  "software_id": "com.cursor.cursor",
  "software_version": "0.42.0"
}
```

O servidor responde com `client_id` e um `registration_access_token` para atualizações posteriores:

```json
{
  "client_id": "c_3e7f1a",
  "client_id_issued_at": 1769472000,
  "redirect_uris": ["http://127.0.0.1:7333/callback"],
  "grant_types": ["authorization_code", "refresh_token"],
  "registration_access_token": "regt_b2...",
  "registration_client_uri": "https://auth.example.com/register/c_3e7f1a"
}
```

`application_type` não é decorativo. Um cliente desktop loopback declara `native`; um cliente hospedado em servidor declara `web` e usa URIs de redirecionamento HTTPS. `token_endpoint_auth_method: none` é o padrão correto para um cliente nativo público. Ele recebe apenas um `client_id`, com o PKCE fornecendo a prova de posse.

Três armadilhas de produção:

- O endpoint de registro deve limitar a taxa por IP de origem. Sem isso, um ator hostil automatiza milhões de registros falsos e esgota o namespace de `client_id`. Execute uma verificação de limite de taxa antes de o registrador lidar com a requisição.
- `software_statement` (um JWT assinado que garante o cliente) é exigido por alguns IdPs corporativos. O mock da lição o ignora; a produção conecta uma etapa de verificação que rejeita registros não assinados de qualquer coisa além de URIs de redirecionamento localhost.
- O `registration_access_token` deve ser armazenado como hash, não em texto puro. O roubo desse token significa que o invasor pode reescrever os URIs de redirecionamento do cliente.

### RFC 8707 (recapitulação) — Indicadores de Recurso

A Lição 16 estabeleceu o formato. A regra de produção: toda requisição de token inclui `resource=<canonical-mcp-url>`, e o servidor MCP verifica se `token.aud` corresponde à sua própria URL de recurso em cada chamada. A URI canônica é o identificador *mais específico* para o servidor: usa esquema e host em minúsculas, sem fragmento e convencionalmente sem barra final. O componente de caminho **não** é removido por regra — a especificação o mantém quando necessário para identificar um servidor MCP individual. `https://mcp.example.com`, `https://mcp.example.com/mcp`, `https://mcp.example.com:8443` e `https://mcp.example.com/server/mcp` são todas URIs canônicas válidas. Escolha uma por servidor e fixe `aud` exatamente nela. (O mock desta lição usa audiências apenas de host como `https://notes.example.com` por brevidade; uma implantação que co-hospeda vários servidores MCP sob uma origem os distingue pelo caminho.)

### RFC 7636 (recapitulação) — PKCE

PKCE é obrigatório no OAuth 2.1. O fluxo de código de autorização da lição sempre carrega `code_challenge` e `code_verifier`. O servidor rejeita qualquer requisição de token sem um verificador ou com um verificador cujo hash não corresponda ao desafio armazenado.

### Perfil de autorização MCP 2026-07-28

A revisão atual do MCP mantém o limite do servidor de recursos OAuth enquanto torna o transporte MCP stateless. Não há sessão de protocolo na qual fazer cache de uma decisão de identidade. A camada de autorização, portanto, valida cada requisição de forma independente:

- Implemente metadados de recurso protegido RFC 9728 e forneça sua localização seja por meio do cabeçalho `WWW-Authenticate: Bearer resource_metadata="..."` em um 401 **ou** pela URI well-known `/.well-known/oauth-protected-resource` (SEP-985 tornou o cabeçalho opcional com um fallback well-known). O campo `authorization_servers` dos metadados **DEVE** nomear pelo menos um servidor.
- Aceite tokens apenas via `Authorization: Bearer ...` em **cada** requisição — nunca em uma query string, nunca validados apenas no início da sessão.
- Valide `aud`, `iss`, `exp` e escopos necessários por requisição. O servidor **DEVE** validar que o token foi emitido especificamente para ele (audiência); um `aud` ausente ou incompatível é rejeitado, nunca tratado como curinga.
- Em 401/403, retorne `WWW-Authenticate: Bearer` carregando `error=...`, o parâmetro `resource_metadata="<PRM-URL>"` (a URL do documento de metadados, *não* o recurso puro) e `scope="..."` em `insufficient_scope` (403). Nota: o parâmetro é `resource_metadata`, um ponteiro de descoberta — não há parâmetro `resource` no desafio.
- A descoberta do servidor de autorização aceita metadados OAuth RFC 8414 **ou** OpenID Connect Discovery 1.0; clientes devem tentar ambos os sufixos well-known em ordem de prioridade.
- O cliente (não o servidor) se defende contra **ataques mix-up**: ele registra o `issuer` esperado antes de redirecionar e valida o valor `iss` retornado na resposta real de autorização (RFC 9207) antes de resgatar o código. O PKCE sozinho não impede mix-up, porque o cliente entrega seu `code_verifier` a qualquer endpoint de token para o qual foi direcionado.
- Uma credencial de cliente pertence a um emissor de servidor de autorização. Se a descoberta resolver para um emissor diferente, o cliente se registra novamente em vez de apresentar o antigo `client_id`, token de registro ou token de acesso.
- CIMD é o mecanismo de registro preferido. DCR é obsoleto; uma requisição DCR de compatibilidade ainda declara o `application_type` correto.

O rascunho OAuth 2.1 é o substrato; RFC 8414/7591/8707/9728/9207 + RFC 7636 + CIMD são a superfície; a especificação MCP é o perfil.

### Lista de verificação de capacidades de implantação

Tabelas de recursos de fornecedores ficam desatualizadas rapidamente. Inspecione os metadados retornados pelo servidor de autorização que você realmente implantará. O portão é mecânico:

| Verificação | Decisão obrigatória |
|---|---|
| Emissor descoberto | Emissor HTTPS exato esperado pela política |
| PKCE | `S256` anunciado; caso contrário, pare |
| Registro | CIMD preferido, pré-registro aceito, DCR apenas como compatibilidade obsoleta |
| Resposta de autorização | Validar `iss` RFC 9207 quando presente ou anunciado |
| Vinculação de recurso | Requisição de token carrega `resource`; servidor de recursos exige o `aud` correspondente |
| Armazenamento de credenciais | Indexar IDs de cliente e credenciais de registro por emissor; indexar tokens de acesso por emissor mais recurso |
| Compatibilidade DCR | Declarar `native` ou `web`; rejeitar URIs de redirecionamento que não se encaixem no tipo de aplicação declarado |

Não infira suporte a partir de um nome de produto ou faixa de preço. Capture o documento descoberto em evidências de implantação e falhe fechado quando um campo obrigatório estiver ausente.

### Padrão de atualização JWKS (rotacionar no AS, atualizar no servidor de recursos)

Mantenha dois verbos separados, porque confundi-los é um bug real de produção:

- **Rotacionar** é o que o *servidor de autorização* faz: gerar uma nova chave de assinatura, publicá-la no JWKS e aposentar a antiga depois. O servidor de recursos não participa disso e não pode fazê-lo — ele não possui as chaves privadas do IdP.
- **Atualizar (refresh)** é o que o *servidor de recursos* faz: fazer novo `GET` do JWKS publicado para seu cache. Essa é a única ação de JWKS que um servidor de recursos executa.

O modo de falha em produção é um cache obsoleto. Resolva-o com um job de atualização agendado mais um cache chave-valor. O servidor de recursos executa um job (cron, timer, o que seu runtime oferecer) que, em um intervalo fixo, busca `<issuer>/.well-known/jwks.json` e sobrescreve `cache[issuer] = {keys, fetched_at}`. O validador lê desse cache. Um token cujo `kid` está ausente no cache aciona **uma** atualização síncrona como fallback e verifica novamente. Isso lida com dois casos ao mesmo tempo: a atualização agendada e janelas de sobreposição de chaves em que um token assinado por uma chave novíssima chega antes da próxima atualização agendada.

O fallback **deve ser uma nova busca (re-fetch), nunca uma rotação**. Se você conectar o caminho de cache miss a uma rotação e emissão, duas coisas quebram: (1) gerar uma nova chave produz um `kid` que *ainda* não corresponde ao token, então a busca falha de qualquer forma; e (2) um invasor que envia tokens com valores `kid` aleatórios força uma série ilimitada de criações de chaves — um DoS autoinfligido. Uma nova busca é idempotente, então um `kid` falso custa no máximo uma busca desperdiçada.

O formato do cache:

```json
{
  "https://auth.example.com": {
    "keys": [
      {"kid": "k_2026_03", "kty": "RSA", "n": "...", "e": "AQAB", "alg": "RS256", "use": "sig"},
      {"kid": "k_2026_04", "kty": "RSA", "n": "...", "e": "AQAB", "alg": "RS256", "use": "sig"}
    ],
    "fetched_at": 1772668800
  }
}
```

Duas chaves simultâneas é o estado estacionário. Servidores de autorização rotacionam introduzindo a próxima chave (`k_2026_04`) antes de aposentar a anterior (`k_2026_03`), de modo que tokens emitidos sob a chave antiga permanecem válidos até expirarem. O cache mantém a união; o validador escolhe pelo `kid`.

### A rotina de validação

O servidor MCP executa a validação antes de despachar qualquer ferramenta. O formato que `code/main.py` usa:

```python
result = server.validate(bearer_token, required_scope="mcp:tools.invoke")
if not result["valid"]:
    return {"status": result["status"], "WWW-Authenticate": result["www_authenticate"]}
```

`validate` decodifica o JWT, resolve a chave de assinatura do cache JWKS (atualizando uma vez em caso de miss), verifica a assinatura e então checa `iss` contra a allow-list, `aud` contra o recurso canônico deste servidor, `exp` e o escopo exigido — retornando um desafio `WWW-Authenticate` na primeira falha. Manter isso como uma única rotina no servidor de recursos significa que todo ponto de entrada (toda chamada de ferramenta, todo transporte) passa pelas mesmas verificações; não há caminho que alcance uma ferramenta sem validar primeiro.

### Tokens opacos usam introspecção, não adivinhação

Nem todo token de acesso é um JWT. Se o emissor documenta um token opaco, o servidor de recursos não pode decodificá-lo em claims confiáveis. Ele envia o token para o endpoint de introspecção RFC 7662 do emissor por um backchannel autenticado e exige `active: true`, o contexto de emissor esperado, a audiência ou recurso MCP exato, claims de tempo não expirados e os escopos exigidos pela ferramenta concreta.

Faça cache da introspecção por emissor, um digest unidirecional do token e recurso MCP. Nunca use o token em claro como rótulo de log ou cache. Limite uma entrada de cache positiva pelo menor valor entre a expiração do token, a orientação de cache do emissor e o objetivo de frescor de revogação da implantação. Mantenha o cache negativo curto o suficiente para que um token recém-emitido não permaneça falsamente inativo. Um resultado para um recurso não pode autorizar outro recurso mesmo quando a string do token opaco for idêntica.

Não escolha o modo de validação a partir do conteúdo do token controlado pelo invasor. Fixe o comportamento de JWT versus introspecção aos metadados validados do emissor e à configuração de implantação. No caminho JWT, fixe algoritmos aceitos e `jwks_uri` confiável; nunca siga uma URL de chave ou algoritmo selecionado apenas pelo cabeçalho do token.

### Revogação é um contrato de frescor

A RFC 7009 permite que um cliente peça a um servidor de autorização para revogar um token. Essa requisição não apaga cópias já em cache em cada servidor de recursos. Defina o atraso máximo aceitável de revogação e faça cada cache honrá-lo.

Implantações com tokens opacos podem alcançar revogação mais rígida fazendo introspecção em cada chamada de alto risco ou usando um cache positivo curto. Implantações com JWT autocontido geralmente combinam tempos de vida curtos de token de acesso com revogação de refresh token, aposentadoria de chave para incidentes em todo o emissor e uma denylist opcional por sujeito, sessão ou id de token para recusa local de emergência. Um JWT assinado permanece criptograficamente válido até expirar, a menos que o servidor de recursos tenha evidência externa atual de revogação.

Logout, desativação de conta, retirada de consentimento e resposta a incidentes são gatilhos diferentes, mas devem convergir em uma afirmação mensurável: após no máximo a janela de revogação declarada, toda réplica recusa a credencial. Teste essa afirmação através do balanceador de carga, não apenas contra um processo aquecido.

### Falha de dependência precisa de uma decisão declarada

Nunca improvise política de disponibilidade dentro de um tratador de exceção.

| Falha | Comportamento seguro em produção |
|---|---|
| A atualização agendada de JWKS falha, `kid` conhecido permanece em um cache limitado ainda válido | Continue apenas dentro da janela declarada de stale-on-error e emita evidência de saúde degradada |
| Token tem um `kid` desconhecido e a única atualização permitida falha | Rejeite; nunca aceite uma assinatura não verificável |
| Introspecção está indisponível | Falhe fechado para chamadas protegidas; não converta falha de rede em `active: true` |
| Metadados de recurso protegido ou emissor mudam inesperadamente | Pare novos registros e aquisição de tokens; mantenha apenas configuração explicitamente fixada e não expirada sob uma política de incidente limitada |
| Endpoint de revogação está indisponível | Reporte logout ou revogação como incompleto, retenha a credencial localmente como inutilizável quando possível e não afirme que a revogação global teve sucesso |
| Fonte de relógio ou tipo de claim é inválido | Rejeite em vez de ampliar a tolerância (skew) até o token passar |

Classifique falhas separadamente de credenciais inválidas. Uma interrupção de dependência é um erro operacional com política de saúde e retentativa. Uma assinatura, emissor, audiência, expiração ou escopo ruim é uma recusa de autorização. Nenhuma das duas chega ao tratador da ferramenta, e nenhuma deve vazar conteúdo do token para evidências de auditoria.

### Passo a passo de replay de audiência (restrição de privilégio do token de acesso)

O Servidor A (`notes.example.com`) e o Servidor B (`tasks.example.com`) se registram contra o mesmo servidor de autorização. O Servidor A é comprometido. O invasor pega o token de notas de um usuário e o reproduz contra o Servidor B.

O validador do Servidor B:

1. Decodifica o JWT, busca o JWKS pelo `kid`, verifica a assinatura.
2. Verifica `iss` contra `authorization_servers` dos seus metadados de recurso protegido. (Passa — mesmo IdP.)
3. Verifica `aud == "https://tasks.example.com"`. (Falha — o `aud` do token é `https://notes.example.com`.)
4. Retorna 401 com `WWW-Authenticate: Bearer error="invalid_token", error_description="audience mismatch", resource_metadata="https://tasks.example.com/.well-known/oauth-protected-resource"`.

A claim de audiência é a única defesa contra esse ataque na camada de protocolo. Pulá-la por desempenho é o erro mais comum em produção; o validador deve rodar em toda requisição, não apenas no início da sessão. A especificação chama isso de **restrição de privilégio do token de acesso**: um servidor MCP `DEVE` rejeitar qualquer token que não o nomeie na audiência.

> **Nota de nomenclatura.** A especificação reserva o termo *confused deputy* para um problema relacionado, porém distinto: um servidor MCP atuando como **proxy** OAuth para uma API de terceiros, usando um client ID estático, que encaminha um token sem obter consentimento por cliente do usuário. A vinculação de audiência corrige o replay acima; a correção para confused deputy é consentimento por cliente **mais** nunca repassar o token de entrada para APIs upstream (o servidor MCP `DEVE` obter seu próprio token upstream separado).

### Ataques mix-up (uma defesa do lado do cliente que o servidor não pode fornecer)

Um cliente conversa com muitos servidores de autorização ao longo de sua vida. Um AS malicioso pode tentar fazer o cliente resgatar o código de autorização de um AS honesto no endpoint de token do invasor. A vinculação de audiência não ajuda aqui — o ataque acontece antes que qualquer token exista. A defesa vive no cliente (RFC 9207):

1. Antes de redirecionar, o cliente registra o `issuer` esperado a partir dos metadados validados do AS.
2. Na resposta de autorização, o cliente compara o parâmetro `iss` retornado com esse emissor registrado (comparação simples de string, sem normalização) antes de enviar o código para qualquer lugar.
3. Incompatibilidade (ou `iss` ausente quando o AS anunciou `authorization_response_iss_parameter_supported`) → rejeite e nem sequer exiba os campos `error`.

O PKCE sozinho não impede mix-up, porque o cliente entrega seu `code_verifier` para qualquer endpoint de token ao qual foi direcionado. É por isso que a especificação registra o emissor por requisição ao lado do verificador PKCE e de `state`.

### Modos de falha

- **JWKS obsoleto.** O validador rejeita tokens válidos depois que o AS rotaciona uma chave. A correção é o padrão cron-refresh + cache-miss-refetch acima. Nunca faça cache de JWKS sem um job de atualização.
- **Rotacionar como fallback.** Conectar o caminho de cache miss a uma rotação e emissão em vez de uma nova busca é um bug real: ele nunca produz o `kid` ausente e transforma valores `kid` controlados por invasores em um DoS de criação de chaves. O fallback deve ser o `refresh-jwks` idempotente.
- **Claim `aud` ausente.** Alguns IdPs omitem `aud` por padrão a menos que `resource` esteja presente na requisição de token. O validador deve rejeitar tokens com `aud` ausente, não tratar a ausência como curinga.
- **Mix-up por verificação `iss` ausente.** Um cliente que não valida o parâmetro de resposta de autorização `iss` RFC 9207 contra o emissor que registrou antes de redirecionar pode ser direcionado a resgatar o código de um AS honesto no endpoint de token de um invasor. Essa é uma falha do lado do cliente; o servidor de recursos não pode compensá-la.
- **Condição de corrida na elevação de escopo.** Dois fluxos step-up concorrentes para o mesmo usuário podem ambos ter sucesso e produzir dois tokens de acesso com escopos diferentes. O validador deve usar o token apresentado na requisição, não consultar "o escopo atual do usuário" — isso cria uma janela TOCTOU.
- **Roubo de token de registro.** Um `registration_access_token` vazado permite que o invasor reescreva URIs de redirecionamento. Faça hash destes em repouso; exija que o cliente apresente o texto claro em toda atualização; rotacione sob suspeita.
- **`iss` não fixado.** Um validador que aceita qualquer `iss` permite que um invasor suba seu próprio servidor de autorização, registre um cliente para a audiência alvo e emita tokens. A lista `authorization_servers` dos metadados de recurso protegido é a allow-list; aplique-a.
- **Colisão de cache de credencial ou token.** Um cliente que indexa registros apenas por recurso pode apresentar a identidade de um servidor de autorização a outro. Um cliente que indexa tokens de acesso apenas por emissor pode reproduzir um token na audiência errada. Indexe registros por emissor validado, indexe tokens de acesso por `(issuer, resource)` e registre-se novamente sempre que o emissor mudar.

```figure
t3-jwks-rotate
```

## Use na prática

`code/main.py` percorre o fluxo completo de produção com Python stdlib e três papéis: `AuthorizationServer`, `ResourceServer` e `Client`. O fluxo:

A partir da raiz do repositório, execute:

```bash
cd phases/13-tools-and-protocols/18-mcp-auth-production
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

O primeiro comando imprime a transcrição do registro vinculado ao emissor e da validação de tokens. O segundo reporta dezoito verificações aprovadas. Nenhum comando abre um listener de rede ou grava credenciais.

1. O servidor de autorização publica metadados RFC 8414 em `/.well-known/oauth-authorization-server`.
2. O cliente MCP chama o endpoint de metadados e verifica suas opções de registro (`client_id_metadata_document_supported` para CIMD, `registration_endpoint` para DCR) e suporte a PKCE `S256`.
3. O cliente verifica se há um pré-registro com escopo de emissor; caso contrário, registra-se com seu Client ID Metadata Document HTTPS. O DCR obsoleto permanece um método de compatibilidade testável separadamente.
4. O cliente registra o emissor validado, cria um desafio S256, recebe um código de autorização de uso único mais `iss`, valida esse emissor retornado e resgata o código com o verificador original e o indicador `resource` RFC 8707.
5. O cliente MCP chama uma ferramenta no servidor MCP com `Authorization: Bearer ...`.
6. O servidor MCP executa `validate`, resolvendo a chave de assinatura do cache JWKS.
7. O IdP rotaciona uma chave; a atualização agendada busca novamente o JWKS para o cache.
8. A próxima chamada valida contra as chaves atualizadas sem reiniciar, e o token anterior ainda valida durante a janela de sobreposição.
9. Uma tentativa de replay de audiência contra um recurso MCP diferente recebe 401 com `audience mismatch` e um ponteiro `resource_metadata`.

O JWT aqui usa HS256 com um segredo compartilhado (para que a lição rode apenas com stdlib). A produção usa RS256 ou EdDSA com o padrão JWKS acima; a lógica de validação é idêntica. Como o IdP e o servidor de recursos vivem em um processo, `refresh_jwks` lê a lista de chaves do servidor de autorização diretamente; pela rede, é um HTTP `GET` para `jwks_uri`.

## Entregue

Esta lição produz `outputs/skill-mcp-auth.md`. Dada uma configuração de servidor MCP e um conjunto de capacidades do IdP, a skill emite a superfície de autenticação a ser levantada — os metadados de recurso protegido, o caminho de registro a usar (CIMD, pré-registro ou fallback DCR), a programação de atualização JWKS, o mapeamento de escopo e as regras de recusa a aplicar quando o IdP não suportar o perfil RFC completo.

## Exercícios

1. Execute `code/main.py`. Rastreie o fluxo. Observe como o IdP rotaciona uma chave na etapa 6 da saída do script (etapa 7 do fluxo acima), o `refresh_jwks` agendado busca novamente o conjunto publicado e tanto o token antigo (janela de sobreposição) quanto um novo token validam sem reiniciar.

2. Adicione um novo IdP à lista `authorization_servers` dos metadados de recurso protegido. Emita um token assinado pelo novo IdP e confirme que o validador o aceita. Emita um token assinado por um IdP não listado e confirme que o validador rejeita com `WWW-Authenticate: Bearer error="invalid_token", error_description="iss not allowed"`.

3. Adicione uma verificação de limite de taxa a `register_client` que execute antes de o registrador aceitar uma requisição. Use um token-bucket por IP de origem mantido em um pequeno dicionário indexado por IP.

4. Leia a RFC 7591 e identifique dois campos que o tratador `/register` da lição não valida. Adicione a validação. (Dica: `software_statement` e esquema de URI em `redirect_uris`.)

5. Adicione um segundo servidor de autorização. Confirme que o cliente armazena um registro separado indexado por emissor e se recusa a reutilizar o token ou `client_id` do primeiro emissor.

6. Prove a correção do DoS. Envie ao validador um token com um `kid` aleatório e confirme que `refresh_jwks` executa no máximo uma vez e a contagem de chaves do servidor de autorização não cresce. Em seguida, reconecte deliberadamente o fallback para uma rotação e emissão e observe a contagem de chaves subir por token falso — restaure a nova busca depois.

7. Exercite o DCR obsoleto com clientes `native` e `web`. Confirme que um cliente web com URI de redirecionamento HTTP e um cliente nativo sem um redirecionamento loopback exato são rejeitados.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| ASM | "Documento de metadados OAuth" | JSON RFC 8414 `/.well-known/oauth-authorization-server` |
| CIMD | "URL de metadados do cliente" | Client ID Metadata Document: uma URL HTTPS usada como `client_id`; o AS busca o JSON. Registro preferido no MCP 2026-07-28 |
| DCR | "Registro de cliente autoatendido" | RFC 7591 `POST /register`; obsoleto para o MCP atual e mantido apenas para compatibilidade |
| JWKS | "Chaves públicas para validação JWT" | JSON Web Key Set, buscado de `jwks_uri`, indexado por `kid` |
| Rotacionar vs atualizar | "Atualizar as chaves" | *Rotacionar* = AS gera/aposenta chaves de assinatura; *atualizar* = servidor de recursos busca novamente o conjunto publicado. Servidores de recursos apenas atualizam |
| Indicador de recurso | "Parâmetro de audiência" | Parâmetro `resource` RFC 8707 que fixa o token a um servidor |
| Claim `aud` | "Audiência" | Claim JWT que o validador compara com a URL canônica do recurso |
| Replay de audiência | "Replay de token" | Token emitido para o Servidor A apresentado ao Servidor B; defendido por validação de audiência (spec: restrição de privilégio do token de acesso) |
| Confused deputy | "Uso indevido de token de proxy" | Um proxy MCP com um client ID estático encaminhando um token sem consentimento por cliente; distinto de replay de audiência |
| Ataque mix-up | "Endpoint de token errado" | Cliente direcionado a resgatar o código de um AS honesto no endpoint de um invasor; defendido no cliente via `iss` RFC 9207 |
| Allow-list de `iss` | "Servidores de autorização confiáveis" | O conjunto nomeado em `authorization_servers` dos metadados de recurso protegido |
| `resource_metadata` | "Onde encontrar o doc PRM" | Parâmetro `WWW-Authenticate` que nomeia a URL de metadados RFC 9728 em um 401/403 |
| Cliente público | "Cliente nativo ou de navegador" | Cliente OAuth sem `client_secret`; o PKCE compensa |
| `WWW-Authenticate` | "Cabeçalho de resposta 401/403" | Carrega diretivas `Bearer error=...` que conduzem a recuperação do cliente |

## Leitura complementar

- [Especificação de autorização MCP (2026-07-28)](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization) — o perfil de autorização MCP atual
- [Changelog MCP 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog) — CIMD, validação de emissor, obsolescência do DCR e mudanças de credenciais indexadas por emissor
- [OAuth Client ID Metadata Document (draft-ietf-oauth-client-id-metadata-document-00)](https://datatracker.ietf.org/doc/html/draft-ietf-oauth-client-id-metadata-document-00) — CIMD
- [RFC 8414 — OAuth 2.0 Authorization Server Metadata](https://datatracker.ietf.org/doc/html/rfc8414) — contrato de descoberta
- [RFC 7591 — OAuth 2.0 Dynamic Client Registration Protocol](https://datatracker.ietf.org/doc/html/rfc7591) — DCR (caminho de fallback)
- [RFC 7636 — Proof Key for Code Exchange (PKCE)](https://datatracker.ietf.org/doc/html/rfc7636) — prova de posse de cliente público
- [RFC 8707 — Resource Indicators for OAuth 2.0](https://datatracker.ietf.org/doc/html/rfc8707) — fixação de audiência
- [RFC 9728 — OAuth 2.0 Protected Resource Metadata](https://datatracker.ietf.org/doc/html/rfc9728) — descoberta do servidor de recursos
- [RFC 9207 — OAuth 2.0 Authorization Server Issuer Identification](https://datatracker.ietf.org/doc/html/rfc9207) — o parâmetro `iss` que defende contra ataques mix-up
- [RFC 7662: OAuth 2.0 Token Introspection](https://datatracker.ietf.org/doc/html/rfc7662)
- [RFC 7009: OAuth 2.0 Token Revocation](https://datatracker.ietf.org/doc/html/rfc7009)
