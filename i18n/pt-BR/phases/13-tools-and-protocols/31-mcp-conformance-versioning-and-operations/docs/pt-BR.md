# Engenharia de conformidade MCP: versionamento, evidências e operações

> Um servidor não está em conformidade apenas porque seu caminho feliz funcionou através de um SDK. A conformidade vive na rede, nas fronteiras de versão, através de intermediários e durante o rollback.

**Tipo:** Construção
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13 · 09 (transportes), Fase 13 · 17 (gateways), Fase 13 · 30 (admissão no registro)
**Tempo:** ~100 minutos

## Objetivos de aprendizagem

- Transformar regras normativas do MCP em transcrições de rede de referência (golden) e negativas.
- Manter o comportamento estrito de `2026-07-28` separado do fallback legado limitado.
- Distinguir campos desconhecidos aditivos de um `resultType` desconhecido e inválido.
- Comparar evidências JSON-RPC brutas com uma visão normalizada pelo SDK.
- Provar a integridade de cabeçalhos e corpo através de uma fronteira de proxy real.
- Controlar lançamentos (releases) com evidências redigidas de transcrição, saúde e rollback.

## O problema

Seu cliente chama `tools/list` através de um SDK e obtém ferramentas. O teste de integração passa.

Esse resultado deixa perguntas importantes sem resposta:

- A requisição carregava metadados de protocolo modernos por requisição?
- `MCP-Protocol-Version`, `Mcp-Method` e `Mcp-Name` correspondiam ao corpo JSON-RPC?
- A resposta continha um `resultType` válido na rede, ou o SDK sintetizou um?
- O cliente preservaria um campo aditivo futuro?
- Um erro moderno reconhecido acionaria acidentalmente um handshake legado?
- Um proxy preservou o status de origem e o erro JSON-RPC?
- O serializador de notificações emitiu uma resposta proibida?
- A equipe de operações consegue provar por que um lançamento foi promovido ou revertido sem armazenar segredos?

A conformidade é um conjunto de invariantes observáveis. Construa um harness que capture essas invariantes antes que o tráfego de produção tenha que descobri-las.

```figure
mcp-conformance-operations
```

## Comece pelas eras de versão

O MCP `2026-07-28` usa metadados autocontidos por requisição. Uma requisição moderna carrega `params._meta.io.modelcontextprotocol/protocolVersion` e `params._meta.io.modelcontextprotocol/clientCapabilities`. As chaves exatas com namespace importam; aliases simples como `protocolVersion` ou `clientCapabilities` são malformados. Quando cabeçalhos de roteamento espelhados estão presentes na fronteira HTTP, seus valores devem concordar com o corpo JSON-RPC. Resultados modernos bem-sucedidos carregam `resultType`.

Versões até `2025-11-25` usam a era de inicialização anterior. Um resultado legado sem `resultType` é interpretado como completo somente após o cliente ter selecionado aquela era anterior.

Não crie um único validador permissivo que aceite ambos os formatos de uma vez. Use dois ramos:

| Ramo | Evidência de entrada | `resultType` ausente | Inicialização |
|---|---|---|---|
| Moderno | `server/discover` bem-sucedido ou resposta moderna reconhecida | Inválido | Não é o caminho padrão |
| Legado | Allowlist configurada mais um resultado `initialize` legado válido após uma sonda moderna inconclusiva | Interpretado como completo | Exigida por aquela era |

A separação evita que um par moderno malformado seja recompensado com uma validação mais fraca.

### Modo estrito

O modo estrito exige prova de comportamento moderno. Um `server/discover` bem-sucedido prova o ramo moderno. Um erro JSON-RPC moderno reconhecido também o prova. Corrija a requisição ou pare. Nunca faça downgrade porque o servidor retornou `-32020`, `-32021` ou `-32022`.

### Modo fallback

O modo fallback executa uma sonda moderna limitada. Um timeout, resposta vazia, conexão fechada ou resposta não reconhecida é inconclusivo. Isso não prova que o par é legado. Somente um endpoint explicitamente configurado ou na allowlist para compatibilidade pode então receber uma sonda legada limitada, e o cliente seleciona o ramo legado apenas após validar o resultado `initialize` dessa sonda e a revisão legada negociada.

