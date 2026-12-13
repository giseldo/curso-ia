# Registro de Ferramentas com Validação de Esquema

> Uma ferramenta que o agente não consegue validar é uma ferramenta que o agente não consegue chamar. Construa o registro e o verificador de esquema antes de construir as ferramentas.

**Tipo:** Build
**Linguagens:** Python, TypeScript
**Pré-requisitos:** Fase 13 lições 01-07, Fase 14 lição 01
**Tempo:** ~90 minutos

## Objetivos de aprendizagem
- Manter um registro tipado de nome da ferramenta → esquema → handler que o dispatcher possa consultar uma vez e confiar depois.
- Implementar um subconjunto de JSON Schema 2020-12 que cubra as palavras-chave que noventa por cento das chamadas de ferramentas realmente usam.
- Retornar caminhos de erro precisos no formato json-pointer para que o modelo possa se autocorrigir em uma única viagem de ida e volta.
- Rejeitar o novo registro sem substituição explícita, já que sobrescritas silenciosas são a forma como catálogos de ferramentas em produção sofrem desvio.
- Manter o validador puro (sem I/O, sem tempo, sem globais) para que possa ser reexecutado em um log de replay.

```figure
cf-registry-validate
```

## Por que o registro vem antes da ferramenta

Um agente de codificação em 2026 tem mais ferramentas registradas do que o modelo consegue encaixar em uma única janela de contexto. Um harness não trivial registrará duzentas ferramentas e exporá de dez a quarenta em qualquer turno. O registro é a fonte da verdade para "quais ferramentas existem", "qual formato seus argumentos assumem" e "qual handler devo chamar". Uma vez que essas três respostas estão fixadas, o resto do harness pode parar de adivinhar.

O erro que estamos evitando é entregar handlers sem esquemas, ou entregar esquemas sem validação. Ambos são comuns. Ambos transformam a próxima camada (o dispatcher na lição vinte e três) em um jogo de adivinhação onde o único modo de falha é um stack trace do handler.

## Como é um registro de ferramenta

```text
ToolRecord
  name        : str          (unique, lowercase alphanumeric and underscore segments separated by dots, e.g., snake_case.segment.case)
  description : str          (one line, shown to the model)
  schema      : dict         (JSON Schema 2020-12 subset)
  handler     : Callable     (async or sync, returns Any)
  idempotent  : bool         (dispatcher uses this for retry decisions)
  timeout_ms  : int          (override per-tool dispatcher default)
```

O esquema é o único campo que o validador toca. O handler é opaco para ele. Nós os separamos de propósito. O esquema é dado. O handler é código. Misturá-los tenta você a colocar lógica de validação dentro do handler, que é o bug que estamos impedindo.

## O subconjunto de JSON Schema 2020-12

A especificação completa 2020-12 é um documento extenso. Precisamos de oito palavras-chave.

```text
type           string / number / integer / boolean / object / array / null
properties     map of property name -> schema
required       list of property names
enum           list of allowed primitive values
minLength      integer, applies to strings
maxLength      integer, applies to strings
pattern        ECMA-262-compatible regex, applies to strings
items          schema applied to every array element
```

Isso é suficiente para cobrir o que uma API de ferramentas realmente precisa. As palavras-chave que não estamos adicionando (oneOf, anyOf, allOf, $ref, condicionais) são válidas em esquemas de produção, mas transformam o validador em um caminhador de árvore com ciclos. Estamos construindo um registro, não um motor de JSON Schema.

## Caminhos de erro com json pointer

Quando a validação falha, o validador retorna uma lista de erros. Cada erro carrega um caminho json-pointer para a entrada. Um ponteiro é uma sequência prefixada por barra de nomes de propriedades e índices de array.

```text
{"a": {"b": [1, 2, "x"]}}
                    ^
                    /a/b/2
```

O modelo lê caminhos de erro melhor do que lê frases. Se um esquema exige `args.user.email` e o modelo passou um inteiro, o erro deve ser `/user/email` com `expected_type: string`. O modelo corrige isso na próxima chamada sem uma rodada de linguagem natural.

## Registro e substituição

`register(name, schema, handler, **opts)` rejeita o novo registro por padrão. O chamador precisa passar `override=True` para substituir. Isso é higiene operacional. Duas partes da base de código registrando silenciosamente o mesmo nome de ferramenta é o tipo de bug que leva uma semana para encontrar em produção.

O registro expõe três métodos de leitura. `get(name)` retorna o registro ou lança exceção. `validate(name, args)` retorna um `Ok` ou uma lista de erros. `names()` retorna os nomes das ferramentas na ordem de registro.

## O que o validador é e o que não é

É uma única passagem sobre a árvore de esquema, recursiva. É puro. Não chama handlers. Não faz coerção de tipos (uma string `"42"` não passa em um esquema numérico). Não trunca silenciosamente.

Não é uma fronteira de segurança. Um handler malicioso ainda pode se comportar mal após a validação passar. O dispatcher na lição vinte e três adiciona camadas de timeout e sandbox. O registro adiciona formato.

## Formato

```mermaid
flowchart TD
    code[your code]
    reg[ToolRegistry<br/>name<br/>schema<br/>handler<br/>timeout]
    out[Ok or list of errors]
    code -->|register name, schema, handler| reg
    reg -->|validate args| out
```

## Como ler o código

`code/main.py` define `ToolRegistry`, `ToolRecord`, `ValidationError` e as oito funções validadoras. O validador despacha em `schema["type"]` (ou trata um esquema com `enum` como verificação de enum sem tipo). Cada validador de tipo retorna uma lista vazia ou uma lista de `ValidationError`. O caminhador de nível superior concatena erros e prefixa segmentos de caminho à medida que desce.

`code/tests/test_registry.py` cobre registro, substituição, sucesso na validação, falha na validação com caminhos e cada palavra-chave no subconjunto.

## Indo além

As duas extensões que você vai querer assim que esta lição assentar são a resolução de `$ref` contra um bloco de definições local e `additionalProperties: false` para formato estrito. Ambas são pequenas. Ambas são comuns de adicionar à medida que o catálogo de ferramentas passa de cinquenta ferramentas. Deixamos fora da lição para manter o arquivo legível em uma passada.

A próxima lição (vinte e dois) constrói o transporte JSON-RPC stdio que expõe esse registro a um cliente de modelo. A lição seguinte (vinte e três) envolve ambos atrás de um dispatcher com timeouts e tentativas.
