# Function Calling e Tool Use

> LLMs não conseguem fazer nada. Eles geram texto. Essa é toda a capacidade. Eles não conseguem checar o clima, consultar um banco de dados, enviar um e-mail, rodar código ou ler um arquivo. Todo "agente de IA" que você já viu é um LLM gerando JSON que diz qual função chamar — e então seu código realmente a chamando. O modelo é o cérebro. Ferramentas são as mãos. Function calling é o sistema nervoso que os conecta.

**Tipo:** Construção
**Linguagens:** Python
**Pré-requisitos:** Fase 11 Lição 03 (Saídas Estruturadas)
**Tempo:** ~75 minutos
**Relacionado:** Fase 11 · 14 (Model Context Protocol) — quando uma ferramenta é compartilhada entre hosts, evolua de function-calling inline para um servidor MCP. Esta lição cobre o caso inline; MCP cobre o caso de protocolo.

## Objetivos de aprendizagem

- Implementar um loop de function calling: definir schemas de ferramentas, fazer parsing do JSON de chamada de ferramenta do modelo, executar funções e retornar resultados
- Projetar schemas de ferramentas com descrições claras e parâmetros tipados que o modelo consiga invocar de forma confiável
- Construir um loop de agente multiturno que encadeia múltiplas chamadas de função para responder consultas complexas
- Lidar com casos de borda de function calling: chamadas paralelas de ferramentas, propagação de erros e prevenção de loops infinitos de ferramentas

## O problema

Você constrói um chatbot. Um usuário pergunta: "What's the weather in Tokyo right now?"

O modelo responde: "I don't have access to real-time weather data, but based on the season, Tokyo is likely around 15 degrees Celsius..."

Isso é uma alucinação vestida de aviso legal. O modelo não sabe o clima. Nunca saberá. O clima muda a cada hora. Os dados de treinamento do modelo têm meses de atraso.

A resposta correta exige chamar a API do OpenWeatherMap, obter a temperatura atual e retornar o número real. O modelo não consegue chamar APIs. Seu código consegue. A peça faltante: um protocolo estruturado que permite ao modelo dizer "Preciso chamar a API de clima com estes argumentos" e permite ao seu código executá-la e alimentar o resultado de volta.

Isso é function calling. O modelo gera JSON estruturado descrevendo qual função invocar com quais argumentos. Sua aplicação executa a função. O resultado volta para a conversa. O modelo usa o resultado para produzir sua resposta final.

Sem function calling, LLMs são enciclopédias. Com ele, tornam-se agentes.

## O conceito

### O Loop de Function Calling

Toda interação de uso de ferramentas segue o mesmo loop de 5 etapas.

```mermaid
sequenceDiagram
    participant U as Usuário
    participant A as Aplicação
    participant M as Modelo
    participant T as Ferramenta

    U->>A: "What's the weather in Tokyo?"
    A->>M: messages + tool definitions
    M->>A: tool_call: get_weather(city="Tokyo")
    A->>T: Executar get_weather("Tokyo")
    T->>A: {"temp": 18, "condition": "cloudy"}
    A->>M: tool_result + conversation
    M->>A: "It's 18C and cloudy in Tokyo."
    A->>U: Resposta final
```

Passo 1: o usuário envia uma mensagem. Passo 2: o modelo recebe a mensagem junto com definições de ferramentas (JSON Schema descrevendo as funções disponíveis). Passo 3: em vez de responder com texto, o modelo gera uma chamada de ferramenta (tool call) — um objeto JSON estruturado com o nome da função e os argumentos. Passo 4: seu código executa a função e captura o resultado. Passo 5: o resultado volta para o modelo, que agora tem dados reais para produzir sua resposta final.

O modelo nunca executa nada. Ele apenas decide o que chamar e com quais argumentos. Seu código é o executor.

### Definições de Ferramentas: O Contrato JSON Schema

Cada ferramenta é definida por um JSON Schema que informa ao modelo o que a função faz, quais argumentos ela recebe e quais tipos esses argumentos devem ter.

```json
{
  "type": "function",
  "function": {
    "name": "get_weather",
    "description": "Get current weather for a city. Returns temperature in Celsius and conditions.",
    "parameters": {
      "type": "object",
      "properties": {
        "city": {
          "type": "string",
          "description": "City name, e.g. 'Tokyo' or 'San Francisco'"
        },
        "units": {
          "type": "string",
          "enum": ["celsius", "fahrenheit"],
          "description": "Temperature units"
        }
      },
      "required": ["city"]
    }
  }
}
```

Os campos `description` são críticos. O modelo os lê para decidir quando e como usar a ferramenta. Uma descrição vaga como "gets weather" produz uma seleção de ferramenta pior do que "Get current weather for a city. Returns temperature in Celsius and conditions." A descrição é um prompt para seleção de ferramentas.

### Comparação de Provedores

Todo grande provedor suporta function calling, mas a superfície de API difere.