Fallback não é “tentar legado após qualquer erro”. Um erro moderno reconhecido contém informações úteis de correção. Fazer downgrade após ele pode esconder uma incompatibilidade de cabeçalho, declaração de capacidade ausente ou versão sem suporte.

Isso evita que um atacante, queda ou proxy de filtragem force um downgrade descartando a resposta moderna. Registre juntos a política do endpoint, a observação moderna inconclusiva, a evidência legada positiva exata e a era selecionada.

Registre a era selecionada ao lado de cada transcrição. Sem esse fato, um campo ausente pode parecer aceitável em uma execução de teste e inválido em outra.

## Construa um corpus de transcrições

Uma fixture de transcrição registra o que cruzou a fronteira, não apenas a chamada do SDK:

```json
{
  "name": "golden-modern-list",
  "era": "modern",
  "headers": {
    "MCP-Protocol-Version": "2026-07-28",
    "Mcp-Method": "tools/list"
  },
  "request": {
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/list",
    "params": {
      "_meta": {
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientCapabilities": {}
      }
    }
  },
  "responseStatus": 200,
  "responseBody": {
    "jsonrpc": "2.0",
    "id": 1,
    "result": {
      "resultType": "complete",
      "tools": []
    }
  }
}
```

Mantenha duas classes de fixtures.

### Transcrições de referência (golden)

Transcrições golden provam comportamento aceito:

- descoberta moderna ou requisição de método com metadados e cabeçalhos correspondentes
- resultado completo com campos obrigatórios
- resultado `input_required` quando o método pode solicitar mais entrada
- resultado de extensão somente após a capacidade correspondente ter sido anunciada
- resultado legado sem `resultType`, mas apenas na era legada selecionada
- processamento de notificação sem resposta JSON-RPC

Uma transcrição golden é precisa, não grande. Mantenha IDs voláteis e timestamps determinísticos ou normalize-os antes da comparação.

### Transcrições negativas

Transcrições negativas provam comportamento de recusa:

- incompatibilidade entre cabeçalho e corpo
- capacidades por requisição ausentes
- versão de protocolo correspondente sem suporte
- `resultType` moderno ausente
- `resultType` desconhecido ou não anunciado
- `jsonrpc` da resposta diferente de `2.0` ou um ID que difere em valor ou tipo JSON
- uma resposta contendo tanto `result` quanto `error`, ou nenhum dos dois
- um erro sem `code` inteiro e `message` string
- um erro de protocolo conhecido mapeado para o status HTTP errado
- resposta emitida para uma notificação
- envelope JSON-RPC malformado
- colapso de um erro de protocolo pelo proxy

Para cada caso negativo, afirme a fronteira de rejeição e o código de erro estável. “A chamada falhou” é fraco demais. Um 500 gerado pelo proxy e um `-32020` da origem podem ambos parecer falha enquanto contam histórias completamente diferentes aos operadores.

A fixture de incompatibilidade de cabeçalho deve incluir a resposta JSON-RPC HTTP 400 real do servidor com o ID de requisição correspondente e código de erro `-32020`. Aplique isso automaticamente sempre que o validador local observar `HeaderMismatch`; não torne a verificação da resposta uma flag opcional da fixture. Um caso com HTTP 500 e sem corpo falha mesmo quando o código de rejeição local estava correto. Um harness que para depois que seu próprio validador de requisição lança exceção testou apenas a si mesmo, não o comportamento do servidor na rede.

O projeto oficial de conformidade MCP é útil como uma suíte externa e referência versionada. Mantenha suas transcrições locais também. Elas capturam seu proxy, SDK, autenticação, extensões e caminho de lançamento, coisas que uma suíte geral não pode conhecer.

## Os valores de cabeçalho devem corresponder ao corpo RPC

