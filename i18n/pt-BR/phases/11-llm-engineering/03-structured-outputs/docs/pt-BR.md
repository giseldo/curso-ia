# Saídas Estruturadas: JSON, Validação de Schema, Decodificação Restrita

> Seu LLM retorna uma string. Sua aplicação precisa de JSON. Essa lacuna já derrubou mais sistemas em produção do que qualquer alucinação de modelo. Saída estruturada é a ponte entre linguagem natural e dados tipados. Acerte isso e seu LLM se torna uma API confiável. Erre e você estará fazendo parsing de texto livre com regex às 3 da manhã.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 10, Lições 01-05 (LLMs do Zero)
**Tempo:** ~90 minutos
**Relacionado:** Fase 5 · 20 (Saídas Estruturadas e Decodificação Restrita) cobre a teoria em nível de decodificador (processadores de logits FSM/CFG, Outlines, XGrammar). Esta lição foca na superfície de SDK em produção (`response_format` da OpenAI, tool use da Anthropic, Instructor) — leia a Fase 5 · 20 primeiro se quiser entender o que acontece abaixo da API.

## Objetivos de aprendizagem

- Implementar modo JSON e saídas restritas por schema usando parâmetros das APIs da OpenAI e Anthropic
- Construir uma camada de validação Pydantic que rejeita saídas malformadas de LLMs e tenta novamente com feedback de erro
- Explicar como a decodificação restrita (constrained decoding) força JSON válido no nível de token sem pós-processamento
- Projetar prompts de extração robustos que convertem texto não estruturado em estruturas de dados tipadas de forma confiável

## O problema

Você pede a um LLM: "Extract the product name, price, and availability from this text." Ele responde:

```
The product is the Sony WH-1000XM5 headphones, which cost $348.00 and are currently in stock.
```

Essa é uma resposta perfeitamente correta. Também é completamente inútil para a sua aplicação. Seu sistema de inventário precisa de `{"product": "Sony WH-1000XM5", "price": 348.00, "in_stock": true}`. Você precisa de um objeto JSON com chaves específicas, tipos específicos e restrições de valor específicas. Você não precisa de uma frase.

A solução ingênua: adicionar "Respond in JSON" ao seu prompt. Isso funciona 90% das vezes. Nos outros 10%, o modelo envolve o JSON em blocos de código markdown, ou adiciona um preâmbulo como "Here's the JSON:", ou produz JSON sintaticamente inválido porque fechou um colchete cedo demais. Seu parser de JSON quebra. Seu pipeline para. Você adiciona try/except e um loop de retry. O retry às vezes produz dados diferentes. Agora você tem um problema de consistência além de um problema de parsing.

Isso não é um problema de engenharia de prompt. É um problema de decodificação. O modelo gera tokens da esquerda para a direita. Em cada posição, ele escolhe o próximo token mais provável de um vocabulário de mais de 100 mil opções. A maioria dessas opções produziria JSON inválido em qualquer posição dada. Se o modelo acabou de emitir `{"price":`, o próximo token deve ser um dígito, uma aspa (para string), `null`, `true`, `false` ou um sinal negativo. Qualquer outra coisa produz JSON inválido. Sem restrições, o modelo pode escolher uma palavra em inglês perfeitamente razoável que é catastroficamente errada sintaticamente.

## O conceito

### O Espectro da Saída Estruturada

Existem quatro níveis de controle de saída estruturada, cada um mais confiável que o anterior.

```mermaid
graph LR
    subgraph Spectrum["Espectro de Saída Estruturada"]
        direction LR
        A["Baseado em Prompt\n'Return JSON'\n~90% válido"] --> B["Modo JSON\nJSON válido garantido\nSem garantia de schema"]
        B --> C["Modo Schema\nJSON + corresponde ao schema\nConformidade garantida"]
        C --> D["Decodificação Restrita\nImposição em nível de token\n100% conformidade"]
    end

    style A fill:#1a1a2e,stroke:#ff6b6b,color:#fff
    style B fill:#1a1a2e,stroke:#ffa500,color:#fff
    style C fill:#1a1a2e,stroke:#51cf66,color:#fff
    style D fill:#1a1a2e,stroke:#0f3460,color:#fff
```

**Baseado em prompt** ("Respond in valid JSON"): nenhuma imposição. O modelo geralmente obedece, mas às vezes não. Confiabilidade: ~90%. Modo de falha: cercas de código markdown, texto de preâmbulo, saída truncada, estrutura errada.