| Provedor | Parâmetro API | Formato de Tool Call | Chamadas Paralelas | Chamada Forçada |
|----------|---------------|----------------------|--------------------|-----------------|
| OpenAI (GPT-5, o4) | `tools` | `tool_calls[].function` | Sim (múltiplas por turno) | `tool_choice="required"` |
| Anthropic (Claude 4.6/4.7) | `tools` | `content[].type="tool_use"` | Sim (múltiplos blocos) | `tool_choice={"type":"any"}` |
| Google (Gemini 3) | `function_declarations` | `functionCall` | Sim | `function_calling_config` |
| Pesos abertos (Llama 4, Qwen3, DeepSeek-V3) | `tools` nativo no Llama 4; Hermes ou ChatML em outros | Misto | Depende do modelo | Baseado em prompt ou `tool_choice` se suportado |

Até 2026 os três provedores fechados convergiram para formatos quase idênticos baseados em JSON Schema. O Llama 4 vem com um campo `tools` nativo que corresponde ao formato da OpenAI. Fine-tunes de pesos abertos ainda variam — o formato Hermes (NousResearch) é o mais comum para fine-tunes de terceiros. Para ferramentas compartilhadas entre hosts, prefira MCP (Fase 11 · 14) em vez de function-calling inline — o servidor é o mesmo para todos eles.

### Tool Choice: Auto, Required, Specific

Você controla quando o modelo usa ferramentas.

**Auto** (padrão): o modelo decide se chama uma ferramenta ou responde diretamente. "What's 2+2?" — responde diretamente. "What's the weather?" — chama a ferramenta.

**Required**: o modelo deve chamar pelo menos uma ferramenta. Use quando você sabe que a intenção do usuário exige uma ferramenta. Evita que o modelo adivinhe em vez de consultar dados reais.

**Função específica**: força o modelo a chamar uma função particular. `tool_choice={"type":"function", "function": {"name": "get_weather"}}` garante que a ferramenta de clima seja chamada, independentemente da consulta. Use isso para roteamento — quando a lógica anterior já determinou qual ferramenta é necessária.

### Function Calling Paralelo

GPT-4o e Claude conseguem chamar múltiplas funções em um único turno. Um usuário pergunta: "What's the weather in Tokyo and New York?" O modelo gera duas chamadas de ferramenta simultaneamente:

```json
[
  {"name": "get_weather", "arguments": {"city": "Tokyo"}},
  {"name": "get_weather", "arguments": {"city": "New York"}}
]
```

Seu código executa ambas (idealmente de forma concorrente), retorna ambos os resultados e o modelo sintetiza uma única resposta. Isso reduz as viagens de ida e volta de 2 para 1. Para agentes com 5-10 chamadas de ferramenta por consulta, chamadas paralelas reduzem a latência em 60-80%.

### Saídas Estruturadas vs Function Calling

A Lição 03 cobriu saídas estruturadas. Function calling usa a mesma maquinaria de JSON Schema, mas para um propósito diferente.

**Saídas estruturadas**: forçam o modelo a produzir dados em um formato específico. A saída é o produto final. Exemplo: extrair info de produto de um texto como `{name, price, in_stock}`.

**Function calling**: o modelo declara a intenção de executar uma ação. A saída é uma etapa intermediária. Exemplo: `get_weather(city="Tokyo")` — o modelo está solicitando uma ação, não produzindo a resposta final.

Use saídas estruturadas quando quiser extração de dados. Use function calling quando quiser que o modelo interaja com sistemas externos.

### Segurança: As Regras Inegociáveis

Function calling é a capacidade mais perigosa que você pode dar a um LLM. O modelo escolhe o que executar. Se o seu conjunto de ferramentas inclui consultas a banco de dados, o modelo constrói as consultas. Se inclui comandos de shell, o modelo os escreve.

**Regra 1: Nunca passe SQL gerado pelo modelo diretamente para um banco de dados.** O modelo pode e vai gerar `DROP TABLE`, injeções `UNION` ou consultas que retornam todas as linhas. Sempre parametrize. Sempre valide. Sempre use uma allowlist de operações.

**Regra 2: Faça allowlist de funções.** O modelo só pode chamar funções que você define explicitamente. Nunca construa uma ferramenta genérica "execute qualquer função por nome". Se você tem 50 funções internas, exponha apenas as 5 de que o usuário precisa.

**Regra 3: Valide argumentos.** O modelo pode passar um nome de cidade como `"; DROP TABLE users; --"`. Valide cada argumento contra os tipos, intervalos e formatos esperados antes da execução.

**Regra 4: Sanitize resultados de ferramentas.** Se uma ferramenta retorna dados sensíveis (chaves de API, PII, erros internos), filtre-os antes de enviá-los de volta ao modelo. O modelo incluirá resultados de ferramentas em sua resposta literalmente.

