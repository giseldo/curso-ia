# MCP Apps no Protocolo Stateless

> Um resultado interativo ainda é uma troca de ferramenta e recurso MCP. O núcleo `2026-07-28` torna essa troca autocontida, enquanto a extensão Apps adiciona a superfície de navegador em sandbox.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13 · 07 (servidor MCP), Fase 13 · 10 (recursos)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Anunciar MCP Apps por meio de `server/discover` e capacidades de extensão por requisição.
- Declarar um recurso `ui://` em uma ferramenta antes que a ferramenta seja chamada.
- Retornar resultados completos de ferramenta e recurso no fio stateless `2026-07-28`.
- Separar a mensagem de ponte `ui/initialize` do Apps do handshake central removido do MCP.
- Aplicar validação de origem, sandboxing, CSP e permissões de menor privilégio.

## O problema

Um resultado em texto pode descrever uma linha do tempo. Ele não consegue dar ao usuário uma linha do tempo que ele possa filtrar, inspecionar ou sobre a qual possa agir.

O MCP Apps resolve o problema de apresentação com uma extensão opcional. Uma definição de ferramenta aponta para um recurso `ui://`. O host pode buscar e revisar esse recurso antes de a ferramenta rodar, renderizá-lo em um iframe em sandbox e mediar todas as ações do app por meio de uma ponte JSON-RPC.

O protocolo central mudou em `2026-07-28`. Não envolva um App no antigo ciclo de vida de conexão:

- Não há requisição central `initialize` nem notificação `notifications/initialized`.
- Não há cabeçalho `Mcp-Session-Id`.
- Toda requisição carrega versão de protocolo e capacidades do cliente em `params._meta`.
- Um servidor implementa `server/discover` para que clientes possam inspecionar versões, capacidades centrais e extensões.
- Todo resultado bem-sucedido tem um discriminador `resultType`.
- Streamable HTTP usa um POST por requisição. Pontos de entrada GET e DELETE modernos retornam `405`.

A ponte Apps ainda tem um método chamado `ui/initialize`. Ele pertence ao dialeto `postMessage` do iframe. Ele não recria uma sessão central do MCP.

## O conceito

### Dois protocolos, um recurso

Mantenha as camadas explícitas:

1. O núcleo MCP transporta `server/discover`, `tools/list`, `tools/call`, `resources/list` e `resources/read`.
2. A extensão MCP Apps declara a UI e define a ponte iframe-para-host.
3. Regras de sandbox do navegador limitam o que a UI pode alcançar.

