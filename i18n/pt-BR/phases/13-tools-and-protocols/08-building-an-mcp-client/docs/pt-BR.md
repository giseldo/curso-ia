# Construindo um Cliente MCP: Descoberta, Roteamento e Fallback de Dupla Era

> Um cliente MCP moderno repete seu contrato em cada requisição. Sua decisão de compatibilidade mais difícil é saber quando um servidor antigo é realmente antigo e quando um servidor moderno está relatando um erro corrigível.

**Tipo:** Construir
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13, Lição 07
**Tempo:** ~85 minutos

## Objetivos de aprendizagem

- Construir toda requisição MCP `2026-07-28` com metadados atuais.
- Sondar servidores stdio com `server/discover` e selecionar uma versão mutuamente suportada.
- Autorizar uma sonda legada limitada apenas para pares explicitamente permitidos na allowlist.
- Aceitar uma era legada somente após validar um resultado positivo de `initialize` para uma revisão suportada.
- Mesclar listas determinísticas de ferramentas sem sobrescrever colisões silenciosamente.
- Rotear chamadas para o par dono de cada ferramenta sem inventar sessões de protocolo.

## O problema

Um host de agente geralmente conversa com mais de um servidor MCP. Ele precisa descobrir cada servidor, mesclar catálogos de ferramentas, resolver nomes duplicados, rotear chamadas e se recuperar de falhas de transporte.

A revisão `2026-07-28` torna o estado estacionário mais simples porque cada requisição é autocontida. A compatibilidade torna a inicialização mais sutil. Um cliente pode encontrar:

- um servidor moderno que suporta a versão preferida;
- um servidor moderno que retorna um erro reconhecido de versão ou cabeçalho;
- um servidor legado que nunca ouviu falar de `server/discover`;
- um servidor legado que permanece silencioso até receber `initialize`.

Tratar todo erro de sonda como legado é perigoso. Uma requisição moderna malformada, um servidor sobrecarregado, um processo morto e um servidor antigo podem todos produzir o mesmo timeout ou fechamento de conexão. Esses sinais são ambíguos. O cliente precisa combinar intenção explícita do operador com evidência positiva de protocolo antes de escolher a era legada.

## O conceito

### Um par (peer), não uma sessão de protocolo

Mantenha um registro de par de transporte para cada processo de servidor ou endpoint:

- alça de transporte ou função de envio;
- era de protocolo e versão selecionadas;
- últimas capacidades de servidor descobertas;
- última lista determinística de ferramentas;
- ids de requisição pendentes para correlação;
- saúde do transporte.

Isso é contabilidade do cliente. Não é estado de sessão de protocolo. No MCP moderno, o servidor ainda recebe versão e capacidades atuais em cada requisição.

### Construa toda requisição moderna do zero

```python
def modern_request(request_id, method, params, version, capabilities):
    return {
        "jsonrpc": "2.0",
        "id": request_id,
        "method": method,
        "params": {
            **params,
            "_meta": {
                "io.modelcontextprotocol/protocolVersion": version,
                "io.modelcontextprotocol/clientCapabilities": capabilities,
                "io.modelcontextprotocol/clientInfo": CLIENT_INFO,
            },
        },
    }
```

Não anexe metadados uma única vez a um objeto de conexão assumindo que chegaram ao fio. Carimbe e inspecione a requisição final serializada.

### Descoberta moderna

`server/discover` retorna versões suportadas, capacidades do servidor, instruções, dicas de cache e identidade recomendada do servidor. Um cliente escolhe a maior versão moderna mutuamente suportada.

A descoberta é opcional para um cliente apenas moderno, mas é recomendada no stdio. Alguns servidores legados aceitam uma operação antes da inicialização, então enviar `tools/list` primeiro pode produzir um sucesso ambíguo. `server/discover` cria uma fronteira de era limpa.

### A sonda de compatibilidade stdio

Um cliente stdio de dupla era envia `server/discover` com seus metadados modernos preferidos antes de qualquer outra requisição. Há três classes de resultado:

1. **DiscoverResult.** O servidor é moderno. Selecione uma versão mutuamente suportada e continue com metadados por requisição.
2. **Erro moderno reconhecido.** O servidor é moderno. Para `-32022`, escolha em `data.supported` e tente novamente com um novo id de requisição. Para erros de cabeçalho ou capacidade, corrija a requisição. Não envie `initialize`.
3. **Sinal ambíguo.** Um erro JSON-RPC não reconhecido, timeout, fechamento de conexão ou resposta vazia não identifica uma era. Falhe de forma fechada (fail closed), a menos que aquele par exato esteja configurado para compatibilidade legada.