**Regra 5: Limite a taxa de chamadas de ferramentas.** Um modelo em loop pode chamar ferramentas centenas de vezes. Defina um máximo (10-20 chamadas por conversa é razoável). Quebre loops infinitos.

### Tratamento de Erros

Ferramentas falham. APIs dão timeout. Bancos de dados caem. Arquivos não existem. O modelo precisa saber quando uma ferramenta falha e por quê.

Retorne erros como resultados estruturados de ferramenta, não exceções:

```json
{
  "error": true,
  "message": "City 'Toky' not found. Did you mean 'Tokyo'?",
  "code": "CITY_NOT_FOUND"
}
```

O modelo lê isso, ajusta seus argumentos e tenta novamente. Modelos são bons em se autocorrigir a partir de mensagens de erro estruturadas. São ruins em se recuperar de respostas vazias ou erros genéricos de "algo deu errado".

### MCP: Model Context Protocol

MCP é o padrão aberto da Anthropic para interoperabilidade de ferramentas. Em vez de cada aplicação definir suas próprias ferramentas, o MCP fornece um protocolo universal: ferramentas são servidas por servidores MCP e consumidas por clientes MCP (como Claude Code, Cursor ou sua aplicação).

Um servidor MCP pode expor ferramentas para qualquer cliente compatível. Um servidor MCP do Postgres dá a qualquer agente compatível acesso ao banco de dados. Um servidor MCP do GitHub dá a qualquer agente acesso ao repositório. As ferramentas são definidas uma vez e usadas em qualquer lugar.

MCP é para function calling o que HTTP é para redes. Ele padroniza a camada de transporte para que ferramentas se tornem portáteis.

```figure
mx-tool-call-loop
```

## Construa na prática

### Passo 1: Definir o Registro de Ferramentas

Construa um registro que armazena definições de ferramentas e suas implementações. Cada ferramenta tem uma definição em JSON Schema (o que o modelo vê) e uma função Python (o que seu código executa).

```python
import ast
import json
import math
import time
import hashlib


TOOL_REGISTRY = {}


def register_tool(name, description, parameters, function):
    TOOL_REGISTRY[name] = {
        "definition": {
            "type": "function",
            "function": {
                "name": name,
                "description": description,
                "parameters": parameters,
            },
        },
        "function": function,
    }
```

### Passo 2: Implementar 5 Ferramentas

Construa uma calculadora, consulta de clima, simulador de busca na web, leitor de arquivos e executor de código.

