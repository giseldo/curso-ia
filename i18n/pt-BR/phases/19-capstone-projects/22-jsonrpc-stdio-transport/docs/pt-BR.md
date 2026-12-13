# JSON-RPC 2.0 sobre Stdio Delimitado por Nova Linha

> O transporte entre um cliente de modelo e um servidor de ferramentas é JSON-RPC sobre stdio. Implementá-lo manualmente uma vez ensina pelo que cada camada de enquadramento está pagando.

**Tipo:** Build
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13 lições 01-07, Fase 14 lição 01
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Falar JSON-RPC 2.0 enquadrado como JSON delimitado por nova linha sobre stdin e stdout.
- Mapear os cinco códigos de erro padrão (-32700, -32600, -32601, -32602, -32603) e expô-los com a semântica correta.
- Distinguir requisições, respostas, notificações e lotes sem inventar novas chaves de envelope.
- Lidar com um erro de parse por linha sem envenenar o resto do fluxo.
- Construir uma demonstração autoterminável usando io.BytesIO para que a lição execute sem gerar um processo filho.

```figure
cf-jsonrpc-frames
```

## Por que o JSON-RPC continua sendo a língua franca

Um agente de codificação em 2026 conversa com talvez doze servidores de ferramentas em uma única sessão. Cada servidor é um processo separado ou um endpoint remoto. O formato de fio tem sido o mesmo desde 2013. JSON-RPC 2.0 é uma especificação de duas páginas. Ela sobrevive porque as alternativas (gRPC, HTTP por chamada, binário customizado) todas impõem um compromisso que o JSON-RPC não impõe: elas escolhem streaming, ou batching, ou acoplamento de transporte. O JSON-RPC é simétrico entre stdio, sockets, websockets e HTTP, e um cliente pode dirigir um servidor que nunca viu se ambos honrarem a especificação.

Esta lição constrói a variante stdio. JSON delimitado por nova linha. Cada requisição é uma linha. Cada resposta é uma linha. A fronteira de transporte é `\n`.

## O formato do fio

Existem quatro formatos de envelope. Dois são falados pelo cliente. Dois são falados pelo servidor.

```mermaid
sequenceDiagram
    participant Client
    participant Server
    Client->>Server: request {jsonrpc:"2.0", id:7, method:"foo", params:{...}}
    Server-->>Client: success {jsonrpc:"2.0", id:7, result:{...}}
    Client->>Server: notification {jsonrpc:"2.0", method:"bar", params:{...}} (no id)
    Note over Server: no response for notifications
    Client->>Server: request that fails
    Server-->>Client: error {jsonrpc:"2.0", id:7 or null, error:{code, message, data?}}
```

Uma notificação não tem `id`. O servidor não deve responder a ela. Se um servidor retornar uma resposta para uma notificação, o cliente não tem como anexá-la a um local de chamada. Essa única regra mantém a matemática de enquadramento simples.

Um lote (batch) é um array JSON de requisições ou notificações. O servidor responde com um array de respostas, em qualquer ordem, uma por entrada que não seja notificação. Se todas as entradas no lote forem notificações, o servidor não envia nada de volta.

## Os cinco códigos de erro

```text
-32700  Parse error      JSON could not be parsed
-32600  Invalid Request  Envelope shape is wrong
-32601  Method not found
-32602  Invalid params
-32603  Internal error
```

Os códigos entre -32000 e -32099 são reservados para erros definidos pelo servidor. Todo o resto é definido pela aplicação. A lição se mantém nos cinco. Se seu handler lançar uma exceção, o transporte a envolve como -32603 com o nome da classe de exceção em `data.exception`.

Um erro de parse tem uma regra especial. O `id` na resposta é `null`, porque a requisição nunca foi analisada o suficiente para extrair um id.

## Enquadramento por nova linha e a demo com BytesIO

O transporte lê uma linha por vez. Uma linha são bytes até e incluindo `\n`. Se uma linha não puder ser analisada, o transporte escreve uma resposta -32700 com `id: null` e continua. O fluxo não fica envenenado. A próxima linha é analisada do zero.

Para a lição, envolvemos um par `io.BytesIO` como stdin e stdout. O servidor lê requisições até EOF, escreve respostas para cada uma e retorna. O cliente lê as respostas de volta. Sem geração de processos. Sem timeouts. O comportamento do transporte é idêntico a um pipe real de subprocesso porque a interface `io` do Python apresenta o mesmo contrato `.readline()` e `.write()`.

## Despacho de método

O transporte não sabe quais métodos existem. Ele repassa para um chamável `handler(method, params)` que o harness fornece. O handler retorna um resultado ou lança uma exceção. Três classes de exceção expõem códigos específicos.

```text
MethodNotFound -> -32601
InvalidParams  -> -32602
Anything else  -> -32603 with exception name in data
```

O transporte nunca vê um registro de ferramentas. O registro fica atrás do handler. Essa é a divisão em camadas que queremos. O transporte fala JSON-RPC. O registro fala formatos de ferramentas. O dispatcher (lição vinte e três) os costura juntos.

## Comportamento do fluxo em erros

```text
client writes              server reads             server writes
---------------            -----------              -------------
{...valid request...}      parses ok                {...response, id matches...}
{...broken json...         parse fails              {id:null, error: -32700}
{...valid request...}      parses ok                {...response, id matches...}
{...missing method...}     invalid envelope         {id:X, error: -32600}
```

Uma linha JSON quebrada não para o loop. Um campo `method` ausente não para o loop. Uma exceção no handler não para o loop. O transporte continua lendo até EOF.

## Notificações e fluxos assimétricos

Uma notificação é fire-and-forget. O harness usa notificações para eventos de progresso, sinais de cancelamento e linhas de log. Notificações são a forma como uma ferramenta de longa duração pode transmitir atualizações de status sem fazer ida e volta para cada uma.

A lição implementa um auxiliar de notificação de saída, `write_notification`. O servidor o usa para emitir progresso enquanto uma requisição está em andamento. A demo mostra o padrão: uma requisição chega, o handler emite duas notificações de progresso e depois escreve a resposta final.

## Como ler o código

`code/main.py` define `StdioTransport`, o auxiliar de parse (`parse_request`), os três auxiliares de escrita (`write_response`, `write_error`, `write_notification`) e o loop de despacho `serve`. As constantes de código de erro vivem no escopo do módulo.

`code/tests/test_transport.py` cobre os cinco códigos de erro, notificações (nenhuma resposta escrita), lotes (array entra, array sai, notificações puladas), JSON quebrado (erro de parse e continua) e o fluxo assimétrico onde um handler escreve uma notificação no meio da chamada.

## Indo além

Este transporte é suficiente para as lições seguintes. Transportes de produção adicionam três coisas. Um campo de id de correlação que sobrevive ao encaminhamento (seu `id` já é isso, mas em uma malha você precisa de um id de rastreamento externo também). Um canal de cancelamento (uma notificação como `$/cancelRequest` com o id da chamada em andamento). E um handshake de negociação de content-type para que o mesmo socket possa falar JSON-RPC e Streamable HTTP. Nenhum deles altera o formato do fio. Eles adicionam metadados.
