# Construindo um Servidor MCP: Python e TypeScript Stateless

> Um servidor MCP moderno não se lembra de um handshake. Ele valida os metadados em cada requisição, executa um handler e retorna um resultado tipado.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13, Lição 06
**Tempo:** ~85 minutos

## Objetivos de aprendizagem

- Implementar o método obrigatório `server/discover` para o MCP `2026-07-28`.
- Validar a versão do protocolo e as capacidades do cliente em cada requisição.
- Expor ferramentas, recursos e prompts com ordenação determinística de listas.
- Retornar `resultType`, identidade do servidor e dicas de cache nos resultados corretos.
- Servir o mesmo contrato stateless sobre stdio delimitado por nova linha em Python e TypeScript.

## O problema

Um servidor que armazena capacidades do cliente após a primeira mensagem é fácil de construir e difícil de operar. O mesmo processo pode atender clientes sequenciais. Uma requisição remota pode cair em um worker diferente. Uma declaração de capacidade obsoleta pode vazar comportamento entre fronteiras de autorização.

O MCP `2026-07-28` resolve a parte de protocolo desse problema tornando cada requisição autodescritiva. Sua aplicação ainda pode manter notas duráveis, jobs ou alças de estado explícitas. O que ela não pode manter é estado de protocolo oculto que altere como uma requisição posterior é decodificada.

Esta lição constrói um servidor de notas duas vezes. As versões em Python e TypeScript usam apenas suas bibliotecas padrão para o núcleo do protocolo. Ambas expõem os mesmos métodos e impõem o mesmo contrato no fio.

## O conceito

### O loop moderno de despacho

```text
read one JSON-RPC line
parse the envelope
if it is a notification, do not respond
validate params._meta for this request
route by method
wrap success with resultType and serverInfo
write one JSON-RPC response line
forget request-scoped metadata
```

Três regras de stdio ainda importam:

- Escreva apenas mensagens JSON-RPC para stdout. Envie diagnósticos para stderr.
- Delimite mensagens com uma nova linha e faça flush de cada resposta.
- Encerre prontamente quando stdin atingir EOF.

O tempo de vida do processo é um tempo de vida de transporte. Não é uma sessão MCP moderna.

### Validação de requisição

Toda requisição precisa ter:

```json
{
  "params": {
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {},
      "io.modelcontextprotocol/clientInfo": {
        "name": "notes-client",
        "version": "1.0.0"
      }
    }
  }
}
```

Os dois primeiros campos são obrigatórios. `clientInfo` é recomendado. Valide um formato de identidade presente, mas não o trate como autenticação.

Se a versão não for suportada, retorne o código `-32022` com `requested` e `supported`. Metadados de requisição ausentes são parâmetros inválidos, código `-32602`. Nunca preencha campos ausentes a partir de uma chamada anterior.

### Descoberta obrigatória

Servidores modernos precisam implementar `server/discover`. Um resultado de descoberta completo inclui versões modernas suportadas, capacidades, instruções opcionais, dicas de cache e identidade do servidor em `_meta` do resultado:

```json
{
  "resultType": "complete",
  "supportedVersions": ["2026-07-28"],
  "capabilities": {
    "tools": {"listChanged": false},
    "resources": {"listChanged": false, "subscribe": false},
    "prompts": {"listChanged": false}
  },
  "ttlMs": 3600000,
  "cacheScope": "public",
  "_meta": {
    "io.modelcontextprotocol/serverInfo": {
      "name": "notes-server",
      "version": "2.0.0"
    }
  }
}
```

A descoberta não desbloqueia o servidor. Um cliente pode chamar `tools/list` sem chamar a descoberta porque `tools/list` já carrega os mesmos metadados de requisição.

### Ferramentas (Tools)

`tools/list` retorna uma lista determinística de descritores de ferramentas. A ordenação estável melhora o cache de respostas e mantém o contexto do modelo estável. O resultado também exige `ttlMs` e `cacheScope`.

`tools/call` retorna blocos de conteúdo e `isError`. Use um erro JSON-RPC quando o envelope do protocolo ou os parâmetros do método forem inválidos. Use `isError: true` quando uma invocação válida de ferramenta executa, mas a própria ferramenta falha.

Anotações de ferramentas continuam sendo dicas, não imposição:

- `readOnlyHint`
- `destructiveHint`
- `idempotentHint`
- `openWorldHint`

O host deve usá-las para confirmação e apresentação. O servidor ainda precisa impor autorização real.

### Recursos (Resources)

`resources/list` retorna descritores de URI estáveis. `resources/read` retorna conteúdos tipados. Ambos são cacheáveis em `2026-07-28`, portanto ambos incluem `ttlMs` e `cacheScope`.