```python
def calculator(expression, precision=2):
    allowed = set("0123456789+-*/.() ")
    if not all(c in allowed for c in expression):
        return {"error": True, "message": f"Invalid characters in expression: {expression}"}
    try:
        result = eval(expression, {"__builtins__": {}}, {"math": math})
        return {"result": round(float(result), precision), "expression": expression}
    except Exception as e:
        return {"error": True, "message": str(e)}


WEATHER_DB = {
    "tokyo": {"temp_c": 18, "condition": "cloudy", "humidity": 72, "wind_kph": 14},
    "new york": {"temp_c": 22, "condition": "sunny", "humidity": 45, "wind_kph": 8},
    "london": {"temp_c": 12, "condition": "rainy", "humidity": 88, "wind_kph": 22},
    "san francisco": {"temp_c": 16, "condition": "foggy", "humidity": 80, "wind_kph": 18},
    "sydney": {"temp_c": 25, "condition": "sunny", "humidity": 55, "wind_kph": 10},
}


def get_weather(city, units="celsius"):
    key = city.lower().strip()
    if key not in WEATHER_DB:
        suggestions = [c for c in WEATHER_DB if c.startswith(key[:3])]
        return {
            "error": True,
            "message": f"City '{city}' not found.",
            "suggestions": suggestions,
            "code": "CITY_NOT_FOUND",
        }
    data = WEATHER_DB[key].copy()
    if units == "fahrenheit":
        data["temp_f"] = round(data["temp_c"] * 9 / 5 + 32, 1)
        del data["temp_c"]
    data["city"] = city
    return data


SEARCH_DB = {
    "python function calling": [
        {"title": "OpenAI Function Calling Guide", "url": "https://platform.openai.com/docs/guides/function-calling", "snippet": "Learn how to connect LLMs to external tools."},
        {"title": "Anthropic Tool Use", "url": "https://docs.anthropic.com/en/docs/tool-use", "snippet": "Claude can interact with external tools and APIs."},
    ],
    "MCP protocol": [
        {"title": "Model Context Protocol", "url": "https://modelcontextprotocol.io", "snippet": "An open standard for connecting AI models to data sources."},
    ],
    "weather API": [
        {"title": "OpenWeatherMap API", "url": "https://openweathermap.org/api", "snippet": "Free weather API with current, forecast, and historical data."},
    ],
}


def web_search(query, max_results=3):
    key = query.lower().strip()
    for db_key, results in SEARCH_DB.items():
        if db_key in key or key in db_key:
            return {"query": query, "results": results[:max_results], "total": len(results)}
    return {"query": query, "results": [], "total": 0}


FILE_SYSTEM = {
    "data/config.json": '{"model": "gpt-4o", "temperature": 0.7, "max_tokens": 4096}',
    "data/users.csv": "name,email,role\nAlice,alice@example.com,admin\nBob,bob@example.com,user",
    "README.md": "# My Project\nA tool-use agent built from scratch.",
}


def read_file(path):
    if ".." in path or path.startswith("/"):
        return {"error": True, "message": "Path traversal not allowed.", "code": "FORBIDDEN"}
    if path not in FILE_SYSTEM:
        available = list(FILE_SYSTEM.keys())
        return {"error": True, "message": f"File '{path}' not found.", "available_files": available, "code": "NOT_FOUND"}
    content = FILE_SYSTEM[path]
    return {"path": path, "content": content, "size_bytes": len(content), "lines": content.count("\n") + 1}


def run_code(code, language="python"):
    if language != "python":
        return {"error": True, "message": f"Language '{language}' not supported. Only 'python' is available."}
    try:
        tree = ast.parse(code)
    except SyntaxError as e:
        return {"error": True, "message": f"SyntaxError: {e}", "code": "SYNTAX_ERROR"}
    unsafe_names = {"exec", "eval", "compile", "__import__", "open", "globals", "locals", "vars", "getattr", "setattr", "delattr"}
    for node in ast.walk(tree):
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            return {"error": True, "message": "Forbidden operation: import is not allowed", "code": "SECURITY_VIOLATION"}
        if isinstance(node, ast.Attribute) and node.attr.startswith("__") and node.attr.endswith("__"):
            return {"error": True, "message": "Forbidden operation: dunder attribute access is not allowed", "code": "SECURITY_VIOLATION"}
        if isinstance(node, ast.Name) and node.id in unsafe_names:
            return {"error": True, "message": f"Forbidden operation: {node.id} is not allowed", "code": "SECURITY_VIOLATION"}
    try:
        local_vars = {}
        exec(code, {"__builtins__": {"print": print, "range": range, "len": len, "str": str, "int": int, "float": float, "list": list, "dict": dict, "sum": sum, "min": min, "max": max, "abs": abs, "round": round, "sorted": sorted, "enumerate": enumerate, "zip": zip, "map": map, "filter": filter, "math": math}}, local_vars)
        result = local_vars.get("result", None)
        return {"success": True, "result": result, "variables": {k: str(v) for k, v in local_vars.items() if not k.startswith("_")}}
    except Exception as e:
        return {"error": True, "message": f"{type(e).__name__}: {e}"}
```

Uma lista de bloqueio por substring lê o código como texto, então perde qualquer coisa que a correspondência de string não soletre literalmente. Fazer o parsing do código em uma árvore sintática e percorrê-la permite que a proteção rejeite instruções `import`, acesso a atributos dunder (as cadeias `__class__` e `__globals__` que alcançam o interpretador real) e nomes inseguros de builtins pela estrutura, em vez da grafia. Ainda assim, trate isso como um filtro didático, não como um limite real. Qualquer proteção em processo compartilha o interpretador com o código que executa, e um chamador determinado ainda pode encontrar objetos alcançáveis. Sistemas em produção executam código não confiável em um processo separado ou contêiner (um subprocesso com privilégios reduzidos, gVisor, Firecracker ou um executor de código hospedado), onde uma fuga deixa o atacante em uma caixa descartável em vez do seu serviço.

### Passo 3: Registrar Todas as Ferramentas

```python
def register_all_tools():
    register_tool(
        "calculator", "Evaluate a mathematical expression. Supports +, -, *, /, parentheses, and decimals. Returns the numeric result.",
        {"type": "object", "properties": {"expression": {"type": "string", "description": "Math expression, e.g. '(10 + 5) * 3'"}, "precision": {"type": "integer", "description": "Decimal places in result", "default": 2}}, "required": ["expression"]},
        calculator,
    )
    register_tool(
        "get_weather", "Get current weather for a city. Returns temperature, condition, humidity, and wind speed.",
        {"type": "object", "properties": {"city": {"type": "string", "description": "City name, e.g. 'Tokyo' or 'San Francisco'"}, "units": {"type": "string", "enum": ["celsius", "fahrenheit"], "description": "Temperature units, defaults to celsius"}}, "required": ["city"]},
        get_weather,
    )
    register_tool(
        "web_search", "Search the web for information. Returns a list of results with title, URL, and snippet.",
        {"type": "object", "properties": {"query": {"type": "string", "description": "Search query"}, "max_results": {"type": "integer", "description": "Maximum results to return", "default": 3}}, "required": ["query"]},
        web_search,
    )
    register_tool(
        "read_file", "Read the contents of a file. Returns the file content, size, and line count.",
        {"type": "object", "properties": {"path": {"type": "string", "description": "Relative file path, e.g. 'data/config.json'"}}, "required": ["path"]},
        read_file,
    )
    register_tool(
        "run_code", "Run a small Python snippet behind a static-analysis guard and a restricted interpreter. This is a teaching filter, not real isolation. Set a 'result' variable to return output.",
        {"type": "object", "properties": {"code": {"type": "string", "description": "Python code to execute"}, "language": {"type": "string", "enum": ["python"], "description": "Programming language"}}, "required": ["code"]},
        run_code,
    )
```

