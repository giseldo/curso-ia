# Escopo Explícito e Elicitation Stateless

> Roots estão depreciados no MCP 2026-07-28 e nunca foram uma sandbox de segurança. Coloque o escopo em argumentos visíveis de ferramenta ou URIs de recurso, autorize-o no servidor e use MRTR quando uma ferramenta realmente precisar de entrada do usuário. O usuário vê a decisão, o modelo vê a alça e qualquer instância do servidor pode processar a nova tentativa.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13 · 07 (servidor MCP), Fase 13 · 11 (MRTR stateless)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Substituir Roots depreciados por parâmetros explícitos de workspace, URIs de recurso ou configuração do servidor.
- Separar dicas de escopo de autorização, contenção de caminho e sandboxing do sistema operacional.
- Entregar `elicitation/create` em modo formulário através de um resultado MRTR `input_required`.
- Anunciar suporte a elicitation nas capacidades do cliente por requisição e rejeitar modos não suportados.
- Validar `accept`, `decline` e `cancel` como resultados distintos.
- Vincular confirmação destrutiva a um principal autenticado, argumentos originais, conjunto candidato e expiração.

## Dois problemas que parecem semelhantes

Uma ferramenta de notas recebe esta requisição: "Delete the old TPS report."

O servidor precisa responder a duas perguntas diferentes.

1. Qual workspace esta operação pode tocar?
2. Qual das três notas correspondentes o usuário quis dizer?

A primeira é escopo e autorização. A segunda é desambiguação interativa. Misturá-las leva a designs perigosos, como tratar uma pasta fornecida pelo cliente como prova de que o chamador pode apagar tudo dentro dela.

## Roots são uma superfície de migração

Revisões anteriores do MCP permitiam que um cliente anunciasse Roots e notificasse um servidor quando a lista mudava. Roots eram orientação informativa. Eles não restringiam o que o processo do servidor podia ler, não autorizavam o chamador e não criavam uma sandbox de sistema operacional.

O MCP 2026-07-28 deprecia `roots/list` e `notifications/roots/list_changed` para novos designs. Prefira uma destas substituições explícitas:

- Um argumento de ferramenta `workspaceUri` ou `directory` quando o escopo varia por chamada.
- Uma URI de recurso quando a operação já aponta para um recurso.
- Configuração do servidor quando uma implantação é dona de um único workspace fixo.
- Uma sandbox de processo ou sistema de arquivos confinado (jailed) quando o código precisa ser tecnicamente incapaz de escapar.

Se uma integração existente em `2026-07-28` ainda precisar de `roots/list` durante a janela de depreciação, o servidor o embute em `inputRequests` do MRTR. Ele não deve enviar uma requisição reversa ao vivo. Esse é um adaptador de migração; novos handlers devem aceitar escopo explícito.

O modelo consegue ver e repetir uma alça explícita. Escopo oculto de sessão de transporte é mais difícil de inspecionar, reproduzir, auditar e rotear.

### A regra das três camadas

Uma URI explícita ainda não se autoriza sozinha. Imponha todas as três camadas:

1. **Autorização:** Este principal autenticado tem permissão para usar este workspace?
2. **Contenção:** A URI alvo normalizada permanece dentro da fronteira do workspace autorizado?
3. **Sandbox:** O sistema operacional consegue impedir um servidor comprometido de escapar mesmo assim?

O servidor executável mantém uma allowlist de URIs de workspace autorizadas, normaliza caminhos com percent-encoding, verifica uma fronteira real de componente de caminho e verifica novamente a contenção imediatamente antes da exclusão.

Verificações ingênuas de prefixo de string estão erradas:

```text
allowed:   file:///work/notes
attacker:  file:///work/notes-evil/secret.md
traversal: file:///work/notes/%2e%2e/private.md
```

Ambos os caminhos hostis começam com uma string enganosa. Normalize primeiro, depois compare componentes de caminho. Um servidor de sistema de arquivos em produção também precisa se defender contra corridas de links simbólicos e semânticas de caminho específicas da plataforma.

## Elicitation ainda existe, mas a entrega mudou