Use `cacheScope: "private"` para dados de notas específicos do usuário. Um cache compartilhado não deve reutilizar uma resposta privada entre contextos de autorização.

A entrega moderna de mudanças não usa `resources/subscribe`. Um cliente abre `subscriptions/listen` e solicita `resourceSubscriptions` ou categorias de mudança de lista. A Lição 10 constrói esse fluxo.

### Prompts

`prompts/list` é cacheável e determinístico. `prompts/get` renderiza um prompt nomeado com argumentos. O resultado renderizado do prompt é completo, mas não é um dos resultados cacheáveis de lista ou leitura que exige dicas de cache.

### Todo resultado bem-sucedido é tipado

Os exemplos usam um único wrapper para todo sucesso:

```python
def complete(payload):
    return {
        "resultType": "complete",
        **payload,
        "_meta": {SERVER_INFO_KEY: SERVER_INFO},
    }
```

Handlers de lista, leitura e descoberta adicionam `ttlMs` mais `cacheScope`. Centralizar esse wrapper evita que um handler omita silenciosamente campos modernos de resultado.

### Sem requisições iniciadas pelo servidor

Um servidor moderno pode enviar notificações relacionadas a uma requisição do cliente, ou notificações em um stream `subscriptions/listen` aberto pelo cliente. Ele não deve enviar sua própria requisição JSON-RPC.

Quando um handler precisa de entrada de sampling, elicitation ou roots, ele retorna um resultado `input_required`. O cliente atende às requisições de entrada embutidas e tenta novamente o método original com um novo id de requisição. A Lição 11 cobre esse padrão de Requisição de Múltiplas Viagens (Multi Round-Trip Request).

### Compatibilidade legada explícita

Um servidor de dupla era também pode implementar o handshake `2025-11-25` em um ramo legado claramente separado. Ele escolhe o comportamento moderno quando os campos modernos obrigatórios em `_meta` estão presentes e o comportamento legado quando recebe `initialize`.

Não passe uma requisição `2026-07-28` pelo caminho de handshake legado. Não carimbe campos modernos de `resultType` em resultados de inicialização legada. O código desta lição é deliberadamente apenas moderno para que seus invariantes permaneçam visíveis.

```figure
t3-dispatch-loop
```

## Use na prática

Execute a demonstração finita e os testes do servidor Python:

```bash
cd code
python3 main.py --demo
python3 -m unittest discover tests -v
```

Execute o port em TypeScript com um executor TypeScript:

```bash
npx tsx main.ts --demo
```

A demonstração envia `server/discover`, lista cada primitiva, invoca ferramentas e mostra um erro de versão não suportada. Toda requisição moderna repete metadados. Todo sucesso inclui identidade do servidor.

## Entregue

Esta lição entrega `outputs/skill-mcp-server-scaffolder.md`. Ela produz um plano de servidor moderno com contrato de descoberta, validação por requisição, listas cacheáveis determinísticas e um adaptador legado isolado opcional.

## Exercícios

1. Remova as capacidades de uma requisição e prove que o servidor não reutiliza a declaração da requisição anterior.
2. Inverta a ordem de inserção de `TOOLS`, `PROMPTS` e notas. Confirme que todos os resultados de lista permanecem estáveis.
3. Adicione uma ferramenta destrutiva `notes_delete` e exija uma verificação de autorização dentro do executor. Mantenha `destructiveHint` apenas como dica de UX.
4. Adicione `resources/templates/list` com `ttlMs`, `cacheScope` e ordenação determinística.
5. Construa um adaptador legado separado para `2025-11-25`. Adicione testes provando que uma requisição moderna nunca entra nele.

## Termos-chave

| Termo | Significado |
|-------|-------------|
| Servidor stateless | Trata cada requisição a partir de seus próprios metadados sem memória de sessão de protocolo |
| `server/discover` | Método moderno obrigatório que anuncia versões e capacidades |
| Resultado completo | Resultado moderno bem-sucedido com `resultType: "complete"` |
| Resultado cacheável | Resultado de descoberta, lista ou leitura de recurso com `ttlMs` e `cacheScope` |
| Lista determinística | O mesmo registro lógico produz a mesma ordem de itens |
| Identidade do servidor | `io.modelcontextprotocol/serverInfo` recomendado em `_meta` do resultado |
| Erro de ferramenta | Chamada de ferramenta válida que retorna conteúdo com `isError: true` |
| Erro de protocolo | Requisição JSON-RPC ou MCP inválida retornada via `error` |

## Leitura adicional

- [MCP Specification 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/)
- [MCP Server Discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover)
- [MCP Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)
- [MCP Resources](https://modelcontextprotocol.io/specification/2026-07-28/server/resources)
- [MCP Prompts](https://modelcontextprotocol.io/specification/2026-07-28/server/prompts)
- [MCP stdio Transport](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio)