### Passo 4: Construir o Loop de Function Calling

Este é o motor principal. Ele simula o modelo decidindo qual ferramenta chamar, executa a ferramenta e alimenta os resultados de volta.

```python
def simulate_model_decision(user_message, tools, conversation_history):
    msg = user_message.lower()

    if any(word in msg for word in ["weather", "temperature", "forecast"]):
        cities = []
        for city in WEATHER_DB:
            if city in msg:
                cities.append(city)
        if not cities:
            for word in msg.split():
                if word.capitalize() in [c.title() for c in WEATHER_DB]:
                    cities.append(word)
        if not cities:
            cities = ["tokyo"]
        calls = []
        for city in cities:
            calls.append({"name": "get_weather", "arguments": {"city": city.title()}})
        return calls

    if any(word in msg for word in ["calculate", "compute", "math", "what is", "how much"]):
        for token in msg.split():
            if any(c in token for c in "+-*/"):
                return [{"name": "calculator", "arguments": {"expression": token}}]
        if "+" in msg or "-" in msg or "*" in msg or "/" in msg:
            expr = "".join(c for c in msg if c in "0123456789+-*/.() ")
            if expr.strip():
                return [{"name": "calculator", "arguments": {"expression": expr.strip()}}]
        return [{"name": "calculator", "arguments": {"expression": "0"}}]

    if any(word in msg for word in ["search", "find", "look up", "google"]):
        query = msg.replace("search for", "").replace("look up", "").replace("find", "").strip()
        return [{"name": "web_search", "arguments": {"query": query}}]

    if any(word in msg for word in ["read", "file", "open", "cat", "show"]):
        for path in FILE_SYSTEM:
            if path.split("/")[-1].split(".")[0] in msg:
                return [{"name": "read_file", "arguments": {"path": path}}]
        return [{"name": "read_file", "arguments": {"path": "README.md"}}]

    if any(word in msg for word in ["run", "execute", "code", "python"]):
        return [{"name": "run_code", "arguments": {"code": "result = 'Hello from the sandbox!'", "language": "python"}}]

    return []


def execute_tool_call(tool_call):
    name = tool_call["name"]
    args = tool_call["arguments"]

    if name not in TOOL_REGISTRY:
        return {"error": True, "message": f"Unknown tool: {name}", "code": "UNKNOWN_TOOL"}

    tool = TOOL_REGISTRY[name]
    func = tool["function"]
    start = time.time()

    try:
        result = func(**args)
    except TypeError as e:
        result = {"error": True, "message": f"Invalid arguments: {e}"}

    elapsed_ms = round((time.time() - start) * 1000, 2)
    return {"tool": name, "result": result, "execution_time_ms": elapsed_ms}


def run_function_calling_loop(user_message, max_iterations=5):
    conversation = [{"role": "user", "content": user_message}]
    tool_definitions = [t["definition"] for t in TOOL_REGISTRY.values()]
    all_tool_results = []

    for iteration in range(max_iterations):
        tool_calls = simulate_model_decision(user_message, tool_definitions, conversation)

        if not tool_calls:
            break

        results = []
        for call in tool_calls:
            result = execute_tool_call(call)
            results.append(result)

        conversation.append({"role": "assistant", "content": None, "tool_calls": tool_calls})

        for result in results:
            conversation.append({"role": "tool", "content": json.dumps(result["result"]), "tool_name": result["tool"]})

        all_tool_results.extend(results)
        break

    return {"conversation": conversation, "tool_results": all_tool_results, "iterations": iteration + 1 if tool_calls else 0}
```

### Passo 5: Validação de Argumentos

Construa um validador que verifica os argumentos da chamada de ferramenta contra o JSON Schema antes da execução.

```python
def validate_tool_arguments(tool_name, arguments):
    if tool_name not in TOOL_REGISTRY:
        return [f"Unknown tool: {tool_name}"]

    schema = TOOL_REGISTRY[tool_name]["definition"]["function"]["parameters"]
    errors = []

    if not isinstance(arguments, dict):
        return [f"Arguments must be an object, got {type(arguments).__name__}"]

    for required_field in schema.get("required", []):
        if required_field not in arguments:
            errors.append(f"Missing required argument: {required_field}")

    properties = schema.get("properties", {})
    for arg_name, arg_value in arguments.items():
        if arg_name not in properties:
            errors.append(f"Unknown argument: {arg_name}")
            continue

        prop_schema = properties[arg_name]
        expected_type = prop_schema.get("type")

        type_checks = {"string": str, "integer": int, "number": (int, float), "boolean": bool, "array": list, "object": dict}
        if expected_type in type_checks:
            if not isinstance(arg_value, type_checks[expected_type]):
                errors.append(f"Argument '{arg_name}': expected {expected_type}, got {type(arg_value).__name__}")

        if "enum" in prop_schema and arg_value not in prop_schema["enum"]:
            errors.append(f"Argument '{arg_name}': '{arg_value}' not in {prop_schema['enum']}")

    return errors
```

