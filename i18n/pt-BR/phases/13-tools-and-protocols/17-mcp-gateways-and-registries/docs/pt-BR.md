# Gateways MCP Stateless e Admissão em Registro

> Um gateway deve tornar cada rota explícita. O protocolo 2026-07-28 fornece limites de método, nome, versão, capacidade, identidade, cache e rastreamento sem uma sessão de transporte.

**Tipo:** Aprendizado
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13 · 15 (segurança), Fase 13 · 16 (autorização)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Agregar vários servidores MCP atrás de um único endpoint 2026-07-28 sem afinidade de sessão.
- Validar metadados por requisição e cabeçalhos de roteamento antes da política ou do encaminhamento.
- Mesclar ferramentas com namespaces estáveis, ordem determinística, pins de descritor, RBAC e cache privado.
- Tratar registros de Registry como evidência de descoberta que ainda exige política de admissão.
- Rotear corretamente SSE com escopo de requisição, `subscriptions/listen`, retentativas MRTR e chamadas da extensão Tasks.
- Isolar o suporte legado a handshake e sessão do caminho moderno.

## O problema

Conectar um cliente diretamente a um servidor é simples. Uma implantação maior precisa de uma resposta consistente para perguntas mais difíceis:

- Quais servidores são permitidos?
- Qual principal pode ver e chamar cada ferramenta?
- O que acontece quando dois backends expõem o mesmo nome?
- Como as alterações de descritor são revisadas?
- Onde os limites de taxa e eventos de auditoria são aplicados?
- Qualquer instância pode lidar com a próxima requisição?

Um gateway fica entre clientes e servidores MCP de backend. Ele apresenta um único endpoint MCP, aplica políticas transversais e encaminha requisições aprovadas.

Designs antigos de gateway frequentemente multiplexavam uma sessão de cliente em várias sessões de backend e reescreviam `Mcp-Session-Id`. Esse é um design de compatibilidade legado. O núcleo 2026-07-28 não tem sessões de protocolo.

## O conceito

### O caminho moderno de gateway

Para cada requisição:

1. Autentique o principal a partir da autorização do transporte.
2. Valide `MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name` e `params._meta`.
3. Autorize o principal, recurso, método, ferramenta e argumentos.
4. Aplique políticas de descritor, registro, taxa e dados.
5. Crie uma nova requisição autocontida para o backend selecionado.
6. Valide o resultado do backend e retorne um resultado do gateway.
7. Registre um evento de auditoria sem registrar segredos.

Nenhuma etapa precisa de uma sessão de protocolo oculta. O estado da aplicação ainda pode existir em bancos de dados, handles explícitos, Tasks ou estado MRTR protegido por integridade.

### A política em tempo de execução é a decisão primária do gateway

A admissão decide qual versão de backend pode entrar no gateway. Ela não autoriza uma chamada em tempo real. Para cada requisição, o gateway recalcula a política a partir do principal autenticado, emissor e recurso, tenant, método e nome correspondentes, argumentos normalizados, pin do descritor admitido, saúde atual do backend, interseção de capacidades, classificação de dados, estado de taxa e qualquer aprovação vinculada à ação.

Essa ordenação importa. Um registro de Registry pode permanecer ativo enquanto o papel de um usuário é revogado. Um descritor pode permanecer fixado (pinned) enquanto um argumento de destino cruza uma fronteira de tenant. Um backend pode permanecer aprovado enquanto uma política de incidente coloca chamadas que alteram estado em quarentena. A política em tempo de execução é, portanto, a decisão primária de permitir ou negar, tendo as evidências de Registry e descritor como entradas.

Não faça cache de uma decisão de permissão sob uma conexão ou um identificador de sessão removido. Se a política estiver indisponível, siga uma política de falha declarada por classe de operação. Um padrão seguro é falhar fechado (fail closed) para alterações de estado e leituras sensíveis, enquanto caminhos de leitura pública explicitamente aprovados podem usar uma última política conhecida de curta duração apenas quando seu modelo de risco permitir. Registre qual versão de política e caminho de falha tomou a decisão e, em seguida, valide o resultado do backend antes de retorná-lo.

### Um endpoint POST

O Streamable HTTP moderno envia cada mensagem JSON-RPC por meio de POST:

```text
POST /mcp
Authorization: Bearer <gateway-token>
MCP-Protocol-Version: 2026-07-28
Mcp-Method: tools/call
Mcp-Name: notes.search
Accept: application/json, text/event-stream
```

O gateway pode retornar JSON ou SSE com escopo de requisição para esse POST. GET e DELETE retornam 405 para requisições modernas. `Mcp-Session-Id` e `Last-Event-ID` não criam autoridade, afinidade ou comportamento de replay.

Os valores do cabeçalho e do corpo devem concordar. Rejeite incompatibilidades com `-32020` antes de procurar um backend. Isso permite que balanceadores de carga, gateways e limitadores de taxa roteiem sem analisar o corpo inteiro, preservando a integridade de ponta a ponta.

Valide em uma ordem exata: tipos JSON-RPC e de metadados, igualdade entre cabeçalho e corpo, e então suporte para a versão correspondente. Uma incompatibilidade retorna HTTP 400 com `-32020`. Se cabeçalho e corpo concordarem em uma versão não suportada, retorne HTTP 400 com `-32022` e `data` exatamente `{"supported":["2026-07-28"],"requested":"<actual>"}`. Um método desconhecido retorna HTTP 404 com `-32601`.

`ProtocolError` carrega `data` opcional, e o gateway o serializa no objeto de erro JSON-RPC. Uma notificação não tem `id`, portanto nunca recebe um sucesso ou erro JSON-RPC. Uma notificação HTTP aceita retorna 202 com corpo vazio.

### Implemente descoberta em todas as camadas

O gateway implementa `server/discover` para clientes. Ele também descobre cada backend para conhecer versões de protocolo, capacidades e extensões.

Exemplo de resultado do gateway:

```json
{
  "resultType": "complete",
  "supportedVersions": ["2026-07-28"],
  "capabilities": {
    "tools": {"listChanged": true}
  },
  "ttlMs": 30000,
  "cacheScope": "private",
  "_meta": {
    "io.modelcontextprotocol/serverInfo": {
      "name": "enterprise-gateway",
      "version": "2.0.0"
    }
  }
}
```

Anuncie apenas a interseção de capacidades que o gateway consegue honrar de ponta a ponta. Um recurso de backend não é automaticamente seguro para exposição. Um recurso de gateway sem caminho de backend não é útil para anunciar.

`serverInfo` é dado autodeclarado de exibição e diagnóstico. Não o use como prova de registro ou publicador.

### Capacidades de cliente por requisição

Toda requisição encaminhada precisa de um envelope `_meta` atual:

```json
{
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientCapabilities": {},
  "io.modelcontextprotocol/clientInfo": {
    "name": "enterprise-gateway",
    "version": "1.0.0"
  }
}
```

Não copie cegamente as capacidades do cliente externo para um backend. O gateway é o cliente do backend. Anuncie apenas recursos que o gateway mediará corretamente.

### Namespacing determinístico

Mescle ferramentas de backend sob nomes públicos estáveis:

```text
notes.search
notes.create
issues.list
issues.open
```

Mantenha um mapeamento do nome público para o backend e o nome original da ferramenta. Nunca escolha a primeira ou a última colisão. Um nome público faz parte do contrato de aprovação e auditoria, portanto alterá-lo é uma migração.

`tools/list` deve ser determinístico. Quando a visibilidade diferir por principal, retorne `cacheScope: private`. Um `ttlMs` limitado reduz a carga de descoberta do backend sem permitir que uma lista específica de usuário vaze entre contextos de autorização.

Todo descritor de ferramenta exposto inclui um nome estável, descrição e `inputSchema` com raiz de objeto. O namespacing não pode remover campos obrigatórios do descritor. O resultado completo da lista também inclui `resultType`, metadados de identidade do servidor e dicas de cache.

### Fixe descritores aprovados

No momento da admissão, canonicalize o descritor completo e armazene seu digest sob o nome público qualificado. No momento da listagem e da chamada, compare o descritor ao vivo com o digest aprovado.

Se ele mudar:

- Remova-o de `tools/list`.
- Rejeite chamadas diretas.
- Emita um evento de auditoria.
- Exija reaprovação de política ou humana antes de atualizar o pin.