No Streamable HTTP moderno, intermediários podem rotear ou aplicar políticas usando cabeçalhos espelhados. O corpo JSON-RPC continua sendo a fonte da verdade do protocolo. Uma incompatibilidade é uma falha de integridade, não uma dica para escolher um dos valores.

Valide nesta ordem:

1. Analise (parse) e valide o envelope JSON-RPC e os tipos de metadados.
2. Compare `MCP-Protocol-Version` com `params._meta.io.modelcontextprotocol/protocolVersion`.
3. Compare `Mcp-Method` com `method`.
4. Quando o método tiver um nome de roteamento, compare `Mcp-Name` com o valor correspondente do corpo.
5. Após a igualdade ser estabelecida, decida se a versão e o conjunto de capacidades correspondentes são suportados.

Essa ordem distingue incompatibilidade `-32020` de versão sem suporte `-32022`. Também impede que um gateway autorize o nome do cabeçalho enquanto a origem executa um nome de corpo diferente.

Os nomes de campos HTTP são insensíveis a maiúsculas e minúsculas (case-insensitive), enquanto seus valores permanecem sensíveis (case-sensitive). Normalize os nomes de cabeçalho antes da busca e rejeite duplicatas conflitantes. Para um `Mcp-Name` inseguro, não-ASCII ou com espaços em branco no início ou no fim, decodifique o sentinela UTF-8 exato `=?base64?{Base64EncodedValue}?=` antes de compará-lo com o corpo. Rejeite um sentinela incompleto, Base64 inválido, UTF-8 inválido ou valor inseguro bruto com `-32020`. Espaços em branco brutos ao redor são inválidos mesmo quando o corpo contém os mesmos caracteres, porque esse valor exigia codificação sentinela antes do transporte.

Um intermediário pode rejeitar HTTP malformado antes que uma requisição chegue ao servidor MCP, então sua falha pode ser um erro HTTP sem JSON-RPC. Capture se uma rejeição veio do intermediário ou da origem. O servidor MCP de origem deve usar o contrato de erro do protocolo quando tratou uma requisição JSON-RPC válida.

## Campos desconhecidos não são resultados desconhecidos

A compatibilidade futura (forward compatibility) exige duas regras diferentes.

### Campos desconhecidos aditivos

Objetos de resultado e mapas `_meta` podem ganhar campos. Um validador deve preservar ou ignorar um campo aditivo de acordo com seu papel, a menos que o campo viole um contrato reservado. O exemplo mantém o resultado bruto completo nas evidências e aceita `futureHint` ao lado de um resultado conhecido.

Se você é um proxy transparente, preservar um campo desconhecido costuma ser mais seguro do que removê-lo. Se você é um cliente de aplicação, ignorá-lo pode ser válido. Seu teste diferencial ainda deve revelar que o SDK o omitiu para que o comportamento seja deliberado.

### `resultType` desconhecido

`resultType` é um discriminador. Resultados modernos centrais (core) usam `complete` ou `input_required`. Uma extensão pode adicionar outro valor somente quando sua capacidade foi anunciada. A extensão Tasks, por exemplo, pode adicionar `task` nesse contexto de capacidade negociada.

Um discriminador desconhecido ou não anunciado não pode ser tratado com segurança como completo. O cliente não conhece o ciclo de vida que estaria descartando. Rejeite-o.

A mesma resposta bruta pode, portanto, conter um campo desconhecido aceitável e um tipo de resultado desconhecido inaceitável. Teste ambos os casos.

O discriminador é apenas a primeira camada. Valide o payload específico do método depois dele. Um resultado `tools/list` completo precisa de um array `tools` cujos descritores tenham nomes únicos não vazios, descrições úteis e valores `inputSchema` com raiz de objeto. Um resultado `task` é válido apenas para um `tools/call` elegível com a capacidade Tasks e exige `taskId`, status conhecido, timestamps de criação e atualização e `ttlMs`, além de um intervalo de polling opcional válido. Um resultado `completion/complete` completo exige um objeto `completion` com no máximo 100 valores string, um inteiro não negativo opcional `total` que não seja menor que os valores retornados e um booleano opcional `hasMore`. Um `resultType` bem escrito não pode tornar um payload malformado conforme.