**Modo JSON**: a API garante que a saída é JSON válido. `response_format: { type: "json_object" }` da OpenAI habilita isso. A saída fará parsing sem erros. Mas pode não corresponder ao schema esperado — chaves extras, tipos errados, campos ausentes.

**Modo Schema**: a API recebe um JSON Schema e garante que a saída corresponde a ele. Em 2026 todo grande provedor suporta isso nativamente: `response_format: { type: "json_schema", json_schema: {...} }` da OpenAI (também como `tool_choice="required"`), tool use da Anthropic com `input_schema`, e `response_schema` + `response_mime_type: "application/json"` do Gemini. A saída tem exatamente as chaves, tipos e restrições que você especificou.

**Decodificação restrita (Constrained decoding)**: em cada posição de token durante a geração, o decodificador mascara todos os tokens que produziriam saída inválida. Se o schema exige um número e o modelo está prestes a emitir uma letra, esse token tem sua probabilidade zerada. O modelo só consegue produzir tokens que levam a uma saída válida. É isso que o modo de saída estruturada da OpenAI e bibliotecas como Outlines e Guidance implementam por baixo dos panos.

### JSON Schema: A Linguagem de Contrato

JSON Schema é como você diz ao modelo (ou à camada de validação) qual formato a saída deve ter. Todo grande sistema de saída estruturada o utiliza.

```json
{
  "type": "object",
  "properties": {
    "product": { "type": "string" },
    "price": { "type": "number", "minimum": 0 },
    "in_stock": { "type": "boolean" },
    "categories": {
      "type": "array",
      "items": { "type": "string" }
    }
  },
  "required": ["product", "price", "in_stock"]
}
```

Esse schema diz: a saída deve ser um objeto com uma string `product`, um número não negativo `price`, um booleano `in_stock` e um array opcional de strings `categories`. Qualquer saída que não corresponda é rejeitada.

Schemas lidam com os casos difíceis: objetos aninhados, arrays com itens tipados, enums (restringir uma string a valores específicos), correspondência de padrões (regex em strings) e combinadores (`oneOf`, `anyOf`, `allOf` para saídas polimórficas).

### O Padrão Pydantic

Em Python, você não escreve JSON Schema manualmente. Você define um modelo Pydantic e ele gera o schema para você.

```python
from pydantic import BaseModel

class Product(BaseModel):
    product: str
    price: float
    in_stock: bool
    categories: list[str] = []
```

Isso produz o mesmo JSON Schema acima. A biblioteca Instructor (e o SDK da OpenAI) aceitam modelos Pydantic diretamente: passe a classe do modelo, receba de volta uma instância validada. Se a saída do LLM não corresponder, o Instructor tenta novamente automaticamente.

### Function Calling / Tool Use

Uma interface alternativa para o mesmo problema. Em vez de pedir ao modelo para produzir JSON diretamente, você define "ferramentas" (funções) com parâmetros tipados. O modelo gera uma chamada de função com argumentos estruturados. A OpenAI chama isso de "function calling". A Anthropic chama de "tool use". O resultado é o mesmo: dados estruturados.

```mermaid
graph TD
    subgraph ToolUse["Fluxo de Tool Use"]
        U["Usuário: Extraia info do produto\ndeste texto de avaliação"] --> M["Modelo processa entrada"]
        M --> TC["Chamada de Ferramenta:\nextract_product(\n  product='Sony WH-1000XM5',\n  price=348.00,\n  in_stock=true\n)"]
        TC --> V["Validar contra\nschema da função"]
        V --> R["Resultado Estruturado:\n{product, price, in_stock}"]
    end

    style U fill:#1a1a2e,stroke:#0f3460,color:#fff
    style TC fill:#1a1a2e,stroke:#e94560,color:#fff
    style V fill:#1a1a2e,stroke:#ffa500,color:#fff
    style R fill:#1a1a2e,stroke:#51cf66,color:#fff
```

Tool use é preferido quando o modelo precisa escolher qual função chamar, não apenas preencher parâmetros. Se você tem 10 schemas de extração diferentes e o modelo deve escolher o correto com base na entrada, tool use oferece tanto a seleção de schema quanto a saída estruturada.

### Modos de Falha Comuns

Mesmo com imposição de schema, saídas estruturadas podem falhar de maneiras sutis.

**Valores alucinados**: a saída corresponde ao schema, mas contém dados inventados. O modelo produz `{"price": 299.99}` quando o texto diz $348. Validação de schema não consegue pegar isso — o tipo está correto, o valor está errado.

