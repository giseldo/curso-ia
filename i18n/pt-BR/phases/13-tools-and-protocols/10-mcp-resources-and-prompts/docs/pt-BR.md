# Recursos e Prompts MCP: Contexto Endereçável para Servidores Stateless

> Ferramentas executam operações. Recursos expõem conteúdo endereçável. Prompts empacotam templates de mensagem selecionados pelo usuário. Um bom servidor MCP mantém esses contratos separados e previsíveis.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13, Lição 07 (Construindo um Servidor MCP), Fase 13, Lição 09 (Transportes MCP)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Escolher entre ferramentas, recursos e prompts a partir da intenção do consumidor.
- Anunciar a superfície de recursos e prompts por meio do método obrigatório `server/discover`.
- Construir resultados determinísticos de `resources/list` e `prompts/list`.
- Aplicar `ttlMs` e `cacheScope` sem vazar dados específicos do usuário.
- Retornar o erro JSON-RPC `-32602` para uma URI de recurso inválida ou desconhecida.
- Abrir um stream de resposta POST `subscriptions/listen` e correlacionar cada evento pelo ID da assinatura.
- Tratar conteúdo de recursos e templates de prompts como saída de servidor não confiável.

## Comece pelo consumidor

A maneira mais fácil de usar mal o MCP é começar pelo código de implementação. Uma consulta ao banco de dados vira uma ferramenta porque funções são familiares. Um fluxo de trabalho reutilizável vira um recurso porque está armazenado em um arquivo. Um prompt vira política oculta porque o host pode injetá-lo.

Comece por quem escolhe e o que espera.

| Primitiva | Intenção principal | Dono da seleção | Resultado típico |
|---|---|---|---|
| Ferramenta (Tool) | Executar uma operação | Modelo ou aplicação | Resultado de ação estruturado |
| Recurso (Resource) | Ler conteúdo em uma URI | Host, aplicação ou usuário | Conteúdo de texto ou binário |
| Prompt | Iniciar um fluxo de mensagem reutilizável | Usuário via UI do host | Uma ou mais mensagens de prompt |

Uma nota em `notes://note-1` é um recurso porque é conteúdo endereçável. `delete_note` é uma ferramenta porque altera estado. `review_note` é um prompt porque um usuário escolhe um fluxo de revisão preparado.

Não exponha uma operação como todos os três apenas para parecer completo. Cada superfície extra precisa de descoberta, autorização, cache, tratamento de erros, testes e documentação.

## O envelope stateless 2026-07-28

Esta lição tem como alvo a revisão de protocolo MCP `2026-07-28`. Não há handshake de inicialização nem sessão de protocolo neste perfil. Toda requisição carrega sua versão de protocolo e capacidades do cliente em chaves reservadas `_meta`.

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "resources/list",
  "params": {
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientInfo": {
        "name": "course-client",
        "version": "1.0.0"
      },
      "io.modelcontextprotocol/clientCapabilities": {}
    }
  }
}
```

Um servidor precisa implementar `server/discover`. Seu resultado anuncia versões
suportadas, capacidades de recursos e prompts, identidade de implementação e
dicas de cache. Um cliente pode chamar outro método diretamente, mas a descoberta
dá a ele um snapshot estável antes de construir uma UI.

```json
{
  "resultType": "complete",
  "supportedVersions": ["2026-07-28"],
  "capabilities": {
    "resources": {"listChanged": true, "subscribe": true},
    "prompts": {"listChanged": true}
  },
  "ttlMs": 3600000,
  "cacheScope": "public"
}
```

Um resultado normal declara `"resultType": "complete"`. O `_meta` da resposta identifica a implementação servidora com `io.modelcontextprotocol/serverInfo`. Essa informação é útil para diagnósticos. Não é uma identidade de autenticação. Uma requisição carregando uma revisão não suportada retorna `-32022` com tanto a revisão solicitada quanto as revisões suportadas pelo servidor.

O contrato stateless muda seus instintos de design. Uma lista não pode depender de uma chamada anterior em uma conexão. A autorização pode alterar o conjunto visível porque credenciais são entrada da requisição, mas o histórico da conexão não deve fazê-lo.

## Recursos são contratos estáveis de URI

Um recurso é conteúdo identificado por uma URI. Projete a URI antes do handler.

Boas propriedades de URI:

- Estável o suficiente para favoritar ou passar entre requisições.
- Com namespace para o domínio do servidor.
- Independente de um ID de processo ou conexão.
- Validada antes do acesso ao armazenamento.
- Autorizada em cada leitura.

`notes://note-1` é melhor que `note-1` porque seu namespace é explícito. Um servidor de arquivos pode usar URIs `file://`, mas ainda precisa verificar limites de diretório configurados após resolver symlinks e segmentos relativos.