### Passo 6: Executar a Demo

```python
def run_demo():
    register_all_tools()

    print("=" * 60)
    print("  Function Calling & Tool Use Demo")
    print("=" * 60)

    print("\n--- Registered Tools ---")
    for name, tool in TOOL_REGISTRY.items():
        desc = tool["definition"]["function"]["description"][:60]
        params = list(tool["definition"]["function"]["parameters"].get("properties", {}).keys())
        print(f"  {name}: {desc}...")
        print(f"    params: {params}")

    print(f"\n--- Argument Validation ---")
    validation_tests = [
        ("get_weather", {"city": "Tokyo"}, "Valid call"),
        ("get_weather", {}, "Missing required arg"),
        ("get_weather", {"city": "Tokyo", "units": "kelvin"}, "Invalid enum value"),
        ("calculator", {"expression": 123}, "Wrong type (int for string)"),
        ("unknown_tool", {"x": 1}, "Unknown tool"),
    ]
    for tool_name, args, label in validation_tests:
        errors = validate_tool_arguments(tool_name, args)
        status = "VALID" if not errors else f"ERRORS: {errors}"
        print(f"  {label}: {status}")

    print(f"\n--- Tool Execution ---")
    direct_tests = [
        {"name": "calculator", "arguments": {"expression": "(10 + 5) * 3 / 2"}},
        {"name": "get_weather", "arguments": {"city": "Tokyo"}},
        {"name": "get_weather", "arguments": {"city": "Mars"}},
        {"name": "web_search", "arguments": {"query": "python function calling"}},
        {"name": "read_file", "arguments": {"path": "data/config.json"}},
        {"name": "read_file", "arguments": {"path": "../etc/passwd"}},
        {"name": "run_code", "arguments": {"code": "result = sum(range(1, 101))"}},
        {"name": "run_code", "arguments": {"code": "import os; os.system('rm -rf /')"}},
    ]
    for call in direct_tests:
        result = execute_tool_call(call)
        print(f"\n  {call['name']}({json.dumps(call['arguments'])})")
        print(f"    -> {json.dumps(result['result'], indent=None)[:100]}")
        print(f"    time: {result['execution_time_ms']}ms")

    print(f"\n--- Full Function Calling Loop ---")
    test_queries = [
        "What's the weather in Tokyo?",
        "Calculate (100 + 250) * 0.15",
        "Search for MCP protocol",
        "Read the config file",
        "Run some Python code",
        "Tell me a joke",
    ]
    for query in test_queries:
        print(f"\n  User: {query}")
        result = run_function_calling_loop(query)
        if result["tool_results"]:
            for tr in result["tool_results"]:
                print(f"    Tool: {tr['tool']} ({tr['execution_time_ms']}ms)")
                print(f"    Result: {json.dumps(tr['result'], indent=None)[:90]}")
        else:
            print(f"    [No tool called -- direct response]")
        print(f"    Iterations: {result['iterations']}")

    print(f"\n--- Parallel Tool Calls ---")
    multi_city_query = "What's the weather in tokyo and london?"
    print(f"  User: {multi_city_query}")
    result = run_function_calling_loop(multi_city_query)
    print(f"  Tool calls made: {len(result['tool_results'])}")
    for tr in result["tool_results"]:
        city = tr["result"].get("city", "unknown")
        temp = tr["result"].get("temp_c", "N/A")
        print(f"    {city}: {temp}C, {tr['result'].get('condition', 'N/A')}")

    print(f"\n--- Security Checks ---")
    security_tests = [
        ("read_file", {"path": "../../etc/passwd"}),
        ("run_code", {"code": "import subprocess; subprocess.run(['ls'])"}),
        ("calculator", {"expression": "__import__('os').system('ls')"}),
    ]
    for tool_name, args in security_tests:
        result = execute_tool_call({"name": tool_name, "arguments": args})
        blocked = result["result"].get("error", False)
        print(f"  {tool_name}({list(args.values())[0][:40]}): {'BLOCKED' if blocked else 'ALLOWED'}")
```

## Use na prática

### Function Calling da OpenAI