## A invariante de notificação

Uma notificação JSON-RPC não tem `id`. O receptor não deve enviar uma resposta JSON-RPC de sucesso ou erro.

Para um formato de notificação HTTP aceito, o harness espera um HTTP `202` com corpo vazio. O MCP `2026-07-28` não define notificações centrais de cliente para servidor sobre Streamable HTTP. O exemplo usa uma notificação de extensão com namespace do curso apenas para testar a invariante do serializador unidirecional. Não a apresente como um novo método central.

Teste o serializador, não apenas o handler. Um handler pode retornar `None` enquanto um middleware o envolve em um objeto JSON de sucesso. Capture os bytes finais de saída (egress).

## Adicione um diferencial de SDK

SDKs frequentemente transformam objetos de rede em tipos convenientes da linguagem. Isso é útil, mas um objeto normalizado não pode provar o que foi recebido.

Para cada fixture de alto risco, capture:

1. Status bruto, cabeçalhos e corpo da resposta antes da decodificação do SDK.
2. Valor de retorno ou exceção normalizada pelo SDK.
3. A projeção semântica esperada para a era selecionada.
4. Campos elevados, sintetizados, removidos ou alterados pelo SDK.

O exemplo permite a remoção apenas pelo SDK de escrituração de rede conhecida como `resultType`, `_meta`, `ttlMs` e `cacheScope` ao comparar o payload da aplicação. Ele relata um `futureHint` descartado porque esse campo semântico desconhecido desapareceu.

Não presuma que toda diferença é um bug do SDK. O ponto é tornar a transformação visível. Decida se o seu componente é um endpoint de aplicação, que pode ignorar um campo aditivo, ou um intermediário transparente, que deve preservá-lo.

Execute o diferencial contra cada SDK e versão que você entrega. Se dois SDKs normalizam a mesma transcrição de forma diferente, a política de lançamento deve dizer qual comportamento é aceitável, em vez de escolher a saída mais conveniente depois do fato.

## Capture evidências do proxy

A maioria das falhas de MCP em produção ocorre através de mais de um processo. Registre três visões:

| Visão | Evidência mínima |
|---|---|
| Ingress | cabeçalhos da requisição, corpo JSON-RPC, content type, rota autenticada, hora de recebimento |
| Origin | cabeçalhos encaminhados e resumo (digest) do corpo, status de origem, cabeçalhos e corpo da resposta |
| Egress | status visível ao cliente, cabeçalhos, corpo e hora de envio |

O exemplo detecta duas transformações comuns:

- um erro JSON-RPC HTTP 400 ou 404 da origem se torna um 500 genérico do proxy
- o corpo JSON-RPC de egress difere do corpo de origem

Adicione asserções específicas da implantação para content type, `Accept`, compressão, SSE com escopo de requisição, cabeçalhos de cache e correlação de rastreamento (trace). Capture ambos os lados da terminação TLS quando a política permitir. Nunca registre credenciais apenas para provar o caminho.

## Redija antes que a evidência saia da memória

A redação (redaction) faz parte das operações de conformidade, não é um trabalho de limpeza posterior. Aplique-a antes da serialização, hashing, logs, artefatos de teste ou uploads de falha.

O exemplo converte os nomes de chaves para minúsculas (case-fold) e remove separadores antes de comparar, depois substitui recursivamente valores sob chaves como `Authorization`, `Cookie`, `Set-Cookie`, `X-Api-Key`, `accessToken`, `clientSecret`, `registrationAccessToken`, `token`, `password`, `secret` e `api_key`. A canonicalização e a lista de bloqueio (denylist) devem usar a mesma forma para que variantes em camelCase, com hífen, sublinhado e ponto não possam contornar a política umas das outras. Um coletor de produção deve adicionar política de argumentos específica do método, porque uma chave inofensiva como `query` ainda pode conter dados pessoais ou regulados.