**Confusão de enum**: você restringe um campo a `["in_stock", "out_of_stock", "preorder"]`. O modelo gera `"available"` — semanticamente correto, mas fora do conjunto permitido. Uma boa decodificação restrita previne isso. Abordagens baseadas em prompt não.

**Profundidade de objetos aninhados**: schemas profundamente aninhados (4+ níveis) produzem mais erros. Cada nível de aninhamento é outro lugar onde o modelo pode perder o controle da estrutura.

**Tamanho de array**: o modelo pode produzir itens demais ou de menos em um array. Schemas suportam `minItems` e `maxItems`, mas nem todos os provedores os impõem no nível de decodificação.

**Omissão de campo opcional**: o modelo omite campos que são tecnicamente opcionais, mas semanticamente importantes para seu caso de uso. Defina-os como obrigatórios no schema mesmo que os dados às vezes estejam ausentes — force o modelo a produzir `null` explicitamente.

```figure
mx-schema-funnel
```

## Construa na prática

### Passo 1: Validador de JSON Schema

Construa um validador do zero que verifica se um objeto Python corresponde a um JSON Schema. É isso que roda no lado da saída para verificar conformidade.

```python
import json

def validate_schema(data, schema):
    errors = []
    _validate(data, schema, "", errors)
    return errors

def _validate(data, schema, path, errors):
    schema_type = schema.get("type")

    if schema_type == "object":
        if not isinstance(data, dict):
            errors.append(f"{path}: expected object, got {type(data).__name__}")
            return
        for key in schema.get("required", []):
            if key not in data:
                errors.append(f"{path}.{key}: required field missing")
        properties = schema.get("properties", {})
        for key, value in data.items():
            if key in properties:
                _validate(value, properties[key], f"{path}.{key}", errors)

    elif schema_type == "array":
        if not isinstance(data, list):
            errors.append(f"{path}: expected array, got {type(data).__name__}")
            return
        min_items = schema.get("minItems", 0)
        max_items = schema.get("maxItems", float("inf"))
        if len(data) < min_items:
            errors.append(f"{path}: array has {len(data)} items, minimum is {min_items}")
        if len(data) > max_items:
            errors.append(f"{path}: array has {len(data)} items, maximum is {max_items}")
        items_schema = schema.get("items", {})
        for i, item in enumerate(data):
            _validate(item, items_schema, f"{path}[{i}]", errors)

    elif schema_type == "string":
        if not isinstance(data, str):
            errors.append(f"{path}: expected string, got {type(data).__name__}")
            return
        enum_values = schema.get("enum")
        if enum_values and data not in enum_values:
            errors.append(f"{path}: '{data}' not in allowed values {enum_values}")

    elif schema_type == "number":
        if not isinstance(data, (int, float)):
            errors.append(f"{path}: expected number, got {type(data).__name__}")
            return
        minimum = schema.get("minimum")
        maximum = schema.get("maximum")
        if minimum is not None and data < minimum:
            errors.append(f"{path}: {data} is less than minimum {minimum}")
        if maximum is not None and data > maximum:
            errors.append(f"{path}: {data} is greater than maximum {maximum}")

    elif schema_type == "boolean":
        if not isinstance(data, bool):
            errors.append(f"{path}: expected boolean, got {type(data).__name__}")

    elif schema_type == "integer":
        if not isinstance(data, int) or isinstance(data, bool):
            errors.append(f"{path}: expected integer, got {type(data).__name__}")
```

### Passo 2: Modelo Estilo Pydantic para Schema

Construa um conversor mínimo de classe para schema. Defina uma classe Python e gere seu JSON Schema automaticamente.

```python
class SchemaField:
    def __init__(self, field_type, required=True, default=None, enum=None, minimum=None, maximum=None):
        self.field_type = field_type
        self.required = required
        self.default = default
        self.enum = enum
        self.minimum = minimum
        self.maximum = maximum

def python_type_to_schema(field):
    type_map = {
        str: "string",
        int: "integer",
        float: "number",
        bool: "boolean",
    }

    schema = {}

    if field.field_type in type_map:
        schema["type"] = type_map[field.field_type]
    elif field.field_type == list:
        schema["type"] = "array"
        schema["items"] = {"type": "string"}
    elif isinstance(field.field_type, dict):
        schema = field.field_type

    if field.enum:
        schema["enum"] = field.enum
    if field.minimum is not None:
        schema["minimum"] = field.minimum
    if field.maximum is not None:
        schema["maximum"] = field.maximum

    return schema

def model_to_schema(name, fields):
    properties = {}
    required = []

    for field_name, field in fields.items():
        properties[field_name] = python_type_to_schema(field)
        if field.required:
            required.append(field_name)

    return {
        "type": "object",
        "properties": properties,
        "required": required,
    }
```