Um gateway é um ponto central útil de aplicação, mas não transforma um descritor visto pela primeira vez em um descritor seguro. A revisão inicial continua necessária.

### Registries ajudam a descobrir, não a decidir

Um `server.json` de Registry fornece metadados de publicação. Um registro apoiado por pacote pode ter esta aparência:

```json
{
  "$schema": "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
  "name": "com.example/notes",
  "description": "Example notes MCP server.",
  "version": "1.0.0",
  "packages": [
    {
      "registryType": "npm",
      "identifier": "@example/notes-mcp",
      "version": "1.0.0",
      "transport": {"type": "stdio"}
    }
  ]
}
```

Metadados de publicação não carregam a decisão de segurança do gateway. Mantenha evidências de publicador verificado e proveniência em um estado de admissão separado:

```json
{
  "registryName": "com.example/notes",
  "registryVersion": "1.0.0",
  "publisher": {"namespace": "com.example", "status": "verified"},
  "provenance": {
    "source": "registry.modelcontextprotocol.io",
    "recordId": "com.example/notes@1.0.0"
  },
  "admission": {"status": "approved", "reviewedBy": "gateway-policy"}
}
```

O gateway verifica o formato do `server.json` e o une a esse estado externo. O gateway ainda precisa de uma política de admissão.

Para cada backend admitido, registre:

- Identificador exato de registro e registro (record).
- Evidência verificada de namespace ou domínio do publicador.
- Transporte e endpoint permitidos.
- Versão fixada ou política de atualização aprovada.
- Digest de artefato ou descritor.
- Emissor e recurso de autorização.
- Revisor, horário de aprovação e expiração.

Não aceite um servidor porque seu nome de exibição lembra um produto conhecido. Não trate a presença no registry como uma revisão de segurança operacional. Servidores privados podem ser admitidos por meio do mesmo esquema de evidências mesmo quando nunca aparecem em um registry público.

Esta lição implementa a costura do gateway: unir evidências de publicação à admissão local antes que um backend se torne roteável. A [Lição 30: Cadeia de Suprimentos, Admissão, Desvio e Rollback no Registro MCP](../../30-mcp-registry-supply-chain-and-drift/docs/pt-BR.md) constrói o plano de controle completo para prova exata de namespace, proveniência de artefatos, pins imutáveis, desvio de descritor ao vivo, reconciliação de status de Registry, um livro-razão de admissão à prova de adulteração e rollback apoiado por evidências. Mantenha esse estado da cadeia de suprimentos separado da decisão em tempo de execução por requisição acima.

### Mediação de credenciais

O gateway autentica seus chamadores e autentica-se separadamente nos backends. Credenciais de backend nunca vão para o cliente.

Mantenha essas vinculações explícitas:

```text
outer principal -> gateway role and policy
backend issuer + resource -> backend registration and token
```

Nunca passe o token externo do gateway para um backend. Nunca reutilize um token de backend em um emissor ou recurso diferente. Se uma ferramenta agir em nome de um usuário final, preserve essa delegação com um modelo projetado de troca ou claims em vez de personificar o usuário com uma credencial de serviço compartilhada.

### Limites de taxa sem sessões

Indexe limites por principal autenticado, emissor, recurso, ferramenta pública, classe de custo e janela de tempo. Um id de sessão está ausente e seria fácil de rotacionar mesmo se existisse.

Aplique validação barata antes de consumir trabalho caro. Decida se chamadas rejeitadas contam contra limites de abuso, cotas de negócio ou ambos.

### Audite a cadeia de decisão

Registre o suficiente para reconstruir uma chamada:

- Identificadores de requisição e rastreamento.
- Principal autenticado e emissor.
- Ferramenta pública e rota de backend.
- Versão do pin de descritor.
- Decisão de política e motivo.
- Latência e classe de resultado.
- Rodada MRTR ou identificador de tarefa quando aplicável.

Oculte bearer tokens, códigos de autorização, refresh tokens, segredos brutos e argumentos sensíveis desnecessários.

### SSE com escopo de requisição

Um POST normal pode retornar SSE com escopo de requisição quando o trabalho transmite em streaming durante aquela única requisição. Fechar o fluxo de resposta cancela essa requisição HTTP moderna em voo.