O identificador da extensão é `io.modelcontextprotocol/ui`. Ambos os pares fazem opt-in. Um cliente envia suporte à extensão dentro do objeto de capacidades em cada requisição:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "server/discover",
  "params": {
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {
        "extensions": {
          "io.modelcontextprotocol/ui": {}
        }
      },
      "io.modelcontextprotocol/clientInfo": {
        "name": "timeline-host",
        "version": "1.0.0"
      }
    }
  }
}
```

`clientInfo` é recomendado para diagnósticos. É um dado autodeclarado, não uma identidade de autorização.

### Descubra antes de renderizar

O resultado de descoberta do servidor anuncia a extensão:

```json
{
  "resultType": "complete",
  "supportedVersions": ["2026-07-28"],
  "capabilities": {
    "tools": {},
    "resources": {},
    "extensions": {
      "io.modelcontextprotocol/ui": {}
    }
  },
  "ttlMs": 300000,
  "cacheScope": "public",
  "_meta": {
    "io.modelcontextprotocol/serverInfo": {
      "name": "timeline-app-server",
      "version": "2.0.0"
    }
  }
}
```

O servidor precisa suportar descoberta. Um cliente não é forçado a chamar a descoberta antes de cada ação porque cada ação carrega suas próprias capacidades.

### Declare a UI na definição da ferramenta

O contrato moderno do Apps vincula uma UI à ferramenta em `tools/list`:

```json
{
  "name": "notes_timeline",
  "description": "Render a timeline of notes.",
  "inputSchema": {
    "type": "object",
    "properties": {}
  },
  "_meta": {
    "ui": {
      "resourceUri": "ui://notes/timeline.html"
    }
  }
}
```

Isso é deliberadamente metadado pré-chamada. O host pode pré-carregar, fazer cache e revisar a segurança do HTML antes que um resultado peça para exibi-lo. Chaves de metadados planas mais antigas podem ser aceitas por código de compatibilidade, mas novos servidores devem emitir a forma aninhada `_meta.ui.resourceUri`.

`tools/list` é cacheável no núcleo atual. Inclua ordenação determinística, `ttlMs` e `cacheScope`. Use `private` quando as ferramentas visíveis variarem por usuário ou token.

### Retorne dados e deixe o host vincular a visualização

A chamada de ferramenta retorna conteúdo comum mais dados estruturados:

```json
{
  "resultType": "complete",
  "content": [
    {"type": "text", "text": "Timeline ready."}
  ],
  "structuredContent": {
    "notes": [
      {"id": "note-1", "title": "Discover", "created": "2026-07-28"}
    ]
  },
  "isError": false
}
```

O host já sabe qual visualização pertence à ferramenta. Evite inventar um novo bloco de conteúdo apenas para repetir a URI.

### Sirva o app como um recurso

O servidor anuncia `resources` na descoberta, então ele também implementa a operação obrigatória `resources/list`. Sua entrada determinística de lista inclui a URI canônica, um nome estável, descrição e tipo MIME. O resultado da lista inclui `resultType`, metadados de identidade do servidor, `ttlMs` e `cacheScope`, assim como a lista determinística de ferramentas.

O host envia `resources/read`. No Streamable HTTP, a requisição tem:

```text
POST /mcp
MCP-Protocol-Version: 2026-07-28
Mcp-Method: resources/read
Mcp-Name: ui://notes/timeline.html
```

Os valores de cabeçalho e o corpo JSON-RPC precisam corresponder. Uma divergência é erro de protocolo `-32020`.

O resultado contém o recurso HTML e dicas de cache:

```json
{
  "resultType": "complete",
  "contents": [
    {
      "uri": "ui://notes/timeline.html",
      "mimeType": "text/html;profile=mcp-app",
      "text": "<!doctype html>...",
      "_meta": {
        "ui": {
          "csp": {
            "connectDomains": [],
            "resourceDomains": [],
            "frameDomains": [],
            "baseUriDomains": []
          },
          "permissions": {}
        }
      }
    }
  ],
  "ttlMs": 60000,
  "cacheScope": "public"
}
```

### Faça cache de recursos de UI como conteúdo executável

Um recurso App não é intercambiável com prosa comum. Sua entrada de cache pode executar código de ponte, renderizar dados de ferramenta e solicitar ações mediadas pelo host. Indexe-o pela URI canônica `ui://`, identidade e versão do servidor admitido, digest do conteúdo do recurso e contexto de autorização quando `cacheScope` for `private`. Nunca reutilize um recurso App privado entre principais porque o HTML ou seus metadados de política podem diferir mesmo quando a URI é idêntica.

Invalide a entrada quando seu `ttlMs` expirar, a vinculação `_meta.ui.resourceUri` da ferramenta mudar, a versão do servidor ou o pin do descritor admitido mudar, ou uma assinatura reconhecida de mudança de recurso nomear a URI. Busque novamente e reaplique a revisão de CSP e permissões antes de remontar. Um iframe obsoleto não deve manter permissões mais amplas meramente porque uma nova versão do recurso ainda não carregou.

### Rejeite ambiguidade no fio antes da política de recursos

A validação tem uma ordem deliberada. Primeiro valide o formato JSON-RPC e exija metadados de protocolo em string mais um mapa de capacidades do cliente em objeto. Em seguida compare os cabeçalhos de roteamento com o corpo. Só então decida se a versão de protocolo correspondente é suportada. Essa ordem impede que um proxy e um servidor interpretem requisições diferentes.

| Condição | HTTP | Erro JSON-RPC |
|----------|------|---------------|
| Versão, método ou nome no cabeçalho e no corpo divergem | 400 | `-32020` |
| Cabeçalho e corpo concordam em uma versão não suportada | 400 | `-32022`, com `data` exatamente `{"supported":["2026-07-28"],"requested":"<actual>"}` |
| `resources/read` carece da capacidade da extensão Apps | 400 | `-32021`, com `data.requiredCapabilities.extensions.io.modelcontextprotocol/ui` |
| Método é desconhecido | 404 | `-32601` |

Uma notificação JSON-RPC não tem `id`, portanto o servidor nunca emite uma resposta JSON-RPC para ela. Uma notificação HTTP aceita retorna `202` com corpo vazio. Um erro pode alterar o status HTTP, mas ainda assim não pode criar um corpo de erro JSON-RPC para uma notificação.

### A sandbox é uma fronteira, não um veredito de confiança