Erros modernos de protocolo reconhecidos incluem:

- `-32020` HeaderMismatch
- `-32021` MissingRequiredClientCapability
- `-32022` UnsupportedProtocolVersion

Erros modernos reconhecidos continuam sendo modernos mesmo quando o par está na allowlist legada. Uma vez que um servidor prova que entende o vocabulário moderno de erros, enviar `initialize` seria um downgrade.

Não trate `-32601` como evidência legada positiva. Ele apenas torna um par explicitamente na allowlist elegível para uma sonda legada. A mesma regra se aplica a timeout, fechamento de conexão ou resposta vazia.

### Allowlist é intenção do operador, não evidência

A compatibilidade legada precisa ser uma propriedade explícita de uma configuração de par fixada:

```python
client.add_server("archive", archive_transport, allow_legacy=True)
```

Vincule essa escolha ao comando ou endpoint configurado. Não use um curinga que permita a um servidor arbitrário optar por semânticas mais fracas. Um par sem `allow_legacy=True` falha após um resultado de descoberta ambíguo e nunca recebe `initialize`.

A allowlist concede permissão para sondar. Ela não seleciona a era. O cliente envia um `initialize` sob um prazo imposto pelo transporte e, então, exige tudo o que segue:

- uma resposta JSON-RPC `2.0` com o id de requisição correspondente;
- exatamente um `result` e nenhum `error`;
- um `protocolVersion` no conjunto de revisões legadas configurado pelo cliente;
- um campo `capabilities` com valor de objeto;
- um objeto `serverInfo` com campos string não vazios `name` e `version`.

Timeout, fechamento de conexão, resposta de erro, resultado malformado, id divergente ou revisão não suportada falham de forma fechada. Somente um resultado positivo estruturalmente válido seleciona a era legada. O código passa `legacy_probe_timeout_ms` para o adaptador de transporte; um adaptador real de stdio ou HTTP precisa impor esse prazo em vez de apenas registrá-lo.

Faça cache da era selecionada para o par de transporte. Não sonde novamente antes de cada chamada.

### Legado é um ramo de compatibilidade

Uma vez que a sonda limitada retorna evidência legada positiva válida, o cliente usa a versão legada selecionada exatamente como definida por aquela revisão:

1. Verifique o envelope de resposta e o id de correlação.
2. Verifique se a revisão negociada está no conjunto legado configurado.
3. Registre as capacidades validadas e a identidade do servidor.
4. Envie `notifications/initialized` somente após todas as verificações passarem.
5. Use formatos de requisição legados durante aquele tempo de vida de transporte.

Esse ramo existe para interoperabilidade com pares conhecidos. Não é o design padrão para novos servidores ou novas requisições. Se o transporte reiniciar ou seu endpoint mudar, descarte o cache de era do par e negocie novamente.

### Descobrindo e fazendo cache de ferramentas

Para cada par ativo, chame `tools/list`. Um resultado moderno inclui `resultType`, `ttlMs` e `cacheScope`. Honre a dica de frescor dentro do contexto de autorização correto. Busque novamente após expiração ou um evento assinado de mudança de lista.

Clientes precisam tratar um `resultType` ausente de um servidor legado como `"complete"`. Não exija campos modernos de cache em uma resposta de uma era anterior negociada.

O servidor deve retornar ordenação determinística. O cliente também deve ordenar antes de mesclar para que a ordem do registro local não dependa do tempo de inicialização do processo.

### Mesclagem de namespace segura contra colisões

Dois servidores podem ambos expor `search`. Escolha uma política declarada:

1. **Prefixar na colisão.** Mantenha o primeiro nome canônico e exponha colisões posteriores como `<server>/<tool>`.
2. **Rejeitar na colisão.** Não carregue a duplicata e exponha um erro claro de configuração.
3. **Sobrescrita silenciosa.** Nunca use isso. Esconde qual servidor recebe uma ação selecionada pelo modelo.

Armazene tanto o nome canônico quanto o nome local. O modelo vê o nome canônico. O `tools/call` de saída usa o nome local que o servidor dono declarou.

### Roteando uma chamada

O roteamento é uma busca pura:

```text
canonical tool name
  -> peer name + local tool name
  -> new JSON-RPC request id
  -> modern request metadata or explicit legacy shape
  -> matching response id
```

