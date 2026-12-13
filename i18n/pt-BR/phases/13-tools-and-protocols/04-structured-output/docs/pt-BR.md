# Saída Estruturada — JSON Schema, Pydantic, Zod, Decodificação Restrita

> "Peça com jeitinho ao modelo para retornar JSON" falha de 5 a 15 por cento das vezes, mesmo em modelos de fronteira. Saídas estruturadas fecham essa lacuna com decodificação restrita: o modelo é literalmente impedido de emitir um token que violaria o schema. O modo estrito da OpenAI, o uso de ferramentas tipado por schema da Anthropic, o `responseSchema` do Gemini, o `output_type` do Pydantic AI e o `.parse` do Zod são cinco formas superficiais da mesma ideia. Esta lição constrói o validador de schema e o contrato de modo estrito que os alunos usarão em todo pipeline de extração em produção.

**Tipo:** Construir
**Linguagens:** Python, TypeScript (stdlib, subconjunto JSON Schema 2020-12)
**Pré-requisitos:** Fase 13 · 02 (mergulho profundo em function calling)
**Tempo:** ~75 minutos

## Objetivos de aprendizagem

- Escrever um JSON Schema 2020-12 para um alvo de extração usando as restrições corretas (enum, min/max, required, pattern).
- Explicar por que o modo estrito e a decodificação restrita dão garantias diferentes de "validar após a geração".
- Distinguir os três modos de falha: erro de parse, violação de schema e recusa do modelo.
- Entregar um pipeline de extração com reparo tipado e tratamento tipado de recusa.

## O problema

Um agente lendo um e-mail de pedido de compra precisa transformar texto livre em `{customer, line_items, total_usd}`. Três abordagens.

**Abordagem um: pedir JSON no prompt.** "Responda em JSON com os campos customer, line_items, total_usd." Funciona de 85 a 95 por cento das vezes em modelos de fronteira. Falha de seis maneiras: chave faltando, vírgula sobrando, tipos errados, campos alucinados, truncamento no limite de tokens, prosa vazada como "Aqui está seu JSON:".

**Abordagem dois: validar após a geração.** Gerar livremente, fazer parse, validar contra o schema, tentar novamente em caso de falha. Confiável, mas cara — você paga por cada nova tentativa, e bugs de truncamento custam um turno extra por ocorrência.

**Abordagem três: decodificação restrita.** O provedor impõe o schema no momento da decodificação. Tokens inválidos são mascarados da distribuição de amostragem. A saída tem garantia de parse e garantia de validação. A falha colapsa em um único modo: recusa (o modelo decide que a entrada não se encaixa no schema).

Todo provedor de fronteira de 2026 entrega alguma forma da abordagem três.

- **OpenAI.** `response_format: {type: "json_schema", strict: true}` mais `refusal` na resposta caso o modelo recuse.
- **Anthropic.** Imposição de schema nas entradas de `tool_use`; `stop_reason: "refusal"` não existe, mas `end_turn` sem chamada de ferramenta é o sinal.
- **Gemini.** `responseSchema` no nível da requisição; em 2026 o Gemini entrega restrições de gramática em nível de token para tipos selecionados.
- **Pydantic AI.** `output_type=InvoiceModel` emite um `RunResult` estruturado tipado para `InvoiceModel`.
- **Zod (TypeScript).** Parser em tempo de execução que valida a saída do provedor contra um schema Zod; faz par com `beta.chat.completions.parse` da OpenAI.

O fio condutor: declare o schema uma vez, imponha-o de ponta a ponta.

## O conceito

### JSON Schema 2020-12 — a língua franca

Todo provedor aceita JSON Schema 2020-12. Os construtos que você mais usa:

- `type`: um de `object`, `array`, `string`, `number`, `integer`, `boolean`, `null`.
- `properties`: mapa do nome do campo para subschema.
- `required`: lista de nomes de campos que devem aparecer.
- `enum`: conjunto fechado de valores permitidos.
- `minimum` / `maximum` (números), `minLength` / `maxLength` / `pattern` (strings).
- `items`: subschema aplicado a cada elemento de array.
- `additionalProperties`: `false` proíbe campos extras (o padrão varia por modo).

