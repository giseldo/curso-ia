---
id: legacy-probe-fail-closed
title: Quando um servidor antigo é realmente antigo
card: protocols
kind: design
level: 3
roles: [agentic-ai-engineer, forward-deployed-ai-engineer]
rounds: [system-design, design-review]
tags: [mcp, client, stdio, legacy, discovery, fail-closed]
minutes: 12
lessons: [phases/13-tools-and-protocols/08-building-an-mcp-client]
manuals: []
practice: []
cheatsheet: [mcp-client-transports]
related: [protocols/stateless-request-metadata, protocols/post-only-streamable-http]
updated: 2026-11-03
---

Seu host de agente inicia vários servidores MCP sobre stdio. Um é atual. Um é um servidor antigo de arquivo morto que entende apenas `initialize`. Um é atual, mas demora para subir. Um colega propõe uma regra simples: envie `server/discover` e, em qualquer erro ou timeout, envie `initialize`. Projete a inicialização para que o servidor lento nunca sofra downgrade e o servidor antigo continue funcionando.

## Short answer

Trate um sinal ambíguo como ambíguo. Um timeout, um fechamento de conexão, uma resposta vazia ou um erro não reconhecido não identifica uma era, então o cliente falha fechado a menos que aquele par exato esteja configurado com `allow_legacy=True`. Um erro moderno reconhecido como `-32022` prova que o servidor é atual e proíbe `initialize`. Para o par legado na allowlist, envie um único `initialize` sob um prazo imposto pelo transporte e selecione a era legada apenas após um resultado positivo estruturalmente válido.

## Full answer

### Três classes de desfecho para a sonda

| Desfecho de `server/discover` | Significado | Próximo passo |
|---|---|---|
| um `DiscoverResult` | servidor atual | escolha a maior versão suportada por ambos e continue com metadados por requisição |
| um erro moderno reconhecido | servidor atual | corrija a requisição ou tente novamente uma versão anunciada; nunca envie `initialize` |
| um sinal ambíguo | desconhecido | falhe fechado, a menos que este par fixado permita uma sonda legada limitada |

Erros modernos reconhecidos são `-32020` HeaderMismatch, `-32021` MissingRequiredClientCapability e `-32022` UnsupportedProtocolVersion. Eles continuam modernos mesmo quando o par está na allowlist legada, porque um servidor que fala o vocabulário de erro moderno sofreria downgrade com `initialize`.

`-32601` não é evidência positiva de legado. Ele apenas torna um par explicitamente na allowlist elegível para uma sonda, e o mesmo vale para timeout, fechamento de conexão ou resposta vazia.

### A allowlist é intenção, não evidência

```python
client.add_server("archive", archive_transport, allow_legacy=True)
```

Vincule a escolha ao comando ou endpoint configurado. Um curinga deixaria um servidor arbitrário optar por semântica mais fraca. Um par sem a flag falha após um desfecho ambíguo e nunca recebe `initialize`.

### Evidência positiva de legado

O único `initialize` roda sob `legacy_probe_timeout_ms`, que um adaptador real precisa impor. O cliente então exige tudo isto:

- uma resposta JSON-RPC `2.0` com o id de requisição correspondente;
- exatamente um `result` e nenhum `error`;
- uma `protocolVersion` no conjunto de revisões legadas configurado no cliente;
- um `capabilities` com valor de objeto;
- um objeto `serverInfo` com strings não vazias `name` e `version`.

Qualquer outra coisa deixa o par como `unknown` e indisponível. Só depois que todas as checagens passam o cliente envia `notifications/initialized` e usa formatos legados de requisição pelo tempo de vida daquele transporte.

### Depois que a era é escolhida

Faça cache da era por par de transporte e não sonde antes de toda chamada. Quando o transporte reinicia ou o endpoint muda, descarte o cache e negocie novamente. Então chame `tools/list`, ordene o resultado antes de mesclar e aplique uma política declarada de colisão: prefixe duplicatas posteriores como `<server>/<tool>` ou rejeite a duplicata com ambos os nomes de par no erro. Nunca sobrescreva silenciosamente.

### Por que o servidor lento sobrevive

Sua primeira sonda dá timeout, o que é um sinal ambíguo. Ele não está na allowlist, então o cliente o marca como indisponível em vez de enviar `initialize`. Uma tentativa posterior de `server/discover` tem sucesso e o par entra como servidor atual com a era correta.

## Follow-ups

- **Level 3:** O par de arquivo morto na allowlist responde `-32022` à descoberta. Qual era? Expected: atual; um erro moderno reconhecido proíbe a sonda legada, então escolha em `data.supported` e tente de novo com um novo id de requisição.
- **Level 3:** A sonda `initialize` dá timeout. Em qual estado o par fica? Expected: `unknown` e indisponível; nenhuma era é selecionada e `notifications/initialized` nunca é enviada.
- **Level 4:** Um servidor legado aceita `tools/list` antes da inicialização. Por que isso torna discovery-first mais seguro em stdio? Expected: o sucesso ambíguo esconderia a era; `server/discover` cria uma fronteira limpa de era antes de qualquer operação.
- **Level 4:** O processo de arquivo morto cai e reinicia. Você reutiliza a era legada em cache? Expected: não; descarte o cache par-era, redescubra, reliste, reabra assinaturas e tente de novo apenas operações seguras com novos ids.

## Wrong answers

- "Qualquer erro na descoberta significa que o servidor é antigo." Uma requisição malformada, um servidor sobrecarregado, um processo morto e um servidor antigo podem todos produzir o mesmo timeout ou fechamento.
- "Envie `initialize` primeiro; um servidor atual vai rejeitar." Enviar `initialize` para um servidor atual é um downgrade e nunca deve ser o caminho padrão.
- "Um erro method-not-found prova que o servidor é legado." Ele apenas torna um par na allowlist elegível para uma sonda limitada; a evidência positiva é um resultado válido de `initialize`.

## Taught in

A [lição de cliente](../../../phases/13-tools-and-protocols/08-building-an-mcp-client/) define os desfechos da sonda, a allowlist e o checklist de evidência positiva.