### Passo 3: Filtro de Tokens Restrito

Simule a decodificação restrita. Dada uma string JSON parcial e um schema, determine quais categorias de tokens são válidas na posição atual.

```python
def next_valid_tokens(partial_json, schema):
    stripped = partial_json.strip()

    if not stripped:
        return ["{"]

    try:
        json.loads(stripped)
        return ["<EOS>"]
    except json.JSONDecodeError:
        pass

    last_char = stripped[-1] if stripped else ""

    if last_char == "{":
        return ['"', "}"]
    elif last_char == '"':
        if stripped.endswith('":'):
            return ['"', "0-9", "true", "false", "null", "[", "{"]
        return ["a-z", '"']
    elif last_char == ":":
        return [" ", '"', "0-9", "true", "false", "null", "[", "{"]
    elif last_char == ",":
        return [" ", '"', "{", "["]
    elif last_char in "0123456789":
        return ["0-9", ".", ",", "}", "]"]
    elif last_char == "}":
        return [",", "}", "]", "<EOS>"]
    elif last_char == "]":
        return [",", "}", "<EOS>"]
    elif last_char == "[":
        return ['"', "0-9", "true", "false", "null", "{", "[", "]"]
    else:
        return ["any"]

def demonstrate_constrained_decoding():
    partial_states = [
        '',
        '{',
        '{"product"',
        '{"product":',
        '{"product": "Sony"',
        '{"product": "Sony",',
        '{"product": "Sony", "price":',
        '{"product": "Sony", "price": 348',
        '{"product": "Sony", "price": 348}',
    ]

    print(f"{'Partial JSON':<45} {'Valid Next Tokens'}")
    print("-" * 80)
    for state in partial_states:
        valid = next_valid_tokens(state, {})
        display = state if state else "(empty)"
        print(f"{display:<45} {valid}")
```

### Passo 4: Pipeline de Extração

Combine tudo em um pipeline de extração: defina um schema, simule um LLM produzindo saída estruturada, valide a saída e lide com retentativas.

```python
def simulate_llm_extraction(text, schema, attempt=0):
    if "headphones" in text.lower() or "sony" in text.lower():
        if attempt == 0:
            return '{"product": "Sony WH-1000XM5", "price": 348.00, "in_stock": true, "categories": ["audio", "headphones"]}'
        return '{"product": "Sony WH-1000XM5", "price": 348.00, "in_stock": true}'

    if "laptop" in text.lower():
        return '{"product": "MacBook Pro 16", "price": 2499.00, "in_stock": false, "categories": ["computers"]}'

    return '{"product": "Unknown", "price": 0, "in_stock": false}'

def extract_with_retry(text, schema, max_retries=3):
    for attempt in range(max_retries):
        raw = simulate_llm_extraction(text, schema, attempt)

        try:
            data = json.loads(raw)
        except json.JSONDecodeError as e:
            print(f"  Attempt {attempt + 1}: JSON parse error -- {e}")
            continue

        errors = validate_schema(data, schema)
        if not errors:
            return data

        print(f"  Attempt {attempt + 1}: Schema validation errors -- {errors}")

    return None

product_schema = {
    "type": "object",
    "properties": {
        "product": {"type": "string"},
        "price": {"type": "number", "minimum": 0},
        "in_stock": {"type": "boolean"},
        "categories": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["product", "price", "in_stock"],
}
```

### Passo 5: Execute o Pipeline Completo

