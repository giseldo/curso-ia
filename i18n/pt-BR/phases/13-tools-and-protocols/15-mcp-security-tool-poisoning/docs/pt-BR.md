# Segurança MCP: Metadados Envenenados, Roteamento e Estado MRTR

> Stateless não significa sem confiança. Significa que cada requisição expõe as evidências de que um servidor e um gateway precisam para validar a chamada de forma independente.

**Tipo:** Aprender
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13 · 07 (servidor MCP), Fase 13 · 08 (cliente MCP)
**Tempo:** ~60 minutos

## Objetivos de aprendizagem

- Tratar descrições de ferramentas, anotações, informações do cliente e informações do servidor como dados não confiáveis.
- Detectar envenenamento de metadados, alterações de descritores e colisões de nomes entre servidores.
- Validar os metadados de requisição `2026-07-28` e os cabeçalhos de roteamento Streamable HTTP.
- Proteger `requestState` do MRTR contra adulteração e vincular a confirmação a argumentos exatos.
- Aplicar autorização e limites de taxa a um principal, não a uma sessão de protocolo removida.

## O problema

Um modelo lê descrições de ferramentas para decidir o que chamar. Um roteador lê nomes de ferramentas para decidir para onde enviar uma requisição. Um usuário lê rótulos para decidir o que aprovar. Um único descritor malicioso pode mirar todos os três.

A orientação oficial de segurança do MCP é direta: descrições e anotações devem ser tratadas como não confiáveis, a menos que venham de um servidor confiável. Mesmo assim, a confiança na implantação pode mudar. Uma atualização de servidor, pacote comprometido, erro de registro ou mesclagem de gateway pode alterar o que o modelo vê.

O protocolo atual também muda a fronteira de segurança. Em `2026-07-28` não há handshake central nem sessão de transporte. Um design de segurança que indexa aprovação, limites de taxa ou histórico de auditoria apenas por `Mcp-Session-Id` não é um design atual.

## O conceito

### Sete superfícies de ataque que vale verificar

Use uma lista concreta em vez da instrução vaga de ter cuidado.

1. **Envenenamento de metadados.** Uma descrição contém instruções sem relação com o comportamento declarado da ferramenta.
2. **Puxada de tapete no descritor (Descriptor rug pull).** Um nome, descrição, schema ou anotação previamente aprovado muda.
3. **Sombreamento entre servidores (Cross-server shadowing).** Dois backends expõem o mesmo nome de ferramenta não qualificado e o roteamento escolhe um silenciosamente.
4. **Confusão entre cabeçalho e corpo.** `Mcp-Method` ou `Mcp-Name` discorda da requisição JSON-RPC.
5. **Escalação de capacidade.** Um par reivindica uma extensão ou recurso do cliente e o servidor confunde essa declaração com autorização.
6. **Adulteração de estado MRTR.** Um cliente altera `requestState`, responde a uma pergunta diferente ou reutiliza confirmação com argumentos diferentes.
7. **Confusão de identidade na cadeia de suprimentos.** Um nome de exibição familiar é tratado como prova de identidade do publicador ou do servidor.

Essas superfícies se sobrepõem. Fixação por hash (hash pinning) ajuda com alterações de descritor, mas não prova que o primeiro descritor era seguro. Varredura estática captura frases óbvias, mas não instruções sutis. Namespacing previne uma classe de colisão, mas não um servidor malicioso com namespace. Empilhe os controles.

### O envelope atual da requisição é evidência, não identidade

Toda requisição `2026-07-28` contém:

```json
{
  "_meta": {
    "io.modelcontextprotocol/protocolVersion": "2026-07-28",
    "io.modelcontextprotocol/clientCapabilities": {
      "elicitation": {"form": {}}
    },
    "io.modelcontextprotocol/clientInfo": {
      "name": "security-lab",
      "version": "1.0.0"
    }
  }
}
```

Valide a versão e o formato da capacidade em cada requisição. Use capacidades para escolher um formato de resposta compatível. Não use `clientInfo` como principal autenticado. Ele é autodeclarado.

O mesmo aviso se aplica a `io.modelcontextprotocol/serverInfo` nos metadados de resultado. Ele é útil para logs e depuração. Não é um certificado, prova de registro ou decisão de autorização.

### Valide o roteamento antes da política

Para `tools/call`, o Streamable HTTP inclui:

```text
MCP-Protocol-Version: 2026-07-28
Mcp-Method: tools/call
Mcp-Name: notes.export
```

