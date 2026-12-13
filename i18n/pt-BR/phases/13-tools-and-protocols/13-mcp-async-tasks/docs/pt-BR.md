# Extensão Tasks do MCP: Trabalho Durável sobre um Núcleo Stateless

> MCP stateless não significa que toda operação precisa terminar em uma única requisição. A extensão oficial Tasks dá ao trabalho de longa duração uma alça durável explícita. Um servidor pode retornar essa alça a partir de `tools/call`, qualquer instância pode responder `tasks/get` e a entrada do cliente chega por meio de `tasks/update` sem ressuscitar sessões de protocolo.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13 · 09 (transportes), Fase 13 · 11 (MRTR stateless), Fase 13 · 12 (elicitation)
**Tempo:** ~90 minutos

## Objetivos de aprendizagem

- Distinguir transporte de protocolo stateless de estado durável de tarefa da aplicação.
- Negociar a extensão `io.modelcontextprotocol/tasks` nas capacidades por requisição e em `server/discover`.
- Retornar um `CreateTaskResult` direcionado pelo servidor com `resultType: "task"` somente após criação durável.
- Fazer polling com `tasks/get`, atender entrada de tarefa com `tasks/update` e solicitar cancelamento cooperativo com `tasks/cancel`.
- Remover as premissas antigas de `tasks/status`, `tasks/result` e `tasks/list`.
- Assinar notificações opcionais de tarefa por meio de `subscriptions/listen` em um stream SSE de resposta POST.
- Modelar corretamente expiração de tarefa, recuperação após reinício, deduplicação de chaves de entrada e erros de execução.

## Por que Tasks são uma extensão

Tasks apareceram primeiro como um recurso experimental do núcleo em `2025-11-25`. O redesenho de julho de 2026 as move para a extensão oficial `io.modelcontextprotocol/tasks` para que clientes e servidores possam optar pelo ciclo de vida extra sem expandir o protocolo central para todos.

A especificação da extensão permanece como superfície em rascunho, embora seja a casa oficial atual para Tasks. Fixe a versão da extensão suportada pelo seu SDK, execute cenários de conformidade e isole adaptadores de fio do seu domínio de worker e armazenamento.

Use uma tarefa quando a operação tiver uma ou mais destas propriedades:

- Ela pode ultrapassar o timeout comum de uma requisição.
- Uma fila de workers ou sistema externo de jobs já é dono da execução.
- O cliente precisa se recuperar após seu próprio reinício.
- A operação pausa para entrada do usuário ou do modelo durante a execução.
- Cancelamento e recuperação durável de resultado são requisitos do produto.

Não crie uma tarefa para uma consulta determinística barata. Uma alça, persistência, polling, expiração e cancelamento são complexidade real.

## Núcleo stateless, aplicação stateful

O MCP `2026-07-28` remove `initialize`, `notifications/initialized`, sessões de protocolo e `Mcp-Session-Id`. Isso não proíbe produtos com estado.

Um id de tarefa é estado explícito de aplicação:

- O servidor o persiste antes de retorná-lo.
- O cliente pode armazená-lo e fazer polling novamente após um reinício.
- O id pode rotear para qualquer réplica apoiada pelo mesmo armazenamento durável.
- A autorização é verificada em todo método de tarefa.
- Expiração e exclusão são definidas por campos da tarefa, não por um tempo de vida do transporte.

Isso é operacionalmente diferente de estado oculto anexado a uma conexão.

Mantenha quatro tempos de vida separados:

| Estado | Tempo de vida | Onde pertence |
|---|---|---|
| Metadados de protocolo | Uma requisição | `params._meta`, validados novamente em cada chamada |
| Trabalho de transporte | Uma requisição stdio ou resposta HTTP | Coordenador em voo com prazo limitado |
| Continuação MRTR | Uma sequência de nova tentativa | `requestState` protegido por integridade, mais controles de replay quando necessário |
| Tarefa durável | Entre requisições, réplicas, reinícios e reconexões | Armazenamento compartilhado da aplicação indexado por um `taskId` autorizado |