Não crie um fluxo GET separado e não prometa replay por Last-Event-ID. Essas são suposições de transporte mais antigas.

### Notificações de mudança de longa duração

Para notificações de mudança de lista e recurso, um cliente atual envia `subscriptions/listen` via POST e recebe uma resposta SSE. Os filtros de notificação usam os campos planos exatos `toolsListChanged`, `promptsListChanged`, `resourcesListChanged` e `resourceSubscriptions`:

```json
{
  "jsonrpc": "2.0",
  "id": "listen-tools",
  "method": "subscriptions/listen",
  "params": {
    "notifications": {
      "toolsListChanged": true
    },
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {}
    }
  }
}
```

O primeiro evento reconhece o subconjunto suportado. Seu identificador de assinatura é o id JSON-RPC da requisição que abriu o fluxo:

```json
{
  "jsonrpc": "2.0",
  "method": "notifications/subscriptions/acknowledged",
  "params": {
    "_meta": {
      "io.modelcontextprotocol/subscriptionId": "listen-tools"
    },
    "notifications": {
      "toolsListChanged": true
    }
  }
}
```

O gateway então encaminha apenas os tipos de mudança reconhecidos. Toda notificação nesse fluxo carrega o mesmo `io.modelcontextprotocol/subscriptionId` em `params._meta`. Não há replay automático nem re-escuta automática. Ao reconectar, o cliente reabre a assinatura e atualiza as listas das quais depende. Um fechamento gracioso iniciado pelo servidor retorna um resultado completo final marcado com o mesmo id de assinatura.

O caminho moderno substitui `resources/subscribe`, `resources/unsubscribe` e streaming GET autônomo não solicitado. Mantenha-os apenas em um caminho mais antigo restrito por versão.

### MRTR através de um gateway

Quando um backend retorna `resultType: input_required`, o gateway pode encaminhar esse resultado apenas se o cliente externo suportar a requisição de entrada necessária. Preserve `requestState` byte a byte, a menos que o gateway encerre deliberadamente e reemita a interação.

O cliente tenta novamente a ferramenta pública original com um novo id JSON-RPC e `inputResponses`. O gateway reautoriza a retentativa, verifica a mesma rota pública e então encaminha uma nova requisição de backend. Ele não deve presumir que uma rodada anterior concedeu aprovação ilimitada.

### Roteamento da extensão Tasks

Tasks são uma extensão oficial identificada por `io.modelcontextprotocol/tasks`. Elas não são uma substituição de sessão do núcleo.

O cliente declara a extensão dentro das capacidades do cliente por requisição, e o gateway a anuncia na descoberta apenas quando consegue preservar o ciclo de vida de ponta a ponta. Para uma chamada `tools/call` suportada, apenas o backend decide se retorna o resultado comum ou `resultType: task`. Um resultado de tarefa carrega `taskId`, `status`, timestamps, `ttlMs` e um `pollIntervalMs` opcional diretamente no resultado. A tarefa já deve estar legível de forma durável antes que esse resultado seja enviado.

O gateway registra o principal autenticado e a rota de backend para o identificador opaco da tarefa. Chamadas subsequentes `tasks/get`, `tasks/update` e `tasks/cancel` usam `params.taskId` como `Mcp-Name`, o que fornece aos intermediários uma chave de roteamento. `tasks/get` retorna `resultType: complete` com o estado atual da tarefa e embute o resultado final ou erro de protocolo em um estado terminal. `tasks/update` envia `inputResponses` indexados para entrada pendente da tarefa e retorna um reconhecimento completo vazio. `tasks/cancel` é uma intenção cooperativa com um reconhecimento completo vazio, não uma garantia de que o trabalho pare.

Não implemente novos métodos `tasks/list` ou `tasks/result`. Eles pertencem ao modelo experimental mais antigo. Uma tarefa que precisa de entrada expõe requisições incorporadas completas por meio de `tasks/get`; o cliente as responde por meio de `tasks/update`, não tentando novamente a chamada de ferramenta original. O cliente ainda faz polling no intervalo sugerido; a criação de tarefas permanece direcionada pelo servidor.

O estado durável de rota de tarefa é dado de aplicação indexado pelo handle da tarefa, não uma sessão de protocolo.

### Limite de compatibilidade