```python
# from openai import OpenAI
#
# client = OpenAI()
#
# tools = [{
#     "type": "function",
#     "function": {
#         "name": "get_weather",
#         "description": "Get current weather for a city",
#         "parameters": {
#             "type": "object",
#             "properties": {
#                 "city": {"type": "string"},
#                 "units": {"type": "string", "enum": ["celsius", "fahrenheit"]}
#             },
#             "required": ["city"]
#         }
#     }
# }]
#
# response = client.chat.completions.create(
#     model="gpt-4o",
#     messages=[{"role": "user", "content": "Weather in Tokyo?"}],
#     tools=tools,
#     tool_choice="auto",
# )
#
# tool_call = response.choices[0].message.tool_calls[0]
# args = json.loads(tool_call.function.arguments)
# result = get_weather(**args)
#
# final = client.chat.completions.create(
#     model="gpt-4o",
#     messages=[
#         {"role": "user", "content": "Weather in Tokyo?"},
#         response.choices[0].message,
#         {"role": "tool", "tool_call_id": tool_call.id, "content": json.dumps(result)},
#     ],
# )
# print(final.choices[0].message.content)
```

A OpenAI retorna chamadas de ferramentas em `response.choices[0].message.tool_calls`. Cada chamada tem um `id` que você deve incluir ao retornar o resultado. O modelo usa esse ID para associar resultados às chamadas. O GPT-4o pode retornar múltiplas chamadas de ferramenta em uma única resposta — itere e execute todas elas.

### Tool Use da Anthropic

```python
# import anthropic
#
# client = anthropic.Anthropic()
#
# response = client.messages.create(
#     model="claude-sonnet-5",
#     max_tokens=1024,
#     tools=[{
#         "name": "get_weather",
#         "description": "Get current weather for a city",
#         "input_schema": {
#             "type": "object",
#             "properties": {
#                 "city": {"type": "string"},
#                 "units": {"type": "string", "enum": ["celsius", "fahrenheit"]}
#             },
#             "required": ["city"]
#         }
#     }],
#     messages=[{"role": "user", "content": "Weather in Tokyo?"}],
# )
#
# tool_block = next(b for b in response.content if b.type == "tool_use")
# result = get_weather(**tool_block.input)
#
# final = client.messages.create(
#     model="claude-sonnet-5",
#     max_tokens=1024,
#     tools=[...],
#     messages=[
#         {"role": "user", "content": "Weather in Tokyo?"},
#         {"role": "assistant", "content": response.content},
#         {"role": "user", "content": [{"type": "tool_result", "tool_use_id": tool_block.id, "content": json.dumps(result)}]},
#     ],
# )
```

A Anthropic retorna chamadas de ferramenta como blocos de conteúdo com `type: "tool_use"`. O resultado da ferramenta vai em uma mensagem `user` com `type: "tool_result"`. Note a diferença-chave: a Anthropic usa `input_schema` para definições de parâmetros da ferramenta, enquanto a OpenAI usa `parameters`.

### Integração MCP

```python
# Servidores MCP expõem ferramentas sobre um protocolo padronizado.
# Qualquer cliente compatível com MCP pode descobrir e chamar essas ferramentas.
#
# Exemplo: conectando a um servidor MCP do Postgres
#
# from mcp import ClientSession, StdioServerParameters
# from mcp.client.stdio import stdio_client
#
# server_params = StdioServerParameters(
#     command="npx",
#     args=["-y", "@modelcontextprotocol/server-postgres", "postgresql://localhost/mydb"],
# )
#
# async with stdio_client(server_params) as (read, write):
#     async with ClientSession(read, write) as session:
#         await session.initialize()
#         tools = await session.list_tools()
#         result = await session.call_tool("query", {"sql": "SELECT count(*) FROM users"})
```

O MCP desacopla a implementação da ferramenta do consumo da ferramenta. O servidor Postgres conhece SQL. O servidor GitHub conhece a API. Seu agente apenas descobre e chama ferramentas — ele não precisa de código específico de provedor para cada integração.

## Entregue

Esta lição produz `outputs/prompt-tool-designer.md` -- um template de prompt reutilizável para projetar definições de ferramentas. Dê a ele uma descrição do que você quer que uma ferramenta faça, e ele produz a definição completa em JSON Schema com descrições, tipos e restrições.

Ela também produz `outputs/skill-function-calling-patterns.md` -- um framework de decisão para implementar function calling em produção, cobrindo design de ferramentas, tratamento de erros, segurança e padrões específicos de provedores.

## Exercícios

1. **Adicione uma 6ª ferramenta: consulta a banco de dados.** Implemente uma ferramenta SQL simulada com uma tabela em memória. A ferramenta aceita um nome de tabela e condições de filtro (não SQL bruto). Valide que o nome da tabela está em uma allowlist e que os operadores de filtro são restritos a `=`, `>`, `<`, `>=`, `<=`. Retorne linhas correspondentes como JSON.

2. **Implemente retry com feedback de erro.** Quando uma chamada de ferramenta falha (ex.: cidade não encontrada), alimente a mensagem de erro de volta à função de decisão do modelo e deixe-o corrigir seus argumentos. Acompanhe quantas retentativas cada chamada leva. Defina um máximo de 3 retentativas por chamada de ferramenta.