`resources/list` retorna os recursos atualmente visíveis ao chamador. Ordene por uma chave estável como a URI. A ordem determinística evita cache misses ruidosos, snapshots variáveis e UIs de host que saltam entre atualizações.

```json
{
  "resultType": "complete",
  "resources": [
    {
      "uri": "notes://note-1",
      "name": "Architecture decision",
      "description": "Why the service uses a stateless boundary",
      "mimeType": "text/markdown"
    }
  ],
  "ttlMs": 300000,
  "cacheScope": "public",
  "_meta": {
    "io.modelcontextprotocol/serverInfo": {
      "name": "notes-server",
      "version": "2.0.0"
    }
  }
}
```

`resources/read` retorna um ou mais itens de conteúdo. Uma URI desconhecida não é uma leitura vazia bem-sucedida. A especificação atual de Resources atribui URIs de recurso inválidas ou desconhecidas a parâmetros inválidos JSON-RPC, código `-32602`.

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "error": {
    "code": -32602,
    "message": "Unknown or invalid resource URI",
    "data": {
      "uri": "notes://missing"
    }
  }
}
```

Essa distinção permite que um cliente separe ausência de um documento vazio válido. Também evita fallback acidental para uma busca mais ampla.

### Templates de recursos

Um template de recurso descreve uma família de URIs parametrizadas. Use um quando listar cada item concreto seria caro ou sem limite. Por exemplo, `notes://projects/{project}/decisions/{decision}` informa ao cliente como formar um endereço válido sem retornar cada decisão.

Um template não enfraquece a validação. Faça o parse das variáveis, aplique autorização, imponha limites de tamanho e caracteres e construa consultas de armazenamento com parâmetros tipados. Nunca concatene uma cauda arbitrária de URI em um caminho de sistema de arquivos ou instrução de banco de dados.

### Conteúdo não é instrução confiável

Texto de recurso pode conter injeção de prompt, segredos, comandos enganosos ou marcação malformada. O host deve preservar a proveniência e tratar o conteúdo do recurso como dado. O servidor deve limitar o tamanho do conteúdo, retornar um tipo MIME preciso, omitir campos que o chamador não pode acessar e evitar retornar registros não relacionados.

## Prompts são templates controlados pelo usuário

Prompts MCP são projetados para seleção explícita pelo usuário. Um host pode renderizá-los como comandos slash, itens de menu ou botões de fluxo de trabalho. O protocolo não exige uma única UI.

`prompts/list` deve ser determinístico para a mesma autorização de requisição. Cada prompt precisa de um nome estável, uma descrição útil e declarações de argumentos que permitam ao host coletar entrada antes de `prompts/get`.

```json
{
  "resultType": "complete",
  "prompts": [
    {
      "name": "review_note",
      "title": "Review a note",
      "description": "Review one note for a named concern",
      "arguments": [
        {
          "name": "uri",
          "description": "The note resource URI",
          "required": true
        }
      ]
    }
  ],
  "ttlMs": 600000,
  "cacheScope": "public"
}
```

`prompts/get` resolve argumentos em mensagens. Ele não substitui as instruções de sistema do host. O host decide como as mensagens retornadas entram no contexto do modelo e mantém sua própria política confiável em prioridade mais alta.

Valide argumentos do prompt na fronteira do servidor. Uma URI de prompt deve passar pela mesma verificação de autorização que uma leitura direta de recurso. Não faça de um prompt um canal lateral para contornar o acesso a recursos.

## Dicas de cache fazem parte da corretude

`ttlMs` informa ao cliente por quanto tempo um resultado pode ser reutilizado. `cacheScope` descreve quem pode compartilhar esse valor em cache.