Faça o hash do pacote de evidências redigido. Mantenha capturas brutas apenas em um sistema aprovado de curta duração quando uma investigação específica exigir. Um digest prova qual pacote redigido orientou a decisão; ele não revela o valor removido.

## Torne a saúde e o rollback parte do gate

A conformidade de protocolo é necessária, mas não suficiente para o lançamento. Um candidato em conformidade ainda pode dar timeout, vazar memória ou sobrecarregar uma dependência.

Defina uma janela de saúde antes do rollout:

- contagem mínima de amostras
- taxa máxima de erros
- percentil máximo de latência
- limites de saturação ou recursos
- duração da observação
- comparação com a linha de base admitida

Defina evidências de rollback antes do rollout também:

- versão anterior exata
- digest da evidência de admissão
- pins SHA-256 de artefato e descritor
- status atual no Registry
- resultado de saúde atual
- procedimento de restauração de rota
- um atestado sobre esses campos exatos de uma identidade confiável de controlador de lançamento

Exija que esse alvo de rollback esteja verificado e saudável antes da promoção, não apenas depois que o candidato falhar. Um lançamento bem-sucedido sem um caminho de recuperação utilizável não está pronto para produção.

Se um candidato falhar e o alvo de rollback carecer dessa evidência, retenha o tráfego em vez de adivinhar. “Reverter para o que quer que estivesse lá” não é um controle operacional.

Não reduza a prontidão a verificações de veracidade como uma versão não vazia, `healthy: "yes"` ou uma string de evidência arbitrária. O exemplo exige tipos exatos, um status ativo, três digests SHA-256, um assinante confiável e um atestado HMAC-SHA-256 válido sobre o payload completo de rollback. Sua chave de demonstração determinística é uma fixture não secreta. Injete uma chave protegida, resultado de verificação KMS ou verificador de atestado de chave pública na fronteira de lançamento em produção.

O gate de lançamento também recusa evidências vazias de transcrição, diferencial de SDK ou proxy. Cada fonte deve carregar digests de evidência válidos. Uma janela de saúde verde não pode preencher uma fronteira que nunca foi observada.

## Construa na prática

Execute o harness da biblioteca padrão:

```bash
cd phases/13-tools-and-protocols/31-mcp-conformance-versioning-and-operations
python3 code/main.py
npx tsx code/main.ts
```

A demonstração executa exatamente quinze transcrições golden e negativas, incluindo resultados de completion válidos e malformados, compara um resultado bruto com uma visão do SDK, inspeciona um proxy que colapsou um erro de origem, avalia a saúde, autentica a evidência de rollback e seleciona esse alvo.

Formato esperado:

```json
{
  "transcriptsPassed": 15,
  "transcriptsTotal": 15,
  "sdkDroppedFields": ["futureHint"],
  "proxyIssues": [
    "proxy collapsed a protocol error into HTTP 500",
    "proxy changed the origin JSON-RPC body"
  ],
  "releaseAction": "rollback",
  "evidenceDigest": "..."
}
```

Leia `code/main.py` nesta ordem:

1. `validate_request()` aplica regras de requisição e cabeçalho específicas da era.
2. `validate_result()` separa discriminadores legados ausentes, valores modernos válidos, extensões e valores desconhecidos.
3. `select_era()` implementa a política estrita e de fallback limitado.
4. `run_transcript()` avalia fixtures golden e negativas.
5. `compare_sdk_view()` expõe diferenças de normalização.
6. `inspect_proxy()` compara evidências de ingress, origin e egress.
7. `redact()` remove segredos óbvios antes do hashing das evidências.
8. `rollback_evidence_ready()` valida campos de pin exatos e o atestado confiável de lançamento.
9. `ReleaseGate.evaluate()` une evidências não vazias de conformidade, SDK, proxy, saúde e rollback.

## Use na prática

Execute o harness em quatro pontos:

1. Em cada mudança de implementação com um adaptador de teste em processo.
2. Contra os binários construídos de cliente e servidor sobre o transporte real.
3. Através do proxy ou gateway implantado em um ambiente de staging.
4. Durante o rollout canário com evidências ao vivo de saúde e rollback.

