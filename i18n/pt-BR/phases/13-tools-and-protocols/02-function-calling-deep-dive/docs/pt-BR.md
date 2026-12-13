# Mergulho Profundo em Function Calling — OpenAI, Anthropic, Gemini

> Os três provedores de fronteira convergiram para o mesmo loop de chamada de ferramentas em 2024 e depois divergiram em todo o resto. A OpenAI usa `tools` e `tool_calls`. A Anthropic usa blocos `tool_use` e `tool_result`. O Gemini usa `functionDeclarations` e correlação por id único. Esta lição compara os três lado a lado para que o código que funciona em um provedor não quebre quando você o portar.

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, tradutores de schema)
**Pré-requisitos:** Fase 13 · 01 (a interface de ferramentas)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Indicar as três diferenças de formato entre payloads de function calling da OpenAI, Anthropic e Gemini (declaração, chamada, resultado).
- Traduzir uma declaração de ferramenta para todos os três formatos de provedor e prever onde as restrições do modo estrito vão divergir.
- Usar `tool_choice` em cada provedor para forçar, proibir ou escolher automaticamente chamadas de ferramentas.
- Conhecer os limites rígidos por provedor (contagem de ferramentas, profundidade do schema, tamanho do argumento) e as assinaturas de erro que cada um emite quando os limites são violados.

## O problema

O formato de uma requisição de function calling difere por provedor. Três exemplos concretos das stacks de produção de 2026:

**OpenAI Chat Completions / Responses API.** Você passa `tools: [{type: "function", function: {name, description, parameters, strict}}]`. A resposta do modelo contém `choices[0].message.tool_calls: [{id, type: "function", function: {name, arguments}}]` onde `arguments` é uma string JSON que você precisa fazer parse. O modo estrito (`strict: true`) impõe conformidade ao schema via decodificação restrita.

**Anthropic Messages API.** Você passa `tools: [{name, description, input_schema}]`. A resposta volta como `content: [{type: "text"}, {type: "tool_use", id, name, input}]`. `input` já vem parseado (um objeto, não uma string). Você responde com uma nova mensagem `user` contendo um bloco `{type: "tool_result", tool_use_id, content}`.

**Google Gemini API.** Você passa `tools: [{functionDeclarations: [{name, description, parameters}]}]` (aninhado sob `functionDeclarations`). A resposta chega como `candidates[0].content.parts: [{functionCall: {name, args, id}}]` onde `id` é único no Gemini 3 e superiores para correlação de chamadas paralelas. Você responde com `{functionResponse: {name, id, response}}`.

Mesmo loop. Nomes de campos diferentes, aninhamento diferente, convenções diferentes de string-vs-objeto, mecanismos de correlação diferentes. Um time que escreve um agente de previsão do tempo na OpenAI paga dois dias para portar para a Anthropic e mais um dia para o Gemini só pelo encanamento.

Esta lição constrói um tradutor que unifica os três formatos em uma declaração de ferramenta canônica e faz o roteamento na borda. A Fase 13 · 17 generaliza o mesmo padrão para um gateway de LLM.

## O conceito

### A estrutura comum

Todo provedor precisa de cinco coisas:

1. **Lista de ferramentas.** Nome, descrição e schema de entrada por ferramenta.
2. **Escolha de ferramenta (`tool_choice`).** Forçar uma ferramenta específica, proibir ferramentas ou deixar o modelo decidir.
3. **Emissão de chamada.** Saída estruturada nomeando a ferramenta e os argumentos.
4. **Id da chamada.** Correlacionar a resposta à chamada certa (importa para paralelismo).
5. **Injeção de resultado.** Uma mensagem ou bloco que vincula o resultado de volta à chamada.

### Diferenças de formato, campo por campo

| Aspecto | OpenAI | Anthropic | Gemini |
|---------|--------|-----------|--------|
| Envelope de declaração | `{type: "function", function: {...}}` | `{name, description, input_schema}` | `{functionDeclarations: [{...}]}` |
| Campo de schema | `parameters` | `input_schema` | `parameters` |
| Contêiner de resposta | `tool_calls[]` na mensagem do assistant | `content[]` do tipo `tool_use` | `parts[]` do tipo `functionCall` |
| Tipo de arguments | JSON em string | objeto parseado | objeto parseado |
| Formato do Id | `call_...` (gerado pela OpenAI) | `toolu_...` (Anthropic) | UUID (Gemini 3+) |
| Bloco de resultado | papel `tool`, `tool_call_id` | `user` com `tool_result`, `tool_use_id` | `functionResponse` com `id` correspondente |
| Forçar uma ferramenta | `tool_choice: {type: "function", function: {name}}` | `tool_choice: {type: "tool", name}` | `tool_config: {function_calling_config: {mode: "ANY"}}` |
| Proibir ferramentas | `tool_choice: "none"` | `tool_choice: {type: "none"}` | `mode: "NONE"` |
| Schema estrito | `strict: true` | `strict: true` por ferramenta (opt-in) | `responseSchema` no nível da requisição |

