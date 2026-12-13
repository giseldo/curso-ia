# Transportes MCP: stdio e Streamable HTTP Stateless

> O transporte carrega mensagens MCP. Ele não supre estado de protocolo ausente. Em `2026-07-28`, tanto o stdio local quanto o Streamable HTTP remoto carregam requisições autodescritivas.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13, Lições 07 e 08
**Tempo:** ~65 minutos

## Objetivos de aprendizagem

- Escolher stdio para processos filhos locais e Streamable HTTP para serviços em rede.
- Implementar o contrato moderno Streamable HTTP de endpoint único, apenas POST.
- Espelhar e validar cabeçalhos de versão, método e nome MCP contra o corpo JSON-RPC.
- Entregar SSE com escopo de requisição e streams de longa duração `subscriptions/listen` corretamente.
- Migrar implantações baseadas em sessão e HTTP+SSE legado sem apresentar comportamento legado como moderno.

## O problema

Revisões anteriores do Streamable HTTP combinavam negociação de protocolo com comportamento de conexão e sessão. Um servidor podia emitir `Mcp-Session-Id`, expor um stream GET autônomo, aceitar DELETE para término de sessão e retomar SSE com `Last-Event-ID`.

O MCP `2026-07-28` remove esses mecanismos do fio moderno. Toda requisição pode cair em qualquer worker saudável porque sua versão de protocolo e capacidades do cliente viajam no corpo da requisição. Cabeçalhos HTTP espelham campos selecionados para roteamento e política, mas o servidor valida esses cabeçalhos contra o corpo antes da execução.

O resultado é mais fácil de escalar e mais fácil de raciocinar. Isso também significa que um servidor ensinando o transporte de 2025 como atual está ensinando o modelo de falha e segurança errado.

## O conceito

### stdio

O binding stdio é para um subprocesso iniciado pelo cliente:

- O cliente escreve uma mensagem JSON-RPC UTF-8 por linha em stdin.
- O servidor escreve uma mensagem JSON-RPC UTF-8 por linha em stdout.
- O servidor escreve diagnósticos em stderr.
- O servidor encerra prontamente em EOF de stdin.
- Toda requisição moderna carrega versão e capacidades do cliente em `params._meta`.

O processo pode viver por muitas chamadas, mas não é uma sessão de protocolo moderna. Se ele encerrar inesperadamente, requisições em voo são perdidas. Reinicie o processo, redescubra, reliste, reabra assinaturas e tente novamente operações seguras com novos ids de requisição.

### Streamable HTTP em 2026-07-28

Um servidor moderno expõe um endpoint MCP, como `/mcp`, que aceita POST.

Toda requisição ou notificação JSON-RPC é um novo HTTP POST. O corpo contém uma mensagem JSON-RPC. Clientes não enviam respostas JSON-RPC para o servidor.

Para uma requisição, o servidor retorna ou:

- `Content-Type: application/json` com uma resposta JSON-RPC; ou
- `Content-Type: text/event-stream` com notificações relacionadas àquela requisição, seguidas pela resposta JSON-RPC final.

Para uma notificação aceita, o servidor retorna `202 Accepted` sem corpo.

Clientes anunciam ambos os tipos de resposta:

```http
Accept: application/json, text/event-stream
```

### Apenas POST significa apenas POST

O Streamable HTTP moderno não tem stream GET autônomo e não tem endpoint de sessão DELETE.

- `GET /mcp` retorna `405 Method Not Allowed`.
- `DELETE /mcp` retorna `405 Method Not Allowed`.
- `Mcp-Session-Id` é ignorado e nunca emitido ou ecoado.
- `Last-Event-ID` é ignorado porque streams modernos não são retomáveis.

Se um stream com escopo de requisição quebrar antes de sua resposta final, o cliente perdeu aquela requisição em voo. Ele pode emitir uma nova requisição com um novo id JSON-RPC quando a nova tentativa for segura. Ele não deve tentar retomada de stream.

### Validação de Origin

Servidores validam `Origin` em conexões recebidas para prevenir DNS rebinding. Se o cabeçalho estiver presente e não for explicitamente permitido, retorne `403 Forbidden`. Um cliente não-navegador pode omitir `Origin`, o que as regras oficiais de transporte permitem.

Servidores locais devem fazer bind em `127.0.0.1`, não em todas as interfaces. Serviços em rede ainda precisam de autenticação e autorização em cada requisição. Validação de Origin não é autenticação.

Use correspondência exata de origem após configuração canônica. Verificações de prefixo como `origin.startswith("https://trusted.example")` são inseguras porque podem aceitar sufixos controlados por atacantes.

### Cabeçalhos de metadados HTTP obrigatórios