Elicitation é o recurso atual do cliente para coletar entrada do usuário durante `tools/call`, `prompts/get` ou `resources/read`. O nome do método continua sendo `elicitation/create`. O que mudou foi a direção do fluxo no fio.

Um servidor `2026-07-28` não envia uma requisição JSON-RPC reversa. Ele retorna um `InputRequiredResult`:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "resultType": "input_required",
    "inputRequests": {
      "delete_choice": {
        "method": "elicitation/create",
        "params": {
          "mode": "form",
          "message": "Choose one matching note and confirm deletion.",
          "requestedSchema": {
            "type": "object",
            "properties": {
              "note_id": {
                "type": "string",
                "enum": ["note-3", "note-7", "note-14"]
              },
              "confirm": {"type": "boolean"}
            },
            "required": ["note_id", "confirm"]
          }
        }
      }
    },
    "requestState": "integrity-protected-delete-state"
  }
}
```

O host renderiza o formulário. O usuário pode aceitar, recusar explicitamente ou dispensar. O cliente então tenta novamente o `tools/call` original com um novo id:

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "notes_delete",
    "arguments": {
      "workspaceUri": "file:///Users/alice/Documents/Notes",
      "title": "TPS report"
    },
    "inputResponses": {
      "delete_choice": {
        "action": "accept",
        "content": {"note_id": "note-14", "confirm": true}
      }
    },
    "requestState": "integrity-protected-delete-state",
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {
        "elicitation": {"form": {}}
      }
    }
  }
}
```

Não há sessão de protocolo entre as duas chamadas. O servidor verifica o estado ecoado, valida a resposta contra o schema esperado, verifica se a nota selecionada estava no conjunto candidato assinado, reautoriza o workspace, verifica novamente a contenção e só então exclui.

## Negociação de capacidades é por requisição

Um cliente que suporta elicitation em modo formulário declara:

```json
{
  "io.modelcontextprotocol/clientCapabilities": {
    "elicitation": {"form": {}}
  }
}
```

Uma capacidade de elicitation vazia, `"elicitation": {}`, permanece equivalente ao suporte apenas de formulário por compatibilidade. `"elicitation": {"form": {}}` explícito também suporta modo formulário. Uma declaração apenas de URL, `"elicitation": {"url": {}}`, não suporta. O servidor não deve embutir um modo ausente das capacidades da requisição atual, mesmo que uma requisição anterior o tenha anunciado.

Toda requisição também carrega `io.modelcontextprotocol/protocolVersion`. Uma versão ausente ou não string retorna `-32602`. Uma string não suportada retorna `-32022` com dados exatos `supported` e `requested`. Suporte a elicitation ausente ou apenas de URL retorna `-32021` com `data.requiredCapabilities` definido como `{"elicitation":{"form":{}}}`.

Um envelope sem `id` JSON-RPC é uma notificação. Processe-a sem emitir uma resposta JSON-RPC de sucesso ou erro. Em Streamable HTTP, uma notificação aceita recebe `202 Accepted` sem corpo.

`clientInfo` deve ser incluído para diagnósticos, mas é autodeclarado e não pode identificar o usuário para autorização.

O servidor implementa `server/discover` e retorna `supportedVersions`, capacidades, `ttlMs` e `cacheScope` com `resultType: "complete"`. Ele não anuncia Roots para este design moderno. Como anuncia ferramentas, ele também implementa o método obrigatório `tools/list`. Esse resultado retorna o descritor determinístico `notes_delete`, um objeto válido `inputSchema`, metadados de identidade do servidor e dicas públicas de cache.

## Modo formulário (Form Mode)

O modo formulário usa um JSON Schema restrito projetado para diálogos utilizáveis. A raiz é um objeto e suas propriedades são campos primitivos planos ou arrays de enum suportados. Objetos profundamente aninhados e schemas de documentos de uso geral não pertencem a um diálogo de confirmação.

Use o modo formulário para:

- escolher um entre vários candidatos;
- confirmar uma operação destrutiva;
- coletar preferências não sensíveis;
- reunir um pequeno número de valores que o usuário, não o modelo, precisa decidir.