| Escopo | Significado | Uso típico |
|---|---|---|
| `public` | Pode ser reutilizado entre usuários quando a autorização permitir | Catálogo público de prompts |
| `private` | Vinculado ao usuário solicitante ou contexto de credencial | Conteúdo de nota pertencente ao usuário |

Escolha um TTL a partir da taxa de mudança dos dados e do dano da obsolescência. Cinco minutos podem servir para um catálogo público de prompts. Uma leitura de nota privada pode usar um minuto.

O MCP define apenas `public` e `private` como valores de `cacheScope`. Para um resultado contendo segredos ou que muda rapidamente, retorne `cacheScope: "private"` com `ttlMs: 0` e aplique qualquer regra mais estrita de no-store na política de cache do host. `no-store` em si não é um valor de `cacheScope` do MCP.

Dicas de cache nunca substituem autorização. Uma chave de cache precisa incluir toda dimensão da requisição que altera a visibilidade, incluindo tenant, usuário, escopo, localidade e cursor de paginação. Se um cache compartilhado não puder expressar essas dimensões com segurança, use `private` com TTL zero e uma política de no-store no nível do host.

## Assinaturas usam um stream de resposta aberto pelo cliente

O padrão moderno de assinatura substitui o antigo RPC `resources/subscribe` e o antigo endpoint HTTP GET de eventos.

O cliente envia `subscriptions/listen` como uma requisição JSON-RPC normal. Sobre Streamable HTTP isso é um POST cuja resposta permanece aberta como um stream SSE. O objeto `notifications` é uma allowlist. Um servidor não deve entregar tipos de notificação que não foram solicitados.

```json
{
  "jsonrpc": "2.0",
  "id": 17,
  "method": "subscriptions/listen",
  "params": {
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {},
      "io.modelcontextprotocol/clientInfo": {
        "name": "course-client",
        "version": "1.0.0"
      }
    },
    "notifications": {
      "resourcesListChanged": true,
      "promptsListChanged": true,
      "resourceSubscriptions": [
        "notes://note-1"
      ]
    }
  }
}
```

O ID da requisição é o ID da assinatura. Antes de qualquer evento solicitado, o servidor envia `notifications/subscriptions/acknowledged`. Seu filtro contém apenas o subconjunto que o servidor aceitou.

```json
{
  "jsonrpc": "2.0",
  "method": "notifications/subscriptions/acknowledged",
  "params": {
    "_meta": {
      "io.modelcontextprotocol/subscriptionId": 17
    },
    "notifications": {
      "resourcesListChanged": true,
      "resourceSubscriptions": [
        "notes://note-1"
      ]
    }
  }
}
```

Todo evento posterior naquele stream carrega os mesmos metadados.

```json
{
  "jsonrpc": "2.0",
  "method": "notifications/resources/updated",
  "params": {
    "_meta": {
      "io.modelcontextprotocol/subscriptionId": 17
    },
    "uri": "notes://note-1"
  }
}
```

A notificação diz que o recurso mudou. O cliente o lê novamente por meio de `resources/read`, sujeito à autorização atual. Ele não assume que o evento contém o novo documento.

Várias assinaturas podem compartilhar um canal stdio. O ID da assinatura permite que o cliente as demultiplexe. Sobre HTTP, fechar o stream de resposta cancela a assinatura. Um servidor que encerra o stream graciosamente retorna uma resposta final `resultType: "complete"` correlacionada à requisição original.

Não use um stream de assinatura como sessão de protocolo. Uma leitura posterior ainda é uma requisição completa que pode alcançar qualquer instância saudável do servidor.

```figure
t3-primitive-sort
```

## Laboratório interativo

Use a figura para classificar cinco capacidades de um rastreador de projetos: detalhes da issue, criar issue, template de revisão de sprint, política do projeto e fechar issue. Depois decida quais listas podem ser cacheadas publicamente, quais leituras devem permanecer privadas e quais recursos merecem notificações de atualização.

Para cada classificação, nomeie quem escolhe. Se o modelo executa uma ação, use uma ferramenta. Se um host lê conteúdo endereçado por URI, use um recurso. Se o usuário inicia um fluxo de trabalho de mensagem preparado, use um prompt.

## Laboratório prático

Execute o simulador a partir da raiz do repositório:

```bash
cd phases/13-tools-and-protocols/10-mcp-resources-and-prompts/code
python3 main.py
npx tsx main.ts
python3 -m unittest discover tests -v
```