Toda requisição POST moderna inclui:

```http
MCP-Protocol-Version: 2026-07-28
Mcp-Method: tools/call
Mcp-Name: notes_search
```

Regras de cabeçalho:

- `MCP-Protocol-Version` é obrigatório e deve ser igual a `params._meta.io.modelcontextprotocol/protocolVersion`.
- `Mcp-Method` é obrigatório e deve ser igual ao `method` JSON-RPC.
- `Mcp-Name` é obrigatório para `tools/call`, `resources/read` e `prompts/get`.
- `Mcp-Name` é igual a `params.name`, ou `params.uri` para `resources/read`.
- Valores de cabeçalho são sensíveis a maiúsculas/minúsculas, embora nomes de cabeçalho sejam insensíveis.

Valores `Mcp-Name` inseguros ou não-ASCII usam a sentinela exata UTF-8 Base64:

```text
=?base64?{Base64EncodedValue}?=
```

O servidor decodifica esse valor antes de compará-lo com o corpo.

Cabeçalhos espelhados ausentes, malformados ou divergentes retornam HTTP `400` com código JSON-RPC `-32020`. Se cabeçalho e corpo concordarem em uma versão que o servidor não suporta, retorne HTTP `400` com `-32022` e dados exatos de erro como `{"supported":["2026-07-28"],"requested":"2027-01-01"}`.

Um método moderno desconhecido retorna HTTP `404` com JSON-RPC `-32601`. O corpo JSON-RPC é importante porque um cliente de dupla era o usa para distinguir um erro moderno de uma ausência de endpoint legado.

### SSE com escopo de requisição

Um servidor pode escolher SSE para uma requisição de longa duração:

```text
POST tools/call id=41
  <- notifications/progress related to id=41
  <- notifications/progress related to id=41
  <- JSON-RPC response id=41
stream closes
```

O servidor não deve enviar requisições JSON-RPC independentes nesse stream. Interações de sampling, elicitation e roots usam resultados de Requisição de Múltiplas Viagens (Multi Round-Trip Request). Fechar o stream de resposta cancela aquela requisição.

Não adicione ids de evento SSE para replay. Retomada com `Last-Event-ID` não faz parte da revisão moderna.

### Mudanças de longa duração usam subscriptions/listen

Notificações de mudança usam uma requisição aberta pelo cliente, não GET autônomo:

```json
{
  "jsonrpc": "2.0",
  "id": "listen-1",
  "method": "subscriptions/listen",
  "params": {
    "notifications": {
      "toolsListChanged": true,
      "resourceSubscriptions": ["notes://note-1"]
    },
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {},
      "io.modelcontextprotocol/clientInfo": {
        "name": "course-client",
        "version": "1.0.0"
      }
    }
  }
}
```

A resposta POST é um stream SSE de longa duração. Sua primeira mensagem de protocolo é `notifications/subscriptions/acknowledged`. O reconhecimento, toda notificação de mudança e o resultado final carregam `io.modelcontextprotocol/subscriptionId` em `_meta`, igual ao id da requisição de escuta. O servidor pode emitir comentários SSE como keepalives. Quando o stream cai, o cliente reemite `subscriptions/listen` com um novo id de requisição e busca novamente os dados afetados.

`resources/subscribe` e `resources/unsubscribe` pertencem à era legada. Não os use em uma conexão moderna.

### Estado explícito de aplicação

Remover sessões de protocolo não proíbe fluxos de trabalho com estado. O servidor pode emitir uma alça de estado opaca e retorná-la como um resultado normal de ferramenta. O cliente passa essa alça como argumento explícito em chamadas posteriores.

Vincule alças ao principal autenticado, torne-as imprevisíveis, expire-as e autorize cada uso. Isso torna o estado visível na camada de aplicação em vez de escondê-lo na afinidade de transporte.

A falha causada por estado oculto de réplica é mecânica:

1. A requisição A chega à réplica 1 e cria um rascunho na memória daquele processo.
2. A resposta não retorna uma alça de rascunho porque a implementação assume que a conexão identifica o rascunho.
3. A requisição B é um novo POST e chega à réplica 2.
4. A réplica 2 tem metadados de protocolo válidos, mas nenhuma forma de nomear ou carregar o rascunho, então o fluxo falha ou lê o objeto local errado.
5. Roteamento fixo (sticky routing) parece corrigir o sintoma até que um reinício, rollout, reescalonamento ou failover mova a próxima requisição.

A fronteira correta tem duas partes. O contexto de protocolo fica em cada requisição. O estado durável de aplicação vive em um armazenamento compartilhado sob uma alça emitida pelo servidor e retornada ao cliente. A próxima chamada fornece essa alça, qualquer réplica carrega o mesmo registro e a autorização vincula o registro ao principal autenticado e ao tenant. A memória da réplica pode fazer cache de um registro, mas não pode ser a única cópia necessária para corretude.