Mover um registro de tarefa para a memória do processo não torna o MCP stateful. Torna a aplicação não confiável. O protocolo continua stateless, mas um `tasks/get` posterior roteado para outra réplica não consegue recuperar o registro. Persista antes de retornar a alça, depois faça todo método de tarefa resolver o mesmo registro compartilhado sob verificações de tenant e principal.

## Negociação de capacidades

O cliente anuncia suporte em toda requisição elegível:

```json
{
  "_meta": {
    "io.modelcontextprotocol/protocolVersion": "2026-07-28",
    "io.modelcontextprotocol/clientCapabilities": {
      "extensions": {
        "io.modelcontextprotocol/tasks": {}
      }
    },
    "io.modelcontextprotocol/clientInfo": {
      "name": "lesson-client",
      "version": "1.0.0"
    }
  }
}
```

O servidor retorna `supportedVersions` exato, capacidades, `ttlMs` e `cacheScope` de `server/discover`, com a mesma extensão sob capacidades. Como ele anuncia ferramentas, ele também implementa o método obrigatório `tools/list`. Esse resultado retorna um descritor determinístico `generate_report`, `inputSchema` de objeto válido, `resultType: "complete"`, metadados de identidade do servidor e dicas públicas de cache.

Um método de tarefa de um cliente que não declarou a extensão retorna `-32021`, Missing Required Client Capability, com `data.requiredCapabilities` definido como `{"extensions":{"io.modelcontextprotocol/tasks":{}}}`. Uma string de protocolo não suportada retorna `-32022` com dados exatos `supported` e `requested`; uma versão ausente ou não string retorna `-32602`.

Um envelope sem `id` JSON-RPC é uma notificação. O receptor pode processá-la, mas não emite resultado ou erro JSON-RPC. Um adaptador Streamable HTTP retorna `202 Accepted` sem corpo para uma notificação aceita.

Atualmente, apenas `tools/call` suporta execução aumentada por tarefa. Projete sua abstração interna para que tipos futuros de requisição não exijam reescrever o armazenamento.

## Criação de tarefa direcionada pelo servidor

A antiga flag do cliente `params._meta.task.required` se foi. O cliente declara suporte à extensão, depois o servidor decide se um `tools/call` específico se torna uma tarefa.

Requisição:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "generate_report",
    "arguments": {"size": "large"},
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {
        "extensions": {
          "io.modelcontextprotocol/tasks": {}
        }
      }
    }
  }
}
```

Resposta:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "resultType": "task",
    "taskId": "tsk_786512e29e0d",
    "status": "working",
    "statusMessage": "Preparing report outline.",
    "createdAt": "2026-08-21T10:30:00Z",
    "lastUpdatedAt": "2026-08-21T10:30:00Z",
    "ttlMs": 900000,
    "pollIntervalMs": 1000
  }
}
```

O servidor não deve retornar essa alça até que um `tasks/get` para o id consiga resolver. Em um armazenamento eventualmente consistente, aguarde a visibilidade de leitura antes de responder. Caso contrário, um cliente pode receber um id aparentemente válido e imediatamente obter "not found".

Uma resposta de tarefa é não solicitada no sentido de que o cliente não pede modo tarefa. Ela não é não negociada: a requisição atual ainda precisa anunciar a extensão.

## O formato da tarefa

Toda tarefa carrega:

- `taskId`: identificador estável gerado pelo servidor;
- `status`: `working`, `input_required`, `completed`, `cancelled` ou `failed`;
- `createdAt` e `lastUpdatedAt`: timestamps ISO 8601;
- `ttlMs`: duração de expiração a partir da criação, ou `null` para sem limite anunciado;
- `pollIntervalMs` opcional: cadência mínima atual de polling sugerida pelo servidor;
- `statusMessage` opcional: contexto voltado ao usuário ou ao modelo.