Inspecione a transcrição nesta ordem:

1. Confirme que `server/discover` anuncia a revisão atual e ambas as capacidades.
2. Confirme que ambos os resultados de lista estão ordenados e usam `resultType: "complete"`.
3. Confirme que os resultados de lista e leitura carregam dicas de cache intencionais.
4. Altere a URI de leitura para `notes://missing` e observe `-32602`.
5. Confirme que o reconhecimento da assinatura precede o evento de recurso.
6. Confirme que o evento e o fechamento gracioso carregam o ID de assinatura `5`.

O modelo em Python não abre uma conexão HTTP real. Ele representa as mensagens que um SDK deve colocar no stream de resposta com escopo de requisição. Use um SDK oficial para enquadramento e transporte em produção.

## Artefato entregue

`outputs/skill-primitive-splitter.md` é uma revisão de design reutilizável para seleção de primitivas MCP. Ela agora verifica descoberta determinística, escopo de cache, comportamento de URI inválida e filtros modernos de assinatura.

A lição também entrega `assets/primitive-split.svg`, uma versão estática da fronteira entre primitivas e assinaturas para estudo offline.

## Verifique

```bash
cd phases/13-tools-and-protocols/10-mcp-resources-and-prompts/code
python3 main.py
npx tsx main.ts
python3 -m unittest discover tests -v
```

Resultado esperado: o programa principal imprime uma transcrição JSON e o comando de teste relata pelo menos doze testes aprovados.

## Conexão com o projeto final

Use este contrato quando seu servidor do projeto final expuser conhecimento endereçável ao lado de ações. Inclua um snapshot determinístico de catálogo, uma leitura autorizada de recurso, uma resolução de prompt, um caso de URI inválida e uma transcrição de assinatura.

Sua evidência deve mostrar que nenhuma lista depende do histórico da conexão e que um evento de assinatura nunca concede acesso ao recurso subjacente.

## Exercícios

1. Adicione um template de recurso `notes://projects/{project}/notes/{id}` e valide ambas as variáveis.
2. Adicione paginação a `resources/list` preservando a ordem determinística.
3. Altere um recurso para `cacheScope: "private"` com `ttlMs: 0`, adicione uma política de no-store no nível do host e explique a ameaça que justifica ambos os controles.
4. Adicione uma assinatura de mudança de lista de prompts e prove que nenhum evento é enviado quando o filtro omite `promptsListChanged`.
5. Crie duas assinaturas simultâneas e prove que cada evento carrega o ID de requisição correto.
6. Adicione um sujeito de autorização ao handler de leitura e prove que uma entrada de cache não pode cruzar sujeitos.

## Termos-chave

- **Recurso (Resource):** Conteúdo endereçado por URI exposto por um servidor MCP.
- **Prompt:** Um template de mensagem controlado pelo usuário exposto por um servidor MCP.
- **Lista determinística:** Um resultado de descoberta com membros e ordenação estáveis para as mesmas entradas de requisição.
- **`ttlMs`:** Duração de frescor do cache em milissegundos.
- **`cacheScope`:** A fronteira de compartilhamento para um resultado em cache.
- **`subscriptions/listen`:** Uma requisição de longa duração cujo stream de resposta entrega notificações explicitamente filtradas.
- **ID de assinatura:** O ID original da requisição de escuta, repetido nos metadados da notificação.
- **Parâmetros inválidos:** Erro JSON-RPC `-32602`, usado para uma URI de recurso inválida ou desconhecida.
- **Versão de protocolo não suportada:** Erro JSON-RPC `-32022`, incluindo revisões `supported` e `requested`.
- **`server/discover`:** Método obrigatório do servidor que retorna revisões suportadas, capacidades, identidade e dicas opcionais de cache.

## Leitura adicional

- [MCP 2026-07-28 Resources](https://modelcontextprotocol.io/specification/2026-07-28/server/resources)
- [MCP 2026-07-28 Prompts](https://modelcontextprotocol.io/specification/2026-07-28/server/prompts)
- [MCP 2026-07-28 Subscriptions](https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/subscriptions)
- [MCP 2026-07-28 Caching](https://modelcontextprotocol.io/specification/2026-07-28/server/utilities/caching)