### Limites que você realmente vai atingir

- **OpenAI.** 128 ferramentas por requisição. Profundidade de schema 5. String de argumentos <= 8192 bytes. O modo estrito exige ausência de `$ref`, ausência de `oneOf`/`anyOf`/`allOf` com sobreposição, e toda propriedade listada em `required`.
- **Anthropic.** 64 ferramentas por requisição. Profundidade de schema efetivamente ilimitada, mas limite prático de 10. O uso estrito de ferramentas é opt-in com `strict: true` na definição da ferramenta. Sem ele, o schema é um contrato que o modelo tende a seguir, não uma garantia.
- **Gemini.** 64 funções por requisição. Os tipos de schema são um subconjunto de OpenAPI 3.0 (ligeira divergência do JSON Schema 2020-12). Chamadas paralelas com id único desde o Gemini 3.

### Comportamento de `tool_choice`

Três modos que todos suportam, com nomes diferentes.

- **Auto.** O modelo escolhe ferramenta ou texto. Padrão.
- **Required / Any.** O modelo precisa chamar pelo menos uma ferramenta.
- **None.** O modelo não pode chamar ferramentas.

Mais um modo exclusivo de cada provedor:

- **OpenAI.** Forçar uma ferramenta específica pelo nome.
- **Anthropic.** Forçar uma ferramenta específica pelo nome; a flag `disable_parallel_tool_use` separa chamada única de múltipla.
- **Gemini.** `mode: "VALIDATED"` roteia toda resposta por um validador de schema independentemente da intenção do modelo.

### Chamadas paralelas

O `parallel_tool_calls: true` (padrão) da OpenAI emite múltiplas chamadas em uma mensagem do assistant. Você executa todas e responde com uma mensagem de papel `tool` em lote contendo uma entrada por `tool_call_id`. A Anthropic historicamente fazia chamada única; `disable_parallel_tool_use: false` (padrão a partir do Claude 3.5) habilita múltiplas chamadas. O Gemini 2 permitia chamadas paralelas, mas não fornecia ids estáveis; o Gemini 3 adiciona UUIDs para que respostas fora de ordem sejam correlacionadas com clareza.

### Streaming

Todos os três suportam chamadas de ferramentas em streaming. O formato no fio difere:

- **OpenAI.** Chunks delta de `tool_calls[i].function.arguments` chegam incrementalmente. Você acumula até `finish_reason: "tool_calls"`.
- **Anthropic.** Eventos de block-start / block-delta / block-stop. Chunks `input_json_delta` carregam argumentos parciais.
- **Gemini.** `streamFunctionCallArguments` (novo no Gemini 3) emite chunks com um `functionCallId` para que múltiplas chamadas paralelas possam se intercalar.

A Fase 13 · 03 aprofunda em paralelismo + remontagem de streaming. Esta lição foca na declaração e nos formatos de chamada única.

### Erros e reparo

Erros de argumento inválido também parecem diferentes.

- **OpenAI (não estrito).** O modelo retorna `arguments: "{bad json}"`, seu parse de JSON falha, você injeta uma mensagem de erro e chama novamente.
- **OpenAI (estrito).** A validação acontece durante a decodificação; JSON inválido é impossível, mas `refusal` pode aparecer.
- **Anthropic (não estrito).** `input` pode conter campos inesperados; o schema é consultivo. Valide no lado do servidor. Com `strict: true`, a amostragem é restrita ao schema.
- **Gemini.** Peculiaridade do OpenAPI 3.0: `enum` em campos de objeto é ignorado silenciosamente; valide por conta própria.

### O padrão tradutor

Uma declaração de ferramenta canônica no seu código tem esta aparência (você escolhe o formato):

```python
Tool(
    name="get_weather",
    description="Use when ...",
    input_schema={"type": "object", "properties": {...}, "required": [...]},
    strict=True,
)
```

Três funções pequenas a traduzem para os três formatos de provedor. O harness em `code/main.py` faz exatamente isso e depois faz o round-trip de uma chamada de ferramenta simulada através do formato de resposta de cada provedor. Não exige rede — esta lição ensina os formatos, não o HTTP.