Campos específicos de status aparecem apenas quando relevantes:

- `input_required` inclui `inputRequests`.
- `completed` inclui o formato `result` da requisição original.
- `failed` inclui um objeto `error` JSON-RPC.

O cliente deve honrar `pollIntervalMs`. Um servidor pode limitar a taxa de polling mais agressivo e pode alterar o intervalo ao longo do tempo de vida da tarefa.

## Polling com `tasks/get`

O cliente pede um snapshot atual:

```http
POST /mcp HTTP/1.1
Content-Type: application/json
MCP-Protocol-Version: 2026-07-28
Mcp-Method: tasks/get
Mcp-Name: tsk_786512e29e0d
```

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tasks/get",
  "params": {
    "taskId": "tsk_786512e29e0d",
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {
        "extensions": {
          "io.modelcontextprotocol/tasks": {}
        }
      }
    }
  }
}
```

O próprio `tasks/get` foi concluído, então seu resultado sempre tem `resultType: "complete"`. A tarefa aninhada ainda pode ter `status: "working"` ou `status: "input_required"`.

Essa distinção evita um bug comum de parser:

```text
result.resultType = complete    means the tasks/get RPC finished
result.status = working        means the represented job is still running
```

Não existe chamada `tasks/result`. Quando a tarefa conclui, a próxima resposta de `tasks/get` embute o `CallToolResult` original sob `result`:

```json
{
  "resultType": "complete",
  "taskId": "tsk_786512e29e0d",
  "status": "completed",
  "createdAt": "2026-08-21T10:30:00Z",
  "lastUpdatedAt": "2026-08-21T10:34:12Z",
  "ttlMs": 900000,
  "result": {
    "resultType": "complete",
    "content": [
      {"type": "text", "text": "Generated large report with approved outline."}
    ],
    "structuredContent": {"size": "large", "approved": true},
    "isError": false,
    "_meta": {
      "io.modelcontextprotocol/serverInfo": {
        "name": "tasks-demo",
        "version": "1.0.0"
      }
    }
  },
  "_meta": {
    "io.modelcontextprotocol/serverInfo": {
      "name": "tasks-demo",
      "version": "1.0.0"
    }
  }
}
```

O `resultType` externo diz que o RPC `tasks/get` foi concluído. O `result.resultType` aninhado diz que a chamada de ferramenta original foi concluída. Esse discriminador aninhado é obrigatório. O `CallToolResult` aninhado TAMBÉM DEVE carregar seu próprio `io.modelcontextprotocol/serverInfo`; esta lição o inclui em vez de armazenar um payload sem tipo.

Não existe `tasks/list`. Servidores sem sessão não podem inferir com segurança quais tarefas pertencem a uma lista com escopo de conexão. Aplicações que precisam de histórico devem expor uma ferramenta de domínio autorizada com filtros explícitos e regras de propriedade.

## Entrada durante a execução da tarefa

Entrada de tarefa e MRTR do núcleo parecem semelhantes, mas usam continuações diferentes.

### Entrada necessária antes da criação da tarefa

Retorne `resultType: "input_required"` do núcleo a partir do `tools/call` original. O cliente atende e tenta novamente essa chamada original. Só crie a tarefa depois que essas rodadas síncronas de MRTR terminarem.

### Entrada necessária após a criação da tarefa

Defina a tarefa como `input_required`. `tasks/get` expõe os `inputRequests` pendentes, e o cliente envia respostas por meio de `tasks/update`. O cliente não tenta novamente o `tools/call` original.

Snapshot:

```json
{
  "resultType": "complete",
  "taskId": "tsk_786512e29e0d",
  "status": "input_required",
  "createdAt": "2026-08-21T10:30:00Z",
  "lastUpdatedAt": "2026-08-21T10:31:00Z",
  "ttlMs": 900000,
  "inputRequests": {
    "approve_outline": {
      "method": "elicitation/create",
      "params": {
        "mode": "form",
        "message": "Approve the generated report outline?",
        "requestedSchema": {
          "type": "object",
          "properties": {"approved": {"type": "boolean"}},
          "required": ["approved"]
        }
      }
    }
  }
}
```

Atualização:

```http
POST /mcp HTTP/1.1
Content-Type: application/json
MCP-Protocol-Version: 2026-07-28
Mcp-Method: tasks/update
Mcp-Name: tsk_786512e29e0d
```

```json
{
  "jsonrpc": "2.0",
  "id": 4,
  "method": "tasks/update",
  "params": {
    "taskId": "tsk_786512e29e0d",
    "inputResponses": {
      "approve_outline": {
        "action": "accept",
        "content": {"approved": true}
      }
    },
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {
        "extensions": {
          "io.modelcontextprotocol/tasks": {}
        }
      }
    }
  }
}
```

A resposta de sucesso é um reconhecimento vazio mais `resultType: "complete"`. A mudança de estado pode ser eventualmente consistente, então o cliente continua fazendo polling ou escutando.

Cada chave de `inputRequests` precisa ser única por todo o tempo de vida da tarefa. Snapshots repetidos de `tasks/get` podem mostrar a mesma chave pendente; clientes deduplicam a UI e servidores ignoram respostas para chaves desconhecidas, substituídas ou já atendidas. Uma atualização parcial pode deixar a tarefa em `input_required` até que todas as chaves obrigatórias sejam respondidas.

## Cancelamento é cooperativo

`tasks/cancel` sinaliza intenção e retorna um reconhecimento completo vazio. Esse reconhecimento não garante que o worker parou. O trabalho pode terminar primeiro, ignorar o cancelamento ou fazer transição depois.

```http
POST /mcp HTTP/1.1
Content-Type: application/json
MCP-Protocol-Version: 2026-07-28
Mcp-Method: tasks/cancel
Mcp-Name: tsk_786512e29e0d
```

```json
{
  "jsonrpc": "2.0",
  "id": 5,
  "method": "tasks/cancel",
  "params": {
    "taskId": "tsk_786512e29e0d",
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {
        "extensions": {
          "io.modelcontextprotocol/tasks": {}
        }
      }
    }
  }
}
```

Para todos os três métodos de tarefa, `Mcp-Name` espelha `params.taskId`. Ele não repete o nome do método JSON-RPC. `code/main.py` centraliza essa regra em `make_http_request`.

O worker da lição honra o cancelamento imediatamente, tornando chamadas repetidas idempotentes. Um cliente em produção ainda precisa tratar o cancelamento como cooperativo em vez de inferir um status final da tarefa a partir do reconhecimento.

Não use `notifications/cancelled` para cancelar uma tarefa. Essa notificação pertence ao cancelamento de requisição, não a Tasks duráveis.

A distinção importa na fronteira de roteamento. O cancelamento de requisição tem como alvo uma operação JSON-RPC em voo ou sua resposta HTTP com escopo de requisição. Se `tools/call` já retornou `resultType: "task"`, essa requisição está completa e fechar seu transporte não consegue nomear ou parar o job durável. `tasks/cancel` é um novo RPC autorizado. Ele carrega `params.taskId`, espelha esse id em `Mcp-Name`, resolve o backend dono da tarefa, registra a intenção cooperativa de cancelamento e retorna um reconhecimento sem afirmar que o worker parou.

Um gateway precisa, portanto, manter coordenadores de requisição e rotas de tarefa em tabelas diferentes. A tabela de requisições pode desaparecer quando a resposta termina. A rota de tarefa precisa sobreviver até o estado terminal e a expiração de retenção. [Lição 29: Confiabilidade, Cancelamento e Controle de Fluxo MCP](../../29-mcp-reliability-cancellation-and-flow-control/docs/en.md) constrói as regras de corrida, timeout, idempotência, contrapressão e retentativa para ambos os caminhos.

## Notificações opcionais

Polling é a linha de base. Um cliente que deseja atualizações por push envia `subscriptions/listen` com ids de tarefa. Para Streamable HTTP, isso é um POST cuja resposta é um stream SSE com escopo de requisição. Não há stream de eventos GET autônomo nem sessão de protocolo para manter viva.

O servidor reconhece os ids aceitos com `notifications/subscriptions/acknowledged` e pode então enviar snapshots completos por meio de `notifications/tasks`. O reconhecimento e toda notificação de tarefa carregam `io.modelcontextprotocol/subscriptionId` em `_meta`, igual ao id da requisição `subscriptions/listen`. Cada notificação de tarefa é, fora isso, equivalente ao que `tasks/get` retornaria naquele momento.

Clientes ainda precisam declarar a extensão Tasks. Eles devem reconectar e retomar a partir de ids duráveis de tarefa em vez de depender de replay de eventos ou `Last-Event-ID`.

## Semântica de falhas

Use as duas camadas de erro corretamente.

### Erro de protocolo

Parâmetros inválidos de método ou um id de tarefa desconhecido retornam um erro JSON-RPC, comumente `-32602`. Suporte ausente à extensão retorna `-32021` com o objeto de capacidade exigido.

### Resultado da execução da tarefa

- Um resultado normal de ferramenta com `isError: true` ainda é uma tarefa `completed` porque a chamada de ferramenta produziu seu resultado definido.
- Um erro JSON-RPC durante a execução adiada torna a tarefa `failed` e armazena esse erro JSON-RPC sob `error`.
- Recusa do usuário pode produzir `cancelled`, um resultado completo de recusa ou outro resultado seguro específico do domínio. Documente a escolha.

## Durabilidade, expiração e propriedade

Persista pelo menos o id da tarefa, status, timestamps, ttl, intervalo de polling, propriedade da operação original, resultado ou erro, requisições de entrada pendentes e todas as chaves de entrada emitidas.

A chave de armazenamento precisa incluir ou resolver um tenant e principal autoritativos. Conhecer um id de tarefa não deve conceder acesso. Verifique a propriedade em cada `tasks/get`, `tasks/update`, `tasks/cancel` e assinatura.

`ttlMs` é medido a partir da criação e pode mudar. Um cliente pode tratá-lo como um limite de segurança quando uma tarefa parou de produzir atualizações observáveis. Um servidor pode falhar e posteriormente excluir uma tarefa expirada. Não o descreva como uma promessa de reter um resultado concluído por tantos milissegundos após a conclusão.

Use escritas atômicas ou transações. A lição escreve um arquivo temporário e o renomeia atomicamente. Um serviço com múltiplas réplicas deve usar um armazenamento durável compartilhado e um lease de worker ou controle de concorrência equivalente.

```figure
tp-task-lifecycle
```

## Construa na prática

`code/main.py` implementa um serviço determinístico de tarefas:

- `server/discover` retorna `supportedVersions`, dicas de cache e a extensão Tasks.
- `tools/list` retorna um descritor determinístico e cacheável `generate_report` com um schema de entrada válido.
- `tools/call` cria e persiste a tarefa antes de retornar `resultType: "task"`.
- Uma nova instância do serviço recarrega a mesma tarefa, demonstrando recuperação após reinício.
- `tasks/get` retorna snapshots completos da tarefa.
- O worker passa de `working` para `input_required`.
- `tasks/update` aceita uma resposta de formulário e retorna um reconhecimento completo vazio.
- O worker armazena um `CallToolResult` aninhado com seu próprio `resultType` e identidade do servidor, depois faz transição para `completed`.
- `tasks/cancel` é idempotente nesta implementação.
- O construtor HTTP define `Mcp-Name` como `params.taskId` para `tasks/get`, `tasks/update` e `tasks/cancel`.
- Helpers de notificação usam `notifications/subscriptions/acknowledged` e `notifications/tasks`, ambos marcados com o id da requisição de escuta.
- Notificações sem id não produzem resposta JSON-RPC.

O worker avança explicitamente em vez de dormir em uma thread em segundo plano. Isso torna cada transição de estado determinística e mantém o exemplo de protocolo separado da mecânica de filas.

## Use na prática

A partir da raiz do repositório:

```bash
cd phases/13-tools-and-protocols/13-mcp-async-tasks/code
python3 main.py
npx tsx main.ts
python3 -m unittest discover tests -v
```

Sequência de resultados esperada:

```text
id=0 resultType=complete status=ack
id=1 resultType=task status=working
id=2 resultType=complete status=working
id=3 resultType=complete status=input_required
id=4 resultType=complete status=ack
id=5 resultType=complete status=completed
```

Verifique também que `tasks/status`, `tasks/result` e `tasks/list` retornam method-not-found no serviço moderno.
Verifique que `tools/list` é determinístico e todo método HTTP de tarefa atual espelha seu id de tarefa por meio de `Mcp-Name`.

## Entregue

`outputs/skill-task-store-designer.md` agora produz um design ciente da extensão: negociação de capacidades, criação durável-antes-de-retornar, métodos atuais, fluxo de atualização de entrada, propriedade, expiração, cancelamento, assinatura e migração dos métodos experimentais removidos.

## Exercícios

1. Adicione uma segunda chave de entrada pendente. Envie um `tasks/update` parcial e prove que a tarefa permanece `input_required` até que ambas as chaves sejam respondidas.
2. Adicione propriedade de tenant ao armazenamento e rejeite um id de tarefa válido apresentado pelo principal autenticado errado.
3. Adicione um lease de worker com expiração. Demonstre que duas instâncias do serviço não conseguem concluir a mesma tarefa concorrentemente.
4. Implemente um adaptador SSE de resposta POST para `subscriptions/listen`. Não adicione GET, `Last-Event-ID` nem cabeçalho de sessão.
5. Adicione limpeza de expiração. Distinga uma tarefa expirada de um id de tarefa malformado sem vazar existência entre tenants.

## Termos-chave

| Termo | Significado na extensão atual |
|-------|-------------------------------|
| Extensão Tasks | Capacidade opcional `io.modelcontextprotocol/tasks` para trabalho assíncrono durável |
| `CreateTaskResult` | Resposta direcionada pelo servidor `resultType: "task"` a uma requisição elegível |
| `tasks/get` | Consultar um snapshot completo atual da tarefa, incluindo resultado terminal ou entrada pendente |
| `tasks/update` | Enviar respostas aos `inputRequests` pendentes de uma tarefa |
| `tasks/cancel` | Reconhecer intenção cooperativa de cancelamento |
| `input_required` | Status da tarefa indicando que entrada do cliente está pendente |
| `pollIntervalMs` | Atraso mínimo sugerido pelo servidor antes de outro polling |
| `ttlMs` | Duração de expiração medida a partir da criação da tarefa |
| Durável-antes-de-retornar | Regra de que o id da tarefa precisa resolver antes de sua alça ser enviada |
| `notifications/tasks` | Snapshot completo opcional de tarefa entregue em uma resposta SSE assinada |

## Compatibilidade legada

A superfície experimental `2025-11-25` usava aumento de tarefa solicitado pelo cliente, `tasks/status`, `tasks/result` e `tasks/list` opcional. Mantenha esses nomes apenas dentro de um adaptador legado fixado. Um cliente atual usa a capacidade da extensão, aceita alças direcionadas pelo servidor, faz polling em `tasks/get`, fornece entrada com `tasks/update` e lê o resultado final do snapshot da tarefa.

## Leitura adicional

- [Official MCP Tasks extension](https://tasks.extensions.modelcontextprotocol.io/specification/draft/tasks)
- [MCP 2026-07-28 Multi Round-Trip Requests](https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr)
- [MCP 2026-07-28 Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)