```python
def run_demo():
    print("=" * 60)
    print("  Structured Output Pipeline Demo")
    print("=" * 60)

    print("\n--- Schema Definition ---")
    product_fields = {
        "product": SchemaField(str),
        "price": SchemaField(float, minimum=0),
        "in_stock": SchemaField(bool),
        "categories": SchemaField(list, required=False),
    }
    generated_schema = model_to_schema("Product", product_fields)
    print(json.dumps(generated_schema, indent=2))

    print("\n--- Schema Validation ---")
    test_cases = [
        ({"product": "Test", "price": 10.0, "in_stock": True}, "Valid object"),
        ({"product": "Test", "price": -5.0, "in_stock": True}, "Negative price"),
        ({"product": "Test", "in_stock": True}, "Missing price"),
        ({"product": "Test", "price": "ten", "in_stock": True}, "String as price"),
        ("not an object", "String instead of object"),
    ]

    for data, label in test_cases:
        errors = validate_schema(data, product_schema)
        status = "PASS" if not errors else f"FAIL: {errors}"
        print(f"  {label}: {status}")

    print("\n--- Constrained Decoding Simulation ---")
    demonstrate_constrained_decoding()

    print("\n--- Extraction Pipeline ---")
    texts = [
        "The Sony WH-1000XM5 headphones are priced at $348 and currently available.",
        "The new MacBook Pro 16-inch laptop costs $2499 but is sold out.",
        "This is a random sentence with no product info.",
    ]

    for text in texts:
        print(f"\n  Input: {text[:60]}...")
        result = extract_with_retry(text, product_schema)
        if result:
            print(f"  Output: {json.dumps(result)}")
        else:
            print(f"  Output: FAILED after retries")
```

## Use na prática

### Saídas Estruturadas da OpenAI

```python
# from openai import OpenAI
# from pydantic import BaseModel
#
# client = OpenAI()
#
# class Product(BaseModel):
#     product: str
#     price: float
#     in_stock: bool
#
# response = client.beta.chat.completions.parse(
#     model="gpt-5-mini",
#     messages=[
#         {"role": "system", "content": "Extract product information."},
#         {"role": "user", "content": "Sony WH-1000XM5, $348, in stock"},
#     ],
#     response_format=Product,
# )
#
# product = response.choices[0].message.parsed
# print(product.product, product.price, product.in_stock)
```

O modo de saída estruturada da OpenAI usa decodificação restrita internamente. Cada token que o modelo gera tem garantia de produzir uma saída que corresponde ao schema Pydantic. Sem necessidade de retentativas. Sem necessidade de validação. A restrição está embutida no processo de decodificação.

### Tool Use da Anthropic

```python
# import anthropic
#
# client = anthropic.Anthropic()
#
# response = client.messages.create(
#     model="claude-opus-4-7",
#     max_tokens=1024,
#     tools=[{
#         "name": "extract_product",
#         "description": "Extract product information from text",
#         "input_schema": {
#             "type": "object",
#             "properties": {
#                 "product": {"type": "string"},
#                 "price": {"type": "number"},
#                 "in_stock": {"type": "boolean"},
#             },
#             "required": ["product", "price", "in_stock"],
#         },
#     }],
#     messages=[{"role": "user", "content": "Extract: Sony WH-1000XM5, $348, in stock"}],
# )
```

A Anthropic alcança saída estruturada por meio de tool use. O modelo emite uma chamada de ferramenta com argumentos estruturados que correspondem ao `input_schema`. Mesmo resultado, superfície de API diferente.

### Biblioteca Instructor

```python
# pip install instructor
# import instructor
# from openai import OpenAI
# from pydantic import BaseModel
#
# client = instructor.from_openai(OpenAI())
#
# class Product(BaseModel):
#     product: str
#     price: float
#     in_stock: bool
#
# product = client.chat.completions.create(
#     model="gpt-5-mini",
#     response_model=Product,
#     messages=[{"role": "user", "content": "Sony WH-1000XM5, $348, in stock"}],
# )
```

O Instructor envolve qualquer cliente LLM e adiciona retentativas automáticas com validação. Se a primeira tentativa falhar na validação, ele envia os erros de volta ao modelo como contexto e pede que corrija a saída. Isso funciona com qualquer provedor, não apenas a OpenAI.

## Entregue

Esta lição produz `outputs/prompt-structured-extractor.md` -- um template de prompt reutilizável que extrai dados estruturados de qualquer texto dada uma definição de schema. Alimente-o com um JSON Schema e texto não estruturado, e ele retorna JSON validado.

Ela também produz `outputs/skill-structured-outputs.md` -- um framework de decisão para escolher a estratégia certa de saída estruturada com base no seu provedor, requisitos de confiabilidade e complexidade do schema.

## Exercícios

1. Estenda o validador de schema para suportar `oneOf` (os dados devem corresponder a exatamente um de vários schemas). Isso lida com saídas polimórficas — por exemplo, um campo que pode ser um objeto `Product` ou um objeto `Service` com formatos diferentes.

2. Construa uma ferramenta de "schema diff" que compara dois schemas e identifica mudanças que quebram compatibilidade (campos obrigatórios removidos, tipos alterados) versus mudanças não disruptivas (campos opcionais adicionados, restrições relaxadas). Isso é essencial para versionar seus schemas de extração em produção.

