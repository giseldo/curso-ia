# Entrada de Modelo MCP: Migração de Sampling e MRTR Stateless

> O MCP 2026-07-28 deprecia o Sampling para novos designs e remove o canal de requisição servidor-para-cliente. Se um fluxo existente ainda precisar do modelo do cliente, o servidor retorna um resultado `input_required` e o cliente tenta novamente a requisição original com a saída do modelo. O loop de raciocínio se torna explícito, limitado e stateless na camada de protocolo.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13 · 07 (servidor MCP), Fase 13 · 10 (recursos e prompts)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Explicar por que o Sampling é depreciado no MCP 2026-07-28 e escolher a integração direta com o modelo como padrão para novos servidores.
- Implementar um fluxo de compatibilidade que transporta `sampling/createMessage` através de Requisições de Múltiplas Viagens (MRTR).
- Colocar a revisão do protocolo e as capacidades do cliente em todo objeto `_meta` de requisição.
- Retornar `resultType: "input_required"` e tentar novamente o método original com um novo id JSON-RPC.
- Proteger a integridade de `requestState` e vinculá-lo ao principal, método, argumentos e expiração.
- Limitar loops assistidos por modelo com verificações de capacidade, aprovação, validação de resposta e um limite de rodadas.

## A decisão antes do protocolo

Uma ferramenta como `summarize_repo` precisa de dois tipos de trabalho:

1. Trabalho determinístico: listar arquivos, ler arquivos permitidos, validar caminhos e montar o conteúdo.
2. Trabalho de modelo: escolher arquivos representativos e sintetizar o resumo.

Você agora tem duas arquiteturas válidas.

### Novo servidor: integrar diretamente com um provedor de modelo

Esse é o padrão atual. O servidor é dono da seleção de modelo, credenciais, orçamentos, retentativas e observabilidade. Ele retorna um resultado comum de `tools/call` para o cliente MCP.

Escolha isso quando o servidor já for um serviço hospedado ou quando comportamento previsível do modelo importar mais do que usar o modelo do host.

### Fluxo de Sampling existente: migrar para MRTR

O Sampling ainda existe durante sua janela de depreciação. Um servidor mirando `2026-07-28` não pode enviar uma requisição `sampling/createMessage` ao vivo de volta ao cliente. Em vez disso, ele embute essa requisição em um `InputRequiredResult`.

Escolha esse caminho de compatibilidade apenas quando usar o modelo e as credenciais do cliente for um requisito real de produto. Registre um plano de remoção, porque novas implementações não devem adotar o Sampling depreciado.

## O contrato stateless

O protocolo de julho de 2026 não tem troca `initialize`, nem `notifications/initialized`, nem `Mcp-Session-Id`. Toda requisição carrega as informações que costumavam viver no handshake:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "summarize_repo",
    "arguments": {"audience": "developer"},
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {"sampling": {}},
      "io.modelcontextprotocol/clientInfo": {
        "name": "lesson-client",
        "version": "1.0.0"
      }
    }
  }
}
```

O servidor valida a revisão em cada requisição. Uma versão ausente ou que não seja string é parâmetro inválido, `-32602`. Uma string não suportada retorna `-32022` com dados exatos `{"supported":["2026-07-28"],"requested":"<client version>"}`. Uma capacidade de Sampling ausente retorna `-32021` com `data.requiredCapabilities` definido como `{"sampling":{}}`.

Um envelope sem `id` JSON-RPC é uma notificação. O receptor pode processá-la, mas não emite resposta de sucesso nem resposta de erro. Um adaptador Streamable HTTP retorna `202 Accepted` sem corpo para uma notificação aceita.

O servidor também implementa `server/discover` com a chave exata `supportedVersions`, capacidades, `ttlMs` e `cacheScope` para que um cliente possa aprender e fazer cache do contrato do servidor antes de chamar uma ferramenta. Como a descoberta anuncia `tools`, o servidor também implementa o método obrigatório `tools/list`. Seu descritor determinístico `summarize_repo` inclui um objeto válido `inputSchema`, `resultType: "complete"`, metadados de identidade do servidor e dicas públicas de cache.

Todo resultado moderno bem-sucedido tem um discriminador:

- `resultType: "complete"` significa que a operação terminou.
- `resultType: "input_required"` significa que o cliente precisa atender às requisições embutidas e tentar novamente.
- Extensões podem definir tipos de resultado adicionais. A extensão Tasks adiciona `"task"` na Lição 13.

## Uma rodada MRTR

O servidor não pode chamar o cliente enquanto trata a requisição. Em vez disso, ele retorna este resultado:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "resultType": "input_required",
    "inputRequests": {
      "pick_files": {
        "method": "sampling/createMessage",
        "params": {
          "messages": [
            {
              "role": "user",
              "content": {
                "type": "text",
                "text": "Choose three representative files and return a JSON array."
              }
            }
          ],
          "systemPrompt": "Return only the requested value.",
          "modelPreferences": {
            "costPriority": 0.8,
            "intelligencePriority": 0.2
          },
          "maxTokens": 400
        }
      }
    },
    "requestState": "opaque-integrity-protected-value"
  }
}
```