Mantenha os mesmos nomes de caso estáveis entre as camadas. `negative-header-body-mismatch` deve significar a mesma invariante em relatórios unitários, ponta a ponta, de proxy e canário. O digest da evidência diferirá porque a fronteira mudou; o requisito não deve.

Armazene esquemas de fixture no controle de versão. Armazene evidências de execução redigidas no seu sistema de lançamento. Armazene capturas brutas de curta duração apenas sob controles de acesso a incidentes.

## Laboratório interativo

### Lab A: prove a fronteira de era

A partir do diretório `code`, abra o Python:

```bash
cd phases/13-tools-and-protocols/31-mcp-conformance-versioning-and-operations/code
python3 -q
```

Execute:

```python
from main import *
validate_result({"tools": []}, "legacy")
validate_result({"tools": []}, "modern")
```

A chamada legada infere `complete`. A chamada moderna lança `ProtocolViolation`. Agora teste o fallback:

```python
select_era({"kind": "timeout"}, "fallback")
select_era(
    {"kind": "timeout"},
    "fallback",
    legacy_allowed=True,
    legacy_evidence={"kind": "initialize_success", "protocolVersion": LEGACY_VERSION},
)
select_era({"kind": "jsonrpc_error", "code": -32021}, "fallback")
```

O primeiro timeout falha fechado (fail-closed) porque silêncio não é evidência legada. A segunda chamada seleciona legado somente porque a configuração permite e um resultado válido de inicialização legada foi observado. O erro reconhecido de capacidade ausente prova o ramo moderno.

### Lab B: campo aditivo versus discriminador

```python
validate_result({"resultType": "complete", "tools": [], "futureHint": True}, "modern")
validate_result({"resultType": "future_mode", "tools": []}, "modern")
```

O primeiro resultado preserva `futureHint`. O segundo é rejeitado porque o discriminador de ciclo de vida é desconhecido.

### Lab C: inspecione uma transformação do SDK

```python
compare_sdk_view(
    {"resultType": "complete", "tools": [], "futureHint": {"mode": "new"}},
    {"tools": []},
)
```

Decida se seu componente pode ignorar `futureHint` ou se deve encaminhá-lo. Escreva essa escolha na política de lançamento. Não apague silenciosamente o diferencial.

### Lab D: repare o proxy

Modifique a troca da demonstração para que o egress preserve o status e o corpo de origem. Execute `python3 main.py` novamente. Os problemas do proxy devem desaparecer, mas o diferencial do SDK ainda bloqueia a promoção. Em seguida, inclua `futureHint` na visão do SDK e observe a ação mudar para `promote` quando toda fonte de evidência passar.

## Laboratório prático

Adicione transcrições SSE com escopo de requisição ao harness.

Requisitos:

- Capture status da resposta, content type, eventos SSE ordenados e término do stream.
- Prove que cada evento JSON-RPC tem um resultado ou erro válido específico da era.
- Adicione um caso negativo para um proxy que faz buffer do stream completo antes de encaminhar.
- Adicione um caso negativo para um evento SSE cujo id JSON-RPC difere da requisição.
- Redija os dados do evento antes de gravar evidências.
- Inclua duração do stream, latência do primeiro evento e contagem de eventos na janela de saúde.
- Faça o gate de lançamento escolher apenas um alvo de rollback com evidências quando o stream falhar.

Sucesso significa que o mesmo caso é executado diretamente e através do proxy, com um relatório que identifica a fronteira exata que mudou o comportamento.

## Artefato entregue

Esta lição entrega `outputs/skill-mcp-conformance-release-gate.md`. Use-o para transformar uma mudança de servidor, cliente, gateway ou SDK em uma matriz de conformidade versionada e decisão de lançamento. O artefato exige evidências brutas de rede, casos negativos, seleção explícita de era, diferenciais de SDK, prova de proxy, redação, limiares de saúde e evidências de rollback.

## Verifique

Execute a demonstração e a suíte determinística:

```bash
cd phases/13-tools-and-protocols/31-mcp-conformance-versioning-and-operations
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover -s code/tests -v
```

A verificação deve provar:

- toda transcrição golden e negativa incluída atinge seu resultado esperado
- requisições modernas exigem as chaves exatas de metadados com namespace
- nomes de cabeçalho HTTP são correspondidos sem distinção de maiúsculas/minúsculas e valores `Mcp-Name` codificados são decodificados exatamente
- incompatibilidade de cabeçalho e corpo retorna o código moderno de incompatibilidade
- versão da resposta, ID, exclusividade de result ou error, formato de erro e mapeamento HTTP são validados
- requisitos de payload específicos do método para tool-list, task e completion são aplicados
- todo `HeaderMismatch` observado exige uma resposta HTTP 400 JSON-RPC `-32020` real
- espaços em branco brutos em `Mcp-Name` são rejeitados enquanto espaços codificados exatamente com sentinela fazem round-trip
- um `resultType` ausente é válido apenas na era legada selecionada
- campos aditivos sobrevivem à validação bruta enquanto tipos de resultado desconhecidos falham
- tipos de resultado de extensão exigem sua capacidade anunciada
- erros modernos reconhecidos nunca causam fallback legado
- notificações não produzem resposta JSON-RPC
- remoção de escrituração do SDK e perda de campo semântico são distinguidas
- colapso de erro do proxy é detectado e credenciais são redigidas recursivamente em variantes camelCase e com separadores
- promoção exige evidências não vazias de transcrição, SDK, proxy e operacionais saudáveis
- promoção e rollback exigem um alvo de rollback autenticado, fixado (pinned), ativo e saudável

## Modos de falha em produção

| Falha | O que o teste fraco relata | O que o harness deve provar |
|---|---|---|
| SDK sintetiza um discriminador ausente | “tools/list passed” | O resultado moderno bruto não tinha `resultType` e é inválido |
| Cliente faz downgrade após `-32021` | “legacy retry worked” | Erro moderno reconhecido proíbe fallback |
| Tipo de resultado desconhecido tratado como completo | “response parsed” | Discriminador de ciclo de vida não anunciado é rejeitado |
| Proxy autoriza uma ferramenta e origem executa outra | “request reached server” | `Mcp-Name` é igual ao nome de roteamento do corpo em cada salto |
| Harness lança exceção antes de ler a resposta do servidor | “header mismatch test passed” | Resposta HTTP 400 e JSON-RPC `-32020` são capturadas e validadas |
| Proxy transforma 400 da origem em 500 genérico | “upstream error” | Status e corpos JSON-RPC de origem e egress são preservados |
| Middleware de notificação emite `{result: null}` | “handler returned none” | Corpo final de egress está vazio e não existe resposta JSON-RPC |
| SDK remove um campo aditivo | “typed objects match” | Visões bruta e normalizada mostram o campo exato descartado |
| Artefato de falha vaza um token bearer | “debug bundle uploaded” | Redação ocorreu antes do hashing, logging ou upload |
| Estilo de chave de credencial contorna a redação | “denylist contains api_key” | Variantes camelCase e com separadores compartilham uma forma canônica na denylist |
| Canário não tem amostras mas parece saudável | “zero errors” | Contagem mínima de amostras é aplicada |
| Rollback seleciona uma compilação desconhecida | “previous deployment restored” | Versão alvo, digest de admissão, pins, status e saúde estão presentes |

## Regra operacional

Teste os bytes que você envia, os bytes que cada intermediário encaminha, a semântica que cada SDK expõe e as evidências que a equipe de operações usará sob pressão. Compatibilidade é um ramo explícito. Rollback é uma ação de lançamento apoiada em evidências. Nenhum dos dois deve ser um efeito colateral acidental de um parser permissivo.

## Leitura adicional

- [MCP 2026-07-28 base protocol](https://modelcontextprotocol.io/specification/2026-07-28/basic)
- [MCP version negotiation](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning)
- [MCP Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)
- [Official MCP conformance project](https://github.com/modelcontextprotocol/conformance)