3. Implemente um simulador de decodificação restrita mais realista. Dado um JSON Schema e um vocabulário de 100 tokens (letras, dígitos, pontuação, palavras-chave), percorra a geração passo a passo, mascarando tokens inválidos em cada posição. Meça qual porcentagem do vocabulário é válida em cada passo.

4. Construa uma suíte de avaliação de extração. Crie 50 descrições de produtos com saídas JSON rotuladas manualmente. Execute seu pipeline de extração em todas as 50 e meça correspondência exata, acurácia por campo e conformidade de tipo. Identifique quais campos são mais difíceis de extrair corretamente.

5. Adicione "pontuações de confiança" ao seu pipeline de extração. Para cada campo extraído, estime quão confiante o modelo está (com base nas probabilidades dos tokens ou executando a extração 3 vezes e medindo a consistência). Sinalize campos de baixa confiança para revisão humana.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Modo JSON | "Retorna JSON" | Flag de API que garante saída JSON sintaticamente válida, mas não impõe nenhum schema específico |
| Saída estruturada | "JSON tipado" | Saída que corresponde a um JSON Schema específico com chaves, tipos e restrições corretas |
| Decodificação restrita | "Geração guiada" | Em cada posição de token, mascara tokens que produziriam saída inválida — garante 100% de conformidade ao schema |
| JSON Schema | "Um template JSON" | Uma linguagem declarativa para descrever a estrutura, tipos e restrições de dados JSON (usada por OpenAPI, JSON Forms, etc.) |
| Pydantic | "Dataclasses+ do Python" | Biblioteca Python que define modelos de dados com validação de tipos, usada por FastAPI e Instructor para gerar JSON Schemas |
| Function calling | "Tool use" | O LLM gera uma invocação de função estruturada (nome + argumentos tipados) em vez de texto livre — OpenAI e Anthropic suportam isso |
| Instructor | "Pydantic para LLMs" | Biblioteca Python que envolve clientes LLM para retornar instâncias Pydantic validadas, com retentativa automática em falha de validação |
| Mascaramento de tokens | "Filtrar o vocabulário" | Zerar probabilidades de tokens específicos durante a geração para que o modelo não consiga produzi-los |
| Conformidade ao schema | "Combina com o formato" | A saída tem todos os campos obrigatórios, tipos corretos, valores dentro das restrições e nenhum campo extra não permitido |
| Loop de retry | "Tente de novo até funcionar" | Enviar erros de validação de volta ao modelo e pedir que corrija a saída — o Instructor faz isso automaticamente, até um máximo configurável |

## Leitura complementar

- [OpenAI Structured Outputs Guide](https://platform.openai.com/docs/guides/structured-outputs) -- documentação oficial para decodificação restrita baseada em JSON Schema na API da OpenAI
- [Willard & Louf, 2023 -- "Efficient Guided Generation for Large Language Models"](https://arxiv.org/abs/2307.09702) -- o artigo do Outlines, descrevendo como compilar JSON Schemas em máquinas de estados finitos para restrições em nível de token
- [Instructor documentation](https://python.useinstructor.com/) -- a biblioteca padrão para obter saídas estruturadas de qualquer LLM com validação Pydantic e retentativas
- [Anthropic Tool Use Guide](https://docs.anthropic.com/en/docs/tool-use) -- como o Claude implementa saída estruturada via tool use com `input_schema` em JSON Schema
- [JSON Schema specification](https://json-schema.org/) -- a especificação completa para a linguagem de schema usada por todo grande sistema de saída estruturada
- [Outlines library](https://github.com/outlines-dev/outlines) -- geração restrita de código aberto usando regex e JSON Schema compilados para máquinas de estados finitos
- [Dong et al., "XGrammar: Flexible and Efficient Structured Generation Engine for Large Language Models" (MLSys 2025)](https://arxiv.org/abs/2411.15100) -- o estado da arte atual em engine de gramática; compilação por autômato de pilha que mascara tokens em ~100 ns / token.
- [Beurer-Kellner et al., "Prompting Is Programming: A Query Language for Large Language Models" (LMQL)](https://arxiv.org/abs/2212.06094) -- o artigo do LMQL enquadrando decodificação restrita como uma linguagem de consulta com restrições de tipo e valor.
- [Microsoft Guidance (framework docs)](https://github.com/guidance-ai/guidance) -- geração restrita orientada a templates; complemento agnóstico a fornecedor para Outlines e XGrammar.