O cliente verifica que suporta Sampling, aplica suas políticas de aprovação e modelo e obtém uma resposta do modelo. Então ele envia uma nova requisição com um id JSON-RPC diferente:

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "summarize_repo",
    "arguments": {"audience": "developer"},
    "inputResponses": {
      "pick_files": {
        "role": "assistant",
        "content": {
          "type": "text",
          "text": "[\"README.md\", \"server.py\", \"docs/intro.md\"]"
        },
        "model": "host-model",
        "stopReason": "endTurn"
      }
    },
    "requestState": "opaque-integrity-protected-value",
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {"sampling": {}}
    }
  }
}
```

A nova tentativa não é continuação de uma sessão de protocolo. É uma nova requisição que repete o método e os argumentos originais, adiciona apenas os `inputResponses` da rodada atual e ecoa `requestState` byte a byte.

MRTR é permitido apenas em `tools/call`, `prompts/get` e `resources/read`. Um servidor não deve retornar `input_required` em métodos não relacionados.

## Estado multi-rodadas

Esta lição precisa de duas chamadas ao modelo:

1. `pick_files` retorna um array JSON.
2. `summary` retorna a prosa final.

Cada nova tentativa carrega apenas as respostas daquela rodada. O servidor, portanto, coloca a fase e os dados intermediários validados no próximo `requestState`.

Trate esse valor como controlado pelo atacante. Assinar um nome de fase bruto não basta. Vincule o estado a:

- o principal autenticado, não o `clientInfo` autodeclarado;
- o método de origem;
- um digest dos argumentos originais;
- uma expiração curta;
- a fase atual e os valores intermediários validados.

Use HMAC quando confidencialidade não for necessária. Use criptografia autenticada quando o cliente não puder ler o estado. Rejeite uma assinatura inválida, valor expirado, principal alterado ou argumentos alterados com `-32602`.

O cliente não deve fazer parse nem modificar `requestState`. Seu único trabalho é ecoar a string exata na nova tentativa.

## Preferências de modelo são dicas

`costPriority`, `speedPriority` e `intelligencePriority` são preferências independentes. Elas não formam uma distribuição de probabilidade e não precisam somar um. O cliente pode ignorá-las porque o cliente é dono da política de modelo.

Mantenha `includeContext` em `"none"` se você mantiver um fluxo legado de Sampling. Outros modos de contexto aumentam o risco de vazamento e também estão depreciados. Passe o mínimo de contexto explícito na requisição.

## Invariantes de segurança

O cliente é a fronteira de confiança para requisições de Sampling embutidas.

- Mostre ao usuário o que o servidor está pedindo ao modelo para fazer quando a política exigir aprovação.
- Limite as rodadas MRTR. Caso contrário, um servidor malicioso pode criar um loop de gasto de modelo.
- Valide toda resposta de sampling antes de usá-la como nome de arquivo, URL ou entrada de ferramenta.
- Limite bytes e tokens por rodada.
- Recuse uma requisição de entrada que não foi declarada nas capacidades atuais do cliente.
- Mantenha a saída do modelo fora das decisões de autorização.
- Registre em log o método de origem e a chave de requisição de entrada sem registrar conteúdo sensível de prompt.

`clientInfo` e `serverInfo` são metadados de exibição e diagnóstico. Nunca use nenhum dos dois como identidade autenticada.

```figure
t3-sampling-flip
```

## Construa na prática

`code/main.py` implementa o fluxo completo de duas rodadas sem pacotes de terceiros:

- `server/discover` retorna `supportedVersions`, anuncia suporte a ferramentas e retorna dicas de cache.
- `tools/list` retorna um descritor determinístico e cacheável `summarize_repo` com um schema de entrada de objeto.
- `tools/call` valida metadados por requisição.
- O primeiro resultado embute `sampling/createMessage` para seleção de arquivos.
- A primeira nova tentativa valida o resultado do modelo e embute uma segunda requisição.
- `requestState` protegido por HMAC carrega a fase entre requisições independentes.
- O resultado final usa `resultType: "complete"`.

O modelo simulado de host torna o exemplo determinístico. Substitua apenas `fake_host_model` ao conectar um host real. A máquina de estados do lado do servidor deve permanecer determinística e testável.

## Use na prática

A partir da raiz do repositório:

```bash
cd phases/13-tools-and-protocols/11-mcp-sampling/code
python3 main.py
npx tsx main.ts
python3 -m unittest discover tests -v
```

Pontos de verificação esperados:

- A descoberta retorna um resultado completo com `ttlMs` e `cacheScope`.
- A descoberta de ferramentas retorna o mesmo descritor ordenado com `resultType`, identidade do servidor e dicas de cache.
- Capacidades ausentes e versões não suportadas usam dados exatos de erro `-32021` e `-32022`.
- Uma notificação sem id não produz resposta JSON-RPC.
- Os ids de requisição são `[1, 2, 3]`, provando que cada rodada MRTR é independente.
- Os dois primeiros resultados são `input_required`.
- O resultado final é `complete` e contém os arquivos selecionados mais o resumo.
- Alterar os argumentos originais em uma nova tentativa falha a verificação de `requestState`.

## Entregue

`outputs/skill-sampling-loop-designer.md` agora é um planejador de migração. Primeiro decide se o Sampling deve ser removido em favor da integração direta com o modelo. Se compatibilidade for necessária, produz as rodadas MRTR, vinculação de estado, portão de capacidade, orçamento, validação e plano de remoção.

## Exercícios

1. Altere a resposta de seleção de arquivos para JSON inválido. Confirme que o servidor retorna `-32602` em vez de confiar na saída do modelo.
2. Altere `audience` entre a primeira chamada e a nova tentativa. Explique por que o estado selado bloqueia reutilização entre requisições.
3. Adicione uma terceira rodada que peça ao host para criticar o resumo. Carregue o resumo anterior dentro do estado assinado e limite todo o fluxo a três rodadas.
4. Remova o Sampling substituindo o callback simulado do host por um adaptador de modelo pertencente ao servidor. Liste quais responsabilidades de aprovação, faturamento e observabilidade passam para o servidor.
5. Adicione um teste de expiração usando um valor de estado que esteja um segundo após seu prazo.

## Termos-chave

| Termo | Significado em 2026-07-28 |
|-------|---------------------------|
| Sampling | Recurso depreciado que pede ao modelo do cliente uma completion |
| MRTR | Padrão de nova tentativa stateless para entrada do cliente exigida durante uma requisição |
| `InputRequiredResult` | Resultado com `resultType: "input_required"` |
| `inputRequests` | Mapa atribuído pelo servidor de requisições embutidas de elicitation, sampling ou roots |
| `inputResponses` | Resultados do cliente na rodada atual indexados como `inputRequests` |
| `requestState` | Estado opaco do servidor ecoado exatamente pelo cliente e verificado pelo servidor |
| `resultType` | Discriminador obrigatório para resultados modernos do MCP |
| Integração direta de modelo | Substituição recomendada para novos servidores que precisam de inferência de modelo |
| Portão de capacidade | Regra que impede enviar uma requisição embutida que o cliente não anunciou |
| Orçamento de loop | Máximo de rodadas, tokens, bytes, tempo e gasto permitidos para a operação |

## Compatibilidade legada

Um cliente fixado em `2025-11-25` ainda pode usar o fluxo antigo iniciado pelo servidor `sampling/createMessage` sobre uma conexão ativa. Mantenha esse comportamento apenas em um adaptador específico de versão. Não faça do caminho com sessão a arquitetura de um servidor `2026-07-28`.

SDKs oficiais podem traduzir handlers modernos `input_required` para pares mais antigos. Esse shim é uma fronteira de compatibilidade, não permissão para adicionar nova lógica dependente de sessão.

## Leitura adicional

- [MCP 2026-07-28 Multi Round-Trip Requests](https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr)
- [MCP 2026-07-28 changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- [MCP Sampling deprecation](https://modelcontextprotocol.io/seps/2577-deprecate-roots-sampling-and-logging)
- [MCP 2026-07-28 server discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover)