Se o gateway precisar atender a um cliente ou backend mais antigo:

- Detecte a era explicitamente.
- Mantenha inicialização, sessões de transporte, fluxos GET, assinaturas de recursos e vocabulário antigo de tarefas dentro de um adaptador legado.
- Nunca vaze um id de sessão legado para o roteamento ou autorização modernos.
- Prefira uma sonda de descoberta limitada e uma política de fallback explícita em vez de downgrade silencioso.

```figure
t3-gateway-funnel
```

## Construa na prática

`code/main.py` implementa um gateway de protocolo em processo e dois servidores de backend. Cada backend recebe uma nova requisição do protocolo atual. O gateway fornece descoberta, `tools/list` determinístico filtrado por usuário, roteamento com namespace, `server.json` de Registry mais estado externo de admissão, pins de descritor, RBAC, limites de taxa indexados por principal, decisões de auditoria e um reconhecimento SSE modelado de `subscriptions/listen`.

O modelo recebe corpos de requisição já analisados, cabeçalhos de roteamento e uma identidade bearer autenticada. Ele não é um adaptador HTTP completo e não analisa `Content-Type` nem o contrato completo de `Accept`. Conecte-o ao adaptador Streamable HTTP da Lição 09, que exige `Content-Type: application/json` e um valor `Accept` contendo tanto `application/json` quanto `text/event-stream`.

Execute-o:

```bash
cd phases/13-tools-and-protocols/17-mcp-gateways-and-registries
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

A demonstração imprime o id da requisição externa e o novo id da requisição de backend para que o salto stateless fique visível.

## Use na prática

Substitua os objetos de backend em processo por clientes reais do protocolo atual. Mantenha as mesmas costuras:

- Registro de admissão antes da conexão.
- Descoberta de backend antes da exposição de capacidades.
- Nome público qualificado antes da autorização.
- Pin de descritor antes da listagem ou chamada.
- Novos metadados por requisição antes do encaminhamento.
- Validação de resultado antes do retorno.

## Entregue

Esta lição entrega `outputs/skill-gateway-bootstrap.md`. Ele produz um design moderno de gateway cobrindo ingresso, descoberta, admissão, namespaces, autorização, cache, streaming, assinaturas, MRTR, Tasks, observabilidade e isolamento legado.

## Exercícios

1. Adicione contexto de rastreamento (trace context) aos metadados da requisição externa e encaminhada e registre a correlação no evento de auditoria.
2. Adicione um backend com suporte a Tasks e roteie `tasks/get` pelo id da tarefa em `Mcp-Name`.
3. Altere um descritor de backend e prove que tanto a descoberta quanto a chamada direta são bloqueadas.
4. Adicione uma capacidade de servidor específica por principal e explique por que a descoberta deve permanecer em cache privado.
5. Escreva uma interface de adaptador legado sem adicionar nenhum estado legado à classe moderna `Gateway`.

## Termos-chave

| Termo | Significado |
|-------|-------------|
| Gateway MCP | Servidor de política e roteamento entre clientes e servidores MCP de backend |
| Registro de admissão | Evidência e decisão de política que permite a entrada de um backend no gateway |
| Nome de ferramenta qualificado | Rota pública estável como `notes.search` |
| Pin de descritor | Digest aprovado verificado durante descoberta e despacho |
| Escopo de cache privado | Resultado em cache restrito a um contexto de autorização |
| SSE com escopo de requisição | Resposta em streaming anexada a uma única requisição POST |
| `subscriptions/listen` | Fluxo SSE aberto pelo cliente para notificações selecionadas de mudança de longa duração |
| Rota de tarefa | Mapeamento de aplicação de um id de tarefa opaco para seu backend |
| Adaptador legado | Limite explícito restrito por versão para comportamento antigo de handshake e sessão |

## Leitura complementar

- [Transporte Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)
- [Descoberta de servidor](https://modelcontextprotocol.io/specification/2026-07-28/server/discover)
- [Requisitos oficiais de server.json do Registry](https://github.com/modelcontextprotocol/registry/blob/main/docs/reference/server-json/official-registry-requirements.md)
- [Extensão MCP Tasks](https://tasks.extensions.modelcontextprotocol.io/specification/draft/tasks)