Não use o modo formulário para senhas, chaves de API, tokens de acesso ou credenciais de pagamento. Esses segredos passariam pelo cliente MCP e poderiam chegar a logs ou ao contexto do modelo.

O servidor valida o conteúdo retornado novamente. Validação de formulário no lado do cliente melhora a UX, mas não cria confiança.

## Modo URL (URL Mode)

O modo URL envia uma URL web segura para uma interação fora de banda:

```json
{
  "method": "elicitation/create",
  "params": {
    "mode": "url",
    "message": "Connect the report service to continue.",
    "url": "https://mcp.example.com/connect/report-service"
  }
}
```

Use-o quando informações sensíveis precisarem ir diretamente para um fluxo web controlado pelo servidor, como autorização de terceiros. O cliente mostra o destino completo e obtém consentimento antes de abri-lo. Ele não deve fazer prefetch da URL.

Uma resposta `accept` significa que o usuário concordou em abrir a URL. Não prova que o fluxo externo foi concluído. Na nova tentativa, o servidor verifica seu próprio estado e ou conclui ou retorna outro resultado `input_required`.

Elicitation por URL não substitui a autorização entre o cliente MCP e o servidor MCP. Ela serve para uma interação externa que o servidor MCP precisa executar em nome do usuário. O servidor precisa vincular o usuário do navegador ao mesmo principal autenticado que iniciou a operação MCP.

## Ramos de resposta

Trate as ações como decisões de produto, não sinônimos:

| Ação | Significado | Comportamento seguro do servidor |
|------|-------------|----------------------------------|
| `accept` | Usuário enviou a interação | Validar conteúdo e continuar |
| `decline` | Usuário recusou explicitamente | Retornar um resultado completo de recusa sem erro |
| `cancel` | Usuário dispensou ou não pôde concluir | Parar com segurança e permitir nova tentativa posterior |

Nunca interprete conteúdo ausente como consentimento. Nunca converta recusa em um loop repetido de prompt.

## Protegendo o estado MRTR destrutivo

A lista de candidatos não pode viver apenas em um prompt ou em um valor Base64 sem assinatura. Um cliente controla tudo o que envia de volta.

A lição assina um payload de estado contendo:

- principal autenticado;
- método de origem;
- digest de `workspaceUri` e `title`;
- ids de notas permitidos mostrados no formulário;
- fase da operação;
- expiração curta.

Antes da mutação, o servidor também verifica o registro vivo da nota. Isso captura corridas de exclusão e um alvo movido para fora do workspace após o formulário ter sido exibido.

Para uma ação financeira única ou irreversível, HMAC sozinho não impede que um estado válido seja reproduzido dentro de sua expiração. Armazene e consuma um nonce exatamente uma vez em um armazenamento de replay compartilhado por todas as instâncias do handler. A lição injeta um armazenamento limitado e podado por TTL e mantém sua reivindicação atômica enquanto executa a exclusão em memória. Um banco de dados em produção deve acoplar a reivindicação do nonce e a mutação em uma transação ou fronteira equivalente de escrita condicional.

Valide a interação antes de reivindicar o nonce. Uma resposta malformada ou `cancel` não executa mutação e deixa o estado passível de nova tentativa até a expiração. Um `decline` explícito é terminal, então a lição consome o nonce sem excluir nada.

```figure
t3-roots-boundary
```

## Construa na prática

`code/main.py` demonstra uma ferramenta moderna `notes_delete`:

- `tools/list` retorna um descritor determinístico e cacheável com o schema obrigatório de workspace e título.
- O escopo é um argumento explícito `workspaceUri`.
- A configuração do servidor autoriza esse workspace para o principal da lição.
- A normalização de URI rejeita confusão de prefixo e traversal codificado.
- Toda exclusão destrutiva exige elicitation em modo formulário.
- A elicitation viaja dentro de `resultType: "input_required"`.
- `requestState` assinado vincula a lista exata de candidatos e os argumentos originais.
- Um armazenamento de replay injetado rejeita o mesmo estado aceito ou recusado entre instâncias de servidor.
- A nova tentativa usa um novo id de requisição e retorna `resultType: "complete"`.