3. **Construa um agente de múltiplos passos.** Algumas consultas exigem encadear chamadas de ferramentas: "Read the config file and tell me what model is configured, then search the web for that model's pricing." Implemente um loop que roda até o modelo decidir que não precisa de mais ferramentas, passando resultados acumulados para cada etapa de decisão. Limite a 10 iterações para evitar loops infinitos.

4. **Meça a acurácia de seleção de ferramentas.** Crie 30 consultas de teste com nomes de ferramentas esperados. Execute sua função de decisão em todas as 30 e meça em qual porcentagem das vezes ela seleciona a ferramenta correta. Identifique quais consultas causam mais confusão entre ferramentas.

5. **Implemente cache de chamadas de ferramentas.** Se a mesma ferramenta for chamada com argumentos idênticos dentro de 60 segundos, retorne o resultado em cache em vez de reexecutar. Use um dicionário indexado por `(tool_name, frozenset(args.items()))`. Meça taxas de acerto de cache ao longo de uma conversa com 20 consultas.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Function calling | "Tool use" | O modelo gera JSON estruturado descrevendo uma função a invocar com argumentos específicos — seu código a executa, não o modelo |
| Definição de ferramenta | "Schema de função" | Um objeto JSON Schema descrevendo nome, propósito, parâmetros e tipos de uma ferramenta — o modelo lê isso para decidir quando e como usar a ferramenta |
| Tool choice | "Modo de chamada" | Controla se o modelo deve chamar uma ferramenta (`required`), pode chamar uma ferramenta (`auto`), ou deve chamar uma ferramenta específica (`named`) |
| Chamada paralela | "Multi-ferramenta" | O modelo gera múltiplas chamadas de ferramenta em um único turno, reduzindo viagens de ida e volta — GPT-4o e Claude suportam isso |
| Tool result | "Saída da função" | O valor de retorno da execução de uma ferramenta, enviado de volta ao modelo como mensagem para que ele possa usar dados reais na resposta |
| Validação de argumentos | "Checagem de entrada" | Verificar se argumentos gerados pelo modelo correspondem aos tipos, intervalos e restrições esperados antes de executar a ferramenta |
| MCP | "Protocolo de ferramentas" | Model Context Protocol — padrão aberto da Anthropic para expor ferramentas via servidores que qualquer cliente compatível pode descobrir e chamar |
| Loop de agente | "Loop ReAct" | O ciclo iterativo de modelo-decide-ferramenta, código-executa-ferramenta, resultado-volta até o modelo ter informação suficiente para responder |
| Tool poisoning | "Injeção de prompt via ferramentas" | Um ataque onde resultados de ferramentas contêm instruções que manipulam o comportamento do modelo — sanitize todas as saídas de ferramentas |
| Limitação de taxa (Rate limiting) | "Orçamento de chamadas" | Definir um número máximo de chamadas de ferramenta por conversa para evitar loops infinitos e custos descontrolados de API |

## Leitura complementar

- [OpenAI Function Calling Guide](https://platform.openai.com/docs/guides/function-calling) -- a referência definitiva para tool use com GPT-4o, incluindo chamadas paralelas, chamada forçada e argumentos estruturados
- [Anthropic Tool Use Guide](https://docs.anthropic.com/en/docs/tool-use) -- implementação de tool use do Claude com `input_schema`, respostas multi-ferramenta e configuração de `tool_choice`
- [Model Context Protocol Specification](https://modelcontextprotocol.io) -- o padrão aberto para interoperabilidade de ferramentas entre aplicações de IA, com arquitetura servidor/cliente
- [Schick et al., 2023 -- "Toolformer: Language Models Can Teach Themselves to Use Tools"](https://arxiv.org/abs/2302.04761) -- o artigo fundamental sobre treinar LLMs para decidir quando e como chamar ferramentas externas
- [Patil et al., 2023 -- "Gorilla: Large Language Model Connected with Massive APIs"](https://arxiv.org/abs/2305.15334) -- fine-tuning de LLMs para chamadas de API precisas em 1.645 APIs com redução de alucinação
- [Berkeley Function Calling Leaderboard](https://gorilla.cs.berkeley.edu/leaderboard.html) -- benchmark em tempo real comparando acurácia de function calling entre GPT-4o, Claude, Gemini e modelos abertos
- [Yao et al., "ReAct: Synergizing Reasoning and Acting in Language Models" (ICLR 2023)](https://arxiv.org/abs/2210.03629) -- o loop Thought-Action-Observation que é o loop externo de agente em torno de cada chamada de ferramenta; onde esta lição termina, a Fase 14 continua.
- [Anthropic — Building effective agents (Dec 2024)](https://www.anthropic.com/research/building-effective-agents) -- cinco padrões composáveis (encadeamento de prompts, roteamento, paralelização, orquestrador-trabalhadores, avaliador-otimizador) construídos a partir da primitiva única de tool use.