Um host controla o iframe. O App não consegue ler diretamente cookies do host, local storage ou DOM da página. Todo trabalho privilegiado precisa atravessar a ponte.

Use estes padrões:

- Deixe todas as listas de domínios CSP vazias e depois adicione apenas as origens de que o App precisa. Use `connectDomains` para fetch, XHR e WebSocket; use `resourceDomains` para scripts, estilos, imagens e fontes.
- Empacote código e dados quando prático.
- Não solicite permissão de câmera, microfone ou localização a menos que um recurso visível precise dela.
- Fixe `postMessage` na origem exata do par e rejeite eventos de qualquer outra origem.
- Trate argumentos de ferramenta, resultados de ferramenta, texto de recurso e mensagens de ponte como entrada não confiável.
- Mantenha o consentimento do usuário no host. O iframe não pode aprovar sua própria ação consequencial.

Não copie um atributo `sandbox` fixo de um tutorial para todo host. O host precisa escolher flags com base no modelo de origem do App e em seu próprio design de isolamento.

Um domínio permitido ainda é um caminho de exfiltração. `connectDomains: ["https://api.example.com"]` significa que qualquer script que execute dentro do App pode enviar dados permitidos para lá. Correspondência exata de origem evita confusão de destino, mas não decide se o payload é apropriado. Mantenha o acesso de conexão vazio por padrão, evite colocar tokens bearer no iframe, faça proxy de operações restritas pelo host quando prático, limite tamanhos de resposta e requisição e audite qual ação do usuário causou cada requisição de saída. Trate `resourceDomains` separadamente de `connectDomains`; permissão para carregar uma fonte ou script não deve conceder upload arbitrário de dados.

### A ponte Apps tem seu próprio ciclo de vida

A ponte Apps é um dialeto JSON-RPC sobre `postMessage`. Ela pode trocar `ui/initialize` e notificações `ui/*` e pode fazer proxy de métodos com aparência central como `tools/call`.

A View envia `ui/initialize` com `appInfo` e um objeto `appCapabilities`. O host retorna suas capacidades e contexto do host. Somente após essa resposta a View envia `ui/notifications/initialized`. O host precisa aguardar essa notificação do Apps antes de enviar mensagens para a View.

Esse handshake local cria uma ponte entre um iframe e um frame do host. Ele não negocia a versão do protocolo MCP, não cria estado de servidor nem emite uma sessão de transporte. Observe o prefixo exato: `notifications/initialized` central foi removido, enquanto `ui/notifications/initialized` do Apps permanece. Uma requisição central gerada por uma chamada de ferramenta em ponte é uma nova requisição autocontida com um novo id JSON-RPC e metadados completos de requisição.

### Contexto do host, ações e revogação

O host permanece a autoridade após a inicialização da ponte. Uma View pode solicitar uma ação de ferramenta, navegação, uso de área de transferência ou outro efeito privilegiado apenas por meio de uma capacidade que o host anunciou. O host valida a requisição tipada, o usuário atual, o alvo e os argumentos, aplica a política de aprovação e pode recusá-la. Um clique de botão e uma mensagem válida de ponte expressam intenção; nenhum dos dois concede autoridade.

Trate tema, tamanho e acessibilidade como contexto mutável do host em vez de entradas de renderização únicas:

- Aplique tokens de cor e tipografia fornecidos pelo host, depois reaja quando a preferência de tema ou contraste mudar.
- Deixe a View relatar dimensões desejadas, mas deixe o host limitar e aplicar o tamanho do iframe para que o conteúdo não escape de seu layout nem crie sobreposições enganosas.
- Preserve ordem de teclado, foco visível, nomes acessíveis, status de leitor de tela, contraste suficiente, zoom e comportamento de movimento reduzido dentro do iframe.
- Teste novamente a transferência de foco entre controles do host e controles da View após redimensionamento e re-renderização.

Capacidades podem ser revogadas enquanto o App está aberto porque o usuário muda de conta, a política muda, um servidor é colocado em quarentena ou o host restringe o consentimento. Verifique capacidade e autorização no momento da ação, não apenas durante `ui/initialize`. Na revogação, rejeite chamadas privilegiadas pendentes, pare atividade de rede que não atenda mais à política, limpe estado sensível renderizado e remonte ou faça fallback para texto quando o próprio recurso de UI não for mais admitido. Uma View precisa lidar com a recusa como resultado normal, não tentar novamente até que o host ceda.

### Fallback faz parte do contrato