O armazenamento de dados fica em memória para que o comportamento do protocolo seja fácil de inspecionar. As regras de segurança continuam as mesmas com um banco de dados.

## Use na prática

A partir da raiz do repositório:

```bash
cd phases/13-tools-and-protocols/12-mcp-roots-and-elicitation/code
python3 main.py
npx tsx main.ts
python3 -m unittest discover tests -v
```

Pontos de verificação esperados:

- A descoberta anuncia ferramentas sem Roots.
- A descoberta de ferramentas retorna `notes_delete` com `resultType`, identidade do servidor e dicas de cache.
- O id de requisição `1` retorna o formulário em `inputRequests.delete_choice`.
- O id de requisição `2` ecoa o estado assinado e conclui a exclusão.
- Um caminho de prefixo e um caminho de traversal codificado falham na contenção.
- Um título alterado não consegue reutilizar o estado de confirmação original.
- Uma recusa deixa a nota inalterada.
- Dois objetos de servidor compartilhando estado de nota e replay não conseguem ambos executar uma mesma confirmação.
- Declarações vazias e explícitas de formulário funcionam, enquanto suporte apenas a URL retorna os requisitos exatos de formulário `-32021`.
- Falhas de versão não suportada usam o formato exato de dados `-32022`.
- Uma notificação sem id não produz resposta JSON-RPC.

## Entregue

`outputs/skill-elicitation-form-designer.md` projeta o escopo explícito, verificações de autorização, formulário MRTR, ramos de resposta e vinculação de estado. Ela se recusa a tratar Roots depreciados como sandbox ou a coletar segredos por meio do modo formulário.

## Exercícios

1. Substitua o armazenamento de replay em memória por SQLite. Use uma transação para reivindicar o nonce e excluir a nota, depois prove que dois processos não conseguem ambos fazer commit.
2. Adicione negociação da capacidade `url` e um fluxo de configuração fora de banda. Mantenha credenciais de terceiros fora de `inputResponses`.
3. Substitua o mapa de notas em memória por um banco SQLite temporário. Verifique novamente autorização e contenção dentro da transação de mutação.
4. Adicione uma política de links simbólicos para uma implementação real em sistema de arquivos. Explique por que a contenção léxica de URI sozinha não consegue impedir um escape por symlink.
5. Projete um adaptador `2025-11-25` que mapeie a saída moderna do handler MRTR para elicitation legada iniciada pelo servidor. Mantenha-o isolado do handler atual.

## Termos-chave

| Termo | Significado em 2026-07-28 |
|-------|---------------------------|
| Roots | Dicas informativas depreciadas de workspace, não autorização ou sandboxing |
| Escopo explícito | Workspace, diretório ou alça de recurso visível nos argumentos da requisição |
| Contenção | Verificação normalizada de componentes de caminho que mantém um alvo dentro de uma fronteira |
| Elicitation | Recurso do cliente para obter entrada do usuário durante uma operação MCP |
| Modo formulário | Entrada estruturada em banda usando um schema plano restrito |
| Modo URL | Interação fora de banda para fluxos sensíveis ou externos |
| MRTR | Resultado stateless `input_required` seguido de uma nova tentativa |
| `requestState` | Estado opaco ecoado exatamente e verificado quanto à integridade pelo servidor |
| Decline | Recusa explícita do usuário |
| Cancel | Dispensa ou interação incompleta sem aprovação |

## Compatibilidade legada

Para um par fixado em `2025-11-25`, `roots/list`, `notifications/roots/list_changed` e `elicitation/create` ao vivo iniciado pelo servidor ainda podem existir. Rotule esse adaptador como legado. Não permita que uma lista Root legada contorne a autorização do servidor e não carregue premissas de sessão de protocolo para dentro do handler moderno.

## Leitura adicional

- [MCP 2026-07-28 Elicitation](https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation)
- [MCP 2026-07-28 Multi Round-Trip Requests](https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr)
- [MCP 2026-07-28 Roots deprecation](https://modelcontextprotocol.io/specification/2026-07-28/client/roots)
- [MCP 2026-07-28 server discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover)