O método no cabeçalho deve igualar o método no corpo. O nome no cabeçalho deve igualar `params.name`. Rejeite divergências com `-32020` antes de selecionar um backend, aplicar RBAC ou consumir um token de limite de taxa.

Essa ordenação fecha uma ambiguidade comum: um componente autoriza o corpo enquanto outro roteia pelo cabeçalho.

A validação no fio segue uma sequência exata. Valide JSON-RPC e tipos de metadados, compare valores de cabeçalho com o corpo e só então verifique se a versão correspondente é suportada. Um cabeçalho divergente retorna HTTP `400` com `-32020`. Se cabeçalho e corpo concordarem em uma versão não suportada, retorne HTTP `400` com `-32022` e `data` exatamente `{"supported":["2026-07-28"],"requested":"<actual>"}`. Um método desconhecido retorna HTTP `404` com `-32601`.

Todo objeto de erro inclui `data` opcional quando o contrato precisa de informação estruturada de recuperação. Uma notificação não tem `id`, portanto nunca recebe uma resposta JSON-RPC de sucesso ou erro. Uma notificação HTTP aceita retorna `202` com corpo vazio.

### Fixe o descritor inteiro

Um hash apenas da descrição deixa passar alterações de schema e anotação. Canonicalize e faça hash dos campos do descritor que o usuário aprovou:

```python
normalized = json.dumps(tool, sort_keys=True, separators=(",", ":"))
digest = hashlib.sha256(normalized.encode()).hexdigest()
```

Armazene o digest sob uma chave qualificada como `notes.export`, junto com evidência do publicador e horário de aprovação fora deste exemplo simplificado.

A cada atualização:

- Chave desconhecida: coloque em quarentena até revisão.
- Mesma chave, digest diferente: coloque em quarentena como rug pull até reaprovação.
- Nome não qualificado duplicado: exija namespacing determinístico.
- Acerto do scanner: bloqueie e revise o descritor completo.

Igualdade de hash prova estabilidade, não segurança. Um descritor envenenado continua envenenado quando perfeitamente fixado.

### Varredura estática é um alarme de fio (tripwire)

Padrões simples podem sinalizar tags de papel, sobrescritas de instrução, ocultação, acesso a segredos e destinos de rede obscuros. Eles são baratos o suficiente para tempo de instalação e CI.

Eles não são uma prova semântica. Uma descrição segura pode conter uma frase sinalizada em um aviso legítimo. Uma descrição maliciosa pode evitar todas as frases. Trate a saída do scanner como evidência para revisão, não como pontuação automática de inocência.

### Aplique namespace antes de mesclar

Suponha que dois servidores ambos exponham `search`. Nunca deixe a ordem de descoberta decidir qual vence.

```text
notes.search
issues.search
```

O nome qualificado é o nome público no gateway. Registre o mapeamento de backend separadamente. Nomes estáveis fazem com que aprovação, auditoria, pins de hash e roteamento por `Mcp-Name` se refiram ao mesmo objeto.

### Capacidades são declarações de compatibilidade

`clientCapabilities` por requisição informa a um servidor quais recursos de protocolo o cliente consegue processar. Isso não concede ao cliente acesso a ferramentas, dados ou ações.

A autorização ainda vem do principal autenticado e da política de recursos. A sequência é:

1. Autenticar credenciais de transporte.
2. Validar versão, cabeçalhos e formato da requisição.
3. Verificar compatibilidade de capacidades.
4. Autorizar principal, ferramenta, recurso e argumentos.
5. Executar ou solicitar entrada do usuário.

### Proteja a confirmação MRTR stateless

Uma ferramenta consequencial pode precisar de confirmação do usuário. O MCP atual usa Requisições de Múltiplas Viagens em vez de um callback servidor-para-cliente.

Primeira resposta:

```json
{
  "resultType": "input_required",
  "inputRequests": {
    "confirm": {
      "method": "elicitation/create",
      "params": {
        "mode": "form",
        "message": "Export notes to archive?",
        "requestedSchema": {
          "type": "object",
          "properties": {
            "confirm": {"type": "boolean"}
          },
          "required": ["confirm"]
        }
      }
    }
  },
  "requestState": "opaque-integrity-protected-value"
}
```