Times em produção encapsulam esse tradutor em `AbstractToolset` (Pydantic AI), `UniversalToolNode` (LangGraph) ou `BaseTool` (LlamaIndex). A Fase 13 · 17 entrega um gateway que expõe uma API no formato OpenAI na frente de qualquer um dos três.

```figure
function-call-args
```

## Use na prática

`code/main.py` define uma dataclass canônica `Tool` e três tradutores que emitem o JSON de declaração da OpenAI, Anthropic e Gemini. Em seguida, ele faz o parse de uma resposta de provedor construída manualmente de cada formato para o mesmo objeto de chamada canônico, demonstrando que a semântica é idêntica por baixo dos panos. Execute-o e compare as três declarações lado a lado.

O que observar:

- Os três blocos de declaração diferem apenas no envelope e nos nomes dos campos.
- Os três blocos de resposta diferem em onde a chamada vive (`tool_calls` de nível superior, bloco em `content[]`, entrada em `parts[]`).
- Uma única função `canonical_call()` extrai `{id, name, args}` de todos os três formatos de resposta.

## Entregue

Esta lição produz `outputs/skill-provider-portability-audit.md`. Dada uma integração de function calling contra um provedor, a skill produz uma auditoria de portabilidade: de quais limites do provedor ela depende, quais campos precisam ser renomeados e o que quebra ao portar para cada outro provedor.

## Exercícios

1. Execute `code/main.py` e verifique que os três JSONs de declaração de provedor serializam o mesmo objeto `Tool` subjacente. Modifique a ferramenta canônica para adicionar um parâmetro enum e confirme que apenas o tradutor do Gemini precisa lidar com a peculiaridade do OpenAPI.

2. Adicione um parser `ListToolsResponse` para cada provedor que extraia a lista de ferramentas que um modelo retorna após uma chamada `list_tools` ou de descoberta. A OpenAI não tem um nativamente; observe essa assimetria.

3. Implemente a conversão de `tool_choice`: mapeie um `ToolChoice(mode="force", tool_name="x")` canônico para todos os três formatos de provedor. Depois mapeie `mode="any"` e `mode="none"`. Confira a tabela de diferenças da lição.

4. Escolha um dos três provedores e leia seu guia de function calling de ponta a ponta. Encontre um campo na especificação de schema dele que os outros dois não suportam. Candidatos: `strict` da OpenAI, `disable_parallel_tool_use` da Anthropic, `function_calling_config.allowed_function_names` do Gemini.

5. Escreva um vetor de teste: uma chamada de ferramenta cujos argumentos violam o schema declarado. Passe-o pelo validador de cada provedor (o de stdlib da Lição 01 serve como proxy) e registre quais erros disparam. Documente qual provedor você usaria em produção para rigor de schema.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| Function calling | "Uso de ferramentas" | API no nível do provedor para emissão estruturada de chamadas de ferramenta |
| Declaração de ferramenta | "Spec da ferramenta" | Nome + descrição + payload de entrada em JSON Schema |
| `tool_choice` | "Forçar / proibir" | Modos auto / required / none / nome específico |
| Modo estrito (Strict mode) | "Imposição de schema" | Flag da OpenAI que restringe a decodificação para corresponder ao schema |
| Bloco `tool_use` | "Formato de chamada da Anthropic" | Bloco de conteúdo inline com id, name, input |
| Parte `functionCall` | "Formato de chamada do Gemini" | Uma entrada em `parts[]` contendo name, args e id |
| Argumentos como string | "JSON em string" | A OpenAI retorna args como string JSON, não como objeto |
| Chamadas paralelas de ferramentas | "Fan-out em um turno" | Múltiplas chamadas de ferramenta em uma mensagem do assistant |
| Recusa (Refusal) | "Modelo recusa" | Bloco de recusa exclusivo do modo estrito em vez de uma chamada |
| Subconjunto OpenAPI 3.0 | "Peculiaridade de schema do Gemini" | O Gemini usa um dialeto semelhante ao JSON Schema com pequenas diferenças |

## Leitura adicional

- [OpenAI — Function calling guide](https://platform.openai.com/docs/guides/function-calling) — referência canônica incluindo modo estrito e chamadas paralelas
- [Anthropic — Tool use overview](https://docs.anthropic.com/en/docs/agents-and-tools/tool-use/overview) — semântica dos blocos `tool_use` e `tool_result`
- [Google — Gemini function calling](https://ai.google.dev/gemini-api/docs/function-calling) — chamadas paralelas, ids únicos e subconjunto OpenAPI
- [Vertex AI — Function calling reference](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/multimodal/function-calling) — a superfície corporativa do Gemini
- [OpenAI — Structured outputs](https://platform.openai.com/docs/guides/structured-outputs) — detalhes de imposição de schema no modo estrito