Não envie uma chamada quando seu transporte dono estiver indisponível. Reconecte ou reinicie o transporte, depois execute novamente a descoberta e `tools/list`. Requisições modernas em voo perdidas em um transporte quebrado podem ser tentadas novamente com um novo id JSON-RPC quando a política de segurança da operação permitir.

### Notificações e assinaturas

Mudanças modernas de listas e recursos chegam apenas em um stream `subscriptions/listen` aberto pelo cliente. O cliente envia o filtro de notificação, aguarda `notifications/subscriptions/acknowledged` e correlaciona eventos com o id da requisição de escuta nos metadados da notificação.

Ao desconectar, abra uma nova requisição de escuta e busque novamente as listas ou recursos relevantes. Streams modernos não retomam com `Last-Event-ID`.

### Sem requisições iniciadas pelo servidor

Servidores modernos não chamam o cliente com requisições JSON-RPC independentes para sampling, elicitation ou roots. Eles retornam `input_required`, e o cliente tenta novamente a requisição original após atender às requisições de entrada embutidas.

Não bloqueie o leitor de respostas do par enquanto atende à entrada. Preserve a correlação e crie um novo id JSON-RPC para a nova tentativa.

```figure
tp-client-merge
```

## Use na prática

`code/main.py` usa funções de par em processo para que as decisões de protocolo permaneçam visíveis. Ele se conecta a dois pares modernos e um par legado intencionalmente na allowlist, depois mescla e roteia suas ferramentas. O chamável de transporte recebe um orçamento de timeout para que o ramo de compatibilidade não possa esconder uma sonda sem limite.

```bash
cd code
python3 main.py
npx tsx main.ts
python3 -m unittest discover tests -v
```

Os testes provam fronteiras que demonstrações normais deixam passar:

- requisições modernas repetem metadados;
- `-32022` tenta novamente a descoberta moderna sem inicialização;
- erros modernos reconhecidos nunca fazem downgrade, mesmo para um par na allowlist;
- timeouts, fechamentos de conexão, respostas vazias e erros não reconhecidos não disparam `initialize` sem uma allowlist;
- um par na allowlist se torna legado somente após um resultado de `initialize` válido e suportado;
- resultados legados malformados e não suportados deixam o par indisponível;
- uma era selecionada com sucesso fica em cache pelo tempo de vida do transporte.

## Entregue

Esta lição entrega `outputs/skill-mcp-client-harness.md`. Ela estrutura o carimbo moderno de requisições, negociação de era stdio, mesclagem determinística de namespace, roteamento e um ramo de compatibilidade legada fail-closed.

## Exercícios

1. Faça um servidor simulado retornar `-32022` sem versão mutuamente suportada. Confirme que o cliente falha em vez de enviar `initialize`.
2. Coloque um servidor legado simulado na allowlist, faça sua sonda limitada de `initialize` dar timeout e prove que o par permanece `unknown` e indisponível.
3. Adicione listas de ferramentas `cacheScope: "private"` para dois contextos de autorização. Confirme que o cliente nunca compartilha o resultado em cache de um contexto com o outro.
4. Altere a política de colisão para rejeição e faça a inicialização falhar com os nomes de ambos os pares no erro.
5. Adicione um simulador finito de `subscriptions/listen`. Na perda do stream, escute novamente com um novo id de requisição e busque novamente as ferramentas.

## Termos-chave

| Termo | Significado |
|-------|-------------|
| Par (Peer) | Registro do lado do cliente para um transporte de servidor e seus dados descobertos |
| Era de protocolo | Metadados modernos por requisição ou semântica de inicialização legada |
| Sonda de descoberta | `server/discover` inicial usado para identificar a era stdio |
| Erro moderno reconhecido | Erro que prova comportamento moderno e proíbe fallback legado |
| Allowlist legada | Configuração do operador permitindo uma sonda de compatibilidade limitada para um par fixado |
| Evidência legada positiva | Resultado `initialize` válido e correlacionado para uma revisão legada explicitamente suportada |
| Namespace mesclado | Nomes canônicos de ferramentas entre todos os pares ativos |
| Política de colisão | Regra de prefixar ou rejeitar para nomes duplicados de ferramentas |
| Cache de era | Comportamento moderno ou legado selecionado armazenado para um par de transporte |
| Recuperação de transporte | Reiniciar ou reconectar, redescobrir, relistar e tentar novamente com segurança com um novo id |

## Leitura adicional

- [MCP Specification 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/)
- [MCP Server Discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover)
- [MCP stdio Transport](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio)
- [MCP Versioning](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning)
- [MCP Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)