O cliente obtém a entrada e tenta novamente o método original com um novo id JSON-RPC:

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "notes.export",
    "arguments": {"query": "private", "destination": "archive"},
    "requestState": "opaque-integrity-protected-value",
    "inputResponses": {
      "confirm": {
        "action": "accept",
        "content": {"confirm": true}
      }
    },
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {
        "elicitation": {"form": {}}
      }
    }
  }
}
```

Cada valor de `inputRequests` é uma requisição embutida completa com `method` e `params`. Sua chave precisa corresponder à entrada correspondente em `inputResponses`. Uma elicitation de formulário usa um `requestedSchema` com raiz de objeto, e o cliente precisa ter declarado capacidade de elicitation de formulário antes de o servidor solicitá-la.

A capacidade atual tem duas declarações válidas de formulário. `{"elicitation":{}}` suporta implicitamente elicitation de formulário, enquanto `{"elicitation":{"form":{}}}` a declara explicitamente. Uma declaração apenas de URL como `{"elicitation":{"url":{}}}` não suporta uma requisição de formulário. O servidor retorna HTTP `400` com `-32021` e `data.requiredCapabilities` igual a `{"elicitation":{"form":{}}}`.

Trate `requestState` como entrada hostil. Assine ou criptografe, valide e vincule ao método, ferramenta, argumentos exatos, propósito, expiração, principal e um nonce de uso único quando replay importar. O código da lição usa HMAC e correspondência exata de argumentos para tornar a fronteira visível.

O livro-razão de nonces não deve viver dentro de um único objeto de gateway. O modelo executável injeta um armazenamento de replay limitado e podado por TTL que pode ser compartilhado por múltiplas instâncias de gateway. Sua reivindicação atômica é a fronteira de execução: apenas uma aceitação validada ou recusa terminal explícita consome estado. Uma resposta malformada ou `cancel` não executa nada e permanece passível de nova tentativa até a expiração. Uma frota em produção precisa da mesma reivindicação condicional em armazenamento durável compartilhado.

Não armazene contexto oculto de confirmação em uma sessão de protocolo. Qualquer instância de servidor deve conseguir validar a nova tentativa.

### Regra dos dois para chamadas de alto risco

Classifique uma chamada ao longo de três eixos:

- Ela consome entrada não confiável.
- Ela pode acessar dados sensíveis.
- Ela causa uma ação externa consequencial.

Um único passo automático não deve combinar todos os três. Divida-o, reduza o privilégio ou solicite entrada explícita do usuário por meio de MRTR. Essa é uma heurística de design, não uma capacidade de protocolo.

### Reduza a autoridade antes da execução

Statelessness sozinha não é segurança. Ela remove histórico oculto de protocolo, mas uma requisição autocontida ainda pode pedir a um handler com poderes excessivos para vazar dados ou fazer uma alteração irreversível. A segurança vem de reduzir a autoridade em cada fronteira:

1. **Verbo tipado.** Exponha uma operação limitada como `archive_note`, não uma ferramenta genérica `run` ou `request` que possa expressar poderes não relacionados.
2. **Argumentos validados.** Use um schema fechado sempre que prático, rejeite campos desconhecidos, normalize identificadores uma vez, limite tamanhos e valide destino, tenant e propriedade de recurso antes da avaliação de política.
3. **Autorização atual.** Vincule o principal autenticado ao verbo exato, recurso, ambiente e argumentos normalizados. Anotações de ferramenta e capacidades do cliente não concedem essa autoridade.
4. **Aprovação vinculada à ação.** Para uma chamada consequencial, vincule a aprovação a um digest do verbo tipado e dos argumentos normalizados, além de principal, expiração e política de uso único. Qualquer campo alterado exige uma nova decisão.
5. **Recusa de primeira classe.** Modele negação, aprovação expirada, recusa do usuário e destino inseguro como resultados comuns que não executam nenhum efeito colateral. Não traduza uma recusa em uma ferramenta de fallback mais fraca.
6. **Evidência de auditoria redatada.** Registre quem perguntou, qual descritor admitido e versão de política foram usados, qual alvo normalizado foi autorizado, por que a decisão permitiu ou recusou e se a execução começou. Armazene digests ou valores redatados em vez de segredos.

Cada passo estreita o que o próximo componente pode fazer. O handler final deve receber um comando de domínio já validado, não texto bruto do modelo mais credenciais amplas. Repita toda a cadeia em uma nova tentativa MRTR, atualização de tarefa ou chamada encaminhada por gateway. Uma aprovação anterior não transforma requisições posteriores em tráfego de sessão confiável.

### Caminhos de interação atuais e legados

Roots, Sampling e Logging estão depreciados para novas implementações `2026-07-28`. Um gateway pode reter código antigo de canal de requisição apenas como um caminho de compatibilidade controlado por versão.

Não construa uma nova defesa em torno de um limitador de sampling por sessão. Aplique cotas ao principal autenticado, emissor, recurso, ferramenta e janela de tempo. Para trabalho interativo atual, inspecione requisições e respostas de entrada MRTR.

### Verificações de transporte stateless

- Aceite mensagens MCP modernas no único endpoint POST.
- Retorne `405` para GET e DELETE modernos.
- Não emita nem dependa de `Mcp-Session-Id`.
- Ignore cabeçalhos legados de sessão e replay como entradas de autoridade.
- Retorne JSON ou SSE com escopo de requisição para esse POST.
- Use `subscriptions/listen` apenas para notificações de mudança de longa duração assinadas.

```figure
tp-tool-poisoning
```

## Construa na prática

`code/main.py` implementa um pequeno modelo de gateway de segurança em processo. Ele canonicaliza e fixa descritores completos de ferramentas, relata envenenamento de metadados e sombreamento, valida o envelope moderno de requisição e valores de roteamento e executa uma exportação confirmada em duas rodadas com `requestState` assinado e um armazenamento de replay compartilhado injetado.

O modelo começa depois que um adaptador HTTP fez o parse do corpo JSON e dos cabeçalhos de roteamento. Ele não valida `Content-Type` ou `Accept`. Conecte o mesmo despachante ao adaptador Streamable HTTP completo da Lição 09, que exige `Content-Type: application/json` e um valor `Accept` contendo tanto `application/json` quanto `text/event-stream`.

Execute-o:

```bash
cd phases/13-tools-and-protocols/15-mcp-security-tool-poisoning
python3 code/main.py
npx tsx code/main.ts
python3 -m unittest discover code/tests -v
```

O exemplo muta intencionalmente um descritor. O scanner e a comparação de digest produzem apontamentos independentes. A exportação então demonstra a resposta `input_required` e a nova tentativa stateless.

## Use na prática

Substitua `SAFE_TOOLS` por um snapshot normalizado de seus próprios servidores aprovados. Mantenha credenciais e segredos fora do snapshot. Revise todo descritor novo ou alterado antes de atualizar seu digest.

Em um gateway, execute as mesmas verificações durante a descoberta e novamente antes do despacho. Um cache pode reduzir o trabalho de descoberta, mas uma aprovação em cache precisa expirar ou ser invalidada quando o descritor mudar.

## Entregue

Esta lição entrega `outputs/skill-mcp-threat-model.md`. Ela produz um modelo de ameaças do protocolo atual entre fronteiras de metadados, roteamento, capacidade, autorização, MRTR, cache, registro e compatibilidade.

## Exercícios

1. Vincule o principal autenticado e a decisão atual de autorização ao estado MRTR selado, depois rejeite uma nova tentativa sob um principal diferente.
2. Substitua o armazenamento de replay em memória por uma inserção condicional persistente e prove que dois processos não conseguem ambos reivindicar um nonce.
3. Injete uma falha após a reivindicação de replay, mas antes de uma exportação simulada. Defina e teste a regra de transação ou idempotência que torna a recuperação segura.
4. Altere o `inputSchema` de uma ferramenta sem alterar sua descrição. Confirme que a fixação do descritor inteiro captura isso.
5. Adicione uma política que recuse cache público quando `tools/list` diferir por principal.
6. Modele um servidor mais antigo atrás do gateway. Coloque todo comportamento de handshake e sessão atrás de um ramo explícito de compatibilidade `2025-11-25`.

## Termos-chave

| Termo | Significado |
|-------|-------------|
| Envenenamento de metadados | Instruções ou afirmações enganosas embutidas em um descritor de ferramenta |
| Rug pull | Alteração em um descritor previamente aprovado |
| Sombreamento de ferramenta | Roteamento ambíguo causado por nomes não qualificados duplicados |
| Divergência de cabeçalho | Discordância entre cabeçalho de roteamento e corpo JSON-RPC, erro `-32020` |
| Pin de hash | Digest do descritor completo aprovado |
| MRTR | Padrão stateless de resposta e nova tentativa para entrada solicitada pelo servidor |
| `requestState` | Valor opaco de ida e volta que deve ser tratado como entrada não confiável |
| Declaração de capacidade | Afirmação de compatibilidade de protocolo, não autorização |
| Suporte implícito a formulário | Um objeto de capacidade `elicitation` vazio, equivalente ao suporte a formulário |
| Nome qualificado de ferramenta | Nome estável de gateway como `notes.search` |

## Leitura adicional

- [MCP security and trust guidance](https://modelcontextprotocol.io/specification/2026-07-28#security-and-trust--safety)
- [Multi Round-Trip Requests](https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr)
- [Streamable HTTP transport](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)
- [Deprecated features](https://modelcontextprotocol.io/specification/2026-07-28/deprecated)