Escolha o mecanismo de estado pelo tempo de vida. Variáveis locais da requisição podem atender uma chamada. Uma continuação curta de MRTR pode usar `requestState` protegido por integridade. Um rascunho ou tarefa durável precisa de uma alça explícita mais persistência compartilhada, expiração, controle de concorrência e idempotência. Nenhum desses objetos é uma sessão de protocolo MCP.

### Compatibilidade HTTP de dupla era

Um cliente que suporta servidores modernos e legados tenta um POST moderno primeiro. Se receber HTTP `400`, `404` ou `405`, ele inspeciona o corpo:

- Um erro JSON-RPC moderno reconhecido prova que o servidor é moderno. Corrija a requisição ou tente novamente uma versão anunciada. Não faça downgrade.
- Um corpo vazio ou uma resposta não reconhecida pode indicar um servidor HTTP+SSE legado. Somente então tente o antigo endpoint GET e espere seu evento legado `endpoint`.

Um servidor pode suportar ambas as eras durante a migração roteando metadados modernos para a implementação moderna apenas-POST e mantendo endpoints legados separados para clientes antigos. Nunca descreva o comportamento legado de GET, DELETE, session id ou replay como parte de `2026-07-28`.

```figure
tp-transport-handshake
```

## Use na prática

`code/main.py` implementa um servidor Streamable HTTP moderno e finito com a biblioteca padrão do Python. Ele valida Origin e cabeçalhos espelhados, ignora cabeçalhos de sessão removidos, retorna JSON para chamadas normais e demonstra um stream SSE finito de `subscriptions/listen`.

```bash
cd code
python3 main.py --probe
npx tsx main.ts --probe
python3 -m unittest discover tests -v
```

A sonda verifica:

- Origin inválido é rejeitado;
- descoberta tem sucesso sem um session id;
- `Mcp-Session-Id` e `Last-Event-ID` são ignorados;
- divergência de cabeçalho retorna `-32020`;
- versão não suportada retorna `-32022` com dados exatos de `supported` e `requested`;
- uma notificação aceita sem id retorna HTTP `202` sem corpo;
- GET e DELETE retornam `405`;
- `subscriptions/listen` é um stream de resposta POST cujo reconhecimento, notificações e resultado final carregam seu id de assinatura.

## Entregue

Esta lição entrega `outputs/skill-mcp-transport-migrator.md`. Ela remove sessões de protocolo modernas, adiciona validação cabeçalho-corpo, substitui GET autônomo por `subscriptions/listen` e mantém qualquer ponte legada visivelmente separada.

## Exercícios

1. Remova `Mcp-Method` de um POST. Confirme HTTP `400` e erro `-32020`.
2. Envie versão correspondente em cabeçalho e corpo `2027-01-01`. Confirme HTTP `400`, erro `-32022` e dados exatos `{"supported":["2026-07-28"],"requested":"2027-01-01"}`.
3. Envie uma sentinela Base64 `Mcp-Name` para uma URI de recurso não-ASCII. Confirme que o valor decodificado é comparado com `params.uri`.
4. Quebre o stream de escuta finito antes de sua resposta final. Reemita-o com um novo id JSON-RPC e busque novamente as ferramentas.
5. Adicione uma alça explícita de fluxo de trabalho à ferramenta ping. Vincule-a a um sujeito de autorização sem usar afinidade de conexão.

## Termos-chave

| Termo | Significado |
|-------|-------------|
| stdio | JSON-RPC delimitado por nova linha sobre um subprocesso iniciado pelo cliente |
| Streamable HTTP | Endpoint único onde cada mensagem moderna é um novo POST |
| SSE com escopo de requisição | Stream de resposta POST contendo notificações relacionadas e resposta final |
| `subscriptions/listen` | Requisição POST de longa duração para notificações de mudança assinadas |
| Divergência de cabeçalho | HTTP `400` e JSON-RPC `-32020` quando cabeçalhos espelhados discordam do corpo |
| Validação de Origin | Defesa contra DNS-rebinding para conexões recebidas, não autenticação |
| Alça explícita de estado | Token de aplicação passado como argumento comum em vez de estado de sessão oculto |
| Ponte legada | Comportamento separado de era anterior mantido apenas para compatibilidade |

## Leitura adicional

- [MCP Transport Overview](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports)
- [MCP stdio Transport](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio)
- [MCP Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)
- [MCP Subscriptions](https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/subscriptions)
- [MCP 2026-07-28 Changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