O modo estrito da OpenAI adiciona três requisitos: toda propriedade deve estar listada em `required`, `additionalProperties: false` em todo lugar e nenhum `$ref` não resolvido. Se você quebrar isso, a API retorna 400 no momento da requisição.

### Pydantic, o binding em Python

O Pydantic v2 gera JSON Schema a partir de modelos em formato de dataclass via `model_json_schema()`. O Pydantic AI encapsula isso para que você escreva:

```python
class Invoice(BaseModel):
    customer: str
    line_items: list[LineItem]
    total_usd: Decimal
```

e o framework de agente traduz o schema para o modo estrito da OpenAI, `input_schema` da Anthropic ou `responseSchema` do Gemini na borda. A saída do modelo volta como uma instância tipada de `Invoice`. Erros de validação lançam `ValidationError` com caminhos de erro tipados.

### Zod, o binding em TypeScript

Zod (`z.object({customer: z.string(), ...})`) é o equivalente em TS. O SDK Node da OpenAI expõe `zodResponseFormat(Invoice)` que traduz para o payload JSON Schema da API.

### Recusas (Refusals)

O modo estrito não pode forçar o modelo a responder. Se a entrada não couber no schema ("o e-mail era um poema, não uma fatura"), o modelo emite um campo `refusal` contendo o motivo. Seu código precisa tratar isso como um resultado de primeira classe, não uma falha. A recusa também é útil como sinal de segurança: um modelo solicitado a extrair um número de cartão de crédito de um e-mail com conteúdo protegido retorna uma recusa com o motivo de segurança anexado.

### Decodificação restrita no ecossistema aberto

Implementações de pesos abertos usam três técnicas.

1. **Decodificação baseada em gramática** (`outlines`, `guidance`, `lm-format-enforcer`): constrói um autômato finito determinístico a partir do schema; a cada passo, mascara os logits dos tokens que violariam a FSM.
2. **Mascaramento de logits com um parser JSON**: executa um parser JSON em streaming em sincronia com o modelo; a cada passo, calcula o conjunto de próximos tokens válidos.
3. **Decodificação especulativa com verificador**: um modelo rascunho barato propõe tokens, o verificador impõe o schema.

Provedores comerciais escolhem uma dessas por trás dos panos. O estado da arte de 2026 é mais rápido que a geração simples para saídas estruturadas curtas e aproximadamente na mesma velocidade para saídas longas.

### Os três modos de falha

1. **Erro de parse.** A saída não é JSON válido. Não pode acontecer sob modo estrito. Ainda pode acontecer em provedores não estritos.
2. **Violação de schema.** A saída faz parse, mas viola o schema. Não pode acontecer sob modo estrito. Comum fora dele.
3. **Recusa.** O modelo declina. Precisa ser tratada como um resultado tipado.

### Estratégia de retentativa

Quando você está fora do modo estrito (tool use da Anthropic, OpenAI não estrito, Gemini mais antigo), o padrão de recuperação é:

```
generate -> parse -> validate -> if fail, inject error and retry, max 3x
```

Uma retentativa geralmente basta. Três retentativas capturam oscilações de modelos fracos. Além de três é sinal de um schema ruim: o modelo não consegue satisfazê-lo para algumas entradas, e o prompt ou o schema precisa ser corrigido.

### Suporte a modelos pequenos

A decodificação restrita funciona em modelos pequenos. Um modelo aberto de 3B parâmetros com imposição de gramática supera um modelo de 70B parâmetros com prompting bruto em tarefas estruturadas. Essa é a principal razão pela qual saídas estruturadas importam para produção: elas desacoplam confiabilidade do tamanho do modelo.

```figure
constrained-decoding
```

## Use na prática

`code/main.py` entrega um validador mínimo de JSON Schema 2020-12 em stdlib (tipos, required, enum, min/max, pattern, items, additionalProperties). Ele encapsula um schema `Invoice` e passa uma saída simulada de LLM pelo validador, demonstrando os caminhos de erro de parse, violação de schema e recusa. Troque a saída simulada pela resposta real de qualquer provedor em produção.

O que observar:

- O validador retorna uma lista tipada `[ValidationError]` com caminho e mensagem. Esse é o formato que você quer exposto ao prompt de retentativa.
- O ramo de recusa NÃO tenta novamente. Ele registra e retorna uma recusa tipada. A Fase 14 · 09 usa recusas como sinal de segurança.
- A verificação `additionalProperties: false` dispara na entrada de teste adversarial, mostrando por que o modo estrito fecha a porta para campos alucinados.

## Entregue

Esta lição produz `outputs/skill-structured-output-designer.md`. Dado um alvo de extração de texto livre (faturas, tickets de suporte, currículos etc.), a skill produz um JSON Schema 2020-12 compatível com modo estrito e um modelo Pydantic que o espelha, com tratamento tipado de recusa e retentativa pré-configurado.

## Exercícios

1. Execute `code/main.py`. Adicione um quarto caso de teste cujo `total_usd` seja um número negativo. Confirme que o validador o rejeita com o caminho da restrição `minimum`.

2. Estenda o validador para suportar `oneOf` com discriminador. O caso comum: `line_item` é ou um produto ou um serviço, marcado por `kind`. O modo estrito tem regras sutis aqui; verifique o guia de structured outputs da OpenAI.

3. Escreva o mesmo schema Invoice como um BaseModel do Pydantic e compare a saída de `model_json_schema()` com seu schema feito à mão. Identifique o único campo que o Pydantic define por padrão que a versão feita à mão omite.

4. Meça taxas de recusa. Construa dez entradas que não deveriam ser extraíveis (a letra de uma música, uma prova matemática, um e-mail em branco) e execute-as em um provedor real com modo estrito. Conte recusas vs saídas alucinadas. Essa é sua verdade fundamental (ground truth) para retentativas cientes de recusa.

5. Leia o guia de structured outputs da OpenAI de ponta a ponta. Identifique o único construto que ele proíbe explicitamente no modo estrito que o JSON Schema simples permite. Em seguida, projete um schema que use o construto proibido de forma não essencial e refatore-o para ser compatível com o modo estrito.

## Termos-chave

| Termo | O que as pessoas dizem | O que realmente significa |
|-------|------------------------|---------------------------|
| JSON Schema 2020-12 | "A especificação de schema" | Dialeto de schema em rascunho IETF que todo provedor moderno fala |
| Modo estrito (Strict mode) | "Schema garantido" | Flag da OpenAI que impõe schema via decodificação restrita |
| Decodificação restrita | "Mascaramento de logits" | Imposição em tempo de decodificação que mascara próximos tokens inválidos |
| Recusa (Refusal) | "Modelo declina" | Resultado tipado quando a entrada não cabe no schema |
| Erro de parse | "JSON inválido" | A saída não fez parse como JSON; impossível sob modo estrito |
| Violação de schema | "Formato errado" | Fez parse, mas violou tipos / required / enum / intervalo |
| `additionalProperties: false` | "Extras não permitidos" | Proíbe campos desconhecidos; obrigatório no modo estrito da OpenAI |
| Pydantic BaseModel | "Saída tipada" | Classe Python que emite e valida JSON Schema |
| Schema Zod | "Tipo de saída TypeScript" | Schema em tempo de execução TS para validação da saída do provedor |
| Imposição de gramática | "Decodificação restrita de pesos abertos" | Mascaramento de logits baseado em FSM, como em outlines / guidance |

## Leitura adicional

- [OpenAI — Structured outputs](https://platform.openai.com/docs/guides/structured-outputs) — modo estrito, recusas e requisitos de schema
- [OpenAI — Introducing structured outputs](https://openai.com/index/introducing-structured-outputs-in-the-api/) — post de lançamento de agosto de 2024 explicando a garantia de decodificação
- [Pydantic AI — Output](https://ai.pydantic.dev/output/) — bindings tipados de `output_type` que serializam para cada provedor
- [JSON Schema — 2020-12 release notes](https://json-schema.org/draft/2020-12/release-notes) — a especificação canônica
- [Microsoft — Structured outputs in Azure OpenAI](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/structured-outputs) — notas de implantação corporativa e ressalvas do modo estrito