Um servidor ciente de Apps ainda pode atender hosts que não anunciam a extensão UI:

- Retorne a mesma ferramenta sem `_meta.ui` em `tools/list`.
- Mantenha um resultado de texto útil para `tools/call`.
- Recuse `resources/read` para a UI com um erro de capacidade ausente.
- Nunca assuma que existe um iframe ao decidir se a ferramenta foi concluída.

```figure
t3-ui-sandbox
```

## Construa na prática

`code/main.py` constrói um pequeno modelo de protocolo em processo sem SDK. Ele valida o envelope de requisição atual e valores de roteamento Streamable HTTP, anuncia Apps por meio de `server/discover`, lista ferramentas e recursos, executa a ferramenta e serve um recurso HTML autocontido.

O modelo recebe corpos e cabeçalhos de roteamento já parseados. Ele não é um adaptador HTTP completo e não faz parse de `Content-Type` ou `Accept`. Use a Lição 09 para o adaptador Streamable HTTP completo que exige `Content-Type: application/json` e um valor `Accept` contendo tanto `application/json` quanto `text/event-stream`.

Execute-o:

```bash
cd phases/13-tools-and-protocols/14-mcp-apps
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

Inspecione cinco coisas na saída:

1. Toda chamada é independente.
2. Toda requisição tem capacidades em `_meta`.
3. `resources/list` retorna um descritor estável antes de qualquer leitura de recurso.
4. Todo resultado tem `resultType` e metadados de identidade do servidor.
5. Nenhum identificador central de sessão aparece.

## Use na prática

Comece com `server/discover`. Confirme que `io.modelcontextprotocol/ui` aparece no mapa de extensões do servidor. Depois chame `tools/list` duas vezes, uma com capacidade Apps e outra sem ela. A primeira resposta declara o recurso. A segunda permanece uma ferramenta utilizável apenas em texto.

Leia `ui://notes/timeline.html`. Procure no HTML por `hostOrigin` e a guarda `event.origin`. Essas duas linhas são a prova visível mínima de que a ponte não usa um alvo curinga.

## Entregue

Esta lição entrega `outputs/skill-mcp-apps-spec.md`. Use-a para revisar um contrato de App antes de escrever código de framework. Ela força o autor a declarar o envelope central atual, negociação de extensão, fallback, recurso de UI, política de cache, CSP, permissões, métodos de ponte e fronteira de consentimento.

## Exercícios

1. Altere a capacidade do cliente para um mapa de extensões vazio. Confirme que `tools/list` mantém a ferramenta, mas remove a vinculação de UI.
2. Envie `Mcp-Name: ui://notes/other.html` com um corpo que lê a linha do tempo. Confirme o erro `-32020`.
3. Altere o recurso para `cacheScope: private`. Descreva a condição específica do usuário que o justifica.
4. Mova o script para `https://static.example.com/app.js`. Adicione essa origem a `resourceDomains` e explique o novo risco de cadeia de suprimentos.
5. Adicione uma ferramenta `notes_open` e roteie o clique do botão através do host. Mantenha a aprovação do usuário no host.

## Termos-chave

| Termo | Significado |
|-------|-------------|
| MCP Apps | Extensão opcional para HTML interativo renderizado por um host MCP |
| `io.modelcontextprotocol/ui` | Identificador de extensão anunciado por ambos os pares |
| `ui://` | Esquema de recurso para o template de UI de um App |
| `text/html;profile=mcp-app` | Tipo MIME para HTML de MCP App |
| `server/discover` | RPC atual para descoberta de protocolo e capacidades |
| `resources/list` | Método obrigatório de listagem de recursos quando o servidor anuncia recursos |
| `resultType` | Discriminador obrigatório para resultados modernos bem-sucedidos |
| `ui/initialize` | Primeira requisição da ponte Apps, separada da inicialização central removida |
| `ui/notifications/initialized` | Notificação de prontidão da View Apps enviada após a resposta do host |
| CSP | Política do navegador que restringe scripts, estilos, imagens e origens de rede |
| Fallback em texto | Comportamento da ferramenta mantido para um host sem suporte a Apps |

## Leitura adicional

- [MCP 2026-07-28 base protocol](https://modelcontextprotocol.io/specification/2026-07-28/basic)
- [MCP Apps overview](https://modelcontextprotocol.io/extensions/apps/overview)
- [MCP Apps build guide](https://modelcontextprotocol.io/extensions/apps/build)
- [Official extension support matrix](https://modelcontextprotocol.io/extensions/client-matrix)
