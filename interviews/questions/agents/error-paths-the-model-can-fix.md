---
id: error-paths-the-model-can-fix
title: "Leia o registro: o que o modelo recebe no erro"
card: agents
kind: code-reading
level: 2
roles: [agentic-ai-engineer, ai-developer-relations-engineer]
rounds: [coding, screen]
tags: [tool-registry, json-schema, validation, json-pointer, self-correction]
minutes: 10
lessons: [phases/19-capstone-projects/21-tool-registry-schema-validation]
manuals: []
practice: [tool-call-parser]
cheatsheet: [tool-calling]
related: [agents/five-parts-of-an-agent-loop]
updated: 2026-11-03
---

Uma ferramenta é registrada com este schema, e o modelo envia os quatro conjuntos de argumentos abaixo. Para cada um, diga o que o registro retorna e por que o formato da resposta importa para o modelo.

```python
registry.register(
    name="db.get_user",
    schema={
        "type": "object",
        "required": ["id"],
        "properties": {
            "id": {"type": "integer"},
            "fields": {"type": "array", "items": {"type": "string", "enum": ["id", "name", "email"]}},
        },
    },
    handler=get_user,
)
cases = [
    {"id": 42, "fields": ["id", "name"]},
    {"id": "forty-two"},
    {"fields": ["id"]},
    {"id": 1, "fields": ["id", "phone"]},
]
```

## Short answer

O primeiro caso passa na validação e retorna um resultado Ok. O segundo retorna um erro em `/id` com a palavra-chave `type`, porque uma string não é um inteiro e o validador nunca faz coerção. O terceiro retorna um erro em `/id` com a palavra-chave `required`, porque a propriedade está ausente. O quarto retorna um erro em `/fields/1` com a palavra-chave `enum`, porque `phone` não é um valor permitido, e o caminho aponta para o elemento exato para que o modelo corrija aquele valor na próxima chamada.

## Full answer

### A travessia

O validador despacha por `type`. Para um objeto ele verifica `required` primeiro, depois percorre cada propriedade que tem schema. Para um array ele percorre cada elemento com o schema de `items` e anexa o índice ao caminho. Uma incompatibilidade de tipo interrompe a travessia naquele nó e reporta um único erro, para que um tipo errado não produza uma cascata de erros aninhados abaixo dele.

| Caso | Resultado | Caminho | Palavra-chave |
|---|---|---|---|
| `{"id": 42, "fields": ["id", "name"]}` | `Ok` | | |
| `{"id": "forty-two"}` | um erro | `/id` | `type` |
| `{"fields": ["id"]}` | um erro | `/id` | `required` |
| `{"id": 1, "fields": ["id", "phone"]}` | um erro | `/fields/1` | `enum` |

### Por que o caminho é o produto

O modelo lê um ponteiro melhor do que uma frase. Um erro que diz que o campo email esperava uma string, com o caminho `/user/email`, é corrigido em uma única ida e volta. Uma mensagem em texto corrido dizendo que os argumentos são inválidos custa um turno de tentativa e erro. Os caminhos seguem o formato de ponteiro JSON: nomes de propriedade e índices de array separados por barra, com `~` e `/` escapados dentro de um segmento.

### O que o validador se recusa a fazer

- Ele não faz coerção. A string `"42"` falha em um schema de inteiro ou número. Um modelo que aprende que strings são aceitas passa a mandar strings em todo lugar.
- Ele não chama o handler. O schema é dado e o handler é código, e misturá-los coloca validação dentro dos handlers, onde ela diverge.
- Ele não é uma fronteira de segurança. Um handler pode se comportar mal depois que a validação passa. O dispatcher adiciona timeouts e sandboxing. O registro adiciona formato.

### Higiene de registro

`register` rejeita um nome que já está na tabela, a menos que o chamador passe `override=True`. Duas partes de uma base de código registrarem o mesmo nome é um bug que leva uma semana para ser achado em produção, então o padrão é lançar erro.

## Follow-ups

- **Level 2:** O modelo envia `{"id": true}`. O que acontece? Expected: um erro de tipo em `/id`, porque o validador trata booleano como não sendo inteiro, mesmo que a linguagem aceitasse.
- **Level 2:** Por que o validador para de descer no nó quando o tipo não bate? Expected: os filhos não têm sentido quando o pai está com o tipo errado, e um erro claro vale mais que uma lista de erros causados pelo mesmo engano.
- **Level 3:** O schema usa `oneOf`. O que `register` faz? Expected: lança erro, porque o registro suporta oito palavras-chave e rejeita qualquer coisa fora do subconjunto no momento do registro.
- **Level 3:** O catálogo passa de cinquenta ferramentas e os schemas começam a se repetir. Quais duas extensões você adiciona primeiro? Expected: `$ref` apontando para um bloco local de definições, e `additionalProperties: false` para um formato estrito.

## Wrong answers

- "Retorne uma mensagem dizendo argumentos inválidos e deixe o modelo tentar de novo." Uma nova tentativa sem caminho é um chute, e um caminho corrige a chamada em uma única ida e volta.
- "Faça coerção da string para número, porque a intenção está clara." A coerção ensina ao modelo que o schema é sugestão, e a próxima chamada envia string onde não existe coerção.
- "A validação torna a ferramenta segura para chamar." A validação checa formato, e o handler ainda pode se comportar mal, então timeouts e sandboxing pertencem ao dispatcher.

## Taught in

A [lição de registro de ferramentas](../../../phases/19-capstone-projects/21-tool-registry-schema-validation/) constrói o registro, o validador de oito palavras-chave e os caminhos por ponteiro.
